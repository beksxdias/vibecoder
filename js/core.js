/* Плеер ядра. Кадры сняты в Blender и лежат в media/core.
   Прокрутка ведёт «киноплёнку»: между остановками кадры идут за колесом, на остановках сцена живёт сама по времени. */
(function () {
  'use strict';
  const { $, $$, calm, clamp, wait } = window.App;
  const core = $('.core'), stage = $('.core__stage'), canvas = $('.core__canvas'), pen = canvas.getContext('2d', { alpha: false });
  const scenes = $$('[data-on]', core).map((el) => { const [a, b] = el.dataset.on.split(' ').map(Number); return { el, a, b }; });
  const steps = $$('.steps li', core); steps.forEach((li, i) => li.style.setProperty('--n', i + 1));

  /* дорога: до какого экрана прокрутки (to) что играет.
     Кадры F060 и F038 одинаковы, поэтому на плёнке x они стоят в одной точке: x = F до 38 и x = F − 22 после. */
  const X = (f) => (f <= 38 ? f : f - 22), F = (x) => (x < 38.001 ? Math.min(x, 38) : x + 22);
  const ROAD = [
    { to: 0.05, loop: 'L', at: 0 },                                    // студия: ядро парит перед буквами
    { to: 0.80, film: [X(0), X(38)] },                                 // свет гаснет
    { to: 1.70, loop: 'A', at: X(38) },                                // «Что такое нейросеть?»
    { to: 2.40, film: [X(60), X(98)] },                                // ядро раскрывается
    { to: 2.90, step: 0, film: [X(98), X(112)] },                      // пять шагов: каждый повторяется, пока на него смотрят
    { to: 3.40, step: 1, film: [X(112), X(126)] },
    { to: 3.95, step: 2, film: [X(126), X(144)] },
    { to: 4.45, step: 3, film: [X(144), X(158)] },
    { to: 5.00, step: 4, film: [X(158), X(177)] },
    { to: 5.65, film: [X(178), X(224)] },                              // собирается обратно
    { to: 1e9, hold: X(224) },                                         // «Важно»
  ];
  const FPS = 12, LOOP = 60;

  /* ---------- плёнка: широкая для компьютера, узкая и лёгкая для телефона ---------- */
  const tall = matchMedia('(max-aspect-ratio: 1/1)'), SETS = { wide: { step: 1, w: 1920, h: 1080 }, phone: { step: 2, w: 720, h: 1280 } }, reels = {};
  const id = (s, n) => s + String(n).padStart(3, '0');
  let reel = null;
  function makeReel() {
    const name = tall.matches ? 'phone' : 'wide', set = SETS[name];
    reel = reels[name] || (reels[name] = { ...set, name, img: new Map(), hot: [], keep: Math.round(110e6 / (set.w * set.h * 4)), packs: 1, next: 0, busy: 0 }); pump(reel);
  }
  function bytes(s) {
    if (Uint8Array.fromBase64) return Uint8Array.fromBase64(s);
    const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u;
  }
  /* кадры лежат пачками: в первых двух редкие кадры всей плёнки, чтобы прокрутка работала сразу, в остальных промежуточные */
  async function pump(r) {
    while (r === reel && r.next < (calm.matches ? Math.min(2, r.packs) : r.packs)) {
      const n = r.next++; r.busy++;
      try {
        await window.App.load(`media/core/${r.name}-${n}.js`);
        const { total, ...pack } = window.REEL[r.name + n]; delete window.REEL[r.name + n];
        if (total) r.packs = total; if (n === 1) { pump(r); pump(r); }  // вся плёнка уже есть в редких кадрах: остальное качаем в три потока
        let t = performance.now();
        for (const name in pack) {
          const im = new Image(); im.decoding = 'async'; im.onload = () => { URL.revokeObjectURL(im.src); r.img.set(name, im); force = true; };
          im.src = URL.createObjectURL(new Blob([bytes(pack[name])], { type: 'image/webp' }));
          if (performance.now() - t > 5) { await wait(8); t = performance.now(); }   // понемногу, чтобы не мешать прокрутке
        }
      } catch (e) { console.error(e); }
      r.busy--;
    }
    if (r === reel && !r.busy) document.dispatchEvent(new Event('reel-ready'));
  }

  /* распаковка большого кадра занимает около 10 мс: делаем её заранее и в фоне, рисуем только готовое */
  function warm(s, n, wrap) {
    const r = reel, im = r.img.get(id(s, wrap ? ((n % wrap) + wrap) % wrap : n)); if (!im || im.heat) return;
    im.heat = 1; im.decode().then(() => { im.heat = 2; r.hot.push(im); while (r.hot.length > r.keep) r.hot.shift().heat = 0; force = true; }, () => { im.heat = 0; });
  }
  function pick(s, n, wrap) {
    const at = (m) => reel.img.get(id(s, wrap ? ((m % wrap) + wrap) % wrap : m)), one = at(n), q = reel.step;
    if (one && one.heat === 2) return one;
    for (let d = q; d <= 5 * q; d += q) for (const m of [n - d, n + d]) { const im = at(m); if (im && im.heat === 2) return im; }   // сосед уже распакован
    if (one) return one;
    for (let d = q; d < 26; d += q) for (const m of [n - d, n + d]) { const im = at(m); if (im) return im; }                         // кадр ещё не загрузился
    return null;
  }
  function pair(s, pos, wrap) {                                        // два соседних кадра и доля второго: движение плавное и при 12 кадрах в секунду
    const q = reel.step, a = Math.floor(pos / q + 1e-6) * q; let b = a + q; if (wrap) b %= wrap;
    const k = clamp((pos - a) / q); return [pick(s, a, wrap), k > 0.01 ? pick(s, b, wrap) : null, k];
  }

  /* ---------- холст ---------- */
  let W = 0, H = 0, box = null, force = true, U = 1;
  function size() {
    const w = stage.clientWidth, h = stage.clientHeight; if (!w || !h) return;
    U = h; const cover = Math.max(w / reel.w, h / reel.h), safe = tall.matches ? h / (reel.h * 0.9) : w / (reel.w * 0.76);   // буквы не должны уйти за край
    const k = Math.min(cover * 1.03, Math.max(safe, Math.min(w / reel.w, h / reel.h)), tall.matches ? w / 619.2 : 9), dpr = clamp(1 / k, 1, Math.min(devicePixelRatio || 1, 2)) * (window.App.slow > 1 ? 0.6 : 1);
    W = canvas.width = Math.round(w * dpr); H = canvas.height = Math.round(h * dpr);
    const bw = reel.w * k * dpr, bh = reel.h * k * dpr;
    box = { x: (W - bw) / 2 - (tall.matches ? 8.9 * k * dpr : 0), y: (H - bh) * (tall.matches ? 0.12 : 0.5), w: bw, h: bh, dpr }; force = true; tuck();   // на телефоне слово «вайбкодера» стоит ровно посередине
  }
  /* подпись первого экрана не заходит на буквы: если рядом со словом «вайбкодера» тесно, опускаем её, отодвигаем к краю окна или сужаем */
  const hero = $('.hero'), rail = $('.core__safe');
  function tuck() {
    hero.style.left = hero.style.width = hero.style.bottom = ''; if (tall.matches) return;
    const r = hero.getBoundingClientRect(), all = rail.getBoundingClientRect(), up = stage.getBoundingClientRect().top;
    const q = box.w / reel.w / box.dpr, word = box.x / box.dpr + 531 * q - 18, low = box.y / box.dpr + 846 * q;   // 531 и 846: левый край и низ слова в кадре
    if (r.top - up > low || r.right < word) return;
    const room = all.bottom - up - low - r.height; if (room > 21) { hero.style.bottom = room + 'px'; return; }
    const x = Math.min(r.left, Math.max(parseFloat(getComputedStyle(stage).getPropertyValue('--gutter')), word - r.width));
    hero.style.left = x - all.left + 'px'; hero.style.width = Math.min(r.width, word - x) + 'px';
  }
  let sx = 0, sy = 0, mx = 0, my = 0;                                  // сдвиг за курсором
  addEventListener('pointermove', (e) => { if (e.pointerType !== 'touch' && !calm.matches) { mx = (e.clientX / innerWidth) * 2 - 1; my = (e.clientY / innerHeight) * 2 - 1; } }, { passive: true });
  function put(im, alpha) {
    if (!im || alpha <= 0.004) return; pen.globalAlpha = alpha;
    const x = box.x + sx, y = box.y + sy; pen.drawImage(im, x, y, box.w, box.h);
    if (box.y > 0) { pen.drawImage(im, 0, 0, reel.w, 2, x, 0, box.w, y + 1); pen.drawImage(im, 0, reel.h - 2, reel.w, 2, x, y + box.h - 1, box.w, H - y - box.h + 2); }   // кадр не достаёт до краёв: продолжаем стену
    if (box.x > 0) { pen.drawImage(im, 0, 0, 2, reel.h, 0, y, x + 1, box.h); pen.drawImage(im, reel.w - 2, 0, 2, reel.h, x + box.w - 1, y, W - x - box.w + 2, box.h); }
  }
  /* плёночное зерно: растворяет ступеньки сжатия на плавных переходах света */
  function dust(base, spread) {
    const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'), im = g.createImageData(256, 256);
    for (let i = 0; i < im.data.length; i += 4) { im.data[i] = im.data[i + 1] = im.data[i + 2] = base + (Math.random() + Math.random() - 1) * spread; im.data[i + 3] = 255; }
    g.putImageData(im, 0, 0); return pen.createPattern(c, 'repeat');
  }
  const DUST = [[dust(128, 17), 'overlay'], [dust(1.4, 3), 'lighter']]; let dx = 0, dy = 0, dn = 0;   // на свету и в темноте
  function grain(t, to, w, h) {
    if (window.App.slow) return;
    if (t - dn > 1 / 14) { dn = t; dx = Math.floor(Math.random() * 256); dy = Math.floor(Math.random() * 256); }
    to.globalAlpha = 1; to.setTransform(1, 0, 0, 1, -dx, -dy);
    for (const [fill, mode] of DUST) { to.globalCompositeOperation = mode; to.fillStyle = fill; to.fillRect(dx, dy, w, h); }
    to.setTransform(1, 0, 0, 1, 0, 0); to.globalCompositeOperation = 'source-over'; to.fillStyle = '#000';
  }
  const show = ([a, b, k], alpha) => { put(a, alpha); put(b, alpha * k); };

  /* ---------- игра ---------- */
  let x = 0, speed = 0, phase = 0, rest = 0, mix = null, seg = ROAD[0], inLoop = false, away = true, drawn = 0, lastU = -1;
  const ready = (s) => { const im = reel.img.get(id(s, 0)); return !!im && im.heat === 2; };   // первый кадр петли уже распакован
  const whole = (n) => Math.floor(n / reel.step + 0.5) * reel.step;
  const frames = () => (inLoop ? pair(seg.loop, window.App.slow ? whole(phase) % LOOP : phase, LOOP) : pair('F', F(window.App.slow || Math.abs(speed) > 40 ? whole(x) : x)));   // на быстрой прокрутке и слабом компьютере без смешивания
  const fade = (ms) => { mix = { from: frames(), k: 0, ms }; };
  const chase = (to, dt) => { const d = (to - x) * (1 - Math.exp(-dt * 10)), top = 210 * dt; x += clamp(d, -top, top); if (Math.abs(to - x) < 0.02) x = to; };

  function play(u, dt) {
    let from = -9; const next = ROAD.find((s) => { if (u < s.to) return true; from = s.to; return false; });
    if (next !== seg) {
      const goal = next.loop ? next.at : next.film ? next.film[u - from > (next.to - from) / 2 && !('step' in next) ? 1 : 0] : next.hold;
      if (seg.loop && phase > 0.01) fade(240);                         // петля плавно переходит в плёнку
      else if (calm.matches) fade(260);
      if (Math.abs(goal - x) > 70) { if (!mix) fade(300); x = goal; }  // прыжок по меню: без перемотки через всё ядро
      seg = next; inLoop = false; phase = 0; rest = 0;
    }
    if (calm.matches) { x = seg.loop ? seg.at : 'step' in seg ? seg.film[1] - (seg.film[1] % reel.step) : seg.film ? seg.film[u > (from + seg.to) / 2 ? 1 : 0] : seg.hold; return; }
    const x0 = x;
    if (seg.loop) {
      if (x !== seg.at) chase(seg.at, dt); else if (inLoop || (inLoop = ready(seg.loop))) phase = (phase + FPS * dt) % LOOP;
    } else if ('step' in seg) {
      const [a, b] = seg.film;
      if (x < a - 0.5 || x > b + 0.5) chase(clamp(x, a, b), dt);
      else if (x < b) x = Math.min(b, x + FPS * 1.1 * dt);
      else if ((rest += dt) > 0.75) { fade(420); x = a; rest = 0; }
    } else if (seg.film) {
      const g = seg.film[0] + (seg.film[1] - seg.film[0]) * clamp((u - from) / (seg.to - from)); chase(Math.round(g / reel.step) * reel.step, dt);
    } else chase(seg.hold, dt);
    if (dt > 0) speed += (clamp((x - x0) / dt, -210, 210) - speed) * 0.3;
  }

  function prepare() {                                                 // что понадобится в ближайшие мгновения
    const q = reel.step; if (calm.matches) { warm('F', F(x)); return; }
    if (inLoop) { const n = Math.floor(phase / q) * q; for (let i = 0; i < 5; i++) warm(seg.loop, n + i * q, LOOP); return; }
    const n = Math.round(x / q) * q, dir = speed < -1 ? -1 : 1, jump = Math.max(1, Math.ceil(Math.abs(speed) / (90 * q))) * q;
    for (let i = 0; i < 6; i++) { const m = n + dir * i * jump; if (m >= 0 && m <= X(224)) warm('F', F(m)); }
    if ('step' in seg && x > seg.film[1] - 4) warm('F', F(seg.film[0]));
    const soon = ROAD.find((s) => s.loop && Math.abs(x - s.at) < 14); if (soon) for (let i = 0; i < 4; i++) warm(soon.loop, i * q, LOOP);   // рядом петля
  }

  let ax = 0, ay = 0, last = -1;
  function draw(t, dt) {
    const live = !calm.matches && (seg.loop || 'step' in seg || 'hold' in seg);
    ax += (mx - ax) * (1 - Math.exp(-dt * 3.5)); ay += (my - ay) * (1 - Math.exp(-dt * 3.5));
    const moving = Math.abs(mx - ax) + Math.abs(my - ay) > 0.004, key = x + phase * 0.001 + (mix ? t : 0);
    if (!force && !live && !moving && key === last) return;
    if (t - drawn < 1 / 90 && canvas.classList.contains('is-live')) return;   // чаще 90 раз в секунду рисовать незачем
    drawn = t; last = key; force = false; prepare();
    sx = -ax * 13 * box.dpr; sy = -ay * 8 * box.dpr;
    const f = frames();
    if (!f[0]) { const night = x > 16; if (night) { pen.globalAlpha = 1; pen.fillRect(0, 0, W, H); force = true; } canvas.classList.toggle('is-live', night); return; }   // кадр ещё грузится, а сцена уже тёмная
    pen.globalCompositeOperation = 'source-over'; show(f, 1);
    if (mix) { const k = 1 - mix.k; show(mix.from, k * k * (3 - 2 * k)); }
    if ('hold' in seg && live) { pen.globalCompositeOperation = 'lighter'; put(f[0], 0.10 + 0.10 * Math.sin(t * 1.5)); pen.globalCompositeOperation = 'source-over'; }   // ядро «дышит»
    grain(t, pen, W, H); canvas.classList.add('is-live');
  }

  const said = steps.map(() => '');
  function captions(u) {                                               // шаги: какой сейчас и сколько он уже показан
    const n = 'step' in seg ? seg.step : u > 5 ? 5 : -1, now = clamp(n, 0, 4);
    steps.forEach((li, i) => {
      const k = i < n ? 1 : i > n ? 0 : clamp((x - seg.film[0]) / (seg.film[1] - seg.film[0])).toFixed(3), key = `${k} ${i === now}`; if (said[i] === key) return;
      said[i] = key; li.classList.toggle('is-now', i === now); li.style.setProperty('--k', k);
    });
  }

  window.App.onFrame((t, dt) => {
    const r = core.getBoundingClientRect(); if (!box || r.top > innerHeight || r.bottom < 0) { away = true; return; }
    const u = -r.top / U; if (away) { away = false; force = true; }
    if (mix && (mix.k += (dt * 1000) / mix.ms) >= 1) { mix = null; force = true; }
    play(u, dt); draw(t, dt); captions(u);
    if (u !== lastU) { lastU = u; scenes.forEach((s) => s.el.classList.toggle('is-on', u >= s.a && u < s.b)); }
    const tone = x < 16 ? 'light' : 'dark'; if (core.dataset.tone !== tone) { core.dataset.tone = tone; window.App.tone(); }
  });

  /* ---------- в конце страницы ядро парит ещё раз, теми же кадрами ---------- */
  const end = $('.end__canvas'), ink = end.getContext('2d', { alpha: false }); let shown = false, ep = 0, et = 0;
  new IntersectionObserver((e) => { shown = e[0].isIntersecting; }).observe(end);
  window.App.onFrame((t) => {
    if (!shown || (calm.matches && end.classList.contains('is-live')) || t - et < 1 / 60) return;
    ep = (ep + FPS * Math.min(0.05, t - et)) % LOOP; et = t;
    const q = reel.step, n = Math.floor(ep / q) * q; if (calm.matches) warm('F', 38); else for (let i = 0; i < 5; i++) warm('A', n + i * q, LOOP);
    const [a, b, k] = calm.matches ? [pick('F', 38), null, 0] : pair('A', ep, LOOP); if (!a) return;
    if (end.width !== reel.w) { end.width = reel.w; end.height = reel.h; }
    ink.globalAlpha = 1; ink.drawImage(a, 0, 0); if (b) { ink.globalAlpha = k; ink.drawImage(b, 0, 0); } grain(t, ink, end.width, end.height);
    end.classList.add('is-live');
  });

  const restart = () => { end.classList.remove('is-live'); makeReel(); size(); };
  tall.addEventListener('change', restart); calm.addEventListener('change', restart);
  document.addEventListener('slower', size); document.addEventListener('visibilitychange', () => { force = true; });   // свёрнутая вкладка могла забыть картинку
  makeReel(); size(); new ResizeObserver(size).observe(stage);
})();
