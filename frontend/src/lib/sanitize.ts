const SCRIPT_BLOCK_RE = /<script\b[^>]*>[\s\S]*?<\/script>/gi;
const DANGEROUS_TAG_RE = /<\/?(?:script|iframe|object|embed|applet|meta|link|base|form|svg|math|style)\b[^>]*>/gi;
const HTML_TAG_RE = /<\/?[a-z][a-z0-9-]*(?:\s+[^>]*)?>/gi;
const EVENT_HANDLER_RE = /\bon[a-z]{2,20}\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi;
const JS_PROTO_RE = /(?:javascript|vbscript|data:text\/html)\s*:/gi;
const CONTROL_CHARS_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

/**
 * Strips script/HTML tags, inline handlers, and control characters on client inputs
 * prior to submission or display.
 */
export function sanitizePlainText(value: string): string {
  return value
    .replace(CONTROL_CHARS_RE, '')
    .replace(SCRIPT_BLOCK_RE, '')
    .replace(DANGEROUS_TAG_RE, '')
    .replace(HTML_TAG_RE, '')
    .replace(EVENT_HANDLER_RE, '')
    .replace(JS_PROTO_RE, '')
    .trim();
}

export function sanitizeHttpUrl(value: string): string | null {
  const cleaned = value.replace(CONTROL_CHARS_RE, '').trim();
  if (!cleaned) return null;
  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function validatePasswordStrength(password: string): {
  valid: boolean;
  checks: {
    length: boolean;
    upper: boolean;
    lower: boolean;
    number: boolean;
    special: boolean;
  };
} {
  const checks = {
    length: password.length >= 8 && password.length <= 128,
    upper: /[A-Z]/.test(password),
    lower: /[a-z]/.test(password),
    number: /\d/.test(password),
    special: /[^A-Za-z0-9]/.test(password),
  };
  return {
    valid: checks.length && checks.upper && checks.lower && checks.number && checks.special,
    checks,
  };
}
