#!/usr/bin/env python3
"""
Build a self-contained catalog: every image inlined as a data URI.

The in-app preview runs in a sandboxed iframe with no network and no access to
sibling files, so relative <img src="states_x.jpg"> shows nothing. Embedding is
the only way the catalog is actually viewable on the page.
"""
import base64
import io
import os
from PIL import Image

OUT = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(OUT, "index.html")
DST = os.path.join(OUT, "catalog.html")


def jpeg(path, width, quality=84):
    im = Image.open(path).convert("RGB")
    if im.width > width:
        im = im.resize((width, round(im.height * width / im.width)), Image.LANCZOS)
    buf = io.BytesIO()
    im.save(buf, "JPEG", quality=quality, optimize=True)
    b = buf.getvalue()
    print(f"  {os.path.basename(path):34s} {im.size[0]}x{im.size[1]}  {len(b)//1024} KB")
    return "data:image/jpeg;base64," + base64.b64encode(b).decode()


def gif(path, width, every=2, duration=1000 / 30):
    im = Image.open(path)
    frames = []
    for i in range(0, im.n_frames, every):
        im.seek(i)
        f = im.convert("RGB")
        f = f.resize((width, round(f.height * width / f.width)), Image.LANCZOS)
        frames.append(f)
    buf = io.BytesIO()
    # GIF has no alpha to keep here; quantise to 32 colours so the inline payload stays sane
    pal = [f.convert("P", palette=Image.ADAPTIVE, colors=32) for f in frames]
    pal[0].save(buf, format="GIF", save_all=True, append_images=pal[1:],
                duration=duration, loop=0, optimize=True)
    b = buf.getvalue()
    print(f"  {os.path.basename(path):34s} {width}px  {len(frames)} frames  {len(b)//1024} KB")
    return "data:image/gif;base64," + base64.b64encode(b).decode()


def main():
    html = open(SRC).read()
    repl = {
        "dove_all_states.png.jpg": jpeg(os.path.join(OUT, "dove_all_states.png.jpg"), 1000, 80),
        "states_posture.png.jpg": jpeg(os.path.join(OUT, "states_posture.png.jpg"), 680, 78),
        "states_face.png.jpg": jpeg(os.path.join(OUT, "states_face.png.jpg"), 680, 78),
        "states_tail.png.jpg": jpeg(os.path.join(OUT, "states_tail.png.jpg"), 680, 78),
        "states_actions.png.jpg": jpeg(os.path.join(OUT, "states_actions.png.jpg"), 680, 78),
        "compare_live_vs_render.png.jpg": jpeg(os.path.join(OUT, "compare_live_vs_render.png.jpg"), 900, 80),
        "dove_laughing.gif": gif(os.path.join(OUT, "dove_laughing.gif"), 210, every=3),
        "dove_coaching.gif": gif(os.path.join(OUT, "dove_coaching.gif"), 210, every=3),
        "dove_utility.gif": gif(os.path.join(OUT, "dove_utility.gif"), 210, every=3),
    }
    for name, uri in repl.items():
        html = html.replace(f'src="{name}"', f'src="{uri}"')

    assert "src=\"dove_" not in html and "src=\"states_" not in html, "un-embedded image left"
    open(DST, "w").write(html)
    print(f"\nwrote {DST}  {os.path.getsize(DST)/1024/1024:.2f} MB")


if __name__ == "__main__":
    main()
