import { DatabaseSync } from 'node:sqlite';
import bcrypt from 'bcryptjs';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DB_PATH = process.env.DB_FILE || path.join(__dirname, 'data.sqlite');
export const db = new DatabaseSync(DB_PATH);

db.exec(`
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  phone TEXT DEFAULT '',
  address TEXT DEFAULT '',
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'user',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS books (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  author TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'Boshqa',
  description TEXT DEFAULT '',
  price INTEGER NOT NULL,
  cost_price INTEGER NOT NULL DEFAULT 0,
  stock INTEGER NOT NULL DEFAULT 0,
  min_stock INTEGER NOT NULL DEFAULT 5,
  shelf TEXT DEFAULT '',
  isbn TEXT DEFAULT '',
  pages INTEGER DEFAULT 0,
  cover_a TEXT DEFAULT '#3b82c4',
  cover_b TEXT DEFAULT '#e5214f',
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id),
  status TEXT NOT NULL DEFAULT 'new',
  total INTEGER NOT NULL,
  address TEXT NOT NULL,
  phone TEXT NOT NULL,
  note TEXT DEFAULT '',
  payment TEXT NOT NULL DEFAULT 'cash',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS order_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  book_id INTEGER NOT NULL REFERENCES books(id),
  title TEXT NOT NULL,
  price INTEGER NOT NULL,
  qty INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS stock_movements (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  book_id INTEGER NOT NULL REFERENCES books(id) ON DELETE CASCADE,
  delta INTEGER NOT NULL,
  reason TEXT NOT NULL,
  note TEXT DEFAULT '',
  user_id INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
`);

// ---------- Yangi jadvallar va migratsiyalar ----------
db.exec(`
CREATE TABLE IF NOT EXISTS order_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  status TEXT NOT NULL,
  note TEXT DEFAULT '',
  user_id INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS expenses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'other',
  qty INTEGER NOT NULL DEFAULT 1,
  unit_price INTEGER NOT NULL DEFAULT 0,
  amount INTEGER NOT NULL,
  method TEXT NOT NULL DEFAULT 'cash',
  note TEXT DEFAULT '',
  spent_at TEXT NOT NULL DEFAULT (date('now')),
  user_id INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS production_runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  book_id INTEGER NOT NULL REFERENCES books(id),
  copies INTEGER NOT NULL,
  sheets_used INTEGER NOT NULL DEFAULT 0,
  paper_cost INTEGER NOT NULL DEFAULT 0,
  ink_cost INTEGER NOT NULL DEFAULT 0,
  unit_cost INTEGER NOT NULL DEFAULT 0,
  note TEXT DEFAULT '',
  user_id INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT);
CREATE INDEX IF NOT EXISTS idx_expenses_date ON expenses(spent_at);
CREATE INDEX IF NOT EXISTS idx_events_order ON order_events(order_id);
`);

function addColumn(table, col, def) {
  const has = db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === col);
  if (!has) db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${def}`);
}
addColumn('orders', 'courier_name', "TEXT DEFAULT ''");
addColumn('orders', 'courier_phone', "TEXT DEFAULT ''");
addColumn('orders', 'eta', "TEXT DEFAULT ''");
addColumn('orders', 'ready_on', "TEXT DEFAULT ''");
addColumn('orders', 'paid', 'INTEGER NOT NULL DEFAULT 0');
addColumn('orders', 'cancel_reason', "TEXT DEFAULT ''");
addColumn('orders', 'paid_at', 'TEXT');
// karta orqali to'lov: unpaid (to'lanmagan) -> checking (ustoz to'ladim dedi, admin tekshiradi) -> paid (tasdiqlandi)
addColumn('orders', 'pay_state', "TEXT NOT NULL DEFAULT 'unpaid'");
addColumn('orders', 'pay_receipt', "TEXT DEFAULT ''");   // chek rasmi (data URL)
addColumn('orders', 'pay_sender', "TEXT DEFAULT ''");    // ustoz yozgan: karta oxirgi 4 raqami yoki ism
addColumn('orders', 'pay_reported_at', 'TEXT');
addColumn('orders', 'pay_note', "TEXT DEFAULT ''");      // admin izohi (masalan, nega tasdiqlanmadi)
addColumn('production_runs', 'ink_bottles', 'REAL NOT NULL DEFAULT 0'); // sarflangan siyoh (idishcha)
addColumn('orders', 'refund_state', "TEXT NOT NULL DEFAULT ''"); // '' | pending (qaytarish kerak) | refunded (qaytarildi)
addColumn('orders', 'refund_amount', 'INTEGER NOT NULL DEFAULT 0');
addColumn('orders', 'refund_at', 'TEXT');
addColumn('orders', 'refund_note', "TEXT DEFAULT ''");
db.exec(`
CREATE TABLE IF NOT EXISTS teachers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  phone TEXT DEFAULT '',
  email TEXT DEFAULT '',
  branch TEXT DEFAULT '',
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS teacher_issues (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  teacher_id INTEGER NOT NULL REFERENCES teachers(id),
  book_id INTEGER NOT NULL REFERENCES books(id),
  title TEXT NOT NULL,
  qty INTEGER NOT NULL,
  price INTEGER NOT NULL,
  total INTEGER NOT NULL,
  issued_on TEXT NOT NULL DEFAULT (date('now')),
  paid INTEGER NOT NULL DEFAULT 0,
  paid_at TEXT,
  note TEXT DEFAULT '',
  user_id INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_tissues_date ON teacher_issues(issued_on);
CREATE TABLE IF NOT EXISTS teacher_orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  teacher_id INTEGER NOT NULL REFERENCES teachers(id),
  book_id INTEGER NOT NULL REFERENCES books(id),
  title TEXT NOT NULL,
  qty INTEGER NOT NULL CHECK(qty > 0),
  price INTEGER NOT NULL DEFAULT 0,
  total INTEGER NOT NULL DEFAULT 0,
  paid_amount INTEGER NOT NULL DEFAULT 0 CHECK(paid_amount >= 0),
  status TEXT NOT NULL DEFAULT 'new',
  ordered_on TEXT NOT NULL DEFAULT (date('now')),
  ready_on TEXT DEFAULT '',
  collected_on TEXT DEFAULT '',
  refund_state TEXT NOT NULL DEFAULT '',
  refund_amount INTEGER NOT NULL DEFAULT 0,
  note TEXT DEFAULT '',
  user_id INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_teacher_orders_date ON teacher_orders(ordered_on);
`);
addColumn('teachers', 'email', "TEXT DEFAULT ''");
addColumn('teachers', 'user_id', 'INTEGER'); // sayt akkaunti (ro'yxatdan o'tgan ustoz)
db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_teachers_user ON teachers(user_id) WHERE user_id IS NOT NULL');
addColumn('users', 'branch', "TEXT DEFAULT ''");
addColumn('order_items', 'cost', 'INTEGER NOT NULL DEFAULT 0'); // sotilgan paytdagi tannarx

// eski buyurtmalar uchun tarixning boshlang'ich yozuvi
db.exec(`INSERT INTO order_events (order_id, status, note, created_at)
  SELECT o.id, 'new', 'Buyurtma qabul qilindi', o.created_at FROM orders o
  WHERE NOT EXISTS (SELECT 1 FROM order_events e WHERE e.order_id = o.id)`);
// yetkazilgan buyurtmalar to'langan hisoblanadi
db.exec("UPDATE orders SET paid = 1 WHERE status = 'delivered' AND paid = 0");
db.exec('UPDATE orders SET paid_at = updated_at WHERE paid = 1 AND paid_at IS NULL');
db.exec("UPDATE orders SET pay_state = 'paid' WHERE paid = 1 AND pay_state != 'paid'");
// chiqim kategoriyalari faqat: siyoh va qog'oz
db.exec("UPDATE expenses SET category = 'ink' WHERE category = 'printer'");

// bir martalik: 10 tadan boshlang'ich (namunaviy) qoldiqni 0 ga tushirish
if (!db.prepare("SELECT 1 FROM meta WHERE key = 'seed_stock_reset'").get()) {
  const seeded = db.prepare(`SELECT b.id FROM books b
    WHERE (SELECT COUNT(*) FROM stock_movements m WHERE m.book_id = b.id) = 1
      AND EXISTS (SELECT 1 FROM stock_movements m WHERE m.book_id = b.id AND m.note = 'Boshlang''ich qoldiq')`).all();
  for (const { id } of seeded) {
    db.prepare('DELETE FROM stock_movements WHERE book_id = ?').run(id);
    db.prepare('UPDATE books SET stock = 0 WHERE id = ?').run(id);
  }
  db.prepare("INSERT INTO meta (key, value) VALUES ('seed_stock_reset', '1')").run();
}

export function tx(fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const r = fn();
    db.exec('COMMIT');
    return r;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

// ---------- Boshlang'ich ma'lumotlar ----------
const adminEmail = (process.env.ADMIN_EMAIL || 'admin@youngadults.uz').toLowerCase().trim();
const adminPass = process.env.ADMIN_PASSWORD;
if (adminPass) {
  // .env dagi parol har doim haqiqiy admin paroli bo'ladi
  const ex = db.prepare('SELECT id FROM users WHERE email = ?').get(adminEmail);
  if (ex) db.prepare("UPDATE users SET password_hash = ?, role = 'admin' WHERE id = ?").run(bcrypt.hashSync(adminPass, 10), ex.id);
  else db.prepare('INSERT INTO users (name, email, password_hash, role, phone) VALUES (?,?,?,?,?)').run('Administrator', adminEmail, bcrypt.hashSync(adminPass, 10), 'admin', '+998900000000');
} else if (!db.prepare('SELECT id FROM users WHERE role = ?').get('admin')) {
  const gen = crypto.randomBytes(9).toString('base64url');
  db.prepare('INSERT INTO users (name, email, password_hash, role, phone) VALUES (?,?,?,?,?)').run('Administrator', adminEmail, bcrypt.hashSync(gen, 10), 'admin', '+998900000000');
  console.log(`\nADMIN yaratildi: ${adminEmail} / ${gen}\nBu parolni yozib qo'ying yoki .env fayliga ADMIN_PASSWORD qo'shing.\n`);
}

// ---------- Sayt akkaunti = ustoz ----------
// Ro'yxatdan o'tgan HAR BIR odam (admindan boshqa) avtomatik ustozlar jadvaliga qo'shiladi.
// Jadvaldagi ustoz allaqachon qo'lda kiritilgan bo'lsa (email yoki telefon bir xil) — yangisi ochilmaydi, shu bilan bog'lanadi.
const digits = (v) => String(v || '').replace(/\D/g, '').slice(-9);
export function ensureTeacher(u, sync = false) {
  if (!u || u.role === 'admin') return;
  const linked = db.prepare('SELECT id FROM teachers WHERE user_id = ?').get(u.id);
  if (linked) {
    // sync=true: ustoz o'z profilini o'zgartirganda jadval ham yangilanadi
    if (sync) {
      db.prepare("UPDATE teachers SET name = ?, phone = ?, email = ?, branch = CASE WHEN ? != '' THEN ? ELSE branch END WHERE id = ?")
        .run(u.name, u.phone || '', u.email, u.branch || '', u.branch || '', linked.id);
    }
    return;
  }
  const email = String(u.email || '').toLowerCase();
  const phone = digits(u.phone);
  const match = db.prepare('SELECT id FROM teachers WHERE user_id IS NULL').all().find((t) => {
    const row = db.prepare('SELECT email, phone FROM teachers WHERE id = ?').get(t.id);
    return (email && String(row.email || '').toLowerCase() === email) || (phone.length === 9 && digits(row.phone) === phone);
  });
  if (match) {
    db.prepare('UPDATE teachers SET user_id = ?, active = 1 WHERE id = ?').run(u.id, match.id);
    return;
  }
  db.prepare('INSERT INTO teachers (name, phone, email, branch, user_id) VALUES (?,?,?,?,?)')
    .run(u.name, u.phone || '', u.email, u.branch || '', u.id);
}
// eski akkauntlar ham jadvalga tushsin (har ishga tushganda tekshiriladi, mavjudlarga tegmaydi)
for (const u of db.prepare("SELECT * FROM users WHERE role != 'admin'").all()) ensureTeacher(u);

// Token imzolash kaliti: .env da bo'lmasa, tasodifiy yaratilib bazada saqlanadi
export function getJwtSecret() {
  if (process.env.JWT_SECRET && process.env.JWT_SECRET.length >= 32) return process.env.JWT_SECRET;
  let row = db.prepare("SELECT value FROM meta WHERE key = 'jwt_secret'").get();
  if (!row) {
    const v = crypto.randomBytes(48).toString('hex');
    db.prepare("INSERT INTO meta (key, value) VALUES ('jwt_secret', ?)").run(v);
    row = { value: v };
  }
  return row.value;
}

// Kunlik zaxira nusxa (server/backups, oxirgi 14 kun)
// Bugungi nusxa har soatda yangilanadi, shuning uchun yangi akkauntlar ham zaxirada bo'ladi.
export function backupNow() {
  const dir = path.join(path.dirname(DB_PATH), 'backups'); // zaxira bazaning yonida turadi
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `data-${new Date().toISOString().slice(0, 10)}.sqlite`);
  const tmp = `${file}.tmp`;
  if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
  db.exec(`VACUUM INTO '${tmp.replace(/'/g, "''")}'`);
  fs.renameSync(tmp, file);
  const all = fs.readdirSync(dir).filter((f) => /^data-.*\.sqlite$/.test(f)).sort();
  for (const f of all.slice(0, Math.max(0, all.length - 14))) fs.unlinkSync(path.join(dir, f));
}
let backupTimer = null;
export function backupSoon() { // yangi akkaunt yaratilganda: 20 soniyadan keyin zaxira
  if (backupTimer) return;
  backupTimer = setTimeout(() => { backupTimer = null; try { backupNow(); } catch (e) { console.error('Zaxira xatosi:', e.message); } }, 20000);
  backupTimer.unref();
}
// Server to'xtaganda ma'lumotlar bitta faylga to'liq yoziladi (WAL tozalanadi)
export function closeDb() {
  try { db.exec('PRAGMA wal_checkpoint(TRUNCATE)'); } catch { /* yopilgan */ }
}

// ---------- Haqiqiy kitoblar ro'yxati ----------
// [nomi, kategoriya, narx, muallif/nashriyot]
const CATALOG = [
  ['Round Up Starter', 'Grammar', 35000, 'Round Up'],
  ['Round Up 2', 'Grammar', 45000, 'Round Up'],
  ['Round Up 3', 'Grammar', 55000, 'Round Up'],
  ['Band 9 Grammar', 'Grammar', 10000, 'Band 9'],
  ['Vocabulary 1 (kichik)', 'Vocabulary', 20000, ''],
  ['Vocabulary 1 (katta)', 'Vocabulary', 40000, ''],
  ['Vocabulary 2 (kichik)', 'Vocabulary', 35000, ''],
  ['Vocabulary 2 (katta)', 'Vocabulary', 65000, ''],
  ['Cambridge Vocabulary', 'Vocabulary', 40000, 'Cambridge'],
  ['Band 9 Vocabulary', 'Vocabulary', 10000, 'Band 9'],
  ['Destination B1 (kichik)', 'Destination', 30000, 'Destination'],
  ['Destination B1 (katta)', 'Destination', 55000, 'Destination'],
  ['Destination B2', 'Destination', 20000, 'Destination'],
  ['Destination C2', 'Destination', 10000, 'Destination'],
  ['Chiron Speaking', 'IELTS Speaking', 60000, 'Chiron'],
  ['Collins Speaking', 'IELTS Speaking', 20000, 'Collins'],
  ['Collins Listening (arzon nusxa)', 'IELTS Listening', 20000, 'Collins'],
  ['Collins Listening (sifatli nusxa)', 'IELTS Listening', 40000, 'Collins'],
  ['Listening Strategy', 'IELTS Listening', 30000, ''],
  ['Collins Reading (arzon nusxa)', 'IELTS Reading', 20000, 'Collins'],
  ['Collins Reading (sifatli nusxa)', 'IELTS Reading', 40000, 'Collins'],
  ['Collins Writing', 'IELTS Writing', 20000, 'Collins'],
  ['Write Right', 'IELTS Writing', 40000, ''],
  ['Band 9 Task 1', 'IELTS Writing', 10000, 'Band 9'],
  ['Academic Task 1', 'IELTS Writing', 25000, ''],
  ['Task 2 Structures', 'IELTS Writing', 10000, ''],
  ['Survive Overseas (arzon nusxa)', 'Umumiy ingliz tili', 20000, ''],
  ['Survive Overseas (sifatli nusxa)', 'Umumiy ingliz tili', 35000, ''],
];

const CAT_STYLE = {
  'Grammar': ['#3b82c4', '#1e3a5f', 'Ingliz tili grammatikasi bo\'yicha mashq va qoidalar to\'plami.'],
  'Vocabulary': ['#2fb37a', '#14604a', 'Lug\'at boyligini oshirish uchun so\'zlar va mashqlar.'],
  'Destination': ['#f5c518', '#c47f00', 'Destination seriyasi — grammatika va lug\'at darajalar bo\'yicha.'],
  'IELTS Speaking': ['#e5214f', '#7a1230', 'IELTS speaking qismiga tayyorgarlik uchun qo\'llanma.'],
  'IELTS Listening': ['#2f3e58', '#3b82c4', 'IELTS listening qismiga tayyorgarlik uchun qo\'llanma.'],
  'IELTS Reading': ['#3b82c4', '#2fb37a', 'IELTS reading qismiga tayyorgarlik uchun qo\'llanma.'],
  'IELTS Writing': ['#e5214f', '#f5c518', 'IELTS writing (Task 1 / Task 2) uchun qo\'llanma.'],
  'Umumiy ingliz tili': ['#2f3e58', '#e5214f', 'Chet elda yashash va o\'qish uchun ingliz tili.'],
};

function seedBooks() {
  const ins = db.prepare(`INSERT INTO books (title, author, category, description, price, cost_price, stock, shelf, pages, cover_a, cover_b, min_stock)
    VALUES (?,?,?,?,?,0,0,'',0,?,?,3)`);
  tx(() => {
    for (const [title, cat, price, author] of [...CATALOG].reverse()) {
      const [a, b, desc] = CAT_STYLE[cat];
      ins.run(title, author, cat, desc, price, a, b);
    }
  });
  console.log(`${CATALOG.length} ta kitob qo'shildi`);
}

// Eski namunaviy kitoblarni yashiramiz (buyurtma bo'lsa ham xavfsiz), yangi ro'yxatni qo'shamiz
const DEMO = ["O'tkan kunlar", 'Mehrobdan chayon', 'Sariq devni minib', 'Atomic Habits', "Boy ota, kambag'al ota", 'Alkimyogar', 'Shaytanat', 'Ikki eshik orasi', 'Deep Work', 'Python asoslari', 'Kichkina shahzoda', 'Zero to One'];
db.prepare(`UPDATE books SET active = 0 WHERE title IN (${DEMO.map(() => '?').join(',')})`).run(...DEMO);
if (db.prepare("SELECT COUNT(*) c FROM books WHERE active = 1 AND title = 'Round Up Starter'").get().c === 0) seedBooks();
