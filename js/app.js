/* Общая часть страницы: единый такт анимации, шапка, живой текст, подгрузка 3D-сцен. */
(function () {
  'use strict';
  const $ = (s, p = document) => p.querySelector(s), $$ = (s, p = document) => [...p.querySelectorAll(s)];
  const calm = matchMedia('(prefers-reduced-motion: reduce)');       // человек просил меньше движения
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const subs = [], loads = {};
  let moved = 0; addEventListener('scroll', () => { moved = performance.now(); }, { passive: true });

  window.App = {
    $, $$, calm, clamp, wait, slow: 0,                                 // slow: насколько упрощать картинку на слабом компьютере, 0–2
    /* fn(время в секундах, шаг) вызывается на каждом кадре экрана */
    onFrame(fn) { subs.push(fn); },
    /* подключить скрипт, когда он понадобился: работает и с диска, и с сервера; если связь оборвалась, пробуем ещё дважды */
    load(src, tries = 3) {
      return loads[src] || (loads[src] = new Promise((ok, no) => {
        const s = document.createElement('script'); s.src = src; s.onload = () => { s.remove(); ok(); };
        s.onerror = () => { s.remove(); delete loads[src]; if (tries > 1) wait(6000 / tries).then(() => App.load(src, tries - 1)).then(ok, no); else no(new Error('не загрузился ' + src)); };
        document.head.append(s);
      }));
    },
    /* пауза между тяжёлыми шагами: ждём, пока человек перестанет прокручивать (не дольше max мс) */
    async breath(max = 2500) { const from = performance.now(); do await wait(24); while (performance.now() - moved < 260 && performance.now() - from < max); },
    /* один раз, когда элемент появился на экране */
    seen(el, fn, margin = '0px 0px -16% 0px') {
      const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { io.disconnect(); fn(el); } }, { rootMargin: margin });
      io.observe(el);
    },
  };
  const App = window.App;

  /* ---------- такт ---------- */
  let last = performance.now(), span = 0, count = 0;
  requestAnimationFrame(function tick(now) {
    requestAnimationFrame(tick);
    const gap = now - last, dt = clamp(gap / 1000, 0, 0.05); last = now;
    if (gap < 400 && (span += gap, ++count === 40)) {                  // сорок кадров подряд идут реже 24 в секунду: сцены пора рисовать проще
      if (span > 40 * 42 && App.slow < 2) { App.slow++; document.dispatchEvent(new Event('slower')); } span = count = 0;
    }
    for (const fn of [...subs]) {
      try { fn(now / 1000, dt); } catch (e) { subs.splice(subs.indexOf(fn), 1); console.error(e); }   // сломалась одна сцена, остальные живут
    }
  });

  /* ---------- шапка: цвет по блоку под ней, прячется при чтении ---------- */
  const bar = $('.bar'), road = $('.road'), menu = $('.bar__menu'), core = $('.core');
  const toned = $$('main [data-tone], footer[data-tone]');
  const links = $$('.bar__nav a').map((a) => ({ a, target: $(a.getAttribute('href')) }));
  let y0 = -1, h0 = 0, run = 0, open = false;

  function setMenu(v) { open = v; bar.classList.toggle('is-open', v); menu.setAttribute('aria-expanded', String(v)); }
  menu.addEventListener('click', () => setMenu(!open));
  links.forEach(({ a }) => a.addEventListener('click', () => setMenu(false)));
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && open) { setMenu(false); menu.focus(); } });
  addEventListener('pointerdown', (e) => { if (open && !bar.contains(e.target)) setMenu(false); });

  App.tone = function () {
    const line = bar.offsetHeight / 2; let tone = 'light';
    for (const el of toned) { const r = el.getBoundingClientRect(); if (r.top <= line && r.bottom > line) tone = el.dataset.tone; }
    if (bar.dataset.tone !== tone) bar.dataset.tone = tone;
  };
  App.onFrame(() => {
    const y = scrollY, h = document.documentElement.scrollHeight; if (y === y0 && h === h0) return;
    const d = y0 < 0 ? 0 : y - y0; y0 = y; h0 = h;
    road.style.transform = `scaleX(${clamp(y / Math.max(1, h - innerHeight))})`;
    run = d * run > 0 ? run + d : d;
    if (y < innerHeight * 0.5 || run < -20 || open) bar.classList.remove('is-away'); else if (run > 40) bar.classList.add('is-away');
    bar.classList.toggle('is-top', y < innerHeight * 0.34);
    bar.classList.toggle('is-solid', core.getBoundingClientRect().bottom < bar.offsetHeight);
    App.tone();
    let now = null; for (const l of links) if (l.target.getBoundingClientRect().top <= innerHeight * 0.45) now = l;
    links.forEach((l) => { if (l === now) l.a.setAttribute('aria-current', 'true'); else l.a.removeAttribute('aria-current'); });
  });

  /* ---------- появление ---------- */
  $$('[data-hard], .talk__text p, .quiz__grid legend, .pair .say').forEach((el) => App.seen(el, () => el.classList.add('is-in')));

  /* ---------- запрос печатается вживую; текст всё время целиком лежит в разметке ---------- */
  function typing(el, delay) {
    const text = el.textContent, a = document.createElement('span'), b = document.createElement('span');
    a.className = 'typed'; b.className = 'ghost'; b.textContent = text; el.replaceChildren(a, b);
    const beat = text.length > 60 ? 21 : 58;
    App.seen(el, async () => {
      await wait(delay); a.classList.add('is-busy');
      for (let i = 1; i <= text.length; i++) {
        a.textContent = text.slice(0, i); b.textContent = text.slice(i);
        const c = text[i - 1]; await wait(beat * (/[.,?!]/.test(c) ? 7 : /\s/.test(c) ? 1.6 : 0.7 + Math.random() * 0.6));
      }
      a.classList.remove('is-busy'); a.classList.add('is-done');
    }, '0px 0px -24% 0px');
  }
  if (!calm.matches) $$('[data-type]').forEach((el) => typing(el, Number(el.dataset.type) || 250));

  /* ---------- слова загораются вслед за прокруткой ---------- */
  const turn = $('.turn'), say = $('[data-words]');
  const words = say.textContent.trim().split(/ +/).map((w) => { const s = document.createElement('span'); s.textContent = w; return s; });
  say.replaceChildren(...words.flatMap((w, i) => (i ? [' ', w] : [w])));
  let tp = -1;
  App.onFrame(() => {
    const r = turn.getBoundingClientRect(); if (r.top > innerHeight || r.bottom < 0) return;
    const p = clamp((innerHeight * 0.35 - r.top) / (r.height - innerHeight * 0.95)); if (p === tp) return; tp = p;
    words.forEach((w, i) => { w.style.opacity = 0.17 + 0.83 * clamp(p * (words.length + 2) - i); });
  });

  /* ---------- «не заставляй угадывать»: сначала буквы гадают, потом фраза становится точной ---------- */
  const rule = $('.why__rule p');
  if (rule && !calm.matches) {
    const WIDE = 'шщмжюфыд', MID = 'аеоукнпвбхялчэ', SLIM = 'гтсзрьъ';
    const like = (c) => { const set = WIDE.includes(c.toLowerCase()) ? WIDE : SLIM.includes(c.toLowerCase()) ? SLIM : MID; return /[а-яё]/i.test(c) ? set[Math.floor(Math.random() * set.length)] : c; };
    const cut = rule.textContent.indexOf('.') + 1, parts = [rule.textContent.slice(0, cut), rule.textContent.slice(cut).trim()];
    const guess = parts[0].split(/ +/).map((w) => { const g = document.createElement('span'), b = document.createElement('b'), i = document.createElement('i'); g.className = 'guess is-open'; b.textContent = w; i.setAttribute('aria-hidden', 'true'); i.textContent = w.replace(/./g, like); g.append(b, i); return { g, i, w }; });
    const exact = parts[1].split(/ +/).map((w) => { const s = document.createElement('span'); s.className = 'guess'; s.textContent = w; s.style.opacity = 0; return s; });
    rule.replaceChildren(...guess.flatMap(({ g }) => [g, ' ']), ...exact.flatMap((s, i) => (i ? [' ', s] : [s])));
    App.seen(rule, async () => {
      const from = performance.now(); let left = guess.length;
      while (left > 0) {
        const t = performance.now() - from; left = 0;
        guess.forEach(({ g, i, w }, n) => {
          const k = (t - 650 - n * 130) / 260;                       // доля уже угаданных букв слова
          if (k >= 1) { g.classList.remove('is-open'); i.textContent = ''; return; }
          left++; const sure = Math.floor(clamp(k) * w.length); i.textContent = w.slice(0, sure) + w.slice(sure).replace(/./g, like);
        });
        await wait(58);
      }
      await wait(280);
      exact.forEach((s, i) => { s.style.opacity = 1; s.animate([{ opacity: 0, transform: 'scale(1.16)' }, { opacity: 1, transform: 'none' }], { duration: 300, delay: i * 85, easing: 'cubic-bezier(0.2,0.9,0.1,1)', fill: 'backwards' }); });
    }, '0px 0px -30% 0px');
  }

  /* ---------- три глагола показывают то, что говорят ---------- */
  const ease = 'cubic-bezier(0.65, 0, 0.35, 1)';
  const VERB = {
    write: (ls) => ls.map((l, i) => l.animate([{ clipPath: 'inset(-10% 100% -20% -4%)' }, { clipPath: 'inset(-10% -8% -20% -4%)' }], { duration: 190, delay: i * 150, easing: 'linear', fill: 'backwards' })),
    read: (ls) => ls.map((l, i) => l.animate([{ opacity: 0.2 }, { opacity: 0.2, offset: 0.02 + i * 0.03 }, { opacity: 1, offset: 0.08 + i * 0.03 }, { opacity: 0.2, offset: 0.2 + i * 0.03 }, { opacity: 0.2, offset: 0.52 + i * 0.03 }, { opacity: 1, offset: 0.6 + i * 0.03 }, { opacity: 1 }], { duration: 2700, fill: 'backwards' })),
    fix: (ls) => {                                                     // две буквы стоят не на своих местах и меняются
      const a = ls[3], b = ls[4], wa = b.offsetLeft - a.offsetLeft, wb = b.offsetWidth - a.offsetWidth + wa, hold = 0.38;
      const swap = (l, dx, up) => l.animate([{ transform: `translate(${dx}px, 0)` }, { transform: `translate(${dx}px, 0)`, offset: hold, easing: ease }, { transform: `translate(${dx / 2}px, ${up}em)`, offset: hold + 0.31, easing: ease }, { transform: 'none' }], { duration: 1900, fill: 'backwards' });
      return [swap(a, wb, -0.42), swap(b, -wa, 0.36)];
    },
  };
  $$('[data-verb]').forEach((el) => {
    const word = el.textContent, kind = VERB[el.dataset.verb], letters = [...word].map((c) => { const s = document.createElement('span'); s.textContent = c; s.setAttribute('aria-hidden', 'true'); return s; });
    const whole = document.createElement('span'); whole.className = 'sr'; whole.textContent = word; el.replaceChildren(whole, ...letters);
    if (calm.matches) return;
    let busy = false; const play = () => { if (busy) return; busy = true; Promise.all(kind(letters).map((x) => x.finished)).then(() => { busy = false; }, () => { busy = false; }); };
    App.seen(el, play, '0px 0px -22% 0px'); el.addEventListener('pointerenter', play);
  });

  /* ---------- плиты техник ложатся стопкой ---------- */
  const slabs = $$('.tech__list li').map((li) => ({ li, box: $('.wrap', li) }));
  let sy = -1;
  App.onFrame(() => {
    if (calm.matches || scrollY === sy) return; sy = scrollY;
    const r = slabs[0].li.parentNode.getBoundingClientRect(); if (r.top > innerHeight || r.bottom < 0) return;
    const tops = slabs.map((s) => s.li.getBoundingClientRect());
    slabs.forEach((s, i) => { const n = tops[i + 1]; if (!n) return; const k = clamp((tops[i].bottom - n.top) / tops[i].height); s.box.style.transform = k ? `translateY(${(-34 * k).toFixed(1)}px) scale(${(1 - 0.07 * k).toFixed(4)})` : ''; s.box.style.opacity = 1 - 0.55 * k; });
  });

  /* ---------- живые 3D-сцены: готовятся заранее, пока человек читает, или когда до них осталось полтора экрана ---------- */
  const early = [];
  const near = (el, fn) => { let done = false; const go = () => { if (done) return null; done = true; return fn(el); }; early.push(go); App.seen(el, go, '150% 0px 150% 0px'); };
  document.addEventListener('reel-ready', async () => { if (!matchMedia('(pointer: coarse)').matches) for (const go of early) { await App.breath(60000); await go(); } });
  const fail = (root) => (e) => { console.error(e); $$('[data-stage]', root).forEach((s) => s.classList.add('no-3d')); };
  const engine = async () => { await App.load('js/lib/three.min.js'); await App.breath(); await App.load('js/stage3d.js'); };

  near($('.build'), (root) => (async () => {
    await engine(); await Promise.all([App.load('models/cube.js'), App.load('js/cube.js')]);
    await App.breath(); await window.PromptCube.mount($('#cube')).start(); document.dispatchEvent(new Event('cube-ready'));
  })().catch(fail(root)));

  near($('.pair'), (root) => (async () => {
    await engine(); await Promise.all([App.load('models/gears.js'), App.load('js/gears.js')]);
    await App.breath(); const gear = { bad: window.Gears.bad($('#gear-bad')), good: window.Gears.good($('#gear-good')) };
    await gear.good.start(); await gear.bad.start();
    $$('[data-gear]', root).forEach((el) => {                          // механизм откликается на свой запрос
      const g = gear[el.dataset.gear]; let timer = 0;
      const spin = (ms) => { g.fast = true; clearTimeout(timer); if (ms) timer = setTimeout(() => { g.fast = false; }, ms); };
      el.addEventListener('pointerenter', () => spin(0)); el.addEventListener('pointerleave', () => spin(1));
      new IntersectionObserver((e) => { if (e[0].isIntersecting) spin(1200); }, { rootMargin: '-45% 0px -30% 0px' }).observe(el);
    });
  })().catch(fail(root)));
})();
