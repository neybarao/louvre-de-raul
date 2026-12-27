# Converte a saída de sky.cpp em assets/sky.webp (raiz quadrada, máximo 4). Uso: python3 tools/sky.py ceu.raw 3072 768
import sys, os, numpy as np
from PIL import Image
f, w, h = sys.argv[1], int(sys.argv[2]), int(sys.argv[3])
a = np.sqrt(np.clip(np.fromfile(f, np.float32).reshape(h, w, 3) / 4, 0, 1)); a = a * 255 + np.random.default_rng(1).random(a.shape) - .5
im = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).resize((4096, 1024), Image.LANCZOS)
im.save(os.path.join(os.path.dirname(__file__), '..', 'assets', 'sky.webp'), quality=88, method=6)
