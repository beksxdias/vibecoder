/* Куб промта. Шесть блоков = шесть частей формулы. Пустое поле: блок парит в стороне, заполненное: встаёт на место.
   Управляет им constructor.js через PromptCube.set / focus / pulse. */
(function () {
  'use strict';
  const T = window.THREE, { Stage, Spring, model, blob } = window.Stage3D;
  const AWAY = 0.66;                                         // как далеко отлетают блоки
  const FACE = [[0, 0.34], [90, 0.34], [180, 0.34], [270, 0.34], [0, 1.02], [0, -0.80]];   // поворот к грани: градусы вокруг оси, наклон
  const state = { filled: [0, 0, 0, 0, 0, 0], focus: -1 };
  let S = null;

  function build(stage) {
    return model('cube').then((g) => {
      S = stage; const gr = stage.grain, soft = gr(5), fine = gr(9), V = (v) => new T.Vector2(v, v);
      const metal = (c, r, tx, bump) => new T.MeshStandardMaterial(Object.assign({ color: new T.Color().setScalar(c), metalness: 1, roughness: r }, tx ? { normalMap: tx.normalMap, roughnessMap: tx.roughnessMap, normalScale: V(bump) } : {}));
      const M = { silver: metal(0.05, 0.40, soft, 0.10), cut: metal(0.95, 0.12), black: metal(0.62, 0.36, fine, 0.07), steel: metal(0.36, 0.30, fine, 0.06), ink: new T.MeshStandardMaterial({ color: 0xcfcfcf, roughness: 0.6, metalness: 0, emissive: 0xcfcfcf, emissiveIntensity: 0.62 }) };
      M.silver.envMap = stage.scene.environment; M.silver.envMapIntensity = 0.09; stage.silver = M.silver;   // грани почти чёрные, чтобы подписи читались под любым углом
      stage.blocks = []; stage.leds = [];
      for (let i = 0; i < 6; i++) {
        const b = g.getObjectByName('block' + i), led = new T.MeshBasicMaterial({ color: 0x111111, toneMapped: false });
        b.traverse((o) => { if (o.isMesh) o.material = o.material.name === 'led' ? led : M[o.material.name] || M.steel; });
        const dir = new T.Vector3(0, 0, 1).applyQuaternion(b.quaternion).round();
        stage.blocks.push({ o: b, dir, q: b.quaternion.clone(), e: new Spring(1, 70, 11.5), f: new Spring(0, 60, 12), led, hit: 0 }); stage.pivot.add(b);
      }
      stage.glow = new T.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
      stage.orb = new T.Mesh(new T.SphereGeometry(0.25, 40, 24), stage.glow); stage.pivot.add(stage.orb);
      stage.halo = blob(5.2, 0xffffff, 0.3, true); stage.scene.add(stage.halo);
      stage.seam = new T.Mesh(new T.BoxGeometry(1.962, 1.962, 1.962), new T.MeshBasicMaterial({ color: 0x000000, toneMapped: false })); stage.seam.visible = false; stage.pivot.add(stage.seam);
      stage.lamp = new T.PointLight(0xffffff, 3, 4, 1.6); stage.pivot.add(stage.lamp);
      stage.ry = new Spring(-0.52, 16, 7); stage.rx = new Spring(0.34, 16, 7); stage.power = new Spring(0.25, 40, 9); stage.turn = 0; stage.done = 0;
    });
  }

  function aim(i) {                                          // повернуть куб гранью i к зрителю, по короткому пути
    if (!S || !S.ry) return; let y = -0.52 - (FACE[i][0] * Math.PI) / 180; const p = Math.PI * 2;
    while (y - S.ry.to > Math.PI) y -= p; while (y - S.ry.to < -Math.PI) y += p; S.ry.to = y; S.rx.to = FACE[i][1];
  }

  function frame(s, t, dt, calm) {
    const n = state.filled.reduce((a, b) => a + b, 0), full = n === 6;
    if (full && !s.wasFull) { s.power.s += 26; if (!calm) s.ry.to += Math.PI * 2; s.rx.to = 0.42; }
    s.wasFull = full; s.done += ((full ? 1 : 0) - s.done) * (1 - Math.pow(0.05, dt));
    if (!calm && !s.drag) s.turn += dt * (full ? 0.22 : state.focus < 0 ? 0.10 : 0) ;
    if (state.focus >= 0 && !full) s.turn *= Math.pow(0.2, dt);
    const sway = calm ? 0 : Math.sin(t * 0.55) * 0.07;
    s.pivot.rotation.set(s.rx.step(dt) + s.pitch + s.ly * 0.08 + (calm ? 0 : Math.sin(t * 0.42) * 0.03), s.ry.step(dt) + s.turn + s.yaw + s.lx * 0.16 + sway, 0, 'XYZ');
    s.pivot.position.y = calm ? 0 : Math.sin(t * 0.8) * 0.035;
    let shock = 0;
    s.blocks.forEach((b, i) => {
      const on = state.filled[i]; b.e.to = on ? 0 : 1; b.f.to = state.focus === i && !on ? 1 : 0;
      const was = b.e.v, e = b.e.step(dt), f = b.f.step(dt);
      if (on && was > 0.02 && e <= 0.02) { b.hit = 1; s.power.s += 6; }              // щелчок: блок встал на место
      b.hit *= Math.pow(0.02, dt); shock += b.hit;
      const float = calm ? 0 : Math.sin(t * 0.9 + i * 1.7) * 0.035 * Math.max(0, e);
      b.o.position.copy(b.dir).multiplyScalar(Math.max(-0.004, e) * AWAY + float + f * 0.13);
      b.o.quaternion.copy(b.q);
      if (!calm && e > 0.01) { b.o.rotateX(Math.sin(t * 0.7 + i * 2.1) * 0.045 * e); b.o.rotateY(Math.sin(t * 0.6 + i * 1.3) * 0.045 * e); }
      const wave = calm ? 1 : 0.72 + 0.28 * Math.sin(t * 2.2 - i * 1.05);
      b.led.color.setScalar(on ? 1.05 * wave + b.hit * 1.5 : 0.05 + f * (0.34 + (calm ? 0 : 0.18 * Math.sin(t * 5))));
    });
    s.power.to = 0.28 + n * 0.12; const p = Math.max(0.05, s.power.step(dt)), breath = calm ? 1 : 1 + 0.06 * Math.sin(t * 1.9);
    s.glow.color.setScalar(Math.min(1.25, 0.55 + p * 0.7)); s.orb.scale.setScalar((0.66 + p * 0.30) * breath); s.lamp.intensity = 1.2 + p * 7;
    s.halo.material.opacity = Math.min(0.55, (0.10 + p * 0.22) * breath) * (1 - s.done * 0.45); s.halo.position.set(0, s.pivot.position.y, -2.4); s.halo.scale.setScalar(0.9 + p * 0.25 + s.done * 0.5);
    const closed = s.blocks.every((b) => b.e.v < 0.03); s.seam.visible = closed; if (closed) s.seam.material.color.setScalar(Math.min(1.2, p * 1.05) * breath);
    s.camera.position.z = s.dist + shock * 0.05;
  }

  window.PromptCube = {
    mount(canvas) {
      return new Stage(canvas, { light: 'dark', fov: 22, exposure: 1.15, build, frame, relight(s) { s.silver.envMap = s.scene.environment; }, fit(s, a) { s.dist = a > 1 ? 11.4 : 11.4 / Math.max(0.62, a) * 0.98; s.camera.position.set(0, 0, s.dist); s.camera.lookAt(0, 0, 0); } });
    },
    set(i, on) { state.filled[i] = on ? 1 : 0; },
    focus(i) { state.focus = i; if (i >= 0) aim(i); },
    pulse() { if (S && S.power) { S.power.s += 18; S.blocks.forEach((b) => { if (b.e.to === 0) b.hit = 0.6; }); } },   // промт скопирован: куб вспыхивает
  };
})();
