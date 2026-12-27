import * as THREE from 'three';
import { textureFactory } from './textures.js';
import { Assets } from './baked.js';
import { Controls } from './controls.js';
import { createGallery, L } from './gallery.js';
import { createCourtyard } from './courtyard.js';

// AgX com um pouco mais de contraste e cor, mais perto de uma fotografia revelada.
THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace('vec3 CustomToneMapping( vec3 color ) { return color; }',
  `vec3 CustomToneMapping( vec3 color ) {
    color = AgXToneMapping(color);
    color = pow(color, vec3(1.42)) * 1.42 / (1. + .42 * color * color); // curva em S: pretos firmes, brancos suaves
    return clamp(mix(vec3(dot(color, vec3(.2126, .7152, .0722))), color, 1.14), 0., 1.);
  }`);

const $ = id => document.getElementById(id);
const canvas = $('c'), debug = new URLSearchParams(location.search).has('debug');
const phone = matchMedia('(pointer: coarse)').matches;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.CustomToneMapping;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false; // sol e palácio são fixos: a sombra é desenhada uma vez só

const assets = new Assets(renderer);
const ctx = { renderer, assets, canvasTex: textureFactory(renderer), pmrem: new THREE.PMREMGenerator(renderer), tier: phone ? 'phone' : 'desktop' };
const camera = new THREE.PerspectiveCamera(66, 1, 0.08, 340);
const EYE = 1.65, V = (x, z) => new THREE.Vector3(x, EYE, z);

// ---------- resolução adaptativa ----------
const res = { max: Math.min(devicePixelRatio, 2), min: Math.min(devicePixelRatio, 1), now: 0, t: 0, n: 0, tries: 0 };
res.now = Math.min(res.max, phone ? 1.75 : 2);
function resize() {
  const w = innerWidth, h = innerHeight; camera.aspect = w / h;
  camera.fov = w < h ? 76 : 64; // em pé, abre mais o campo para não virar um túnel
  camera.updateProjectionMatrix(); renderer.setPixelRatio(res.now); renderer.setSize(w, h, false); dirty = true;
}
function tuneResolution(ms) {
  if (ms > 100) return; // engasgo isolado (aba voltando, carregamento)
  res.t += ms; if (++res.n < 45) return;
  const avg = res.t / res.n; res.t = res.n = 0; let r = res.now;
  if (avg > 20.5) { r *= .85; res.tries++; } else if (avg < 17.4 && res.tries < 4) r *= 1.08;
  r = Math.max(res.min, Math.min(res.max, r));
  if (Math.abs(r - res.now) > .02) { res.now = r; resize(); }
}
let dirty = true;
addEventListener('resize', resize);

// ---------- ambientes ----------
// O pátio abre primeiro; a galeria é preparada em seguida, em segundo plano.
const worlds = {};
async function prepare(name, make) {
  const w = await make(ctx); await assets.ready();
  if (w.capture) w.capture();
  await renderer.compileAsync(w.scene, camera).catch(() => {});
  return worlds[name] = w;
}
const loading = {};
const get = name => worlds[name] || (loading[name] ||= prepare(name, name === 'gallery' ? createGallery : createCourtyard));

// Destinos do mapa. yaw 0 = olhando para o norte do pátio / para o fundo da galeria.
const PLACES = {
  arrival:   { world: 'courtyard', label: 'Chegada à Cour Napoléon', pos: V(-84, 7), yaw: -Math.PI / 2 - .07, pitch: .13 },
  pyramid:   { world: 'courtyard', label: 'Ao pé da pirâmide', pos: V(-27, 9), yaw: -Math.PI / 2 + .25, pitch: .3 },
  horloge:   { world: 'courtyard', label: "Pavillon de l'Horloge", pos: V(23, 9), yaw: -Math.PI / 2 + .25, pitch: .36 },
  richelieu: { world: 'courtyard', label: 'Ala Richelieu', pos: V(-66, -24), yaw: -.5, pitch: .24 },
  denon:     { world: 'courtyard', label: 'Ala Denon', pos: V(-66, 24), yaw: Math.PI + .5, pitch: .24 },
  pools:     { world: 'courtyard', label: "Espelhos d'água", pos: V(-31, 40), yaw: -.62, pitch: .06 },
  'gallery-start': { world: 'gallery', label: 'Início da Grande Galerie', pos: V(.6, -3.5), yaw: 0, pitch: .06 },
  'gallery-mid':   { world: 'gallery', label: 'Meio da Grande Galerie', pos: V(-1.8, -L / 2 + 2), yaw: -.1, pitch: .08 },
  'gallery-end':   { world: 'gallery', label: 'Fim da Grande Galerie', pos: V(1.5, -L + 3), yaw: Math.PI, pitch: .06 }
};

let world = null, hot = null, lastStatus = '', travel = 0;
const controls = new Controls(canvas, camera, { onTap, cross: $('cross'), joy: $('joy'), knob: $('knob') });

function place(id) {
  const p = PLACES[id];
  world = worlds[p.world];
  camera.near = world.near; camera.far = world.far; camera.updateProjectionMatrix();
  renderer.toneMappingExposure = world.exposure;
  controls.setView(p.pos, p.yaw, p.pitch);
  document.body.dataset.world = world.id;
  $('title').textContent = world.name; lastStatus = ''; dirty = true;
  for (const b of document.querySelectorAll('[data-place]')) b.classList.toggle('here', b.dataset.place === id);
}
const wait = ms => new Promise(r => setTimeout(r, ms));
// Troca de ponto com escurecimento curto, em vez de corte seco.
async function goTo(id) {
  if (!PLACES[id]) return;
  const mine = ++travel, veil = $('veil'); controls.enabled = false; veil.classList.add('on');
  const [w] = await Promise.all([Promise.resolve(get(PLACES[id].world)).catch(() => null), wait(280)]);
  if (mine !== travel) return;
  if (w) { place(id); toast(PLACES[id].label); } else { delete loading[PLACES[id].world]; toast('Não foi possível abrir. Verifique a conexão.'); }
  await wait(60); veil.classList.remove('on'); controls.enabled = $('map').hidden;
}

// ---------- toque: quadros e caminhar ----------
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), hitP = new THREE.Vector3(), floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
let target = null;
function onTap(x, y, { fromLock, type }) {
  if (!world || !controls.enabled) return;
  ndc.set(x / innerWidth * 2 - 1, -(y / innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera); ray.far = 9;
  const slot = world.pick && world.pick(ray);
  if (slot) { target = slot; controls.unlock(); $('fileOne').value = ''; $('fileOne').click(); return; }
  if (type === 'mouse') { if (!fromLock) controls.lock(); return; }
  if (ray.ray.intersectPlane(floorPlane, hitP)) {
    const d = hitP.distanceTo(camera.position), max = world.id === 'gallery' ? 26 : 45;
    if (d > max) hitP.lerpVectors(camera.position, hitP, max / d);
    controls.walkTo(hitP.x, hitP.z);
    const m = $('step'); m.style.left = x + 'px'; m.style.top = y + 'px'; m.classList.remove('on'); void m.offsetWidth; m.classList.add('on');
  }
}
$('fileOne').addEventListener('change', async e => {
  const f = e.target.files[0]; if (!f || !target) return;
  toast(await worlds.gallery.loadInto(target, f) ? 'Desenho colocado' : 'Não consegui abrir essa imagem'); dirty = true;
});
$('addBtn').addEventListener('click', () => { $('fileMany').value = ''; $('fileMany').click(); });
$('fileMany').addEventListener('change', async e => {
  const files = [...e.target.files]; if (!files.length || !worlds.gallery) return;
  const n = await worlds.gallery.loadMany(files, camera.position); dirty = true;
  toast(n === 1 ? '1 desenho pendurado perto de você' : `${n} desenhos pendurados perto de você`);
});

// ---------- planta da galeria ----------
const plan = $('plan');
plan.innerHTML = Array.from({ length: 11 }, (_, i) => `<i style="left:${(i + 1) / 12 * 100}%"></i>`).join('') + '<b id="dot"></b>';
plan.addEventListener('click', async e => {
  if (!world || world.id !== 'gallery') return;
  const r = plan.getBoundingClientRect(), z = world.jumpZ((e.clientX - r.left) / r.width), veil = $('veil');
  veil.classList.add('on'); await wait(260);
  controls.setView(V(0, z), controls.yaw, controls.pitch); world.constrain(camera.position, camera.position); dirty = true;
  veil.classList.remove('on');
});

// ---------- mapa ----------
function openMap() { controls.unlock(); controls.enabled = false; $('map').hidden = false; $('mapClose').focus(); }
function closeMap() { $('map').hidden = true; controls.enabled = true; canvas.focus(); }
$('mapBtn').addEventListener('click', openMap);
$('mapClose').addEventListener('click', closeMap);
$('map').addEventListener('click', e => { if (e.target.id === 'map') closeMap(); });
for (const el of document.querySelectorAll('[data-place]')) {
  el.addEventListener('click', () => { closeMap(); goTo(el.dataset.place); });
  el.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); el.click(); } });
}
addEventListener('keydown', e => {
  if (e.code === 'KeyM' && $('intro').style.display === 'none') { $('map').hidden ? openMap() : closeMap(); }
  if (e.code === 'Escape' && !$('map').hidden) closeMap();
  if (e.code === 'KeyE' && hot) $('hotBtn').click();
});
$('hotBtn').addEventListener('click', () => { if (hot) goTo(hot.go); });

// ---------- interface ----------
$('goBtn').addEventListener('click', () => { $('intro').style.display = 'none'; canvas.focus(); });
$('helpBtn').addEventListener('click', () => { $('intro').style.display = 'grid'; });
$('minBtn').addEventListener('click', () => $('card').classList.add('min'));
$('maxBtn').addEventListener('click', () => $('card').classList.remove('min'));
if (phone) $('card').classList.add('min');
let toastT;
function toast(msg) { const t = $('toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 2200); }

// ---------- loop ----------
const dot = $('dot'), where = $('where'), hotBtn = $('hotBtn');
let last = 0, idle = 0;
function draw(now) {
  if (world.before) { camera.updateMatrixWorld(); world.before(camera, now); }
  renderer.render(world.scene, camera);
}
function frame(t) {
  requestAnimationFrame(frame);
  const ms = t - last, dt = Math.min(ms / 1000, .05); last = t;
  if (!world || dt <= 0) return;
  const moved = controls.update(dt, world);
  const st = world.status(camera.position);
  if (st.text !== lastStatus) { where.textContent = st.text; lastStatus = st.text; if (st.progress !== null) dot.style.left = (st.progress * 100) + '%'; }
  const h = world.hotspot(camera.position);
  if ((h && h.label) !== (hot && hot.label)) { hot = h; hotBtn.hidden = !h; if (h) hotBtn.textContent = h.label; }
  // parado: só redesenha se algo se mexe (a água, a 30 qps), para poupar bateria
  if (moved) tuneResolution(ms); else res.t = res.n = 0;
  if (moved || dirty || (world.animated && ++idle % 2)) { dirty = false; draw(t / 1000); }
}

resize();
try {
  await get('courtyard');
  place('arrival'); draw(0); window.__ok = true;
  const l = $('load'); l.classList.add('off'); setTimeout(() => l.remove(), 900);
  if (debug) { // usado por tools/ e testes: desenha um quadro sob demanda, com o laço parado
    await get('gallery');
    window.__shot = (id, v) => {
      place(id); if (v) { controls.setView(new THREE.Vector3(v[0], v[4] || EYE, v[1]), v[2], v[3]); if (v[5]) { camera.fov = v[5]; camera.updateProjectionMatrix(); } }
      camera.updateMatrixWorld(); draw(1); draw(1); const i = renderer.info.render;
      return { img: canvas.toDataURL('image/jpeg', .9), info: { calls: i.calls, tris: i.triangles } };
    };
    window.__controls = controls;
  } else { requestAnimationFrame(frame); get('gallery').catch(() => { delete loading.gallery; }); }
} catch (e) { console.error(e); $('load').textContent = 'Não foi possível carregar a cena. Verifique a conexão e recarregue a página.'; }
