// Gera assets/light.bin (luz por vértice) e os mapas de luz a partir da geometria em js/geo.
// Uso: node tools/bake.mjs <binário do bake.cpp> [gallery|palace] [raios]
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { execFileSync } from 'node:child_process'; import { fileURLToPath } from 'node:url'; import zlib from 'node:zlib';
import * as GG from '../js/geo/gallery-geo.js';
import * as PG from '../js/geo/palace-geo.js';
const [bin, only, rays = '400'] = process.argv.slice(2), OUT = fileURLToPath(new URL('../assets/', import.meta.url)), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bake-'));

const ALB = { stucco: [.78, .75, .69], dado: [.42, .38, .33], gilt: [.55, .42, .22], sky: [0, 0, 0], iron: [.3, .3, .3], marble: [.6, .55, .5], door: [.7, .67, .6], floor: [.36, .23, .13], wall: [.64, .6, .53], stone: [.66, .59, .47], carve: [.68, .61, .49], glass: [.05, .06, .07], slate: [.17, .19, .22], lead: [.3, .33, .36], gold: [.6, .45, .2], dark: [.1, .1, .1] };

class Scene {
  constructor() { this.P = []; this.N = []; this.T = []; this.eP = []; this.eN = []; }
  // extra: só recebe luz, não faz parte da cena traçada
  add(b, dz = 0, extra = false) {
    const r = [extra ? this.eP.length / 3 : this.P.length / 3];
    for (const tag of Object.keys(b.parts)) {
      const g = b.parts[tag], n = g.p.length / 3, base = this.P.length / 3, cen = new Float64Array(n * 4);
      for (let t = 0; t < g.i.length; t += 3) for (const a of [0, 1, 2]) for (const c of [0, 1, 2]) { const q = g.i[t + a] * 4, s = g.i[t + c] * 3; for (let k = 0; k < 3; k++) cen[q + k] += g.p[s + k]; cen[q + 3]++; }
      const P = extra ? this.eP : this.P, N = extra ? this.eN : this.N;
      for (let v = 0; v < n; v++) for (let k = 0; k < 3; k++) { const c = cen[v * 4 + 3] ? cen[v * 4 + k] / cen[v * 4 + 3] : g.p[v * 3 + k]; P.push(g.p[v * 3 + k] * .9 + c * .1 + (k === 2 ? dz : 0)); N.push(g.n[v * 3 + k]); }
      if (!extra) for (let t = 0; t < g.i.length; t += 3) { const c = [0, 1, 2].map(k => g.i[t + k]); this.T.push([c.flatMap(q => [g.p[q * 3], g.p[q * 3 + 1], g.p[q * 3 + 2] + dz]), c.map(q => q + base), ALB[tag], tag === 'sky' ? 5.2 : 0]); }
    }
    r.push(extra ? this.eP.length / 3 : this.P.length / 3); r.extra = extra; return r;
  }
  // superfície em células: vira um mapa de luz w×h
  cells(w, h, at, n, alb) {
    const r = [this.P.length / 3];
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const id = this.P.length / 3; this.P.push(...at((i + .5) / w, (j + .5) / h)); this.N.push(...n);
      const a = at(i / w, j / h), b = at((i + 1) / w, j / h), c = at((i + 1) / w, (j + 1) / h), d = at(i / w, (j + 1) / h);
      const u = b.map((q, k) => q - a[k]), v = d.map((q, k) => q - a[k]), s = (u[1] * v[2] - u[2] * v[1]) * n[0] + (u[2] * v[0] - u[0] * v[2]) * n[1] + (u[0] * v[1] - u[1] * v[0]) * n[2];
      for (const t of s > 0 ? [[a, b, c], [a, c, d]] : [[a, c, b], [a, d, c]]) this.T.push([t.flat(), [id, id, id], alb, 0]);
    }
    r.push(this.P.length / 3); return r;
  }
  run(copies, per, tw, th) {
    const nS = this.P.length / 3, nE = this.eP.length / 3, head = Buffer.alloc(28); [nS, nE, this.T.length, copies, tw, th].forEach((q, k) => head.writeInt32LE(q, k * 4)); head.writeFloatLE(per, 24);
    const T = Buffer.alloc(this.T.length * 64); this.T.forEach(([p, i, a, e], k) => { p.forEach((q, j) => T.writeFloatLE(q, k * 64 + j * 4)); i.forEach((q, j) => T.writeInt32LE(q, k * 64 + 36 + j * 4)); a.forEach((q, j) => T.writeFloatLE(q, k * 64 + 48 + j * 4)); T.writeFloatLE(e, k * 64 + 60); });
    const f = a => Buffer.from(new Float32Array(a).buffer), i = path.join(tmp, 'in'), o = path.join(tmp, 'out');
    fs.writeFileSync(i, Buffer.concat([head, f(this.P.concat(this.eP)), f(this.N.concat(this.eN)), T])); console.log('amostras', nS + nE, 'triângulos', this.T.length);
    execFileSync(bin, [i, o, rays, '5'], { stdio: 'inherit' });
    const d = fs.readFileSync(o), A = new Float32Array(d.buffer, d.byteOffset, d.length / 4);
    this.get = r => A.slice((r[0] + (r.extra ? nS : 0)) * 3, (r[1] + (r.extra ? nS : 0)) * 3); this.tube = A.slice((nS + nE) * 3);
  }
}
// Células enterradas em outra peça não têm luz: copia a dos vizinhos, senão a borda vaza preto na interpolação.
function dilate(A, w, h) {
  for (let it = 0; it < 24; it++) {
    const B = A.slice();
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const q = (j * w + i) * 3; if (A[q + 1] > .05) continue; let n = 0; const c = [0, 0, 0];
      for (const [x, y] of [[i - 1, j], [i + 1, j], [i, j - 1], [i, j + 1]]) { if (x < 0 || y < 0 || x >= w || y >= h) continue; const r = (y * w + x) * 3; if (A[r + 1] > .05) { n++; for (let k = 0; k < 3; k++) c[k] += A[r + k]; } }
      if (n && it < 24) for (let k = 0; k < 3; k++) B[q + k] = c[k] / n;
    }
    A = B;
  }
  return A;
}
const encode = (A, max) => Uint8Array.from(A, v => Math.round(255 * Math.sqrt(Math.min(1, Math.abs(v) / max))));
function png(file, w, h, rgb) {
  const crc = b => { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = c >>> 1 ^ (c & 1 ? 0xEDB88320 : 0); } return ~c >>> 0; };
  const chunk = (t, d) => { const b = Buffer.concat([Buffer.from(t), d]), o = Buffer.alloc(b.length + 8); o.writeUInt32BE(d.length); b.copy(o, 4); o.writeUInt32BE(crc(b), b.length + 4); return o; };
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 2;
  const raw = Buffer.concat(Array.from({ length: h }, (_, j) => Buffer.concat([Buffer.from([0]), Buffer.from(rgb.subarray(j * w * 3, (j + 1) * w * 3))])));
  fs.writeFileSync(OUT + file, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]));
}
function save(name, sets, max) { // todas as malhas de um ambiente em sequência
  const idx = {}, bufs = []; let at = 0;
  for (const [k, A] of Object.entries(sets)) { idx[k] = [at, A.length / 3]; bufs.push(encode(A, max)); at += A.length; }
  fs.writeFileSync(OUT + name + '-light.bin', Buffer.concat(bufs)); fs.writeFileSync(OUT + name + '-light.json', JSON.stringify({ max, ...idx }));
}

if (only !== 'palace') {
  const { G } = GG, s = new Scene(), hz = G.BAY / 2, r = {};
  r.bayHi = s.add(GG.bay(true)); r.archHi = s.add(GG.arch(true), -hz);
  const maps = { floor: s.cells(...G.FL, (u, v) => [(u - .5) * G.W, 0, (v - .5) * G.BAY], [0, 1, 0], ALB.floor) };
  for (const k of [-1, 1]) maps[k < 0 ? 'wall-l' : 'wall-r'] = s.cells(...G.WL, (u, v) => [k * G.HW, G.WALL0 + (G.WALL1 - G.WALL0) * v, (u - .5) * G.BAY], [-k, 0, 0], ALB.wall);
  r.bayLo = s.add(GG.bay(false), 0, true); r.archLo = s.add(GG.arch(false), -hz, true); r.end = s.add(GG.endWall(), -hz, true);
  s.run(3, G.BAY, 256, 96);
  save('gallery', Object.fromEntries(Object.entries(r).map(([k, q]) => [k, s.get(q)])), 3);
  // os dois mapas de parede e o do piso ficam numa imagem só cada
  for (const [k, q] of Object.entries(maps)) { const [w, h] = k === 'floor' ? G.FL : G.WL; png(`gallery-${k}.png`, w, h, encode(dilate(s.get(q), w, h), 3)); }
  png('gallery-tube.png', 256, 96, encode(s.tube, 12));
}
if (only !== 'gallery') {
  const sets = {};
  for (const [name, { build, around = [] }] of Object.entries(PG.MODELS)) {
    const s = new Scene(), r = s.add(build());
    for (const [b, x] of around.map(([f, x]) => [f(), x])) { const o = { parts: {} }; for (const k in b.parts) o.parts[k] = { ...b.parts[k], p: b.parts[k].p.map((q, i) => i % 3 ? q : q + x) }; s.add(o); }
    console.log(name); s.run(0, 1, 0, 0); sets[name] = s.get(r);
  }
  save('palace', sets, 2.5);
}
