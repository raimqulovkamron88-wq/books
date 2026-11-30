import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../../api.js';
import { useLive } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { Empty, Modal, Spinner } from '../../components/common.jsx';
import { BOTTLES_PER_BLOCK, catOf, EXPENSE_CATS, fmtDay, money, num, SHEETS_PER_PACK, todayStr } from '../../utils.js';

const monthOf = (d) => d.slice(0, 7);
const monthRange = (m) => {
  const [y, mo] = m.split('-').map(Number);
  const last = new Date(y, mo, 0).getDate();
  return { from: `${m}-01`, to: `${m}-${String(last).padStart(2, '0')}` };
};
const blank = (category = 'paper') => ({ title: category === 'ink' ? 'Siyoh (blok)' : 'A4 qog\'oz', category, qty: 1, unit_price: '', per_pack: category === 'ink' ? BOTTLES_PER_BLOCK : SHEETS_PER_PACK, method: 'cash', note: '', spent_at: todayStr() });
// formadagi maydonlardan serverga ketadigan qiymat
const calc = (f) => {
  // qog'oz: pachka × varaq; siyoh: blok × idishcha — ikkalasi ham "o'rami" bilan olinadi
  const packs = Number(f.qty) || 0;
  return { qty: Math.round(packs * (Number(f.per_pack) || 0)), amount: Math.round(packs * (Number(f.unit_price) || 0)) };
};
// tahrirlash uchun: saqlangan qiymatdan forma maydonlariga
const toForm = (x) => {
  const per = x.category === 'ink' ? BOTTLES_PER_BLOCK : SHEETS_PER_PACK;
  const packs = x.qty / per || 1;
  return { ...x, per_pack: per, qty: +packs.toFixed(2), unit_price: Math.round(x.amount / packs) };
};

export default function Expenses() {
  const [month, setMonth] = useState(monthOf(todayStr())); // '' = hammasi
  const [cat, setCat] = useState('');
  const [q, setQ] = useState('');
  const [data, setData] = useState(null);
  const [form, setForm] = useState(null);
  const toast = useToast();

  const load = useCallback(() => {
    const p = new URLSearchParams();
    if (month) { const r = monthRange(month); p.set('from', r.from); p.set('to', r.to); }
    if (cat) p.set('category', cat);
    if (q.trim()) p.set('q', q.trim());
    return api.get(`/api/admin/expenses?${p}`).then(setData);
  }, [month, cat, q]);
  useEffect(() => { const t = setTimeout(load, 200); return () => clearTimeout(t); }, [load]);
  useLive('expenses:changed', load);

  const save = async (e) => {
    e.preventDefault();
    try {
      const c = calc(form);
      const body = { title: form.title, category: form.category, qty: c.qty, amount: c.amount, method: form.method, note: form.note, spent_at: form.spent_at };
      if (form.id) await api.put(`/api/admin/expenses/${form.id}`, body);
      else await api.post('/api/admin/expenses', body);
      toast(form.id ? 'Chiqim yangilandi' : 'Chiqim qo\'shildi', 'success');
      setForm(null); load();
    } catch (er) { toast(er.message, 'error'); }
  };

  const remove = async (x) => {
    if (!confirm(`"${x.title}" chiqimini o'chirasizmi?`)) return;
    try { await api.del(`/api/admin/expenses/${x.id}`); toast('O\'chirildi', 'info'); load(); } catch (er) { toast(er.message, 'error'); }
  };

  const exportCsv = () => {
    const rows = [['Sana', 'Nomi', 'Kategoriya', 'Soni', 'Narxi', 'Jami', 'To\'lov', 'Izoh'],
      ...data.items.map((x) => [x.spent_at, x.title, catOf(x.category).label, x.qty, x.unit_price, x.amount, x.method === 'card' ? 'Karta' : 'Naqd', x.note])];
    const csv = rows.map((r) => r.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(';')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }));
    a.download = `chiqimlar-${month || 'hammasi'}.csv`;
    a.click();
  };

  const stats = useMemo(() => {
    if (!data) return null;
    const top = data.byCategory[0];
    const days = new Set(data.items.map((x) => x.spent_at)).size;
    return { top, avg: days ? Math.round(data.total / days) : 0, count: data.items.length };
  }, [data]);

  const formTotal = form ? calc(form).amount : 0;
  const formQty = form ? calc(form).qty : 0;
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  return (
    <>
      <div className="admin-head">
        <h1>Xarajatlar</h1>
        <div className="row">
          <button className="btn btn-ghost btn-sm" onClick={exportCsv} disabled={!data?.items.length}>⬇ Excel (CSV)</button>
          <button className="btn btn-ghost btn-sm" onClick={() => setForm(blank('ink'))}>+ Siyoh</button>
          <button className="btn btn-accent" onClick={() => setForm(blank('paper'))}>+ A4 qog'oz</button>
        </div>
      </div>
      <p className="muted">Faqat ishlab chiqarish uchun sotib olingan <b>siyoh</b> va <b>A4 qog'oz</b> yoziladi. Qog'oz qoldig'i va kitob tannarxi shu yerdagi xaridlardan hisoblanadi.</p>

      <div className="filters">
        <input className="input" placeholder="🔍 Qidirish..." value={q} onChange={(e) => setQ(e.target.value)} />
        <input type="month" className="input" style={{ maxWidth: 190 }} value={month} onChange={(e) => setMonth(e.target.value)} />
        <button className={`chip-btn ${month === '' ? 'active' : ''}`} onClick={() => setMonth('')}>Barcha vaqt</button>
      </div>
      <div className="chips">
        <button className={`chip-btn ${cat === '' ? 'active' : ''}`} onClick={() => setCat('')}>Hammasi</button>
        {Object.entries(EXPENSE_CATS).map(([k, v]) => (
          <button key={k} className={`chip-btn ${cat === k ? 'active' : ''}`} onClick={() => setCat(k)}>{v.icon} {v.label}</button>
        ))}
      </div>

      {!data ? <Spinner /> : (
        <>
          <div className="stat-grid">
            <div className="card stat c-red"><span className="stat-icon">💸</span><div><p className="muted">Jami chiqim</p><h3>{money(data.total)}</h3></div></div>
            <div className="card stat c-blue"><span className="stat-icon">🖨</span><div><p className="muted">Siyoh</p><h3>{money(data.byCategory.find((c) => c.category === 'ink')?.s || 0)}</h3></div></div>
            <div className="card stat c-yellow"><span className="stat-icon">📄</span><div><p className="muted">Qog'oz</p><h3>{money(data.byCategory.find((c) => c.category === 'paper')?.s || 0)}</h3></div></div>
            <div className="card stat c-green"><span className="stat-icon">🧾</span><div><p className="muted">Yozuvlar soni</p><h3>{stats.count} ta</h3></div></div>
          </div>

          {data.byCategory.length > 0 && (
            <div className="card">
              <h3>Kategoriyalar bo'yicha</h3>
              <div className="cat-bars">
                {data.byCategory.map((c) => (
                  <div className="cat-row" key={c.category}>
                    <span>{catOf(c.category).icon} {catOf(c.category).label} <small className="muted">({c.c})</small></span>
                    <div className="track"><div style={{ width: `${(c.s / data.byCategory[0].s) * 100}%` }} /></div>
                    <b>{money(c.s)}</b>
                  </div>
                ))}
              </div>
            </div>
          )}

          {data.items.length === 0 ? <Empty icon="💸" text="Bu davrda chiqim yo'q" /> : (
            <div className="card table-wrap">
              <table className="table">
                <thead><tr><th>Sana</th><th>Nomi</th><th>Kategoriya</th><th>Miqdori</th><th>Jami</th><th>To'lov</th><th /></tr></thead>
                <tbody>
                  {data.items.map((x) => (
                    <tr key={x.id}>
                      <td>{fmtDay(x.spent_at)}</td>
                      <td><b>{x.title}</b>{x.note && <><br /><small className="muted">{x.note}</small></>}</td>
                      <td><span className="chip">{catOf(x.category).icon} {catOf(x.category).label}</span></td>
                      <td>{x.category === 'paper' ? `${num(x.qty)} varaq (≈ ${(x.qty / SHEETS_PER_PACK).toFixed(1)} pachka)` : `${num(x.qty)} idishcha (≈ ${(x.qty / BOTTLES_PER_BLOCK).toFixed(1)} blok)`}</td>
                      <td><b className="bad-text">−{money(x.amount)}</b></td>
                      <td>{x.method === 'card' ? '💳 Karta' : '💵 Naqd'}</td>
                      <td className="actions">
                        <button className="btn btn-ghost btn-sm" onClick={() => setForm(toForm(x))}>Tahrirlash</button>
                        <button className="btn btn-ghost btn-sm danger-text" onClick={() => remove(x)}>O'chirish</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {form && (
        <Modal title={form.id ? 'Chiqimni tahrirlash' : 'Yangi chiqim'} onClose={() => setForm(null)}>
          <form className="form" onSubmit={save}>
            <div className="row">
              {Object.entries(EXPENSE_CATS).map(([k, v]) => (
                <button type="button" key={k} className={`chip-btn ${form.category === k ? 'active' : ''}`}
                  onClick={() => setForm({ ...form, category: k, title: form.id ? form.title : blank(k).title, qty: 1, unit_price: '' })}>{v.icon} {v.label}</button>
              ))}
            </div>
            <p className="muted small">{EXPENSE_CATS[form.category]?.hint}</p>
            <label>Nomi * <input className="input" required value={form.title} onChange={set('title')} /></label>
            {(() => {
              const ink = form.category === 'ink';
              return (
                <div className="grid-3">
                  <label>{ink ? 'Blok soni' : 'Pachka soni'} <input type="number" min="0.1" step="any" className="input" value={form.qty} onChange={set('qty')} /></label>
                  <label>{ink ? '1 blok narxi' : '1 pachka narxi'} (so'm) * <input type="number" min="0" required className="input" value={form.unit_price} onChange={set('unit_price')} /></label>
                  <label>{ink ? 'Blokda idishcha' : 'Pachkada varaq'} <input type="number" min="1" className="input" value={form.per_pack} onChange={set('per_pack')} /></label>
                </div>
              );
            })()}
            <label>Sana <input type="date" className="input" value={form.spent_at} onChange={set('spent_at')} /></label>
            <div className="row">
              <label className="pay" style={{ cursor: 'pointer' }}><input type="radio" checked={form.method === 'cash'} onChange={() => setForm({ ...form, method: 'cash' })} /> 💵 Naqd</label>
              <label className="pay" style={{ cursor: 'pointer' }}><input type="radio" checked={form.method === 'card'} onChange={() => setForm({ ...form, method: 'card' })} /> 💳 Karta</label>
            </div>
            <label>Izoh <input className="input" value={form.note} onChange={set('note')} placeholder="Qayerdan olindi, kim to'ladi..." /></label>
            <div className="total-line"><span>Jami{formQty ? ` (${num(formQty)} ${form.category === 'ink' ? 'idishcha' : 'varaq'})` : ''}</span><b>{money(formTotal)}</b></div>
            <button className="btn btn-accent" disabled={!formTotal}>{form.id ? 'Saqlash' : 'Chiqimni qo\'shish'}</button>
          </form>
        </Modal>
      )}
    </>
  );
}
