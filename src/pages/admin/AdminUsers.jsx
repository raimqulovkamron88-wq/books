import { useCallback, useEffect, useState } from 'react';
import { api, getToken } from '../../api.js';
import { useLive } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { Modal, Spinner } from '../../components/common.jsx';
import { fmtDate, money } from '../../utils.js';

// faylni (token bilan) yuklab olish
async function download(url, fallbackName) {
  const res = await fetch(url, { headers: { Authorization: `Bearer ${getToken()}` } });
  if (!res.ok) throw new Error('Yuklab olib bo\'lmadi');
  const name = /filename="?([^"]+)"?/.exec(res.headers.get('Content-Disposition') || '')?.[1] || fallbackName;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(await res.blob());
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

export default function AdminUsers() {
  const [users, setUsers] = useState(null);
  const [q, setQ] = useState('');
  const [temp, setTemp] = useState(null);
  const toast = useToast();
  const load = useCallback(() => api.get('/api/admin/users').then(setUsers), []);
  useEffect(() => { load(); }, [load]);
  useLive(['users:new', 'orders:new', 'orders:updated'], load);

  if (!users) return <Spinner />;
  const list = users.filter((u) => `${u.name} ${u.email} ${u.phone}`.toLowerCase().includes(q.toLowerCase()));

  const reset = async (u) => {
    if (!confirm(`${u.name} uchun yangi vaqtinchalik parol yaratilsinmi? Akkaunt va buyurtmalari o'zgarmaydi.`)) return;
    try { const r = await api.post(`/api/admin/users/${u.id}/reset-password`); setTemp({ user: u, password: r.password }); } catch (e) { toast(e.message, 'error'); }
  };
  const get = (url, name) => async () => { try { await download(url, name); } catch (e) { toast(e.message, 'error'); } };

  return (
    <>
      <div className="admin-head"><h1>Akkauntlar</h1><span className="live-dot">● Jonli</span></div>

      <div className="card form">
        <h3>🔒 Akkauntlar xavfsiz saqlanadi</h3>
        <p className="muted small">Ro'yxatdan o'tgan har bir ustoz bazada doimiy saqlanadi, har soatda zaxira nusxa olinadi. Yangi versiyani o'rnatganda <b>server/data.sqlite</b> faylini o'chirmang — akkauntlar shu faylda. Ishonch uchun vaqti-vaqti bilan nusxa yuklab oling:</p>
        <div className="row wrap">
          <button className="btn btn-ghost btn-sm" onClick={get('/api/admin/users.csv', 'akkauntlar.csv')}>⬇ Ro'yxat (Excel)</button>
          <button className="btn btn-primary btn-sm" onClick={get('/api/admin/backup.sqlite', 'baza.sqlite')}>💾 Butun baza nusxasi</button>
        </div>
      </div>

      <input className="input" placeholder="🔍 Ism, email yoki telefon..." value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="card table-wrap">
        <table className="table">
          <thead><tr><th>#</th><th>Ism</th><th>Email</th><th>Telefon</th><th>Rol</th><th>Buyurtmalar</th><th>Buyurtma summasi</th><th>Ro'yxatdan o'tgan</th><th /></tr></thead>
          <tbody>
            {list.map((u) => (
              <tr key={u.id}>
                <td>{u.id}</td><td><b>{u.name}</b></td><td>{u.email}</td><td>{u.phone || '—'}</td>
                <td><span className={`badge ${u.role === 'admin' ? 'b-red' : 'b-blue'}`}>{u.role === 'admin' ? 'Admin' : 'Ustoz'}</span></td>
                <td>{u.orders_count}</td><td>{money(u.spent)}</td><td>{fmtDate(u.created_at)}</td>
                <td>{u.role !== 'admin' && <button className="btn btn-ghost btn-sm" onClick={() => reset(u)}>🔑 Parolni tiklash</button>}</td>
              </tr>
            ))}
            {list.length === 0 && <tr><td colSpan="9" className="muted center">Hech narsa topilmadi</td></tr>}
          </tbody>
        </table>
      </div>

      {temp && (
        <Modal title="Vaqtinchalik parol" onClose={() => setTemp(null)}>
          <div className="form">
            <p><b>{temp.user.name}</b> ({temp.user.email}) shu parol bilan saytga kiradi:</p>
            <p className="total-line"><b style={{ fontSize: '1.4rem', letterSpacing: '0.08em' }}>{temp.password}</b></p>
            <p className="muted small">Parolni ustozga yuboring va profilidan o'zgartirishini ayting. Bu oyna yopilgach parol qayta ko'rsatilmaydi.</p>
            <button className="btn btn-primary" onClick={() => setTemp(null)}>Tushundim</button>
          </div>
        </Modal>
      )}
    </>
  );
}
