// DASOOQA: حركات هادئة
(() => {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---- ظهور العناصر وانت تنزل
  const io = new IntersectionObserver(es => es.forEach(e => {
    if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
  }), { rootMargin: '0px 0px -5% 0px' });
  window.reveal = (root = document) => root.querySelectorAll('[data-r]:not(.in)').forEach((el, i) => {
    el.style.setProperty('--d', (i % 4) * 0.06 + 's'); io.observe(el);
  });
  window.reveal();

  // ---- ظل الهيدر عند النزول
  const head = document.querySelector('.site-head');
  const onScroll = () => head?.classList.toggle('scrolled', scrollY > 10);
  addEventListener('scroll', onScroll, { passive: true }); onScroll();

  // ---- خطوط كنتور رمادية بخلفية السلايدر (تتحرك ببطء شديد)
  const cv = document.getElementById('topo');
  if (cv) {
    const cx = cv.getContext('2d');
    let W, H, vis = true;
    const blobs = [{ x: .2, y: .35, s: 1 }, { x: .78, y: .7, s: .8 }, { x: .55, y: .1, s: 1.2 }];
    const size = () => { const D = Math.min(devicePixelRatio || 1, 2); W = cv.offsetWidth; H = cv.offsetHeight; cv.width = W * D; cv.height = H * D; cx.setTransform(D, 0, 0, D, 0, 0); };
    const draw = now => {
      if (vis) {
        cx.clearRect(0, 0, W, H); const t = now * .00005;
        cx.strokeStyle = 'rgba(224,123,255,.09)'; cx.lineWidth = 1;
        blobs.forEach((b, k) => {
          const bx = (b.x + Math.sin(t + k) * .03) * W, by = (b.y + Math.cos(t * 1.2 + k) * .03) * H;
          for (let r = 1; r <= 12; r++) {
            const R = r * Math.max(W, H) * .028 * b.s; cx.beginPath();
            for (let a = 0; a <= 6.3; a += .1) {
              const w = 1 + .16 * Math.sin(a * 3 + r * .5 + k + t * 8) + .07 * Math.sin(a * 5 - k);
              const x = bx + Math.cos(a) * R * w * 1.4, y = by + Math.sin(a) * R * w * .8;
              a ? cx.lineTo(x, y) : cx.moveTo(x, y);
            }
            cx.closePath(); cx.stroke();
          }
        });
      }
      if (!still) requestAnimationFrame(draw);
    };
    new IntersectionObserver(([e]) => vis = e.isIntersecting).observe(cv);
    size(); addEventListener('resize', () => { size(); if (still) draw(0); }); requestAnimationFrame(draw);
  }

  // ---- السلايدر
  const hero = document.querySelector('.hero');
  if (hero) {
    const slides = [...hero.querySelectorAll('.slide')], dots = [...hero.querySelectorAll('.dot')], n = slides.length, DUR = 6000;
    let cur = 0, timer, left = DUR, startedAt = 0, paused = false, inView = true;
    hero.style.setProperty('--dur', DUR / 1000 + 's');
    if (still) hero.classList.add('static');
    const go = (i, dir) => {
      i = (i + n) % n; if (i === cur) return;
      dir = dir ?? (i > cur ? 1 : -1);
      hero.style.setProperty('--dir', dir);
      slides[cur].classList.remove('on'); slides[cur].inert = true; dots[cur].classList.remove('on');
      cur = i;
      slides[cur].classList.add('on'); slides[cur].inert = false;
      const d = dots[cur]; void d.offsetWidth; d.classList.add('on');
      hero.dispatchEvent(new CustomEvent('slidechange', { detail: { index: cur, cat: slides[cur].dataset.cat } }));
      left = DUR; schedule();
    };
    const schedule = () => {
      clearTimeout(timer); if (still || paused || !inView || document.hidden) return;
      startedAt = Date.now(); timer = setTimeout(() => go(cur + 1, 1), left);
    };
    const pause = () => { if (paused) return; paused = true; hero.classList.add('paused'); clearTimeout(timer); left = Math.max(400, left - (Date.now() - startedAt)); };
    const resume = () => { if (!paused) return; paused = false; hero.classList.remove('paused'); schedule(); };
    hero.querySelector('.next').onclick = () => go(cur + 1, 1);
    hero.querySelector('.prev').onclick = () => go(cur - 1, -1);
    dots.forEach(d => d.onclick = () => go(+d.dataset.go));
    hero.addEventListener('keydown', e => { if (e.key === 'ArrowLeft') go(cur + 1, 1); if (e.key === 'ArrowRight') go(cur - 1, -1); });
    const box = hero.querySelector('.hero-box');
    box.addEventListener('pointerenter', e => e.pointerType === 'mouse' && pause());
    box.addEventListener('pointerleave', resume);
    hero.addEventListener('focusin', pause); hero.addEventListener('focusout', resume);
    let sx = 0, sy = 0;
    box.addEventListener('touchstart', e => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
    box.addEventListener('touchend', e => {
      const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.3) go(cur + (dx > 0 ? 1 : -1), dx > 0 ? 1 : -1);
    }, { passive: true });
    new IntersectionObserver(([e]) => { inView = e.isIntersecting; inView ? schedule() : clearTimeout(timer); }, { threshold: .35 }).observe(hero);
    document.addEventListener('visibilitychange', () => document.hidden ? clearTimeout(timer) : schedule());
    schedule();
  }

  // ---- أسهم "وصل حديثاً"
  document.querySelectorAll('[data-scroll]').forEach(b => b.addEventListener('click', () => {
    const rail = document.getElementById('newRail'); const card = rail.querySelector('.card');
    const step = (card ? card.offsetWidth + 16 : 260) * 2;
    rail.scrollBy({ left: +b.dataset.scroll * step, behavior: still ? 'auto' : 'smooth' });
  }));
})();
