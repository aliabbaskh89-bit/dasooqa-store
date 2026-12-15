// طبقة البيانات: اذا الموقع شغال على سيرفر المتجر تشتغل ويا السيرفر (حسابات وطلبات حقيقية)،
// واذا ماكو سيرفر (مثل رابط المعاينة) تشتغل نسخة تجريبية تنحفظ بالمتصفح.
const ORDER_STATUS = {
  new:       { label: 'جديد',        msg: n => `استلمنا طلبك رقم #${n} ✅ راح نبدي نجهزه.` },
  preparing: { label: 'دا يتجهز',    msg: n => `طلبك رقم #${n} دا يتجهز هسه 📦` },
  ready:     { label: 'جاهز',        msg: n => `طلبك رقم #${n} جاهز، وراح يستلمه المندوب قريب.` },
  shipped:   { label: 'ويا المندوب', msg: n => `طلبك رقم #${n} استلمه المندوب وهو بالطريق إلك 🚚` },
  delivered: { label: 'توصّل',       msg: n => `طلبك رقم #${n} توصّل. GG! شكراً لأنك اخترت DASOOQA 💜` },
  cancelled: { label: 'ملغي',        msg: n => `طلبك رقم #${n} انلغى. اذا عندك سؤال راسلنا بالواتساب.` },
};
const STATUS_FLOW = ['new', 'preparing', 'ready', 'shipped', 'delivered'];

// إيميل أو رقم موبايل (07xx… يتحول لـ 9647xx…)
function normLogin(s) {
  s = String(s || '').trim().toLowerCase();
  if (s.includes('@')) return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s) ? s : null;
  return normPhone(s);
}
function normPhone(s) {
  let d = String(s || '').replace(/[^\d]/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (d.startsWith('07') && d.length === 11) d = '964' + d.slice(1);
  if (d.startsWith('7') && d.length === 10) d = '964' + d;
  return d.length >= 8 && d.length <= 15 ? d : null;
}
const showLogin = l => l && !l.includes('@') ? '+' + l : l;

function dataUrlToBlob(u) {
  const [head, b64] = u.split(','), bin = atob(b64), arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return new Blob([arr], { type: head.slice(5).split(';')[0] });
}
const API = (() => {
  // ===================== وضع السيرفر =====================
  const http = async (url, opts = {}) => {
    const o = { credentials: 'same-origin', ...opts };
    if (o.body && !(o.body instanceof FormData)) { o.headers = { 'Content-Type': 'application/json' }; o.body = JSON.stringify(o.body); }
    const res = await fetch(url, o);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { const e = new Error(data.error || 'صار خطأ، جرّب مرة ثانية'); e.status = res.status; throw e; }
    return data;
  };
  const server = {
    mode: 'server',
    products: () => http('api/products'),
    me: () => http('api/me'),
    register: b => http('api/auth/register', { method: 'POST', body: b }),
    login: b => http('api/auth/login', { method: 'POST', body: b }),
    logout: () => http('api/auth/logout', { method: 'POST' }),
    forgot: login => http('api/auth/forgot', { method: 'POST', body: { login } }),
    reset: b => http('api/auth/reset', { method: 'POST', body: b }),
    changePassword: b => http('api/account/password', { method: 'POST', body: b }),
    setEmail: b => http('api/account/email', { method: 'POST', body: b }),
    getCart: () => http('api/cart').then(r => r.items),
    setCart: items => http('api/cart', { method: 'PUT', body: { items } }),
    placeOrder: b => http('api/orders', { method: 'POST', body: b }),
    myOrders: () => http('api/orders'),
    myNotes: () => http('api/notes'),
    readNotes: () => http('api/notes/read', { method: 'POST' }),
    adminLogin: password => http('api/login', { method: 'POST', body: { password } }),
    adminLogout: () => http('api/logout', { method: 'POST' }),
    adminCheck: () => http('api/admin/check').then(r => !!r.ok, () => false),
    adminProducts: () => http('api/admin/products'),
    saveProduct: (id, f, img) => {
      const fd = new FormData();
      Object.entries(f).forEach(([k, v]) => fd.append(k, v));
      const blob = img?.blob || (img?.dataUrl && dataUrlToBlob(img.dataUrl));
      if (blob) fd.append('image', blob, 'photo.jpg');
      return http(id ? 'api/admin/products/' + id : 'api/admin/products', { method: id ? 'PUT' : 'POST', body: fd });
    },
    deleteProduct: id => http('api/admin/products/' + id, { method: 'DELETE' }),
    setQty: (id, quantity) => http(`api/admin/products/${id}/quantity`, { method: 'PATCH', body: { quantity } }),
    adminOrders: () => http('api/admin/orders'),
    setOrderStatus: (id, status) => http(`api/admin/orders/${id}`, { method: 'PATCH', body: { status } }),
  };

  // ===================== الوضع التجريبي (بالمتصفح) =====================
  const L = {
    get(k, d) { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { throw new Error('ذاكرة المتصفح مليانة'); } },
  };
  const U = 'dq-users', S = 'dq-session', O = 'dq-orders2', N = 'dq-notes';
  const fail = m => { throw new Error(m); };
  const sha = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(x => x.toString(16).padStart(2, '0')).join('');
  const rid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  let prods = null;
  const loadProds = () => prods ||= L.get(KEY, null) || SAMPLE.map(p => ({ ...p }));
  const saveProds = () => L.set(KEY, prods);
  const pub = p => { const { quantity, ...r } = p; return { ...r, stock: stockOf(quantity) }; };
  const cur = () => { const id = L.get(S, null); return L.get(U, []).find(u => u.id === id) || null; };
  const need = () => cur() || fail('لازم تسجّل دخول');
  const updUser = (id, fn) => { const us = L.get(U, []); const u = us.find(x => x.id === id); if (u) { fn(u); L.set(U, us); } return u; };
  const note = (userId, order, status) => {
    const ns = L.get(N, []); ns.push({ id: rid(), userId, orderId: order.id, text: ORDER_STATUS[status].msg(order.no), at: Date.now(), read: false });
    L.set(N, ns.slice(-300));
  };
  const userView = u => u && { id: u.id, name: u.name, login: u.login, email: u.email || (u.login.includes('@') ? u.login : '') };
  const isEmail = s => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s);
  const maskEmail = e => { const [a, d] = e.split('@'); return a.slice(0, 2) + '•••@' + d; };
  const demo = {
    mode: 'demo',
    async products() { return loadProds().map(pub); },
    async me() {
      const u = cur();
      return { user: userView(u), unread: u ? L.get(N, []).filter(n => n.userId === u.id && !n.read).length : 0 };
    },
    async register({ name, login, password, email }) {
      name = String(name || '').trim(); login = normLogin(login); email = String(email || '').trim().toLowerCase();
      if (email && !isEmail(email)) fail('إيميل الاسترجاع مو صحيح');
      if (!name) fail('اكتب اسمك');
      if (!login) fail('اكتب إيميل صحيح أو رقم موبايل صحيح');
      if (String(password || '').length < 6) fail('الباسوورد لازم يكون 6 حروف أو أكثر');
      const us = L.get(U, []);
      if (us.some(u => u.login === login)) fail('هذا الحساب موجود، سجّل دخول بداله');
      const salt = rid(), u = { id: rid(), name: name.slice(0, 60), login, email: login.includes('@') ? '' : email, salt, hash: await sha(salt + password), cart: [], createdAt: Date.now() };
      us.push(u); L.set(U, us); L.set(S, u.id); return { user: userView(u) };
    },
    async login({ login, password }) {
      const l = normLogin(login); const u = L.get(U, []).find(x => x.login === l);
      if (!u || u.hash !== await sha(u.salt + password)) fail('الإيميل/الرقم أو الباسوورد غلط');
      L.set(S, u.id); return { user: userView(u) };
    },
    async logout() { localStorage.removeItem(S); return { ok: true }; },
    // بالنسخة التجريبية ماكو إيميل حقيقي، فنرجّع الكود حتى ينعرض على الشاشة
    async forgot(login) {
      const l = normLogin(login); const us = L.get(U, []); const u = us.find(x => x.login === l);
      if (!u) fail('ما لكينا حساب بهذا الإيميل أو الرقم');
      const to = userView(u).email;
      if (!to) fail('هذا الحساب ما مربوط بيه إيميل، فما نكدر نرسل كود. راسلنا بالواتساب');
      if (u.reset && Date.now() - u.reset.sentAt < 60000) fail('انتظر دقيقة قبل ما تطلب كود جديد');
      const code = String(100000 + crypto.getRandomValues(new Uint32Array(1))[0] % 900000);
      u.reset = { hash: await sha(code), exp: Date.now() + 15 * 60000, tries: 0, sentAt: Date.now() };
      L.set(U, us); return { ok: true, sentTo: maskEmail(to), demoCode: code };
    },
    async reset({ login, code, password }) {
      const l = normLogin(login); const us = L.get(U, []); const u = us.find(x => x.login === l);
      if (!u || !u.reset || u.reset.exp < Date.now()) fail('الكود انتهى أو مو موجود، اطلب كود جديد');
      if (u.reset.tries >= 5) { delete u.reset; L.set(U, us); fail('غلطت بالكود هواية مرات، اطلب كود جديد'); }
      if (u.reset.hash !== await sha(String(code || '').replace(/\D/g, ''))) { u.reset.tries++; L.set(U, us); fail('الكود غلط، تأكد منه وجرّب مرة ثانية'); }
      if (String(password || '').length < 6) fail('الباسوورد لازم يكون 6 حروف أو أكثر');
      u.salt = rid(); u.hash = await sha(u.salt + password); delete u.reset;
      L.set(U, us); L.set(S, u.id); return { user: userView(u) };
    },
    async changePassword({ current, password }) {
      const u = need();
      if (u.hash !== await sha(u.salt + current)) fail('الباسوورد الحالي غلط');
      if (String(password || '').length < 6) fail('الباسوورد الجديد لازم يكون 6 حروف أو أكثر');
      const salt = rid(), hash = await sha(salt + password);
      updUser(u.id, x => { x.salt = salt; x.hash = hash; delete x.reset; }); return { ok: true };
    },
    async setEmail({ email, password }) {
      const u = need(); email = String(email || '').trim().toLowerCase();
      if (u.login.includes('@')) fail('حسابك مسجّل بالإيميل أصلاً');
      if (email && !isEmail(email)) fail('اكتب إيميل صحيح');
      if (u.hash !== await sha(u.salt + password)) fail('الباسوورد غلط');
      return { user: userView(updUser(u.id, x => x.email = email)) };
    },
    async getCart() { return need().cart || []; },
    async setCart(items) { const u = need(); updUser(u.id, x => x.cart = items); return { ok: true }; },
    async placeOrder({ items, name, phone, city, address, note: nt }) {
      const u = need(); loadProds();
      phone = normPhone(phone);
      if (!String(name || '').trim()) fail('اكتب الاسم');
      if (!phone) fail('اكتب رقم موبايل صحيح');
      if (!String(city || '').trim() || !String(address || '').trim()) fail('اكتب المحافظة والعنوان');
      const lines = [];
      for (const it of items || []) {
        const p = prods.find(x => x.id === it.pid); const qty = Math.max(1, Math.floor(it.qty || 1));
        if (!p) continue;
        if (p.quantity < qty) fail(p.quantity ? `من "${p.name}" باقي ${p.quantity} بس` : `"${p.name}" نفد من المخزن`);
        lines.push({ pid: p.id, name: p.name, price: p.price, qty, image: p.image });
      }
      if (!lines.length) fail('السلة فارغة');
      lines.forEach(l => { prods.find(x => x.id === l.pid).quantity -= l.qty; }); saveProds();
      const os = L.get(O, []);
      const order = {
        id: rid(), no: (os.reduce((m, o) => Math.max(m, o.no), 1000)) + 1, userId: u.id, customer: u.name, login: u.login,
        items: lines, total: lines.reduce((s, l) => s + l.price * l.qty, 0), hasAsk: lines.some(l => !(l.price > 0)),
        name: name.trim(), phone, city: city.trim(), address: address.trim(), note: String(nt || '').trim(),
        status: 'new', history: [{ status: 'new', at: Date.now() }], createdAt: Date.now(),
      };
      os.push(order); L.set(O, os); updUser(u.id, x => x.cart = []); note(u.id, order, 'new');
      return order;
    },
    async myOrders() { const u = need(); return L.get(O, []).filter(o => o.userId === u.id).sort((a, b) => b.createdAt - a.createdAt); },
    async myNotes() { const u = need(); return L.get(N, []).filter(n => n.userId === u.id).sort((a, b) => b.at - a.at); },
    async readNotes() { const u = cur(); if (u) L.set(N, L.get(N, []).map(n => n.userId === u.id ? { ...n, read: true } : n)); return { ok: true }; },
    async adminLogin(pw) { if (pw !== 'admin123') fail('كلمة السر غلط'); sessionStorage.setItem('dq-admin', '1'); return { ok: true }; },
    async adminLogout() { sessionStorage.removeItem('dq-admin'); return { ok: true }; },
    async adminCheck() { return sessionStorage.getItem('dq-admin') === '1'; },
    async adminProducts() { return loadProds().map(p => ({ ...p, stock: stockOf(p.quantity) })); },
    async saveProduct(id, f, img) {
      loadProds();
      if (id) { const p = prods.find(x => x.id === id); if (!p) fail('المنتج مو موجود'); Object.assign(p, f); if (img?.dataUrl) p.image = img.dataUrl; }
      else prods.push({ id: 'p' + Date.now(), ...f, image: img?.dataUrl || '', createdAt: Date.now() });
      saveProds(); return { ok: true };
    },
    async deleteProduct(id) { loadProds(); prods = prods.filter(p => p.id !== id); saveProds(); return { ok: true }; },
    async setQty(id, q) { loadProds(); const p = prods.find(x => x.id === id); if (p) { p.quantity = Math.max(0, q); saveProds(); } return p; },
    async adminOrders() { return L.get(O, []).sort((a, b) => b.createdAt - a.createdAt); },
    async setOrderStatus(id, status) {
      if (!ORDER_STATUS[status]) fail('حالة غلط');
      const os = L.get(O, []); const o = os.find(x => x.id === id); if (!o) fail('الطلب مو موجود');
      if (o.status === status) return o;
      loadProds();
      // الإلغاء يرجّع الكمية للمخزن، والتراجع عن الإلغاء ينقصها مرة ثانية
      if (status === 'cancelled') o.items.forEach(l => { const p = prods.find(x => x.id === l.pid); if (p) p.quantity += l.qty; });
      if (o.status === 'cancelled') o.items.forEach(l => { const p = prods.find(x => x.id === l.pid); if (p) p.quantity = Math.max(0, p.quantity - l.qty); });
      saveProds();
      o.status = status; o.history.push({ status, at: Date.now() }); L.set(O, os); note(o.userId, o, status);
      return o;
    },
  };

  // نعرف اذا اكو سيرفر
  const api = { mode: 'demo' };
  api.ready = Promise.race([
    fetch('api/health', { credentials: 'same-origin' }).then(r => r.ok ? r.json() : null).catch(() => null),
    new Promise(r => setTimeout(() => r(null), 3000)),
  ])
    .then(j => { Object.assign(api, j && j.dasooqa ? server : demo); return api; });
  return api;
})();
