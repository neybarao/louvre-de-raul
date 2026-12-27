import * as THREE from 'three';

// Carrega texturas e a luz pré-calculada, e cria materiais que a usam.
const BASE = new URL('../assets/', import.meta.url).href;

export class Assets {
  constructor(renderer) { this.aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy()); this.loader = new THREE.TextureLoader(); this.jobs = []; }
  tex(file, { srgb = false, size = 0, clamp = false, mips = true, flipY = true, aniso } = {}) {
    let ok; this.jobs.push(new Promise(r => { ok = r; }));
    const t = this.loader.load(BASE + file, () => ok(true), undefined, () => ok(false));
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
    t.flipY = flipY; t.anisotropy = aniso || this.aniso;
    if (!mips) { t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; }
    if (size) t.repeat.setScalar(1 / size);
    return t;
  }
  // par cor + normal/rugosidade; size = metros cobertos pela imagem
  pair(name, size) { return { a: this.tex(name + '-a.webp', { srgb: true, size }), n: this.tex(name + '-n.webp', { size }) }; }
  async light(name) {
    const get = f => fetch(BASE + f).then(r => { if (!r.ok) throw new Error(f + ' ' + r.status); return r; });
    const [idx, bin] = await Promise.all([get(name + '-light.json').then(r => r.json()), get(name + '-light.bin').then(r => r.arrayBuffer())]);
    return { max: idx.max, of: k => new Uint8Array(bin, idx[k][0], idx[k][1] * 3) };
  }
  ready() { return Promise.all(this.jobs); }
}

// Converte um Builder em geometrias three, uma por material, com a luz de cada vértice.
export function toGeometries(b, light) {
  const out = {}; let at = 0;
  for (const [tag, g] of Object.entries(b.parts)) {
    const n = g.p.length / 3, geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(g.p, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(Int8Array.from(flat4(g.n), v => Math.round(v * 127)), 4, true));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(g.uv, 2));
    const src = light.subarray(at * 3, (at + n) * 3), irr = new Uint8Array(n * 4);
    for (let k = 0; k < n; k++) { irr[k * 4] = src[k * 3]; irr[k * 4 + 1] = src[k * 3 + 1]; irr[k * 4 + 2] = src[k * 3 + 2]; }
    geo.setAttribute('irr', new THREE.BufferAttribute(irr, 4, true));
    geo.setIndex(n > 65535 ? new THREE.Uint32BufferAttribute(g.i, 1) : new THREE.Uint16BufferAttribute(g.i, 1));
    out[tag] = geo; at += n;
  }
  return out;
}
function flat4(n) { const o = new Float32Array(n.length / 3 * 4); for (let i = 0, j = 0; i < n.length; i += 3, j += 4) { o[j] = n[i]; o[j + 1] = n[i + 1]; o[j + 2] = n[i + 2]; } return o; }

// MeshStandardMaterial cuja luz difusa vem do cálculo prévio; o mapa de ambiente só dá o brilho.
// mode: 'vertex' (atributo irr), 'map' (textura, uv dada por mapUv em GLSL) ou 'code' (expressão GLSL).
export function baked(params, { mode = 'vertex', max = 1, map, mapUv, code, bump = .55, spec = 1, head = '', radiance = '' , after = '' } = {}) {
  const { userUniforms, ...std } = params;
  const m = new THREE.MeshStandardMaterial(std), u = { irrMax: { value: max }, irrMap: { value: map || null }, ...userUniforms };
  m.userData.uniforms = u;
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\n${mode === 'vertex' ? 'attribute vec4 irr;' : ''} varying vec3 vIrr; varying vec3 vWp; varying vec3 vWn;`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 wp_ = vec4(transformed, 1.); vec3 wn_ = objectNormal;
        #ifdef USE_INSTANCING
          wp_ = instanceMatrix * wp_; wn_ = mat3(instanceMatrix) * wn_;
        #endif
        vWp = (modelMatrix * wp_).xyz; vWn = mat3(modelMatrix) * wn_;
        vIrr = ${mode === 'vertex' ? 'irr.rgb * irr.rgb' : 'vec3(1.)'};`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vIrr; varying vec3 vWp; varying vec3 vWn; uniform float irrMax; uniform sampler2D irrMap; vec3 wDir(vec3 v) { return normalize((vec4(v, 0.) * viewMatrix).xyz); }\n${head}`)
      .replace('#include <normal_fragment_maps>', `#ifdef USE_NORMALMAP
          vec3 nm_ = texture2D(normalMap, vNormalMapUv).xyz; nm_.xy = (nm_.xy * 2. - 1.) * normalScale; nm_.z = sqrt(max(0., 1. - dot(nm_.xy, nm_.xy)));
          normal = normalize(tbn * nm_);
        #endif`)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = roughness;
        #ifdef USE_NORMALMAP
          roughnessFactor *= texture2D(normalMap, vNormalMapUv).b;
        #endif`)
      .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
        vec3 wN = wDir(normal);
        vec3 E_ = ${mode === 'vertex' ? 'vIrr * irrMax' : mode === 'map' ? `pow(texture2D(irrMap, ${mapUv}).rgb, vec3(2.)) * irrMax` : code};
        #ifdef USE_NORMALMAP
          E_ *= max(.35, 1. + ${bump.toFixed(2)} * dot(wN - normalize(vWn), vec3(.35, 1., .25)) );
        #endif
        #if defined(USE_ENVMAP)
          iblIrradiance = vec3(0.);
          radiance *= ${spec.toFixed(2)} * clamp(dot(E_, vec3(.4)) + .08, 0., 1.);
        #endif
        irradiance += E_ * PI;
        ${radiance}`)
      .replace('#include <tonemapping_fragment>', `${after}\n#include <tonemapping_fragment>`);
  };
  m.customProgramCacheKey = () => [mode, mapUv, code, bump, spec, head, radiance, after].join('|');
  return m;
}
