import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useCart } from '../context/CartContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import Steps from '../components/Steps.jsx';
import { money } from '../utils.js';

export default function Checkout() {
  const { user } = useAuth();
  const { items, total, clear } = useCart();
  const toast = useToast();
  const nav = useNavigate();
  const [branches, setBranches] = useState([]);
  const [f, setF] = useState({ address: user.branch || '', phone: user.phone || '', note: '', payment: 'cash' }); // ustozning filiali oldindan tanlangan
  const [card, setCard] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  useEffect(() => { api.get('/api/branches').then(setBranches).catch(() => {}); }, []);
  useEffect(() => { api.get('/api/payment-info').then(setCard).catch(() => setCard({ enabled: false })); }, []);

  if (items.length === 0) return <Navigate to="/cart" replace />;

  const submit = async (e) => {
    e.preventDefault();
    if (!f.address) { setErr('Filialni tanlang'); return; }
    setErr(''); setBusy(true);
    try {
      const o = await api.post('/api/orders', { ...f, items: items.map((i) => ({ bookId: i.id, qty: i.qty })) });
      clear();
      if (f.payment === 'card') {
        toast('Buyurtma qabul qilindi. Endi to\'lovni amalga oshiring', 'success');
        nav(`/pay/${o.id}`, { replace: true });
      } else {
        toast(`Buyurtma #${o.id} qabul qilindi!`, 'success');
        nav('/orders', { replace: true });
      }
    } catch (e2) { setErr(e2.message); } finally { setBusy(false); }
  };

  const cardOk = card?.enabled;

  return (
    <div className="container section narrow-wide">
      <Steps current={1} />
      <h1 className="page-title">Buyurtmani rasmiylashtirish</h1>
      <div className="cart-layout">
        <form className="stack" onSubmit={submit}>
          <section className="card form block-step">
            <h3><span className="num">1</span> Kitoblarni qaysi filialdan olasiz?</h3>
            <div className="pay-opts">
              {branches.map((b) => (
                <label key={b} className={`pay-opt ${f.address === b ? 'active' : ''}`}>
                  <input type="radio" name="branch" required checked={f.address === b} onChange={() => setF({ ...f, address: b })} />
                  <span className="pay-ico">🏫</span>
                  <span><b>{b.split(' (')[0]}</b><small>{b.includes('(') ? b.slice(b.indexOf('(') + 1, -1) : ''}</small></span>
                </label>
              ))}
            </div>
            <label>Telefon raqamingiz
              <input className="input" type="tel" required value={f.phone} onChange={set('phone')} placeholder="+998 90 123 45 67" />
              <span className="hint">Kitoblar tayyor bo'lganda shu raqamga xabar beramiz</span>
            </label>
            <label>Qo'shimcha izoh <span className="hint inline">(shart emas)</span>
              <input className="input" value={f.note} onChange={set('note')} placeholder="Masalan: ertaga darsdan keyin olaman" />
            </label>
          </section>

          <section className="card block-step">
            <h3><span className="num">2</span> Qanday to'laysiz?</h3>
            <div className="pay-opts">
              <label className={`pay-opt ${f.payment === 'cash' ? 'active' : ''}`}>
                <input type="radio" name="pay" checked={f.payment === 'cash'} onChange={() => setF({ ...f, payment: 'cash' })} />
                <span className="pay-ico">💵</span>
                <span><b>Naqd pul</b><small>Kitoblarni filialdan olganingizda to'laysiz</small></span>
              </label>
              <label className={`pay-opt ${f.payment === 'card' ? 'active' : ''} ${cardOk ? '' : 'off'}`}>
                <input type="radio" name="pay" disabled={!cardOk} checked={f.payment === 'card'} onChange={() => setF({ ...f, payment: 'card' })} />
                <span className="pay-ico">💳</span>
                <span><b>Karta orqali</b>
                  <small>{cardOk ? 'Bizning kartaga pul o\'tkazasiz. Karta raqamini keyingi sahifada ko\'rasiz' : 'Hozircha mavjud emas'}</small>
                </span>
              </label>
            </div>
            {f.payment === 'card' && <p className="help-box">👉 «Tasdiqlash» tugmasini bosganingizdan keyin karta raqami chiqadi. Pulni o'tkazib, chekni shu saytga yuklaysiz.</p>}
          </section>

          {err && <div className="alert">{err}</div>}
          <button className="btn btn-accent btn-lg block" disabled={busy}>{busy ? 'Yuborilmoqda...' : `Buyurtmani tasdiqlash — ${money(total)}`}</button>
          <Link to="/cart" className="link center">← Savatga qaytish</Link>
        </form>

        <aside className="card summary">
          <h3>Buyurtmangiz</h3>
          {items.map((i) => (
            <div className="sum-row" key={i.id}><span>{i.title} <span className="muted">× {i.qty}</span></span><b>{money(i.price * i.qty)}</b></div>
          ))}
          <div className="sum-row total"><span>Jami to'lov</span><b>{money(total)}</b></div>
        </aside>
      </div>
    </div>
  );
}
