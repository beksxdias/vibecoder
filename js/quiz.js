/* Мини-опрос: сначала считает отвеченные вопросы, после проверки показывает правильные ответы. */
(function () {
  'use strict';
  const { $, $$, calm } = window.App;
  const form = $('#quiz'), sets = $$('fieldset', form), num = $('#score-n'), state = $('#score-text'), check = $('#check'), again = $('#again');
  const chosen = (s) => $('input:checked', s);

  /* цифра прокручивается, как в счётчике */
  const reel = document.createElement('span'); reel.className = 'reel';
  for (let i = 0; i <= sets.length; i++) { const s = document.createElement('span'); s.textContent = i; reel.append(s); }
  num.replaceChildren(reel); $('#score').setAttribute('aria-hidden', 'true');
  function score(n, label) {
    reel.style.setProperty('--at', n); if (!label) { state.textContent = '\u00a0'; return; }
    const v = document.createElement('span'); v.className = 'sr'; v.textContent = `: ${n} из ${sets.length}`; state.replaceChildren(label, v);
  }

  const answered = () => score(sets.filter(chosen).length, 'Отвечено вопросов');
  form.addEventListener('change', answered);

  function mark(label, cls, word) { const m = document.createElement('span'); m.className = 'mark'; m.textContent = word; label.classList.add(cls); label.append(m); }
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const empty = sets.filter((s) => !chosen(s));
    if (empty.length) {                                                // не на всё ответил: ведём к первому пропущенному
      state.textContent = `Осталось ответить: ${empty.length}`;
      empty[0].scrollIntoView({ block: 'center', behavior: calm.matches ? 'auto' : 'smooth' }); $('input', empty[0]).focus({ preventScroll: true }); return;
    }
    let right = 0;
    sets.forEach((s) => {
      const pick = chosen(s), ok = pick.value === s.dataset.right, good = $(`input[value="${s.dataset.right}"]`, s).closest('label');
      if (ok) right++; else mark(pick.closest('label'), 'is-wrong', 'Неверно');
      mark(good, 'is-right', ok ? 'Верно' : 'Правильный ответ'); s.disabled = true; s.classList.add('is-checked');
    });
    score(0, ''); requestAnimationFrame(() => setTimeout(() => score(right, 'Правильных ответов'), calm.matches ? 0 : 320));
    check.hidden = true; again.hidden = false; again.focus({ preventScroll: true });
    if (innerWidth <= 860) $('#score').scrollIntoView({ block: 'center', behavior: calm.matches ? 'auto' : 'smooth' });
  });

  again.addEventListener('click', () => {
    form.reset(); sets.forEach((s) => { s.disabled = false; s.classList.remove('is-checked'); $$('label', s).forEach((l) => { l.classList.remove('is-right', 'is-wrong'); const m = $('.mark', l); if (m) m.remove(); }); });
    again.hidden = true; check.hidden = false; answered();
    sets[0].scrollIntoView({ block: 'center', behavior: calm.matches ? 'auto' : 'smooth' }); $('input', sets[0]).focus({ preventScroll: true });
  });

  /* на узком экране кнопки стоят под вопросами: переносим их и в разметке, чтобы клавиатура и экранный диктор шли в том же порядке */
  const slim = matchMedia('(max-width: 860px)'), side = $('.quiz__side', form), place = () => (slim.matches ? form : side).append(check, again);
  slim.addEventListener('change', place); place(); answered();
})();
