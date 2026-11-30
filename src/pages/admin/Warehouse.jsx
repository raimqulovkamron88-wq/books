import { useCallback, useEffect, useState } from 'react';
import { api } from '../../api.js';
import { useLive } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { Modal, Spinner } from '../../components/common.jsx';
import { fmtDate, money, REASON } from '../../utils.js';

export default function Warehouse() {
  const [data, setData] = useState(null);
  const [q, setQ] = useState('');
  const [onlyLow, setOnlyLow] = useState(false);
  const [adj, setAdj] = useState(null);
  const toast = useToast();

  const load = useCallback(() => api.get('/api/admin/warehouse').then(setData), []);
  useEffect(() => { load(); }, [load]);
  useLive(['books:changed', 'orders:new', 'orders:updated', 'warehouse:changed'], load);

  const submit = async (e) => {
    e.preventDefault();
    try {
      await api.post(`/api/admin/warehouse/${adj.book.id}/adjust`, { delta: adj.sign * Number(adj.qty), note: adj.note });
      toast('Ombor yangilandi', 'success'); setAdj(null);
    } catch (er) { toast(er.message, 'error'); }
  };

  if (!data) return <Spinner />;
  const items = data.items.filter((b) => `${b.title} ${b.author}`.toLowerCase().includes(q.toLowerCase()) && (!onlyLow || b.stock <= b.min_stock));
  const totalUnits = data.items.reduce((s, b) => s + b.stock, 0);
  const costValue = data.items.reduce((s, b) => s + b.stock * b.cost_price, 0);
  const saleValue = data.items.reduce((s, b) => s + b.stock * b.price, 0);
  const low = data.items.filter((b) => b.stock <= b.min_stock);

  return (
    <>
      <div className="admin-head"><h1>Ombor</h1><span className="live-dot">● Jonli</span></div>
      <div className="stat-grid">
        <div className="card stat c-blue"><span className="stat-icon">📦</span><div><p className="muted">Jami dona</p><h3>{totalUnits}</h3></div></div>
        <div className="card stat c-green"><span className="stat-icon">🏷</span><div><p className="muted">Tannarx qiymati</p><h3>{money(costValue)}</h3></div></div>
        <div className="card stat c-yellow"><span className="stat-icon">💵</span><div><p className="muted">Sotuv qiymati</p><h3>{money(saleValue)}</h3></div></div>
      </div>

      {false && (
        <div className="alert warn">
          <b>Diqqat!</b> Quyidagi kitoblar kam qolgan: {low.map((b) => `${b.title} (${b.stock})`).join(', ')}
        </div>
      )}

      <div className="filters">
        <input className="input" placeholder="🔍 Qidirish..." value={q} onChange={(e) => setQ(e.target.value)} />
      </div>

      <div className="card table-wrap">
        <table className="table">
          <thead><tr><th>Kitob</th><th>Javon</th><th>Qoldiq</th><th>Min.</th><th>Sotilgan</th><th>Tannarx</th><th>Sotuv narxi</th><th>Qiymati</th><th /></tr></thead>
          <tbody>
            {items.map((b) => {
              const pct = Math.min(100, (b.stock / Math.max(b.min_stock * 3, 1)) * 100);
              const lvl = b.stock === 0 ? 'out' : b.stock <= b.min_stock ? 'low' : 'ok';
              return (
                <tr key={b.id}>
                  <td><b>{b.title}</b><br /><small className="muted">{b.author}</small></td>
                  <td>{b.shelf || '—'}</td>
                  <td style={{ minWidth: 120 }}>
                    <b>{b.stock}</b> dona
                    <div className={`meter m-${lvl}`}><div style={{ width: `${pct}%` }} /></div>
                  </td>
                  <td>{b.min_stock}</td><td>{b.sold}</td>
                  <td>{money(b.cost_price)}</td><td>{money(b.price)}</td><td>{money(b.stock * b.cost_price)}</td>
                  <td className="actions">
                    <button className="btn btn-primary btn-sm" onClick={() => setAdj({ book: b, sign: 1, qty: 10, note: '' })}>+ Kirim</button>
                    <button className="btn btn-ghost btn-sm" onClick={() => setAdj({ book: b, sign: -1, qty: 1, note: '' })}>− Chiqim</button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="card">
        <h3>Ombor harakatlari tarixi</h3>
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Sana</th><th>Kitob</th><th>Turi</th><th>O'zgarish</th><th>Izoh</th></tr></thead>
            <tbody>
              {data.movements.map((m) => (
                <tr key={m.id}>
                  <td>{fmtDate(m.created_at)}</td><td>{m.title}</td><td>{REASON[m.reason] || m.reason}</td>
                  <td><b className={m.delta > 0 ? 'ok-text' : 'bad-text'}>{m.delta > 0 ? `+${m.delta}` : m.delta}</b></td><td className="muted">{m.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {adj && (
        <Modal title={`${adj.sign > 0 ? 'Kirim' : 'Chiqim'}: ${adj.book.title}`} onClose={() => setAdj(null)}>
          <form className="form" onSubmit={submit}>
            <p className="muted">Hozirgi qoldiq: <b>{adj.book.stock}</b> dona</p>
            <label>Miqdor <input type="number" min="1" required className="input" value={adj.qty} onChange={(e) => setAdj({ ...adj, qty: e.target.value })} /></label>
            <label>Izoh <input className="input" value={adj.note} onChange={(e) => setAdj({ ...adj, note: e.target.value })} placeholder="Yetkazib beruvchi, sabab..." /></label>
            <button className={`btn ${adj.sign > 0 ? 'btn-primary' : 'btn-accent'}`}>Tasdiqlash</button>
          </form>
        </Modal>
      )}
    </>
  );
}
