"""Replace the generated grass, rock, gravel, dirt and tar with Poly Haven photo scans (CC0). Run after gen_textures.py.
usage: photo_textures.py SRC OUT   (SRC holds <name>_diff.jpg, _nor_gl.jpg, _disp.jpg at 1k from dl.polyhaven.org)"""
import sys, numpy as np
from PIL import Image
S, O = sys.argv[1:3]; L = lambda n, m: np.asarray(Image.open(f'{S}/{n}_{m}.jpg').convert('L' if m == 'disp' else 'RGB').resize((1024, 1024)), float) / 255
# layer: source, target mean colour, saturation kept, contrast, quarter turn, normal strength
for k, (n, mean, sat, con, rot, ns) in dict(grass=('forrest_ground_01', (.33, .37, .20), 1.0, 1.15, 0, 1.2), rock=('rock_face_03', (.49, .455, .41), .55, 1.25, 0, 1.5), gravel=('rocky_trail', (.47, .445, .41), .45, 1.3, 1, 1.4), dirt=('rocky_trail', (.47, .39, .31), 1.0, 1.1, 0, 1.2), tar=('asphalt_02', (.33, .325, .315), .4, 1.2, 0, .8)).items():
    c = L(n, 'diff'); q = L(n, 'nor_gl') * 2 - 1; h = L(n, 'disp'); m = c.mean((0, 1)); g = c.mean(-1, keepdims=True); c = np.array(mean) + ((g - g.mean()) + ((c - m) - (g - g.mean())) * sat) * con
    x, y = q[..., 0] * ns, -q[..., 1] * ns
    if rot: c, h, x, y = np.rot90(c), np.rot90(h), np.rot90(y), -np.rot90(x)
    l = np.maximum(1, np.hypot(x, y) / .95); h = (h - h.min()) / np.ptp(h)
    Image.fromarray((np.clip(c, 0, 1) * 255).astype('uint8')).save(f'{O}/{k}_c.jpg', quality=84); Image.fromarray((np.clip(np.stack([x / l * .5 + .5, y / l * .5 + .5, h], -1), 0, 1) * 255).astype('uint8')).save(f'{O}/{k}_n.jpg', quality=86)
