// SwishyUI proprietary source. Use only within this installed project; no redistribution. See lib/swishyui/LICENSE.md.
// Vendored from SwishyUI (src/lib/video/jsx.ts @ 5d70121). Do not edit here: change SwishyUI and re-run scripts/export-swishy.ts.
/**
 * JSX → React.createElement transform for scene code that arrives as a
 * string at runtime (swishy templates, agent output). Plain JavaScript in,
 * plain JavaScript out: no TypeScript, no bundler, no dependencies.
 *
 * It scans the source once, copying JavaScript verbatim (strings, template
 * literals, comments and regex literals are skipped safely) and rewriting
 * every JSX element where an expression may start:
 *   <Box a="x" b={y} {...z}>hi {name}</Box>
 *   → React.createElement(Box, {a: "x", b: (y), ...z}, "hi ", (name))
 */

export class JsxError extends Error {
  line: number;
  col: number;
  constructor(message: string, src: string, pos: number) {
    const before = src.slice(0, pos).split("\n");
    const line = before.length;
    const col = before[before.length - 1].length + 1;
    super(`${message} (line ${line}, col ${col})`);
    this.line = line;
    this.col = col;
  }
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", copy: "©", reg: "®", trade: "™", hellip: "…", mdash: "—", ndash: "–", middot: "·", times: "×", bull: "•", rarr: "→", larr: "←", laquo: "«", raquo: "»" };

function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") return String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10));
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

const ID_START = /[A-Za-z_$]/;
const ID_PART = /[\w$]/;
const KEYWORDS_BEFORE_EXPR = new Set(["return", "yield", "await", "case", "default", "else", "do", "in", "of", "typeof", "void", "delete", "throw", "new", "instanceof"]);

export type JsxOptions = {
  pragma?: string;
  fragment?: string;
  /**
   * Source is TSX (types not stripped yet): `<T,>(...)`, `<T extends X>(...)`
   * and `<T = X>(...)` type parameter lists are copied verbatim instead of
   * being read as JSX, so the output is TypeScript without JSX, ready for a
   * type stripper. Everything else TypeScript adds is plain JavaScript to this
   * scanner (annotations, `as`, `satisfies`, generics after identifiers).
   */
  typescript?: boolean;
};

export function transformJsx(src: string, opts: JsxOptions = {}): string {
  const pragma = opts.pragma ?? "React.createElement";
  const fragment = opts.fragment ?? "React.Fragment";
  return new Transformer(src, pragma, fragment, !!opts.typescript).run();
}

/* ------------------------------------------------------------ scan */

/** UTF-16 offsets into the scanned source, [s, e). Declared here: jsx.ts imports nothing. */
export type Span = { s: number; e: number };

export type JsxAttrScan = {
  name: string;
  nameSpan: Span;
  kind: "string" | "expr" | "bool" | "element" | "spread";
  /** string: incl. quotes; expr/spread: incl. braces; element: the element; bool: undefined. */
  valueSpan?: Span;
};

export type JsxElementScan = {
  /** Document order of the open tag. */
  index: number;
  /** "" for fragments. */
  tag: string;
  /** "<" .. ">" or "/>". */
  open: Span;
  nameSpan?: Span;
  attrs: JsxAttrScan[];
  selfClosing: boolean;
  /** "</Tag>". */
  close?: Span;
  /** open.s .. close.e (or open.e). */
  span: Span;
  /** Nearest enclosing element (index), across expression containers. */
  parent: number | null;
  /** Expression containers between this element and `parent` (outermost first). Empty = direct JSX child. */
  via: Span[];
  /** Set when the element is an attribute value of `parent`. */
  attrOf?: string;
};

export type JsxScan = { elements: JsxElementScan[]; error?: { message: string; line: number; col: number } };

type ScanFrame = { el: JsxElementScan } | { ct: Span; attr?: string };

/**
 * The transformer's optional `onScan` observer: records elements, attributes, expression
 * containers and the ranges that are not code. It never changes the output.
 */
class ScanRecorder {
  elements: JsxElementScan[] = [];
  nonCode: Span[] = [];
  private frames: ScanFrame[] = [];
  /** Attribute whose value is the element about to open (`attr=<X />`). */
  pendingAttr: string | undefined;

  openElement(s: number): JsxElementScan {
    let k = this.frames.length - 1;
    while (k >= 0 && !("el" in this.frames[k])) k--;
    const parentFrame = k >= 0 ? (this.frames[k] as { el: JsxElementScan }) : undefined;
    const cts = this.frames.slice(k + 1) as { ct: Span; attr?: string }[];
    const attrOf = this.pendingAttr ?? (parentFrame && cts.length ? cts[0].attr : undefined);
    this.pendingAttr = undefined;
    const el: JsxElementScan = {
      index: this.elements.length,
      tag: "",
      open: { s, e: s },
      attrs: [],
      selfClosing: false,
      span: { s, e: s },
      parent: parentFrame ? parentFrame.el.index : null,
      via: cts.map((f) => f.ct),
      ...(attrOf !== undefined ? { attrOf } : {}),
    };
    this.elements.push(el);
    this.frames.push({ el });
    return el;
  }

  endElement(el: JsxElementScan, e: number): void {
    el.span.e = e;
    const top = this.frames[this.frames.length - 1];
    if (top && "el" in top && top.el === el) this.frames.pop();
  }

  enterContainer(s: number, attr?: string): Span {
    const ct = { s, e: s };
    this.frames.push(attr !== undefined ? { ct, attr } : { ct });
    return ct;
  }

  exitContainer(ct: Span, e: number): void {
    ct.e = e;
    const top = this.frames[this.frames.length - 1];
    if (top && "ct" in top && top.ct === ct) this.frames.pop();
  }

  skip(s: number, e: number): void {
    if (e > s) this.nonCode.push({ s, e });
  }
}

function runScan(src: string, typescript: boolean): { rec: ScanRecorder; error?: JsxScan["error"] } {
  const rec = new ScanRecorder();
  try {
    new Transformer(src, "React.createElement", "React.Fragment", typescript, rec).run();
    return { rec };
  } catch (e) {
    if (e instanceof JsxError) return { rec, error: { message: e.message, line: e.line, col: e.col } };
    return { rec, error: { message: e instanceof Error ? e.message : String(e), line: 1, col: 1 } };
  }
}

/**
 * Spans of every JSX element and attribute, from the scanner `transformJsx` uses (comments,
 * strings, templates, regex literals and TS type parameters are handled the same way).
 * On a syntax error the elements found so far are returned with `error`.
 */
export function scanJsx(src: string, opts: { typescript?: boolean } = {}): JsxScan {
  const { rec, error } = runScan(src, !!opts.typescript);
  return error ? { elements: rec.elements, error } : { elements: rec.elements };
}

/**
 * Ranges of `src` that are not code: comments, string and regex literal bodies, template
 * literal text (not its `${}` code), JSX text and JSX attribute strings. Sorted by start.
 */
export function scanNonCode(src: string, opts: { typescript?: boolean } = {}): { ranges: Span[]; error?: JsxScan["error"] } {
  const { rec, error } = runScan(src, !!opts.typescript);
  const ranges = rec.nonCode.slice().sort((a, b) => a.s - b.s);
  return error ? { ranges, error } : { ranges };
}

/** `<T,>`, `<const T,>`, `<T extends ...>`, `<T = ...>`: a type parameter list in TSX, never an element. */
const TS_TYPE_PARAMS = /^<\s*(?:const\s+)?[A-Za-z_$][\w$]*\s*(?:,|extends\s|=(?![=>]))/;

class Transformer {
  private i = 0;
  private out = "";
  /** Last significant token: punctuation char, "id", "num", or a keyword. */
  private last = "start";

  private src: string;
  private pragma: string;
  private fragment: string;
  private ts: boolean;
  /** Optional scan recorder (`scanJsx`); absent for plain transforms. */
  private rec: ScanRecorder | undefined;

  constructor(src: string, pragma: string, fragment: string, ts = false, onScan?: ScanRecorder) {
    this.src = src;
    this.pragma = pragma;
    this.fragment = fragment;
    this.ts = ts;
    this.rec = onScan;
  }

  /** Copies a TSX type parameter list `<...>` verbatim (nested angle brackets, strings skipped). */
  private typeParams(): string {
    const s = this.src;
    const start = this.i;
    let depth = 0;
    while (this.i < s.length) {
      const c = s[this.i];
      if (c === '"' || c === "'" || c === "`") {
        const j = s.indexOf(c, this.i + 1);
        this.i = j < 0 ? s.length : j + 1;
        continue;
      }
      if (c === "=" && s[this.i + 1] === ">") {
        this.i += 2;
        continue;
      }
      this.i++;
      if (c === "<") depth++;
      else if (c === ">" && --depth === 0) break;
    }
    if (depth !== 0) this.fail("unclosed type parameter list", start);
    return s.slice(start, this.i);
  }

  run(): string {
    this.out = this.copyJs(this.src.length, false);
    return this.out;
  }

  private fail(msg: string, at = this.i): never {
    throw new JsxError(msg, this.src, at);
  }

  private exprCanStart(): boolean {
    const l = this.last;
    if (l === "start") return true;
    if (l === "id" || l === "num" || l === ")" || l === "]" || l === "}" || l === "str") return false;
    if (KEYWORDS_BEFORE_EXPR.has(l)) return true;
    return true; // any other punctuation: ( [ { , ; = : ? ! & | + - * % < > ~ ^ =>
  }

  /** Copies JavaScript until `end` (or a closing brace when `untilBrace`), transforming JSX. Returns the text. */
  private copyJs(end: number, untilBrace: boolean): string {
    let out = "";
    let depth = 0;
    const s = this.src;
    while (this.i < end) {
      const c = s[this.i];
      const n = s[this.i + 1];
      // comments
      if (c === "/" && n === "/") {
        const j = s.indexOf("\n", this.i);
        const stop = j < 0 ? s.length : j;
        if (this.rec) this.rec.skip(this.i, stop);
        out += s.slice(this.i, stop);
        this.i = stop;
        continue;
      }
      if (c === "/" && n === "*") {
        const j = s.indexOf("*/", this.i + 2);
        if (j < 0) this.fail("unterminated comment");
        if (this.rec) this.rec.skip(this.i, j + 2);
        out += s.slice(this.i, j + 2);
        this.i = j + 2;
        continue;
      }
      // strings
      if (c === '"' || c === "'") {
        const start = this.i;
        this.i++;
        while (this.i < s.length && s[this.i] !== c) {
          if (s[this.i] === "\\") this.i++;
          else if (s[this.i] === "\n") this.fail("unterminated string", start);
          this.i++;
        }
        if (this.i >= s.length) this.fail("unterminated string", start);
        this.i++;
        if (this.rec) this.rec.skip(start + 1, this.i - 1);
        out += s.slice(start, this.i);
        this.last = "str";
        continue;
      }
      if (c === "`") {
        out += this.copyTemplate();
        this.last = "str";
        continue;
      }
      // regex literal
      if (c === "/" && this.exprCanStart()) {
        const start = this.i;
        this.i++;
        let inClass = false;
        while (this.i < s.length) {
          const ch = s[this.i];
          if (ch === "\\") {
            this.i += 2;
            continue;
          }
          if (ch === "/" && !inClass) break;
          if (ch === "\n") this.fail("unterminated regex", start);
          if (ch === "[") inClass = true;
          else if (ch === "]") inClass = false;
          this.i++;
        }
        this.i++;
        if (this.rec) this.rec.skip(start + 1, this.i - 1);
        while (this.i < s.length && /[a-z]/i.test(s[this.i])) this.i++;
        out += s.slice(start, this.i);
        this.last = "str";
        continue;
      }
      // TSX type parameters: `<T,>(x: T) => x`
      if (c === "<" && this.ts && this.exprCanStart() && TS_TYPE_PARAMS.test(s.slice(this.i, this.i + 200))) {
        out += this.typeParams();
        this.last = ">";
        continue;
      }
      // JSX
      if (c === "<" && this.exprCanStart() && (n === ">" || (n !== undefined && ID_START.test(n)))) {
        out += this.element();
        this.last = ")";
        continue;
      }
      if (untilBrace) {
        if (c === "{") depth++;
        else if (c === "}") {
          if (depth === 0) return out;
          depth--;
        }
      }
      // identifiers / keywords / numbers
      if (ID_START.test(c)) {
        const start = this.i;
        while (this.i < s.length && ID_PART.test(s[this.i])) this.i++;
        const word = s.slice(start, this.i);
        out += word;
        this.last = KEYWORDS_BEFORE_EXPR.has(word) ? word : "id";
        continue;
      }
      if (/\d/.test(c) || (c === "." && n !== undefined && /\d/.test(n))) {
        const start = this.i;
        while (this.i < s.length && /[\w.]/.test(s[this.i])) this.i++;
        out += s.slice(start, this.i);
        this.last = "num";
        continue;
      }
      if (/\s/.test(c)) {
        out += c;
        this.i++;
        continue;
      }
      if (c === "=" && n === ">") {
        out += "=>";
        this.i += 2;
        this.last = "=>";
        continue;
      }
      out += c;
      this.i++;
      this.last = c;
    }
    if (untilBrace) this.fail("missing }");
    return out;
  }

  private copyTemplate(): string {
    const s = this.src;
    const start = this.i;
    let out = "`";
    this.i++;
    let chunk = this.i;
    while (this.i < s.length && s[this.i] !== "`") {
      if (s[this.i] === "\\") {
        out += s.slice(this.i, this.i + 2);
        this.i += 2;
        continue;
      }
      if (s[this.i] === "$" && s[this.i + 1] === "{") {
        if (this.rec) this.rec.skip(chunk, this.i);
        this.i += 2;
        const saved = this.last;
        this.last = "start";
        out += "${" + this.copyJs(s.length, true) + "}";
        this.last = saved;
        this.i++; // }
        chunk = this.i;
        continue;
      }
      out += s[this.i++];
    }
    if (this.i >= s.length) this.fail("unterminated template literal", start);
    if (this.rec) this.rec.skip(chunk, this.i);
    this.i++;
    return out + "`";
  }

  private skipWs() {
    while (this.i < this.src.length) {
      const c = this.src[this.i];
      if (/\s/.test(c)) this.i++;
      else if (c === "/" && this.src[this.i + 1] === "*") {
        const j = this.src.indexOf("*/", this.i + 2);
        if (j < 0) this.fail("unterminated comment");
        if (this.rec) this.rec.skip(this.i, j + 2);
        this.i = j + 2;
      } else if (c === "/" && this.src[this.i + 1] === "/") {
        const j = this.src.indexOf("\n", this.i);
        if (this.rec) this.rec.skip(this.i, j < 0 ? this.src.length : j);
        this.i = j < 0 ? this.src.length : j;
      } else break;
    }
  }

  private name(): string {
    const start = this.i;
    while (this.i < this.src.length && /[\w$.:-]/.test(this.src[this.i])) this.i++;
    if (start === this.i) this.fail("expected a tag or attribute name");
    return this.src.slice(start, this.i);
  }

  /** `{ ... }` inside JSX → transformed inner JS (without braces). */
  private container(attr?: string): string {
    const ct = this.rec ? this.rec.enterContainer(this.i, attr) : undefined;
    this.i++; // {
    const saved = this.last;
    this.last = "start";
    const inner = this.copyJs(this.src.length, true);
    this.last = saved;
    this.i++; // }
    if (ct) this.rec!.exitContainer(ct, this.i);
    return inner;
  }

  private element(): string {
    const s = this.src;
    const open = this.i;
    const el = this.rec ? this.rec.openElement(open) : undefined;
    this.i++; // <
    if (s[this.i] === ">") {
      this.i++;
      if (el) el.open.e = this.i;
      const children = this.children("", el);
      if (el) this.rec!.endElement(el, this.i);
      return `${this.pragma}(${this.fragment}, null${children.map((c) => ", " + c).join("")})`;
    }
    const nameStart = this.i;
    const tag = this.name();
    if (el) {
      el.tag = tag;
      el.nameSpan = { s: nameStart, e: this.i };
    }
    // TSX type arguments on a component tag: <Select<Option> ...>
    if (this.ts && s[this.i] === "<") this.typeParams();
    const isIntrinsic = /^[a-z]/.test(tag) && !tag.includes(".");
    const tagExpr = isIntrinsic ? JSON.stringify(tag) : tag;
    const props: string[] = [];
    for (;;) {
      this.skipWs();
      const c = s[this.i];
      if (c === undefined) this.fail(`unclosed <${tag}>`, open);
      if (c === "/" && s[this.i + 1] === ">") {
        this.i += 2;
        if (el) {
          el.open.e = this.i;
          el.selfClosing = true;
          this.rec!.endElement(el, this.i);
        }
        return `${this.pragma}(${tagExpr}, ${this.propsObject(props)})`;
      }
      if (c === ">") {
        this.i++;
        if (el) el.open.e = this.i;
        break;
      }
      if (c === "{") {
        const at = this.i;
        const inner = this.container().trim();
        if (!inner.startsWith("...")) this.fail("only {...spread} is allowed among attributes");
        if (el) el.attrs.push({ name: "...", nameSpan: { s: at, e: this.i }, kind: "spread", valueSpan: { s: at, e: this.i } });
        props.push(inner);
        continue;
      }
      const attrStart = this.i;
      const attr = this.name();
      const nameSpan = { s: attrStart, e: this.i };
      this.skipWs();
      if (s[this.i] !== "=") {
        if (el) el.attrs.push({ name: attr, nameSpan, kind: "bool" });
        props.push(`${this.key(attr)}: true`);
        continue;
      }
      this.i++;
      this.skipWs();
      const q = s[this.i];
      const valueStart = this.i;
      if (q === '"' || q === "'") {
        const j = s.indexOf(q, this.i + 1);
        if (j < 0) this.fail("unterminated attribute string");
        props.push(`${this.key(attr)}: ${JSON.stringify(decodeEntities(s.slice(this.i + 1, j)))}`);
        this.i = j + 1;
        if (el) {
          this.rec!.skip(valueStart + 1, j);
          el.attrs.push({ name: attr, nameSpan, kind: "string", valueSpan: { s: valueStart, e: this.i } });
        }
      } else if (q === "{") {
        const inner = this.container(attr);
        props.push(`${this.key(attr)}: (${inner})`);
        if (el) el.attrs.push({ name: attr, nameSpan, kind: "expr", valueSpan: { s: valueStart, e: this.i } });
      } else if (q === "<") {
        if (el) this.rec!.pendingAttr = attr;
        props.push(`${this.key(attr)}: ${this.element()}`);
        if (el) el.attrs.push({ name: attr, nameSpan, kind: "element", valueSpan: { s: valueStart, e: this.i } });
      } else this.fail(`attribute ${attr} needs a "string" or {expression} value`);
    }
    const children = this.children(tag, el);
    if (el) this.rec!.endElement(el, this.i);
    return `${this.pragma}(${tagExpr}, ${this.propsObject(props)}${children.map((c) => ", " + c).join("")})`;
  }

  private key(attr: string): string {
    return /^[A-Za-z_$][\w$]*$/.test(attr) ? attr : JSON.stringify(attr);
  }

  private propsObject(props: string[]): string {
    return props.length ? `{${props.join(", ")}}` : "null";
  }

  /** Children until `</tag>` (or `</>` for fragments). */
  private children(tag: string, el?: JsxElementScan): string[] {
    const s = this.src;
    const out: string[] = [];
    let text = "";
    let textStart = this.i;
    const flush = () => {
      if (this.rec) this.rec.skip(textStart, this.i);
      const t = jsxText(text);
      if (t) out.push(JSON.stringify(decodeEntities(t)));
      text = "";
    };
    while (this.i < s.length) {
      const c = s[this.i];
      if (c === "<" && s[this.i + 1] === "/") {
        flush();
        const closeStart = this.i;
        this.i += 2;
        this.skipWs();
        const close = s[this.i] === ">" ? "" : this.name();
        this.skipWs();
        if (s[this.i] !== ">") this.fail("expected > after closing tag");
        this.i++;
        if (close !== tag) this.fail(`expected </${tag || ""}> but found </${close}>`);
        if (el) el.close = { s: closeStart, e: this.i };
        return out;
      }
      if (c === "<") {
        flush();
        out.push(this.element());
        textStart = this.i;
        continue;
      }
      if (c === "{") {
        flush();
        const inner = this.container();
        if (inner.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, "").trim()) out.push(`(${inner})`);
        textStart = this.i;
        continue;
      }
      text += c;
      this.i++;
    }
    this.fail(`unclosed <${tag || ""}>`);
  }
}

/** JSX text whitespace rules: trim around line breaks, drop blank lines, join with spaces. */
function jsxText(raw: string): string {
  const lines = raw.split(/\r\n|\n|\r/);
  if (lines.length === 1) return raw;
  return lines
    .map((line, i) => {
      let l = line.replace(/\t/g, " ");
      if (i > 0) l = l.replace(/^ +/, "");
      if (i < lines.length - 1) l = l.replace(/ +$/, "");
      return l;
    })
    .filter((l) => l.length > 0)
    .join(" ");
}
