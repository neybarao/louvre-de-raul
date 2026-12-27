import * as THREE from 'three';
import { Builder } from './geo/builder.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MODELS, BAYW } from './geo/palace-geo.js';
import { baked, toGeometries } from './baked.js';
import { radialDraw } from './textures.js';

// Cour Napoléon. Origem no centro da pirâmide.
// +x = leste (ala Sully), -z = norte (ala Richelieu), +z = sul (ala Denon).
// Pirâmide: base ~35 m, altura ~21,6 m. O resto do pátio é aproximado.
export const PYR = { base: 35.4, h: 21.6, x: 0, z: 0 };
const N_IN = -62, S_IN = 62, E_IN = 54, WEST = -120;
const SUN = 13; // irradiância do sol em relação ao céu, coerente com tools/bake.cpp

export async function createCourtyard({ renderer, assets, canvasTex, pmrem, tier }) {
  const light = await assets.light('palace'), max = light.max;
  const scene = new THREE.Scene();
  const sunDir = new THREE.Vector3(-0.55, 0.62, 0.56).normalize();

  // ---------- céu: panorama com nuvens calculado em tools/sky.cpp ----------
  const skyTex = assets.tex('sky.webp', { mips: false, aniso: 1 }); skyTex.wrapT = THREE.ClampToEdgeWrapping;
  const skyLib = `uniform sampler2D skyMap;
    vec3 skyAt(vec3 d) { vec3 c = textureLod(skyMap, vec2(atan(d.z, d.x) / 6.2831853, clamp(asin(clamp(d.y, -1., 1.)) / 1.5707963, .002, .998)), 0.).rgb; return c * c * 4.; }`;
  const skyMat = new THREE.ShaderMaterial({
    uniforms: { skyMap: { value: skyTex }, sun: { value: sunDir } }, side: THREE.BackSide, depthWrite: false,
    vertexShader: 'varying vec3 d; void main(){ d = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.); gl_Position = p.xyww; }',
    fragmentShader: `varying vec3 d; uniform vec3 sun; ${skyLib}
      void main(){ vec3 v = normalize(d), c = skyAt(v); float m = dot(v, sun);
        c += vec3(1., .93, .8) * (smoothstep(.99985, .99995, m) * 30. + pow(max(0., m), 900.) * 2.);
        c += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5) - .5) * .008;
        gl_FragColor = vec4(c, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), skyMat); sky.frustumCulled = false; sky.renderOrder = 1; scene.add(sky);

  const sun = new THREE.DirectionalLight(0xffeed6, SUN);
  sun.castShadow = true; sun.position.copy(sunDir).multiplyScalar(200).add(new THREE.Vector3(-26, 0, 0)); sun.target.position.set(-26, 0, 0);
  const ms = Math.min(renderer.capabilities.maxTextureSize, tier === 'phone' ? 3072 : 4096); sun.shadow.mapSize.set(ms, ms);
  Object.assign(sun.shadow.camera, { left: -118, right: 118, top: 82, bottom: -82, near: 20, far: 400 });
  sun.shadow.bias = -0.0003; sun.shadow.normalBias = .07; sun.shadow.radius = 1.6;
  scene.add(sun, sun.target);

  // ---------- materiais ----------
  const T = { ashlar: assets.pair('ashlar', 4), plaster: assets.pair('plaster', 3), slate: assets.pair('slate', 3), setts: assets.pair('setts', 6) };
  const haze = `{ float d_ = distance(vWp, cameraPosition); vec3 f_ = vec3(.80, .93, 1.12); gl_FragColor.rgb = mix(gl_FragColor.rgb, f_, 1. - exp(-max(0., d_ - 25.) * .00085)); }`;
  const mat = (p, o = {}) => { const m = baked(p, { max, after: haze, ...o }); m.shadowSide = THREE.DoubleSide; return m; };
  const v2 = (a, b = a) => new THREE.Vector2(a, b);
  const M = {
    stone: mat({ color: 0xe9ebec, map: T.ashlar.a, normalMap: T.ashlar.n, normalScale: v2(.8), roughness: 1 }, { spec: .5 }),
    carve: mat({ color: 0xd6cdb9, map: T.plaster.a, normalMap: T.plaster.n, normalScale: v2(.9), roughness: 1.1 }, { spec: .5 }),
    slate: mat({ color: 0xe2e6ee, map: T.slate.a, normalMap: T.slate.n, roughness: 1 }, { spec: .8 }),
    lead: mat({ color: 0x75808a, roughness: .55, metalness: .3 }, { spec: .8 }),
    gold: mat({ color: 0xd9ae4e, roughness: .35, metalness: .8 }),
    dark: mat({ color: 0x1c2832, roughness: .4 }),
    steel: baked({ color: 0x8f989e, roughness: .38, metalness: .65 }, { mode: 'code', code: 'vec3(.55,.62,.72)', after: haze })
  };
  // reflexo do pátio em vidro e água: cubo capturado uma vez, corrigido pela posição das alas
  const cubeRT = new THREE.WebGLCubeRenderTarget(tier === 'phone' ? 512 : 1024, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  const probe = new THREE.Vector3(-26, 4, 0), time = { value: 0 };
  const reflLib = `uniform samplerCube cube; uniform vec3 probe;
    vec3 refl(vec3 p, vec3 d, float lod) {
      vec3 a = vec3(-400., -.1, ${N_IN.toFixed(1)}), b = vec3(${E_IN.toFixed(1)}, 400., ${S_IN.toFixed(1)}), i = 1. / (d + vec3(1e-5));
      vec3 t = max((a - p) * i, (b - p) * i); float k = min(t.x, min(t.y, t.z)); vec3 q = p + d * max(k, 0.) - probe;
      return textureLod(cube, vec3(-q.x, q.yz), lod).rgb; }`;
  const mirror = (extra, fragment, vars = '') => new THREE.ShaderMaterial({
    uniforms: { cube: { value: cubeRT.texture }, probe: { value: probe }, time, skyMap: { value: skyTex }, sun: { value: sunDir } }, ...extra,
    vertexShader: `varying vec3 w, n; void main(){ vec4 p = vec4(position, 1.); vec3 m = normal;
      #ifdef USE_INSTANCING
        p = instanceMatrix * p; m = mat3(instanceMatrix) * m;
      #endif
      p = modelMatrix * p; w = p.xyz; n = normalize(mat3(modelMatrix) * m); gl_Position = projectionMatrix * viewMatrix * p; }`,
    fragmentShader: `varying vec3 w, n; uniform float time; uniform vec3 sun; ${reflLib} ${vars}
      void main(){ vec3 v = normalize(w - cameraPosition), N = normalize(n); if (dot(N, v) > 0.) N = -N; ${fragment}
        gl_FragColor = vec4(c, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        gl_FragColor = vec4(gl_FragColor.rgb * a, a + tint); }`
  });
  M.glass = mirror({}, `float f = .05 + .95 * pow(1. - max(0., dot(-v, N)), 5.); vec2 id = floor(w.xz * .8 + w.y * .5);
    vec3 wob = (fract(sin(vec3(dot(id, vec2(12.9, 78.2)), dot(id, vec2(39.3, 11.1)), dot(id, vec2(73.1, 52.2)))) * 43758.5) - .5) * .05;
    vec3 c = vec3(.030, .036, .042) + refl(w, reflect(v, normalize(N + wob)), .5) * min(1., f * 2.2 + .06); float a = 1., tint = 0.;`);
  const pyrGlass = mirror({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor },
    // cada losango tem uma inclinação mínima própria, como nas placas reais
    `float s_ = 35.4 / 18.; vec2 q = abs(N.x) > abs(N.z) ? vec2(w.z, w.y) : vec2(w.x, w.y); float hh = q.y / 21.6 * 18.; vec2 id = floor(vec2(q.x / s_ + hh * .5, q.x / s_ - hh * .5));
    vec3 wob = (fract(sin(vec3(dot(id, vec2(12.9, 78.2)), dot(id, vec2(39.3, 11.1)), dot(id, vec2(73.1, 52.2)))) * 43758.5) - .5) * .022;
    vec3 R = reflect(v, normalize(N + wob)); R.y = abs(R.y); float f = .06 + .94 * pow(1. - abs(dot(v, N)), 5.); vec3 c = refl(w, R, 0.); float a = min(.95, f * 1.5), tint = (1. - a) * .09;`);
  const water = mirror({}, `float l = distance(w, cameraPosition), k = .010 / (1. + l * .03);
    vec2 p = w.xz; vec2 g = vec2(sin(p.x * 3.1 + time * 1.3 + sin(p.y * 2.3)) + sin(p.y * 7.3 - p.x * 4.1 + time * 2.1) * .6, cos(p.y * 2.7 - time * 1.1 + sin(p.x * 1.9)) + sin(p.x * 6.7 + p.y * 5.3 + time * 1.7) * .6);
    vec3 m = normalize(vec3(g.x * k, 1., g.y * k)), R = reflect(v, m); R.y = abs(R.y); float f = .03 + .97 * pow(1. - max(0., dot(-v, m)), 5.);
    vec3 c = mix(vec3(.028, .036, .040), refl(w, R, 0.), f) + vec3(1., .9, .75) * pow(max(0., dot(R, sun)), 1200.) * 8.; float a = 1., tint = 0.;`);

  // ---------- chão ----------
  // luz do céu descontada pela altura das alas; o sol entra em tempo real com a sombra
  const skyVis = `(vec3(.80,.92,1.10) * clamp(1.02 - .5 * (1. - gv(vWp.z + 62.)) - .5 * (1. - gv(62. - vWp.z)) - .5 * (1. - gv(54. - vWp.x)), .25, 1.) + vec3(.10, .085, .06))`;
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(1400, 1400).rotateX(-Math.PI / 2), mat({ color: 0xffffff, map: T.setts.a, normalMap: T.setts.n, normalScale: v2(.9), roughness: 1 }, {
    mode: 'code', code: skyVis, spec: .55,
    head: `float gv(float d) { d = max(d, .05); return d / sqrt(d * d + 420.); }
      float gn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); vec4 h = fract(sin(vec4(dot(i, vec2(12.9898, 78.233)), dot(i + vec2(1., 0.), vec2(12.9898, 78.233)), dot(i + vec2(0., 1.), vec2(12.9898, 78.233)), dot(i + 1., vec2(12.9898, 78.233)))) * 43758.5453); return mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y); }`
  }));
  { // uv em metros e manchas largas que quebram a repetição, com faixas de lajes claras
    const uv = ground.geometry.attributes.uv, p = ground.geometry.attributes.position; for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i), p.getZ(i));
    const old = ground.material.onBeforeCompile;
    ground.material.onBeforeCompile = s => { old(s); s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', `
      vec4 s1 = texture2D(map, vMapUv), s2 = texture2D(map, vMapUv.yx * .37 + .3); float far_ = smoothstep(12., 60., distance(vWp, cameraPosition));
      vec3 g_ = mix(s1.rgb, mix(s1.rgb, s2.rgb, .5), far_) * (.80 + .26 * gn(vWp.xz * .11) + .14 * gn(vWp.xz * .9));
      vec2 b_ = abs(fract(vWp.xz / 11.8 + .5) - .5) * 11.8, w_ = fwidth(vWp.xz); float band = max(1. - smoothstep(.42 - w_.x, .42 + w_.x, b_.x), 1. - smoothstep(.42 - w_.y, .42 + w_.y, b_.y));
      vec2 j_ = abs(fract(vWp.xz / 1.2) - .5); g_ = mix(vec3(dot(g_, vec3(.33))), g_, .6) * 1.12; float slab = .9 + .1 * gn(floor(vWp.xz / 1.2) * 7.) - .25 * (1. - far_) * step(.488, max(j_.x, j_.y));
      diffuseColor.rgb *= mix(g_, vec3(.62, .60, .56) * slab * (.9 + .2 * gn(vWp.xz * 2.)), band * .85);`); };
    ground.material.customProgramCacheKey = () => 'setts';
  }
  ground.position.x = -120; ground.receiveShadow = true; ground.matrixAutoUpdate = false; ground.updateMatrix(); scene.add(ground);

  // ---------- palácio ----------
  // Cada peça tem versão em relevo completo e outra simples; a escolha é por instância, conforme a distância.
  const groups = [], UPV = new THREE.Vector3(0, 1, 0);
  const matrix = (x, z, ry, sx = 1) => new THREE.Matrix4().compose(new THREE.Vector3(x, 0, z), new THREE.Quaternion().setFromAxisAngle(UPV, ry), new THREE.Vector3(sx, 1, 1));
  function family(name, places, r, near, loName = name + 'Lo') {
    const mk = key => Object.entries(toGeometries(MODELS[key].build(), light.of(key))).map(([tag, geo]) => {
      const m = new THREE.InstancedMesh(geo, M[tag], places.length); m.frustumCulled = false; m.castShadow = tag !== 'glass'; m.receiveShadow = tag !== 'glass'; scene.add(m); return m;
    });
    const hi = near ? mk(name) : [], lo = loName ? mk(loName) : [];
    groups.push({ hi, lo, near, list: places.map(m => { const c = new THREE.Vector3(0, 13, 0).applyMatrix4(m); return { m, s: new THREE.Sphere(c, r) }; }) });
  }
  const bays = [], far = [], st = [[], [], [], []]; let sn = 0;
  const run = (n, len, at, out = bays) => { for (let k = 0; k < n; k++) { const m = at((k + .5) * len / n, len / n / BAYW); out.push(m); st[(sn++ * 5 + (sn >> 2)) % 4].push(m.clone().multiply(new THREE.Matrix4().makeTranslation(-BAYW / 2, 0, 0))); } };
  // norte (Richelieu) e sul (Denon): pavilhão, 9 vãos, pavilhão central, 8 vãos, pavilhão de canto
  for (const [x0, len, n] of [[WEST + 18, 56, 9], [-14, 50, 8]]) {
    run(n, len, (d, s) => matrix(x0 + d, N_IN, 0, s)); run(n, len, (d, s) => matrix(x0 + len - d, S_IN, Math.PI, s));
  }
  run(7, 42, (d, s) => matrix(E_IN, -58 + d, -Math.PI / 2, s)); run(7, 42, (d, s) => matrix(E_IN, 16 + d, -Math.PI / 2, s));
  // alas que seguem para oeste, em direção às Tulherias
  run(26, 156, (d, s) => matrix(WEST - d, N_IN - 14, 0, s), far); run(26, 156, (d, s) => matrix(WEST - d, S_IN + 14, Math.PI, s), far);
  family('wing', bays, 16, tier === 'phone' ? 38 : 60); family('wing', far, 16, 0);
  st.forEach((l, k) => family('st' + k, l, 16, tier === 'phone' ? 38 : 60));
  family('main', [matrix(-30, N_IN + 4, 0), matrix(-30, S_IN - 4, Math.PI)], 30, 75);
  family('horloge', [matrix(E_IN - 4, 0, -Math.PI / 2)], 32, 90);
  family('corner', [matrix(45, N_IN + 4, 0), matrix(45, S_IN - 4, Math.PI), matrix(WEST + 9, N_IN + 4, 0), matrix(WEST + 9, S_IN - 4, Math.PI)], 26, 65);
  family('arc', [matrix(-262, 0, Math.PI / 2)], 24, 0, 'arc');

  const frustum = new THREE.Frustum(), pv = new THREE.Matrix4(); let everything = false;
  function arrange(cam) {
    frustum.setFromProjectionMatrix(pv.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    for (const g of groups) {
      let h = 0, l = 0;
      for (const { m, s } of g.list) {
        if (!everything && !frustum.intersectsSphere(s)) continue;
        if (g.near && (everything || Math.hypot(s.center.x - cam.position.x, s.center.z - cam.position.z) < g.near)) { for (const o of g.hi) o.setMatrixAt(h, m); h++; } else { for (const o of g.lo) o.setMatrixAt(l, m); l++; }
      }
      for (const o of g.hi) { o.count = h; o.visible = h > 0; if (h) o.instanceMatrix.needsUpdate = true; } for (const o of g.lo) { o.count = l; o.visible = l > 0; if (l) o.instanceMatrix.needsUpdate = true; }
    }
  }

  // ---------- pirâmides ----------
  const glassy = new THREE.Group(); scene.add(glassy);
  const toGeo = (b, tag = 'stone') => { const g = b.parts[tag], o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.Float32BufferAttribute(g.p, 3)); o.setAttribute('normal', new THREE.Float32BufferAttribute(g.n, 3)); o.setAttribute('uv', new THREE.Float32BufferAttribute(g.uv, 2)); o.setIndex(g.i); return o; };
  const lib = canvasTex(256, 256, (g, w, h) => { g.fillStyle = '#4b4438'; g.fillRect(0, 0, w, h); const r = g.createRadialGradient(w / 2, h / 2, 10, w / 2, h / 2, w * .6); r.addColorStop(0, '#d9c19a'); r.addColorStop(.6, '#8d7a5e'); r.addColorStop(1, '#4b4438'); g.fillStyle = r; g.fillRect(0, 0, w, h); });
  function pyramid(cx, cz, base, h, N) {
    const a = base / 2, y0 = .32, P = [cx, h, cz], C = [[-a, -a], [a, -a], [a, a], [-a, a]].map(([x, z]) => [cx + x, y0, cz + z]), pos = [], b = new Builder();
    const lerp = (p, q, t) => p.map((v, k) => v + (q[k] - v) * t);
    for (let i = 0; i < 4; i++) {
      const A = C[i], B = C[(i + 1) % 4]; pos.push(...B, ...A, ...P);
      b.limb(A, P, base > 20 ? .11 : .06, base > 20 ? .09 : .05, 6); b.limb(A, B, .08, .08, 4);
      for (let k = 1; k < N; k++) { const s = k / N, r = base > 20 ? .042 : .026; b.limb(lerp(A, B, s), lerp(P, B, s), r, r, 4); b.limb(lerp(B, A, s), lerp(P, A, s), r, r, 4); }
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.computeVertexNormals();
    const glass = new THREE.Mesh(geo, pyrGlass); glass.renderOrder = 3; glassy.add(glass);
    const bars = new THREE.Mesh(toGeo(b), M.steel); bars.castShadow = bars.receiveShadow = true; glassy.add(bars);
    const k = new Builder(); k.molding([[.35, 0], [.35, y0], [-.2, y0]], [[cx - a, cz - a], [cx - a, cz + a], [cx + a, cz + a], [cx + a, cz - a]], true, 9);
    const curb = new THREE.Mesh(toGeo(k), M.granite); curb.receiveShadow = true; scene.add(curb);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(base - .4, base - .4).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: lib })); floor.position.set(cx, .06, cz); scene.add(floor);
  }
  M.granite = baked({ color: 0x8b867c, roughness: .6 }, { mode: 'code', code: 'vec3(.8,.88,1.)', after: haze });
  pyramid(PYR.x, PYR.z, PYR.base, PYR.h, 18);
  { // pórtico de entrada, na face oeste
    const b = new Builder(), x1 = -PYR.base / 2 + 2.2, x0 = -PYR.base / 2 - 1.6;
    for (const z of [-3, -1, 1, 3]) b.box(x0, x0 + .12, 0, 3.2, z - .05, z + .05); for (const y of [2.5, 3.2]) b.box(x0, x0 + .12, y - .06, y + .06, -3, 3);
    for (const s of [-1, 1]) { b.box(x0, x1, 3.14, 3.26, s * 3 - .05, s * 3 + .05); b.box(x0, x1, 0, .1, s * 3 - .05, s * 3 + .05); }
    const m = new THREE.Mesh(toGeo(b), M.steel); m.castShadow = true; glassy.add(m);
    const pane = (w, h) => new THREE.PlaneGeometry(w, h), L = x1 - x0;
    const g = new THREE.Mesh(mergeGeometries([pane(6, 3.2).rotateY(-Math.PI / 2).translate(x0, 1.6, 0), pane(L, 3.2).translate((x0 + x1) / 2, 1.6, 3), pane(L, 3.2).rotateY(Math.PI).translate((x0 + x1) / 2, 1.6, -3), pane(L, 6).rotateX(-Math.PI / 2).translate((x0 + x1) / 2, 3.2, 0)]), pyrGlass); g.renderOrder = 4; glassy.add(g);
  }
  const smalls = [], pools = [], sides = [[1, 0, 0, -1], [1, 0, 0, 1], [0, 1, 1, 0]]; // eixo ao longo do lado, eixo para fora
  const toW = ([ux, uz, wx, wz], u, w) => [PYR.x + ux * u + wx * w, PYR.z + uz * u + wz * w];
  for (const sd of sides) {
    const [sx, sz] = toW(sd, 0, 31); smalls.push([sx, sz]); pyramid(sx, sz, 7.6, 4.8, 6);
    for (const m of [-1, 1]) pools.push([toW(sd, 8 * m, 23), toW(sd, 31 * m, 23), toW(sd, 8 * m, 41)]);
  }
  for (const m of [-1, 1]) pools.push([toW([0, 1, -1, 0], 14 * m, 26), toW([0, 1, -1, 0], 30 * m, 26), toW([0, 1, -1, 0], 14 * m, 40)]);
  for (const tri of pools) { // borda baixa de granito e lâmina d'água quase no nível da borda
    const c = [0, 1].map(k => (tri[0][k] + tri[1][k] + tri[2][k]) / 3), inn = (q, t) => tri.map(p => new THREE.Vector2(c[0] + (p[0] - c[0]) * t, -(c[1] + (p[1] - c[1]) * t)));
    const rim = new THREE.Shape(inn(0, 1)); rim.holes.push(new THREE.Path(inn(0, .93)));
    const r = new THREE.Mesh(new THREE.ExtrudeGeometry(rim, { depth: .42, bevelEnabled: true, bevelSize: .03, bevelThickness: .03, bevelSegments: 1 }).rotateX(-Math.PI / 2), M.granite); r.castShadow = r.receiveShadow = true; scene.add(r);
    const w = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape(inn(0, .935))).rotateX(-Math.PI / 2), water); w.position.y = .38; glassy.add(w);
  }

  // ---------- árvores das Tulherias, ao fundo ----------
  const tree = new THREE.IcosahedronGeometry(1, 3), tp = tree.attributes.position, irr = new Uint8Array(tp.count * 4);
  for (let i = 0; i < tp.count; i++) { const x = tp.getX(i), y = tp.getY(i), z = tp.getZ(i), n = Math.sin(x * 5 + y * 3) * Math.sin(z * 6 - y * 4) + .6 * Math.sin(x * 13 + z * 9) * Math.sin(y * 14 + x * 3), r = 1 + .13 * n; tp.setXYZ(i, x * r, y * r * 1.1, z * r); const e = (.35 + .3 * y) * (.75 + .35 * n); for (let k = 0; k < 3; k++) irr[i * 4 + k] = 255 * Math.sqrt(Math.max(.04, e) / max); }
  tree.computeVertexNormals(); tree.setAttribute('irr', new THREE.BufferAttribute(irr, 4, true));
  const leaf = canvasTex(256, 256, (g, w, h) => { g.fillStyle = '#2f3a1a'; g.fillRect(0, 0, w, h); for (let i = 0; i < 2600; i++) { const v = Math.random(); g.fillStyle = `rgb(${50 + 75 * v},${66 + 78 * v},${24 + 34 * v})`; g.beginPath(); g.ellipse(Math.random() * w, Math.random() * h, 2 + 3 * v, 1.5 + 2 * v, v * 6, 0, 7); g.fill(); } }, [9, 5]);
  const N = 84, trees = new THREE.InstancedMesh(tree, mat({ color: 0xffffff, map: leaf, roughness: 1 }, { spec: .1 }), N), rn = k => { const q = Math.sin(k * 127.1) * 43758.5453; return q - Math.floor(q); };
  for (let k = 0; k < N; k++) { const s = 5.5 + rn(k) * 3; trees.setMatrixAt(k, new THREE.Matrix4().compose(new THREE.Vector3(-300 - (k % 3) * 14 - rn(k + 5) * 6, 5.5 + s * .5, (k / N - .5) * 230 + rn(k + 9) * 4), new THREE.Quaternion().setFromAxisAngle(UPV, k), new THREE.Vector3(s, s * (1 + rn(k + 3) * .4), s))); }
  trees.computeBoundingSphere(); scene.add(trees);

  // ---------- capturas únicas: brilho do céu, sombra do sol e reflexos ----------
  function capture() {
    const es = new THREE.Scene(), dome = new THREE.Mesh(sky.geometry, new THREE.ShaderMaterial({ uniforms: { skyMap: { value: skyTex } }, side: THREE.BackSide, depthWrite: false, depthTest: false,
      vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.); }',
      fragmentShader: `varying vec3 d; ${skyLib} void main(){ vec3 v = normalize(d); gl_FragColor = vec4(v.y > 0. ? skyAt(v) : vec3(1., .92, .78), 1.); }` }));
    dome.frustumCulled = false; es.add(dome); scene.environment = pmrem.fromScene(es, 0, .1, 10).texture;
    const cube = new THREE.CubeCamera(.3, 900, cubeRT); cube.position.copy(probe);
    everything = true; arrange({ projectionMatrix: new THREE.Matrix4(), matrixWorldInverse: new THREE.Matrix4(), position: probe }); everything = false;
    // a sombra inclui as pirâmides; o cubo de reflexos, não
    renderer.shadowMap.needsUpdate = true; const rt = new THREE.WebGLRenderTarget(8, 8), eye = new THREE.PerspectiveCamera(60, 1, 1, 10); renderer.setRenderTarget(rt); renderer.render(scene, eye); renderer.setRenderTarget(null); rt.dispose();
    glassy.visible = false; cube.update(renderer, scene); glassy.visible = true;
  }

  // ---------- colisão ----------
  const inTri = (px, pz, [[ax, az], [bx, bz], [cx, cz]]) => {
    const d1 = (px - bx) * (az - bz) - (ax - bx) * (pz - bz), d2 = (px - cx) * (bz - cz) - (bx - cx) * (pz - cz), d3 = (px - ax) * (cz - az) - (cx - ax) * (pz - az);
    return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
  };
  const fat = pools.map(t => { const c = [0, 1].map(k => (t[0][k] + t[1][k] + t[2][k]) / 3); return t.map(p => [c[0] + (p[0] - c[0]) * 1.05, c[1] + (p[1] - c[1]) * 1.05]); });
  const blocked = (x, z) => {
    const m = PYR.base / 2 + .9; if (Math.abs(x) < m && Math.abs(z) < m) return true;
    if (x > -20.2 && x < -17 && Math.abs(z) < 3.7) return true;
    for (const [sx, sz] of smalls) if (Math.abs(x - sx) < 4.7 && Math.abs(z - sz) < 4.7) return true;
    for (const t of fat) if (inTri(x, z, t)) return true;
    // pavilhões que avançam sobre o pátio (corpo + colunas)
    const e = Math.abs(z);
    if (e > S_IN - 6.4 && ((x > -47 && x < -13) || x > 35 || (x > WEST - 1 && x < WEST + 19))) return true;
    return x > E_IN - 6.4 && e < 17;
  };

  return {
    id: 'courtyard', name: 'Cour Napoléon', scene, capture, animated: true,
    near: 0.2, far: 900, exposure: .54, walk: 3.4, run: 12,
    before(cam, t) { time.value = t; arrange(cam); },
    constrain(p, prev) {
      p.x = Math.max(-150, Math.min(E_IN - 2.5, p.x)); p.z = Math.max(N_IN + 2.5, Math.min(S_IN - 2.5, p.z));
      if (blocked(p.x, p.z)) {
        if (!blocked(prev.x, p.z)) p.x = prev.x;
        else if (!blocked(p.x, prev.z)) p.z = prev.z;
        else { p.x = prev.x; p.z = prev.z; }
      }
    },
    hotspot: p => Math.hypot(p.x - PYR.x, p.z - PYR.z) < 30 ? { label: 'Entrar pela pirâmide', go: 'gallery-start' } : null,
    status() { return { text: 'Cour Napoléon, pátio da pirâmide', progress: null }; }
  };
}
