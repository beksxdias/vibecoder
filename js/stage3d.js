/* Живые 3D-сцены: свет студии, металл, вращение мышкой.
   Конкретные сцены описаны в cube.js (конструктор) и gears.js (плохо / хорошо). */
(function () {
  'use strict';
  const T = window.THREE;
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const phone = matchMedia('(max-width: 760px), (pointer: coarse)');
  const parsed = {};

  /* ---------- модели ---------- */
  function model(name) {
    if (parsed[name]) return parsed[name];
    parsed[name] = new Promise((done, fail) => {
      const bin = atob(window.MODELS[name]);
      const buf = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i); window.MODELS[name] = null;
      const loader = new T.GLTFLoader();
      loader.setMeshoptDecoder(T.MeshoptDecoder);
      loader.parse(buf.buffer, '', (g) => done(g.scene), fail);
    });
    return parsed[name];
  }

  /* ---------- студийный свет, который отражается в металле ---------- */
  function softTexture() {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const x = c.getContext('2d'); const im = x.createImageData(128, 128);
    const f = (t) => { const d = Math.min(1, Math.max(0, (0.5 - Math.abs(t - 0.5)) / 0.32)); return d * d * (3 - 2 * d); };
    for (let j = 0; j < 128; j++) for (let i = 0; i < 128; i++) {
      const v = 255 * f(i / 127) * f(j / 127), k = (j * 128 + i) * 4;
      im.data[k] = im.data[k + 1] = im.data[k + 2] = v; im.data[k + 3] = 255;
    }
    x.putImageData(im, 0, 0);
    return new T.CanvasTexture(c);
  }

  /* каждая панель: [x, y, z, ширина, высота, яркость] */
  const LIGHTS = {
    dark: { room: 0.02, boxes: [[-8, 4.4, 3.4, 6, 6, 2.6], [0.5, 6.4, -6.6, 8, 5, 3.4], [7.5, 2.2, -5.6, 4.4, 7, 1.8], [6.5, 1, 3, 1.2, 9, 12], [-6, -1, -5, 1.6, 8, 9], [2.5, 2.2, 9, 3.4, 2.6, 1.6], [0, -7, 2, 8, 3, 1.0]] },
    light: { room: 0.085, boxes: [[-5.5, 6, 6, 5, 4, 7.5], [7, 2, 4, 1.3, 9, 9], [0, 8, 0, 8, 2.4, 6], [-7, 1, -2, 1.6, 9, 6], [2.2, 0.4, 9, 2.2, 5.5, 1.7], [-2.6, -2.2, 9, 1.4, 4, 0.9]], cards: [[-4.6, -0.5, 8, 2.0, 9], [5.0, -1, 7, 2.2, 9], [0, -6, 5, 16, 4]] },
  };
  function studio(renderer, kind) {
    const L = LIGHTS[kind], sc = new T.Scene(), tex = softTexture();
    sc.background = new T.Color().setScalar(L.room);
    const panel = (x, y, z, w, h, mat) => { const m = new T.Mesh(new T.PlaneGeometry(w, h), mat); m.position.set(x, y, z); m.lookAt(0, 0, 0); sc.add(m); };
    L.boxes.forEach(([x, y, z, w, h, p]) => panel(x, y, z, w, h, new T.MeshBasicMaterial({ map: tex, color: new T.Color().setScalar(p), transparent: true, blending: T.AdditiveBlending, side: T.DoubleSide, depthWrite: false })));
    (L.cards || []).forEach(([x, y, z, w, h]) => panel(x, y, z, w, h, new T.MeshBasicMaterial({ color: 0x050505, side: T.DoubleSide })));
    const gen = new T.PMREMGenerator(renderer), rt = gen.fromScene(sc, 0.012, 0.1, 60);
    gen.dispose(); return rt.texture;
  }

  /* ---------- зерно металла: рельеф и неровный блеск ---------- */
  function grain(renderer) {
    const n = 256, h = new Float32Array(n * n);
    let s = 7; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < n * n; i++) h[i] = rnd();
    const at = (x, y) => h[((y + n) % n) * n + ((x + n) % n)];
    const mk = () => { const c = document.createElement('canvas'); c.width = c.height = n; return c; };
    const a = mk(), b = mk(), xa = a.getContext('2d'), xb = b.getContext('2d'), ia = xa.createImageData(n, n), ib = xb.createImageData(n, n);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const k = (y * n + x) * 4, dx = at(x + 1, y) - at(x - 1, y), dy = at(x, y + 1) - at(x, y - 1);
      ia.data[k] = 128 + dx * 90; ia.data[k + 1] = 128 + dy * 90; ia.data[k + 2] = 255; ia.data[k + 3] = 255;
      const r = 205 + (at(x, y) + at(x + 1, y) + at(x, y + 1) + at(x + 1, y + 1) - 2) * 24;
      ib.data[k] = ib.data[k + 1] = ib.data[k + 2] = r; ib.data[k + 3] = 255;
    }
    xa.putImageData(ia, 0, 0); xb.putImageData(ib, 0, 0);
    const tx = (c, rep) => { const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(rep, rep); t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); return t; };
    return (rep) => ({ normalMap: tx(a, rep), roughnessMap: tx(b, rep) });
  }

  /* круговая шлифовка: направление царапин вокруг центра детали, даёт «солнечные лучи» на металле */
  function swirl() {
    const n = 256, c = document.createElement('canvas'); c.width = c.height = n; const x = c.getContext('2d'), im = x.createImageData(n, n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const u = (i + 0.5) / n - 0.5, v = 0.5 - (j + 0.5) / n, d = Math.hypot(u, v) || 1, k = (j * n + i) * 4;
      im.data[k] = 127.5 - (v / d) * 127; im.data[k + 1] = 127.5 + (u / d) * 127; im.data[k + 2] = 255; im.data[k + 3] = 255;
    }
    x.putImageData(im, 0, 0); return new T.CanvasTexture(c);
  }

  /* ---------- сцена ---------- */
  class Stage {
    constructor(canvas, o) {
      this.canvas = canvas; this.o = o; this.ready = false; this.seen = false;
      this.yaw = 0; this.pitch = 0; this.vy = 0; this.vp = 0; this.drag = null;      // поворот рукой
      this.px = 0; this.py = 0; this.lx = 0; this.ly = 0;                               // куда смотрит курсор
      this.start = () => this.started || (this.started = this.build());
      new IntersectionObserver((e) => { if (e[0].isIntersecting) this.start(); }, { rootMargin: '30% 0px' }).observe(canvas);
      new IntersectionObserver((e) => { this.seen = e[0].isIntersecting; }, { rootMargin: '5% 0px' }).observe(canvas);
    }
    async build() {
      let r;
      try { r = new T.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true, powerPreference: 'high-performance' }); }
      catch (e) { this.canvas.closest('[data-stage]')?.classList.add('no-3d'); return; }
      const rest = () => (this.seen ? new Promise((ok) => setTimeout(ok)) : window.App.breath()); await rest();   // тяжёлые шаги по одному, чтобы страница не замирала
      this.renderer = r; r.toneMapping = T.AgXToneMapping; r.toneMappingExposure = this.o.exposure || 1;
      this.scene = new T.Scene(); this.scene.environment = studio(r, this.o.light); await rest(); this.grain = grain(r); await rest();
      this.camera = new T.PerspectiveCamera(this.o.fov || 24, 1, 0.5, 60);
      this.pivot = new T.Group(); this.scene.add(this.pivot);
      await this.o.build(this); await rest();
      this.canvas.addEventListener('webglcontextrestored', () => { this.scene.environment = studio(r, this.o.light); if (this.o.relight) this.o.relight(this); });   // телефон забирал видеопамять у свёрнутой вкладки: свет ставим заново
      this.resize(); new ResizeObserver(() => this.resize()).observe(this.canvas);
      document.addEventListener('slower', () => { r.shadowMap.autoUpdate = false; this.resize(); });
      this.hands(); this.ready = true;
      try { await r.compileAsync(this.scene, this.camera); } catch (e) { /* старый браузер: соберёт при первом кадре */ }
      this.canvas.classList.add('is-ready');
      let late = 0; window.App.onFrame((t, dt) => { late += dt; if (this.seen && this.ready && late > 1 / 110) { this.frame(t, Math.min(late, 0.05)); late = 0; } });   // на быстрых экранах хватит 100 кадров в секунду
      this.frame(0, 0.016);
    }
    resize() {
      const w = this.canvas.clientWidth, h = this.canvas.clientHeight; if (!w || !h) return;
      this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, phone.matches ? 1.75 : 2) * [1, 0.75, 0.5][window.App.slow]);
      this.renderer.setSize(w, h, false); this.camera.aspect = w / h;
      this.o.fit(this, w / h); this.camera.updateProjectionMatrix();
    }
    hands() {
      const c = this.canvas;
      c.addEventListener('pointerdown', (e) => { this.drag = { x: e.clientX, y: e.clientY, id: e.pointerId }; c.setPointerCapture(e.pointerId); c.classList.add('is-held'); });
      c.addEventListener('pointermove', (e) => {
        if (!this.drag || e.pointerId !== this.drag.id) return;
        this.vy = (e.clientX - this.drag.x) * 0.0085; this.vp = (e.clientY - this.drag.y) * 0.006;
        this.yaw += this.vy; this.pitch = Math.max(-0.9, Math.min(0.9, this.pitch + this.vp));
        this.drag.x = e.clientX; this.drag.y = e.clientY;
      });
      const up = () => { this.drag = null; c.classList.remove('is-held'); };
      c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
      addEventListener('pointermove', (e) => {
        if (e.pointerType === 'touch' || !this.seen) return; const b = c.getBoundingClientRect();
        this.px = Math.max(-1.2, Math.min(1.2, ((e.clientX - b.left) / b.width) * 2 - 1)); this.py = Math.max(-1.2, Math.min(1.2, ((e.clientY - b.top) / b.height) * 2 - 1));
      }, { passive: true });
      c.addEventListener('keydown', (e) => {
        const k = { ArrowLeft: [-0.25, 0], ArrowRight: [0.25, 0], ArrowUp: [0, -0.15], ArrowDown: [0, 0.15] }[e.key]; if (!k) return;
        e.preventDefault(); this.vy = k[0] * 0.3; this.vp = k[1] * 0.3; this.yaw += k[0] * 0.4;
      });
    }
    frame(t, dt) {
      if (!this.drag) {                                   // инерция, потом мягкий возврат
        this.yaw += this.vy; this.pitch += this.vp; const f = Math.pow(0.04, dt); this.vy *= f; this.vp *= f;
        this.pitch *= Math.pow(0.35, dt); this.yaw = wrap(this.yaw) * Math.pow(0.42, dt);
      }
      const k = 1 - Math.pow(0.02, dt); this.lx += (this.px - this.lx) * k; this.ly += (this.py - this.ly) * k;
      this.o.frame(this, t, dt, calm.matches);
      if (window.App.slow) { this.beat = (this.beat || 0) + 1; this.renderer.shadowMap.needsUpdate = this.beat % 4 === 1; }   // слабый компьютер: тени реже
      this.renderer.render(this.scene, this.camera);
    }
  }
  const wrap = (a) => { const p = Math.PI * 2; a = a % p; return a > Math.PI ? a - p : a < -Math.PI ? a + p : a; };

  /* пружина: значение догоняет цель как настоящая деталь */
  class Spring {
    constructor(v, k, d) { this.v = v; this.to = v; this.s = 0; this.k = k || 90; this.d = d || 15; }
    step(dt) { const n = Math.max(1, Math.ceil(dt / 0.008)), h = dt / n; for (let i = 0; i < n; i++) { this.s += ((this.to - this.v) * this.k - this.s * this.d) * h; this.v += this.s * h; } return this.v; }
    snap(v) { this.v = this.to = v; this.s = 0; }
  }

  /* мягкое пятно: свечение или тень под деталью */
  function blob(size, color, alpha, additive) {
    const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d');
    const im = x.createImageData(256, 256), col = new T.Color(color);
    for (let j = 0; j < 256; j++) for (let i = 0; i < 256; i++) {
      const d = Math.hypot(i - 127.5, j - 127.5) / 127.5, a = d >= 1 ? 0 : Math.pow(1 - d, 2.2), k = (j * 256 + i) * 4;
      im.data[k] = im.data[k + 1] = im.data[k + 2] = 255; im.data[k + 3] = 255 * a;
    }
    x.putImageData(im, 0, 0); const m = new T.MeshBasicMaterial({ map: new T.CanvasTexture(c), color: col, transparent: true, opacity: alpha, depthWrite: false, toneMapped: false, blending: additive ? T.AdditiveBlending : T.NormalBlending });
    return new T.Mesh(new T.PlaneGeometry(size, size), m);
  }

  window.Stage3D = { Stage, Spring, model, blob, swirl, calm, phone };
})();
