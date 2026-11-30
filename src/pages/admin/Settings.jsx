import { useCallback, useEffect, useState } from 'react';
import { api } from '../../api.js';
import { useToast } from '../../context/ToastContext.jsx';
import { Spinner } from '../../components/common.jsx';
import { fmtDate } from '../../utils.js';

const CH = { telegram: '✈️ Telegram', sms: '📱 SMS', email: '✉️ Email' };

// Pochta xizmatlari: tanlasangiz server manzili va port o'zi yoziladi
const MAIL = {
  gmail: { label: 'Gmail (Google)', host: 'smtp.gmail.com', port: '587' },
  yandex: { label: 'Yandex', host: 'smtp.yandex.com', port: '465' },
  mailru: { label: 'Mail.ru', host: 'smtp.mail.ru', port: '465' },
  other: { label: 'Boshqa pochta', host: '', port: '587' },
};
const providerOf = (host) => Object.keys(MAIL).find((k) => k !== 'other' && MAIL[k].host === host) || 'other';

// xabar namunasi: shablondagi so'zlar o'rniga misol qo'yiladi
const SAMPLE = { id: '25', name: 'Malika', book: 'Round Up 2 — 10 dona', ready: '02.12.2026', address: 'IELTS Campus', total: '450 000 so\'m' };
const preview = (t = '') => t.replace(/\{(\w+)\}/g, (m, k) => SAMPLE[k] ?? m);

const Result = ({ r }) => (r ? <div className={`result-box ${r.ok ? 'ok' : 'bad'}`}>{r.ok ? '✅ ' : '⚠️ '}{r.text}</div> : null);

export default function Settings() {
  const [s, setS] = useState(null);
  const [log, setLog] = useState([]);
  const [busy, setBusy] = useState('');
  const [testPhone, setTestPhone] = useState('');
  const [res, setRes] = useState({});
  const toast = useToast();

  const load = useCallback(() => api.get('/api/admin/settings').then((r) => { setS(r.settings); setLog(r.log); }), []);
  useEffect(() => { load(); }, [load]);

  if (!s) return <Spinner />;
  const set = (k) => (e) => setS({ ...s, [k]: e.target.value });
  const tog = (k) => (e) => setS({ ...s, [k]: e.target.checked ? '1' : '0' });
  const provider = providerOf(s.smtp_host);
  const emailReady = !!(s.smtp_user && s.smtp_pass);
  const smsReady = !!(s.sms_email && s.sms_password);

  const save = async () => {
    setBusy('save');
    try { await api.put('/api/admin/settings', s); toast('Sozlamalar saqlandi', 'success'); await load(); } catch (e) { toast(e.message, 'error'); }
    setBusy('');
  };

  // Hammasini bir tugma bilan: saqlaydi, sinab ko'radi, ishlasa o'zi yoqib qo'yadi
  const connect = (kind, call, enableKey, okText) => async () => {
    setBusy(kind);
    setRes((r) => ({ ...r, [kind]: null }));
    try {
      await api.put('/api/admin/settings', s);
      const r = await call();
      if (enableKey) await api.put('/api/admin/settings', { [enableKey]: '1' });
      setRes((x) => ({ ...x, [kind]: { ok: true, text: okText(r) } }));
    } catch (e) {
      setRes((x) => ({ ...x, [kind]: { ok: false, text: e.message } }));
    }
    await load();
    setBusy('');
  };

  const pickProvider = (e) => {
    const p = MAIL[e.target.value];
    setS({ ...s, smtp_host: p.host, smtp_port: p.port });
  };

  const enableBrowser = async () => {
    if (!('Notification' in window)) return toast('Brauzeringiz bildirishnomani qo\'llamaydi', 'error');
    const p = await Notification.requestPermission();
    toast(p === 'granted' ? 'Brauzer bildirishnomasi yoqildi' : 'Ruxsat berilmadi', p === 'granted' ? 'success' : 'error');
  };

  return (
    <>
      <div className="admin-head">
        <h1>Xabarnomalar</h1>
        <button className="btn btn-accent" onClick={save} disabled={busy === 'save'}>{busy === 'save' ? 'Saqlanmoqda...' : 'Saqlash'}</button>
      </div>

      <div className="card form">
        <h3>Bu qanday ishlaydi?</h3>
        <p>Siz bir marta sozlaysiz — keyin hammasi <b>o'zi ketadi</b>. Admin tugma bosib xabar yozmaydi.</p>
        <ul className="steps-list big-list">
          <li><b>Saytdagi buyurtma:</b> SMS yoqilgan bo'lsa telefoniga, email sozlangan va yoqilgan bo'lsa pochtasiga buyurtma <b>qabul/tasdiqlanganda</b>, kitoblar <b>tayyorlanayotganda</b>, filialdan <b>olishga tayyor</b> bo'lganda, <b>topshirilganda</b> yoki <b>bekor qilinganda</b> xabar yuboriladi. To'lov tekshiruvi haqida SMS/email ketmaydi.</li>
          <li><b>Ustoz buyurtmalari:</b> qabul qilinganda, bekor qilinganda yoki tayyor bo'lish sanasi o'zgarganda SMS/email yuboriladi.</li>
          <li><b>Sizga (adminga):</b> yangi buyurtma, karta orqali to'lov haqida email yoki Telegramga xabar keladi.</li>
        </ul>
        <div className="status-row">
          <span className={`status-pill ${s.smtp_enabled === '1' ? 'on' : ''}`}>✉️ Email: {s.smtp_enabled === '1' ? 'yoqilgan' : 'o\'chiq'}</span>
          <span className={`status-pill ${s.sms_enabled === '1' ? 'on' : ''}`}>📱 SMS: {s.sms_enabled === '1' ? 'yoqilgan' : 'o\'chiq'}</span>
          <span className={`status-pill ${s.tg_enabled === '1' ? 'on' : ''}`}>✈️ Telegram: {s.tg_enabled === '1' ? 'yoqilgan' : 'o\'chiq'}</span>
        </div>
      </div>

      {/* ---------------- EMAIL ---------------- */}
      <div className="card form">
        <div className="row between">
          <h3>✉️ Email orqali yuborish <span className="tag-auto">bepul · eng oson</span></h3>
          <label className="switch"><input type="checkbox" checked={s.smtp_enabled === '1'} onChange={tog('smtp_enabled')} /> {s.smtp_enabled === '1' ? 'Yoqilgan' : 'O\'chiq'}</label>
        </div>
        <p className="muted small">Xatlar sizning pochtangizdan ustozlarning emailiga ketadi. Pastda Gmail uchun qadamlar:</p>
        <ol className="num-steps">
          <li><span>Gmail hisobingizda <b>«2 bosqichli tekshiruv»</b>ni yoqing: <a className="link" href="https://myaccount.google.com/security" target="_blank" rel="noreferrer">myaccount.google.com/security</a></span></li>
          <li><span><a className="link" href="https://myaccount.google.com/apppasswords" target="_blank" rel="noreferrer">myaccount.google.com/apppasswords</a> sahifasini oching, nom yozing (masalan: <i>kitob sayti</i>) va <b>«Yaratish»</b>ni bosing. Google <b>16 harfli parol</b> ko'rsatadi — uni nusxalang.</span></li>
          <li><span>Pastga <b>Gmail manzilingizni</b> va shu <b>16 harfli parolni</b> yozing (oddiy Gmail parolingiz emas!).</span></li>
          <li><span><b>«Saqlash va sinab ko'rish»</b>ni bosing. Sinov xati o'zingizga keladi — kelsa, hammasi tayyor.</span></li>
        </ol>
        <div className="grid-2">
          <label>Pochta xizmati
            <select className="input" value={provider} onChange={pickProvider}>
              {Object.entries(MAIL).map(([k, m]) => <option key={k} value={k}>{m.label}</option>)}
            </select>
          </label>
          <label>Sizning email manzilingiz
            <input className="input" type="email" value={s.smtp_user} onChange={set('smtp_user')} placeholder="ism@gmail.com" autoComplete="off" />
          </label>
          <label>16 harfli ilova paroli
            <input className="input" type="password" value={s.smtp_pass} onChange={set('smtp_pass')} placeholder="abcd efgh ijkl mnop" autoComplete="new-password" />
          </label>
          <label>Yangi buyurtma xabari qaysi emailga kelsin?
            <input className="input" type="email" value={s.admin_email} onChange={set('admin_email')} placeholder="bo'sh qoldirsangiz — yuqoridagi email" />
          </label>
        </div>
        {provider === 'other' && (
          <div className="grid-2">
            <label>Pochta serveri (SMTP) <input className="input" value={s.smtp_host} onChange={set('smtp_host')} placeholder="smtp.pochta.uz" /></label>
            <label>Port <input className="input" value={s.smtp_port} onChange={set('smtp_port')} placeholder="587" /></label>
          </div>
        )}
        <details className="more">
          <summary>Qo'shimcha sozlamalar</summary>
          <div className="form">
            <div className="grid-2">
              <label>Pochta serveri <input className="input" value={s.smtp_host} onChange={set('smtp_host')} /></label>
              <label>Port <input className="input" value={s.smtp_port} onChange={set('smtp_port')} /></label>
            </div>
            <label>Xat kimdan kelgan deb ko'rinsin (shart emas) <input className="input" value={s.smtp_from} onChange={set('smtp_from')} placeholder="Young Adults Books <ism@gmail.com>" /></label>
          </div>
        </details>
        <div className="row wrap">
          <button className="btn btn-primary" disabled={!!busy || !emailReady} onClick={connect('email', () => api.post('/api/admin/settings/test/email', {}), 'smtp_enabled', (r) => `Tayyor! Sinov xati ${r.to} manziliga yuborildi. Pochtangizni (Spam papkasini ham) tekshiring. Email yoqildi.`)}>
            {busy === 'email' ? 'Tekshirilmoqda...' : 'Saqlash va sinab ko\'rish'}
          </button>
          {!emailReady && <span className="muted small">Avval email va parolni yozing</span>}
        </div>
        <Result r={res.email} />
      </div>

      {/* ---------------- SMS ---------------- */}
      <div className="card form">
        <div className="row between">
          <h3>📱 SMS orqali yuborish <span className="tag-auto">Eskiz.uz · pullik</span></h3>
          <label className="switch"><input type="checkbox" checked={s.sms_enabled === '1'} onChange={tog('sms_enabled')} /> {s.sms_enabled === '1' ? 'Yoqilgan' : 'O\'chiq'}</label>
        </div>
        <p className="muted small">SMS yuborish uchun O'zbekistondagi <b>Eskiz</b> xizmatidan foydalanamiz. Har bir SMS uchun kam miqdorda pul ketadi.</p>
        <ol className="num-steps">
          <li><span><a className="link" href="https://eskiz.uz" target="_blank" rel="noreferrer">eskiz.uz</a> saytida ro'yxatdan o'ting va kabinetga kiring.</span></li>
          <li><span>Kabinetda <b>hisobni to'ldiring</b>. Shuningdek, quyidagi «Qo'shimcha sozlamalar»dagi <b>xabar matnlarini</b> Eskiz kabinetida tasdiqlatib qo'ying — tasdiqlanmagan matn yuborilmaydi.</span></li>
          <li><span>Pastga Eskiz kabinetiga kirishda ishlatadigan <b>email</b> va <b>parolni</b> yozing.</span></li>
          <li><span>O'zingizning telefon raqamingizni yozib <b>«Saqlash va sinab ko'rish»</b>ni bosing — SMS kelsa, tayyor.</span></li>
        </ol>
        <div className="alert warn">Eslatma: yangi Eskiz hisobi ba'zan <b>sinov rejimida</b> bo'ladi — bunda faqat o'zingizning raqamingizga sinov SMS boradi. Ustozlarga haqiqiy SMS ketishi uchun hisobni to'ldiring va matnni tasdiqlating.</div>
        <div className="grid-2">
          <label>Eskiz email <input className="input" type="email" value={s.sms_email} onChange={set('sms_email')} autoComplete="off" /></label>
          <label>Eskiz paroli <input className="input" type="password" value={s.sms_password} onChange={set('sms_password')} autoComplete="new-password" /></label>
          <label className="span-2">Sinov SMS yuboriladigan telefon raqam <input className="input" type="tel" inputMode="tel" value={testPhone} onChange={(e) => setTestPhone(e.target.value)} placeholder="+998 90 123 45 67" /></label>
        </div>
        <details className="more">
          <summary>Qo'shimcha: xabar matnlari va jo'natuvchi nomi</summary>
          <div className="form">
            <p className="muted small">Matn ichida shu so'zlarni ishlatish mumkin — yuborilganda o'rniga haqiqiysi qo'yiladi: <code>{'{name}'}</code> ustoz ismi, <code>{'{id}'}</code> buyurtma raqami, <code>{'{book}'}</code> kitob va soni, <code>{'{ready}'}</code> tayyor bo'lish sanasi, <code>{'{address}'}</code> filial.</p>
            {[['tpl_confirmed', 'Buyurtma qabul qilinganda'], ['tpl_packing', 'Kitoblar tayyorlanayotganda'], ['tpl_shipping', 'Filialdan olishga tayyor bo\'lganda'], ['tpl_delivered', 'Buyurtma topshirilganda'], ['tpl_cancelled', 'Buyurtma bekor qilinganda'], ['tpl_date_changed', 'Ustoz buyurtmasi sanasi o\'zgarganda']].map(([k, l]) => (
              <label key={k}>{l}
                <textarea className="input" rows="2" value={s[k]} onChange={set(k)} />
                <span className="hint">Namuna: <i>{preview(s[k])}</i> · {preview(s[k]).length} belgi{preview(s[k]).length > 160 ? ' (160 dan oshsa SMS 2 ta bo\'lib ketadi)' : ''}</span>
              </label>
            ))}
            <label>Jo'natuvchi nomi <input className="input" value={s.sms_from} onChange={set('sms_from')} placeholder="4546" /><span className="hint">Eskiz bergan nom. Bilmasangiz, <b>4546</b> qoldiring.</span></label>
          </div>
        </details>
        <div className="row wrap">
          <button className="btn btn-primary" disabled={!!busy || !smsReady || !testPhone} onClick={connect('sms', () => api.post('/api/admin/settings/test/sms', { phone: testPhone }), 'sms_enabled', () => 'Tayyor! Sinov SMS yuborildi. SMS yoqildi.')}>
            {busy === 'sms' ? 'Tekshirilmoqda...' : 'Saqlash va sinab ko\'rish'}
          </button>
          {(!smsReady || !testPhone) && <span className="muted small">Avval Eskiz email, parol va telefon raqamni yozing</span>}
        </div>
        <Result r={res.sms} />
      </div>

      {/* ---------------- TELEGRAM (ixtiyoriy) ---------------- */}
      <div className="card">
        <details className="more">
          <summary>✈️ Telegram — faqat admin uchun (ixtiyoriy, bepul)</summary>
          <div className="form">
            <label className="switch"><input type="checkbox" checked={s.tg_enabled === '1'} onChange={tog('tg_enabled')} /> {s.tg_enabled === '1' ? 'Yoqilgan' : 'O\'chiq'}</label>
            <ol className="num-steps">
              <li><span>Telegramda <b>@BotFather</b> ga kiring → <code>/newbot</code> → bot nomini bering → <b>token</b>ni oling.</span></li>
              <li><span>Tokenni pastga yozing va «Saqlash»ni bosing.</span></li>
              <li><span>Yangi botingizni Telegramda oching va <b>Start</b> bosing.</span></li>
              <li><span>«Chat ID ni topish»ni, so'ng «Sinab ko'rish»ni bosing.</span></li>
            </ol>
            <div className="grid-2">
              <label>Bot tokeni <input className="input" type="password" value={s.tg_token} onChange={set('tg_token')} placeholder="123456:ABC-DEF..." autoComplete="off" /></label>
              <label>Chat ID lar <input className="input" value={s.tg_chat_ids} onChange={set('tg_chat_ids')} placeholder="avtomatik topiladi" /></label>
            </div>
            <div className="row wrap">
              <button className="btn btn-ghost btn-sm" disabled={!!busy} onClick={connect('tgd', () => api.post('/api/admin/settings/telegram-detect'), null, (r) => `Topildi: ${r.names.join(', ')}`)}>🔎 Chat ID ni topish</button>
              <button className="btn btn-primary btn-sm" disabled={!!busy} onClick={connect('tgt', () => api.post('/api/admin/settings/test/telegram'), null, () => 'Telegramga sinov xabari yuborildi')}>Sinab ko'rish</button>
            </div>
            <Result r={res.tgd} /><Result r={res.tgt} />
          </div>
        </details>
      </div>

      <div className="card form">
        <h3>🔔 Brauzer bildirishnomasi</h3>
        <p className="muted small">Boshqaruv paneli ochiq tursa (boshqa oynada bo'lsa ham), yangi buyurtmada tovush va xabar chiqadi.</p>
        <div><button className="btn btn-ghost btn-sm" onClick={enableBrowser}>Bildirishnomani yoqish</button></div>
      </div>

      <div className="card">
        <div className="row between"><h3>Yuborilgan xabarlar</h3><button className="btn btn-ghost btn-sm" onClick={load}>Yangilash</button></div>
        <p className="muted small">Qaysi xabar kimga ketgani va ketmagan bo'lsa sababi shu yerda ko'rinadi.</p>
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Sana</th><th>Kanal</th><th>Kimga</th><th>Natija</th><th>Matn</th></tr></thead>
            <tbody>
              {log.map((l) => (
                <tr key={l.id}>
                  <td>{fmtDate(l.created_at)}</td><td>{CH[l.channel] || l.channel}</td><td>{l.to_addr}</td>
                  <td>{l.ok ? <span className="badge b-green">Yuborildi</span> : <span className="badge b-red" style={{ whiteSpace: 'normal' }}>Yuborilmadi: {l.error}</span>}</td>
                  <td className="muted">{l.text.slice(0, 70)}</td>
                </tr>
              ))}
              {log.length === 0 && <tr><td colSpan="5" className="muted center">Hali xabar yuborilmagan</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
