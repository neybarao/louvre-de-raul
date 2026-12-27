# Gera as texturas de materiais em assets/ (procedurais, sem fotos). Uso: python3 tools/textures.py
# *-a.webp = cor (sRGB); *-n.webp = normal em RG e rugosidade em B.
import numpy as np, os
from PIL import Image, ImageDraw
OUT = os.path.join(os.path.dirname(__file__), '..', 'assets')
R = np.random.default_rng(7)

def noise(n, beta, lo=1, hi=None, ax=1., ay=1.):
    """ruído 1/f^beta que se repete sem emenda; ax/ay esticam o grão"""
    f = np.fft.fftfreq(n) * n
    fx, fy = np.meshgrid(f * ax, f * ay)
    r = np.hypot(fx, fy); r[0, 0] = 1
    a = r ** (-beta / 2.) * (r >= lo)
    if hi: a = a * np.exp(-(r / hi) ** 2)
    z = np.fft.ifft2(a * np.exp(2j * np.pi * R.random((n, n)))).real
    return (z / z.std()).astype(np.float32)

def save(name, rgb, h, rough, k, q=88, nsize=None):
    im = Image.fromarray((np.clip(rgb, 0, 1) * 255).astype(np.uint8)); im.save(f'{OUT}/{name}-a.webp', quality=q, method=6)
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * k; dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * k
    l = np.sqrt(dx * dx + dy * dy + 1)
    n = np.stack([-dx / l * .5 + .5, dy / l * .5 + .5, np.clip(rough, 0, 1)], -1)
    im = Image.fromarray((n * 255).astype(np.uint8))
    if nsize: im = im.resize((nsize, nsize), Image.LANCZOS)
    im.save(f'{OUT}/{name}-n.webp', quality=q, method=6)

def col(hexs): return np.array([[int(h[i:i+2], 16) / 255 for i in (0, 2, 4)] for h in hexs], np.float32)

def parquet(n=2048, cols=4, rows=26):
    # ponto de Hungria: tábuas inclinadas que se encontram em espinha. Cobre 2,4 m x 2,4 m.
    y, x = np.mgrid[0:n, 0:n].astype(np.float32) / n
    c = np.floor(x * cols).astype(int); fx = x * cols - c
    s = np.where(c % 2, 1, -1); sh = 4 / rows * 1.0
    yy = y * rows + s * (fx - .5) * sh * rows * .9
    k = np.floor(yy).astype(int); fy = yy - k; idx = (k % rows) * cols + c
    m = rows * cols; tone = R.random(m)[idx]; hue = R.random(m)[idx]; tx, ty = (R.random(m) - .5)[idx], (R.random(m) - .5)[idx]
    # veio ao longo da tábua
    off = R.random(m)[idx]; u = x * cols * .6 - fy * 0; w = fy
    g1 = noise(1024, 1.6, 1, 260, 1.4, .10); g2 = noise(1024, 1.0, 6, 400, 1., .06)
    U = ((x * .55 + off) * 1024).astype(int) % 1024; V = ((yy / rows * .8 + off * 7) * 1024).astype(int) % 1024
    grain = g1[V, U]; fine = g2[(V * 2) % 1024, U]
    base = col(['8a5f3a', 'a87a4c', '9a6b42', '7a5233'])
    t = tone * 3; i = np.minimum(t.astype(int), 2); f = (t - i)[..., None]
    rgb = base[i] * (1 - f) + base[i + 1] * f
    rgb = rgb * (1 + .075 * grain + .05 * fine)[..., None] * np.stack([1 + .04 * (hue - .5), np.ones_like(hue), 1 - .10 * (hue - .5)], -1)
    d = np.minimum(np.minimum(fy, 1 - fy) / rows * n, np.minimum(fx, 1 - fx) / cols * n)
    gap = np.clip(1.6 - d, 0, 1); rgb *= (1 - .62 * gap)[..., None]
    wear = noise(n, 2.4, 1, 40)
    rough = .30 + .05 * wear + .05 * grain * .5 + .35 * gap + .08 * (hue - .5)
    h = -.9 * gap + .05 * grain + .03 * fine
    # cada tábua assenta com uma inclinação mínima: quebra o reflexo como num piso real
    h = h + (tx * fx * n / cols + ty * fy * n / rows) * .010
    save('parquet', rgb, h, rough, .5, 80, 1024)

def ashlar(n=1024):  # calcário em blocos; cobre 4 m x 4 m
    y, x = np.mgrid[0:n, 0:n].astype(np.float32) / n
    rows = 8; r = np.floor(y * rows).astype(int); xx = x * 4 + (r % 2) * .5; c = np.floor(xx).astype(int) % 4
    fx = xx - np.floor(xx); fy = y * rows - r; idx = r * 4 + c
    tone = R.random(rows * 4)[idx]; hue = R.random(rows * 4)[idx]
    d = np.minimum(np.minimum(fx, 1 - fx) / 4, np.minimum(fy, 1 - fy) / rows) * n; j = np.clip(1.5 - d, 0, 1)
    a, b, cc = noise(n, 2.2), noise(n, .8, 8), noise(n, 1.8, 2, 200, 3, .5)
    v = .80 + .06 * (tone - .5) + .022 * a + .016 * b + .018 * cc
    rgb = v[..., None] * np.array([1, .925, .78], np.float32) * (1 + np.stack([hue * 0, hue * .015, hue * .05], -1))
    rgb *= (1 - .22 * j)[..., None]
    save('ashlar', rgb, -1.0 * j + .10 * b + .1 * a, .86 + .03 * b, .6, 85)

def marble(n=1024):  # cobre 2 m x 2 m
    y, x = np.mgrid[0:n, 0:n].astype(np.float32) / n
    w1, w2, w3 = noise(n, 3.4), noise(n, 3.2, 2), noise(n, 1.4, 6)
    v1 = 1 - np.abs(np.sin(2 * np.pi * (x + 2 * y) + 1.7 * w1 + .5 * w2)); v2 = 1 - np.abs(np.sin(2 * np.pi * (3 * x - 2 * y) + 2.2 * w2))
    v1, v2 = v1 ** 14, v2 ** 22
    cloud = np.clip(.5 + .22 * w1 + .1 * w3, 0, 1)[..., None]
    rgb = col(['a08a7c'])[0] * (1 - cloud) + col(['bfae9d'])[0] * cloud
    rgb = rgb * (1 - .30 * v2[..., None]) + col(['efe6da'])[0] * .55 * v1[..., None] * (1 - .3 * v2[..., None])
    save('marble', rgb, .02 * w3, .17 + .04 * w3, .3, 85)

def plaster(n=512):  # cinza neutro multiplicado pela cor do material; cobre 3 m x 3 m
    a, b = noise(n, 2.4), noise(n, .6, 10)
    v = .94 + .010 * a + .007 * b
    save('plaster', np.repeat(v[..., None], 3, -1), .13 * b + .12 * a, .82 + .04 * a, .5, 85)

def slate(n=1024):  # cobre 3 m x 3 m
    y, x = np.mgrid[0:n, 0:n].astype(np.float32) / n
    rows, cols = 18, 12; r = np.floor(y * rows).astype(int); xx = x * cols + (r % 2) * .5; c = np.floor(xx).astype(int) % cols
    fx = xx - np.floor(xx); fy = y * rows - r; idx = r * cols + c; m = rows * cols
    tone, hue = R.random(m)[idx], R.random(m)[idx]; a, b = noise(n, 2), noise(n, 1, 6)
    e = np.clip(1.6 - np.minimum(fx, 1 - fx) / cols * n, 0, 1); lip = np.clip(1 - (1 - fy) / rows * n / 5, 0, 1)
    v = (.36 + .13 * (tone - .5) + .015 * a + .02 * b) * (1 - .5 * e) * (1 - .5 * lip)
    rgb = v[..., None] * np.array([.93, 1.0, 1.10], np.float32) * (1 + .06 * np.stack([hue - .5, hue * 0, .5 - hue], -1))
    save('slate', rgb, fy * 5 - 2 * e + .3 * b, .52 + .12 * (hue - .5) + .04 * b, .22, 85)

def setts(n=2048):  # paralelepípedos de granito com faixas; cobre 6 m x 6 m
    im = Image.new('L', (n, n), 0); y, x = np.mgrid[0:n, 0:n].astype(np.float32) / n
    rows = 44; wob = noise(n, 2.6, 3, 40) * .0011
    yy = (y + wob) * rows; r = np.floor(yy).astype(int); jit = R.random(rows)
    cols = 30; xx = (x + wob[::-1]) * cols + jit[r % rows] + .10 * np.sin(2 * np.pi * (x * 5 + jit[r % rows] * 9)); c = np.floor(xx).astype(int) % cols
    fx, fy = xx - np.floor(xx), yy - r; idx = (r % rows) * cols + c; m = rows * cols
    tone, hue = R.random(m)[idx], R.random(m)[idx]
    d = np.minimum(np.minimum(fx, 1 - fx) / cols, np.minimum(fy, 1 - fy) / rows) * n
    joint = np.clip((5.5 - d) / 3.5, 0, 1); dome = np.clip(d / 22, 0, 1) ** .6
    a, b, sp = noise(n, 2.2), noise(n, .7, 12), noise(n, 0, 60)
    v = (.50 + .15 * (tone - .5) + .02 * a + .03 * b + .028 * sp) * (1 - .45 * joint)
    rgb = v[..., None] * np.array([1.03, .985, .91], np.float32) * (1 + .09 * np.stack([hue - .5, hue * 0, .5 - hue], -1))
    save('setts', rgb, dome * 5 + .25 * b - 2 * joint + 1.4 * (tone - .5) * dome, .72 + .05 * b + .14 * joint - .1 * (hue - .5), .28, 70, 1024)

if __name__ == '__main__':
    import sys
    for f in (parquet, ashlar, marble, plaster, slate, setts):
        if len(sys.argv) < 2 or f.__name__ in sys.argv[1:]: f(); print(f.__name__)
