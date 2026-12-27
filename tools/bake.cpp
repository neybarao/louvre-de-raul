// Cálculo offline da luz indireta (radiosidade por amostragem de raios).
// Uso: bake entrada.bin saida.bin [raios] [rebatidas]
// Entrada e saída: ver tools/bake.mjs. Compilar: g++ -O3 -march=native -pthread
#include <cstdio>
#include <cstdlib>
#include <cmath>
#include <vector>
#include <algorithm>
#include <thread>
#include <atomic>
#include <random>
using namespace std;
struct V { float x, y, z; };
static V operator+(V a, V b) { return {a.x+b.x, a.y+b.y, a.z+b.z}; }
static V operator-(V a, V b) { return {a.x-b.x, a.y-b.y, a.z-b.z}; }
static V operator*(V a, float s) { return {a.x*s, a.y*s, a.z*s}; }
static V mul(V a, V b) { return {a.x*b.x, a.y*b.y, a.z*b.z}; }
static float dot(V a, V b) { return a.x*b.x + a.y*b.y + a.z*b.z; }
static V cross(V a, V b) { return {a.y*b.z-a.z*b.y, a.z*b.x-a.x*b.z, a.x*b.y-a.y*b.x}; }
static V nrm(V a) { return a * (1.f / max(1e-12f, sqrtf(dot(a, a)))); }
static float comp(V a, int k) { return k == 0 ? a.x : k == 1 ? a.y : a.z; }
struct TriIn { V a, b, c; int i, j, k; V alb; float emit; };
struct Tri { V a, e1, e2; int id; };
struct Node { V lo, hi; int l, n; };
vector<TriIn> in; vector<Tri> T; vector<Node> N; vector<V> cen;
static void build(int id, int s, int e, vector<int>& ix, const vector<Tri>& src) {
  V lo{1e9,1e9,1e9}, hi{-1e9,-1e9,-1e9}, cl = lo, ch = hi;
  for (int q = s; q < e; q++) { const Tri& t = src[ix[q]]; V p[3] = {t.a, t.a+t.e1, t.a+t.e2};
    for (V v : p) { lo = {min(lo.x,v.x),min(lo.y,v.y),min(lo.z,v.z)}; hi = {max(hi.x,v.x),max(hi.y,v.y),max(hi.z,v.z)}; }
    V c = cen[ix[q]]; cl = {min(cl.x,c.x),min(cl.y,c.y),min(cl.z,c.z)}; ch = {max(ch.x,c.x),max(ch.y,c.y),max(ch.z,c.z)}; }
  N[id].lo = lo; N[id].hi = hi;
  if (e - s <= 4) { N[id].l = s; N[id].n = e - s; return; }
  V d = ch - cl; int ax = d.x > d.y ? (d.x > d.z ? 0 : 2) : (d.y > d.z ? 1 : 2);
  // SAH com 16 faixas
  const int B = 16; float c0 = comp(cl, ax), w = max(1e-9f, comp(d, ax)); struct Bk { V lo{1e9,1e9,1e9}, hi{-1e9,-1e9,-1e9}; int n = 0; } bk[B];
  auto bin = [&](int q) { return min(B-1, int((comp(cen[q], ax) - c0) / w * B)); };
  auto grow = [](Bk& b, V v) { b.lo = {min(b.lo.x,v.x),min(b.lo.y,v.y),min(b.lo.z,v.z)}; b.hi = {max(b.hi.x,v.x),max(b.hi.y,v.y),max(b.hi.z,v.z)}; };
  for (int q = s; q < e; q++) { const Tri& t = src[ix[q]]; Bk& b = bk[bin(ix[q])]; b.n++; grow(b, t.a); grow(b, t.a+t.e1); grow(b, t.a+t.e2); }
  auto area = [](const Bk& b) { if (!b.n) return 0.f; V s = b.hi - b.lo; return s.x*s.y + s.y*s.z + s.z*s.x; };
  float best = 1e30; int cut = -1;
  for (int k = 1; k < B; k++) { Bk L, R; for (int q = 0; q < B; q++) if (bk[q].n) { Bk& t = q < k ? L : R; t.n += bk[q].n; grow(t, bk[q].lo); grow(t, bk[q].hi); }
    if (!L.n || !R.n) continue; float c = area(L)*L.n + area(R)*R.n; if (c < best) { best = c; cut = k; } }
  int m = cut < 0 ? (s+e)/2 : int(partition(ix.begin()+s, ix.begin()+e, [&](int q) { return bin(q) < cut; }) - ix.begin());
  if (m == s || m == e) m = (s+e)/2;
  int l = N.size(); N.push_back({}); N.push_back({}); N[id].l = l; N[id].n = 0;
  build(l, s, m, ix, src); build(l+1, m, e, ix, src);
}
struct Hit { float t, u, v; int id; bool back; };
static bool trace(V o, V d, Hit& h) {
  h.t = 1e9; h.id = -1; V iv{1/d.x, 1/d.y, 1/d.z}; int st[96], sp = 0; st[sp++] = 0;
  while (sp) { const Node& n = N[st[--sp]];
    float a = (n.lo.x-o.x)*iv.x, b = (n.hi.x-o.x)*iv.x, t0 = min(a,b), t1 = max(a,b);
    a = (n.lo.y-o.y)*iv.y; b = (n.hi.y-o.y)*iv.y; t0 = max(t0,min(a,b)); t1 = min(t1,max(a,b));
    a = (n.lo.z-o.z)*iv.z; b = (n.hi.z-o.z)*iv.z; t0 = max(t0,min(a,b)); t1 = min(t1,max(a,b));
    if (!(t1 >= max(t0, 0.f)) || t0 > h.t) continue;
    if (!n.n) { st[sp++] = n.l; st[sp++] = n.l+1; continue; }
    for (int q = n.l; q < n.l+n.n; q++) { const Tri& t = T[q]; V p = cross(d, t.e2); float det = dot(t.e1, p); if (fabsf(det) < 1e-12f) continue;
      float f = 1/det; V s = o - t.a; float u = dot(s, p)*f; if (u < 0 || u > 1) continue; V r = cross(s, t.e1); float v = dot(d, r)*f; if (v < 0 || u+v > 1) continue;
      float tt = dot(t.e2, r)*f; if (tt > 1e-4f && tt < h.t) h = {tt, u, v, t.id, det < 0}; } }
  return h.id >= 0;
}
int mode; V sunG = nrm({.5f, .8f, -.35f});
vector<V> irr;
static V miss(V d) {
  if (mode == 0) return {.55f, .52f, .47f};
  if (d.y > 0) { float h = powf(1 - d.y, 3); V z{.62f,.84f,1.25f}, w{1.25f,1.3f,1.35f}; return z*(1-h) + w*h; }
  return {1.35f, 1.22f, 1.02f};                       // piso do pátio ao sol
}
static V shade(const Hit& h, V d) {
  const TriIn& t = in[h.id];
  if (t.emit > 0) { float e = t.emit * (.75f + 1.9f * powf(max(0.f, dot(d, sunG)), 5)); return V{.97f, 1.f, 1.04f} * e; }
  return mul(t.alb, irr[t.i]*(1-h.u-h.v) + irr[t.j]*h.u + irr[t.k]*h.v);
}
int main(int c, char** v) {
  FILE* f = fopen(v[1], "rb"); int H[6]; if (fread(H, 4, 6, f) != 6) return 1; float per; if (fread(&per, 4, 1, f) != 1) return 1;
  int nS = H[0], nE = H[1], nT = H[2], copies = H[3], tw = H[4], th = H[5]; mode = copies ? 0 : 1;
  int rays = c > 3 ? atoi(v[3]) : 512, bounces = c > 4 ? atoi(v[4]) : 4;
  vector<V> P(nS+nE), Nn(nS+nE); in.resize(nT);
  if (fread(P.data(), 12, nS+nE, f) != size_t(nS+nE) || fread(Nn.data(), 12, nS+nE, f) != size_t(nS+nE) || fread(in.data(), sizeof(TriIn), nT, f) != size_t(nT)) return 2; fclose(f);
  vector<Tri> src; for (int k = -copies; k <= copies; k++) for (int q = 0; q < nT; q++) { V o{0,0,k*per}; const TriIn& t = in[q]; src.push_back({t.a+o, t.b-t.a, t.c-t.a, q}); cen.push_back(t.a + o + (t.b-t.a+t.c-t.a)*(1/3.f)); }
  vector<int> ix(src.size()); for (size_t q = 0; q < ix.size(); q++) ix[q] = q;
  N.reserve(src.size()*2+2); N.push_back({}); build(0, 0, ix.size(), ix, src); for (int q : ix) T.push_back(src[q]);
  irr.assign(nS+nE, {.3f,.3f,.3f}); vector<char> bad(nS+nE, 0);
  auto par = [&](int n, auto fn) { atomic<int> at{0}; vector<thread> th; for (unsigned k = 0; k < max(1u, thread::hardware_concurrency()); k++) th.emplace_back([&] { for (int a; (a = at.fetch_add(256)) < n;) for (int q = a; q < min(n, a+256); q++) fn(q); }); for (auto& t : th) t.join(); };
  for (int b = 0; b < bounces; b++) { bool last = b == bounces-1; int R = last ? rays*3 : rays; vector<V> out = irr;
    par(last ? nS+nE : nS, [&](int s) {
      mt19937 g(s*977+b); uniform_real_distribution<float> U(0, 1); float r0 = U(g), r1 = U(g); V n = nrm(Nn[s]), a = nrm(cross(fabsf(n.y) > .9f ? V{1,0,0} : V{0,1,0}, n)), t = cross(n, a), o = P[s] + n*.012f, sum{0,0,0}; int ok = 0;
      for (int q = 0; q < R; q++) { float u = fmodf((q+.5f)/R + r0/R, 1.f), ph = 6.2831853f*fmodf(q*.61803399f + r1, 1.f), r = sqrtf(u); V d = a*(r*cosf(ph)) + t*(r*sinf(ph)) + n*sqrtf(max(0.f, 1-u)); Hit h;
        if (trace(o, d, h)) { if (h.back && in[h.id].emit <= 0) { if (h.t < .5f) continue; ok++; continue; } sum = sum + shade(h, d); } else sum = sum + miss(d); ok++; }
      out[s] = ok ? sum*(1.f/ok) : V{0,0,0}; bad[s] = ok < R*.35f || out[s].y < .035f; });
    irr = out; { V m{0,0,0}; int n = 0; for (int s = 0; s < nS+nE; s++) if (!bad[s] && (s < nS || last)) { m = m + irr[s]; n++; } m = m*(.4f/max(1,n)); for (int s = 0; s < nS+nE; s++) if (bad[s]) irr[s] = m; }
    for (int it = 0; it < 3; it++) { vector<V> ac(nS, {0,0,0}); vector<int> cn(nS, 0); for (auto& t : in) { int k[3] = {t.i,t.j,t.k}; for (int x : k) for (int y : k) if (bad[x] && !bad[y]) { ac[x] = ac[x] + irr[y]; cn[x]++; } } for (int s = 0; s < nS; s++) if (cn[s]) { irr[s] = ac[s]*(1.f/cn[s]); bad[s] = 0; } }
    double m = 0; for (int s = 0; s < nS; s++) m += irr[s].y; fprintf(stderr, "rebatida %d media %.3f\n", b, m/nS); }
  vector<V> tube(tw*th);  // radiância vista do eixo do piso, para o reflexo do parquet
  par(tw*th, [&](int q) { V s{0,0,0}; for (int k = 0; k < 16; k++) { float a = (q%tw + (k%4+.5f)/4)/tw*3.14159265f, z = ((q/tw + (k/4+.5f)/4)/th - .5f)*per; Hit h; V d{cosf(a), sinf(a), 1e-5f}; s = s + (trace({0,.001f,z}, d, h) ? shade(h, d) : V{1,1,1}); } tube[q] = s*(1/16.f); });
  for (int s = 0; s < nS+nE; s++) if (bad[s]) irr[s] = irr[s]*-1.f; // negativo: valor estimado, ponto enterrado
  f = fopen(v[2], "wb"); fwrite(irr.data(), 12, nS+nE, f); fwrite(tube.data(), 12, tube.size(), f); fclose(f);
}
