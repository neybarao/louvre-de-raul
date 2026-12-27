import { Builder, capital, shaftRuns, baseRuns, detail, withDetail } from './builder.js';

// Fachadas da Cour Napoléon. Coordenadas locais: x ao longo da parede, y para cima, z para o pátio.
// Real: estátuas de 3,15 m a cerca de 12 m do chão. Os demais níveis são estimados.
export const Y = { ORD: 8.9, TER: 10.5, STAT: 11.9, ENT2: 17.0, TOP: 18.6, ROOF: 19.2 };
export const BAYW = 6;
const Z = [0, 0, 1], UP = [0, 1, 0], DN = [0, -1, 0], BACK = -2.6;

const ENT1 = [[0, 8.9], [.1, 8.9], [.1, 9.12], [.15, 9.14], [.15, 9.36], [.22, 9.42], [.1, 9.46], [.1, 9.9], [.22, 9.98], [.26, 10.08], [.72, 10.1], [.76, 10.26], [.88, 10.4], [.88, 10.5], [0, 10.52]];
const ENT2 = ENT1.map(([o, y]) => [o, y + 8.1]);

// parede plana em z com furos em arco ou retos: open = [{x, w (meia largura), y0, y1 (topo ou nascença), arch}]
function wall(b, x0, x1, y0, y1, z, open, max = 1.6) {
  let x = x0;
  for (const o of open) {
    const l = o.x - o.w, r = o.x + o.w;
    b.quad([x, y0, z], [l, y0, z], [l, y1, z], [x, y1, z], Z, max);
    if (o.y0 > y0) b.quad([l, y0, z], [r, y0, z], [r, o.y0, z], [l, o.y0, z], Z, max);
    const top = t => o.arch ? o.y1 + Math.sqrt(Math.max(0, 1 - t * t)) * o.w : o.y1;
    b.grid((u, v) => { const t = o.arch ? -Math.cos(u * Math.PI) : u * 2 - 1, h = top(t); return [o.x + t * o.w, h + (y1 - h) * v, z]; }, o.arch ? (detail.hi ? 12 : 6) : 1, detail.hi ? 2 : 1, () => Z);
    x = r;
  }
  b.quad([x, y0, z], [x1, y0, z], [x1, y1, z], [x, y1, z], Z, max);
}
// miolo do vão: ombreiras, vidro recuado e caixilhos
function reveal(b, o, z, d, { glass = true, nx = 2, ny = 4 } = {}) {
  const { x, w, y0, y1 } = o, zb = z - d, top = o.arch ? y1 + w : y1;
  b.use('stone');
  for (const s of [-1, 1]) b.quad([x + s * w, y0, z], [x + s * w, y0, zb], [x + s * w, y1, zb], [x + s * w, y1, z], [-s, 0, 0], 1.4);
  if (o.arch) b.grid((u, v) => [x + w * Math.cos(u * Math.PI), y1 + w * Math.sin(u * Math.PI), z - d * v], detail.hi ? 12 : 6, 1, p => [x - p[0], y1 - p[1], 0]);
  else b.quad([x - w, y1, z], [x + w, y1, z], [x + w, y1, zb], [x - w, y1, zb], DN, 2);
  if (y0 > .1) b.quad([x - w, y0, z], [x + w, y0, z], [x + w, y0, zb], [x - w, y0, zb], UP, 2);
  if (!glass) return;
  b.use('glass').quad([x - w, y0, zb], [x + w, y0, zb], [x + w, top, zb], [x - w, top, zb], Z, 3);
  b.use('carve'); const t = .05, h = o.arch ? y1 : top;
  for (const [q, e] of [[-w, .12], [w - .12, .12]]) b.box(x + q, x + q + e, y0, h, zb, zb + .07, 'yYz', 4);
  b.box(x - w, x + w, y0, y0 + .5, zb, zb + .07, 'xXyz', 4);
  for (let k = 1; k < nx * 2; k++) b.box(x - w + k * w / nx - (k === nx ? t * 1.4 : t / 2), x - w + k * w / nx + (k === nx ? t * 1.4 : t / 2), y0, h + (o.arch ? w * .9 : 0), zb, zb + .06, 'yYz', 6);
  for (let k = 1; k <= ny; k++) b.box(x - w, x + w, y0 + (h - y0) * k / ny - t, y0 + (h - y0) * k / ny + t, zb, zb + .06, 'xXz', 6);
}
const archivolt = (b, x, w, y, z, t = .34, n = 14) => { b.use('carve'); if (!detail.hi) n = 6; b.arc([[t, 0], [t, .1], [t * .45, .1], [t * .4, .05], [0, .05], [0, 0]].map(([r, q]) => [r, q + z]), x, y, w, w, 0, Math.PI, n); b.box(x - .22, x + .22, y + w - .05, y + w + .62, z, z + .24, 'z', 2); };
function pediment(b, x, w, y, h, z, d, round) { // frontão triangular ou curvo
  const f = round ? t => h * (1 - t * t) : t => h * (1 - Math.abs(t)), n = round ? 10 : 2;
  b.use('carve').box(x - w, x + w, y, y + .16, z, z + d, 'z', 4);
  b.grid((u, v) => { const t = u * 2 - 1; return [x + t * w * .92, y + .16 + f(t) * v, z + d * .35]; }, n, 1, () => Z);
  for (const [k, q] of [[.16, d], [.3, d * 1.15]]) b.grid((u, v) => { const t = u * 2 - 1; return [x + t * w, y + f(t) + k + v * .15, z + q]; }, n, 1, () => Z);
  b.grid((u, v) => { const t = u * 2 - 1; return [x + t * w, y + f(t) + .16, z + d * v]; }, n, 1, () => DN);
  b.grid((u, v) => { const t = u * 2 - 1; return [x + t * w, y + f(t) + .45, z + d * 1.15 * v]; }, n, 1, () => UP);
}
function window2(b, x, w, y0, y1, z, round) { // janela nobre com moldura, consolos e frontão
  const o = { x, w, y0, y1 }; reveal(b, o, z, .5, { nx: 1, ny: 4 }); b.use('carve');
  for (const s of [-1, 1]) { b.box(...(s < 0 ? [x - w - .32, x - w] : [x + w, x + w + .32]), y0 - .1, y1 + .3, z, z + .13, 'yz', 2); b.box(...(s < 0 ? [x - w - .55, x - w - .32] : [x + w + .32, x + w + .55]), y1 - .5, y1 + .42, z, z + .4, 'z', 2); }
  b.box(x - w, x + w, y1, y1 + .3, z, z + .13, 'zxXY', 2); b.box(x - w - .45, x + w + .45, y0 - .3, y0 - .08, z, z + .28, 'z', 2);
  pediment(b, x, w + .68, y1 + .42, round ? .72 : .85, z, .48, round);
}
const dentils = (b, x0, x1, y, z, step, [w, h, d]) => { if (!detail.hi) return; const n = Math.round((x1 - x0) / step); for (let k = 0; k < n; k++) { const x = x0 + (k + .5) * (x1 - x0) / n; b.box(x - w / 2, x + w / 2, y, y + h, z, z + d, 'zY', 2); } };

function column(b, x, z, r, y0, y1, { ped = 0, seg = 14, flute = false } = {}) {
  b.use('carve'); if (ped) { b.box(x - r * 1.55, x + r * 1.55, y0, y0 + ped, z - r * 1.55, z + r * 1.55, 'y', 1.2); b.box(x - r * 1.75, x + r * 1.75, y0 + ped - .16, y0 + ped, z - r * 1.75, z + r * 1.75, '', 2); b.box(x - r * 1.75, x + r * 1.75, y0, y0 + .3, z - r * 1.75, z + r * 1.75, 'y', 2); }
  const a = y0 + ped, h = r * 2.2;
  b.lathe(x, z, baseRuns(r, a, r * .9), seg);
  b.lathe(x, z, shaftRuns(r, a + r * .9, y1 - h, 5), seg);
  capital(b, x, y1 - h, z, r * .86, h, { lv: 3, leaves: 8, seg: 10 });
}

// Figura togada, com panejamento em dobras e pose variada pela semente.
export function statue(b, x, y, z, h, seed) {
  const R = k => { const q = Math.sin(seed * 12.9898 + k * 78.233) * 43758.5453; return q - Math.floor(q); };
  const s = h / 3.15, lean = (R(1) - .5) * .16, tw = R(2) * 6, side = R(3) < .5 ? -1 : 1;
  b.use('carve').at(x, y, z, (R(4) - .5) * .7, () => {
    b.box(-.42, .42, 0, .14, -.36, .36, 'y', 2);
    const P = [[.40, .14], [.37, .5], [.33, 1.0], [.35, 1.45], [.30, 1.75], [.37, 2.1], [.40, 2.38], [.27, 2.56], [.11, 2.64], [.10, 2.74]], n = P.length - 1;
    b.grid((u, v) => {
      const t = Math.min(n - 1e-6, v * n), k = Math.floor(t), f = t - k, r0 = P[k][0] + (P[k + 1][0] - P[k][0]) * f, yy = P[k][1] + (P[k + 1][1] - P[k][1]) * f, a = u * Math.PI * 2;
      const fold = v < .9 ? (.035 * Math.sin(a * 7 + tw + yy * 1.3) + .02 * Math.sin(a * 11 - yy * 2)) * (1 - v * .7) : 0, knee = .07 * Math.exp(-((yy - 1.0) ** 2) * 5) * Math.max(0, Math.cos(a - Math.PI / 2 - side * .5));
      const r = r0 + fold + knee; return [r * Math.cos(a) + lean * Math.sin(yy * 1.2), yy, r * .74 * Math.sin(a)];
    }, detail.hi ? 20 : 8, detail.hi ? 16 : 7, (p, u) => [Math.cos(u * Math.PI * 2), 0, Math.sin(u * Math.PI * 2)]);
    const hx = lean * Math.sin(3.4); b.blob(hx, 2.93, .03, .145, .2, .17, 10, 7); b.blob(hx, 2.97, -.03, .175, .19, .18, 8, 5);
    const sh = [side * .36, 2.36, .02], el = [side * (.5 + R(5) * .1), 1.92, .12 + R(6) * .1], hd = R(7) < .5 ? [side * .16, 2.02, .42] : [side * .42, 1.5, .34];
    b.limb(sh, el, .125, .1, 7); b.limb(el, hd, .1, .06, 7); b.blob(...hd, .075, .085, .075, 6, 4);
    const s2 = [-side * .36, 2.36, .02], e2 = [-side * .52, 1.9, -.02], h2 = [-side * .3, 1.66, .34]; b.limb(s2, e2, .125, .1, 7); b.limb(e2, h2, .1, .06, 7);
    if (R(8) < .6) b.box(-side * .3 - .14, -side * .3 + .14, 1.5, 1.86, .32, .4, '', 2);
    if (detail.hi) b.grid((u, v) => { const t = v, a = (side > 0 ? 0 : Math.PI) + side * (.2 + 2.2 * u); return [.42 * Math.cos(a) * (1 - .2 * t), 2.42 - 1.25 * t - .5 * u * (1 - t), .33 * Math.sin(a) + .03 * Math.sin(u * 14 + t * 5)]; }, 10, 5, p => [p[0], 0, p[2] + .2]);
  }, s);
}

function balustrade(b, x0, x1, y, z, n) {
  b.use('carve').box(x0, x1, y, y + .2, z - .18, z + .18, 'yxX', 3); b.box(x0, x1, y + .95, y + 1.15, z - .2, z + .2, 'xX', 3);
  if (!detail.hi) { for (let k = 0; k < n; k++) { const x = x0 + (k + .5) * (x1 - x0) / n; b.box(x - .08, x + .08, y + .2, y + .95, z - .08, z + .08, 'yYz', 9); } return; }
  for (let k = 0; k < n; k++) b.lathe(x0 + (k + .5) * (x1 - x0) / n, z, [[[.09, y + .2], [.06, y + .3], [.115, y + .48], [.06, y + .78], [.09, y + .95]]], 6);
}
function dormer(b, x, z, y, s = 1) {
  b.use('stone').at(x, y, z, 0, () => {
    const o = { x: 0, w: .68, y0: .75, y1: 2.35, arch: true };
    wall(b, -1.2, 1.2, 0, 3.4, 0, [o], 2); reveal(b, o, 0, .35, { nx: 1, ny: 3 });
    b.use('stone'); for (const q of [-1, 1]) { b.quad([q * 1.2, 0, 0], [q * 1.2, 0, -2.6], [q * 1.2, 3.4, -2.6], [q * 1.2, 3.4, 0], [q, 0, 0], 2); b.use('carve').box(...(q < 0 ? [-1.75, -1.2] : [1.2, 1.75]), 0, 1.3, -.5, -.05, 'y', 2); b.box(q * 1.0 - .17, q * 1.0 + .17, .4, 3.0, 0, .16, 'z', 3); b.use('stone'); }
    b.use('carve').box(-1.45, 1.45, .28, .45, 0, .3, 'z', 3); b.box(-1.4, 1.4, 3.1, 3.4, 0, .34, 'z', 3); archivolt(b, 0, .68, 2.35, 0, .2, 10); pediment(b, 0, 1.5, 3.4, .9, -.3, .7, true);
    b.use('lead').grid((u, v) => { const t = u * 2 - 1; return [t * 1.5, 3.85 + .9 * (1 - t * t), -.3 - 3 * v]; }, 8, 1, () => UP);
  }, s);
}

// Um vão da ala, com a ordem (coluna, estátua, pilastra) no lado esquerdo.
export function wingBay() {
  const b = new Builder(), h = BAYW / 2, A = { x: 0, w: 1.65, y0: 0, y1: 5.6, arch: true };
  b.use('stone'); wall(b, -h, h, 0, Y.ORD, 0, [A], 1.2);
  reveal(b, A, 0, 1.6, { glass: false }); archivolt(b, 0, 1.65, 5.6, 0);
  b.use('carve'); for (const s of [-1, 1]) { const q = s < 0 ? [-h, -1.65] : [1.65, h]; b.box(...q, 0, .9, 0, .14, 'yz' + (s < 0 ? 'x' : 'X'), 1.5); b.box(...q, 5.3, 5.6, -1.6, .12, 'z' + (s < 0 ? 'x' : 'X'), 1.6); }
  // galeria coberta atrás dos arcos
  const G2 = { x: 0, w: 1.25, y0: .1, y1: 4.6, arch: true };
  b.use('stone'); wall(b, -h, h, 0, 8.3, -4.6, [G2], 1.5); reveal(b, G2, -4.6, .4, { nx: 2, ny: 4 });
  b.use('stone').quad([-h, .03, -4.6], [h, .03, -4.6], [h, .03, 0], [-h, .03, 0], UP, 1); b.quad([-h, 8.3, -4.6], [h, 8.3, -4.6], [h, 8.3, -1.6], [-h, 8.3, -1.6], DN, 1.5);
  b.quad([-h, 5.6, -1.6], [h, 5.6, -1.6], [h, 8.3, -1.6], [-h, 8.3, -1.6], [0, 0, -1], 1.5);
  b.use('carve').molding(ENT1, [[-h, 0], [h, 0]], false, 1.5); dentils(b, -h, h, 9.9, .24, .5, [.2, .19, .44]);
  b.use('stone').quad([-h, Y.TER, BACK], [h, Y.TER, BACK], [h, Y.TER, .1], [-h, Y.TER, .1], UP, 1);
  balustrade(b, -h + .75, h - .75, Y.TER, .35, 11);
  // andar nobre recuado
  const W = { x: 0, w: 1.05, y0: 11.5, y1: 15.1 };
  b.use('stone'); wall(b, -h, h, Y.TER, Y.ENT2, BACK, [W], 1.1); window2(b, 0, 1.05, 11.5, 15.1, BACK, false);
  b.use('carve').molding(ENT2, [[-h, BACK], [h, BACK]], false, 1.5); dentils(b, -h, h, 18, BACK + .24, .5, [.2, .19, .44]);
  b.box(-h, h, Y.TOP, Y.ROOF, BACK + .1, BACK + .5, 'xXyz', 1.5);
  // telhado de ardósia e lucarna
  b.use('slate').quad([-h, Y.ROOF - .3, BACK + .1], [h, Y.ROOF - .3, BACK + .1], [h, 26.4, BACK - 3], [-h, 26.4, BACK - 3], [0, .4, 1], 1.5);
  b.use('lead').molding([[0, 26.3], [.22, 26.35], [.28, 26.55], [.1, 26.75], [0, 26.8]], [[-h, BACK - 3], [h, BACK - 3]], false, 3); b.quad([-h, 26.8, BACK - 3], [h, 26.8, BACK - 3], [h, 28, -14], [-h, 28, -14], UP, 6);
  if (detail.hi) for (let k = 0; k < 6; k++) { const x = -2.5 + k; b.box(x - .03, x + .03, 26.8, 27.4, BACK - 3.03, BACK - 2.97, 'y', 2); b.blob(x, 27.45, BACK - 3, .1, .13, .05, 6, 4); }
  dormer(b, 0, BACK + .15, Y.ROOF - .1);
  // ordem
  const x = -h; column(b, x, .42, .46, 0, Y.ORD, { ped: 1.75 });
  b.molding(ENT1, [[x - .75, 0], [x - .75, 1.0], [x + .75, 1.0], [x + .75, 0]], false, 1.5); b.quad([x - .75, 8.9, 0], [x + .75, 8.9, 0], [x + .75, 8.9, 1], [x - .75, 8.9, 1], DN, 1);
  b.quad([x - 1.6, 10.5, 0], [x + 1.6, 10.5, 0], [x + 1.6, 10.5, 1.88], [x - 1.6, 10.5, 1.88], UP, 1);
  b.box(x - .62, x + .62, Y.TER, Y.STAT, -.1, 1.15, 'y', .9); b.box(x - .72, x + .72, Y.STAT - .2, Y.STAT, -.2, 1.25, '', 2);
  b.box(x - .55, x + .55, Y.TER, 16.1, BACK, BACK + .22, 'yz', 1.4); b.box(x - .65, x + .65, Y.TER, Y.TER + .7, BACK, BACK + .32, 'yz', 1.4);
  b.box(x - .66, x + .66, 16.75, 17, BACK, BACK + .4, 'z', 2); capital(b, x, 16.05, BACK + .06, .5, .72, { lv: 3, leaves: 8, seg: 10 });
  b.molding(ENT2, [[x - .7, BACK], [x - .7, BACK + .25], [x + .7, BACK + .25], [x + .7, BACK]], false, 1.5);
  return b;
}
// Estátuas à parte, em quatro poses, para a fileira não se repetir.
export const statues = [1, 2, 3, 4].map(k => () => { const b = new Builder(); statue(b, 0, Y.STAT, .5, 3.15, k * 1.7); return b; });

// Pavilhão: W largura, open centros dos vãos, cols eixos das colunas, H altura do telhado.
export function pavilion({ W, open, cols, H = 13, clock = false, D = 25, ped = 7 }) {
  const b = new Builder(), h = W / 2, F = 0, w1 = 1.3, side = [[-h, -D], [-h, F], [h, F], [h, -D]];
  const L3 = 25.2, ENT3 = [[0, 24.2], [.1, 24.2], [.12, 24.6], [.5, 24.75], [.55, 24.9], [.7, 25.05], [.7, 25.2], [0, 25.22]];
  // térreo
  const a1 = open.map(x => ({ x, w: w1, y0: 0, y1: 5.9, arch: true })); b.use('stone'); wall(b, -h, h, 0, Y.ORD, F, a1, 1.6);
  for (const o of a1) { reveal(b, o, F, 1.1, { nx: 2, ny: 4 }); archivolt(b, o.x, o.w, o.y1, F); }
  // andar nobre
  const a2 = open.map(x => ({ x, w: 1.05, y0: 11.7, y1: 15.1 })); b.use('stone'); wall(b, -h, h, Y.TER, Y.ENT2, F, a2, 1.6);
  a2.forEach((o, k) => window2(b, o.x, o.w, o.y0, o.y1, F, k % 2 === (open.length >> 1) % 2));
  // ático
  const a3 = open.map(x => ({ x, w: .95, y0: 20.1, y1: 22.4, arch: true })); b.use('stone'); wall(b, -h, h, Y.TOP, 24.2, F, a3, 1.6);
  for (const o of a3) { reveal(b, o, F, .45, { nx: 1, ny: 3 }); archivolt(b, o.x, o.w, o.y1, F, .26); b.use('carve').box(o.x - 1.3, o.x + 1.3, 19.7, 19.95, F, F + .3, 'z', 3); }
  // laterais
  b.use('stone'); for (const s of [-1, 1]) b.quad([s * h, 0, F], [s * h, 0, -D], [s * h, 24.2, -D], [s * h, 24.2, F], [s, 0, 0], 2.2);
  b.use('carve'); b.molding([[.14, 0], [.14, .9], [0, .95]], side, false, 2.5); for (const E of [ENT1, ENT2, ENT3]) b.molding(E, side, false, detail.hi ? .8 : .4);
  dentils(b, -h, h, 9.9, F + .24, .5, [.2, .19, .44]); dentils(b, -h, h, 18, F + .24, .5, [.2, .19, .44]); dentils(b, -h, h, 24.55, F + .1, .42, [.17, .16, .3]);
  // ordens sobrepostas, com o entablamento avançando sobre cada grupo de colunas
  for (const g of cols) {
    const x0 = g[0] - .75, x1 = g[g.length - 1] + .75;
    g.forEach((x, k) => {
      column(b, x, .5, .46, 0, Y.ORD, { ped: 1.75 }); column(b, x, .45, .4, Y.TER, Y.ENT2, { ped: 1.1, seg: 12 });
      statue(b, x, Y.TOP + .75, .55, 3.0, x * 1.37 + k + W); b.box(x - .5, x + .5, Y.TOP, Y.TOP + .75, 0, 1.05, 'yz', 2); b.box(x - .42, x + .42, Y.TOP, 24.2, 0, .16, 'yYz', 2);
    });
    for (const E of [ENT1, ENT2]) { b.molding(E, [[x0, 0], [x0, 1.05], [x1, 1.05], [x1, 0]], false, 1.6); const y = E[0][1]; b.quad([x0, y, 0], [x1, y, 0], [x1, y, 1.05], [x0, y, 1.05], DN, 1); }
  }
  // frontão esculpido
  if (ped) {
    b.at(0, L3 - .05, 0, 0, () => pediment(b, 0, ped, 0, clock ? 4.4 : 3.6, -.5, 1.2, clock));
    const R = k => { const q = Math.sin(k * 91.7) * 4375.85; return q - Math.floor(q); };
    b.use('carve'); if (!clock) for (let k = 0; k < 15; k++) { const x = (k - 7) / 7 * ped * .78, m = 3.6 * (1 - Math.abs(x) / ped); b.blob(x, L3 + .1 + m * .45, .05, .32 + R(k) * .15, m * .42, .26, 7, 5); b.blob(x + .1 * R(k + 9), L3 + .15 + m * .86, .1, .15, .18, .15, 6, 4); }
    else {
      for (const s of [-1, 1]) for (let k = 0; k < 5; k++) b.blob(s * (2.6 + k * .75), L3 + 1.5 - k * .2, .05, .42, 1.1 - k * .16, .26, 7, 5);
      const ring = (r0, r1, z0, z1, tag) => { b.use(tag); b.grid((u, v) => [(r0 + (r1 - r0) * v) * Math.cos(u * 6.2832), L3 + 2.15 + (r0 + (r1 - r0) * v) * Math.sin(u * 6.2832), z0 + (z1 - z0) * v], 32, 1, () => [0, 0, 1]); };
      ring(1.75, 1.45, .12, .34, 'carve'); ring(1.45, 1.35, .34, .2, 'gold'); ring(1.35, 0, .2, .2, 'dark');
      b.use('gold'); for (let k = 0; k < 12; k++) { const a = k / 12 * 6.2832, c = Math.cos(a), s = Math.sin(a); b.quad([1.05 * c - .04 * s, L3 + 2.15 + 1.05 * s + .04 * c, .23], [1.25 * c - .04 * s, L3 + 2.15 + 1.25 * s + .04 * c, .23], [1.25 * c + .04 * s, L3 + 2.15 + 1.25 * s - .04 * c, .23], [1.05 * c + .04 * s, L3 + 2.15 + 1.05 * s - .04 * c, .23], Z, 2); }
      for (const [a, l, w] of [[2.25, .75, .06], [.75, 1.05, .045]]) { const c = Math.cos(a), s = Math.sin(a); b.quad([-w * s, L3 + 2.15 + w * c, .25], [l * c, L3 + 2.15 + l * s, .25], [w * s, L3 + 2.15 - w * c, .25], [-.2 * c, L3 + 2.15 - .2 * s, .25], Z, 2); }
    }
  }
  // telhado em cúpula quadrada, com arestas e coroamento de chumbo
  const hx = h - .6, hz = Math.min(D / 2, hx) - .2, cz = -hz - .5, top = .42, f = v => 1 - (1 - top) * (1 - Math.cos(v * Math.PI / 2)) ** .8 * 1, y = v => L3 + H * Math.sin(v * Math.PI / 2) ** .92;
  const cor = (k, v) => [[-1, 1], [1, 1], [1, -1], [-1, -1]][k % 4].map((q, j) => q * (j ? hz : hx) * f(v));
  for (let k = 0; k < 4; k++) {
    b.use('slate').grid((u, v) => { const p = cor(k, v), q = cor(k + 1, v); return [p[0] + (q[0] - p[0]) * u, y(v), cz + p[1] + (q[1] - p[1]) * u]; }, 8, 12, p => [p[0], 4, p[2] - cz], (u, v) => [u * 2 * (k % 2 ? hz : hx) * .8, v * H * 1.15]);
    b.use('lead').grid((u, v) => { const p = cor(k, v), a = u * Math.PI * 2; return [p[0] + .24 * Math.cos(a), y(v), cz + p[1] + .24 * Math.sin(a)]; }, 6, 12, (p, u) => [Math.cos(u * 6.2832), 0, Math.sin(u * 6.2832)]);
  }
  const tx = hx * top, tz = hz * top, yt = L3 + H; b.molding([[-.1, yt - .3], [.3, yt - .1], [.35, yt + .2], [0, yt + .4]], [[-tx, cz - tz], [-tx, cz + tz], [tx, cz + tz], [tx, cz - tz]], true, 4); b.quad([-tx, yt + .38, cz - tz], [tx, yt + .38, cz - tz], [tx, yt + .38, cz + tz], [-tx, yt + .38, cz + tz], UP, 5);
  for (let x = -tx; x <= tx + .01; x += tx / 7) { b.box(x - .05, x + .05, yt + .4, yt + 1.5, cz + tz - .05, cz + tz + .05, 'y', 3); b.blob(x, yt + 1.6, cz + tz, .16, .22, .1, 6, 4); } b.box(-tx, tx, yt + 1.0, yt + 1.1, cz + tz - .04, cz + tz + .04, '', 8);
  const dz = cz + hz * f(.18) + .5; if (ped < h - 3) for (const s of [-1, 1]) dormer(b, s * (h + ped) / 2, dz, L3, .95); if (!ped) dormer(b, 0, dz, L3, 1.15);
  if (clock) { b.use('lead'); b.box(-2.6, 2.6, yt + .4, yt + 4.4, cz - 2.6, cz + 2.6, 'y', 3); b.box(-3, 3, yt + 4.4, yt + 4.8, cz - 3, cz + 3, '', 4); b.lathe(0, cz, [[[2.9, yt + 4.8], [2.4, yt + 6.2], [1.1, yt + 7.4], [.35, yt + 8], [.12, yt + 10.4]]], 8); }
  return b;
}
const MAIN = { W: 32, open: [-10.1, -3.8, 0, 3.8, 10.1], cols: [[-14.7, -13.1], [-7.2, -5.8], [-1.9], [1.9], [5.8, 7.2], [13.1, 14.7]] };
export const mainPav = () => pavilion({ ...MAIN, H: 12, ped: 8 });
export const horloge = () => pavilion({ ...MAIN, H: 15, ped: 8, clock: true });
export const cornerPav = () => pavilion({ W: 18, open: [-4.7, 0, 4.7], cols: [[-8, -6.7], [-2.35], [2.35], [6.7, 8]], H: 10, ped: 0 });

// Arco do Triunfo do Carrossel, visto ao longe (volumes aproximados).
export function carrousel() {
  const b = new Builder(), T = 3.6, hw = 11.4;
  for (const s of [1, -1]) b.at(0, 0, 0, s > 0 ? 0 : Math.PI, () => {
    const O = [{ x: -7, w: 1.4, y0: 0, y1: 5, arch: true }, { x: 0, w: 2.2, y0: 0, y1: 6.4, arch: true }, { x: 7, w: 1.4, y0: 0, y1: 5, arch: true }];
    b.use('stone'); wall(b, -hw, hw, 0, 10.2, T, O, 3); for (const o of O) { reveal(b, o, T, T, { glass: false }); archivolt(b, o.x, o.w, o.y1, T, .3, 10); }
    for (const x of [-10.2, -3.9, 3.9, 10.2]) { column(b, x, T + .7, .42, 0, 10.2, { ped: 1.8, seg: 8 }); statue(b, x, 11.7, T + .6, 2.6, x + s); }
    b.use('stone').quad([hw, 0, -T], [hw, 0, T], [hw, 10.2, T], [hw, 10.2, -T], [1, 0, 0], 4); wall(b, -hw + .6, hw - .6, 11.6, 14.8, T - .5, [], 4); b.quad([hw - .6, 11.6, -T], [hw - .6, 11.6, T], [hw - .6, 14.8, T], [hw - .6, 14.8, -T], [1, 0, 0], 4);
  });
  b.use('carve').molding([[0, 10.2], [.2, 10.2], [.2, 10.9], [.9, 11.2], [1, 11.6], [0, 11.7]], [[-hw, -T], [-hw, T], [hw, T], [hw, -T]], true, 6); b.molding([[0, 14.6], [.3, 14.7], [.3, 15], [0, 15.05]], [[-hw + .6, -T + .5], [-hw + .6, T - .5], [hw - .6, T - .5], [hw - .6, -T + .5]], true, 8); b.quad([-hw, 15, -T], [hw, 15, -T], [hw, 15, T], [-hw, 15, T], UP, 8);
  b.box(-3, 3, 15, 15.8, -2.6, 2.6, 'y', 5); b.use('lead'); for (const x of [-1.8, -.6, .6, 1.8]) { b.blob(x, 17.2, .8, .42, .55, 1.1, 8, 5); b.limb([x, 17.4, 1.6], [x, 18.5, 2.1], .3, .18); b.blob(x, 18.6, 2.35, .15, .2, .42, 6, 4); for (const q of [-.25, .25]) for (const z of [0, 1.6]) b.limb([x + q, 16.9, z], [x + q, 15.8, z + .1], .13, .07, 5); } b.at(0, 0, -1.4, 0, () => { statue(b, 0, 15.8, 0, 3.2, 3); });
  return b;
}
const wing = wingBay, lo = f => () => withDetail(false, f);
export const MODELS = {
  wing: { build: wing, around: [[wing, -BAYW], [wing, BAYW]] }, wingLo: { build: lo(wing), around: [[lo(wing), -BAYW], [lo(wing), BAYW]] },
  main: { build: mainPav }, horloge: { build: horloge }, corner: { build: cornerPav }, mainLo: { build: lo(mainPav) }, horlogeLo: { build: lo(horloge) }, cornerLo: { build: lo(cornerPav) }, arc: { build: lo(carrousel) },
  ...Object.fromEntries(statues.flatMap((f, k) => [['st' + k, { build: f }], ['st' + k + 'Lo', { build: lo(f) }]]))
};
