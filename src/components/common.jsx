import { useEffect, useState } from 'react';
import { PAY_STATE, STATUS, fmtCard } from '../utils.js';

export function BookCover({ book, size = 'md' }) {
  return (
    <div className={`cover cover-${size}`} style={{ background: `linear-gradient(145deg, ${book.cover_a}, ${book.cover_b})` }}>
      <span className="cover-spine" />
      <span className="cover-title">{book.title}</span>
      {book.author && <span className="cover-author">{book.author}</span>}
    </div>
  );
}

export function StatusBadge({ status }) {
  const s = STATUS[status] || { label: status, cls: '' };
  return <span className={`badge ${s.cls}`}>{s.label}</span>;
}

export function Modal({ title, onClose, children, wide }) {
  useEffect(() => {
    const h = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [onClose]);
  return (
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${wide ? 'modal-wide' : ''}`}>
        <div className="modal-head">
          <h3>{title}</h3>
          <button className="icon-btn" onClick={onClose} aria-label="Yopish">✕</button>
        </div>
        {children}
      </div>
    </div>
  );
}

export const Spinner = () => <div className="spinner" />;
export const Empty = ({ icon = '📭', text }) => (
  <div className="empty"><div className="empty-icon">{icon}</div><p>{text}</p></div>
);

export function PayBadge({ order }) {
  if (order.status === 'cancelled') {
    if (order.refund_state === 'pending') return <span className="badge b-orange">↩ Pul qaytarilishi kerak</span>;
    if (order.refund_state === 'refunded') return <span className="badge b-green">↩ Pul qaytarildi</span>;
    return null;
  }
  const k = order.paid ? 'paid' : (order.pay_state || 'unpaid');
  const p = PAY_STATE[k];
  return <span className={`badge ${p.cls}`}>{order.payment === 'card' ? '💳' : '💵'} {k === 'unpaid' && order.payment === 'cash' ? 'Naqd — olganda to\'lanadi' : p.label}</span>;
}

// chiroyli karta ko'rinishi
export function CardVisual({ number, holder, bank }) {
  return (
    <div className="bank-card">
      <div className="bank-top"><span className="bank-chip" /><span className="bank-name">{bank || 'Bank kartasi'}</span></div>
      <div className="bank-number">{fmtCard(number)}</div>
      <div className="bank-bottom"><small>Karta egasi</small><b>{holder || '—'}</b></div>
    </div>
  );
}

export function CopyButton({ text, label = 'Nusxa olish', done = 'Nusxa olindi ✓' }) {
  const [ok, setOk] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); } catch {
      const t = document.createElement('textarea'); t.value = text; document.body.appendChild(t); t.select();
      try { document.execCommand('copy'); } catch { /* ruxsat yo'q */ } t.remove();
    }
    setOk(true); setTimeout(() => setOk(false), 2000);
  };
  return <button type="button" className={`btn btn-ghost btn-sm ${ok ? 'copied' : ''}`} onClick={copy}>{ok ? done : `📋 ${label}`}</button>;
}
