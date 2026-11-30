import { useCallback, useEffect, useState } from 'react';
import { api } from '../../api.js';
import { useLive } from '../../context/AuthContext.jsx';
import { Spinner } from '../../components/common.jsx';
import { money, num, todayStr } from '../../utils.js';

const monthRange = (m) => {
  const [y, mo] = m.split('-').map(Number);
  return { from: `${m}-01`, to: `${m}-${String(new Date(y, mo, 0).getDate()).padStart(2, '0')}` };
};

export default function Report() {
  const [month, setMonth] = useState(todayStr().slice(0, 7)); // '' = hammasi
  const [d, setD] = useState(null);
  const load = useCallback(() => {
    const p = month ? new URLSearchParams(monthRange(month)) : '';
    return api.get(`/api/admin/report?${p}`).then(setD);
  }, [month]);
  useEffect(() => { load(); }, [load]);
  useLive(['orders:updated', 'orders:new', 'expenses:changed', 'warehouse:changed', 'books:changed'], load);

  if (!d) return <Spinner />;
  const { money: m, books, materials: mat } = d;
  const income = m.incomeCash + m.incomeCard;
  const expense = m.expCash + m.expCard;
  const profit = income - expense;
  const bad = books.filter((b) => b.mismatch);
  const tot = books.reduce((a, b) => ({
    produced: a.produced + b.produced + b.manual_in, sold: a.sold + b.sold, off: a.off + b.written_off, stock: a.stock + b.stock, income: a.income + b.income,
  }), { produced: 0, sold: 0, off: 0, stock: 0, income: 0 });

  return (
    <>
      <div className="admin-head">
        <h1>Hisobot</h1>
        <div className="row">
          <input type="month" className="input" style={{ maxWidth: 190 }} value={month} onChange={(e) => setMonth(e.target.value)} />
          <button className={`chip-btn ${month === '' ? 'active' : ''}`} onClick={() => setMonth('')}>Barcha vaqt</button>
        </div>
      </div>

      <div className="card">
        <h3>💰 Pul hisobi {month ? `(${month})` : '(barcha vaqt)'}</h3>
        <table className="table">
          <thead><tr><th /><th className="r">Naqd</th><th className="r">Karta</th><th className="r">Jami</th></tr></thead>
          <tbody>
            <tr><td>Tushum (to'langan buyurtmalar)</td><td className="r">{money(m.incomeCash)}</td><td className="r">{money(m.incomeCard)}</td><td className="r"><b className="ok-text">+{money(income)}</b></td></tr>
            <tr><td>Chiqim: siyoh</td><td colSpan="2" /><td className="r">−{money(m.inkSpent)}</td></tr>
            <tr><td>Chiqim: A4 qog'oz</td><td colSpan="2" /><td className="r">−{money(m.paperSpent)}</td></tr>
            <tr><td>Chiqim jami</td><td className="r">{money(m.expCash)}</td><td className="r">{money(m.expCard)}</td><td className="r"><b className="bad-text">−{money(expense)}</b></td></tr>
            <tr><td><b>Sof foyda</b></td><td className="r">{money(m.incomeCash - m.expCash)}</td><td className="r">{money(m.incomeCard - m.expCard)}</td><td className="r"><b className={profit >= 0 ? 'ok-text' : 'bad-text'}>{money(profit)}</b></td></tr>
          </tbody>
        </table>
        <p className="muted small">Naqd ustuni — kassadagi pul o'zgarishi, karta ustuni — kartadagi. Hali to'lanmagan buyurtmalar: <b>{money(m.pending)}</b> (tushumga kirmagan).</p>
      </div>

      <div className="card">
        <h3>📚 Kitoblar balansi</h3>
        {bad.length > 0
          ? <div className="alert">Diqqat! Ombor qoldig'i harakatlar tarixiga mos kelmaydi: {bad.map((b) => b.title).join(', ')}</div>
          : <p className="muted small ok-text">✔ Barcha kitoblar bo'yicha: chiqarilgan + kirim − sotilgan − chiqim = qoldiq mos keladi.</p>}
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Kitob</th><th className="r">Chiqarilgan</th><th className="r">Kirim (qo'lda)</th><th className="r">Sotilgan</th><th className="r">Chiqim</th><th className="r">Qoldiq</th><th className="r">Tannarx</th><th className="r">Narx</th><th className="r">1 dona foyda</th><th className="r">Tushgan pul</th></tr></thead>
            <tbody>
              {books.map((b) => (
                <tr key={b.id} className={b.mismatch ? 'row-new' : ''}>
                  <td><b>{b.title}</b></td>
                  <td className="r">{b.produced}</td><td className="r">{b.manual_in + b.adjust}</td><td className="r">{b.sold}</td><td className="r">{b.written_off}</td>
                  <td className="r"><b>{b.stock}</b></td>
                  <td className="r">{b.cost_price ? money(b.cost_price) : '—'}</td><td className="r">{money(b.price)}</td>
                  <td className="r">{b.cost_price ? <b className={b.price - b.cost_price >= 0 ? 'ok-text' : 'bad-text'}>{money(b.price - b.cost_price)}</b> : '—'}</td>
                  <td className="r">{money(b.income)}</td>
                </tr>
              ))}
              <tr><td><b>Jami</b></td><td className="r" colSpan="2"><b>{tot.produced}</b></td><td className="r"><b>{tot.sold}</b></td><td className="r"><b>{tot.off}</b></td><td className="r"><b>{tot.stock}</b></td><td colSpan="3" /><td className="r"><b>{money(tot.income)}</b></td></tr>
            </tbody>
          </table>
        </div>
      </div>

      <div className="card">
        <h3>🧰 Xomashyo (qog'oz va siyoh)</h3>
        <table className="table">
          <tbody>
            <tr><td>Qog'oz sotib olingan</td><td className="r">{num(mat.paperBought)} varaq</td><td className="r">{money(mat.paperCost)}</td></tr>
            <tr><td>Qog'oz ishlatilgan (partiyalarda)</td><td className="r">{num(mat.paperUsed)} varaq</td><td className="r">{money(Math.round(mat.paperUsed * mat.paperPerSheet))}</td></tr>
            <tr><td><b>Qog'oz qoldig'i</b></td><td className="r"><b className={mat.paperLeft < 0 ? 'bad-text' : ''}>{num(mat.paperLeft)} varaq</b></td><td className="r">≈ {(mat.paperLeft / 500).toFixed(1)} pachka</td></tr>
            <tr><td>Siyoh sotib olingan</td><td className="r">{+mat.inkBought.toFixed(1)} idishcha</td><td className="r">{money(mat.inkCost)}</td></tr>
            <tr><td>Siyoh ishlatilgan (partiyalarda)</td><td className="r">{+mat.inkUsed.toFixed(1)} idishcha</td><td className="r">{money(Math.round(mat.inkUsed * mat.inkPerBottle))}</td></tr>
            <tr><td><b>Siyoh qoldig'i</b></td><td className="r"><b className={mat.inkLeft < 0 ? 'bad-text' : ''}>{+mat.inkLeft.toFixed(1)} idishcha</b></td><td className="r">≈ {(mat.inkLeft / 20).toFixed(1)} blok</td></tr>
          </tbody>
        </table>
        {mat.inkLeft < 0 && <div className="alert">Siyoh qoldig'i manfiy: siyoh xaridi "Xarajatlar"ga kiritilmagan bo'lishi mumkin.</div>}
        {mat.paperLeft < 0 && <div className="alert">Qog'oz qoldig'i manfiy: ishlatilgan qog'ozdan ko'p yozilgan. Qog'oz xaridi "Xarajatlar"ga kiritilmagan bo'lishi mumkin.</div>}
      </div>
    </>
  );
}
