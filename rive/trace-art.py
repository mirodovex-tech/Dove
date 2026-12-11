#!/usr/bin/env python3
"""
Trace the approved raccoon (dove3d.glb, rendered from the live app) into
riggable vector parts for the Rive file.

Pipeline:
  segmented image (sem.npy + sil.npy, produced from the GLB's own material
  palette) -> per-region contours -> parts + pivots -> art/dove_art_v2.json

The head/body cut sits at the SHIRT LINE (y=642), not mid-face. Splitting at
y=552 cut straight through the muzzle and left a seam across the chin.
"""
import os
import json
import numpy as np
import cv2

ROOT = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(ROOT, "art", "dove_art_v2.json")

NECK = 642          # top of the shirt: the honest place to divide head from body
TARGET_H = 800

sem = np.load('/tmp/sem.npy')
sil = np.load('/tmp/sil.npy')
H, W = sem.shape
ys, xs = np.where(sil)
x0, x1, y0, y1 = xs.min(), xs.max(), ys.min(), ys.max()
pad = 10
x0, y0 = max(0, x0 - pad), max(0, y0 - pad)
x1, y1 = min(W, x1 + pad), min(H, y1 + pad)
S, K = sem[y0:y1, x0:x1], sil[y0:y1, x0:x1]
h, w = S.shape
sc = TARGET_H / h
AW, AH = int(round(w * sc)), TARGET_H

S2 = cv2.resize(S, (AW, AH), interpolation=cv2.INTER_NEAREST)
K2 = cv2.resize(K.astype(np.uint8), (AW, AH), interpolation=cv2.INTER_NEAREST).astype(bool)


def shapes(mask, eps=0.0015, min_area=200, drop_big_ring=False):
    m = (mask.astype(np.uint8) * 255)
    m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, np.ones((3, 3), np.uint8))
    m = cv2.GaussianBlur(m, (5, 5), 0)
    _, m = cv2.threshold(m, 127, 255, cv2.THRESH_BINARY)
    cs, hier = cv2.findContours(m, cv2.RETR_CCOMP, cv2.CHAIN_APPROX_NONE)
    if hier is None:
        return []
    hier = hier[0]
    items = []
    for i, c in enumerate(cs):
        a = cv2.contourArea(c)
        if a < min_area:
            continue
        ap = cv2.approxPolyDP(c, eps * cv2.arcLength(c, True), True).reshape(-1, 2)
        if len(ap) < 3:
            continue
        items.append(dict(i=i, area=a, pts=[(int(x), int(y)) for x, y in ap], parent=hier[i][3]))
    out = []
    for o in [it for it in items if it['parent'] == -1]:
        if drop_big_ring and o['area'] > 0.25 * (AW * AH):
            continue
        holes = [it['pts'] for it in items if it['parent'] == o['i'] and it['i'] != o['i']]
        out.append(dict(outer=o['pts'], holes=holes))
    return out


fur = (S2 == 4) & K2
shirt = (S2 == 3) & K2
detail = (S2 == 1) & K2

head_zone = np.zeros((AH, AW), bool)
head_zone[:NECK, :] = True
body_zone = ~head_zone


def blob(x, y, ww, hh, pad=14):
    z = np.zeros((AH, AW), bool)
    z[max(0, y - pad):y + hh + pad, max(0, x - pad):x + ww + pad] = True
    return z


eyeR = blob(349, 249, 353, 258)
eyeL = blob(37, 251, 264, 243)
earR = blob(600, 30, 100, 171)
earL = blob(89, 33, 77, 129)
tail_zone = np.zeros((AH, AW), bool)
tail_zone[430:, 720:] = True
mug_zone = np.zeros((AH, AW), bool)
mug_zone[500:680, 60:340] = True

# the eyes are cut OUT of the head mask so they can blink independently
mask_head = (S2 == 2) & K2 & head_zone & ~eyeL & ~eyeR

parts = {
    'headFur':  shapes(fur & head_zone, 0.0014, 300),
    'bodyFur':  shapes(fur & body_zone, 0.0014, 200),
    'headMask': shapes(mask_head, 0.0016, 300),
    'shirt':    shapes(shirt & body_zone, 0.0018, 300),
    'detail':   shapes(detail & head_zone, 0.0024, 120),
    'paws':     shapes(fur & body_zone & ~mug_zone, 0.0026, 60),
}
tail_mask = shapes((S2 == 2) & K2 & tail_zone, 0.0022, 150)
tail_fur = shapes(fur & tail_zone, 0.0022, 150)
ears = {'earL': shapes((S2 == 2) & K2 & earL, 0.0026, 120),
        'earR': shapes((S2 == 2) & K2 & earR, 0.0026, 120)}
# Eye groups are the CHARCOAL mask only. Taking everything non-background made
# them giant white discs that buried the mask (v6). The mask patch is what
# squashes when he blinks; the cream behind it shows through.
eyes = {'eyeL': shapes((S2 == 2) & K2 & eyeL, 0.0022, 200),
        'eyeR': shapes((S2 == 2) & K2 & eyeR, 0.0022, 200)}
mug = shapes((S2 == 2) & K2 & mug_zone, 0.0022, 150) + shapes(fur & mug_zone, 0.0022, 80)

cs, _ = cv2.findContours((K2.astype(np.uint8) * 255), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
big = max(cs, key=cv2.contourArea)
outline = [[(int(x), int(y)) for x, y in
            cv2.approxPolyDP(big, 0.0018 * cv2.arcLength(big, True), True).reshape(-1, 2)]]

RIG = {
    'headPivot': [400, NECK],
    'earLPivot': [118, 160], 'earRPivot': [661, 178],
    'eyeLPivot': [200, 360], 'eyeRPivot': [532, 372],
    'tailPivot': [755, 600], 'mugPivot': [260, 596],
}

art = {
    'w': AW, 'h': AH, 'parts': parts, 'outline': outline,
    'tailMask': tail_mask, 'tailFur': tail_fur, 'ears': ears, 'eyes': eyes,
    'mug': mug, 'rig': RIG,
    'colors': {'fur': 'FFBAB7B0', 'paws': 'FFBAB7B0', 'shirt': 'FFA44338',
               'headMask': 'FF3D4149', 'tailMask': 'FF3D4149', 'detail': 'FF0C0E11',
               'eye': 'FFF7F9F7', 'mug': 'FF3D4149'},
}
os.makedirs(os.path.dirname(OUT), exist_ok=True)
json.dump(art, open(OUT, 'w'))
print(f"wrote {OUT}")
for k, v in parts.items():
    print(f"  {k:9s} {len(v):3d} shapes")
print(f"  tail {len(tail_mask)}  ears {{k: len(v) for k,v in ears.items()}}")
print(f"  eyes {{{', '.join(f'{k}:{len(v)}' for k, v in eyes.items())}}}  mug {len(mug)}  outline {len(outline[0])}")
print(f"  NECK cut at y={NECK}  artboard {AW}x{AH}")
