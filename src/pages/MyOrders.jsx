import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useLive } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { Empty, PayBadge, Spinner, StatusBadge } from '../components/common.jsx';
import { FLOW as STEPS, fmtDate, fmtDay, money, STATUS, STATUS_HELP } from '../utils.js';

const daysBetween = (from, to) => {
  const a = Date.parse(`${String(from || '').slice(0, 10)}T00:00:00Z`);
  const b = Date.parse(`${String(to || '').slice(0, 10)}T00:00:00Z`);
  return Number.isFinite(a) && Number.isFinite(b) ? Math.max(0, Math.round((b - a) / 86400000)) : null;
};

export default function MyOrders() {
  const [orders, setOrders] = useState(null);
  const toast = useToast();
  const load = useCallback(() => api.get('/api/orders/my').then(setOrders), []);
  useEffect(() => { load(); }, [load]);
  useLive(['orders:updated', 'orders:changed'], load);

  const cancel = async (o) => {
    const paidMsg = (o.paid || o.pay_state !== 'unpaid') ? '\n\nSiz to\'lov qilgansiz — pul kartangizga qaytariladi.' : '';
    const reason = prompt(`Buyurtma #${o.id} ni bekor qilmoqchimisiz?${paidMsg}\n\nSababini yozing (shart emas):`, '');
    if (reason === null) return;
    try { await api.post(`/api/orders/${o.id}/cancel`, { reason }); toast('Buyurtma bekor qilindi', 'info'); } catch (e) { toast(e.message, 'error'); }
  };

  if (!orders) return <Spinner />;
  return (
    <div className="container section narrow-wide">
      <h1 className="page-title">Buyurtmalarim</h1>
      {orders.length === 0 ? (
        <>
          <Empty icon="📦" text="Siz hali buyurtma bermagansiz" />
          <div className="center"><Link to="/books" className="btn btn-primary btn-lg">Kitob tanlash</Link></div>
        </>
      ) : orders.map((o) => {
        const needPay = o.payment === 'card' && !o.paid && o.status !== 'cancelled';
        return (
          <div className="card order" key={o.id}>
            <div className="order-head">
              <div><b className="big">Buyurtma #{o.id}</b> <span className="muted">· {fmtDate(o.created_at)}</span></div>
              <div className="row wrap"><StatusBadge status={o.status} /><PayBadge order={o} /></div>
            </div>

            <p className={`status-help ${o.status}`}>{STATUS[o.status]?.icon} {STATUS_HELP[o.status]}</p>
            {o.ready_on && o.status !== 'cancelled' && (
              <div className="courier-box">📅 Kitob tayyor bo'lish sanasi: <b>{fmtDay(o.ready_on)}</b>
                {daysBetween(o.created_at, o.ready_on) !== null && <> · buyurtmadan {daysBetween(o.created_at, o.ready_on) === 0 ? 'shu kuni' : `${daysBetween(o.created_at, o.ready_on)} kunda`}</>}
              </div>
            )}

            {needPay && o.pay_state === 'unpaid' && (
              <div className="pay-banner">
                <div><b>To'lov kutilmoqda</b><br /><span className="muted">{o.pay_note ? `Tasdiqlanmadi: ${o.pay_note}` : 'Kartaga pul o\'tkazing va chekni yuboring.'}</span></div>
                <Link to={`/pay/${o.id}`} className="btn btn-accent">To'lashga o'tish →</Link>
              </div>
            )}
            {needPay && o.pay_state === 'checking' && (
              <div className="pay-banner wait"><div><b>To'lovingiz tekshirilmoqda</b><br /><span className="muted">Tez orada tasdiqlanadi.</span></div></div>
            )}

            {o.status !== 'cancelled' && (
              <div className="steps five">
                {STEPS.map((s, i) => (
                  <div key={s} className={`step ${STEPS.indexOf(o.status) >= i ? 'done' : ''}`}><i>{i + 1}</i><span>{STATUS[s].label}</span></div>
                ))}
              </div>
            )}
            {o.status === 'shipping' && <div className="courier-box">🏫 Kitoblaringizni <b>{o.address}</b> filialidan olib keting.</div>}
            {o.refund_state === 'pending' && <div className="pay-banner wait"><div><b>↩ Pulingiz qaytariladi</b><br /><span className="muted">{money(o.refund_amount)} tez orada kartangizga qaytariladi.</span></div></div>}
            {o.refund_state === 'refunded' && <p className="status-help delivered">↩ {money(o.refund_amount)} sizga qaytarildi{o.refund_note ? ` (${o.refund_note})` : ''}.</p>}
            {o.status === 'cancelled' && o.cancel_reason && <p className="muted">Sababi: {o.cancel_reason}</p>}
            <table className="table">
              <tbody>
                {o.items.map((it) => (
                  <tr key={it.book_id}><td>{it.title}</td><td>{it.qty} × {money(it.price)}</td><td className="r">{money(it.qty * it.price)}</td></tr>
                ))}
              </tbody>
            </table>
            {o.events?.length > 1 && (
              <details>
                <summary className="link">Buyurtma tarixini ko'rish</summary>
                <ul className="timeline">
                  {o.events.map((e, i) => <li key={i} className={e.status === 'cancelled' ? 'cancelled' : ''}><i />{e.note}<small>{fmtDate(e.created_at)}</small></li>)}
                </ul>
              </details>
            )}
            <div className="order-foot">
              <span className="muted">🏫 {o.address} · 📞 {o.phone}</span>
              <div className="row">
                <strong className="big">{money(o.total)}</strong>
                {['new', 'confirmed'].includes(o.status) && <button className="btn btn-ghost btn-sm danger-text" onClick={() => cancel(o)}>Bekor qilish</button>}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
