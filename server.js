// DASOOQA: سيرفر المتجر (حسابات، سلة، طلبات، لوحة تحكم، صور المنتجات)
// يشتغل على Node 22.13 أو أحدث، والبيانات تنحفظ بملف SQLite داخل مجلد data
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const vm = require('node:vm');
const { DatabaseSync } = require('node:sqlite');
const express = require('express');
const multer = require('multer');
const bcrypt = require('bcryptjs');

// ---------- الإعدادات (من ملف .env) ----------
const ROOT = __dirname;
loadEnv(path.join(ROOT, '.env'));
const PORT = Number(process.env.PORT || 3000);
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '';
const DATA_DIR = path.resolve(ROOT, process.env.DATA_DIR || 'data');
const UP_DIR = path.join(DATA_DIR, 'uploads');
if (!ADMIN_PASSWORD || ADMIN_PASSWORD.length < 8) {
  console.error('لازم تحط ADMIN_PASSWORD بملف .env (8 حروف أو أكثر)'); process.exit(1);
}
fs.mkdirSync(UP_DIR, { recursive: true });

function loadEnv(file) {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
}

// ---------- قاعدة البيانات ----------
const db = new DatabaseSync(path.join(DATA_DIR, 'dasooqa.db'));
db.exec(`
PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS products(id TEXT PRIMARY KEY, name TEXT NOT NULL, price INTEGER NOT NULL DEFAULT 0,
  quantity INTEGER NOT NULL DEFAULT 0, category TEXT DEFAULT '', description TEXT DEFAULT '', image TEXT DEFAULT '', createdAt INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, name TEXT NOT NULL, login TEXT UNIQUE NOT NULL, email TEXT DEFAULT '',
  hash TEXT NOT NULL, cart TEXT DEFAULT '[]', reset TEXT, createdAt INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, kind TEXT NOT NULL, userId TEXT, exp INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS orders(id TEXT PRIMARY KEY, no INTEGER UNIQUE NOT NULL, userId TEXT NOT NULL, data TEXT NOT NULL, createdAt INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS notes(id TEXT PRIMARY KEY, userId TEXT NOT NULL, orderId TEXT, text TEXT NOT NULL, at INTEGER NOT NULL, read INTEGER DEFAULT 0);
CREATE INDEX IF NOT EXISTS notes_user ON notes(userId);
CREATE INDEX IF NOT EXISTS orders_user ON orders(userId);
`);
const q = sql => db.prepare(sql);
const tx = fn => { db.exec('BEGIN IMMEDIATE'); try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } };

// أول تشغيل: نحط منتجات المتجر الحالية (من public/data.js)
if (!q('SELECT COUNT(*) n FROM products').get().n) {
  const code = fs.readFileSync(path.join(ROOT, 'public', 'data.js'), 'utf8');
  const sample = vm.runInNewContext(code + ';SAMPLE', { Date, Number, String });
  const ins = q('INSERT INTO products(id,name,price,quantity,category,description,image,createdAt) VALUES(?,?,?,?,?,?,?,?)');
  tx(() => sample.forEach(p => ins.run(p.id, p.name, p.price, p.quantity, p.category, p.description, p.image, p.createdAt)));
  console.log(`انضافت ${sample.length} منتجات للبداية`);
}

// ---------- أدوات ----------
const STATUS = {
  new: n => `استلمنا طلبك رقم #${n} ✅ راح نبدي نجهزه.`,
  preparing: n => `طلبك رقم #${n} دا يتجهز هسه 📦`,
  ready: n => `طلبك رقم #${n} جاهز، وراح يستلمه المندوب قريب.`,
  shipped: n => `طلبك رقم #${n} استلمه المندوب وهو بالطريق إلك 🚚`,
  delivered: n => `طلبك رقم #${n} توصّل. GG! شكراً لأنك اخترت DASOOQA 💜`,
  cancelled: n => `طلبك رقم #${n} انلغى. اذا عندك سؤال راسلنا بالواتساب.`,
};
const rid = () => Date.now().toString(36) + crypto.randomBytes(5).toString('hex');
const isEmail = s => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s);
const normPhone = s => {
  let d = String(s || '').replace(/[^\d]/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (d.startsWith('07') && d.length === 11) d = '964' + d.slice(1);
  if (d.startsWith('7') && d.length === 10) d = '964' + d;
  return d.length >= 8 && d.length <= 15 ? d : null;
};
const normLogin = s => { s = String(s || '').trim().toLowerCase(); return s.includes('@') ? (isEmail(s) ? s : null) : normPhone(s); };
const maskEmail = e => { const [a, d] = e.split('@'); return a.slice(0, 2) + '•••@' + d; };
const sha = s => crypto.createHash('sha256').update(String(s)).digest('hex');
const stockOf = n => n <= 0 ? 'out' : n <= 3 ? 'low' : 'in';
const str = (v, max) => String(v ?? '').trim().slice(0, max);
class Fail extends Error { constructor(m, s = 400) { super(m); this.status = s; } }
const fail = (m, s) => { throw new Fail(m, s); };
const userView = u => u && { id: u.id, name: u.name, login: u.login, email: u.email || (u.login.includes('@') ? u.login : '') };
const orderRow = r => ({ id: r.id, no: r.no, userId: r.userId, createdAt: r.createdAt, ...JSON.parse(r.data) });
const addNote = (userId, o, status) => q('INSERT INTO notes(id,userId,orderId,text,at) VALUES(?,?,?,?,?)').run(rid(), userId, o.id, STATUS[status](o.no), Date.now());

// محاولات الدخول: 10 محاولات غلط كل 15 دقيقة لكل IP
const tries = new Map();
function limit(req, key, max = 10, mins = 15) {
  const k = key + ':' + req.ip, now = Date.now(), t = tries.get(k);
  if (t && t.until > now && t.n >= max) fail('محاولات هواية، انتظر شوية وجرّب', 429);
  return { bad() { const x = tries.get(k); tries.set(k, x && x.until > now ? { n: x.n + 1, until: x.until } : { n: 1, until: now + mins * 60000 }); }, ok() { tries.delete(k); } };
}
// مقارنة وهمية حتى وقت الرد ما يكشف إذا الحساب موجود
const DUMMY_HASH = bcrypt.hashSync('dasooqa-dummy', 10);
setInterval(() => { const now = Date.now(); for (const [k, v] of tries) if (v.until < now) tries.delete(k); q('DELETE FROM sessions WHERE exp < ?').run(now); }, 3600000).unref();

// ---------- الإيميل (لكود نسيت الباسوورد) ----------
let mailer = null;
if (process.env.SMTP_HOST) {
  mailer = require('nodemailer').createTransport({
    host: process.env.SMTP_HOST, port: Number(process.env.SMTP_PORT || 465), secure: Number(process.env.SMTP_PORT || 465) === 465,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
  });
}

// ---------- الجلسات (كوكي) ----------
const DAY = 86400000;
const dec = s => { try { return decodeURIComponent(s); } catch { return ''; } };
function cookies(req) {
  const out = {};
  for (const c of String(req.headers.cookie || '').split(';')) { const i = c.indexOf('='); if (i > 0) out[c.slice(0, i).trim()] = dec(c.slice(i + 1).trim()); }
  return out;
}
function startSession(res, kind, userId) {
  const secure = res.req.secure; // كوكي آمن من يكون الموقع على https
  const token = crypto.randomBytes(32).toString('hex'), days = kind === 'admin' ? 1 : 60;
  q('INSERT INTO sessions(token,kind,userId,exp) VALUES(?,?,?,?)').run(sha(token), kind, userId || null, Date.now() + days * DAY);
  res.cookie(kind === 'admin' ? 'dq_admin' : 'dq_sid', token, { httpOnly: true, sameSite: kind === 'admin' ? 'strict' : 'lax', secure, maxAge: days * DAY, path: '/' });
}
function endSession(req, res, kind) {
  const name = kind === 'admin' ? 'dq_admin' : 'dq_sid', t = cookies(req)[name];
  if (t) q('DELETE FROM sessions WHERE token=?').run(sha(t));
  res.clearCookie(name, { path: '/' });
}
function sessionUser(req) {
  const t = cookies(req).dq_sid; if (!t) return null;
  const s = q("SELECT userId FROM sessions WHERE token=? AND kind='user' AND exp>?").get(sha(t), Date.now());
  return s ? q('SELECT * FROM users WHERE id=?').get(s.userId) || null : null;
}
const isAdmin = req => { const t = cookies(req).dq_admin; return !!(t && q("SELECT 1 FROM sessions WHERE token=? AND kind='admin' AND exp>?").get(sha(t), Date.now())); };
const needUser = req => sessionUser(req) || fail('لازم تسجّل دخول', 401);
const needAdmin = req => isAdmin(req) || fail('لازم تدخل للوحة التحكم', 401);

// ---------- التطبيق ----------
// يسمح بس بملفات المتجر نفسه وخطوط Google، ويمنع أي سكربت أو فورم من موقع ثاني
const CSP = ["default-src 'self'", "script-src 'self' 'unsafe-inline'", "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com", "img-src 'self' data: blob:", "connect-src 'self'", "object-src 'none'",
  "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'"].join('; ');
const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1); // ورا nginx
app.use((req, res, next) => {
  res.set({
    'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin', 'X-Frame-Options': 'DENY',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Content-Security-Policy': CSP,
  });
  if (req.secure) res.set('Strict-Transport-Security', 'max-age=31536000');
  next();
});
app.use(express.json({ limit: '100kb' }));
// الطلبات اللي تغيّر شي لازم تجي من نفس الموقع
app.use('/api', (req, res, next) => {
  if (req.method === 'GET') return next();
  const o = req.headers.origin;
  let host = null; try { host = o && new URL(o).host; } catch {}
  if (o && host !== req.headers.host) return res.status(403).json({ error: 'طلب مرفوض' });
  next();
});
const h = fn => async (req, res) => {
  try { const r = await fn(req, res); if (!res.headersSent) res.json(r ?? { ok: true }); }
  catch (e) {
    if (e instanceof Fail) return res.status(e.status).json({ error: e.message });
    console.error(e); res.status(500).json({ error: 'صار خطأ بالسيرفر، جرّب مرة ثانية' });
  }
};

app.get('/api/health', (req, res) => res.json({ ok: true, dasooqa: true }));

// ----- المنتجات -----
const pubProduct = p => { const { quantity, ...r } = p; return { ...r, stock: stockOf(quantity) }; };
app.get('/api/products', h(() => q('SELECT * FROM products ORDER BY createdAt DESC').all().map(pubProduct)));

// ----- الحساب -----
app.get('/api/me', h(req => {
  const u = sessionUser(req);
  return { user: userView(u), unread: u ? q('SELECT COUNT(*) n FROM notes WHERE userId=? AND read=0').get(u.id).n : 0 };
}));
app.post('/api/auth/register', h(async (req, res) => {
  const lim = limit(req, 'register', 5, 60);
  const name = str(req.body.name, 60), login = normLogin(req.body.login), password = String(req.body.password || '');
  const email = str(req.body.email, 120).toLowerCase();
  if (email && !isEmail(email)) fail('إيميل الاسترجاع مو صحيح');
  if (!name) fail('اكتب اسمك');
  if (!login) fail('اكتب إيميل صحيح أو رقم موبايل صحيح');
  if (password.length < 6 || password.length > 200) fail('الباسوورد لازم يكون 6 حروف أو أكثر');
  if (q('SELECT 1 FROM users WHERE login=?').get(login)) fail('هذا الحساب موجود، سجّل دخول بداله');
  const u = { id: rid(), name, login, email: login.includes('@') ? '' : email, hash: await bcrypt.hash(password, 10), createdAt: Date.now() };
  q('INSERT INTO users(id,name,login,email,hash,createdAt) VALUES(?,?,?,?,?,?)').run(u.id, u.name, u.login, u.email, u.hash, u.createdAt);
  lim.bad(); startSession(res, 'user', u.id);
  return { user: userView(u) };
}));
app.post('/api/auth/login', h(async (req, res) => {
  const lim = limit(req, 'login');
  const u = q('SELECT * FROM users WHERE login=?').get(normLogin(req.body.login) || '');
  const okPw = await bcrypt.compare(String(req.body.password || ''), u ? u.hash : DUMMY_HASH);
  if (!u || !okPw) { lim.bad(); fail('الإيميل/الرقم أو الباسوورد غلط'); }
  lim.ok(); startSession(res, 'user', u.id);
  return { user: userView(u) };
}));
app.post('/api/auth/logout', h((req, res) => { endSession(req, res, 'user'); }));
app.post('/api/auth/forgot', h(async req => {
  limit(req, 'forgot').bad();
  const u = q('SELECT * FROM users WHERE login=?').get(normLogin(req.body.login) || '');
  if (!u) fail('ما لكينا حساب بهذا الإيميل أو الرقم');
  const to = userView(u).email;
  if (!to) fail('هذا الحساب ما مربوط بيه إيميل، فما نكدر نرسل كود. راسلنا بالواتساب');
  if (!mailer) fail('إرسال الإيميل مو مفعّل بالمتجر بعد. راسلنا بالواتساب ونساعدك');
  const r = u.reset ? JSON.parse(u.reset) : null;
  if (r && Date.now() - r.sentAt < 60000) fail('انتظر دقيقة قبل ما تطلب كود جديد');
  const code = String(crypto.randomInt(100000, 1000000));
  await mailer.sendMail({
    from: process.env.SMTP_FROM || process.env.SMTP_USER, to, subject: 'كود تغيير الباسوورد | DASOOQA',
    text: `هلا ${u.name}\nكود تغيير الباسوورد مالتك: ${code}\nالكود يشتغل 15 دقيقة. اذا انت ما طلبته، تجاهل هذا الإيميل.\nDASOOQA`,
  });
  q('UPDATE users SET reset=? WHERE id=?').run(JSON.stringify({ hash: sha(code), exp: Date.now() + 15 * 60000, tries: 0, sentAt: Date.now() }), u.id);
  return { ok: true, sentTo: maskEmail(to) };
}));
app.post('/api/auth/reset', h(async (req, res) => {
  limit(req, 'reset', 20, 15).bad();
  const u = q('SELECT * FROM users WHERE login=?').get(normLogin(req.body.login) || '');
  const r = u && u.reset ? JSON.parse(u.reset) : null;
  if (!r || r.exp < Date.now()) fail('الكود انتهى أو مو موجود، اطلب كود جديد');
  if (r.tries >= 5) { q('UPDATE users SET reset=NULL WHERE id=?').run(u.id); fail('غلطت بالكود هواية مرات، اطلب كود جديد'); }
  if (r.hash !== sha(String(req.body.code || '').replace(/\D/g, ''))) { r.tries++; q('UPDATE users SET reset=? WHERE id=?').run(JSON.stringify(r), u.id); fail('الكود غلط، تأكد منه وجرّب مرة ثانية'); }
  const pw = String(req.body.password || '');
  if (pw.length < 6 || pw.length > 200) fail('الباسوورد لازم يكون 6 حروف أو أكثر');
  q('UPDATE users SET hash=?, reset=NULL WHERE id=?').run(await bcrypt.hash(pw, 10), u.id);
  q("DELETE FROM sessions WHERE kind='user' AND userId=?").run(u.id);
  startSession(res, 'user', u.id);
  return { user: userView(u) };
}));
app.post('/api/account/password', h(async req => {
  const u = needUser(req), lim = limit(req, 'pw');
  if (!(await bcrypt.compare(String(req.body.current || ''), u.hash))) { lim.bad(); fail('الباسوورد الحالي غلط'); }
  const pw = String(req.body.password || '');
  if (pw.length < 6 || pw.length > 200) fail('الباسوورد الجديد لازم يكون 6 حروف أو أكثر');
  q('UPDATE users SET hash=?, reset=NULL WHERE id=?').run(await bcrypt.hash(pw, 10), u.id);
  // يطلع من كل الأجهزة الثانية
  const t = sha(cookies(req).dq_sid || '');
  q("DELETE FROM sessions WHERE kind='user' AND userId=? AND token<>?").run(u.id, t);
}));
app.post('/api/account/email', h(async req => {
  const u = needUser(req), email = str(req.body.email, 120).toLowerCase();
  if (u.login.includes('@')) fail('حسابك مسجّل بالإيميل أصلاً');
  if (email && !isEmail(email)) fail('اكتب إيميل صحيح');
  const lim = limit(req, 'pw');
  if (!(await bcrypt.compare(String(req.body.password || ''), u.hash))) { lim.bad(); fail('الباسوورد غلط'); }
  q('UPDATE users SET email=? WHERE id=?').run(email, u.id);
  return { user: userView({ ...u, email }) };
}));

// ----- السلة -----
app.get('/api/cart', h(req => ({ items: JSON.parse(needUser(req).cart || '[]') })));
app.put('/api/cart', h(req => {
  const u = needUser(req);
  const items = (Array.isArray(req.body.items) ? req.body.items : []).slice(0, 50)
    .map(i => ({ pid: str(i.pid, 40), qty: Math.min(10, Math.max(1, Math.floor(Number(i.qty) || 1))) })).filter(i => i.pid);
  q('UPDATE users SET cart=? WHERE id=?').run(JSON.stringify(items), u.id);
}));

// ----- الطلبات -----
app.post('/api/orders', h(req => {
  const u = needUser(req), b = req.body;
  const open = q("SELECT COUNT(*) n FROM orders WHERE userId=? AND json_extract(data,'$.status') IN ('new','preparing','ready')").get(u.id).n;
  if (open >= 3) fail('عندك 3 طلبات بعدها مفتوحة. انتظر نجهزها، أو راسلنا بالواتساب');
  const lim = limit(req, 'order', 10, 60);
  const phone = normPhone(b.phone), name = str(b.name, 60), city = str(b.city, 40), address = str(b.address, 300), note = str(b.note, 300);
  if (!name) fail('اكتب الاسم');
  if (!phone) fail('اكتب رقم موبايل صحيح');
  if (!city || !address) fail('اكتب المحافظة والعنوان');
  return tx(() => {
    const lines = [];
    for (const it of (Array.isArray(b.items) ? b.items : []).slice(0, 50)) {
      const p = q('SELECT * FROM products WHERE id=?').get(str(it.pid, 40)); const qty = Math.min(10, Math.max(1, Math.floor(Number(it.qty) || 1)));
      if (!p) continue;
      if (p.quantity < qty) fail(p.quantity ? `من "${p.name}" باقي ${p.quantity} بس` : `"${p.name}" نفد من المخزن`);
      lines.push({ pid: p.id, name: p.name, price: p.price, qty, image: p.image });
    }
    if (!lines.length) fail('السلة فارغة');
    lines.forEach(l => q('UPDATE products SET quantity=quantity-? WHERE id=?').run(l.qty, l.pid));
    const no = (q('SELECT MAX(no) m FROM orders').get().m || 1000) + 1, now = Date.now();
    const o = {
      id: rid(), no, userId: u.id, createdAt: now, customer: u.name, login: u.login, items: lines,
      total: lines.reduce((s, l) => s + l.price * l.qty, 0), hasAsk: lines.some(l => !(l.price > 0)),
      name, phone, city, address, note, status: 'new', history: [{ status: 'new', at: now }],
    };
    const { id, userId, createdAt, ...data } = o;
    q('INSERT INTO orders(id,no,userId,data,createdAt) VALUES(?,?,?,?,?)').run(id, no, userId, JSON.stringify(data), createdAt);
    q("UPDATE users SET cart='[]' WHERE id=?").run(u.id);
    addNote(u.id, o, 'new');
    lim.bad();
    return o;
  });
}));
app.get('/api/orders', h(req => q('SELECT * FROM orders WHERE userId=? ORDER BY createdAt DESC').all(needUser(req).id).map(orderRow)));
app.get('/api/notes', h(req => q('SELECT id,userId,orderId,text,at,read FROM notes WHERE userId=? ORDER BY at DESC LIMIT 100').all(needUser(req).id).map(n => ({ ...n, read: !!n.read }))));
app.post('/api/notes/read', h(req => { const u = sessionUser(req); if (u) q('UPDATE notes SET read=1 WHERE userId=?').run(u.id); }));

// ----- لوحة التحكم -----
app.post('/api/login', h((req, res) => {
  const lim = limit(req, 'admin'), pw = String(req.body.password || '');
  const ok = pw.length === ADMIN_PASSWORD.length && crypto.timingSafeEqual(Buffer.from(pw), Buffer.from(ADMIN_PASSWORD));
  if (!ok) { lim.bad(); fail('كلمة السر غلط', 401); }
  lim.ok(); startSession(res, 'admin');
}));
app.post('/api/logout', h((req, res) => { endSession(req, res, 'admin'); }));
app.get('/api/admin/check', h(req => ({ ok: isAdmin(req) })));
app.get('/api/admin/products', h(req => { needAdmin(req); return q('SELECT * FROM products ORDER BY createdAt DESC').all().map(p => ({ ...p, stock: stockOf(p.quantity) })); }));

const upload = multer({
  storage: multer.diskStorage({
    destination: UP_DIR,
    filename: (req, f, cb) => cb(null, rid() + ({ 'image/png': '.png', 'image/webp': '.webp' }[f.mimetype] || '.jpg')),
  }),
  limits: { fileSize: 6 * 1024 * 1024, files: 1, fields: 20, fieldSize: 10000 },
  fileFilter: (req, f, cb) => cb(null, ['image/jpeg', 'image/png', 'image/webp'].includes(f.mimetype)),
});
const adminUpload = (req, res, next) => {
  if (!isAdmin(req)) return res.status(401).json({ error: 'لازم تدخل للوحة التحكم' });
  upload.single('image')(req, res, e => e ? res.status(400).json({ error: e.code === 'LIMIT_FILE_SIZE' ? 'الصورة كبيرة، لازم تكون أقل من 6 ميغا' : 'ما كدرنا نرفع الصورة' }) : next());
};
const productFields = b => {
  const f = { name: str(b.name, 120), price: Math.max(0, Math.floor(Number(b.price) || 0)), quantity: Math.max(0, Math.floor(Number(b.quantity) || 0)), category: str(b.category, 40), description: str(b.description, 500) };
  if (!f.name) fail('اكتب اسم المنتج');
  return f;
};
const dropUpload = img => { if (img && img.startsWith('uploads/')) fs.rm(path.join(UP_DIR, path.basename(img)), { force: true }, () => {}); };
app.post('/api/admin/products', adminUpload, h(req => {
  const f = productFields(req.body), id = 'p' + rid(), image = req.file ? 'uploads/' + req.file.filename : '';
  q('INSERT INTO products(id,name,price,quantity,category,description,image,createdAt) VALUES(?,?,?,?,?,?,?,?)').run(id, f.name, f.price, f.quantity, f.category, f.description, image, Date.now());
}));
app.put('/api/admin/products/:id', adminUpload, h(req => {
  const p = q('SELECT * FROM products WHERE id=?').get(req.params.id) || fail('المنتج مو موجود', 404);
  const f = productFields(req.body), image = req.file ? 'uploads/' + req.file.filename : p.image;
  q('UPDATE products SET name=?,price=?,quantity=?,category=?,description=?,image=? WHERE id=?').run(f.name, f.price, f.quantity, f.category, f.description, image, p.id);
  if (req.file) dropUpload(p.image);
}));
app.delete('/api/admin/products/:id', h(req => {
  needAdmin(req);
  const p = q('SELECT image FROM products WHERE id=?').get(req.params.id);
  q('DELETE FROM products WHERE id=?').run(req.params.id); if (p) dropUpload(p.image);
}));
app.patch('/api/admin/products/:id/quantity', h(req => {
  needAdmin(req);
  q('UPDATE products SET quantity=? WHERE id=?').run(Math.max(0, Math.floor(Number(req.body.quantity) || 0)), req.params.id);
  return q('SELECT * FROM products WHERE id=?').get(req.params.id) || fail('المنتج مو موجود', 404);
}));
app.get('/api/admin/orders', h(req => { needAdmin(req); return q('SELECT * FROM orders ORDER BY createdAt DESC LIMIT 1000').all().map(orderRow); }));
app.patch('/api/admin/orders/:id', h(req => {
  needAdmin(req);
  const status = String(req.body.status || '');
  if (!STATUS[status]) fail('حالة غلط');
  return tx(() => {
    const r = q('SELECT * FROM orders WHERE id=?').get(req.params.id) || fail('الطلب مو موجود', 404);
    const o = orderRow(r);
    if (o.status === status) return o;
    // الإلغاء يرجّع الكمية للمخزن، والتراجع عن الإلغاء ينقصها مرة ثانية
    if (status === 'cancelled') o.items.forEach(l => q('UPDATE products SET quantity=quantity+? WHERE id=?').run(l.qty, l.pid));
    if (o.status === 'cancelled') o.items.forEach(l => q('UPDATE products SET quantity=MAX(0,quantity-?) WHERE id=?').run(l.qty, l.pid));
    o.status = status; o.history.push({ status, at: Date.now() });
    const { id, no, userId, createdAt, ...data } = o;
    q('UPDATE orders SET data=? WHERE id=?').run(JSON.stringify(data), id);
    addNote(userId, o, status);
    return o;
  });
}));
app.use('/api', (req, res) => res.status(404).json({ error: 'مو موجود' }));

// ----- الملفات -----
app.use('/uploads', express.static(UP_DIR, { maxAge: '30d', immutable: true }));
app.use(express.static(path.join(ROOT, 'public'), {
  extensions: ['html'],
  setHeaders: (res, f) => res.set('Cache-Control', /\.(html|js|css)$/.test(f) ? 'no-cache' : 'public, max-age=604800'),
}));

const HOST = process.env.HOST || '127.0.0.1';
app.listen(PORT, HOST, () => console.log(`DASOOQA شغال على http://${HOST}:${PORT}`));
