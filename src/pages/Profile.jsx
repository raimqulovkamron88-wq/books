import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { fmtDate } from '../utils.js';

export default function Profile() {
  const { user, setUser } = useAuth();
  const toast = useToast();
  const [f, setF] = useState({ name: user.name, phone: user.phone || '', address: user.address || '', branch: user.branch || '' });
  const [branches, setBranches] = useState([]);
  useEffect(() => { api.get('/api/branches').then(setBranches).catch(() => {}); }, []);
  const [p, setP] = useState({ current: '', next: '' });

  const save = async (e) => {
    e.preventDefault();
    try { setUser(await api.put('/api/me', f)); toast('Profil saqlandi', 'success'); } catch (er) { toast(er.message, 'error'); }
  };
  const changePass = async (e) => {
    e.preventDefault();
    try { await api.put('/api/me/password', p); setP({ current: '', next: '' }); toast('Parol almashtirildi', 'success'); } catch (er) { toast(er.message, 'error'); }
  };

  return (
    <div className="container section">
      <h1 className="page-title">Profil</h1>
      <div className="profile-layout">
        <div className="card profile-card">
          <div className="avatar avatar-lg">{user.name[0]?.toUpperCase()}</div>
          <h3>{user.name}</h3>
          <p className="muted">{user.email}</p>
          <span className={`badge ${user.role === 'admin' ? 'b-red' : 'b-blue'}`}>{user.role === 'admin' ? 'Administrator' : 'Ustoz'}</span>
          <p className="muted small">Ro'yxatdan o'tgan: {fmtDate(user.created_at)}</p>
        </div>
        <div className="stack">
          <form className="card form" onSubmit={save}>
            <h3>Shaxsiy ma'lumotlar</h3>
            <label>Ism <input className="input" required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
            <label>Email <input className="input" value={user.email} disabled /></label>
            <label>Telefon <input className="input" type="tel" inputMode="tel" required value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} placeholder="+998 90 123 45 67" /><span className="hint">Buyurtma haqidagi SMS shu raqamga keladi</span></label>
            <label>Filial
              <select className="input" value={f.branch} onChange={(e) => setF({ ...f, branch: e.target.value })}>
                <option value="">Tanlanmagan</option>
                {branches.map((b) => <option key={b} value={b}>{b}</option>)}
              </select>
            </label>
            <label>Manzil <textarea className="input" rows="2" value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} /></label>
            <button className="btn btn-primary">Saqlash</button>
          </form>
          <form className="card form" onSubmit={changePass}>
            <h3>Parolni almashtirish</h3>
            <label>Joriy parol <input type="password" className="input" required value={p.current} onChange={(e) => setP({ ...p, current: e.target.value })} /></label>
            <label>Yangi parol <input type="password" className="input" required minLength={6} value={p.next} onChange={(e) => setP({ ...p, next: e.target.value })} /></label>
            <button className="btn btn-primary">Almashtirish</button>
          </form>
        </div>
      </div>
    </div>
  );
}
