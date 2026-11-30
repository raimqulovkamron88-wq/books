import { useEffect, useState } from 'react';
import { api } from '../../api.js';
import { useToast } from '../../context/ToastContext.jsx';
import { CardVisual, Spinner } from '../../components/common.jsx';

export default function PaySettings() {
  const [s, setS] = useState(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  useEffect(() => { api.get('/api/admin/payment-settings').then(setS); }, []);
  if (!s) return <Spinner />;
  const set = (k) => (e) => setS({ ...s, [k]: e.target.value });

  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    try { await api.put('/api/admin/payment-settings', s); toast('Saqlandi. Endi ustozlar karta orqali to\'lay oladi', 'success'); } catch (er) { toast(er.message, 'error'); }
    setBusy(false);
  };

  return (
    <>
      <div className="admin-head"><h1>Karta to'lovi</h1></div>
      <div className="two-col">
        <form className="card form" onSubmit={save}>
          <label className="check big"><input type="checkbox" checked={s.enabled} onChange={(e) => setS({ ...s, enabled: e.target.checked })} /> Karta orqali to'lashni yoqish</label>
          <label>Karta raqami <input className="input" inputMode="numeric" value={s.number} onChange={set('number')} placeholder="8600 1234 5678 9012" />
            <span className="hint">Pul tushadigan karta (Uzcard yoki Humo). Faqat raqamlarni yozing.</span></label>
          <label>Karta egasining ismi <input className="input" value={s.holder} onChange={set('holder')} placeholder="ALIYEV VALI" /></label>
          <label>Bank nomi <span className="hint inline">(shart emas)</span> <input className="input" value={s.bank} onChange={set('bank')} placeholder="Masalan: Kapitalbank" /></label>
          <label>Ustozga qo'shimcha xabar <span className="hint inline">(shart emas)</span> <input className="input" value={s.note} onChange={set('note')} placeholder="Masalan: Izohga buyurtma raqamini yozing" /></label>
          <button className="btn btn-primary btn-lg" disabled={busy}>{busy ? 'Saqlanmoqda...' : 'Saqlash'}</button>
        </form>
        <div className="stack">
          <div className="card">
            <h3>Ustoz shunday ko'radi</h3>
            <CardVisual number={s.number || '0000000000000000'} holder={s.holder} bank={s.bank} />
          </div>
          <div className="card">
            <h3>Bu qanday ishlaydi?</h3>
            <ol className="steps-list big-list">
              <li>Ustoz buyurtma berayotganda «Karta orqali» ni tanlaydi.</li>
              <li>Saytda sizning karta raqamingiz chiqadi. U pulni o'tkazib, chek rasmini yuklaydi.</li>
              <li>Sizga xabar keladi. <b>Buyurtmalar</b> bo'limida chekni ko'rasiz.</li>
              <li>Pul kartangizga tushganini tekshirib, «Pul tushdi» tugmasini bosasiz.</li>
            </ol>
            <p className="muted small">Ustozning karta ma'lumotlari saytda saqlanmaydi — faqat sizning karta raqamingiz ko'rsatiladi.</p>
          </div>
        </div>
      </div>
    </>
  );
}
