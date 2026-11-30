import nodemailer from 'nodemailer';
import { db } from './db.js';

db.exec(`
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS notification_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  channel TEXT NOT NULL, to_addr TEXT DEFAULT '', text TEXT DEFAULT '',
  ok INTEGER NOT NULL DEFAULT 1, error TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
`);

const SHOP = 'Young Adults Books';

export const DEFAULTS = {
  tg_enabled: '0', tg_token: '', tg_chat_ids: '',
  sms_enabled: '0', sms_email: '', sms_password: '', sms_from: '4546',
  smtp_enabled: '0', smtp_host: 'smtp.gmail.com', smtp_port: '587', smtp_user: '', smtp_pass: '', smtp_from: '', admin_email: '',
  tpl_confirmed: `${SHOP}: #{id} raqamli buyurtmangiz qabul qilindi. Tayyor bo'lish sanasi: {ready}.`,
  tpl_packing: `${SHOP}: #{id} raqamli buyurtmangiz tayyorlanmoqda.`,
  tpl_shipping: `${SHOP}: #{id} raqamli buyurtmangiz {address} filialiga yetkazildi. Olib ketishingiz mumkin.`,
  tpl_delivered: `${SHOP}: #{id} raqamli buyurtmangiz yetkazildi. Xaridingiz uchun rahmat!`,
  tpl_cancelled: `${SHOP}: #{id} raqamli buyurtmangiz bekor qilindi.`,
  tpl_date_changed: `${SHOP}: #{id} raqamli buyurtmangizning tayyor bo'lish sanasi o'zgardi: {ready}.`,
};
const SECRETS = ['tg_token', 'sms_password', 'smtp_pass'];
const MASK = '********';

export function getSettings() {
  const s = { ...DEFAULTS };
  for (const r of db.prepare('SELECT key, value FROM settings').all()) if (r.key in DEFAULTS) s[r.key] = r.value;
  return s;
}
export function publicSettings() {
  const s = getSettings();
  for (const k of SECRETS) if (s[k]) s[k] = MASK;
  return s;
}
export function saveSettings(body = {}) {
  const up = db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value');
  for (const [k, v] of Object.entries(body)) {
    if (!(k in DEFAULTS)) continue;
    if (SECRETS.includes(k) && v === MASK) continue;
    up.run(k, String(v ?? '').trim());
  }
}
export const recentLog = (n = 30) => db.prepare('SELECT * FROM notification_log ORDER BY id DESC LIMIT ?').all(n);

function log(channel, to, text, ok, error = '') {
  try { db.prepare('INSERT INTO notification_log (channel, to_addr, text, ok, error) VALUES (?,?,?,?,?)').run(channel, to, text, ok ? 1 : 0, String(error).slice(0, 300)); } catch { /* jurnal xatosi muhim emas */ }
}

const money = (n) => `${new Intl.NumberFormat('ru-RU').format(n)} so'm`;
const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const fill = (tpl, o) => tpl.replace(/\{id\}/g, o.id).replace(/\{name\}/g, o.user?.name || '').replace(/\{total\}/g, money(o.total))
  .replace(/\{courier_phone\}/g, o.courier_phone || '').replace(/\{courier\}/g, o.courier_name || '')
  .replace(/\{address\}/g, o.address || '').replace(/\{eta\}/g, o.eta ? `Taxminiy vaqt: ${o.eta}.` : '')
  .replace(/\{book\}/g, o.book || '').replace(/\{ready\}/g, formatDay(o.ready_on)).replace(/\s{2,}/g, ' ').trim();
// Texnik xatoni oddiy o'zbekcha gapga aylantiradi (admin nima qilishni tushunsin)
export function explain(e, channel) {
  const m = String(e?.message || e || '');
  const code = e?.code || '';
  if (channel === 'email') {
    if (code === 'EAUTH' || /535|Invalid login|Username and Password|AUTH/i.test(m)) return 'Email yoki parol noto\'g\'ri. Gmail uchun oddiy parol emas, 16 harfli «Ilova paroli» kerak (yuqoridagi 2-qadamga qarang).';
    if (['ECONNECTION', 'ETIMEDOUT', 'ESOCKET', 'ENOTFOUND', 'ECONNREFUSED', 'EDNS'].includes(code) || /timeout|getaddrinfo|ECONN/i.test(m)) return 'Pochta serveriga ulanib bo\'lmadi. Internetni va «Qo\'shimcha sozlamalar»dagi server manzili hamda portni tekshiring (Gmail: smtp.gmail.com, port 587).';
    if (code === 'EENVELOPE' || /recipient|No recipients/i.test(m)) return 'Xat yuboriladigan email manzil noto\'g\'ri yozilgan.';
  }
  if (channel === 'sms') {
    if (/kirish muvaffaqiyatsiz|Unauthorized|401/i.test(m)) return 'Eskiz email yoki paroli noto\'g\'ri. Eskiz kabinetiga kirishda ishlatadigan email va parolni yozing.';
    if (/timeout|fetch failed|ENOTFOUND|ECONN/i.test(m)) return 'Eskiz serveriga ulanib bo\'lmadi. Internetni tekshirib, qayta urinib ko\'ring.';
    if (/balance|mablag|insufficient/i.test(m)) return 'Eskiz hisobingizda pul yetarli emas. Kabinetda hisobni to\'ldiring.';
    if (/template|shablon|moderat|test/i.test(m)) return `Eskiz bu matnni qabul qilmadi (${m}). Yangi hisob sinov rejimida bo\'lishi mumkin yoki matn Eskiz kabinetida tasdiqlanmagan.`;
  }
  return m || 'Noma\'lum xatolik';
}

const list = (v) => String(v || '').split(/[,\s;]+/).filter(Boolean);
const formatDay = (value) => {
  if (!value) return 'admin tomonidan belgilanadi';
  const [y, m, d] = String(value).slice(0, 10).split('-');
  return y && m && d ? `${d}.${m}.${y}` : String(value);
};

export function normalizePhone(p) {
  const d = String(p || '').replace(/\D/g, '');
  if (d.length === 9) return `998${d}`;
  if (d.length === 12 && d.startsWith('998')) return d;
  return null;
}

// ---------- kanallar (xato bo'lsa throw qiladi) ----------
async function postJson(url, body) {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(10000) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.ok === false) throw new Error(j.description || `HTTP ${r.status}`);
  return j;
}

export async function tgSend(text, chatId, s = getSettings()) {
  if (!s.tg_token) throw new Error('Telegram bot tokeni kiritilmagan');
  await postJson(`https://api.telegram.org/bot${s.tg_token}/sendMessage`, { chat_id: chatId, text, parse_mode: 'HTML', disable_web_page_preview: true });
}

let eskiz = { token: '', key: '' };
async function eskizLogin(s, force) {
  const key = `${s.sms_email}:${s.sms_password}`;
  if (!force && eskiz.token && eskiz.key === key) return eskiz.token;
  if (!s.sms_email || !s.sms_password) throw new Error('Eskiz email/parol kiritilmagan');
  const r = await fetch('https://notify.eskiz.uz/api/auth/login', { method: 'POST', body: new URLSearchParams({ email: s.sms_email, password: s.sms_password }), signal: AbortSignal.timeout(10000) });
  const j = await r.json().catch(() => ({}));
  const token = j?.data?.token;
  if (!token) throw new Error(j?.message || 'Eskiz: kirish muvaffaqiyatsiz (email/parolni tekshiring)');
  eskiz = { token, key };
  return token;
}
export async function smsSend(phone, text, s = getSettings()) {
  const mobile = normalizePhone(phone);
  if (!mobile) throw new Error(`Telefon raqam noto'g'ri: ${phone}`);
  const send = async (tok) => fetch('https://notify.eskiz.uz/api/message/sms/send', {
    method: 'POST',
    headers: { Authorization: `Bearer ${tok}` },
    body: new URLSearchParams({ mobile_phone: mobile, message: text, from: s.sms_from || '4546' }),
    signal: AbortSignal.timeout(10000),
  });
  let r = await send(await eskizLogin(s, false));
  if (r.status === 401) r = await send(await eskizLogin(s, true));
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.status === 'error') throw new Error(j.message || `Eskiz HTTP ${r.status}`);
}

export async function emailSend(to, subject, text, s = getSettings()) {
  if (!s.smtp_host || !s.smtp_user || !s.smtp_pass) throw new Error('SMTP sozlamalari to\'liq emas');
  const port = Number(s.smtp_port) || 587;
  // Google "Ilova paroli" bo'shliqlar bilan ko'rsatiladi (abcd efgh ijkl mnop) — bo'shliqsiz yuboriladi
  const pass = /^[a-z]{4}( [a-z]{4}){3}$/i.test(s.smtp_pass) ? s.smtp_pass.replace(/ /g, '') : s.smtp_pass;
  const tr = nodemailer.createTransport({ host: s.smtp_host, port, secure: port === 465, auth: { user: s.smtp_user, pass }, connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 15000 });
  await tr.sendMail({ from: s.smtp_from || `${SHOP} <${s.smtp_user}>`, to, subject, text });
}

// jurnal bilan yuborish, xatoni yutadi (buyurtma jarayoniga xalaqit bermaydi)
async function safe(channel, to, text, fn) {
  try { await fn(); log(channel, to, text, true); } catch (e) { log(channel, to, text, false, explain(e, channel)); console.warn(`[bildirishnoma:${channel}]`, e.message); }
}

// ---------- adminga ----------
function toAdmins(subject, htmlText, plainText) {
  const s = getSettings();
  if (s.tg_enabled === '1' && s.tg_token) for (const id of list(s.tg_chat_ids)) safe('telegram', id, plainText, () => tgSend(htmlText, id, s));
  if (s.smtp_enabled === '1') for (const to of list(s.admin_email || s.smtp_user)) safe('email', to, plainText, () => emailSend(to, subject, plainText, s));
}

// ustozga ketgan har bir SMS/email nusxasi Telegram botga ham yuboriladi
function tgCopy(text, who) {
  const s = getSettings();
  if (s.tg_enabled !== '1' || !s.tg_token) return;
  const html = `📩 <b>Ustozga xabar yuborildi</b>${who ? `\n👤 ${esc(who)}` : ''}\n\n${esc(text)}`;
  for (const id of list(s.tg_chat_ids)) safe('telegram', id, text, () => tgSend(html, id, s));
}

export function newOrder(o) {
  const items = o.items.map((i) => `• ${i.title} × ${i.qty}`).join('\n');
  const plain = `Yangi buyurtma #${o.id}\nUstoz: ${o.user?.name}\nTelefon: ${o.phone}\nManzil: ${o.address}\n${items}\nJami: ${money(o.total)}\nTo'lov: ${o.payment === 'card' ? 'Karta' : 'Naqd'}${o.note ? `\nIzoh: ${o.note}` : ''}`;
  const html = `🆕 <b>Yangi buyurtma #${o.id}</b>\n👤 ${esc(o.user?.name)}\n📞 ${esc(o.phone)}\n📍 ${esc(o.address)}\n\n${esc(items)}\n\n💰 <b>${money(o.total)}</b> · ${o.payment === 'card' ? '💳 Karta' : '💵 Naqd'}${o.note ? `\n💬 ${esc(o.note)}` : ''}`;
  toAdmins(`Yangi buyurtma #${o.id}`, html, plain);
}

export function paymentReported(o) {
  const plain = `Karta to'lovi: buyurtma #${o.id}\nUstoz: ${o.user?.name} (${o.phone})\nSumma: ${money(o.total)}\n${o.pay_sender ? `Yozgan: ${o.pay_sender}\n` : ''}Kartaga pul tushganini tekshirib, admin paneldan tasdiqlang.`;
  const html = `💳 <b>Karta to'lovi — buyurtma #${o.id}</b>\n👤 ${esc(o.user?.name)} · ${esc(o.phone)}\n💰 <b>${money(o.total)}</b>${o.pay_sender ? `\n✍️ ${esc(o.pay_sender)}` : ''}\n\nKartaga pul tushganini tekshirib, admin paneldan tasdiqlang.`;
  toAdmins(`Karta to'lovi #${o.id}`, html, plain);
}

export function lowStock(b) {
  const msg = `Kitob kam qoldi: ${b.title} — ${b.stock} dona`;
  toAdmins('Ombor ogohlantirishi', `⚠️ <b>Kitob kam qoldi</b>\n${esc(b.title)} — <b>${b.stock}</b> dona`, msg);
}

// ---------- holat o'zgarganda ----------
export function orderStatus(o, by, options = {}) {
  const s = getSettings();
  if (by === 'customer') {
    toAdmins(`Buyurtma #${o.id} bekor qilindi`, `❌ Ustoz <b>#${o.id}</b> buyurtmani bekor qildi (${esc(o.user?.name)})`, `Ustoz #${o.id} buyurtmani bekor qildi (${o.user?.name})`);
    const text = fill(s.tpl_cancelled, o);
    if (options.sms !== false && s.sms_enabled === '1' && o.phone) safe('sms', o.phone, text, () => smsSend(o.phone, text, s));
    if (s.smtp_enabled === '1' && o.user?.email) safe('email', o.user.email, text, () => emailSend(o.user.email, `${SHOP}: buyurtma #${o.id}`, text, s));
    return;
  }
  const smsTemplates = {
    confirmed: 'tpl_confirmed',
    packing: 'tpl_packing',
    shipping: 'tpl_shipping',
    delivered: 'tpl_delivered',
    cancelled: 'tpl_cancelled',
  };
  const smsTemplate = smsTemplates[o.status];
  if (!smsTemplate) return;
  const tpl = s[smsTemplate];
  if (!tpl) return;
  let text = fill(tpl, o);
  if (o.status === 'confirmed' && o.ready_on && !tpl.includes('{ready}')) {
    text += ` Tayyor bo'lish sanasi: ${formatDay(o.ready_on)}.`;
  }
  if (options.sms !== false && s.sms_enabled === '1' && o.phone) {
    safe('sms', o.phone, text, () => smsSend(o.phone, text, s));
  }
  if (s.smtp_enabled === '1' && o.user?.email) {
    safe('email', o.user.email, text, () => emailSend(o.user.email, `${SHOP}: buyurtma #${o.id}`, text, s));
  }

  // Keep the Telegram copy limited to its previous events.
  if (!['confirmed', 'cancelled'].includes(o.status)) return;
  tgCopy(text, `${o.user?.name || ''} ${o.phone || ''}`.trim());
}

export function teacherOrderStatus(o, event) {
  const s = getSettings();
  const tplKey = { accepted: 'tpl_confirmed', cancelled: 'tpl_cancelled', ready_date_changed: 'tpl_date_changed' }[event];
  if (!tplKey) return;
  // ustozga xabar matni sozlamalardagi shablondan olinadi
  const text = fill(s[tplKey], { id: o.id, user: { name: o.teacher_name || '' }, total: o.total, address: o.branch || '', ready_on: o.ready_on, book: `${o.title} — ${o.qty} dona` });
  if (s.sms_enabled === '1' && o.teacher_phone) safe('sms', o.teacher_phone, text, () => smsSend(o.teacher_phone, text, s));
  if (s.smtp_enabled === '1' && o.teacher_email) safe('email', o.teacher_email, text, () => emailSend(o.teacher_email, `${SHOP}: buyurtma #${o.id}`, text, s));
  tgCopy(text, `${o.teacher_name || ''} ${o.teacher_phone || ''}`.trim());
}

// ---------- sinov va yordamchilar ----------
export async function testTelegram() {
  const s = getSettings();
  const ids = list(s.tg_chat_ids);
  if (!ids.length) throw new Error('Chat ID yo\'q. Avval botga /start yozing va "Chat ID ni topish" ni bosing');
  for (const id of ids) await tgSend(`✅ ${esc(SHOP)}: Telegram bildirishnomalari ishlayapti!`, id, s);
}
export async function detectTelegramChats() {
  const s = getSettings();
  if (!s.tg_token) throw new Error('Avval bot tokenini kiriting va saqlang');
  const r = await fetch(`https://api.telegram.org/bot${s.tg_token}/getUpdates`, { signal: AbortSignal.timeout(10000) });
  const j = await r.json().catch(() => ({}));
  if (!j.ok) throw new Error(j.description || 'Token noto\'g\'ri');
  const found = new Map();
  for (const u of j.result) {
    const c = u.message?.chat || u.my_chat_member?.chat || u.channel_post?.chat;
    if (c) found.set(String(c.id), c.title || c.first_name || c.username || String(c.id));
  }
  if (!found.size) throw new Error('Hech kim topilmadi. Telegramda botingizni oching va Start (yoki /start) bosing, keyin qayta urining');
  const merged = [...new Set([...list(s.tg_chat_ids), ...found.keys()])];
  saveSettings({ tg_chat_ids: merged.join(',') });
  return { ids: merged, names: [...found.values()] };
}
export async function testSms(phone) {
  const s = getSettings();
  try { await smsSend(phone, `${SHOP}: SMS ulanishi ishlayapti.`, s); } catch (e) { throw new Error(explain(e, 'sms')); }
}
export async function testEmail(to) {
  const s = getSettings();
  const target = to || list(s.admin_email)[0] || s.smtp_user;
  if (!target) throw new Error('Email manzil kiritilmagan');
  try { await emailSend(target, `${SHOP}: sinov xabari`, 'Email ulanishi ishlayapti! Endi ustozlarga buyurtma xabarlari shu pochta orqali boradi.', s); } catch (e) { throw new Error(explain(e, 'email')); }
  return { to: target };
}
