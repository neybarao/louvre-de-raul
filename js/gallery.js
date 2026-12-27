import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { bay, arch, endWall, G, LEN as L } from './geo/gallery-geo.js';
import { Builder } from './geo/builder.js';
import { baked, toGeometries } from './baked.js';
import { radialDraw } from './textures.js';

export { L };
const { BAYS, BAY, W, HW, S, RY, WALL0, WALL1 } = G;
const NEAR_BAYS = 3; // vãos com relevo completo em volta da câmera

export async function createGallery({ renderer, canvasTex, pmrem, assets }) {
  const light = await assets.light('gallery'), max = light.max;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xd9d2c6);

  // ---------- materiais ----------
  const T = { parquet: assets.pair('parquet', 2.4), plaster: assets.pair('plaster', 3), marble: assets.pair('marble', 2) };
  // vWp.z / 12 repete a cada vão, com a mesma origem usada em tools/bake.mjs
  const lm = f => assets.tex(f, { mips: false, flipY: false });
  const tube = assets.tex('gallery-tube.png', { flipY: false }); tube.wrapT = THREE.RepeatWrapping; tube.wrapS = THREE.ClampToEdgeWrapping;
  // ar levemente leitoso ao longe, como numa sala de quase 300 m
  const haze = `gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(.80,.77,.71), 1. - exp(-max(0., distance(vWp, cameraPosition) - 12.) * .0017));`;
  const mat = (p, o = {}) => baked(p, { max, after: haze, ...o });
  const plaster = (color, roughness, o) => mat({ color, map: T.plaster.a, normalMap: T.plaster.n, normalScale: new THREE.Vector2(.5, .5), roughness }, o);
  const M = {
    stucco: plaster(0xe9e2d4, 1.05),
    door: plaster(0xe3dac8, .6),
    dado: mat({ color: 0x9c9186, map: T.marble.a, normalMap: T.marble.n, roughness: 1.6 }),
    marble: mat({ color: 0xffffff, map: T.marble.a, normalMap: T.marble.n, roughness: 1.1 }, { spec: 1.1 }),
    gilt: mat({ color: 0xc9a866, roughness: .48, metalness: .35 }, { spec: .9 }),
    iron: mat({ color: 0x5c5a55, roughness: .7 }),
    sky: new THREE.ShaderMaterial({
      vertexShader: `varying vec3 p; void main(){ vec4 w = vec4(position,1.);
        #ifdef USE_INSTANCING
        w = instanceMatrix * w;
        #endif
        w = modelMatrix * w; p = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      // vidro difusor: a mesma emissão usada no cálculo da luz
      fragmentShader: `varying vec3 p; void main(){ vec3 d = normalize(p - cameraPosition);
        float e = 2.1 + 3.4 * pow(max(0., dot(d, normalize(vec3(.5,.8,-.35)))), 5.);
        vec2 c = floor(vec2(p.x / .68, p.z / 1.01)); e *= .93 + .12 * fract(sin(dot(c, vec2(12.9, 78.2))) * 43758.5);
        gl_FragColor = vec4(vec3(.95, 1., 1.06) * e, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
    })
  };
  // Parquet encerado: reflete a galeria "desenrolada" (gallery-tube.png), com desfoque que cresce com a distância.
  const floorMat = mat({ map: T.parquet.a, normalMap: T.parquet.n, normalScale: new THREE.Vector2(.55, .55), roughness: 1, color: 0xdcdad4, userUniforms: { tube: { value: tube } } }, {
    mode: 'map', map: lm('gallery-floor.png'), mapUv: `vec2(vWp.x / ${W.toFixed(1)} + .5, vWp.z / ${BAY.toFixed(1)})`, bump: .25,
    head: `uniform sampler2D tube;
      vec3 gal(vec3 o, vec3 d, float r) {
        d.y = max(d.y, .012);
        float tw = (sign(d.x) * ${HW.toFixed(2)} - o.x) / (abs(d.x) < 1e-4 ? 1e-4 * sign(d.x + 1e-9) : d.x), y = tw * d.y;
        vec2 k = vec2(1. / ${HW.toFixed(2)}, 1. / ${RY.toFixed(2)}), O = vec2(o.x, -${S.toFixed(2)}) * k, D = d.xy * k;
        float a = dot(D, D), b = dot(O, D), c = dot(O, O) - 1., tv = (-b + sqrt(max(0., b * b - a * c))) / a;
        float t = y < ${S.toFixed(2)} ? tw : tv; vec3 h = o + d * t;
        float lod = clamp(log2(1. + t * r * 12.), 0., 5.);
        vec2 q = vec2(atan(h.y, h.x) / PI, h.z / ${BAY.toFixed(1)});
        vec3 s = pow(textureLod(tube, q, lod).rgb, vec3(2.)) * 12.;
        float far = smoothstep(60., 170., t); return mix(s, vec3(.9, .87, .8), far);
      }`,
    radiance: `{ vec3 I = normalize(vWp - cameraPosition), R = reflect(I, normalize(wN)); radiance = gal(vWp, R, material.roughness * material.roughness * 1.5) * clamp(dot(E_, vec3(.75)) , .25, 1.); }`
  });
  const wallMat = side => mat({ color: 0xd6ccb8, map: T.plaster.a, normalMap: T.plaster.n, normalScale: new THREE.Vector2(.6, .6), roughness: 1.05 }, {
    mode: 'map', map: lm(`gallery-wall-${side}.png`), mapUv: `vec2(vWp.z / ${BAY.toFixed(1)}, (vWp.y - ${WALL0.toFixed(2)}) / ${(WALL1 - WALL0).toFixed(2)})`
  });

  // ---------- estrutura ----------
  const still = o => { o.matrixAutoUpdate = false; o.updateMatrix(); scene.add(o); return o; };
  const plane = (w, h, sx, sy) => { const g = new THREE.PlaneGeometry(w, h, sx, sy), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w, uv.getY(i) * h); return g; };
  const floor = new THREE.Mesh(plane(W, L, 1, BAYS), floorMat); floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0, -L / 2); still(floor);
  for (const s of [-1, 1]) {
    const w = new THREE.Mesh(plane(L, WALL1 - WALL0, BAYS, 1), wallMat(s < 0 ? 'l' : 'r'));
    w.rotation.y = -s * Math.PI / 2; w.position.set(s * HW, (WALL0 + WALL1) / 2, -L / 2); still(w);
  }
  // Cada módulo é instanciado em alta ou baixa definição conforme a distância; o que fica atrás da câmera nem é enviado.
  const sets = {};
  for (const [key, b, n] of [['bayHi', bay(true), 8], ['archHi', arch(true), 9], ['bayLo', bay(false), BAYS], ['archLo', arch(false), BAYS + 1]]) {
    const g = toGeometries(b, light.of(key));
    sets[key] = Object.entries(g).map(([tag, geo]) => { const m = new THREE.InstancedMesh(geo, M[tag], n); m.frustumCulled = false; m.count = 0; scene.add(m); return m; });
  }
  const mtx = new THREE.Matrix4(), fill = { bayHi: [], bayLo: [], archHi: [], archLo: [] };
  let lastKey = '';
  function arrange(cam) {
    const e = cam.matrixWorld.elements, fz = -e[10], c = -cam.position.z / BAY;
    // direção do olhar: basta para descartar o que está às costas
    const back = fz > .85 ? 1 : fz < -.85 ? -1 : 0, key = `${Math.round(c * 2)}|${back}`;
    if (key === lastKey) return; lastKey = key;
    for (const k in fill) fill[k].length = 0;
    const see = d => !(back > 0 && d < -14) && !(back < 0 && d > 14); // d = z relativo à câmera
    for (let k = 0; k < BAYS; k++) { const z = -(k + .5) * BAY, d = z - cam.position.z; if (see(d)) fill[Math.abs(d) < NEAR_BAYS * BAY ? 'bayHi' : 'bayLo'].push(z); }
    for (let k = 0; k <= BAYS; k++) { const z = -k * BAY, d = z - cam.position.z; if (see(d)) fill[Math.abs(d) < NEAR_BAYS * BAY + 6 ? 'archHi' : 'archLo'].push(z); }
    for (const k in fill) for (const m of sets[k]) { fill[k].forEach((z, i) => m.setMatrixAt(i, mtx.makeTranslation(0, 0, z))); m.count = fill[k].length; m.instanceMatrix.needsUpdate = true; }
  }
  const ends = toGeometries(endWall(), light.of('end'));
  for (const q of [0, 1]) for (const [tag, geo] of Object.entries(ends)) {
    const m = new THREE.Mesh(geo, M[tag]); if (q) { m.rotation.y = Math.PI; m.position.z = -L; } still(m);
  }

  // ---------- bancos (assento corrido baixo) ----------
  const flatIrr = (geo, top, side, bottom) => { // luz simples pela orientação da face
    const n = geo.attributes.normal, irr = new Uint8Array(n.count * 4);
    for (let i = 0; i < n.count; i++) { const y = n.getY(i), e = y > 0 ? side + (top - side) * y : side + (side - bottom) * y; for (let k = 0; k < 3; k++) irr[i * 4 + k] = 255 * Math.sqrt(e * [1, .97, .92][k] / max); }
    geo.setAttribute('irr', new THREE.BufferAttribute(irr, 4, true)); return geo;
  };
  const cushion = (() => {
    const sh = new THREE.Shape(), w = 1.35, h = .42, r = .1;
    sh.moveTo(-w + r, -h); sh.lineTo(w - r, -h); sh.quadraticCurveTo(w, -h, w, -h + r); sh.lineTo(w, h - r); sh.quadraticCurveTo(w, h, w - r, h); sh.lineTo(-w + r, h); sh.quadraticCurveTo(-w, h, -w, h - r); sh.lineTo(-w, -h + r); sh.quadraticCurveTo(-w, -h, -w + r, -h);
    const g = new THREE.ExtrudeGeometry(sh, { depth: .1, bevelEnabled: true, bevelSize: .035, bevelThickness: .035, bevelSegments: 4, curveSegments: 6 });
    g.rotateX(-Math.PI / 2); g.translate(0, .32, 0); return flatIrr(g, .75, .42, .08);
  })();
  const legs = flatIrr(mergeGeometries([-1, 1].flatMap(s => [new THREE.BoxGeometry(.05, .3, .7).translate(s * 1.05, .15, 0), new THREE.BoxGeometry(.5, .04, .7).translate(s * 1.05 - s * .22, .27, 0)])), .3, .3, .1);
  const benchZ = []; for (let k = 1; k < BAYS; k += 3) benchZ.push(-(k + .5) * BAY);
  const inst = (geo, m, list) => { const o = new THREE.InstancedMesh(geo, m, list.length); list.forEach((f, i) => o.setMatrixAt(i, f)); o.computeBoundingSphere(); scene.add(o); return o; };
  const atZ = z => new THREE.Matrix4().makeTranslation(0, 0, z);
  inst(cushion, mat({ color: 0x5a1f1c, roughness: .55 }, { spec: .8 }), benchZ.map(atZ));
  inst(legs, mat({ color: 0x37332f, roughness: .4, metalness: .6 }), benchZ.map(atZ));
  const shade = a => new THREE.MeshBasicMaterial({ map: canvasTex(128, 128, radialDraw('16,9,4', a)), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const bs = new THREE.PlaneGeometry(3.9, 1.75); bs.rotateX(-Math.PI / 2); bs.translate(0, .006, 0);
  inst(bs, shade(.9), benchZ.map(atZ));

  // ---------- quadros ----------
  const PW = 2.2, PH = 1.7;
  const gold = mat({ color: 0xc9a86c, roughness: .4, metalness: .6 }, { spec: 1.6 });
  function frameGeo(w, h) { // moldura entalhada, com esquadria nos cantos
    const b = new Builder(), p = [[0, .02], [.015, .045], [.045, .05], [.055, .035], [.10, .06], [.13, .095], [.155, .1], [.175, .085], [.18, .0]];
    for (let e = 0; e < 4; e++) for (let j = 0; j < p.length - 1; j++) {
      const c = (d, k) => [((k === 0 || k === 3) ? -1 : 1) * (w / 2 + d), (k < 2 ? -1 : 1) * (h / 2 + d)], [d0, z0] = p[j], [d1, z1] = p[j + 1];
      const A = c(d0, e), B = c(d0, (e + 1) % 4), C = c(d1, (e + 1) % 4), D = c(d1, e), o = [[0, -1], [1, 0], [0, 1], [-1, 0]][e];
      b.quad([...A, z0], [...B, z0], [...C, z1], [...D, z1], [o[0] * (z0 - z1), o[1] * (z0 - z1), d1 - d0 + 1e-4], .5);
    }
    const g = b.parts.stone, geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(g.p, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(g.n, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(g.uv, 2)); geo.setIndex(g.i);
    return flatIrr(geo, 1.05, .5, .16);
  }
  const linen = canvasTex(512, 396, (g, w, h) => {
    g.fillStyle = '#d8cfbd'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < w; i += 2) { g.fillStyle = `rgba(90,75,55,${.03 + Math.random() * .07})`; g.fillRect(i, 0, 1, h); }
    for (let i = 0; i < h; i += 2) { g.fillStyle = `rgba(255,250,240,${.03 + Math.random() * .08})`; g.fillRect(0, i, w, 1); }
    const v = g.createLinearGradient(0, 0, 0, h * .16); v.addColorStop(0, 'rgba(40,28,16,.4)'); v.addColorStop(1, 'rgba(40,28,16,0)'); g.fillStyle = v; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(90,75,58,.55)'; g.font = '500 20px Inter, sans-serif'; g.textAlign = 'center'; g.fillText('toque para pendurar um desenho', w / 2, h / 2 + 7);
  });
  const picMat = map => mat({ map, roughness: .8, color: 0xffffff }, { mode: 'code', code: 'vec3(.80,.78,.73)', spec: .3 });
  const slots = [];
  for (let k = 0; k < BAYS; k++) for (const dz of [-2.3, 2.3]) for (const s of [-1, 1]) {
    const m = new THREE.Matrix4().makeRotationY(-s * Math.PI / 2).setPosition(s * (HW - .015), 3.3, -k * BAY - BAY / 2 + dz);
    slots.push({ m, pos: new THREE.Vector3().setFromMatrixPosition(m), i: slots.length, filled: false, group: null });
  }
  const list = slots.map(s => s.m), pg = new THREE.PlaneGeometry(PW, PH); pg.translate(0, 0, .022);
  const sg = new THREE.PlaneGeometry(PW + 1.1, PH + 1.1); sg.translate(.05, -.2, .004);
  const softBox = shade(.0); softBox.polygonOffset = false; softBox.map = canvasTex(128, 128, (g, w, h) => { g.filter = 'none'; for (let i = 0; i < 24; i++) { const d = i * 1.05; g.fillStyle = 'rgba(28,18,8,.019)'; g.fillRect(d, d, w - 2 * d, h - 2 * d); } });
  const shadows = inst(sg, softBox, list), frames = inst(frameGeo(PW, PH), gold, list), blanks = inst(pg, picMat(linen), list);
  const zero = new THREE.Matrix4().makeScale(0, 0, 0);

  function put(slot, tex, w, h) {
    if (slot.group) { scene.remove(slot.group); slot.group.traverse(o => { if (o.isMesh) o.geometry.dispose(); }); slot.pic.material.map.dispose(); slot.pic.material.dispose(); }
    for (const o of [shadows, frames, blanks]) { o.setMatrixAt(slot.i, zero); o.instanceMatrix.needsUpdate = true; }
    const g = slot.group = new THREE.Group(), p = new THREE.PlaneGeometry(w, h); p.translate(0, 0, .022);
    slot.pic = new THREE.Mesh(p, picMat(tex)); slot.pic.userData.slot = slot;
    const sh = new THREE.PlaneGeometry(w + 1.1, h + 1.1); sh.translate(.05, -.2, .004);
    g.add(slot.pic, new THREE.Mesh(frameGeo(w, h), gold), new THREE.Mesh(sh, softBox));
    g.applyMatrix4(slot.m); scene.add(g); slot.filled = true;
  }
  async function loadInto(slot, file) {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image(); img.src = url; await img.decode();
      // fotos de celular são enormes: reduz antes de mandar para a placa de vídeo
      const k = Math.min(1, 1600 / Math.max(img.width, img.height)), c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k)); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = assets.aniso;
      const a = c.width / c.height; let w = 2.6, h = w / a; if (h > 2.1) { h = 2.1; w = h * a; }
      put(slot, tex, w, h); return true;
    } catch (_) { return false; } finally { URL.revokeObjectURL(url); }
  }
  async function loadMany(files, camPos) {
    const free = slots.filter(s => !s.filled).sort((a, b) => a.pos.distanceToSquared(camPos) - b.pos.distanceToSquared(camPos));
    const to = free.length ? free : slots.slice(); let n = 0;
    for (let i = 0; i < files.length && i < to.length; i++) if (await loadInto(to[i], files[i])) n++;
    return n;
  }

  // brilhos do mármore e do ouro: cubo capturado no meio da própria galeria
  function capture() {
    const rt = new THREE.WebGLCubeRenderTarget(128, { type: THREE.HalfFloatType }), cube = new THREE.CubeCamera(.1, 300, rt), tm = renderer.toneMapping;
    cube.position.set(0, 3.2, -L / 2 + 3); cube.updateMatrixWorld(true);
    const probe = new THREE.PerspectiveCamera(); probe.position.copy(cube.position); probe.lookAt(probe.position.x + 1, 3.2, probe.position.z); probe.updateMatrixWorld(true); lastKey = ''; arrange(probe);
    renderer.toneMapping = THREE.NoToneMapping; cube.update(renderer, scene); renderer.toneMapping = tm;
    scene.environment = pmrem.fromCubemap(rt.texture).texture; rt.dispose(); lastKey = '';
  }

  const clampZ = z => Math.max(-L + 1.6, Math.min(-1.6, z));
  return {
    id: 'gallery', name: 'Grande Galerie', scene, slots, capture,
    near: 0.08, far: 340, exposure: 1.5, walk: 2.6, run: 7,
    before: arrange,
    pick(ray) {
      const own = slots.filter(s => s.filled).map(s => s.pic), h = ray.intersectObjects([blanks, ...own], false)[0];
      return h ? (h.object === blanks ? slots[h.instanceId] : h.object.userData.slot) : null;
    },
    loadInto, loadMany,
    constrain(p) {
      p.z = clampZ(p.z);
      // entre as colunas dá para chegar perto da parede; junto a elas, não
      const near = Math.abs(p.z - Math.round(p.z / BAY) * BAY), lim = near < 1.75 ? HW - 1.5 : HW - .7;
      if (Math.abs(p.x) > lim) { if (near < 1.75 && near > 1.45) p.z += Math.sign(p.z - Math.round(p.z / BAY) * BAY) * (1.75 - near); else p.x = Math.sign(p.x) * lim; }
      for (const bz of benchZ) {
        const dx = p.x, dz = p.z - bz;
        if (Math.abs(dx) < 1.8 && Math.abs(dz) < .85) {
          if (1.8 - Math.abs(dx) < .85 - Math.abs(dz)) p.x = Math.sign(dx || 1) * 1.8;
          else p.z = bz + Math.sign(dz || 1) * .85;
        }
      }
    },
    hotspot: p => p.z > -5 ? { label: 'Sair para a Cour Napoléon', go: 'pyramid' } : null,
    status(p) {
      const f = -p.z / L, k = Math.min(BAYS, Math.floor(f * BAYS) + 1);
      return { text: `Vão ${k} de ${BAYS}, ${Math.round(-p.z)} m de ${L} m`, progress: f };
    },
    jumpZ: f => clampZ(-f * L)
  };
}
