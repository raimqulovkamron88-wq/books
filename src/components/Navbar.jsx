import { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import Logo from './Logo.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useCart } from '../context/CartContext.jsx';

export default function Navbar() {
  const { user, logout } = useAuth();
  const { count } = useCart();
  const [open, setOpen] = useState(false);
  const nav = useNavigate();
  const close = () => setOpen(false);

  return (
    <header className="navbar">
      <div className="container nav-inner">
        <Link to="/" onClick={close} aria-label="Bosh sahifa"><Logo /></Link>
        <button className="burger" onClick={() => setOpen(!open)} aria-label="Menyuni ochish">{open ? '✕' : '☰'} <span>Menyu</span></button>
        <nav className={`nav-links ${open ? 'open' : ''}`}>
          <NavLink to="/" end onClick={close}>Bosh sahifa</NavLink>
          <NavLink to="/books" onClick={close}>Kitoblar</NavLink>
          {user && user.role !== 'admin' && <NavLink to="/orders" onClick={close}>Buyurtmalarim</NavLink>}
          {user?.role === 'admin' && <NavLink to="/admin" onClick={close}>⚙️ Boshqaruv paneli</NavLink>}
          <NavLink to="/cart" className="cart-link" onClick={close}>
            🛒 Savat {count > 0 && <span className="cart-badge">{count}</span>}
          </NavLink>
          {user ? (
            <>
              <NavLink to="/profile" onClick={close} className="nav-user" title="Mening ma'lumotlarim">
                <span className="avatar">{user.name[0]?.toUpperCase()}</span>
                <span>{user.name.split(' ')[0]}</span>
              </NavLink>
              <button className="btn btn-ghost btn-sm" onClick={() => { logout(); close(); nav('/'); }}>Chiqish</button>
            </>
          ) : (
            <>
              <Link to="/login" className="btn btn-ghost btn-sm" onClick={close}>Kirish</Link>
              <Link to="/register" className="btn btn-accent btn-sm" onClick={close}>Ro'yxatdan o'tish</Link>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}
