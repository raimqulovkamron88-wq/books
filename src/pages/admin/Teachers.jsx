import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../../api.js';
import { useLive } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { Empty, Modal, Spinner } from '../../components/common.jsx';
import { fmtDay, money, todayStr } from '../../utils.js';

const MONTHS = ['Yanvar', 'Fevral', 'Mart', 'Aprel', 'May', 'Iyun', 'Iyul', 'Avgust', 'Sentabr', 'Oktabr', 'Noyabr', 'Dekabr'];
const monthName = (d) => { const [y, m] = d.split('-'); return `${MONTHS[Number(m) - 1]} ${y}`; };
const blankIssue = (teacher_id = '') => ({ teacher_id, book_id: '', qty: 1, price: '', issued_on: todayStr(), paid: false, note: '' });
const blankTeacherOrder = (teacher_id = '') => ({ teacher_id, book_id: '', qty: 1, price: '', paid_amount: 0, ordered_on: todayStr(), note: '' });
const ORDER_STATUS = {
  new: ['Yangi', 'b-blue'],
  accepted: ['Qabul qilindi', 'b-yellow'],
  ready: ['Tayyor', 'b-green'],
  collected: ['Olib ketildi', 'b-purple'],
  cancelled: ['Bekor qilindi', 'b-red'],
};
const daysBetween = (from, to) => {
  if (!from || !to) return null;
  const a = Date.parse(`${String(from).slice(0, 10)}T00:00:00Z`);
  const b = Date.parse(`${String(to).slice(0, 10)}T00:00:00Z`);
  return Number.isFinite(a) && Number.isFinite(b) ? Math.max(0, Math.round((b - a) / 86400000)) : null;
};

export default function Teachers() {
  const [teachers, setTeachers] = useState(null);
  const [books, setBooks] = useState([]);
  const [branches, setBranches] = useState([]);
  const [items, setItems] = useState(null);
  const [teacherOrders, setTeacherOrders] = useState(null);
  const [month, setMonth] = useState(todayStr().slice(0, 7));
  const [tid, setTid] = useState('');
  const [issue, setIssue] = useState(null);
  const [orderForm, setOrderForm] = useState(null);
  const [orderAction, setOrderAction] = useState(null);
  const [paidDrafts, setPaidDrafts] = useState({});
  const [tForm, setTForm] = useState(null);
  const toast = useToast();

  const loadT = useCallback(() => api.get('/api/admin/teachers').then(setTeachers), []);
  const loadI = useCallback(() => {
    const p = new URLSearchParams();
    if (month) p.set('month', month);
    if (tid) p.set('teacher_id', tid);
    return api.get(`/api/admin/teacher-issues?${p}`).then(setItems);
  }, [month, tid]);
  const loadOrders = useCallback(() => {
    const p = new URLSearchParams();
    if (month) p.set('month', month);
    if (tid) p.set('teacher_id', tid);
    return api.get(`/api/admin/teacher-orders?${p}`).then(setTeacherOrders);
  }, [month, tid]);
  useLive('users:new', useCallback(() => { loadT(); }, [loadT]));
  useEffect(() => { loadT(); api.get('/api/books').then((b) => setBooks(Array.isArray(b) ? b : b.items || [])); api.get('/api/branches').then(setBranches); }, [loadT]);
  useEffect(() => { loadI(); }, [loadI]);
  useEffect(() => { loadOrders(); }, [loadOrders]);

  const book = books.find((b) => String(b.id) === String(issue?.book_id));
  const unit = issue ? (issue.price === '' ? book?.price || 0 : Number(issue.price) || 0) : 0;
  const orderBook = books.find((b) => String(b.id) === String(orderForm?.book_id));
  const orderUnit = orderForm ? (orderForm.price === '' ? orderBook?.price || 0 : Number(orderForm.price) || 0) : 0;
  const orderTeacher = teachers?.find((t) => String(t.id) === String(orderForm?.teacher_id));

  const saveIssue = async (e) => {
    e.preventDefault();
    try {
      await api.post('/api/admin/teacher-issues', issue);
      toast('Yozildi', 'success');
      setIssue(null); loadI(); loadT();
    } catch (er) { toast(er.message, 'error'); }
  };
  const saveOrder = async (e) => {
    e.preventDefault();
    try {
      await api.post('/api/admin/teacher-orders', orderForm);
      toast('Buyurtma saqlandi — qabul qilinganda ustozga xabar boradi', 'success');
      setOrderForm(null); loadOrders(); loadT();
    } catch (er) { toast(er.message, 'error'); }
  };
  const updateOrder = async (o, changes, success = 'Buyurtma yangilandi') => {
    try {
      await api.patch(`/api/admin/teacher-orders/${o.id}`, { status: o.status, ...changes });
      toast(success, 'success');
      loadOrders(); loadT(); api.get('/api/books').then((b) => setBooks(Array.isArray(b) ? b : b.items || []));
      setOrderAction(null);
    } catch (er) { toast(er.message, 'error'); }
  };
  const saveOrderAction = async (e) => {
    e.preventDefault();
    const { order, status, ready_on } = orderAction;
    await updateOrder(order, { status, ready_on }, status === 'accepted' ? 'Buyurtma qabul qilindi — tayyor sanasi yuborildi' : 'Tayyor bo\'lish sanasi yangilandi');
  };
  const cancelOrder = async (o) => {
    if (!confirm(`${o.teacher_name} — ${o.title} × ${o.qty} buyurtmasi bekor qilinsinmi?${o.paid_amount ? ` ${money(o.paid_amount)} to'lov qaytarilishi kerak bo'ladi.` : ''}`)) return;
    await updateOrder(o, { status: 'cancelled' }, 'Buyurtma bekor qilindi');
  };
  const savePaidAmount = async (o) => {
    const value = Math.floor(Number(paidDrafts[o.id] ?? o.paid_amount));
    await updateOrder(o, { paid_amount: value }, 'To\'lov va qarz yangilandi');
  };
  const markTeacherOrderRefunded = async (o) => {
    if (!confirm(`${money(o.refund_amount)} ustozga qaytarilganini tasdiqlaysizmi?`)) return;
    try { await api.patch(`/api/admin/teacher-orders/${o.id}/refund`, {}); toast('Pul qaytarildi deb belgilandi', 'success'); loadOrders(); loadT(); }
    catch (er) { toast(er.message, 'error'); }
  };
  const saveTeacher = async (e) => {
    e.preventDefault();
    try {
      if (tForm.id) await api.put(`/api/admin/teachers/${tForm.id}`, tForm);
      else await api.post('/api/admin/teachers', tForm);
      toast('Saqlandi', 'success'); setTForm(null); loadT();
    } catch (er) { toast(er.message, 'error'); }
  };
  const removeTeacher = async (t) => {
    if (!confirm(`${t.name} ro'yxatdan olib tashlansinmi? (eski yozuvlar saqlanadi)`)) return;
    await api.del(`/api/admin/teachers/${t.id}`); loadT();
  };
  const togglePaid = async (x) => { await api.patch(`/api/admin/teacher-issues/${x.id}/paid`, { paid: !x.paid }); loadI(); loadT(); };
  const removeIssue = async (x) => {
    if (!confirm(`${x.teacher_name} — ${x.title} ×${x.qty} yozuvini o'chirasizmi? Kitoblar omborga qaytadi.`)) return;
    try { await api.del(`/api/admin/teacher-issues/${x.id}`); toast('O\'chirildi, kitob omborga qaytdi', 'info'); loadI(); loadT(); } catch (er) { toast(er.message, 'error'); }
  };

  const sum = useMemo(() => {
    const s = { qty: 0, total: 0, paid: 0 };
    (items || []).forEach((x) => { s.qty += x.qty; s.total += x.total; if (x.paid) s.paid += x.total; });
    return s;
  }, [items]);
  const totals = useMemo(() => {
    const active = (teacherOrders || []).filter((o) => o.status !== 'cancelled');
    return {
      qty: active.reduce((n, o) => n + o.qty, 0),
      total: active.reduce((n, o) => n + o.total, 0),
      paid: active.reduce((n, o) => n + o.paid_amount, 0),
    };
  }, [teacherOrders]);

  const exportCsv = () => {
    const rows = [['Ustoz', 'Filial', 'Kitob', 'Soni', 'Bitta kitob narxi', 'Umumiy narx', 'Sana', 'Oy', 'Yil', 'To\'landi', 'Izoh'],
      ...items.map((x) => [x.teacher_name, x.branch, x.title, x.qty, x.price, x.total, fmtDay(x.issued_on), MONTHS[Number(x.issued_on.slice(5, 7)) - 1], x.issued_on.slice(0, 4), x.paid ? 'Ha' : 'Yo\'q', x.note]),
      ['JAMI', '', '', sum.qty, '', sum.total, '', '', '', `To'langan: ${sum.paid}`, '']];
    const csv = rows.map((r) => r.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(';')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' }));
    a.download = `oqituvchilar-${month || 'hammasi'}.csv`;
    a.click();
  };

  if (!teachers) return <Spinner />;
  return (
    <>
      <div className="admin-head">
        <h1>Ustozlar</h1>
        <div className="row wrap">
          <span className="muted small">Ustozlar o'zi ro'yxatdan o'tadi va kitobni o'zi tanlaydi — jadval avtomatik to'ldiriladi.</span>
        </div>
      </div>

      <div className="stat-grid">
        <div className="card stat"><span className="stat-icon">📚</span><div><small className="muted">Buyurtma va berilgan kitoblar</small><h3>{sum.qty + totals.qty} dona</h3></div></div>
        <div className="card stat"><span className="stat-icon">💰</span><div><small className="muted">Umumiy summa</small><h3>{money(sum.total + totals.total)}</h3></div></div>
        <div className="card stat"><span className="stat-icon">✅</span><div><small className="muted">To'langan</small><h3>{money(sum.paid + totals.paid)}</h3></div></div>
        <div className="card stat"><span className="stat-icon">⏳</span><div><small className="muted">Qarz</small><h3>{money(sum.total - sum.paid + totals.total - totals.paid)}</h3></div></div>
      </div>

      <div className="filters mt">
        <label>Oy <input className="input" type="month" value={month} onChange={(e) => setMonth(e.target.value)} /></label>
        <button className="btn btn-ghost btn-sm" onClick={() => setMonth('')}>Hamma oylar</button>
        <label>Ustoz
          <select className="input" value={tid} onChange={(e) => setTid(e.target.value)}>
            <option value="">Hammasi</option>
            {teachers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </label>
        <button className="btn btn-ghost btn-sm" disabled={!items?.length} onClick={exportCsv}>⬇ Excel (CSV)</button>
      </div>

      <h3 className="mt">Ustoz buyurtmalari</h3>
      {!teacherOrders ? <Spinner /> : teacherOrders.length === 0 ? (
        <Empty icon="📝" text="Bu davrda buyurtma yo'q" />
      ) : (
        <div className="card table-wrap">
          <table className="table t-pretty">
            <thead><tr><th>Ustoz ismi</th><th>Olgan kitobi</th><th>Kitoblar soni / dona narxi</th><th>Umumiy summa</th><th>Bergan puli</th><th>Qarzi</th><th>Buyurtma sanasi</th><th>Tayyor sanasi</th><th>Necha kunda tayyor</th><th>Olish sanasi</th><th>Holat / amal</th></tr></thead>
            <tbody>
              {teacherOrders.map((o) => {
                const days = daysBetween(o.ordered_on, o.ready_on);
                const [statusLabel, statusClass] = ORDER_STATUS[o.status] || [o.status, ''];
                return (
                  <tr key={o.id}>
                    <td><div className="t-person"><span className="t-avatar">{initials(o.teacher_name)}</span><div><b>{o.teacher_name}</b>{o.teacher_phone && <><br /><small className="muted">{o.teacher_phone}</small></>}{o.teacher_email && <><br /><small className="muted">{o.teacher_email}</small></>}</div></div></td>
                    <td>{o.title}</td>
                    <td>{o.qty} × {money(o.price)}</td>
                    <td className="t-num"><b>{money(o.total)}</b></td>
                    <td>
                      <div className="row wrap">
                        {o.source === 'site' ? <span>{money(o.paid_amount)}</span> : <>
                        <input className="input" type="number" min="0" max={o.total} style={{ width: 'min(120px, 100%)' }}
                          disabled={o.status === 'cancelled'}
                          value={paidDrafts[o.id] ?? o.paid_amount}
                          onChange={(e) => setPaidDrafts({ ...paidDrafts, [o.id]: e.target.value })} />
                        {o.status !== 'cancelled' && <button className="btn btn-ghost btn-sm" onClick={() => savePaidAmount(o)}>Saqlash</button>}</>}
                      </div>
                    </td>
                    <td className={o.status !== 'cancelled' && o.total > o.paid_amount ? 'danger-text' : ''}>
                      {money(o.status === 'cancelled' ? 0 : o.total - o.paid_amount)}
                      {o.refund_state === 'pending' && <><br /><small className="danger-text">Qaytarish: {money(o.refund_amount)}</small></>}
                      {o.refund_state === 'refunded' && <><br /><small className="muted">Pul qaytarilgan</small></>}
                    </td>
                    <td>{fmtDay(o.ordered_on)}</td>
                    <td>{o.ready_on ? fmtDay(o.ready_on) : '—'}</td>
                    <td>{days === null ? '—' : days === 0 ? 'shu kuni' : `${days} kunda`}</td>
                    <td>{o.collected_on ? fmtDay(o.collected_on) : '—'}</td>
                    <td>
                      <span className={`badge ${statusClass}`}>{statusLabel}</span>
                      {o.source === 'site' ? <div className="mt"><small className="muted">Saytdan #{o.order_id} — «Buyurtmalar» bo'limida boshqariladi</small></div> : <div className="row wrap mt">
                        {o.status === 'new' && <button className="btn btn-primary btn-sm" onClick={() => setOrderAction({ order: o, status: 'accepted', ready_on: o.ready_on || todayStr() })}>Qabul qilish</button>}
                        {o.status === 'accepted' && <>
                          <button className="btn btn-ghost btn-sm" onClick={() => setOrderAction({ order: o, status: 'accepted', ready_on: o.ready_on || todayStr() })}>Sanani belgilash</button>
                          <button className="btn btn-primary btn-sm" onClick={() => updateOrder(o, { status: 'ready' }, 'Kitob tayyor deb belgilandi')}>Tayyor</button>
                        </>}
                        {o.status === 'ready' && <button className="btn btn-primary btn-sm" onClick={() => updateOrder(o, { status: 'collected', collected_on: todayStr() }, 'Olish sanasi saqlandi')}>Topshirildi</button>}
                        {['new', 'accepted', 'ready'].includes(o.status) && <button className="btn btn-ghost btn-sm danger-text" onClick={() => cancelOrder(o)}>Bekor qilish</button>}
                        {o.refund_state === 'pending' && <button className="btn btn-ghost btn-sm" onClick={() => markTeacherOrderRefunded(o)}>Pul qaytarildi</button>}
                      </div>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <h3 className="mt">{month ? monthName(month) : 'Barcha oylar'}</h3>
      {!items ? <Spinner /> : items.length === 0 ? <Empty icon="👩‍🏫" text={teachers.length ? 'Bu davrda kitob berilmagan' : 'Hali ustoz ro\'yxatdan o\'tmagan'} /> : (
        <div className="card table-wrap">
          <table className="table t-pretty">
            <thead><tr><th>Ustoz</th><th>Kitob</th><th>Soni</th><th>Bitta kitob narxi</th><th>Umumiy narx</th><th>Sana</th><th>To'lov</th><th>Izoh</th><th /></tr></thead>
            <tbody>
              {items.map((x) => (
                <tr key={x.id}>
                  <td><div className="t-person"><span className="t-avatar">{initials(x.teacher_name)}</span><div><b>{x.teacher_name}</b>{x.branch && <><br /><small className="muted">{x.branch}</small></>}</div></div></td>
                  <td>{x.title}</td><td>{x.qty}</td><td>{money(x.price)}</td><td><b>{money(x.total)}</b></td>
                  <td>{fmtDay(x.issued_on)}</td>
                  <td><label className="check"><input type="checkbox" checked={!!x.paid} onChange={() => togglePaid(x)} /> {x.paid ? 'To\'landi' : 'To\'lanmagan'}</label></td>
                  <td>{x.note}</td>
                  <td><button className="btn btn-ghost btn-sm danger-text" onClick={() => removeIssue(x)}>O'chirish</button></td>
                </tr>
              ))}
              <tr className="t-total"><td><b>Jami</b></td><td /><td><b>{sum.qty}</b></td><td /><td><b>{money(sum.total)}</b></td><td colSpan="4" /></tr>
            </tbody>
          </table>
        </div>
      )}

      <h3 className="mt">Ustozlar ro'yxati <small className="muted">({teachers.length} ta)</small></h3>
      <p className="muted small">Saytdan ro'yxatdan o'tgan har bir ustoz bu jadvalga <b>o'zi tushadi</b> — qo'lda qo'shish shart emas.</p>
      {teachers.length === 0 ? <Empty icon="👩‍🏫" text="Hali ustoz ro'yxatdan o'tmagan" /> : (
        <div className="card table-wrap">
          <table className="table t-pretty">
            <thead><tr><th>Ism</th><th>Telefon</th><th>Email</th><th>Filial</th><th>Jami olgan</th><th>Qarzi</th><th>Amallar</th></tr></thead>
            <tbody>
              {teachers.map((t) => (
                <tr key={t.id}>
                  <td><div className="t-person"><span className="t-avatar">{initials(t.name)}</span><div><b>{t.name}</b>{t.user_id && <> <span className="tag-auto" title="Saytdan ro'yxatdan o'tgan">🌐 sayt akkaunti</span></>}</div></div></td><td>{t.phone || '—'}</td><td>{t.email || '—'}</td><td>{t.branch || '—'}</td><td>{money(t.total)}</td>
                  <td className={t.debt ? 'danger-text' : ''}>{money(t.debt)}</td>
                  <td className="row wrap">
                    <button className="btn btn-ghost btn-sm" onClick={() => setOrderForm(blankTeacherOrder(t.id))}>+ Buyurtma</button>
                    <button className="btn btn-ghost btn-sm" onClick={() => setIssue(blankIssue(t.id))}>+ Kitob</button>
                    <button className="btn btn-ghost btn-sm" onClick={() => setTForm(t)}>Tahrirlash</button>
                    <button className="btn btn-ghost btn-sm danger-text" onClick={() => removeTeacher(t)}>✕</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {orderForm && (
        <Modal title="Ustoz buyurtmasi" onClose={() => setOrderForm(null)}>
          <form className="form" onSubmit={saveOrder}>
            <label>Ustoz *
              <select className="input" required value={orderForm.teacher_id} onChange={(e) => setOrderForm({ ...orderForm, teacher_id: e.target.value })}>
                <option value="">Tanlang</option>
                {teachers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </label>
            {orderTeacher && !orderTeacher.phone && !orderTeacher.email && <p className="muted small">Bildirishnoma yuborish uchun ustoz profiliga telefon yoki email qo'shing.</p>}
            <label>Kitob *
              <select className="input" required value={orderForm.book_id} onChange={(e) => setOrderForm({ ...orderForm, book_id: e.target.value, price: '' })}>
                <option value="">Tanlang</option>
                {books.map((b) => <option key={b.id} value={b.id}>{b.title} — {money(b.price)}</option>)}
              </select>
            </label>
            <div className="grid-2">
              <label>Kitoblar soni *
                <input className="input" type="number" min="1" required value={orderForm.qty}
                  onChange={(e) => setOrderForm({ ...orderForm, qty: e.target.value })} />
              </label>
              <label>Bitta kitob narxi
                <input className="input" type="number" min="0" value={orderForm.price}
                  placeholder={orderBook ? String(orderBook.price) : ''}
                  onChange={(e) => setOrderForm({ ...orderForm, price: e.target.value })} />
              </label>
            </div>
            <div className="grid-2">
              <label>Buyurtma sanasi *
                <input className="input" type="date" required value={orderForm.ordered_on}
                  onChange={(e) => setOrderForm({ ...orderForm, ordered_on: e.target.value })} />
              </label>
              <label>Hozircha bergan puli
                <input className="input" type="number" min="0" max={orderUnit * (Number(orderForm.qty) || 0)}
                  value={orderForm.paid_amount}
                  onChange={(e) => setOrderForm({ ...orderForm, paid_amount: e.target.value })} />
              </label>
            </div>
            <label>Izoh
              <input className="input" value={orderForm.note} onChange={(e) => setOrderForm({ ...orderForm, note: e.target.value })} />
            </label>
            <p><b>Umumiy summa: {money(orderUnit * (Number(orderForm.qty) || 0))}</b></p>
            <p>Qarzi: <b>{money(Math.max(0, orderUnit * (Number(orderForm.qty) || 0) - (Number(orderForm.paid_amount) || 0)))}</b></p>
            <p className="muted small">Tayyor bo'lish sanasini ustoz emas, admin buyurtmani qabul qilayotganda kiritadi. SMS/email sozlangan bo'lsa, ustozga faqat qabul, bekor qilish yoki sana o'zgarganda xabar boradi.</p>
            <div className="row"><button className="btn btn-primary">Buyurtmani saqlash</button><button type="button" className="btn btn-ghost" onClick={() => setOrderForm(null)}>Orqaga</button></div>
          </form>
        </Modal>
      )}

      {orderAction && (
        <Modal title={`#${orderAction.order.id} — ${orderAction.order.status === 'new' ? 'qabul qilish' : "tayyor sanasini o'zgartirish"}`} onClose={() => setOrderAction(null)}>
          <form className="form" onSubmit={saveOrderAction}>
            <label>Tayyor bo'ladigan sana *
              <input className="input" type="date" required value={orderAction.ready_on}
                onChange={(e) => setOrderAction({ ...orderAction, ready_on: e.target.value })} />
            </label>
            <p className="muted small">Bu sanani admin belgilaydi. Buyurtma qabul qilinganda yoki sana o'zgarganda ustozga xabar yuboriladi.</p>
            <div className="row"><button className="btn btn-primary">{orderAction.order.status === 'new' ? 'Qabul qilish va xabar yuborish' : 'Sanani saqlash'}</button><button type="button" className="btn btn-ghost" onClick={() => setOrderAction(null)}>Orqaga</button></div>
          </form>
        </Modal>
      )}

      {issue && (
        <Modal title="Ustozga kitob berildi" onClose={() => setIssue(null)}>
          <form className="form" onSubmit={saveIssue}>
            <label>Ustoz *
              <select className="input" required value={issue.teacher_id} onChange={(e) => setIssue({ ...issue, teacher_id: e.target.value })}>
                <option value="">Tanlang</option>
                {teachers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </label>
            <label>Kitob *
              <select className="input" required value={issue.book_id} onChange={(e) => setIssue({ ...issue, book_id: e.target.value, price: '' })}>
                <option value="">Tanlang</option>
                {books.map((b) => <option key={b.id} value={b.id}>{b.title} — {money(b.price)}</option>)}
              </select>
            </label>
            <div className="grid-2">
              <label>Soni * <input className="input" type="number" min="1" required value={issue.qty} onChange={(e) => setIssue({ ...issue, qty: e.target.value })} /></label>
              <label>Bitta kitob narxi <input className="input" type="number" min="0" value={issue.price} placeholder={book ? String(book.price) : ''} onChange={(e) => setIssue({ ...issue, price: e.target.value })} /></label>
            </div>
            <label>Sana <input className="input" type="date" value={issue.issued_on} onChange={(e) => setIssue({ ...issue, issued_on: e.target.value })} /></label>
            <label>Izoh <input className="input" value={issue.note} onChange={(e) => setIssue({ ...issue, note: e.target.value })} placeholder="Masalan: 3-guruh uchun" /></label>
            <label className="check"><input type="checkbox" checked={issue.paid} onChange={(e) => setIssue({ ...issue, paid: e.target.checked })} /> Pulini darhol to'ladi</label>
            <p><b>Umumiy narx: {money(unit * (Number(issue.qty) || 0))}</b></p>
            
            <div className="row"><button className="btn btn-primary">Saqlash</button><button type="button" className="btn btn-ghost" onClick={() => setIssue(null)}>Orqaga</button></div>
          </form>
        </Modal>
      )}

      {tForm && (
        <Modal title={tForm.id ? 'Ustozni tahrirlash' : 'Yangi ustoz'} onClose={() => setTForm(null)}>
          <form className="form" onSubmit={saveTeacher}>
            <label>Ism familiya * <input className="input" required autoFocus value={tForm.name} onChange={(e) => setTForm({ ...tForm, name: e.target.value })} /></label>
            <label>Telefon <input className="input" value={tForm.phone || ''} onChange={(e) => setTForm({ ...tForm, phone: e.target.value })} placeholder="+998 90 123 45 67" /></label>
            <label>Email <input className="input" type="email" value={tForm.email || ''} onChange={(e) => setTForm({ ...tForm, email: e.target.value })} /></label>
            <label>Filial
              <select className="input" value={tForm.branch || ''} onChange={(e) => setTForm({ ...tForm, branch: e.target.value })}>
                <option value="">—</option>
                {branches.map((b) => <option key={b} value={b}>{b}</option>)}
              </select>
            </label>
            <div className="row"><button className="btn btn-primary">Saqlash</button><button type="button" className="btn btn-ghost" onClick={() => setTForm(null)}>Orqaga</button></div>
          </form>
        </Modal>
      )}
    </>
  );
}

function initials(n = '') { return n.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() || '').join('') || '?'; }
