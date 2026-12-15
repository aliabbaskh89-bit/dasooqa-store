// DASOOQA: السلايدرات المتحركة بالصفحة الرئيسية
{
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---- الكلمة الكبيرة ورا الواجهة تتبدل ويا الشريحة
  const hero = document.querySelector('.hero'), word = $('bigWord');
  hero.addEventListener('slidechange', e => {
    const w = document.querySelectorAll('.slide')[e.detail.index].dataset.word || '';
    if (still) { word.textContent = w; return; }
    word.classList.add('out');
    setTimeout(() => { word.textContent = w; word.classList.remove('out'); }, 350);
  });

  // ---- حركة خفيفة للمسرح ويا الماوس
  if (!still && matchMedia('(hover:hover)').matches) {
    const box = hero.querySelector('.hero-box');
    box.addEventListener('pointermove', e => {
      const r = box.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - .5, y = (e.clientY - r.top) / r.height - .5;
      box.querySelectorAll('.slide.on .stage').forEach(s => s.style.transform = `translate(${x * -18}px,${y * -14}px)`);
    });
    box.addEventListener('pointerleave', () => box.querySelectorAll('.stage').forEach(s => s.style.transform = ''));
  }

  // ---- "وصل حديثاً": يمشي لوحده ويرجع للبداية
  const rail = $('newRail'), bar = $('railBar');
  let railTimer, railHold = false;
  const railMax = () => rail.scrollWidth - rail.clientWidth;
  const paintBar = () => { const m = railMax(); bar.style.width = m > 0 ? (Math.abs(rail.scrollLeft) / m * 70 + 30) + '%' : '100%'; };
  const railStep = () => {
    if (railHold || document.hidden) return;
    const card = rail.querySelector('.card'); if (!card) return;
    const m = railMax(), pos = Math.abs(rail.scrollLeft);
    if (pos >= m - 4) rail.scrollTo({ left: 0, behavior: 'smooth' });
    else rail.scrollBy({ left: -(card.offsetWidth + 16), behavior: 'smooth' }); // RTL: نمشي لليسار
  };
  rail.addEventListener('scroll', paintBar, { passive: true });
  ['pointerenter', 'focusin', 'touchstart'].forEach(ev => rail.addEventListener(ev, () => railHold = true, { passive: true }));
  ['pointerleave', 'focusout', 'touchend'].forEach(ev => rail.addEventListener(ev, () => setTimeout(() => railHold = false, 2500), { passive: true }));
  if (!still) railTimer = setInterval(railStep, 3200);

  // ---- سلايدر العروض
  const promo = $('promo'), ps = [...promo.querySelectorAll('.pslide')], pd = $('pdots');
  let pi = 0, pTimer;
  pd.innerHTML = ps.map((_, i) => `<button type="button" aria-label="شريحة ${i + 1}" class="${i ? '' : 'on'}"></button>`).join('');
  const pGo = i => {
    ps[pi].classList.remove('on'); pd.children[pi].classList.remove('on');
    pi = (i + ps.length) % ps.length;
    ps[pi].classList.add('on'); pd.children[pi].classList.add('on');
    pPlay();
  };
  const pPlay = () => { clearTimeout(pTimer); if (!still) pTimer = setTimeout(() => pGo(pi + 1), 5000); };
  [...pd.children].forEach((b, i) => b.onclick = () => pGo(i));
  promo.addEventListener('pointerenter', () => clearTimeout(pTimer));
  promo.addEventListener('pointerleave', pPlay);
  let sx = 0;
  promo.addEventListener('touchstart', e => sx = e.touches[0].clientX, { passive: true });
  promo.addEventListener('touchend', e => { const dx = e.changedTouches[0].clientX - sx; if (Math.abs(dx) > 50) pGo(pi + (dx > 0 ? 1 : -1)); }, { passive: true });
  pPlay();

  // ---- المعرض المتحرك بصفين (من المنتجات نفسها)
  const tile = p => `<a href="#all" data-cat="${esc(p.category)}" class="wall-tile"><img src="${esc(p.image)}" alt="${esc(p.name)}"><span>${esc(p.name)}</span></a>`;
  const renderWall = () => {
    const list = products.filter(p => p.image);
    if (!list.length) return;
    const half = Math.ceil(list.length / 2), a = list.slice(0, half), b = list.slice(half).concat(list.slice(0, 2));
    $('wallA').innerHTML = (a.map(tile).join('')).repeat(2);
    $('wallB').innerHTML = (b.map(tile).join('')).repeat(2);
  };
  document.addEventListener('click', e => {
    const t = e.target.closest('.wall-tile'); if (!t) return;
    e.preventDefault();
    const btn = document.querySelector(`#cats [data-cat="${CSS.escape(t.dataset.cat)}"]`);
    btn ? btn.click() : $('all').scrollIntoView({ behavior: 'smooth' });
  });
  addEventListener('products-loaded', renderWall);
  renderWall();
}
