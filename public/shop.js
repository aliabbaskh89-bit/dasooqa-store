// سلة الشراء + حساب الزبون + الطلبات والرسائل
(() => {
  const acct = $('acct'), cartDlg = $('cartDlg');
  const GK = 'dq-cart', MAXQ = 10;
  let me = null, cart = [], afterLogin = null, unread = 0;

  const show = (dlg, step) => dlg.querySelectorAll('[data-step]').forEach(s => s.hidden = s.dataset.step !== step);
  const prod = id => products.find(p => p.id === id);
  const when = t => new Date(t).toLocaleString('ar-IQ', { day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' });
  const guestCart = () => { try { return JSON.parse(localStorage.getItem(GK)) || []; } catch { return []; } };
  [acct, cartDlg].forEach(d => d.addEventListener('click', e => { if (e.target === d || e.target.closest('[data-close]')) d.close(); }));

  // ===== السلة =====
  function renderCount() {
    const n = (products.length ? cart.filter(i => prod(i.pid)) : cart).reduce((s, i) => s + i.qty, 0);
    $('cartCount').textContent = n; $('cartCount').hidden = !n;
  }
  async function saveCart() {
    renderCount();
    if (me) await API.setCart(cart).catch(() => {});
    else try { localStorage.setItem(GK, JSON.stringify(cart)); } catch {}
  }
  async function loadCart() {
    const g = guestCart();
    if (me) {
      const s = await API.getCart().catch(() => []);
      cart = s.map(i => ({ ...i }));
      g.forEach(i => { const x = cart.find(c => c.pid === i.pid); x ? x.qty = Math.min(MAXQ, x.qty + i.qty) : cart.push(i); });
      if (g.length) { localStorage.removeItem(GK); await API.setCart(cart).catch(() => {}); }
    } else cart = g;
    renderCount();
  }
  const lines = () => cart.map(i => ({ ...i, p: prod(i.pid) })).filter(l => l.p);
  function sumHtml() {
    const ls = lines(), total = ls.reduce((s, l) => s + (l.p.price > 0 ? l.p.price * l.qty : 0), 0), ask = ls.some(l => !(l.p.price > 0));
    return `<div class="sum-row"><span>المجموع</span><b>${total ? fmt(total) : (ask ? 'يتأكد وياك' : fmt(0))}</b></div>
      <div class="sum-row muted"><span>التوصيل</span><span>يتأكد وياك بالتلفون</span></div>
      ${ask && total ? '<p class="sum-note">بعض المنتجات سعرها يتأكد وياك قبل التوصيل.</p>' : ''}`;
  }
  function renderCart() {
    const ls = lines();
    $('cartList').innerHTML = ls.length ? ls.map(({ p, qty }) => `
      <li data-pid="${esc(p.id)}">
        <img src="${esc(p.image || 'favicon.svg')}" alt="">
        <div class="ci-body"><b>${esc(p.name)}</b><span>${priceText(p)}</span>
          <div class="qty-s"><button type="button" data-q="-1" aria-label="نقّص">−</button><span>${qty}</span><button type="button" data-q="1" aria-label="زيد" ${qty >= MAXQ ? 'disabled' : ''}>+</button></div>
        </div>
        <button class="ci-x" type="button" data-rm aria-label="شيل من السلة"><svg viewBox="0 0 24 24"><path d="M5 7h14M10 7V5h4v2M7 7l1 13h8l1-13"/></svg></button>
      </li>`).join('') : '<li class="cart-empty">سلتك فارغة. اختار منتج ودوس «أضف للسلة».</li>';
    $('cartFoot').hidden = !ls.length;
    $('cartSum').innerHTML = sumHtml();
  }
  function openCart(step = 'cart') {
    renderCart();
    if (step === 'checkout') fillCheckout();
    show(cartDlg, step); if (!cartDlg.open) cartDlg.showModal();
  }
  $('cartBtn').addEventListener('click', () => openCart());
  $('cartList').addEventListener('click', e => {
    const li = e.target.closest('li[data-pid]'); if (!li) return;
    const it = cart.find(i => i.pid === li.dataset.pid); if (!it) return;
    const q = e.target.closest('[data-q]');
    if (q) it.qty = Math.min(MAXQ, it.qty + Number(q.dataset.q));
    if (e.target.closest('[data-rm]') || it.qty < 1) cart = cart.filter(i => i !== it);
    saveCart(); renderCart();
  });
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-add]'); if (!b) return;
    const it = cart.find(i => i.pid === b.dataset.add);
    if (it) { if (it.qty >= MAXQ) return toast('وصلت للحد الأعلى من هذا المنتج'); it.qty++; } else cart.push({ pid: b.dataset.add, qty: 1 });
    saveCart(); toast('انضاف للسلة 🛒');
    const c = $('cartBtn'); c.classList.remove('bump'); void c.offsetWidth; c.classList.add('bump');
    b.textContent = 'انضاف ✓'; clearTimeout(b._t); b._t = setTimeout(() => b.textContent = 'أضف للسلة', 1400);
  });

  // ===== إتمام الطلب =====
  $('toCheckout').addEventListener('click', () => {
    if (!lines().length) return;
    if (!me) { cartDlg.close(); afterLogin = () => openCart('checkout'); openAcct('سجّل دخول أو سوّي حساب حتى تكمل طلبك.'); return; }
    openCart('checkout');
  });
  $('backToCart').addEventListener('click', () => openCart('cart'));
  function fillCheckout() {
    const f = $('checkoutForm');
    if (me && !f.name.value) f.name.value = me.name;
    if (me && !f.phone.value && me.login.startsWith('964')) f.phone.value = '0' + me.login.slice(3);
    $('checkErr').textContent = ''; $('checkSum').innerHTML = sumHtml();
  }
  $('checkoutForm').addEventListener('submit', async e => {
    e.preventDefault();
    const f = e.target, btn = f.querySelector('[type=submit]');
    $('checkErr').textContent = ''; btn.disabled = true;
    try {
      const o = await API.placeOrder({ items: cart, name: f.name.value, phone: f.phone.value, city: f.city.value, address: f.address.value, note: f.note.value });
      cart = []; renderCount(); try { localStorage.removeItem(GK); } catch {}
      f.address.value = ''; f.note.value = '';
      $('doneText').textContent = `رقم طلبك #${o.no}. راح نتواصل وياك قريب، وتوصلك رسالة بحسابك من يتجهز طلبك ومن يستلمه المندوب.`;
      $('sendShop').href = waLink(orderText(o));
      show(cartDlg, 'done');
      window.reloadProducts?.(); refreshMe();
    } catch (err) {
      $('checkErr').textContent = err.message;
      if (err.status === 401) { me = null; cartDlg.close(); afterLogin = () => openCart('checkout'); openAcct('انتهت جلستك، سجّل دخول مرة ثانية.'); }
    } finally { btn.disabled = false; }
  });
  function orderText(o) {
    const phone = o.phone.startsWith('964') ? '0' + o.phone.slice(3) : '+' + o.phone;
    return [
      `🛒 طلب جديد #${o.no}`,
      `الاسم: ${o.name}`,
      `الموبايل: ${phone}`,
      `العنوان: ${o.city} - ${o.address}`,
      o.note ? `ملاحظة: ${o.note}` : '',
      '',
      'المنتجات:',
      ...o.items.map(l => `• ${l.name} ×${l.qty}${l.price > 0 ? ' (' + fmt(l.price * l.qty) + ')' : ''}`),
      '',
      `المجموع: ${o.total ? fmt(o.total) : 'يتأكد وياكم'}${o.total && o.hasAsk ? ' + منتجات سعرها يتأكد' : ''}`,
      'الدفع عند الاستلام',
    ].filter((l, i, a) => l !== '' || a[i - 1] !== '').join('\n');
  }
  $('seeOrders').addEventListener('click', () => { cartDlg.close(); openAcct(); });

  // ===== الحساب =====
  async function refreshMe() {
    const r = await API.me().catch(() => ({ user: null, unread: 0 }));
    const was = unread;
    me = r.user; unread = r.unread || 0;
    $('acctDot').hidden = !me;
    $('acctDot').classList.toggle('alert', unread > 0);
    $('acctBtn').setAttribute('aria-label', me ? `حسابي${unread ? ` (${unread} رسالة جديدة)` : ''}` : 'سجّل دخولك');
    if (unread > was && was !== null && me && !acct.open) toast('عندك رسالة جديدة بحسابك 📩');
    return me;
  }
  function tab(name) {
    acct.querySelectorAll('.tab').forEach(t => { const on = t.dataset.tab === name; t.classList.toggle('on', on); t.setAttribute('aria-selected', on); });
    acct.querySelectorAll('[data-pane]').forEach(p => p.hidden = p.dataset.pane !== name);
    setTimeout(() => acct.querySelector(`[data-pane="${name}"] input`)?.focus(), 30);
  }
  acct.querySelectorAll('.tab').forEach(t => t.addEventListener('click', () => tab(t.dataset.tab)));
  function openAcct(why) {
    $('authWhy').textContent = why || 'سجّل حتى تنحفظ سلتك وتتابع طلباتك.';
    if (me) renderMe(); else { show(acct, 'auth'); tab('login'); }
    if (!acct.open) acct.showModal();
  }
  $('acctBtn').addEventListener('click', () => openAcct());

  async function authSubmit(e, fn) {
    e.preventDefault();
    const f = e.target, err = f.querySelector('.acct-err'), btn = f.querySelector('[type=submit]');
    err.textContent = ''; btn.disabled = true;
    try {
      await fn(Object.fromEntries(new FormData(f)));
      f.reset(); await refreshMe(); await loadCart();
      toast('هلا ' + me.name + ' 👋');
      if (afterLogin) { const go = afterLogin; afterLogin = null; acct.close(); go(); } else renderMe();
    } catch (x) { err.textContent = x.message; } finally { btn.disabled = false; }
  }
  $('custLogin').addEventListener('submit', e => authSubmit(e, API.login));
  $('custReg').addEventListener('submit', e => authSubmit(e, API.register));
  acct.addEventListener('close', () => { afterLogin = null; });

  // --- إيميل الاسترجاع بالتسجيل: يطلع بس اذا سجّل برقم موبايل ---
  const regLogin = $('custReg').elements.login;
  regLogin.addEventListener('input', () => { const v = regLogin.value.trim(); $('regEmail').hidden = !v || v.includes('@'); });

  // --- نسيت الباسوورد: كود يوصل للإيميل ---
  let resetLogin = '';
  const clearErr = f => f.querySelectorAll('.acct-err').forEach(e => e.textContent = '');
  function openForgot() {
    show(acct, 'forgot');
    $('forgotForm').hidden = false; $('resetForm').hidden = true; clearErr(acct);
    const v = $('custLogin').elements.login.value.trim();
    if (v) $('forgotForm').elements.login.value = v;
    setTimeout(() => $('forgotForm').elements.login.focus(), 30);
  }
  async function sendCode(login) {
    const r = await API.forgot(login);
    resetLogin = login;
    $('sentTo').innerHTML = `بعثنا كود على <b dir="ltr">${esc(r.sentTo)}</b>. شوف البريد الوارد، واذا ما لكيته شوف الـ Spam.`;
    $('demoCode').hidden = !r.demoCode;
    if (r.demoCode) $('demoCode').textContent = 'نسخة تجريبية، ماكو إيميل حقيقي. الكود: ' + r.demoCode;
  }
  $('forgotBtn').addEventListener('click', openForgot);
  $('backLogin').addEventListener('click', () => { show(acct, 'auth'); tab('login'); });
  $('forgotForm').addEventListener('submit', async e => {
    e.preventDefault();
    const f = e.target, err = f.querySelector('.acct-err'), btn = f.querySelector('[type=submit]');
    err.textContent = ''; btn.disabled = true;
    try {
      await sendCode(f.elements.login.value.trim());
      f.hidden = true; $('resetForm').hidden = false; $('resetForm').reset(); clearErr($('resetForm'));
      setTimeout(() => $('resetForm').elements.code.focus(), 30);
    } catch (x) { err.textContent = x.message; } finally { btn.disabled = false; }
  });
  $('resendBtn').addEventListener('click', async e => {
    const err = $('resetForm').querySelector('.acct-err'); err.textContent = ''; e.target.disabled = true;
    try { await sendCode(resetLogin); toast('بعثنا كود جديد 📧'); } catch (x) { err.textContent = x.message; } finally { e.target.disabled = false; }
  });
  $('resetForm').addEventListener('submit', e => authSubmit(e, async b => {
    const r = await API.reset({ ...b, login: resetLogin });
    toast('تغيّر الباسوورد ✓'); return r;
  }));

  // --- إعدادات الحساب ---
  async function setSubmit(e, fn, okMsg) {
    e.preventDefault();
    const f = e.target, err = f.querySelector('.acct-err'), btn = f.querySelector('[type=submit]');
    err.textContent = ''; btn.disabled = true;
    try { await fn(Object.fromEntries(new FormData(f))); f.querySelectorAll('[type=password]').forEach(i => i.value = ''); toast(okMsg); }
    catch (x) { err.textContent = x.message; if (x.status === 401) { me = null; openAcct('انتهت جلستك، سجّل دخول مرة ثانية.'); } }
    finally { btn.disabled = false; }
  }
  function renderEmail() {
    const phoneUser = !me.login.includes('@');
    $('emailForm').hidden = !phoneUser;
    if (!phoneUser) return;
    $('emailNow').textContent = me.email ? 'الإيميل الحالي: ' + me.email : 'ماكو إيميل مربوط بحسابك. اربط إيميلك حتى تكدر تغيّر الباسوورد اذا نسيته.';
    $('emailForm').elements.email.value = me.email || '';
  }
  $('pwForm').addEventListener('submit', e => setSubmit(e, API.changePassword, 'تغيّر الباسوورد ✓'));
  $('emailForm').addEventListener('submit', e => setSubmit(e, async b => { me = (await API.setEmail(b)).user; renderEmail(); }, 'انحفظ الإيميل ✓'));

  async function renderMe() {
    show(acct, 'me');
    $('meName').textContent = 'هلا ' + me.name;
    $('meLogin').textContent = showLogin(me.login);
    $('avatar').textContent = (me.name.trim()[0] || '?').toUpperCase();
    $('meSet').open = false; clearErr($('meSet')); renderEmail();
    const [notes, orders] = await Promise.all([API.myNotes().catch(() => []), API.myOrders().catch(() => [])]);
    $('notes').innerHTML = notes.length ? notes.slice(0, 20).map(n => `<li class="${n.read ? '' : 'new'}"><p>${esc(n.text)}</p><time>${when(n.at)}</time></li>`).join('')
      : '<li class="none">ماكو رسائل بعد. من تطلب، نبلّغك هنا بكل خطوة.</li>';
    $('orders').innerHTML = orders.length ? orders.map(o => {
      const i = STATUS_FLOW.indexOf(o.status);
      return `<li>
        <div class="o-top"><b>طلب #${o.no}</b><span class="st st-${o.status}">${ORDER_STATUS[o.status]?.label || o.status}</span></div>
        <p class="o-items">${o.items.map(l => esc(l.name) + (l.qty > 1 ? ' ×' + l.qty : '')).join('، ')}</p>
        ${o.status === 'cancelled' ? '' : `<div class="o-steps">${STATUS_FLOW.map((s, k) => `<i class="${k <= i ? 'done' : ''}" title="${ORDER_STATUS[s].label}"></i>`).join('')}</div>`}
        <div class="o-meta"><span>${when(o.createdAt)}</span><span>${o.total ? fmt(o.total) : 'السعر يتأكد وياك'}</span></div>
      </li>`;
    }).join('') : '<li class="none">بعدك ما طلبت شي.</li>';
    if (notes.some(n => !n.read)) { await API.readNotes().catch(() => {}); unread = 0; $('acctDot').classList.remove('alert'); }
  }
  $('logout').addEventListener('click', async () => {
    await API.logout().catch(() => {});
    me = null; cart = []; renderCount(); $('acctDot').hidden = true; acct.close(); toast('سجّلت خروج');
  });

  // مدخل مخفي للوحة التحكم: اضغط على سطر الحقوق بالفوتر 5 مرات بسرعة
  let taps = 0, tt;
  $('copy')?.addEventListener('click', () => { taps++; clearTimeout(tt); tt = setTimeout(() => taps = 0, 1500); if (taps >= 5) location.href = 'admin.html'; });

  addEventListener('products-loaded', renderCount);

  // التشغيل
  API.ready.then(async () => {
    document.querySelectorAll('.demo-only').forEach(el => el.hidden = API.mode !== 'demo');
    await refreshMe(); await loadCart();
    // نتأكد من الرسائل الجديدة كل دقيقة ومن يرجع الزبون للصفحة
    const poll = () => { if (me && document.visibilityState === 'visible') refreshMe(); };
    setInterval(poll, 60000); document.addEventListener('visibilitychange', poll);
  });
})();
