import { useCallback, useEffect, useState } from 'react';
import { api } from '../../api.js';
import { useLive } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { Empty, Modal, Spinner } from '../../components/common.jsx';
import { fmtDate, money, num } from '../../utils.js';

export default function Production() {
  const [data, setData] = useState(null);
  const [form, setForm] = useState(null);
  const toast = useToast();

  const load = useCallback(() => api.get('/api/admin/production').then(setData), []);
  useEffect(() => { load(); }, [load]);
  useLive(['warehouse:changed', 'expenses:changed'], load);

  if (!data) return <Spinner />;
  const m = data.materials;
  const book = form && data.books.find((b) => b.id === Number(form.book_id));

  // formadagi qiymatlardan taxminiy hisob (server ham xuddi shunday hisoblaydi)
  const copies = Number(form?.copies) || 0;
  const autoSheets = book ? copies * Math.ceil((book.pages || 0) / 2) : 0;
  const sheets = form?.sheets_used !== '' && form?.sheets_used !== undefined ? Number(form.sheets_used) || 0 : autoSheets;
  const paperCost = Math.round(sheets * m.paperPerSheet);
  const bottles = form?.ink_bottles !== '' && form?.ink_bottles !== undefined ? Number(form.ink_bottles) || 0 : Math.round(sheets * m.inkBottlesPerSheet * 100) / 100;
  const ink = Math.round(bottles * m.inkPerBottle);
  const unit = copies ? Math.round((paperCost + ink) / copies) : 0;

  const submit = async (e) => {
    e.preventDefault();
    try {
      const r = await api.post('/api/admin/production', form);
      toast(`${copies} dona omborga kirim qilindi`, 'success');
      if (r.warning) toast(r.warning, 'warn');
      setForm(null); load();
    } catch (er) { toast(er.message, 'error'); }
  };
  const undo = async (r) => {
    if (!confirm(`#${r.id} partiyani bekor qilasizmi? ${r.copies} dona ombordan ayriladi.`)) return;
    try { await api.del(`/api/admin/production/${r.id}`); toast('Partiya bekor qilindi', 'info'); load(); } catch (er) { toast(er.message, 'error'); }
  };

  return (
    <>
      <div className="admin-head">
        <h1>Kitob chop etish</h1>
        <button className="btn btn-accent" onClick={() => setForm({ book_id: '', copies: '', sheets_used: '', ink_bottles: '', note: '' })}>+ Yangi partiya</button>
      </div>
      <p className="muted">Kitob chop etilganda shu yerga yozing: omborga avtomatik kirim bo'ladi, qog'oz sarfi ayriladi va kitobning <b>tannarxi</b> o'zi hisoblanadi.</p>

      <div className="stat-grid">
        <div className="card stat c-blue"><span className="stat-icon">📄</span><div><p className="muted">Qog'oz qoldig'i</p><h3 className={m.paperLeft < 0 ? 'bad-text' : ''}>{num(m.paperLeft)} varaq</h3><small className="muted">≈ {(m.paperLeft / 500).toFixed(1)} pachka</small></div></div>
        <div className="card stat c-yellow"><span className="stat-icon">🖨</span><div><p className="muted">Siyoh qoldig'i</p><h3 className={m.inkLeft < 0 ? 'bad-text' : ''}>{+m.inkLeft.toFixed(1)} idishcha</h3><small className="muted">≈ {(m.inkLeft / 20).toFixed(1)} blok</small></div></div>
        <div className="card stat c-green"><span className="stat-icon">🏭</span><div><p className="muted">Jami chiqarilgan kitob</p><h3>{num(m.copies)} dona</h3></div></div>
      </div>
      <div className="card small muted">
        <b>Raqamlar nimani bildiradi:</b>
        <ul className="steps-list">
          <li><b>Qog'oz:</b> sotib olingan {num(m.paperBought)} varaq (Xarajatlarda kiritilgan), ishlatilgan {num(m.paperUsed)} varaq (partiyalarda sarflangan). Qoldiq = olingan − ishlatilgan.</li>
          <li><b>Siyoh:</b> sotib olingan {+m.inkBought.toFixed(1)} idishcha (1 blok = 20), ishlatilgan {+m.inkUsed.toFixed(1)} idishcha. Qoldiq = olingan − ishlatilgan.</li>
          <li><b>Jami chiqarilgan kitob:</b> barcha partiyalarda chop etilgan nusxalar yig'indisi.</li>
        </ul>
      </div>

      {data.runs.length === 0 ? <Empty icon="🏭" text="Hali partiya yo'q. Avval Xarajatlarda qog'oz va siyoh xaridini kiriting, so'ng partiya qo'shing." /> : (
        <div className="card table-wrap">
          <table className="table">
            <thead><tr><th>#</th><th>Sana</th><th>Kitob</th><th>Nusxa</th><th>Varaq</th><th>Qog'oz</th><th>Siyoh</th><th>1 dona tannarxi</th><th /></tr></thead>
            <tbody>
              {data.runs.map((r) => (
                <tr key={r.id}>
                  <td>#{r.id}</td><td>{fmtDate(r.created_at)}</td><td><b>{r.title}</b>{r.note && <><br /><small className="muted">{r.note}</small></>}</td>
                  <td><b className="ok-text">+{r.copies}</b></td><td>{num(r.sheets_used)}</td><td>{money(r.paper_cost)}</td><td>{+r.ink_bottles.toFixed(2)} idishcha<br /><small className="muted">{money(r.ink_cost)}</small></td>
                  <td><b>{money(r.unit_cost)}</b></td>
                  <td><button className="btn btn-ghost btn-sm danger-text" onClick={() => undo(r)}>Bekor qilish</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {form && (
        <Modal title="Yangi chop etish partiyasi" onClose={() => setForm(null)}>
          <form className="form" onSubmit={submit}>
            <label>Kitob *
              <select className="input" required value={form.book_id} onChange={(e) => setForm({ ...form, book_id: e.target.value })}>
                <option value="">— tanlang —</option>
                {data.books.map((b) => <option key={b.id} value={b.id}>{b.title} (omborda: {b.stock})</option>)}
              </select>
            </label>
            <div className="grid-3">
              <label>Nechta nusxa * <input type="number" min="1" required className="input" value={form.copies} onChange={(e) => setForm({ ...form, copies: e.target.value })} /></label>
              <label>Sarflangan varaq <input type="number" min="0" className="input" value={form.sheets_used} placeholder={String(autoSheets)} onChange={(e) => setForm({ ...form, sheets_used: e.target.value })} /></label>
              <label>Siyoh (idishcha) <input type="number" min="0" step="any" className="input" value={form.ink_bottles} placeholder={String(Math.round(sheets * m.inkBottlesPerSheet * 100) / 100)} onChange={(e) => setForm({ ...form, ink_bottles: e.target.value })} /></label>
            </div>
            <p className="muted small">Varaq bo'sh qoldirilsa: kitob betlari ÷ 2 × nusxa soni ({book?.pages ? `${book.pages} bet` : 'betlar soni "Kitoblar"da kiritilmagan'}). Siyoh idishchalari bo'sh qoldirilsa, oldingi partiyalardagi o'rtacha sarf olinadi (birinchi partiyada o'zingiz yozing, kasr ham mumkin: 0.5).</p>
            <label>Izoh <input className="input" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} placeholder="Masalan: 2-partiya, yangi muqova" /></label>
            <div className="total-line"><span>1 dona tannarxi</span><b>{money(unit)}</b></div>
            <p className="muted small">Qog'oz: {money(paperCost)} ({num(sheets)} varaq) + siyoh: {money(ink)} ({bottles} idishcha)</p>
            {bottles > m.inkLeft && <div className="alert warn">Siyoh yetmaydi: omborda {+m.inkLeft.toFixed(1)} idishcha. Avval Xarajatlarda siyoh xaridini kiriting.</div>}
            {sheets > m.paperLeft && <div className="alert warn">Qog'oz yetmaydi: omborda {num(m.paperLeft)} varaq. Avval Xarajatlarda qog'oz xaridini kiriting.</div>}
            <button className="btn btn-accent">Omborga kirim qilish</button>
          </form>
        </Modal>
      )}
    </>
  );
}
