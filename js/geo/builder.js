// Construtor de malhas em JS puro (sem three), para rodar igual no navegador e no
// script que calcula a luz (tools/). A ordem dos vértices é determinística: é ela
// que casa cada vértice com a luz pré-calculada em assets/light.bin.
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = a => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

export class Builder {
  constructor() { this.parts = {}; this.tag = 'stone'; this.T = null; }
  use(tag) { this.tag = tag; return this; }
  part() { return this.parts[this.tag] ||= { p: [], n: [], uv: [], i: [] }; }

  // Transformação local: giro em y (rad) e translação, aplicada ao que for criado dentro de fn.
  at(x, y, z, ry, fn, sc = 1) {
    const old = this.T, c = Math.cos(ry) * sc, s = Math.sin(ry) * sc;
    const own = p => [p[0] * c + p[2] * s + x, p[1] * sc + y, -p[0] * s + p[2] * c + z];
    this.T = old ? p => old(own(p)) : own;
    fn(); this.T = old;
  }

  // Superfície paramétrica f(u,v), u,v em 0..1. hint(p) indica para que lado fica a face visível.
  grid(f, nu, nv, hint, uvf) {
    const g = this.part(), base = g.p.length / 3, T = this.T || (p => p), e = 1e-3;
    const P = [], N = []; let side = 0;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const u = i / nu, v = j / nv, p = f(u, v);
      let n = cross(sub(f(Math.min(1, u + e), v), f(Math.max(0, u - e), v)), sub(f(u, Math.min(1, v + e)), f(u, Math.max(0, v - e))));
      if (Math.hypot(...n) < 1e-14) { const uu = u * .98 + .01, vv = v * .98 + .01; n = cross(sub(f(uu + e, vv), f(uu - e, vv)), sub(f(uu, vv + e), f(uu, vv - e))); }
      n = norm(n); side += dot(n, hint(p, u, v)); P.push(p); N.push(n);
    }
    const s = side < 0 ? -1 : 1, O = T([0, 0, 0]);
    P.forEach((p, k) => {
      const n = N[k].map(c => c * s), w = T(p), wn = norm(sub(T(n), O));
      g.p.push(...w); g.n.push(...wn);
      if (uvf) g.uv.push(...uvf(k % (nu + 1) / nu, Math.floor(k / (nu + 1)) / nv));
      else { // projeção em caixa, em metros
        const [a, b, c] = wn.map(Math.abs);
        g.uv.push(...(b > a && b > c ? [w[0], w[2]] : a > c ? [w[2], w[1]] : [w[0], w[1]]));
      }
    });
    const W = nu + 1;
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const a = base + j * W + i, b = a + 1, c = a + W, d = c + 1;
      if (s > 0) g.i.push(a, b, d, a, d, c); else g.i.push(a, d, b, a, c, d);
    }
  }

  // Quadrilátero plano a,b,c,d (em volta), com subdivisão pelo tamanho máximo da aresta.
  quad(a, b, c, d, dir, max = 1) {
    if (!detail.hi) max *= 3;
    const len = (p, q) => Math.hypot(...sub(p, q));
    const nu = Math.max(1, Math.ceil(Math.max(len(a, b), len(d, c)) / max)), nv = Math.max(1, Math.ceil(Math.max(len(a, d), len(b, c)) / max));
    this.grid((u, v) => [0, 1, 2].map(k => (a[k] * (1 - u) + b[k] * u) * (1 - v) + (d[k] * (1 - u) + c[k] * u) * v), nu, nv, () => dir);
  }

  // Caixa. skip: faces omitidas, letras entre 'xXyYzZ' (minúscula = lado menor).
  box(x0, x1, y0, y1, z0, z1, skip = '', max = 1) {
    const q = (k, ...a) => { if (!skip.includes(k)) this.quad(...a, max); };
    q('x', [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0]);
    q('X', [x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0], [1, 0, 0]);
    q('y', [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0]);
    q('Y', [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], [0, 1, 0]);
    q('z', [x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [0, 0, -1]);
    q('Z', [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1]);
  }

  // Sólido de revolução em y. runs: lista de perfis suaves [[r,y],...]; a quina fica entre perfis.
  lathe(cx, cz, runs, seg, a0 = 0, a1 = Math.PI * 2) {
    if (!detail.hi) { seg = Math.min(seg, 7); runs = runs.map(r => r.length > 3 ? [r[0], r[r.length >> 1], r[r.length - 1]] : r); }
    for (const r of runs) {
      const n = r.length - 1, R = Math.max(...r.map(q => q[0]));
      const at = v => { const t = Math.min(n - 1e-9, Math.max(0, v * n)), k = Math.floor(t), f = t - k; return [r[k][0] + (r[k + 1][0] - r[k][0]) * f, r[k][1] + (r[k + 1][1] - r[k][1]) * f]; };
      const dr = r[n][0] - r[0][0], dy = r[n][1] - r[0][1];
      this.grid((u, v) => { const [q, y] = at(v), a = a0 + (a1 - a0) * u; return [cx + q * Math.cos(a), y, cz + q * Math.sin(a)]; },
        seg, n, (p, u) => { const a = a0 + (a1 - a0) * u; return [Math.cos(a) * dy, -dr, Math.sin(a) * dy]; },
        (u, v) => [u * (a1 - a0) * R, at(v)[1]]);
    }
  }

  // Moldura horizontal: perfil [[saliência, y],...] de baixo para cima ao longo de um caminho [x,z].
  // A saliência cresce para a direita de quem percorre o caminho.
  molding(prof, path, closed = false, max = 2) {
    const n = path.length, seg = closed ? n : n - 1;
    const dirs = []; for (let k = 0; k < seg; k++) { const a = path[k], b = path[(k + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]); dirs.push([(b[0] - a[0]) / l, (b[1] - a[1]) / l]); }
    const off = k => { // vetor de esquadria no vértice k
      const p = dirs[closed ? (k - 1 + seg) % seg : Math.max(0, k - 1)], q = dirs[closed ? k % seg : Math.min(seg - 1, k)];
      const a = [-p[1], p[0]], b = [-q[1], q[0]], d = 1 + a[0] * b[0] + a[1] * b[1];
      return [(a[0] + b[0]) / d, (a[1] + b[1]) / d];
    };
    for (let k = 0; k < seg; k++) {
      const A = path[k], B = path[(k + 1) % n], oa = off(k), ob = off(closed ? (k + 1) % n : k + 1), out = [-dirs[k][1], dirs[k][0]];
      for (let j = 0; j < prof.length - 1; j++) {
        const [o0, y0] = prof[j], [o1, y1] = prof[j + 1];
        this.quad([A[0] + oa[0] * o0, y0, A[1] + oa[1] * o0], [B[0] + ob[0] * o0, y0, B[1] + ob[1] * o0],
          [B[0] + ob[0] * o1, y1, B[1] + ob[1] * o1], [A[0] + oa[0] * o1, y1, A[1] + oa[1] * o1],
          [out[0] * (y1 - y0), o0 - o1, out[1] * (y1 - y0)], max);
      }
    }
  }

  // Perfil [[dr, z],...] varrido por um arco de elipse no plano xy, de +z para -z com a face visível para o centro.
  arc(prof, cx, cy, rx, ry, a0, a1, n) {
    for (let j = 0; j < prof.length - 1; j++) {
      const [r0, z0] = prof[j], [r1, z1] = prof[j + 1];
      this.grid((u, v) => { const a = a0 + (a1 - a0) * u, r = r0 + (r1 - r0) * v; return [cx + (rx + r) * Math.cos(a), cy + (ry + r) * Math.sin(a), z0 + (z1 - z0) * v]; },
        n, 1, (p, u) => { const a = a0 + (a1 - a0) * u; return [Math.cos(a) * (z1 - z0), Math.sin(a) * (z1 - z0), r0 - r1]; });
    }
  }

  // Elipsoide de baixa resolução (cabeças, relevos, rosetas).
  blob(x, y, z, rx, ry, rz, nu = 8, nv = 5) {
    if (!detail.hi) { if (Math.max(rx, ry) < .14) return; nu = 5; nv = 3; }
    this.grid((u, v) => { const a = u * Math.PI * 2, b = v * Math.PI; return [x + rx * Math.sin(b) * Math.cos(a), y - ry * Math.cos(b), z + rz * Math.sin(b) * Math.sin(a)]; },
      nu, nv, p => [(p[0] - x) / rx, (p[1] - y) / ry, (p[2] - z) / rz]);
  }

  // Tubo afinado entre dois pontos.
  limb(a, b, r0, r1, seg = 6) {
    const d = norm(sub(b, a)), s = norm(cross(d, Math.abs(d[1]) > .9 ? [1, 0, 0] : [0, 1, 0])), t = cross(d, s);
    this.grid((u, v) => { const w = u * Math.PI * 2, r = r0 + (r1 - r0) * v; return [0, 1, 2].map(k => a[k] + (b[k] - a[k]) * v + r * (s[k] * Math.cos(w) + t[k] * Math.sin(w))); },
      seg, 1, (p, u) => { const w = u * Math.PI * 2; return [0, 1, 2].map(k => s[k] * Math.cos(w) + t[k] * Math.sin(w)); });
  }
}

// ---------- peças da ordem coríntia, usadas dentro e fora ----------
// Nível de detalhe: com hi = false as peças miúdas viram volumes simples (para o que está longe).
export const detail = { hi: true };
export function withDetail(hi, fn) { const o = detail.hi; detail.hi = hi; try { return fn(); } finally { detail.hi = o; } }

export function capital(b, cx, y, cz, r, h, { rows = 2, lv = 4, a0 = 0, leaves = 8, span = Math.PI * 2, seg = 12 } = {}) {
  if (!detail.hi) { b.lathe(cx, cz, [[[r, y], [r * 1.12, y + h * .5], [r * 1.5, y + h * .88]]], 6, a0, a0 + span); b.box(cx - r * 1.4, cx + r * 1.4, y + h * .88, y + h, cz - r * 1.4, cz + r * 1.4, 'Y', 9); return; }
  b.lathe(cx, cz, [[[r * 1.08, y], [r * 1.08, y + h * .05]], [[r * .95, y + h * .05], [r * .98, y + h * .5], [r * 1.25, y + h * .86]]], seg, a0, a0 + span);
  for (let w = 0; w < rows; w++) {
    const n = leaves, hh = h * (w ? .62 : .36), y0 = y + h * .05, ww = r * .74;
    for (let k = 0; k < n; k++) {
      const a = a0 + (k + (w ? .5 : 0) + (span < 6 ? .25 : 0)) / n * span, c = Math.cos(a), s = Math.sin(a);
      b.grid((u, v) => {
        const t = v * 1.0, curl = Math.max(0, t - .62) / .38;
        const out = r * (1.0 + .1 * t + .42 * curl * curl) + (1 - Math.abs(u * 2 - 1)) * r * .09 + (w ? .02 : 0) * r;
        const yy = y0 + hh * (t < .85 ? t : .85 + (t - .85) * -.6), half = ww * .5 * Math.sin(Math.PI * Math.min(.94, .22 + t * .72)), q = (u * 2 - 1) * half;
        return [cx + out * c - q * s, yy, cz + out * s + q * c];
      }, 2, lv, () => [c, .05, s]);
    }
  }
  const R = r * 1.42;
  for (let k = 0; k < 4; k++) {
    const a = Math.PI / 4 + k * Math.PI / 2; if (span < 6 && Math.sin(a) < 0) continue;
    b.blob(cx + Math.cos(a) * R * 1.12, y + h * .8, cz + Math.sin(a) * R * 1.12, r * .24, h * .12, r * .24, 6, 4);
  }
  b.box(cx - R, cx + R, y + h * .88, y + h, cz - R, cz + R, '', 2);
}

export const shaftRuns = (r, y0, y1, n = 8) => [Array.from({ length: n + 1 }, (_, k) => { const t = k / n; return [r * (1 - .15 * Math.pow(Math.max(0, (t - .3) / .7), 1.7)), y0 + (y1 - y0) * t]; })];
export const baseRuns = (r, y, h) => {
  const tor = (R, ya, yb, n = 4) => Array.from({ length: n + 1 }, (_, k) => { const a = -Math.PI / 2 + Math.PI * k / n, q = (yb - ya) / 2; return [R + Math.cos(a) * q, ya + q + Math.sin(a) * q]; });
  return [tor(r * 1.2, y, y + h * .42), [[r * 1.18, y + h * .42], [r * 1.08, y + h * .56], [r * 1.12, y + h * .7]], tor(r * 1.08, y + h * .7, y + h * .95, 3), [[r * 1.06, y + h * .95], [r, y + h]]];
};
