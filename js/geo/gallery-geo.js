import { Builder, capital, shaftRuns, baseRuns } from './builder.js';

// Grande Galerie: 13 m de largura e 288 m de comprimento, como a real desde a reforma da década de 1860.
// Altura, ritmo dos vãos e perfis são estimados.
export const G = { BAYS: 24, BAY: 12, W: 13, HW: 6.5, S: 7.4, RY: 5.0, WALL0: 1.0, WALL1: 6.2, SKY: 1.95, FL: [104, 96], WL: [96, 48] };
export const LEN = G.BAYS * G.BAY;
const { HW, S, RY, SKY, BAY } = G, AH = 1.1; // AH: meia espessura do arco

const ENT = [ // entablamento: [saliência, y]
  [0, 6.2], [.05, 6.2], [.05, 6.36], [.08, 6.36], [.08, 6.54], [.13, 6.57], [.13, 6.62], [.05, 6.65], [.05, 6.92],
  [.1, 6.95], [.12, 7.0], [.12, 7.1], [.3, 7.13], [.34, 7.16], [.34, 7.27], [.4, 7.3], [.44, 7.38], [.44, 7.42], [0, 7.44]];
const DADO = [[.09, 0], [.09, .2], [.05, .24], [.05, .82], [.08, .84], [.11, .9], [.11, .96], [0, 1.0]];
const vx = (a, d = 0) => (HW - d) * Math.cos(a), vy = (a, d = 0) => S + (RY - d) * Math.sin(a);

// Um vão, centrado em z = 0. hi: relevo completo; lo: para os vãos distantes.
export function bay(hi) {
  const b = new Builder(), zs = hi ? .6 : 3;
  b.use('stucco');
  for (const s of [-1, 1]) {
    const path = s > 0 ? [[HW, -BAY / 2], [HW, BAY / 2]] : [[-HW, BAY / 2], [-HW, -BAY / 2]];
    b.molding(ENT, path, false, zs);
    b.use('dado').molding(DADO, path, false, zs);
    b.use('stucco');
    if (hi) for (let k = 0; k < 40; k++) { const z = -4.85 + k * .249; b.box(...(s > 0 ? [HW - .27, HW - .1] : [-HW + .1, -HW + .27]), 7.0, 7.11, z - .07, z + .07, s > 0 ? 'XYy' : 'xYy', 3); }
    vaultSide(b, s, hi);
  }
  // clarabóia: moldura vertical e caixilhos
  const zE = BAY / 2 - AH - .35, a = Math.acos(SKY / HW), y0 = vy(a), y1 = y0 + .75;
  b.molding([[0, y0 - .02], [-.06, y0 + .05], [-.06, y1]].map(([o, y]) => [-o * 1, y]), [[-SKY, -zE], [SKY, -zE], [SKY, zE], [-SKY, zE]], true, zs);
  // faixa entre a clarabóia e os arcos
  for (const s of [-1, 1]) b.grid((u, v) => { const t = a + (Math.PI - 2 * a) * u; return [vx(t), vy(t), s * (zE + (BAY / 2 - zE) * v)]; }, hi ? 10 : 6, 1, () => [0, -1, 0]);
  const gy = x => y1 + .5 * (1 - Math.abs(x) / SKY);
  b.use('sky');
  for (const s of [-1, 1]) b.quad([0, gy(0), -zE], [s * SKY, y1, -zE], [s * SKY, y1, zE], [0, gy(0), zE], [0, -1, 0], hi ? 1 : 5);
  b.use('iron');
  const nz = 9, bar = (x0, x1, z0, z1) => { const t = .05; b.quad([x0, gy(x0) - t, z0], [x1, gy(x1) - t, z0], [x1, gy(x1) - t, z1], [x0, gy(x0) - t, z1], [0, -1, 0], 2); };
  for (const s of [-1, 1]) {
    for (let k = 0; k <= nz; k++) { const z = -zE + 2 * zE * k / nz; bar(0, s * SKY, z - .025, z + .025); }
    for (const x of [.02, .68, 1.34]) bar(s * x, s * (x + .05), -zE, zE);
  }
  return b;
}

// Meia abóbada com caixotões em relevo entre dois arcos.
function vaultSide(b, s, hi) {
  const a1 = Math.acos(SKY / HW), zE = BAY / 2 - AH, NA = 5, NZ = 6;
  const P = (t, d, z) => [s * vx(t, d), vy(t, d), z], inn = p => [-p[0], S - 1 - p[1], 0];
  const surf = (t0, t1, z0, z1, d0, d1, e, nu, nv) => b.grid((u, v) => P(t0 + (t1 - t0) * u, d0, z0 + (z1 - z0) * v), nu, nv, inn);
  if (!hi) { surf(0, a1, -BAY / 2, BAY / 2, 0, 0, 0, 8, 6); return; }
  for (const q of [-1, 1]) surf(0, a1, q * zE, q * BAY / 2, 0, 0, 0, 20, 2);
  const m0 = .05, da = (a1 - m0 * 1.6) / NA, dz = 2 * zE / NZ, ra = .028, rz = .13;
  surf(0, m0, -zE, zE, 0, 0, 0, 1, 18); surf(a1 - m0 * .6, a1, -zE, zE, 0, 0, 0, 1, 18);
  for (let i = 0; i < NA; i++) for (let k = 0; k < NZ; k++) {
    const t0 = m0 + i * da, t1 = t0 + da, z0 = -zE + k * dz, z1 = z0 + dz;
    const R = [[t0, t1, z0, z1, 0], [t0 + ra, t1 - ra, z0 + rz, z1 - rz, 0], [t0 + ra * 1.15, t1 - ra * 1.15, z0 + rz * 1.15, z1 - rz * 1.15, -.09], [t0 + ra * 1.9, t1 - ra * 1.9, z0 + rz * 1.9, z1 - rz * 1.9, -.09], [t0 + ra * 2.05, t1 - ra * 2.05, z0 + rz * 2.05, z1 - rz * 2.05, -.17]];
    for (let r = 0; r < 4; r++) {
      const A = R[r], B = R[r + 1], c = [(t0 + t1) / 2, (z0 + z1) / 2];
      const cor = (Q, k) => [Q[k === 0 || k === 3 ? 0 : 1], Q[k < 2 ? 2 : 3], Q[4]];
      for (let e = 0; e < 4; e++) {
        const p = cor(A, e), q = cor(A, (e + 1) % 4), p2 = cor(B, e), q2 = cor(B, (e + 1) % 4);
        const f = (u, v) => { const L = (x, y) => (p[x] * (1 - u) + q[x] * u) * (1 - v) + (p2[x] * (1 - u) + q2[x] * u) * v; return P(L(0), L(2), L(1)); };
        b.grid(f, 2, 1, x => { const o = inn(x), m = P(c[0], 0, c[1]); return r % 2 ? [(m[0] - x[0]) + o[0] * .1, (m[1] - x[1]) + o[1] * .1, m[2] - x[2]] : o; });
      }
    }
    const L = R[4]; surf(L[0], L[1], L[2], L[3], L[4], 0, 0, 2, 2);
    const m = P((t0 + t1) / 2, -.15, (z0 + z1) / 2); b.blob(m[0], m[1], m[2], .15, .15, .15, 8, 4);
  }
}

// Arco transversal sobre colunas duplas, centrado em z = 0.
export function arch(hi) {
  const b = new Builder(), n = hi ? 40 : 18;
  b.use('stucco');
  const half = [[0, AH], [-.12, AH], [-.15, AH - .05], [-.3, AH - .05], [-.33, AH - .1], [-.5, AH - .1], [-.5, .74], [-.44, .7]];
  b.arc([...half, ...half.map(([r, z]) => [r, -z]).reverse()], 0, S, HW, RY, 0, Math.PI, n);
  if (hi) for (let k = 0; k <= 12; k++) { const a = Math.PI * k / 12; b.arc([[-.44, .7], [-.5, .68], [-.5, -.68], [-.44, -.7]], 0, S, HW, RY, a - .022, a + .022, 1); }
  for (const s of [-1, 1]) {
    // bloco do entablamento sobre as colunas
    const x = HW - 1.0, p = s > 0 ? [[HW, -1.28], [x, -1.28], [x, 1.28], [HW, 1.28]] : [[-HW, 1.28], [-x, 1.28], [-x, -1.28], [-HW, -1.28]];
    b.use('stucco').molding(ENT, p, false, hi ? .7 : 4);
    b.box(...(s > 0 ? [x, HW] : [-HW, -x]), 6.2, 7.44, -1.28, 1.28, 'xXzZ', .7);
    b.box(...(s > 0 ? [HW - .1, HW] : [-HW, -HW + .1]), 1.0, 6.2, -1.2, 1.2, 'yY' + (s > 0 ? 'X' : 'x'), hi ? .5 : 3);
    // pedestal comum
    b.use('dado').molding([[.1, 0], [.1, .16], [.04, .2], [.04, .66], [.1, .7], [.1, .78], [0, .8]], p.map(([X, Z]) => [Math.abs(X) < HW ? X + s * .05 : X, Z]), false, hi ? .5 : 4);
    b.box(...(s > 0 ? [x, HW] : [-HW, -x]), .7, .8, -1.28, 1.28, 'xXyzZ', .4);
    for (const dz of [-.72, .72]) {
      const cx = s * (HW - .55), r = .29;
      b.use('stucco').box(cx - .4, cx + .4, .8, .9, dz - .4, dz + .4, 'y', 1);
      b.lathe(cx, dz, baseRuns(r, .9, .24), hi ? 24 : 10);
      b.use('marble').lathe(cx, dz, shaftRuns(r, 1.14, 5.5, hi ? 14 : 3), hi ? 28 : 10);
      b.use('stucco');
      if (hi) capital(b, cx, 5.5, dz, r * .87, .7, { lv: 5, seg: 16 });
      else b.lathe(cx, dz, [[[.26, 5.5], [.3, 5.9], [.42, 6.2]]], 8);
    }
  }
  return b;
}

// Parede do fundo, com portal e porta dupla. Fica em z = 0 e olha para -z.
export function endWall() {
  const b = new Builder(), D = [0, 0, -1];
  b.use('stucco');
  const top = x => { const c = Math.min(1, Math.abs(x) / HW); return S + RY * Math.sqrt(Math.max(0, 1 - c * c)); };
  const pw = 1.9, ph = 5.0;
  for (const s of [-1, 1]) b.grid((u, v) => { const x = s * (pw + (HW - pw) * u); return [x, top(x) * v, 0]; }, 12, 24, () => D);
  b.grid((u, v) => { const x = -pw + 2 * pw * u; return [x, ph + (top(x) - ph) * v, 0]; }, 8, 16, () => D);
  // ombreiras e cornija do portal
  const F = [[.0, -.0], [.0, -.12], [.1, -.16], [.3, -.16], [.34, -.22], [.42, -.22], [.42, 0]];
  for (const s of [-1, 1]) for (let j = 0; j < F.length - 1; j++) { const [a, z0] = F[j], [c, z1] = F[j + 1]; b.quad([s * (pw + a), 0, z0], [s * (pw + c), 0, z1], [s * (pw + c), ph, z1], [s * (pw + a), ph, z0], [s * (z0 - z1), 0, -(c - a) - 1e-3], .5); }
  b.molding([[.1, ph], [.14, ph + .3], [.12, ph + .32], [.12, ph + .6], [.2, ph + .64], [.36, ph + .7], [.36, ph + .8], [0, ph + .84]], [[pw + .45, 0], [-pw - .45, 0]].map(([x]) => [x, 0]), false, .5);
  b.use('door');
  b.quad([-pw, 0, .25], [pw, 0, .25], [pw, ph, .25], [-pw, ph, .25], D, .4);
  for (const s of [-1, 1]) b.quad([s * pw, 0, 0], [s * pw, 0, .25], [s * pw, ph, .25], [s * pw, ph, 0], [-s, 0, 0], .5);
  b.quad([-pw, ph, 0], [pw, ph, 0], [pw, ph, .25], [-pw, ph, .25], [0, -1, 0], .5);
  const panel = (x0, x1, y0, y1) => { const r = (d, z) => [x0 + d, x1 - d, y0 + d, y1 - d, z], R = [r(0, .25), r(.03, .2), r(.09, .2), r(.12, .235)]; for (let k = 0; k < 3; k++) { const A = R[k], B = R[k + 1], c = (Q, e) => [Q[e === 0 || e === 3 ? 0 : 1], Q[e < 2 ? 2 : 3], Q[4]]; for (let e = 0; e < 4; e++) b.quad(c(A, e), c(A, (e + 1) % 4), c(B, (e + 1) % 4), c(B, e), D, .6); } };
  for (const s of [-1, 1]) for (const [y0, y1] of [[.25, 1.15], [1.35, 3.6], [3.8, 4.75]]) panel(...(s > 0 ? [.18, 1.7] : [-1.7, -.18]), y0, y1);
  b.box(-.03, .03, 0, ph, .19, .25, 'yYZ', .5);
  b.use('gilt'); for (const s of [-1, 1]) b.blob(s * .1, 1.25, .17, .045, .045, .045);
  return b;
}
