// Céu com nuvens cúmulos por ray marching. Uso: sky saida.raw largura altura  (hemisfério superior, float RGB)
#include <cstdio>
#include <cstdlib>
#include <cmath>
#include <vector>
#include <thread>
#include <algorithm>
using namespace std;
const int M = 128; static vector<float> vol(M*M*M);
static float hsh(int x, int y, int z) { unsigned h = x*374761393u + y*668265263u + z*2147483647u; h = (h ^ (h >> 13))*1274126177u; return ((h ^ (h >> 16)) & 0xffffff)/16777215.f; }
static float vn(float x, float y, float z, int p) { int X = floorf(x), Y = floorf(y), Z = floorf(z); float f = x-X, g = y-Y, h = z-Z; f = f*f*(3-2*f); g = g*g*(3-2*g); h = h*h*(3-2*h); auto H = [&](int a, int b, int c) { return hsh(((X+a)%p+p)%p + p*7, ((Y+b)%p+p)%p, ((Z+c)%p+p)%p); }; auto L = [](float a, float b, float t) { return a + (b-a)*t; };
  return L(L(L(H(0,0,0),H(1,0,0),f), L(H(0,1,0),H(1,1,0),f), g), L(L(H(0,0,1),H(1,0,1),f), L(H(0,1,1),H(1,1,1),f), g), h); }
static float smp(float x, float y, float z) { x -= floorf(x); y -= floorf(y); z -= floorf(z); x *= M; y *= M; z *= M; int X = x, Y = y, Z = z; float f = x-X, g = y-Y, h = z-Z; auto V = [&](int a, int b, int c) { return vol[((X+a)&127) + M*(((Y+b)&127) + M*((Z+c)&127))]; }; auto L = [](float a, float b, float t) { return a + (b-a)*t; };
  return L(L(L(V(0,0,0),V(1,0,0),f), L(V(0,1,0),V(1,1,0),f), g), L(L(V(0,0,1),V(1,0,1),f), L(V(0,1,1),V(1,1,1),f), g), h); }
const float B = 1500, TT = 3100;
static float dens(float x, float y, float z, bool fine) {
  float h = (y-B)/(TT-B); if (h < 0 || h > 1) return 0;
  float cov = smp(x/26000+.13f, .37f, z/26000+.61f)*.6f + smp(x/9000, .2f, z/9000)*.4f;
  float shape = smp(x/5200, y/5200, z/5200), prof = min(1.f, h*7)*powf(1-h, .55f);
  float d = (cov-.535f)*3.1f + (shape-.5f)*1.5f - (1-prof)*.9f + .12f; if (d < -.35f) return 0;
  if (fine) d += (smp(x/1300, y/1300, z/1300)-.5f)*.75f + (smp(x/370+.5f, y/370, z/370)-.5f)*.34f;
  return max(0.f, min(1.f, d*1.5f)); }
int main(int, char** a) {
  int W = atoi(a[2]), H = atoi(a[3]);
  for (int z = 0; z < M; z++) for (int y = 0; y < M; y++) for (int x = 0; x < M; x++) { float s = 0, w = .5f, t = 0; for (int p = 4; p <= 64; p *= 2) { s += w*vn(x*p/128.f, y*p/128.f, z*p/128.f, p); t += w; w *= .5f; } vol[x+M*(y+M*z)] = (s/t-.5f)*1.5f+.5f; }
  float sx = -.55f, sy = .62f, sz = .56f, l = sqrtf(sx*sx+sy*sy+sz*sz); sx /= l; sy /= l; sz /= l;
  vector<float> out(W*H*3); vector<thread> th;
  for (int k = 0; k < 4; k++) th.emplace_back([&, k] { for (int j = k; j < H; j += 4) for (int i = 0; i < W; i++) {
    float az = (i+.5f)/W*6.2831853f, el = (1-(j+.5f)/H)*1.5707963f, dx = cosf(el)*cosf(az), dy = sinf(el), dz = cosf(el)*sinf(az), mu = dx*sx+dy*sy+dz*sz;
    float hz = powf(1-dy, 4.2f), g = powf(max(0.f, mu), 8)*.35f + powf(max(0.f, mu), 90)*1.3f;
    float c[3] = {.22f+.80f*hz+g, .43f+.68f*hz+g*.93f, .98f+.30f*hz+g*.78f}; for (int q = 0; q < 3; q++) c[q] *= 1.05f - .35f*max(0.f, -mu)*(1-hz);
    if (dy > .012f) { const float R = 6.371e6f; auto hit = [&](float h) { float b = R*dy; return -b + sqrtf(b*b + 2*R*h + h*h); }; float t0 = hit(B), t1 = hit(TT); int n = 56; float ds = min((t1-t0)/n, 160.f), jit = hsh(i, j, 5), T = 1, L[3] = {0,0,0};
      for (int s = 0; s < n && T > .02f; s++) { float t = t0 + (s+jit)*ds, x = dx*t, z = dz*t, y = B + (TT-B)*(t-t0)/(t1-t0); float d = dens(x, y, z, true); if (d <= .004f) continue;
        float od = 0; for (int q = 1; q <= 5; q++) { float e = q*q*24.f; od += dens(x+sx*e, y+sy*e, z+sz*e, q < 3)*48.f*q*.9f; }
        float ext = d*.013f, h = (y-B)/(TT-B), pw = 1-expf(-ext*120-.25f), be = expf(-od*.011f)*.75f + expf(-od*.0022f)*.25f, ph = .72f + 1.1f*powf(max(0.f, mu), 6), S = 3.7f*be*ph*(.45f+.55f*pw), am = .72f+.45f*h;
        float tr = expf(-ext*ds), w = T*(1-tr); L[0] += w*(S*1.03f+am*.86f); L[1] += w*(S*.98f+am*.97f); L[2] += w*(S*.90f+am*1.15f); T *= tr; }
      float fade = expf(-max(0.f, t0-9000)/26000); for (int q = 0; q < 3; q++) { float v = c[q]*T + L[q]; c[q] = c[q]*(1-fade) + v*fade; } }
    for (int q = 0; q < 3; q++) out[(j*W+i)*3+q] = c[q]; } });
  for (auto& t : th) t.join(); FILE* f = fopen(a[1], "wb"); fwrite(out.data(), 4, out.size(), f); fclose(f);
}
