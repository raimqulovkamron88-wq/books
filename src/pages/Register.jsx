import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { LogoMark } from '../components/Logo.jsx';
import { api } from '../api.js';

export default function Register() {
  const { register } = useAuth();
  const nav = useNavigate();
  const loc = useLocation();
  const [f, setF] = useState({ name: '', email: '', phone: '+998 ', branch: '', password: '', confirm: '' });
  const [branches, setBranches] = useState([]);
  useEffect(() => { api.get('/api/branches').then(setBranches).catch(() => {}); }, []);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    if (f.password !== f.confirm) return setErr('Parollar mos kelmadi');
    setErr(''); setBusy(true);
    try {
      await register({ name: f.name, email: f.email, phone: f.phone, branch: f.branch, password: f.password });
      nav(loc.state?.from || '/', { replace: true });
    } catch (e2) { setErr(e2.message); } finally { setBusy(false); }
  };

  return (
    <div className="auth-wrap">
      <form className="card auth-card form" onSubmit={submit}>
        <div className="center"><LogoMark size={56} /></div>
        <h2>Ro'yxatdan o'tish</h2>
        <p className="center muted">Bu sayt faqat ustozlar uchun. Ro'yxatdan o'tgach avtomatik ustozlar jadvaliga qo'shilasiz va buyurtmalaringizni kuzatib borasiz.</p>
        <label>Ismingiz <input className="input" required autoFocus value={f.name} onChange={set('name')} placeholder="Ism familiya" /></label>
        <label>Email manzilingiz <input type="email" className="input" required value={f.email} onChange={set('email')} placeholder="ism@gmail.com" autoComplete="email" /><span className="hint">Tizimga kirish uchun shu email kerak bo'ladi. Buyurtma xabari ham shu emailga keladi</span></label>
        <label>Telefon raqamingiz <input className="input" type="tel" inputMode="tel" required value={f.phone} onChange={set('phone')} placeholder="+998 90 123 45 67" autoComplete="tel" /><span className="hint">Buyurtma haqidagi SMS shu raqamga keladi</span></label>
        <label>Qaysi filialda dars berasiz? <span className="hint inline">(shart emas)</span>
          <select className="input" value={f.branch} onChange={set('branch')}>
            <option value="">Tanlang</option>
            {branches.map((b) => <option key={b} value={b}>{b}</option>)}
          </select>
        </label>
        <label>Parol o'ylab toping <input type="password" className="input" required minLength={6} value={f.password} onChange={set('password')} autoComplete="new-password" /><span className="hint">Kamida 6 ta belgi</span></label>
        <label>Parolni yana bir marta yozing <input type="password" className="input" required value={f.confirm} onChange={set('confirm')} autoComplete="new-password" /></label>
        {err && <div className="alert">{err}</div>}
        <button className="btn btn-accent btn-lg block" disabled={busy}>{busy ? 'Yaratilmoqda...' : 'Akkaunt yaratish'}</button>
        <p className="center muted">Akkauntingiz bormi? <Link to="/login" className="link">Kirish</Link></p>
      </form>
    </div>
  );
}
