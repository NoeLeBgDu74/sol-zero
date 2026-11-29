"""Génère les icônes de l'appli (PWA) : python tools/make_icons.py"""
import os
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'icons')
os.makedirs(OUT, exist_ok=True)


def icon(size, maskable=False):
    im = Image.new('RGB', (size, size), (11, 15, 30))
    d = ImageDraw.Draw(im)
    pad = size * (0.2 if maskable else 0.1)
    s = (size - 2 * pad)
    # dégradé du vide
    for i in range(size):
        a = 0.3 * (i / size) ** 2
        d.line([(0, i), (size, i)], fill=(int(11 + (255 - 11) * a), int(15 + (90 - 15) * a), int(30 + (150 - 30) * a)))
    b = s * 0.38
    # bloc bleu (bas gauche) et orange (haut droite)
    x1, y1 = pad + s * 0.08, pad + s * 0.5
    d.rounded_rectangle([x1, y1, x1 + b, y1 + b], radius=b * 0.12, fill=(47, 214, 255), outline=(190, 245, 255), width=max(1, int(size / 64)))
    x2, y2 = pad + s * 0.54, pad + s * 0.16
    d.rounded_rectangle([x2, y2, x2 + b, y2 + b], radius=b * 0.12, fill=(255, 122, 47), outline=(255, 210, 170), width=max(1, int(size / 64)))
    return im


for n in (180, 192, 512):
    icon(n).save(os.path.join(OUT, f'icon-{n}.png'))
icon(512, True).save(os.path.join(OUT, 'icon-maskable.png'))
print('icônes OK')
