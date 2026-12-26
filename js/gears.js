/* Пара механизмов к сравнению промтов.
   good: точные шестерни, спутники катятся по венцу с настоящим передаточным числом.
   bad: та же вещь, сделанная кое-как: проворачивается рывком, упирается и отскакивает. */
(function () {
  'use strict';
  const T = window.THREE, { Stage, Spring, model, blob, swirl } = window.Stage3D;
  const RC = 0.53333;                                        // от центра до оси спутника

  function floor(s, w, lean) {
    const f = new T.Group(); f.position.y = -1.172; s.scene.add(f);
    const wide = blob(1, 0x000000, 0.34), near = blob(1, 0x000000, 0.62);
    wide.rotation.x = near.rotation.x = -Math.PI / 2; wide.scale.set(4.0 * w, 1.9, 1); near.scale.set(1.75 * w, 0.95, 1); wide.position.set(0.25, 0, 0.12); near.position.set(lean || 0, 0.0015, 0.03); wide.renderOrder = -3; near.renderOrder = -2;
    f.add(wide, near); return f;
  }
  const metal = (c, r, m) => new T.MeshStandardMaterial({ color: new T.Color().setScalar(c), metalness: m === undefined ? 1 : m, roughness: r });

  /* направленный свет: блики на шлифовке и настоящие тени между шестернями */
  function lights(s, k) {
    const r = s.renderer; r.shadowMap.enabled = true; r.shadowMap.type = T.VSMShadowMap;
    const key = new T.DirectionalLight(0xffffff, 1.5 * k); key.position.set(-3.2, 4.6, 5.2); key.castShadow = true;
    const n = window.Stage3D.phone.matches ? 384 : 512; key.shadow.mapSize.set(n, n); key.shadow.radius = 9; key.shadow.blurSamples = 24; key.shadow.bias = -0.0004; key.shadow.normalBias = 0.01;
    Object.assign(key.shadow.camera, { left: -1.9, right: 1.9, top: 1.9, bottom: -1.9, near: 1, far: 14 });
    const side = new T.DirectionalLight(0xffffff, 0.8 * k); side.position.set(5, 1.2, 2.6); s.scene.add(key, side);
    const f = new T.Mesh(new T.PlaneGeometry(9, 5), new T.ShadowMaterial({ opacity: 0.15, depthWrite: false })); f.rotation.x = -Math.PI / 2; f.position.y = -1.169; f.receiveShadow = true; s.scene.add(f);
  }
  const shade = (g) => g.traverse((o) => { if (o.isMesh && !o.name.startsWith('good_glass')) { o.castShadow = o.receiveShadow = true; } });

  /* ---------- хорошо ---------- */
  function buildGood(s) {
    return model('gears').then((all) => {
      const g = all.getObjectByName('good'), fine = s.grain(7), V = (v) => new T.Vector2(v, v);
      const lath = swirl(), ph = (col, r, a) => { const m = new T.MeshPhysicalMaterial({ color: new T.Color().setScalar(col), metalness: 1, roughness: r, anisotropy: a, vertexColors: true }); if (a) m.anisotropyMap = lath; return m; };
      const M = { steel: ph(0.36, 0.27, 0.8), pale: ph(0.52, 0.25, 0.8), dark: ph(0.06, 0.32, 0.8), black: ph(0.022, 0.36, 0), cut: ph(0.95, 0.12, 0) };
      M.black.normalMap = fine.normalMap; M.black.normalScale = V(0.08);
      const glass = new T.MeshStandardMaterial({ color: 0x000000, metalness: 0, roughness: 0.04, transparent: true, blending: T.AdditiveBlending, depthWrite: false, envMapIntensity: 0.55 });
      g.traverse((o) => { if (o.isMesh) o.material = o.name.startsWith('good_glass') ? glass : M[o.material.name] || M.steel; });
      const n = (k) => g.getObjectByName('good_' + k);
      Object.assign(s, { sun: n('sun'), carrier: n('carrier'), planets: [0, 1, 2, 3].map((k) => n('planet' + k)), w: new Spring(0.9, 10, 5), a: 0 });
      s.pivot.add(g); floor(s, 1); lights(s, 1); shade(g);
    });
  }
  function frameGood(s, t, dt, calm) {
    s.w.to = calm ? 0 : s.fast ? 3.4 : 0.9; s.a += s.w.step(dt) * dt;
    s.sun.rotation.z = s.a; s.carrier.rotation.z = s.a / 4;
    s.planets.forEach((p, k) => { const c = s.a / 4 + (k * Math.PI) / 2; p.position.set(RC * Math.cos(c), RC * Math.sin(c), 0); p.rotation.z = -s.a / 2; });
    s.pivot.rotation.set(s.pitch * 0.6 + s.ly * 0.05, -0.42 + s.yaw + s.lx * 0.14 + (calm ? 0 : Math.sin(t * 0.5) * 0.05), 0);
  }

  /* ---------- плохо ---------- */
  function buildBad(s) {
    return model('gears').then((all) => {
      const g = all.getObjectByName('bad'), a = s.grain(5), b = s.grain(7), V = (v) => new T.Vector2(v, v);
      const mk = (c, tx, k) => { const m = metal(c, 0.50, 0.92); m.vertexColors = true; m.normalMap = tx.normalMap; m.roughnessMap = tx.roughnessMap; m.normalScale = V(k); return m; };
      const M = { rough: mk(0.078, a, 0.50), rough2: mk(0.036, b, 0.46) };
      g.traverse((o) => { if (o.isMesh) o.material = M[o.material.name] || M.rough; });
      const n = (k) => g.getObjectByName('bad_' + k);
      s.sun = n('sun'); s.planets = [0, 1, 2].map((k) => { const o = n('planet' + k); return { o, r: Math.hypot(o.position.x, o.position.y), a: Math.atan2(o.position.y, o.position.x), q: o.quaternion.clone(), j: 0 }; });
      s.fallen = n('fallen'); s.fq = s.fallen.quaternion.clone(); s.fp = s.fallen.position.clone();
      s.lean = new Spring(0.075, 220, 9); s.ang = new Spring(0, 120, 9); s.rock = new Spring(0, 60, 2.4); s.next = 0.6; s.step = 0;
      s.pivot.add(g); floor(s, 1.05, 0.05); lights(s, 1.25); shade(g);
    });
  }
  function frameBad(s, t, dt, calm) {
    if (!calm && t > s.next) {                                // рывок: провернулся, упёрся, отскочил
      s.step = (s.step + 1) % 4; const jam = s.step !== 3;
      s.ang.to += jam ? 0.16 : -0.30; s.ang.s += jam ? 3.4 : -2.6; s.lean.s += jam ? -1.15 : 0.9; s.rock.s += jam ? 1.5 : -0.9;
      s.planets.forEach((p, k) => { p.j = (jam ? 1 : -0.7) * (0.6 + 0.4 * ((s.step + k) % 3)); });
      s.next = t + (s.fast ? 0.34 : [0.55, 0.42, 1.5, 0.9][s.step]);
    }
    const a = s.ang.step(dt), L = s.lean.step(dt), R = s.rock.step(dt);
    s.sun.rotation.z = a; s.sun.position.x = 0.03 + Math.sin(a * 3) * 0.012;
    s.planets.forEach((p, k) => {
      p.j *= Math.pow(0.03, dt); const c = p.a + a * 0.10 + p.j * 0.02;
      p.o.position.set(p.r * Math.cos(c), p.r * Math.sin(c), p.j * 0.03 * (k - 1)); p.o.quaternion.copy(p.q); p.o.rotateZ(-a * [0.55, 1.3, 0.35][k] + p.j * 0.12); p.o.rotateX(p.j * 0.06);
    });
    s.fallen.quaternion.copy(s.fq); s.fallen.rotateX(R * 0.10); s.fallen.position.y = s.fp.y + Math.abs(R) * 0.012;
    s.pivot.rotation.set(s.pitch * 0.6 + s.ly * 0.05, 0.42 + s.yaw + s.lx * 0.14 + (calm ? 0 : Math.sin(t * 0.43 + 1) * 0.05), L * 0.9);
  }

  const mount = (canvas, build, frame) => new Stage(canvas, {
    light: 'light', fov: 18, exposure: 1.0, build, frame,
    fit(s, a) { const d = Math.max(8.4, 8.4 * (1.12 / a)); s.camera.position.set(0, 0.55, d); s.camera.lookAt(0, -0.07, 0); },
  });
  window.Gears = { good: (c) => mount(c, buildGood, frameGood), bad: (c) => mount(c, buildBad, frameBad) };
})();
