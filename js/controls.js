// Controles em primeira pessoa: teclado + mouse (pointer lock) e toque (joystick + arrastar).
// O olhar e o passo têm inércia: a entrada define um alvo e a câmera chega nele suavemente,
// no mesmo ritmo a 30, 60 ou 120 quadros por segundo.
const ease = (rate, dt) => 1 - Math.exp(-rate * dt);
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

export class Controls {
  constructor(canvas, camera, { onTap, cross, joy, knob }) {
    Object.assign(this, { canvas, camera, onTap, cross, joy, knob });
    this.yaw = this.pitch = 0;             // alvo do olhar
    this.sy = this.sp = 0;                 // olhar suavizado
    this.spin = { x: 0, y: 0, t: 0 };      // embalo ao soltar o dedo
    this.vel = { x: 0, z: 0 };
    this.locked = false; this.enabled = true;
    this.keys = {}; this.move = { x: 0, y: 0 };
    this.joyId = null; this.joyO = null; this.looks = new Map();
    this.goal = null; this.stride = 0; this.sway = 0; this.eye = 1.65;
    camera.rotation.order = 'YXZ';

    addEventListener('keydown', e => { this.keys[e.code] = true; });
    addEventListener('keyup', e => { this.keys[e.code] = false; });
    addEventListener('blur', () => { this.keys = {}; });
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === canvas;
      cross.style.display = this.locked ? 'block' : 'none';
    });
    canvas.addEventListener('pointerdown', e => this.down(e));
    canvas.addEventListener('pointermove', e => this.moveP(e));
    canvas.addEventListener('pointerup', e => this.up(e));
    canvas.addEventListener('pointercancel', e => this.up(e));
  }

  down(e) {
    this.canvas.focus(); this.spin.x = this.spin.y = 0;
    const p = { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now(), type: e.pointerType };
    if (e.pointerType === 'touch' && this.joyId === null && e.clientX < innerWidth * 0.42 && e.clientY > innerHeight * 0.45) {
      this.joyId = e.pointerId; this.joyO = p;
    } else this.looks.set(e.pointerId, p);
    try { this.canvas.setPointerCapture(e.pointerId); } catch (_) {}
  }

  moveP(e) {
    if (this.locked && e.pointerType === 'mouse') { this.turn(e.movementX, e.movementY, 0.0022); return; }
    if (e.pointerId === this.joyId) {
      const R = 50; let dx = e.clientX - this.joyO.x, dy = e.clientY - this.joyO.y;
      const m = Math.hypot(dx, dy); if (m > R) { dx *= R / m; dy *= R / m; }
      if (m > 6 && this.joy.style.display !== 'block') Object.assign(this.joy.style, { left: this.joyO.x + 'px', top: this.joyO.y + 'px', display: 'block' });
      this.knob.style.transform = `translate(${dx}px,${dy}px)`;
      // zona morta e curva: permite passos bem lentos sem tremer
      const q = Math.max(0, Math.min(1, m / R) - .1) / .9, g = m ? q * q * (1.5 - .5 * q) / Math.min(m, R) : 0;
      this.move.x = dx * g; this.move.y = dy * g; return;
    }
    const p = this.looks.get(e.pointerId); if (!p) return;
    const k = p.type === 'touch' ? 0.0052 : 0.004, dx = e.clientX - p.x, dy = e.clientY - p.y, now = performance.now();
    this.turn(dx, dy, k);
    const dt = Math.max(1, now - this.spin.t) / 1000, a = Math.min(1, dt * 25); this.spin.t = now;
    this.spin.vx = (this.spin.vx || 0) * (1 - a) + dx * k / dt * a; this.spin.vy = (this.spin.vy || 0) * (1 - a) + dy * k / dt * a;
    p.x = e.clientX; p.y = e.clientY;
  }

  up(e) {
    if (e.pointerId === this.joyId) {
      const o = this.joyO; this.joyId = null; this.move.x = this.move.y = 0;
      this.joy.style.display = 'none'; this.knob.style.transform = '';
      if (e.type === 'pointerup' && Math.hypot(e.clientX - o.x, e.clientY - o.y) < 8 && performance.now() - o.t < 350) this.onTap(e.clientX, e.clientY, { fromLock: false, type: 'touch' });
      return;
    }
    const p = this.looks.get(e.pointerId); this.looks.delete(e.pointerId);
    if (e.type !== 'pointerup') return;
    if (this.locked && e.pointerType === 'mouse') { this.onTap(innerWidth / 2, innerHeight / 2, { fromLock: true, type: 'mouse' }); return; }
    if (!p) return;
    if (Math.hypot(e.clientX - p.sx, e.clientY - p.sy) < 8 && performance.now() - p.t < 450) { this.spin.vx = this.spin.vy = 0; this.onTap(e.clientX, e.clientY, { fromLock: false, type: p.type }); return; }
    if (!calm && performance.now() - this.spin.t < 60) { const c = v => Math.max(-3, Math.min(3, v || 0)); this.spin.x = c(this.spin.vx); this.spin.y = c(this.spin.vy); }
    this.spin.vx = this.spin.vy = 0;
  }

  turn(dx, dy, k) { this.yaw -= dx * k; this.pitch = Math.max(-1.2, Math.min(1.3, this.pitch - dy * k)); }

  lock() {
    if (!this.canvas.requestPointerLock) return;
    try { const r = this.canvas.requestPointerLock(); if (r && r.catch) r.catch(() => {}); } catch (_) {}
  }
  unlock() { if (document.pointerLockElement) document.exitPointerLock(); }

  setView(pos, yaw, pitch = 0) {
    this.camera.position.copy(pos); this.eye = pos.y;
    this.yaw = this.sy = yaw; this.pitch = this.sp = pitch; this.goal = null;
    this.vel.x = this.vel.z = this.spin.x = this.spin.y = this.sway = 0;
    this.camera.rotation.set(pitch, yaw, 0);
  }

  // Caminha até um ponto do chão.
  walkTo(x, z) { this.goal = { x, z, stuck: 0 }; }

  // env.constrain(pos, prev) corrige colisões. Retorna true se a câmera mudou.
  update(dt, env) {
    const k = this.keys, pos = this.camera.position; let fx = 0, fz = 0;
    if (this.enabled) {
      if (k.KeyW || k.ArrowUp) fz -= 1;
      if (k.KeyS || k.ArrowDown) fz += 1;
      if (k.KeyA || k.ArrowLeft) fx -= 1;
      if (k.KeyD || k.ArrowRight) fx += 1;
      fx += this.move.x; fz += this.move.y;
    } else this.goal = null;

    // olhar
    if (this.spin.x || this.spin.y) {
      this.turn(this.spin.x * dt, this.spin.y * dt, 1);
      const d = Math.exp(-5 * dt); this.spin.x *= d; this.spin.y *= d;
      if (Math.hypot(this.spin.x, this.spin.y) < .02) this.spin.x = this.spin.y = 0;
    }
    const a = ease(this.locked ? 38 : 24, dt), oy = this.sy, op = this.sp;
    this.sy += (this.yaw - this.sy) * a; this.sp += (this.pitch - this.sp) * a;
    if (Math.abs(this.yaw - this.sy) < 1e-5) this.sy = this.yaw;
    if (Math.abs(this.pitch - this.sp) < 1e-5) this.sp = this.pitch;

    // passo: velocidade desejada no plano do chão
    const m = Math.hypot(fx, fz); let vx = 0, vz = 0;
    if (m > .01) {
      this.goal = null;
      const v = (k.ShiftLeft || k.ShiftRight ? env.run : env.walk * (this.joyId !== null ? 1.5 : 1)) * Math.min(1, m) / m, s = Math.sin(this.sy), c = Math.cos(this.sy);
      vx = (fx * c + fz * s) * v; vz = (-fx * s + fz * c) * v;
    } else if (this.goal) {
      const dx = this.goal.x - pos.x, dz = this.goal.z - pos.z, d = Math.hypot(dx, dz);
      if (d < .06) this.goal = null;
      else { const v = Math.min(env.walk * 1.7, d * 2.2); vx = dx / d * v; vz = dz / d * v; }
    }
    const b = ease(m > .01 || this.goal ? 7 : 9, dt);
    this.vel.x += (vx - this.vel.x) * b; this.vel.z += (vz - this.vel.z) * b;
    let sp = Math.hypot(this.vel.x, this.vel.z);
    if (sp < .004 && !this.goal) { this.vel.x = this.vel.z = sp = 0; }
    if (sp) {
      const prev = pos.clone(); pos.x += this.vel.x * dt; pos.z += this.vel.z * dt;
      env.constrain(pos, prev);
      const rx = (pos.x - prev.x) / dt, rz = (pos.z - prev.z) / dt, real = Math.hypot(rx, rz);
      if (real < sp * .9) { this.vel.x = rx; this.vel.z = rz; } // desliza na parede em vez de empurrar
      if (this.goal && real < .15 && (this.goal.stuck += dt) > .4) this.goal = null;
      this.stride += real * dt; sp = real;
    }
    // balanço discreto da passada
    const sway = calm ? 0 : Math.min(1, sp / 2); this.sway += (sway - this.sway) * ease(5, dt);
    if (this.sway < .002 && !sway) this.sway = 0;
    const ph = this.stride * 2 * Math.PI / 1.5;
    pos.y = this.eye + Math.sin(ph) * .016 * this.sway;
    this.camera.rotation.set(this.sp, this.sy, Math.sin(ph / 2) * .0014 * this.sway);
    return sp > 0 || this.sway > 0 || this.sy !== oy || this.sp !== op;
  }
}
