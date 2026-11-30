import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { LogoMark } from '../components/Logo.jsx';

export default function Login() {
  const { login } = useAuth();
  const nav = useNavigate();
  const loc = useLocation();
  const [f, setF] = useState({ email: '', password: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setErr(''); setBusy(true);
    try {
      const u = await login(f.email, f.password);
      nav(loc.state?.from || (u.role === 'admin' ? '/admin' : '/'), { replace: true });
    } catch (e2) { setErr(e2.message); } finally { setBusy(false); }
  };

  return (
    <div className="auth-wrap">
      <form className="card auth-card form" onSubmit={submit}>
        <div className="center"><LogoMark size={56} /></div>
        <h2>Hisobingizga kirish</h2>
        <label>Email manzilingiz <input type="email" className="input" placeholder="ism@gmail.com" required autoFocus value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></label>
        <label>Parol <input type="password" className="input" required value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></label>
        {err && <div className="alert">{err}</div>}
        <button className="btn btn-primary btn-lg block" disabled={busy}>{busy ? 'Kirilmoqda...' : 'Kirish'}</button>
        <p className="center muted">Hisobingiz yo'qmi? <Link to="/register" className="link">Yangi hisob yarating</Link></p>
      </form>
    </div>
  );
}
