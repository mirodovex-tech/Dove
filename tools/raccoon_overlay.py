"""Build the Android overlay sprite sheet from the ACCEPTED RACCOON TRACE.

Why this exists: the overlay was still shipping 72x102 pixel sprites of the
old brown chipmunk in the NXL hoodie. That character was rejected and every
other surface (3D model, 2D fallback) moved to the traced raccoon — so the
phone's home screen was introducing the user to a stranger.

Run: python3 raccoon_overlay.py

Reads  : dove-decisions/chipmunk/dove_traced.svg   (source of truth)
Writes : dove-decisions/chipmunk/motion3/sprites.json
         dove-decisions/chipmunk/motion3/dex_sheet_1x.png

The output contract is unchanged: 19 named poses, PNG with real alpha, both
t0..t6 visemes and the named moods, no background of any kind. The overlay
page and the Java window already expect exactly this.
"""
import base64
import io
import json
import os
import pathlib
import re

from PIL import Image, ImageChops, ImageDraw

ROOT = pathlib.Path(__file__).resolve().parents[2]
SVG = ROOT / "dove-decisions/chipmunk/dove_traced.svg"
OUT = ROOT / "dove-decisions/chipmunk/motion3"

# ---------------------------------------------------------------- trace layers

def load_layers():
    """Pull the five traced paths out of the SVG, in paint order."""
    src = SVG.read_text()
    layers = []
    for m in re.finditer(r'<path([^>]*)>', src):
        attrs = m.group(1)
        fill = re.search(r'fill="([^"]*)"', attrs)
        d = re.search(r'd="([^"]*)"', attrs)
        if fill and d:
            layers.append((fill.group(1), d.group(1)))
    if len(layers) != 5:
        raise SystemExit(f"expected 5 trace layers, found {len(layers)}")
    return layers


def render_trace(svg_text, size):
    """Rasterise an SVG string to RGBA at `size` px square.

    Uses cairosvg when available. Falls back to an error rather than silently
    producing a wrong image — a blank sheet would look like a "working" build.
    """
    try:
        import cairosvg
    except ImportError as e:  # pragma: no cover
        raise SystemExit(
            "cairosvg is required to rasterise the trace: pip install cairosvg"
        ) from e
    png = cairosvg.svg2png(bytestring=svg_text.encode(), output_width=size,
                           output_height=size)
    return Image.open(io.BytesIO(png)).convert("RGBA")


def make_transparent(im):
    """Remove the trace's own cream backing so the character floats.

    The traced SVG paints a full-bleed <rect fill="#FBF7EE">. On the overlay
    that would be a cream box around him — the exact thing the user asked me
    to make sure never happens. The backing is torn out by flood-filling from
    the border, so cream *inside* the character (muzzle, chest, tail bands)
    survives untouched.
    """
    from collections import deque
    px = im.load()
    w, h = im.size
    # The backing colour, sampled from a corner.
    target = px[0, 0][:3]

    def is_backing(c):
        return all(abs(c[i] - target[i]) <= 10 for i in range(3)) and c[3] > 200

    seen = bytearray(w * h)
    q = deque()
    for x in range(w):
        for y in (0, h - 1):
            if not seen[y * w + x] and is_backing(px[x, y]):
                seen[y * w + x] = 1
                q.append((x, y))
    for y in range(h):
        for x in (0, w - 1):
            if not seen[y * w + x] and is_backing(px[x, y]):
                seen[y * w + x] = 1
                q.append((x, y))

    while q:
        x, y = q.popleft()
        px[x, y] = (0, 0, 0, 0)
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            nx, ny = x + dx, y + dy
            if 0 <= nx < w and 0 <= ny < h and not seen[ny * w + nx]:
                if is_backing(px[nx, ny]):
                    seen[ny * w + nx] = 1
                    q.append((nx, ny))
    return im


# ------------------------------------------------------------------- the poses

def draw_face(base, expr="idle", mouth="rest", glance=0):
    """Overlay the acting layer: eyes, brows, mouth.

    Measured off the trace, not invented (scipy blob analysis of the white
    layer at 600 px):

        left sclera   centre (16.4, 35.8)  x[11.7, 22.3]  y[33.5, 38.3]
        right sclera  centre (41.5, 36.0)  x[36.0, 48.3]  y[33.3, 39.0]
        mouth         (30.0, 50.5)

    The first attempt drew its own eyes at y=31.4 — 4.6 units too high — and
    the result read as a character with four eyes. The trace's eyes are good;
    the rule now is that this layer DRAW NOTHING unless the expression needs
    the eyes to change. 'half' (his default) is a no-op.
    """
    im = base.copy()
    d = ImageDraw.Draw(im)
    S = im.width / 100.0  # trace units -> pixels

    def P(x, y):
        return (x * S, y * S)

    # [centre_x, centre_y, half_width, half_height] of each sclera
    EYES = [(16.4, 35.8, 5.3, 2.4), (41.5, 36.0, 6.2, 2.85)]
    INK = (17, 17, 17, 255)
    MASK = (51, 53, 63, 255)
    PUPIL = (26, 34, 48, 255)
    MOUTHDARK = (58, 17, 20, 255)
    TONGUE = (158, 61, 71, 255)

    def eye_box(cx, cy, hw, hh):
        return [P(cx - hw, cy - hh), P(cx + hw, cy + hh)]

    # ------------------------------------------------------------------ eyes
    for (cx, cy, hw, hh) in EYES:
        if expr in ("closed", "sleep", "happy"):
            # shut: one proud bar, drawn slightly wider than the sclera
            d.line([P(cx - hw - 0.9, cy), P(cx + hw + 0.9, cy)], fill=INK,
                   width=max(3, int(2.4 * S)))
        elif expr == "bored":
            # lid pulled down over the top two thirds
            d.rectangle([P(cx - hw - 0.3, cy - hh - 0.6), P(cx + hw + 0.3, cy - 0.1)],
                        fill=MASK)
            d.line([P(cx - hw - 0.4, cy - 0.1), P(cx + hw + 0.4, cy - 0.1)],
                   fill=INK, width=max(1, int(0.6 * S)))
            d.ellipse(eye_box(cx, cy + 0.5, 1.5, 1.5), fill=PUPIL)
        elif expr in ("wide", "poke"):
            # startled: bigger iris, more white showing
            d.ellipse(eye_box(cx, cy, 2.3, 2.2), fill=PUPIL)
            d.ellipse(eye_box(cx - 0.5, cy - 0.6, 0.9, 0.9), fill=(255, 255, 255, 255))
        elif glance:
            # look to one side: shift the traced pupil, which is the whole
            # point of a glance
            gx = cx + glance * 1.6
            d.ellipse(eye_box(gx, cy + 0.3, 1.7, 1.8), fill=PUPIL)
        elif expr == "sad":
            # inner corners up, outer down — a droop line per eye
            inner = cx + hw if cx < 30 else cx - hw
            outer = cx - hw if cx < 30 else cx + hw
            d.line([P(outer, cy - 0.4), P(inner, cy + 0.5)], fill=INK,
                   width=max(1, int(0.6 * S)))
        # 'half', 'smug', 'open': the trace already does this. Draw nothing.

    # ---------------------------------------------------------------- brows
    if expr in ("smug", "bored"):
        d.line([P(9.5, 30.6), P(22.5, 28.8)], fill=INK, width=max(2, int(1.2 * S)))
        d.line([P(35.5, 28.8), P(48.5, 30.6)], fill=INK, width=max(2, int(1.2 * S)))
    elif expr == "sad":
        d.line([P(9.5, 28.6), P(22.5, 31.2)], fill=INK, width=max(2, int(1.2 * S)))
        d.line([P(35.5, 31.2), P(48.5, 28.6)], fill=INK, width=max(2, int(1.2 * S)))
    elif expr == "open":
        d.line([P(9.5, 29.8), P(22.5, 28.6)], fill=INK, width=max(2, int(1.0 * S)))
        d.line([P(35.5, 28.6), P(48.5, 29.8)], fill=INK, width=max(2, int(1.0 * S)))

    # ---------------------------------------------------------------- mouth
    mx, my = 30.0, 50.5
    OPEN = {
        "rest": 0.0, "flat": 0.0, "smirk": 0.12, "closed": 0.0,
        "small": 0.32, "medium": 0.52, "wide": 0.78,
        "round": 0.62, "open": 0.85, "teeth": 0.66,
    }
    # SIZED FOR 46dp. The first pass used the trace's own mouth size (~2.4
    # units wide), which is 3 px at overlay scale — measured as 0.13% of the
    # sprite changing, i.e. invisible. The acting layer is deliberately drawn
    # LARGER than the traced lines so the movement survives being shrunk to an
    # icon. He is meant to read as alive at arm's length, not be geometrically
    # faithful to a 652px reference.
    amt = OPEN.get(mouth, 0.0)
    if amt <= 0.02:
        d.line([P(mx - 3.2, my), P(mx + 3.2, my)], fill=INK,
               width=max(2, int(1.15 * S)))
    elif mouth == "smirk":
        d.arc([P(mx - 4.4, my - 2.6), P(mx + 4.4, my + 3.0)], 20, 160,
              fill=INK, width=max(2, int(1.15 * S)))
    else:
        h = max(2.0, 8.0 * amt)
        w = 4.6 - 1.2 * amt          # rounder when wide open
        d.ellipse([P(mx - w, my - h / 2), P(mx + w, my + h / 2)],
                  fill=MOUTHDARK, outline=INK, width=max(1, int(0.5 * S)))
        if amt > 0.4:
            d.ellipse([P(mx - w * 0.58, my + 0.4), P(mx + w * 0.58, my + h / 2 - 0.5)],
                      fill=TONGUE)
        if mouth == "teeth":
            d.rectangle([P(mx - w * 0.85, my - h / 2 + 0.4),
                         P(mx + w * 0.85, my - h / 2 + 1.8)],
                        fill=(255, 255, 255, 255))

    return im


POSES = {
    "float":  dict(expr="half",   mouth="smirk"),
    "float2": dict(expr="half",   mouth="rest"),
    "idle":   dict(expr="half",   mouth="rest"),
    "glance": dict(expr="half",   mouth="smirk", glance=1),
    "smug":   dict(expr="smug",   mouth="smirk"),
    "happy":  dict(expr="happy",  mouth="medium"),
    "bored":  dict(expr="bored",  mouth="flat"),
    "shrug":  dict(expr="open",   mouth="flat"),
    "sleep":  dict(expr="sleep",  mouth="flat"),
    "blink":  dict(expr="closed", mouth="smirk"),
    "poke":   dict(expr="wide",   mouth="small"),
    "sad":    dict(expr="sad",    mouth="rest"),
    "look":   dict(expr="half",   mouth="flat",  glance=-1),
    "t0":     dict(expr="open",   mouth="rest"),
    "t1":     dict(expr="closed", mouth="closed"),
    "t2":     dict(expr="open",   mouth="small"),
    "t3":     dict(expr="open",   mouth="medium"),
    "t4":     dict(expr="open",   mouth="wide"),
    "t5":     dict(expr="open",   mouth="round"),
    "t6":     dict(expr="open",   mouth="teeth"),
}


def main():
    svg_text = SVG.read_text()
    # Render big and downsample: the trace is polygon soup at 100 units, and
    # rasterising at final size gives ragged edges.
    BIG = 400
    base = render_trace(svg_text, BIG)
    base = make_transparent(base)

    # Crop to the character, once, for every pose (union crop) so he never
    # jumps between frames.
    bbox = base.getbbox()
    if not bbox:
        raise SystemExit("trace rendered blank — refusing to ship empty sprites")
    pad = 4
    bbox = (max(0, bbox[0] - pad), max(0, bbox[1] - pad),
            min(base.width, bbox[2] + pad), min(base.height, bbox[3] + pad))
    base = base.crop(bbox)
    print("character crop:", base.size)

    # Final sprite size: taller than wide, matching SPRITE_ASPECT = 102/72.
    TW, TH = 144, 204
    frames = {}
    for name, spec in POSES.items():
        face = draw_face(base, **spec)
        # fit inside target box preserving aspect
        im = face.copy()
        im.thumbnail((TW, TH), Image.LANCZOS)
        canvas = Image.new("RGBA", (TW, TH), (0, 0, 0, 0))
        canvas.alpha_composite(im, ((TW - im.width) // 2, (TH - im.height) // 2))
        frames[name] = canvas

    # --- verify: alpha everywhere, nothing opaque in the background
    for n, im in frames.items():
        a = im.getchannel("A")
        corners = [im.getpixel(p)[3] for p in
                   [(0, 0), (im.width - 1, 0), (0, im.height - 1),
                    (im.width - 1, im.height - 1)]]
        if max(corners) > 8:
            raise SystemExit(f"{n}: corner is opaque — a background box would show")
        if a.getextrema()[1] < 250:
            raise SystemExit(f"{n}: sprite has no opaque pixels — blank frame")

    OUT.mkdir(parents=True, exist_ok=True)
    js = {n: base64.b64encode(_png(im)).decode() for n, im in frames.items()}
    (OUT / "sprites.json").write_text(json.dumps(js))

    cols = 7
    rows = (len(frames) + cols - 1) // cols
    sheet = Image.new("RGB", (cols * (TW + 6), rows * (TH + 18)), (16, 20, 24))
    d = ImageDraw.Draw(sheet)
    for i, (n, im) in enumerate(frames.items()):
        x = (i % cols) * (TW + 6)
        y = (i // cols) * (TH + 18)
        sheet.paste(im, (x + 3, y + 3), im)
        d.text((x + 6, y + TH + 5), n, fill=(160, 180, 200))
    sheet.save(OUT / "dex_sheet_1x.png")
    print(f"sprites.json: {len(js)} poses, {TW}x{TH}, transparent background")
    print(f"sheet: {(OUT / 'dex_sheet_1x.png')}  {sheet.size}")


def _png(im):
    b = io.BytesIO()
    im.save(b, "PNG")
    return b.getvalue()


if __name__ == "__main__":
    main()
