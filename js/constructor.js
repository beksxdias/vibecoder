/* Конструктор промта: шесть полей собираются в один текст, каждое заполненное поле ставит блок куба на место. */
(function () {
  'use strict';
  const { $, $$, calm, wait } = window.App;
  const form = $('#builder'), out = $('#result'), copy = $('#copy'), note = $('#copy-note'), demo = $('#demo'), clear = $('#clear');
  const areas = $$('textarea', form), fields = areas.map((a) => a.closest('.field'));
  const EXAMPLE = areas.map((a) => a.placeholder.replace(/^Пример:\s*/, ''));   // примеры берём прямо из подсказок
  const DEMO = demo.textContent;
  const cube = (name, ...args) => window.PromptCube && window.PromptCube[name](...args);   // куб может загрузиться позже, форма работает и без него
  let run = 0, active = -1;

  /* высота поля по тексту (новые браузеры умеют сами, см. field-sizing в стилях) */
  const auto = window.CSS && CSS.supports('field-sizing', 'content');
  function grow(a) {
    if (auto) return; const empty = !a.value; if (empty) a.value = a.placeholder;          // пустое поле меряем по подсказке: на телефоне она в две строки
    a.style.height = 'auto'; a.style.height = a.scrollHeight + a.offsetHeight - a.clientHeight + 'px'; if (empty) a.value = '';
  }

  const prompt = () => areas.map((a) => a.value.trim()).filter(Boolean).join('\n');
  function sync(changed) {
    const rows = [];
    areas.forEach((a, i) => {
      const text = a.value.trim(); fields[i].classList.toggle('is-full', !!text); cube('set', i, !!text); if (!text) return;
      const s = document.createElement('span'); s.textContent = text; if (i === changed) { s.className = 'is-new'; requestAnimationFrame(() => requestAnimationFrame(() => s.classList.remove('is-new'))); }
      if (rows.length) rows.push('\n'); rows.push(s);
    });
    out.replaceChildren(...rows); note.textContent = '';
    copy.disabled = clear.hidden = !rows.length;
    demo.hidden = !run && areas.every((a) => a.value.trim());
  }
  const focus = (i) => { active = i; cube('focus', i); };

  areas.forEach((a, i) => {
    a.addEventListener('input', () => { stop(); grow(a); sync(i); if (active !== i) focus(i); });
    a.addEventListener('focus', () => focus(i));
    a.addEventListener('blur', () => { if (active === i && !run) focus(-1); });
  });

  /* ---------- пример из текста: печатаем в пустые поля, введённое человеком не трогаем ---------- */
  function stop() { run = 0; demo.textContent = DEMO; }
  demo.addEventListener('click', async () => {
    if (run) { stop(); focus(-1); sync(-1); return; }
    const me = (run = Date.now()); let hands = false; const own = () => { hands = true; };
    addEventListener('wheel', own, { passive: true }); addEventListener('touchmove', own, { passive: true });
    if (!calm.matches) demo.textContent = 'Остановить';
    for (let i = 0; i < areas.length && run === me; i++) {
      if (areas[i].value.trim()) continue;
      if (calm.matches) { areas[i].value = EXAMPLE[i]; grow(areas[i]); sync(-1); continue; }
      focus(i); if (!hands) fields[i].scrollIntoView({ block: 'nearest', behavior: 'smooth' });   // двигаемся ровно настолько, чтобы куб оставался на виду
      await wait(380);
      for (let n = 1; n <= EXAMPLE[i].length && run === me; n += 2) { areas[i].value = EXAMPLE[i].slice(0, n + 1); grow(areas[i]); await wait(17); }
      if (run === me) { sync(i); await wait(520); } else if (areas[i].value && EXAMPLE[i].startsWith(areas[i].value)) { areas[i].value = EXAMPLE[i]; grow(areas[i]); }   // остановили на полуслове: дописываем фразу
    }
    removeEventListener('wheel', own); removeEventListener('touchmove', own);
    if (run === me) { stop(); focus(-1); if (!hands && !calm.matches) slab.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } sync(-1);   // на телефоне подъезжаем к готовому промту
  });

  form.addEventListener('reset', () => { stop(); setTimeout(() => { areas.forEach(grow); focus(-1); sync(-1); (matchMedia('(pointer: coarse)').matches ? demo : areas[0]).focus({ preventScroll: true }); }); });   // на телефоне не открываем клавиатуру
  form.addEventListener('submit', (e) => e.preventDefault());

  /* ---------- копирование ---------- */
  copy.addEventListener('click', async () => {
    const text = prompt(); let ok = false;
    try { await navigator.clipboard.writeText(text); ok = true; } catch (e) {                // старый браузер или запрет: запасной способ
      const t = document.createElement('textarea'); t.value = text; t.style.position = 'fixed'; t.style.opacity = 0; document.body.append(t); t.select();
      try { ok = document.execCommand('copy'); } catch (e2) { ok = false; } t.remove(); copy.focus({ preventScroll: true });
    }
    note.textContent = ok ? 'Промт скопирован' : 'Не получилось. Текст выделен, скопируй его вручную';
    if (!ok) getSelection().selectAllChildren(out); else cube('pulse');
  });

  document.addEventListener('cube-ready', () => { sync(-1); if (active >= 0) focus(active); });
  /* куб и плашка с промтом прилипают вместе: кубу нужна высота плашки, чтобы остановиться вовремя */
  const slab = $('.result');
  new ResizeObserver(() => slab.parentNode.style.setProperty('--slab-h', slab.offsetHeight + 'px')).observe(slab);
  areas.forEach(grow); sync(-1); if (!auto) addEventListener('resize', () => areas.forEach(grow));
})();
