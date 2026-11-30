import express from 'express';
import cors from 'cors';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { Server } from 'socket.io';
import { db, tx, getJwtSecret, backupNow, backupSoon, closeDb, ensureTeacher } from './db.js';
import * as notify from './notify.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 4000;
const JWT_SECRET = getJwtSecret();
const STATUSES = ['new', 'confirmed', 'packing', 'shipping', 'delivered', 'cancelled'];
const FLOW = ['new', 'confirmed', 'packing', 'shipping', 'delivered']; // ketma-ketlik
const STATUS_NOTE = {
  new: 'Buyurtma qabul qilindi',
  confirmed: 'Buyurtma tasdiqlandi',
  packing: 'Kitoblar yig\'ilmoqda',
  shipping: 'Filialga yetkazildi — olib ketishingiz mumkin',
  delivered: 'Ustozga yetkazildi',
  cancelled: 'Buyurtma bekor qilindi',
};
const EXPENSE_CATS = ['ink', 'paper'];
// faqat shu 3 ta filialga yetkaziladi (kuryer yo'q)
const BRANCHES = ["IELTS Campus (Hokimiyat oldi)", "Grammar Campus (Istiqlol oldi)", "Branch (Yangi O'zbekiston)"]; // faqat siyoh va A4 qog'oz

const app = express();
// Faqat ruxsat etilgan saytlardan so'rov (CORS_ORIGIN=https://sayt.uz,https://...)
const ORIGINS = (process.env.CORS_ORIGIN || '').split(',').map((x) => x.trim()).filter(Boolean);
const corsOpt = { origin: ORIGINS.length ? ORIGINS : false };
app.set('trust proxy', 1);
app.use(cors(corsOpt));
app.use(express.json({ limit: '4mb' })); // chek rasmi uchun

const server = http.createServer(app);
const io = new Server(server, { cors: corsOpt });

// ---------- yordamchilar ----------
const sign = (u) => jwt.sign({ id: u.id, role: u.role }, JWT_SECRET, { expiresIn: '90d' }); // ustoz qayta-qayta parol kiritmasin
const publicUser = (u) => ({ id: u.id, name: u.name, email: u.email, phone: u.phone, address: u.address, branch: u.branch || '', role: u.role, created_at: u.created_at });
const fail = (res, code, msg) => res.status(code).json({ error: msg });
const validDateOnly = (value) => {
  const date = String(value || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const parsed = new Date(`${date}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
};

function auth(required = true) {
  return (req, res, next) => {
    const h = req.headers.authorization || '';
    const token = h.startsWith('Bearer ') ? h.slice(7) : null;
    if (!token) return required ? fail(res, 401, 'Tizimga kiring') : next();
    try {
      const p = jwt.verify(token, JWT_SECRET);
      const u = db.prepare('SELECT * FROM users WHERE id = ?').get(p.id);
      if (!u) return fail(res, 401, 'Foydalanuvchi topilmadi');
      req.user = u;
      next();
    } catch {
      fail(res, 401, 'Sessiya tugagan, qayta kiring');
    }
  };
}
const adminOnly = (req, res, next) => (req.user?.role === 'admin' ? next() : fail(res, 403, 'Faqat admin uchun'));

// ustozga ko'rinadigan kitob (ombor ma'lumotlarisiz)
const publicBook = (b) => ({
  id: b.id, title: b.title, author: b.author, category: b.category, description: b.description,
  price: b.price, pages: b.pages, cover_a: b.cover_a, cover_b: b.cover_b,
  inStock: true, stock: 999, // buyurtma asosida chop etiladi — kitob hech qachon tugamaydi
});

function orderWithItems(o) {
  const items = db.prepare('SELECT book_id, title, price, qty FROM order_items WHERE order_id = ?').all(o.id);
  const user = db.prepare('SELECT id, name, email, phone FROM users WHERE id = ?').get(o.user_id);
  const events = db.prepare('SELECT status, note, created_at FROM order_events WHERE order_id = ? ORDER BY id').all(o.id);
  const { pay_receipt: receipt, ...rest } = o;
  return { ...rest, has_receipt: !!receipt, items, user, events };
}

// ---------- karta rekvizitlari (sozlamalar) ----------
const getMeta = (k, d = '') => db.prepare('SELECT value FROM meta WHERE key = ?').get(k)?.value ?? d;
const setMeta = (k, v) => db.prepare('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(k, String(v));
function cardInfo() {
  const number = getMeta('pay_card_number').replace(/\D/g, '');
  return {
    enabled: getMeta('pay_card_enabled', '1') === '1' && number.length >= 12,
    number,
    holder: getMeta('pay_card_holder'),
    bank: getMeta('pay_card_bank'),
    note: getMeta('pay_card_note'),
  };
}

function emitBooks() { io.emit('books:changed'); }
function emitLowStock(bookId) {
  const b = db.prepare('SELECT id, title, stock, min_stock FROM books WHERE id = ?').get(bookId);
  if (false && b) { // kitoblar cheklanmagan — ogohlantirish kerak emas
    io.to('admins').emit('stock:low', { id: b.id, title: b.title, stock: b.stock });
    notify.lowStock(b);
  }
}

// ---------- socket ----------
io.use((socket, next) => {
  try {
    const p = jwt.verify(socket.handshake.auth?.token || '', JWT_SECRET);
    const u = db.prepare('SELECT id, role FROM users WHERE id = ?').get(p.id);
    if (u) socket.data.user = u;
  } catch { /* mehmon */ }
  next();
});
io.on('connection', (socket) => {
  const u = socket.data.user;
  if (u) {
    socket.join(`user:${u.id}`);
    if (u.role === 'admin') socket.join('admins');
  }
});

// ---------- urinishlarni cheklash ----------
const hits = new Map();
function limit(max, windowMs) {
  return (req, res, next) => {
    const key = `${req.path}|${req.ip}`;
    const now = Date.now();
    const arr = (hits.get(key) || []).filter((t) => now - t < windowMs);
    if (arr.length >= max) return fail(res, 429, 'Juda ko\'p urinish. Birozdan keyin qayta urinib ko\'ring');
    arr.push(now); hits.set(key, arr); next();
  };
}
setInterval(() => { const now = Date.now(); for (const [k, a] of hits) if (a.every((t) => now - t > 3600000)) hits.delete(k); }, 600000).unref();

// ---------- AUTH ----------
app.post('/api/auth/register', limit(5, 60 * 60 * 1000), (req, res) => {
  const { name, email, password, phone = '', branch = '' } = req.body || {};
  if (!name?.trim() || !email?.trim() || !password) return fail(res, 400, 'Ism, email va parol majburiy');
  if (!/^\S+@\S+\.\S+$/.test(email.trim())) return fail(res, 400, 'Email noto\'g\'ri');
  if (password.length < 6) return fail(res, 400, 'Parol kamida 6 belgi bo\'lsin');
  const mobile = notify.normalizePhone(phone);
  if (!mobile) return fail(res, 400, 'Telefon raqamni to\'g\'ri yozing. Masalan: +998 90 123 45 67');
  if (branch && !BRANCHES.includes(branch)) return fail(res, 400, 'Filial noto\'g\'ri tanlangan');
  const mail = email.toLowerCase().trim();
  if (db.prepare('SELECT id FROM users WHERE email = ?').get(mail)) return fail(res, 409, 'Bu email allaqachon ro\'yxatdan o\'tgan. «Kirish» tugmasini bosing');
  // akkaunt va ustoz yozuvi birga yaratiladi — biri bo'lib biri bo'lmay qolmaydi
  const id = tx(() => {
    const r = db.prepare('INSERT INTO users (name, email, phone, password_hash, branch) VALUES (?,?,?,?,?)')
      .run(name.trim(), mail, `+${mobile}`, bcrypt.hashSync(password, 10), branch);
    const uid = Number(r.lastInsertRowid);
    ensureTeacher(db.prepare('SELECT * FROM users WHERE id = ?').get(uid));
    return uid;
  });
  const u = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  backupSoon();
  io.to('admins').emit('users:new', { id: u.id, name: u.name });
  res.json({ token: sign(u), user: publicUser(u) });
});

app.post('/api/auth/login', limit(10, 15 * 60 * 1000), (req, res) => {
  const { email = '', password = '' } = req.body || {};
  const u = db.prepare('SELECT * FROM users WHERE email = ?').get(email.toLowerCase().trim());
  if (!u || !bcrypt.compareSync(password, u.password_hash)) return fail(res, 401, 'Email yoki parol noto\'g\'ri');
  try { ensureTeacher(u); } catch (e) { console.warn('Ustoz yozuvi:', e.message); } // kirgan har bir odam ustozlar jadvalida bo'lsin
  res.json({ token: sign(u), user: publicUser(u) });
});

app.get('/api/me', auth(), (req, res) => res.json(publicUser(req.user)));

app.put('/api/me', auth(), (req, res) => {
  const { name, phone, address, branch = '' } = req.body || {};
  if (!name?.trim()) return fail(res, 400, 'Ism bo\'sh bo\'lmasin');
  let tel = req.user.phone;
  if (req.user.role === 'admin') tel = phone || '';
  else {
    const mobile = notify.normalizePhone(phone);
    if (!mobile) return fail(res, 400, 'Telefon raqamni to\'g\'ri yozing. Masalan: +998 90 123 45 67');
    tel = `+${mobile}`;
  }
  if (branch && !BRANCHES.includes(branch)) return fail(res, 400, 'Filial noto\'g\'ri tanlangan');
  db.prepare('UPDATE users SET name = ?, phone = ?, address = ?, branch = ? WHERE id = ?').run(name.trim(), tel, address || '', branch, req.user.id);
  const u = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  ensureTeacher(u, true);
  res.json(publicUser(u));
});

app.put('/api/me/password', auth(), limit(10, 15 * 60 * 1000), (req, res) => {
  const { current, next } = req.body || {};
  if (!bcrypt.compareSync(current || '', req.user.password_hash)) return fail(res, 400, 'Joriy parol noto\'g\'ri');
  if (!next || next.length < 6) return fail(res, 400, 'Yangi parol kamida 6 belgi bo\'lsin');
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(bcrypt.hashSync(next, 10), req.user.id);
  res.json({ ok: true });
});

// ---------- KITOBLAR (ommaviy) ----------
app.get('/api/books', (req, res) => {
  const { q = '', category = '' } = req.query;
  let sql = 'SELECT * FROM books WHERE active = 1';
  const args = [];
  if (q) { sql += ' AND (title LIKE ? OR author LIKE ?)'; args.push(`%${q}%`, `%${q}%`); }
  if (category) { sql += ' AND category = ?'; args.push(category); }
  sql += ' ORDER BY id DESC';
  res.json(db.prepare(sql).all(...args).map(publicBook));
});

app.get('/api/categories', (_req, res) => {
  res.json(db.prepare('SELECT DISTINCT category FROM books WHERE active = 1 ORDER BY category').all().map((r) => r.category));
});

app.get('/api/books/:id', (req, res) => {
  const b = db.prepare('SELECT * FROM books WHERE id = ? AND active = 1').get(req.params.id);
  if (!b) return fail(res, 404, 'Kitob topilmadi');
  res.json(publicBook(b));
});

// ---------- BUYURTMALAR (ustoz) ----------
app.post('/api/orders', auth(), (req, res) => {
  const { items, address, phone, note = '', payment = 'cash' } = req.body || {};
  if (!Array.isArray(items) || items.length === 0) return fail(res, 400, 'Savat bo\'sh');
  if (!BRANCHES.includes(address)) return fail(res, 400, 'Qaysi filialdan olishingizni tanlang');
  if (!phone?.trim()) return fail(res, 400, 'Telefon raqamini yozing');
  if (payment === 'card' && !cardInfo().enabled) return fail(res, 400, 'Karta orqali to\'lov hozircha mavjud emas. Naqd to\'lovni tanlang');

  try {
    const order = tx(() => {
      let total = 0;
      const lines = [];
      for (const it of items) {
        const qty = Math.floor(Number(it.qty));
        if (!qty || qty < 1) throw new Error('Miqdor noto\'g\'ri');
        const b = db.prepare('SELECT * FROM books WHERE id = ? AND active = 1').get(it.bookId);
        if (!b) throw new Error('Kitob topilmadi');
        total += b.price * qty;
        lines.push({ b, qty });
      }
      const r = db.prepare('INSERT INTO orders (user_id, total, address, phone, note, payment) VALUES (?,?,?,?,?,?)')
        .run(req.user.id, total, address.trim(), phone.trim(), note, payment === 'card' ? 'card' : 'cash');
      const oid = Number(r.lastInsertRowid);
      for (const { b, qty } of lines) {
        db.prepare('INSERT INTO order_items (order_id, book_id, title, price, qty, cost) VALUES (?,?,?,?,?,?)').run(oid, b.id, b.title, b.price, qty, b.cost_price);
        db.prepare('UPDATE books SET stock = stock - ? WHERE id = ?').run(qty, b.id);
        db.prepare('INSERT INTO stock_movements (book_id, delta, reason, note, user_id) VALUES (?,?,?,?,?)')
          .run(b.id, -qty, 'order', `Buyurtma #${oid}`, req.user.id);
      }
      db.prepare('INSERT INTO order_events (order_id, status, note, user_id) VALUES (?,?,?,?)').run(oid, 'new', STATUS_NOTE.new, req.user.id);
      return { id: oid, ids: lines.map((l) => l.b.id) };
    });
    const full = orderWithItems(db.prepare('SELECT * FROM orders WHERE id = ?').get(order.id));
    io.to('admins').emit('orders:new', full);
    notify.newOrder(full);
    io.to(`user:${req.user.id}`).emit('orders:changed');
    emitBooks();
    order.ids.forEach(emitLowStock);
    res.json(full);
  } catch (e) {
    fail(res, 400, e.message);
  }
});

// ustozga: to'lov uchun karta ma'lumotlari
app.get('/api/branches', (_req, res) => res.json(BRANCHES));
app.get('/api/payment-info', auth(), (_req, res) => res.json(cardInfo()));

app.get('/api/orders/my', auth(), (req, res) => {
  const rows = db.prepare('SELECT * FROM orders WHERE user_id = ? ORDER BY id DESC').all(req.user.id);
  res.json(rows.map(orderWithItems));
});

const RECEIPT_RE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;

// ustoz: "To'lov qildim" — chek rasmi (ixtiyoriy) va izoh bilan
app.post('/api/orders/:id/pay-report', auth(), limit(20, 60 * 60 * 1000), (req, res) => {
  const o = db.prepare('SELECT * FROM orders WHERE id = ?').get(req.params.id);
  if (!o || o.user_id !== req.user.id) return fail(res, 404, 'Buyurtma topilmadi');
  if (o.payment !== 'card') return fail(res, 400, 'Bu buyurtma naqd to\'lov bilan');
  if (o.status === 'cancelled') return fail(res, 400, 'Buyurtma bekor qilingan');
  if (o.paid) return fail(res, 400, 'To\'lov allaqachon tasdiqlangan');
  const sender = String(req.body?.sender || '').trim().slice(0, 80);
  const receipt = String(req.body?.receipt || '');
  if (receipt && (receipt.length > 3_000_000 || !RECEIPT_RE.test(receipt))) return fail(res, 400, 'Chek rasmi noto\'g\'ri yoki juda katta. Boshqa rasm tanlang');
  tx(() => {
    db.prepare("UPDATE orders SET pay_state = 'checking', pay_sender = ?, pay_receipt = ?, pay_reported_at = datetime('now'), pay_note = '' WHERE id = ?")
      .run(sender, receipt || o.pay_receipt || '', o.id);
    db.prepare('INSERT INTO order_events (order_id, status, note, user_id) VALUES (?,?,?,?)')
      .run(o.id, o.status, 'Ustoz to\'lov qilganini bildirdi — tekshirilmoqda', req.user.id);
  });
  const full = notifyOrder(o.id);
  io.to('admins').emit('payments:new', { id: o.id, name: full.user?.name });
  notify.paymentReported(full);
  res.json(full);
});

app.get('/api/orders/:id/receipt', auth(), (req, res) => {
  const o = db.prepare('SELECT user_id, pay_receipt FROM orders WHERE id = ?').get(req.params.id);
  if (!o || (o.user_id !== req.user.id && req.user.role !== 'admin')) return fail(res, 404, 'Topilmadi');
  res.json({ receipt: o.pay_receipt || '' });
});

function cancelOrder(orderId, byUserId, reason = '') {
  return tx(() => {
    const o = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
    if (!o) throw new Error('Buyurtma topilmadi');
    if (o.status === 'cancelled') throw new Error('Allaqachon bekor qilingan');
    if (o.status === 'delivered') throw new Error('Yetkazilgan buyurtmani bekor qilib bo\'lmaydi');
    for (const it of db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(orderId)) {
      db.prepare('UPDATE books SET stock = stock + ? WHERE id = ?').run(it.qty, it.book_id);
      db.prepare('INSERT INTO stock_movements (book_id, delta, reason, note, user_id) VALUES (?,?,?,?,?)')
        .run(it.book_id, it.qty, 'cancel', `Buyurtma #${orderId} bekor qilindi`, byUserId);
    }
    // pul olingan (yoki ustoz to'ladim degan) bo'lsa — qaytarish navbatiga qo'yiladi
    const needRefund = o.paid || o.pay_state === 'paid' || o.pay_state === 'checking';
    db.prepare("UPDATE orders SET status = 'cancelled', cancel_reason = ?, paid = 0, refund_state = ?, refund_amount = ?, updated_at = datetime('now') WHERE id = ?")
      .run(reason, needRefund ? 'pending' : '', needRefund ? o.total : 0, orderId);
    db.prepare('INSERT INTO order_events (order_id, status, note, user_id) VALUES (?,?,?,?)')
      .run(orderId, 'cancelled', (reason ? `${STATUS_NOTE.cancelled}: ${reason}` : STATUS_NOTE.cancelled) + (needRefund ? ' — pul qaytariladi' : ''), byUserId);
    return o;
  });
}

function notifyOrder(orderId, by = null, options = {}) {
  const full = orderWithItems(db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId));
  io.to('admins').emit('orders:updated', full);
  io.to(`user:${full.user_id}`).emit('orders:updated', full);
  emitBooks();
  if (by) notify.orderStatus(full, by, options);
  return full;
}

app.post('/api/orders/:id/cancel', auth(), (req, res) => {
  const o = db.prepare('SELECT * FROM orders WHERE id = ?').get(req.params.id);
  if (!o || o.user_id !== req.user.id) return fail(res, 404, 'Buyurtma topilmadi');
  if (!['new', 'confirmed'].includes(o.status)) return fail(res, 400, 'Kitoblar tayyorlanib bo\'lgan — bekor qilish uchun biz bilan bog\'laning');
  const why = String(req.body?.reason || '').trim().slice(0, 200);
  try { cancelOrder(o.id, req.user.id, why ? `Ustoz bekor qildi (${why})` : 'Ustoz bekor qildi'); res.json(notifyOrder(o.id, 'customer')); } catch (e) { fail(res, 400, e.message); }
});

// ---------- ADMIN ----------
const admin = express.Router();
admin.use(auth(), adminOnly);

admin.get('/stats', (_req, res) => {
  const one = (sql, ...a) => db.prepare(sql).get(...a);
  const PAID = "status != 'cancelled' AND paid = 1";
  const revenue = one(`SELECT COALESCE(SUM(total),0) v FROM orders WHERE ${PAID}`).v; // haqiqatda tushgan pul
  const pending = one("SELECT COALESCE(SUM(total),0) v FROM orders WHERE status != 'cancelled' AND paid = 0").v; // hali olinmagan
  const expenses = one('SELECT COALESCE(SUM(amount),0) v FROM expenses').v;
  const orders = one('SELECT COUNT(*) v FROM orders').v;
  const newOrders = one("SELECT COUNT(*) v FROM orders WHERE status = 'new'").v;
  const checking = one("SELECT COUNT(*) v FROM orders WHERE pay_state = 'checking' AND status != 'cancelled'").v;
  const users = one("SELECT COUNT(*) v FROM users WHERE role = 'user'").v;
  const books = one('SELECT COUNT(*) v FROM books WHERE active = 1').v;
  const stockUnits = one('SELECT COALESCE(SUM(stock),0) v FROM books WHERE active = 1').v;
  const stockValue = one('SELECT COALESCE(SUM(stock*cost_price),0) v FROM books WHERE active = 1').v;
  const produced = one("SELECT COALESCE(SUM(copies),0) v FROM production_runs").v;
  const low = one('SELECT COUNT(*) v FROM books WHERE active = 1 AND stock <= min_stock').v;
  const byStatus = db.prepare('SELECT status, COUNT(*) c FROM orders GROUP BY status').all();
  const daily = db.prepare(`SELECT date(created_at) d, COUNT(*) c, COALESCE(SUM(total),0) s FROM orders
    WHERE status != 'cancelled' AND created_at >= date('now','-6 days') GROUP BY d ORDER BY d`).all();
  const top = db.prepare(`SELECT oi.title, SUM(oi.qty) qty FROM order_items oi JOIN orders o ON o.id = oi.order_id
    WHERE o.status != 'cancelled' GROUP BY oi.book_id ORDER BY qty DESC LIMIT 5`).all();
  const months = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - i);
    months.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  }
  const monthly = months.map((m) => {
    const rev = one(`SELECT COALESCE(SUM(total),0) v FROM orders WHERE ${PAID} AND strftime('%Y-%m', paid_at) = ?`, m).v;
    const ex = one("SELECT COALESCE(SUM(amount),0) v FROM expenses WHERE strftime('%Y-%m', spent_at) = ?", m).v;
    return { month: m, revenue: rev, expenses: ex, profit: rev - ex };
  });
  const expByCat = db.prepare("SELECT category, SUM(amount) s FROM expenses WHERE strftime('%Y-%m', spent_at) = strftime('%Y-%m','now') GROUP BY category ORDER BY s DESC").all();
  const mat = materials();
  res.json({ revenue, pending, expenses, profit: revenue - expenses, orders, newOrders, checking, users, books, stockUnits, stockValue, produced, low, byStatus, daily, top, monthly, expByCat, materials: mat });
});

// xomashyo hisobi: qog'oz (varaq) va siyoh
function materials() {
  const one = (sql) => db.prepare(sql).get();
  const paper = one("SELECT COALESCE(SUM(qty),0) sheets, COALESCE(SUM(amount),0) cost FROM expenses WHERE category = 'paper'");
  const ink = one("SELECT COALESCE(SUM(qty),0) bottles, COALESCE(SUM(amount),0) cost FROM expenses WHERE category = 'ink'");
  const run = one('SELECT COALESCE(SUM(sheets_used),0) sheets, COALESCE(SUM(copies),0) copies, COALESCE(SUM(ink_bottles),0) bottles FROM production_runs');
  return {
    paperBought: paper.sheets, paperCost: paper.cost, paperUsed: run.sheets, paperLeft: paper.sheets - run.sheets,
    paperPerSheet: paper.sheets ? paper.cost / paper.sheets : 0,
    // siyoh: idishcha hisobida (1 blok = 20 idishcha)
    inkBought: ink.bottles, inkCost: ink.cost, inkUsed: run.bottles, inkLeft: ink.bottles - run.bottles,
    inkPerBottle: ink.bottles ? ink.cost / ink.bottles : 0,
    inkBottlesPerSheet: run.sheets ? run.bottles / run.sheets : 0,
    inkPerSheet: run.sheets ? (run.bottles * (ink.bottles ? ink.cost / ink.bottles : 0)) / run.sheets : 0,
    copies: run.copies,
  };
}

// kitoblar CRUD
function bookBody(b) {
  const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Math.max(0, Math.floor(Number(v))) : d);
  return {
    title: String(b.title || '').trim(), author: String(b.author || '').trim(),
    category: String(b.category || 'Boshqa').trim() || 'Boshqa', description: String(b.description || ''),
    price: num(b.price), cost_price: num(b.cost_price), stock: num(b.stock), min_stock: num(b.min_stock, 5),
    shelf: String(b.shelf || ''), isbn: String(b.isbn || ''), pages: num(b.pages),
    cover_a: b.cover_a || '#3b82c4', cover_b: b.cover_b || '#e5214f',
  };
}

admin.get('/books', (_req, res) => {
  const rows = db.prepare(`SELECT b.*, COALESCE((SELECT SUM(oi.qty) FROM order_items oi JOIN orders o ON o.id = oi.order_id
    WHERE oi.book_id = b.id AND o.status != 'cancelled'),0) sold FROM books b WHERE active = 1 ORDER BY id DESC`).all();
  res.json(rows);
});

admin.post('/books', (req, res) => {
  const b = bookBody(req.body || {});
  if (!b.title || !b.price) return fail(res, 400, 'Nomi va narx majburiy');
  const r = db.prepare(`INSERT INTO books (title, author, category, description, price, cost_price, stock, min_stock, shelf, isbn, pages, cover_a, cover_b)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(b.title, b.author, b.category, b.description, b.price, b.cost_price, b.stock, b.min_stock, b.shelf, b.isbn, b.pages, b.cover_a, b.cover_b);
  const id = Number(r.lastInsertRowid);
  if (b.stock > 0) db.prepare('INSERT INTO stock_movements (book_id, delta, reason, note, user_id) VALUES (?,?,?,?,?)').run(id, b.stock, 'restock', 'Yangi kitob', req.user.id);
  emitBooks();
  res.json(db.prepare('SELECT * FROM books WHERE id = ?').get(id));
});

admin.put('/books/:id', (req, res) => {
  const old = db.prepare('SELECT * FROM books WHERE id = ?').get(req.params.id);
  if (!old) return fail(res, 404, 'Kitob topilmadi');
  const b = bookBody({ ...old, ...req.body });
  if (!b.title || !b.price) return fail(res, 400, 'Nomi va narx majburiy');
  db.prepare(`UPDATE books SET title=?, author=?, category=?, description=?, price=?, cost_price=?, min_stock=?, shelf=?, isbn=?, pages=?, cover_a=?, cover_b=? WHERE id=?`)
    .run(b.title, b.author, b.category, b.description, b.price, b.cost_price, b.min_stock, b.shelf, b.isbn, b.pages, b.cover_a, b.cover_b, old.id);
  // qoldiq o'zgargan bo'lsa — harakat sifatida yozamiz
  if (req.body.stock !== undefined && b.stock !== old.stock) {
    db.prepare('UPDATE books SET stock = ? WHERE id = ?').run(b.stock, old.id);
    db.prepare('INSERT INTO stock_movements (book_id, delta, reason, note, user_id) VALUES (?,?,?,?,?)')
      .run(old.id, b.stock - old.stock, 'adjust', 'Qo\'lda tuzatildi', req.user.id);
  }
  emitBooks();
  emitLowStock(old.id);
  res.json(db.prepare('SELECT * FROM books WHERE id = ?').get(old.id));
});

admin.delete('/books/:id', (req, res) => {
  db.prepare('UPDATE books SET active = 0 WHERE id = ?').run(req.params.id);
  emitBooks();
  res.json({ ok: true });
});

// ombor
admin.get('/warehouse', (_req, res) => {
  const items = db.prepare(`SELECT b.id, b.title, b.author, b.category, b.stock, b.min_stock, b.shelf, b.isbn, b.price, b.cost_price, b.cover_a, b.cover_b,
    COALESCE((SELECT SUM(oi.qty) FROM order_items oi JOIN orders o ON o.id = oi.order_id WHERE oi.book_id = b.id AND o.status != 'cancelled'),0) sold
    FROM books b WHERE b.active = 1 ORDER BY b.stock ASC, b.title`).all();
  const movements = db.prepare(`SELECT m.*, b.title FROM stock_movements m JOIN books b ON b.id = m.book_id ORDER BY m.id DESC LIMIT 60`).all();
  res.json({ items, movements });
});

admin.post('/warehouse/:id/adjust', (req, res) => {
  const delta = Math.trunc(Number(req.body?.delta));
  const note = String(req.body?.note || '');
  if (!delta) return fail(res, 400, 'Miqdorni kiriting (0 bo\'lmasin)');
  try {
    tx(() => {
      const b = db.prepare('SELECT * FROM books WHERE id = ?').get(req.params.id);
      if (!b) throw new Error('Kitob topilmadi');
      if (b.stock + delta < 0) throw new Error('Qoldiq manfiy bo\'lishi mumkin emas');
      db.prepare('UPDATE books SET stock = stock + ? WHERE id = ?').run(delta, b.id);
      db.prepare('INSERT INTO stock_movements (book_id, delta, reason, note, user_id) VALUES (?,?,?,?,?)')
        .run(b.id, delta, delta > 0 ? 'restock' : 'writeoff', note, req.user.id);
    });
    emitBooks();
    emitLowStock(Number(req.params.id));
    io.to('admins').emit('warehouse:changed');
    res.json({ ok: true });
  } catch (e) { fail(res, 400, e.message); }
});

// buyurtmalar
admin.get('/orders', (req, res) => {
  const { status } = req.query;
  const rows = status
    ? db.prepare('SELECT * FROM orders WHERE status = ? ORDER BY id DESC').all(status)
    : db.prepare('SELECT * FROM orders ORDER BY id DESC').all();
  res.json(rows.map(orderWithItems));
});

admin.patch('/orders/:id/status', (req, res) => {
  const { status, courier_name = '', courier_phone = '', eta = '', ready_on = '', note = '' } = req.body || {};
  if (!STATUSES.includes(status)) return fail(res, 400, 'Status noto\'g\'ri');
  const o = db.prepare('SELECT * FROM orders WHERE id = ?').get(req.params.id);
  if (!o) return fail(res, 404, 'Buyurtma topilmadi');
  const readyDate = String(ready_on || o.ready_on || '').trim();
  if (status === 'confirmed' && !validDateOnly(readyDate)) return fail(res, 400, 'Qabul qilishdan oldin tayyor bo\'lish sanasini kiriting');
  if (status === 'confirmed' && readyDate < String(o.created_at).slice(0, 10)) return fail(res, 400, 'Tayyor bo\'lish sanasi buyurtma sanasidan oldin bo\'lmasin');
  if (o.status === status) {
    if (status !== 'confirmed' || readyDate === o.ready_on) return res.json(orderWithItems(o));
    db.prepare("UPDATE orders SET ready_on = ?, updated_at = datetime('now') WHERE id = ?").run(readyDate, o.id);
    db.prepare('INSERT INTO order_events (order_id, status, note, user_id) VALUES (?,?,?,?)')
      .run(o.id, status, `Tayyor bo'lish sanasi yangilandi: ${readyDate}`, req.user.id);
    return res.json(notifyOrder(o.id, 'admin', { sms: false }));
  }
  if (o.status === 'cancelled') return fail(res, 400, 'Bekor qilingan buyurtmani tiklab bo\'lmaydi');
  if (o.status === 'delivered') return fail(res, 400, 'Yetkazilgan buyurtma holatini o\'zgartirib bo\'lmaydi');
  try {
    if (status === 'cancelled') {
      cancelOrder(o.id, req.user.id, String(note).trim());
    } else {
      const from = FLOW.indexOf(o.status);
      const to = FLOW.indexOf(status);
      if (to < from - 1) return fail(res, 400, 'Holatni faqat bir qadam ortga qaytarish mumkin');
      tx(() => {
        if (status === 'confirmed') {
          db.prepare("UPDATE orders SET ready_on = ? WHERE id = ?").run(readyDate, o.id);
        }
        if (status === 'shipping') {
          db.prepare("UPDATE orders SET courier_name = ?, courier_phone = ?, eta = ? WHERE id = ?")
            .run(String(courier_name).trim(), String(courier_phone).trim(), String(eta).trim(), o.id);
        }
        // yetkazilganda to'lov olingan hisoblanadi (naqd — kuryerda; karta — oldindan)
        const paid = status === 'delivered' ? 1 : o.paid;
        db.prepare("UPDATE orders SET status = ?, paid = ?, pay_state = CASE WHEN ? = 1 THEN 'paid' ELSE pay_state END, paid_at = CASE WHEN ? = 1 AND paid_at IS NULL THEN datetime('now') ELSE paid_at END, updated_at = datetime('now') WHERE id = ?").run(status, paid, paid, paid, o.id);
        const extra = note ? `: ${String(note).trim()}` : '';
        db.prepare('INSERT INTO order_events (order_id, status, note, user_id) VALUES (?,?,?,?)')
          .run(o.id, status, `${STATUS_NOTE[status]}${extra}`, req.user.id);
      });
    }
    res.json(notifyOrder(o.id, 'admin'));
  } catch (e) { fail(res, 400, e.message); }
});

// bekor qilingan buyurtma pulini qaytarildi deb belgilash
admin.patch('/orders/:id/refund', (req, res) => {
  const o = db.prepare('SELECT * FROM orders WHERE id = ?').get(req.params.id);
  if (!o) return fail(res, 404, 'Buyurtma topilmadi');
  if (o.refund_state !== 'pending') return fail(res, 400, 'Bu buyurtma uchun pul qaytarish kerak emas');
  const note = String(req.body?.note || '').trim().slice(0, 200);
  tx(() => {
    db.prepare("UPDATE orders SET refund_state = 'refunded', refund_at = datetime('now'), refund_note = ? WHERE id = ?").run(note, o.id);
    db.prepare('INSERT INTO order_events (order_id, status, note, user_id) VALUES (?,?,?,?)')
      .run(o.id, 'cancelled', `Pul qaytarildi${note ? `: ${note}` : ''}`, req.user.id);
  });
  res.json(notifyOrder(o.id));
});

// ---------- O'QITUVCHILAR ----------
// Ustozning o'zi saytdan bergan buyurtmalari — jadvalga avtomatik tushadi (har kitob alohida qator)
const SITE_STATUS = { new: 'new', confirmed: 'accepted', packing: 'accepted', shipping: 'ready', delivered: 'collected', cancelled: 'cancelled' };
function siteTeacherOrders() {
  return db.prepare(`SELECT 'site' source, oi.id line_id, o.id order_id, t.id teacher_id, oi.book_id, oi.title, oi.qty, oi.price,
      oi.price * oi.qty total, CASE WHEN o.paid = 1 THEN oi.price * oi.qty ELSE 0 END paid_amount, o.status site_status,
      date(o.created_at) ordered_on, COALESCE(o.ready_on, '') ready_on,
      CASE WHEN o.status = 'delivered' THEN COALESCE((SELECT date(MAX(e.created_at)) FROM order_events e WHERE e.order_id = o.id AND e.status = 'delivered'), date(o.updated_at)) ELSE '' END collected_on,
      o.refund_state, o.refund_amount, o.note, t.name teacher_name, t.phone teacher_phone, t.email teacher_email, t.branch
    FROM order_items oi JOIN orders o ON o.id = oi.order_id
    JOIN teachers t ON t.id = (SELECT MIN(id) FROM teachers WHERE user_id = o.user_id AND active = 1)
    ORDER BY o.created_at DESC, oi.id DESC LIMIT 2000`).all()
    .map((r) => ({ ...r, id: `S${r.line_id}`, status: SITE_STATUS[r.site_status] || r.site_status, created_at: r.ordered_on }));
}

admin.get('/teachers', (_req, res) => {
  const site = {};
  for (const r of siteTeacherOrders()) {
    if (r.status === 'cancelled') continue;
    const x = (site[r.teacher_id] ||= { total: 0, paid: 0 });
    x.total += r.total; x.paid += r.paid_amount;
  }
  const rows = db.prepare(`SELECT t.*,
    COALESCE((SELECT SUM(total) FROM teacher_issues i WHERE i.teacher_id = t.id),0) +
      COALESCE((SELECT SUM(total) FROM teacher_orders o WHERE o.teacher_id = t.id AND o.status != 'cancelled'),0) total,
    COALESCE((SELECT SUM(CASE WHEN i.paid = 1 THEN i.total ELSE 0 END) FROM teacher_issues i WHERE i.teacher_id = t.id),0) +
      COALESCE((SELECT SUM(o.paid_amount) FROM teacher_orders o WHERE o.teacher_id = t.id AND o.status != 'cancelled'),0) paid,
    COALESCE((SELECT SUM(CASE WHEN i.paid = 1 THEN 0 ELSE i.total END) FROM teacher_issues i WHERE i.teacher_id = t.id),0) +
      COALESCE((SELECT SUM(o.total - o.paid_amount) FROM teacher_orders o WHERE o.teacher_id = t.id AND o.status != 'cancelled'),0) debt,
    COALESCE((SELECT SUM(refund_amount) FROM teacher_orders o WHERE o.teacher_id = t.id AND refund_state = 'pending'),0) refund_due
    FROM teachers t WHERE active = 1 ORDER BY name`).all();
  res.json(rows.map((t) => {
    const x = site[t.id]; if (!x) return t;
    return { ...t, total: t.total + x.total, paid: t.paid + x.paid, debt: t.debt + x.total - x.paid };
  }));
});
// Admin ustoz qo'sha olmaydi, ustozga kitob yoki buyurtma kirita olmaydi — faqat ustozning o'zi ro'yxatdan o'tadi va kitob tanlaydi
const NO_ADMIN_ENTRY = 'Bu amal o\'chirilgan: ustoz o\'zi ro\'yxatdan o\'tadi va kitobni o\'zi tanlaydi';
admin.post('/teachers', (_req, res) => fail(res, 403, NO_ADMIN_ENTRY));
admin.post('/teacher-orders', (_req, res) => fail(res, 403, NO_ADMIN_ENTRY));
admin.post('/teacher-issues', (_req, res) => fail(res, 403, NO_ADMIN_ENTRY));
admin.put('/teachers/:id', (req, res) => {
  const name = String(req.body?.name || '').trim().slice(0, 80);
  if (!name) return fail(res, 400, 'Ustoz ismini yozing');
  const email = String(req.body?.email || '').trim().slice(0, 160);
  if (email && !/^\S+@\S+\.\S+$/.test(email)) return fail(res, 400, 'Email manzil noto\'g\'ri');
  db.prepare('UPDATE teachers SET name = ?, phone = ?, email = ?, branch = ? WHERE id = ?')
    .run(name, String(req.body?.phone || '').trim().slice(0, 30), email, BRANCHES.includes(req.body?.branch) ? req.body.branch : '', req.params.id);
  res.json({ ok: true });
});
admin.delete('/teachers/:id', (req, res) => {
  db.prepare('UPDATE teachers SET active = 0 WHERE id = ?').run(req.params.id); // tarix saqlanadi
  res.json({ ok: true });
});

admin.get('/teacher-orders', (req, res) => {
  const { month = '', teacher_id = '', status = '' } = req.query;
  const where = []; const args = [];
  if (/^\d{4}-\d{2}$/.test(month)) { where.push("strftime('%Y-%m', o.ordered_on) = ?"); args.push(month); }
  if (teacher_id) { where.push('o.teacher_id = ?'); args.push(teacher_id); }
  if (['new', 'accepted', 'ready', 'collected', 'cancelled'].includes(status)) { where.push('o.status = ?'); args.push(status); }
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const manual = db.prepare(`SELECT o.*, 'manual' source, t.name teacher_name, t.phone teacher_phone, t.email teacher_email, t.branch
    FROM teacher_orders o JOIN teachers t ON t.id = o.teacher_id ${clause}
    ORDER BY o.ordered_on DESC, o.id DESC LIMIT 1000`).all(...args);
  const site = siteTeacherOrders().filter((r) => (!/^\d{4}-\d{2}$/.test(month) || r.ordered_on.slice(0, 7) === month)
    && (!teacher_id || String(r.teacher_id) === String(teacher_id)) && (!status || r.status === status));
  res.json([...site, ...manual].sort((a, b) => String(b.ordered_on).localeCompare(String(a.ordered_on))));
});

admin.post('/teacher-orders', (req, res) => {
  const b = req.body || {};
  const qty = Math.floor(Number(b.qty));
  if (!qty || qty < 1 || qty > 100000) return fail(res, 400, 'Kitob sonini to\'g\'ri kiriting');
  const t = db.prepare('SELECT * FROM teachers WHERE id = ? AND active = 1').get(Number(b.teacher_id));
  if (!t) return fail(res, 400, 'Ustozni tanlang');
  const book = db.prepare('SELECT * FROM books WHERE id = ? AND active = 1').get(Number(b.book_id));
  if (!book) return fail(res, 400, 'Kitobni tanlang');
  const price = b.price === '' || b.price == null ? book.price : Math.max(0, Math.floor(Number(b.price) || 0));
  const total = price * qty;
  const paid = Math.floor(Number(b.paid_amount) || 0);
  if (paid < 0 || paid > total) return fail(res, 400, 'Berilgan pul umumiy summadan oshmasin');
  const orderedOn = validDateOnly(b.ordered_on) ? b.ordered_on : new Date().toISOString().slice(0, 10);
  const r = db.prepare(`INSERT INTO teacher_orders
    (teacher_id, book_id, title, qty, price, total, paid_amount, status, ordered_on, note, user_id)
    VALUES (?,?,?,?,?,?,?,'new',?,?,?)`)
    .run(t.id, book.id, book.title, qty, price, total, paid, orderedOn, String(b.note || '').trim().slice(0, 200), req.user.id);
  res.json({ id: Number(r.lastInsertRowid) });
});

admin.patch('/teacher-orders/:id', (req, res) => {
  const current = db.prepare('SELECT * FROM teacher_orders WHERE id = ?').get(req.params.id);
  if (!current) return fail(res, 404, 'Buyurtma topilmadi');
  const b = req.body || {};
  const status = String(b.status || current.status);
  const validStatuses = ['new', 'accepted', 'ready', 'collected', 'cancelled'];
  if (!validStatuses.includes(status)) return fail(res, 400, 'Buyurtma holati noto\'g\'ri');
  const allowed = {
    new: ['new', 'accepted', 'cancelled'],
    accepted: ['accepted', 'ready', 'cancelled'],
    ready: ['ready', 'collected', 'cancelled'],
    collected: ['collected'],
    cancelled: ['cancelled'],
  };
  if (!allowed[current.status]?.includes(status)) return fail(res, 400, 'Bu buyurtma holatini o\'zgartirib bo\'lmaydi');

  const readyOn = Object.hasOwn(b, 'ready_on') ? String(b.ready_on || '').trim() : current.ready_on;
  if (status === 'accepted' && !validDateOnly(readyOn)) return fail(res, 400, 'Qabul qilishdan oldin tayyor bo\'lish sanasini kiriting');
  if (status === 'accepted' && readyOn < current.ordered_on) return fail(res, 400, 'Tayyor bo\'lish sanasi buyurtma sanasidan oldin bo\'lmasin');
  if (status === 'ready' && !validDateOnly(readyOn)) return fail(res, 400, 'Avval tayyor bo\'lish sanasini belgilang');
  const paidAmount = Object.hasOwn(b, 'paid_amount') ? Math.floor(Number(b.paid_amount)) : current.paid_amount;
  if (!Number.isFinite(paidAmount) || paidAmount < 0 || paidAmount > current.total) return fail(res, 400, 'Berilgan pul 0 va umumiy summa orasida bo\'lishi kerak');
  const collectedOn = status === 'collected'
    ? (validDateOnly(b.collected_on) ? b.collected_on : current.status === 'collected' ? current.collected_on : new Date().toISOString().slice(0, 10))
    : current.collected_on;
  if (status === 'collected' && current.status !== 'ready') return fail(res, 400, 'Avval buyurtmani tayyor deb belgilang');

  const statusChanged = status !== current.status;
  const readyChanged = readyOn !== current.ready_on;
  const event = status === 'cancelled' && statusChanged
    ? 'cancelled'
    : status === 'accepted' && current.status === 'new'
      ? 'accepted'
      : status === 'accepted' && readyChanged
        ? 'ready_date_changed'
        : '';
  try {
    tx(() => {
      if (status === 'collected' && current.status !== 'collected') {
        const book = db.prepare('SELECT stock FROM books WHERE id = ?').get(current.book_id);
        if (!book) throw new Error('Kitob topilmadi');
        db.prepare('UPDATE books SET stock = stock - ? WHERE id = ?').run(current.qty, current.book_id);
        db.prepare(`INSERT INTO stock_movements (book_id, delta, reason, note, user_id)
          VALUES (?, ?, 'teacher_order', ?, ?)`)
          .run(current.book_id, -current.qty, `Ustoz buyurtmasi #${current.id}`, req.user.id);
      }
      const refundAmount = status === 'cancelled' && paidAmount > 0 ? paidAmount : current.refund_amount;
      const refundState = status === 'cancelled' && paidAmount > 0 ? 'pending' : current.refund_state;
      db.prepare(`UPDATE teacher_orders SET status = ?, ready_on = ?, collected_on = ?, paid_amount = ?,
        refund_amount = ?, refund_state = ?, updated_at = datetime('now') WHERE id = ?`)
        .run(status, readyOn, collectedOn, paidAmount, refundAmount, refundState, current.id);
    });
  } catch (e) { return fail(res, 400, e.message); }

  if (status === 'collected' && current.status !== 'collected') {
    emitBooks();
    emitLowStock(current.book_id);
  }
  const order = db.prepare(`SELECT o.*, t.name teacher_name, t.phone teacher_phone, t.email teacher_email, t.branch
    FROM teacher_orders o JOIN teachers t ON t.id = o.teacher_id WHERE o.id = ?`).get(current.id);
  if (event) notify.teacherOrderStatus(order, event);
  res.json(order);
});

admin.patch('/teacher-orders/:id/refund', (req, res) => {
  const order = db.prepare('SELECT * FROM teacher_orders WHERE id = ?').get(req.params.id);
  if (!order) return fail(res, 404, 'Buyurtma topilmadi');
  if (order.refund_state !== 'pending') return fail(res, 400, 'Bu buyurtma uchun pul qaytarish kutilmayapti');
  db.prepare("UPDATE teacher_orders SET refund_state = 'refunded', updated_at = datetime('now') WHERE id = ?").run(order.id);
  res.json({ ok: true });
});

admin.get('/teacher-issues', (req, res) => {
  const { month = '', teacher_id = '' } = req.query;
  const where = []; const args = [];
  if (/^\d{4}-\d{2}$/.test(month)) { where.push("strftime('%Y-%m', i.issued_on) = ?"); args.push(month); }
  if (teacher_id) { where.push('i.teacher_id = ?'); args.push(teacher_id); }
  const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
  res.json(db.prepare(`SELECT i.*, t.name teacher_name, t.branch FROM teacher_issues i JOIN teachers t ON t.id = i.teacher_id ${w}
    ORDER BY i.issued_on DESC, i.id DESC LIMIT 1000`).all(...args));
});
admin.post('/teacher-issues', (req, res) => {
  const b = req.body || {};
  const qty = Math.floor(Number(b.qty));
  if (!qty || qty < 1) return fail(res, 400, 'Sonini to\'g\'ri yozing');
  const t = db.prepare('SELECT * FROM teachers WHERE id = ? AND active = 1').get(b.teacher_id);
  if (!t) return fail(res, 400, 'Ustozni tanlang');
  const book = db.prepare('SELECT * FROM books WHERE id = ? AND active = 1').get(b.book_id);
  if (!book) return fail(res, 400, 'Kitobni tanlang');
  const price = b.price === '' || b.price == null ? book.price : Math.max(0, Math.floor(Number(b.price) || 0));
  const date = /^\d{4}-\d{2}-\d{2}$/.test(b.issued_on || '') ? b.issued_on : new Date().toISOString().slice(0, 10);
  try {
    tx(() => {
      const r = db.prepare('INSERT INTO teacher_issues (teacher_id, book_id, title, qty, price, total, issued_on, paid, paid_at, note, user_id) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
        .run(t.id, book.id, book.title, qty, price, qty * price, date, b.paid ? 1 : 0, b.paid ? new Date().toISOString().slice(0, 19).replace('T', ' ') : null, String(b.note || '').trim().slice(0, 200), req.user.id);
      db.prepare('UPDATE books SET stock = stock - ? WHERE id = ?').run(qty, book.id);
      db.prepare('INSERT INTO stock_movements (book_id, delta, reason, note, user_id) VALUES (?,?,?,?,?)')
        .run(book.id, -qty, 'teacher', `Ustoz: ${t.name} (#${r.lastInsertRowid})`, req.user.id);
    });
    emitBooks(); emitLowStock(book.id);
    res.json({ ok: true });
  } catch (e) { fail(res, 400, e.message); }
});
admin.patch('/teacher-issues/:id/paid', (req, res) => {
  const paid = req.body?.paid ? 1 : 0;
  db.prepare("UPDATE teacher_issues SET paid = ?, paid_at = CASE WHEN ? = 1 THEN datetime('now') ELSE NULL END WHERE id = ?").run(paid, paid, req.params.id);
  res.json({ ok: true });
});
admin.delete('/teacher-issues/:id', (req, res) => {
  const i = db.prepare('SELECT * FROM teacher_issues WHERE id = ?').get(req.params.id);
  if (!i) return fail(res, 404, 'Topilmadi');
  tx(() => {
    db.prepare('UPDATE books SET stock = stock + ? WHERE id = ?').run(i.qty, i.book_id);
    db.prepare('INSERT INTO stock_movements (book_id, delta, reason, note, user_id) VALUES (?,?,?,?,?)')
      .run(i.book_id, i.qty, 'teacher_undo', `Ustoz yozuvi #${i.id} o'chirildi`, req.user.id);
    db.prepare('DELETE FROM teacher_issues WHERE id = ?').run(i.id);
  });
  emitBooks();
  res.json({ ok: true });
});

// to'lovni qo'lda belgilash (masalan, kartaga pul tushdi)
admin.patch('/orders/:id/paid', (req, res) => {
  const o = db.prepare('SELECT * FROM orders WHERE id = ?').get(req.params.id);
  if (!o) return fail(res, 404, 'Buyurtma topilmadi');
  const paid = req.body?.paid ? 1 : 0;
  db.prepare("UPDATE orders SET paid = ?, pay_state = ?, paid_at = CASE WHEN ? = 1 THEN COALESCE(paid_at, datetime('now')) ELSE NULL END WHERE id = ?").run(paid, paid ? 'paid' : 'unpaid', paid, o.id);
  res.json(notifyOrder(o.id));
});

// kartaga pul tushganini tasdiqlash yoki rad etish
admin.patch('/orders/:id/pay-review', (req, res) => {
  const o = db.prepare('SELECT * FROM orders WHERE id = ?').get(req.params.id);
  if (!o) return fail(res, 404, 'Buyurtma topilmadi');
  if (o.status === 'cancelled') return fail(res, 400, 'Buyurtma bekor qilingan');
  const ok = !!req.body?.ok;
  const note = String(req.body?.note || '').trim().slice(0, 200);
  tx(() => {
    if (ok) {
      db.prepare("UPDATE orders SET paid = 1, pay_state = 'paid', paid_at = COALESCE(paid_at, datetime('now')), pay_note = '' WHERE id = ?").run(o.id);
      db.prepare('INSERT INTO order_events (order_id, status, note, user_id) VALUES (?,?,?,?)').run(o.id, o.status, 'To\'lov qabul qilindi', req.user.id);
    } else {
      db.prepare("UPDATE orders SET paid = 0, pay_state = 'unpaid', paid_at = NULL, pay_note = ? WHERE id = ?").run(note || 'Pul kartaga tushmadi', o.id);
      db.prepare('INSERT INTO order_events (order_id, status, note, user_id) VALUES (?,?,?,?)').run(o.id, o.status, `To'lov tasdiqlanmadi: ${note || 'pul kartaga tushmadi'}`, req.user.id);
    }
  });
  res.json(notifyOrder(o.id));
});

// karta rekvizitlari sozlamasi
admin.get('/payment-settings', (_req, res) => res.json({
  number: getMeta('pay_card_number'), holder: getMeta('pay_card_holder'), bank: getMeta('pay_card_bank'),
  note: getMeta('pay_card_note'), enabled: getMeta('pay_card_enabled', '1') === '1',
}));
admin.put('/payment-settings', (req, res) => {
  const b = req.body || {};
  const number = String(b.number || '').replace(/\D/g, '');
  if (number && (number.length < 12 || number.length > 19)) return fail(res, 400, 'Karta raqami noto\'g\'ri (odatda 16 ta raqam)');
  setMeta('pay_card_number', number);
  setMeta('pay_card_holder', String(b.holder || '').trim().slice(0, 60));
  setMeta('pay_card_bank', String(b.bank || '').trim().slice(0, 40));
  setMeta('pay_card_note', String(b.note || '').trim().slice(0, 200));
  setMeta('pay_card_enabled', b.enabled ? '1' : '0');
  res.json({ ok: true });
});

// ---------- CHIQIMLAR (xarajatlar) ----------
const expenseBody = (b = {}) => {
  const qty = Math.max(1, Math.floor(Number(b.qty) || 1));
  let amount = Math.max(0, Math.floor(Number(b.amount) || 0));
  if (!amount) amount = qty * Math.max(0, Math.floor(Number(b.unit_price) || 0));
  const date = /^\d{4}-\d{2}-\d{2}$/.test(b.spent_at || '') ? b.spent_at : new Date().toISOString().slice(0, 10);
  return {
    title: String(b.title || '').trim().slice(0, 120),
    category: EXPENSE_CATS.includes(b.category) ? b.category : 'ink',
    qty, unit_price: Math.round(amount / qty), amount,
    method: b.method === 'card' ? 'card' : 'cash',
    note: String(b.note || '').trim().slice(0, 300),
    spent_at: date,
  };
};

admin.get('/expenses', (req, res) => {
  const { from = '', to = '', category = '', q = '' } = req.query;
  const where = [];
  const args = [];
  if (from) { where.push('spent_at >= ?'); args.push(from); }
  if (to) { where.push('spent_at <= ?'); args.push(to); }
  if (category) { where.push('category = ?'); args.push(category); }
  if (q) { where.push('(title LIKE ? OR note LIKE ?)'); args.push(`%${q}%`, `%${q}%`); }
  const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const items = db.prepare(`SELECT * FROM expenses ${w} ORDER BY spent_at DESC, id DESC LIMIT 500`).all(...args);
  const byCategory = db.prepare(`SELECT category, COUNT(*) c, SUM(amount) s FROM expenses ${w} GROUP BY category ORDER BY s DESC`).all(...args);
  const total = byCategory.reduce((a, r) => a + r.s, 0);
  // takliflar uchun: oldin yozilgan nomlar (tez kiritish)
  const recent = db.prepare(`SELECT title, category, unit_price FROM expenses WHERE id IN (SELECT MAX(id) FROM expenses GROUP BY title) ORDER BY id DESC LIMIT 12`).all();
  res.json({ items, total, byCategory, recent });
});

admin.post('/expenses', (req, res) => {
  const e = expenseBody(req.body);
  if (!e.title) return fail(res, 400, 'Nomini kiriting');
  if (!e.amount) return fail(res, 400, 'Narxni kiriting');
  const r = db.prepare('INSERT INTO expenses (title, category, qty, unit_price, amount, method, note, spent_at, user_id) VALUES (?,?,?,?,?,?,?,?,?)')
    .run(e.title, e.category, e.qty, e.unit_price, e.amount, e.method, e.note, e.spent_at, req.user.id);
  io.to('admins').emit('expenses:changed');
  res.json(db.prepare('SELECT * FROM expenses WHERE id = ?').get(Number(r.lastInsertRowid)));
});

admin.put('/expenses/:id', (req, res) => {
  const old = db.prepare('SELECT * FROM expenses WHERE id = ?').get(req.params.id);
  if (!old) return fail(res, 404, 'Chiqim topilmadi');
  const e = expenseBody({ ...old, ...req.body });
  if (!e.title || !e.amount) return fail(res, 400, 'Nomi va narxi majburiy');
  db.prepare('UPDATE expenses SET title=?, category=?, qty=?, unit_price=?, amount=?, method=?, note=?, spent_at=? WHERE id=?')
    .run(e.title, e.category, e.qty, e.unit_price, e.amount, e.method, e.note, e.spent_at, old.id);
  io.to('admins').emit('expenses:changed');
  res.json(db.prepare('SELECT * FROM expenses WHERE id = ?').get(old.id));
});

admin.delete('/expenses/:id', (req, res) => {
  db.prepare('DELETE FROM expenses WHERE id = ?').run(req.params.id);
  io.to('admins').emit('expenses:changed');
  res.json({ ok: true });
});

// ---------- ISHLAB CHIQARISH (chop etish partiyalari) ----------
// kitob tannarxi = barcha partiyalarning o'rtacha tannarxi (nusxa soniga qarab)
function refreshCost(bookId) {
  const r = db.prepare('SELECT SUM(copies) c, SUM(copies * unit_cost) t FROM production_runs WHERE book_id = ?').get(bookId);
  if (r.c) db.prepare('UPDATE books SET cost_price = ? WHERE id = ?').run(Math.round(r.t / r.c), bookId);
}
admin.get('/production', (_req, res) => {
  const runs = db.prepare(`SELECT r.*, b.title FROM production_runs r JOIN books b ON b.id = r.book_id ORDER BY r.id DESC LIMIT 100`).all();
  const books = db.prepare('SELECT id, title, pages, stock, cost_price FROM books WHERE active = 1 ORDER BY title').all();
  res.json({ runs, books, materials: materials() });
});

admin.post('/production', (req, res) => {
  const copies = Math.floor(Number(req.body?.copies));
  if (!copies || copies < 1) return fail(res, 400, 'Nechta nusxa chiqarildi? (1 dan kam bo\'lmasin)');
  try {
    let warning = '';
    const run = tx(() => {
      const b = db.prepare('SELECT * FROM books WHERE id = ? AND active = 1').get(req.body?.book_id);
      if (!b) throw new Error('Kitobni tanlang');
      const m = materials();
      const sheets = req.body?.sheets_used !== undefined && req.body.sheets_used !== ''
        ? Math.max(0, Math.floor(Number(req.body.sheets_used)) || 0)
        : copies * Math.ceil((b.pages || 0) / 2);
      const paperCost = Math.round(sheets * m.paperPerSheet);
      const bottles = req.body?.ink_bottles !== undefined && req.body.ink_bottles !== ''
        ? Math.max(0, Number(req.body.ink_bottles) || 0)
        : Math.round(sheets * m.inkBottlesPerSheet * 100) / 100;
      const ink = Math.round(bottles * m.inkPerBottle);
      const unit = Math.round((paperCost + ink) / copies);
      if (bottles > m.inkLeft) warning += `Siyoh yetmaydi: omborda ${Math.round(m.inkLeft * 100) / 100} idishcha bor, ${bottles} idishcha sarflandi. "Chiqimlar"da siyoh xaridini kiriting. `;
      if (sheets > m.paperLeft) warning += `Qog'oz yetmaydi: omborda ${m.paperLeft} varaq bor, ${sheets} varaq sarflandi. "Chiqimlar"da qog'oz xaridini kiriting.`;
      const r = db.prepare('INSERT INTO production_runs (book_id, copies, sheets_used, paper_cost, ink_cost, ink_bottles, unit_cost, note, user_id) VALUES (?,?,?,?,?,?,?,?,?)')
        .run(b.id, copies, sheets, paperCost, ink, bottles, unit, String(req.body?.note || '').trim(), req.user.id);
      const id = Number(r.lastInsertRowid);
      db.prepare('UPDATE books SET stock = stock + ? WHERE id = ?').run(copies, b.id);
      refreshCost(b.id);
      db.prepare('INSERT INTO stock_movements (book_id, delta, reason, note, user_id) VALUES (?,?,?,?,?)').run(b.id, copies, 'production', `Chop etish #${id}`, req.user.id);
      return db.prepare('SELECT * FROM production_runs WHERE id = ?').get(id);
    });
    emitBooks(); io.to('admins').emit('warehouse:changed');
    res.json({ ...run, warning });
  } catch (e) { fail(res, 400, e.message); }
});

admin.delete('/production/:id', (req, res) => {
  try {
    tx(() => {
      const r = db.prepare('SELECT * FROM production_runs WHERE id = ?').get(req.params.id);
      if (!r) throw new Error('Partiya topilmadi');
      const b = db.prepare('SELECT * FROM books WHERE id = ?').get(r.book_id);
      if (b.stock < r.copies) throw new Error('Bu partiyadan kitoblar allaqachon sotilgan/chiqarilgan, o\'chirib bo\'lmaydi');
      db.prepare('UPDATE books SET stock = stock - ? WHERE id = ?').run(r.copies, b.id);
      db.prepare('INSERT INTO stock_movements (book_id, delta, reason, note, user_id) VALUES (?,?,?,?,?)').run(b.id, -r.copies, 'production_undo', `Chop etish #${r.id} bekor qilindi`, req.user.id);
      db.prepare('DELETE FROM production_runs WHERE id = ?').run(r.id);
      refreshCost(b.id);
    });
    emitBooks(); io.to('admins').emit('warehouse:changed');
    res.json({ ok: true });
  } catch (e) { fail(res, 400, e.message); }
});

// ---------- HISOBOT ----------
admin.get('/report', (req, res) => {
  const { from = '0000-01-01', to = '9999-12-31' } = req.query;
  const one = (sql, ...a) => db.prepare(sql).get(...a);
  const inc = db.prepare(`SELECT payment, COALESCE(SUM(total),0) s, COUNT(*) c FROM orders
    WHERE status != 'cancelled' AND paid = 1 AND date(paid_at) BETWEEN ? AND ? GROUP BY payment`).all(from, to);
  const exp = db.prepare(`SELECT method, category, COALESCE(SUM(amount),0) s FROM expenses WHERE spent_at BETWEEN ? AND ? GROUP BY method, category`).all(from, to);
  const sum = (rows, f) => rows.filter(f).reduce((a, r) => a + r.s, 0);
  const money = {
    incomeCash: sum(inc, (r) => r.payment === 'cash'), incomeCard: sum(inc, (r) => r.payment === 'card'),
    expCash: sum(exp, (r) => r.method === 'cash'), expCard: sum(exp, (r) => r.method === 'card'),
    inkSpent: sum(exp, (r) => r.category === 'ink'), paperSpent: sum(exp, (r) => r.category === 'paper'),
    pending: one("SELECT COALESCE(SUM(total),0) v FROM orders WHERE status != 'cancelled' AND paid = 0").v,
  };
  // kitoblar bo'yicha to'liq balans: chiqarildi + kirim − sotildi − chiqim = qoldiq
  const books = db.prepare(`SELECT b.id, b.title, b.price, b.cost_price, b.stock,
    COALESCE((SELECT SUM(delta) FROM stock_movements m WHERE m.book_id = b.id AND m.reason IN ('production','production_undo')),0) produced,
    COALESCE((SELECT SUM(delta) FROM stock_movements m WHERE m.book_id = b.id AND m.reason = 'restock'),0) manual_in,
    COALESCE((SELECT -SUM(delta) FROM stock_movements m WHERE m.book_id = b.id AND m.reason IN ('order','cancel')),0) sold,
    COALESCE((SELECT -SUM(delta) FROM stock_movements m WHERE m.book_id = b.id AND m.reason = 'writeoff'),0) written_off,
    COALESCE((SELECT SUM(delta) FROM stock_movements m WHERE m.book_id = b.id AND m.reason = 'adjust'),0) adjust,
    COALESCE((SELECT SUM(delta) FROM stock_movements m WHERE m.book_id = b.id),0) expected,
    COALESCE((SELECT SUM(oi.qty * oi.price) FROM order_items oi JOIN orders o ON o.id = oi.order_id WHERE oi.book_id = b.id AND o.status != 'cancelled' AND o.paid = 1),0) income
    FROM books b WHERE b.active = 1 ORDER BY b.title`).all()
    .map((b) => ({ ...b, mismatch: b.expected !== b.stock }));
  res.json({ money, books, materials: materials() });
});

// akkauntlar (ustozlar)
admin.get('/users', (_req, res) => {
  res.json(db.prepare(`SELECT u.id, u.name, u.email, u.phone, u.address, u.branch, u.role, u.created_at,
    (SELECT COUNT(*) FROM orders o WHERE o.user_id = u.id) orders_count,
    COALESCE((SELECT SUM(total) FROM orders o WHERE o.user_id = u.id AND o.status != 'cancelled'),0) spent
    FROM users u ORDER BY u.id DESC`).all());
});

// parolni unutgan ustoz uchun: vaqtinchalik parol beriladi (akkaunt va yozuvlar o'z joyida qoladi)
admin.post('/users/:id/reset-password', (req, res) => {
  const u = db.prepare('SELECT id, name, role FROM users WHERE id = ?').get(req.params.id);
  if (!u) return fail(res, 404, 'Akkaunt topilmadi');
  if (u.role === 'admin') return fail(res, 400, 'Admin parolini .env faylidagi ADMIN_PASSWORD orqali o\'zgartiring');
  const temp = crypto.randomBytes(5).toString('hex'); // masalan: a3f9c01b7e
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(bcrypt.hashSync(temp, 10), u.id);
  res.json({ ok: true, password: temp });
});

// ustozlar ro'yxatini Excel (CSV) qilib yuklab olish — akkauntlar nusxasi
admin.get('/users.csv', (_req, res) => {
  const rows = db.prepare("SELECT id, name, email, phone, branch, role, created_at FROM users ORDER BY id").all();
  const q = (c) => `"${String(c ?? '').replace(/"/g, '""')}"`;
  const csv = ['ID;Ism;Email;Telefon;Filial;Rol;Ro\'yxatdan o\'tgan', ...rows.map((r) => [r.id, r.name, r.email, r.phone, r.branch, r.role === 'admin' ? 'Admin' : 'Ustoz', r.created_at].map(q).join(';'))].join('\n');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="akkauntlar.csv"');
  res.send('\ufeff' + csv);
});

// butun bazaning zaxira nusxasi (akkauntlar, buyurtmalar, hammasi) — admin yuklab oladi
admin.get('/backup.sqlite', (_req, res) => {
  const tmp = path.join(os.tmpdir(), `ya-backup-${Date.now()}.sqlite`);
  try {
    db.exec(`VACUUM INTO '${tmp.replace(/'/g, "''")}'`);
    res.download(tmp, `young-adults-baza-${new Date().toISOString().slice(0, 10)}.sqlite`, () => fs.rm(tmp, { force: true }, () => {}));
  } catch (e) { fail(res, 500, `Zaxira olinmadi: ${e.message}`); }
});

// bildirishnoma sozlamalari
admin.get('/settings', (_req, res) => res.json({ settings: notify.publicSettings(), log: notify.recentLog() }));
admin.put('/settings', (req, res) => { notify.saveSettings(req.body); res.json({ settings: notify.publicSettings() }); });
const testRoute = (fn) => async (req, res) => {
  try { const r = await fn(req); res.json({ ok: true, ...(r || {}) }); } catch (e) { fail(res, 400, e.message); }
};
admin.post('/settings/test/telegram', testRoute(() => notify.testTelegram()));
admin.post('/settings/telegram-detect', testRoute(() => notify.detectTelegramChats()));
admin.post('/settings/test/sms', testRoute((req) => notify.testSms(req.body?.phone)));
admin.post('/settings/test/email', testRoute((req) => notify.testEmail(req.body?.to)));

app.use('/api/admin', admin);

// ---------- frontend (build) ----------
const dist = path.join(__dirname, '..', 'dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.get(/^\/(?!api|socket\.io).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));
}

app.use('/api', (_req, res) => fail(res, 404, 'Topilmadi'));

try { backupNow(); } catch (e) { console.error('Zaxira xatosi:', e.message); }
setInterval(() => { try { backupNow(); } catch (e) { console.error('Zaxira xatosi:', e.message); } }, 3600000).unref();

server.listen(PORT, () => console.log(`Server http://localhost:${PORT} da ishlayapti`));

// to'xtatilganda ma'lumotlar bitta faylga to'liq yoziladi
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { try { backupNow(); } catch { /* ok */ } closeDb(); process.exit(0); });
