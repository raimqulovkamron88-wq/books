import { useCallback, useEffect, useState } from 'react';
import { Link, Route, Routes } from 'react-router-dom';
import Navbar from './components/Navbar.jsx';
import Logo from './components/Logo.jsx';
import { RequireAuth } from './components/Guards.jsx';
import { useLive, useAuth } from './context/AuthContext.jsx';
import { useToast } from './context/ToastContext.jsx';
import { STATUS } from './utils.js';

import Home from './pages/Home.jsx';
import Books from './pages/Books.jsx';
import BookDetail from './pages/BookDetail.jsx';
import Cart from './pages/Cart.jsx';
import Checkout from './pages/Checkout.jsx';
import Pay from './pages/Pay.jsx';
import MyOrders from './pages/MyOrders.jsx';
import Profile from './pages/Profile.jsx';
import Login from './pages/Login.jsx';
import Register from './pages/Register.jsx';
import AdminLayout from './pages/admin/AdminLayout.jsx';
import Dashboard from './pages/admin/Dashboard.jsx';
import AdminOrders from './pages/admin/AdminOrders.jsx';
import AdminBooks from './pages/admin/AdminBooks.jsx';
import Warehouse from './pages/admin/Warehouse.jsx';
import Expenses from './pages/admin/Expenses.jsx';
import Production from './pages/admin/Production.jsx';
import Report from './pages/admin/Report.jsx';
import Teachers from './pages/admin/Teachers.jsx';
import AdminUsers from './pages/admin/AdminUsers.jsx';
import Settings from './pages/admin/Settings.jsx';
import PaySettings from './pages/admin/PaySettings.jsx';

function beep() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    [880, 1175].forEach((f, i) => {
      const o = ctx.createOscillator(); const g = ctx.createGain();
      o.frequency.value = f; o.connect(g); g.connect(ctx.destination);
      const t = ctx.currentTime + i * 0.18;
      g.gain.setValueAtTime(0.2, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
      o.start(t); o.stop(t + 0.17);
    });
  } catch { /* tovush bloklangan */ }
}

// real vaqtdagi bildirishnomalar
function LiveNotifier() {
  const toast = useToast();
  const { user } = useAuth();
  useLive('orders:new', useCallback((o) => {
    toast(`🆕 Yangi buyurtma #${o.id} — ${o.user?.name}`, 'success');
    beep();
    try {
      if ('Notification' in window && Notification.permission === 'granted')
        new Notification(`Yangi buyurtma #${o.id}`, { body: `${o.user?.name} — ${o.items.length} ta kitob`, icon: '/logo-mark.png' });
    } catch { /* ruxsat yo'q */ }
  }, [toast]));
  useLive('payments:new', useCallback((p) => { toast(`💳 Karta to'lovi: buyurtma #${p.id} — tekshirib tasdiqlang`, 'success'); beep(); }, [toast]));
  useLive('orders:updated', useCallback((o) => {
    if (user && user.role !== 'admin' && o.user_id === user.id) {
      if (o.pay_state === 'paid' && o.payment === 'card' && o.status === 'new') toast(`Buyurtma #${o.id}: to'lov qabul qilindi ✅`, 'success');
      else toast(`Buyurtma #${o.id} holati: ${STATUS[o.status]?.label}`, 'info');
    }
  }, [toast, user]));
  return null;
}

// Telefonda jadval qatorlari "karta" bo'lib ko'rinadi: har bir katak o'z sarlavhasini
// (ustun nomini) oldidan ko'rsatadi. Sarlavhalar jadvaldan o'zi olinadi.
function useResponsiveTables() {
  useEffect(() => {
    let raf = 0;
    const label = () => {
      raf = 0;
      document.querySelectorAll('table.table').forEach((t) => {
        const heads = [...t.querySelectorAll('thead th')].map((th) => th.textContent.trim());
        t.querySelectorAll('tbody tr').forEach((tr) => {
          let col = 0;
          [...tr.children].forEach((td) => {
            const text = heads[col] || '';
            if (text && td.getAttribute('data-label') !== text) td.setAttribute('data-label', text);
            else if (!text && td.hasAttribute('data-label')) td.removeAttribute('data-label');
            col += td.colSpan || 1;
          });
        });
      });
    };
    const run = () => { if (!raf) raf = requestAnimationFrame(label); };
    const mo = new MutationObserver(run);
    mo.observe(document.body, { childList: true, subtree: true });
    run();
    return () => { mo.disconnect(); if (raf) cancelAnimationFrame(raf); };
  }, []);
}

function NotFound() {
  return <div className="container section center"><h1>404</h1><p className="muted">Sahifa topilmadi</p><Link to="/" className="btn btn-primary">Bosh sahifa</Link></div>;
}

export default function App() {
  useResponsiveTables();
  const [theme, setTheme] = useState(() => { try { return localStorage.getItem('ya_theme') || 'light'; } catch { return 'light'; } });
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try { localStorage.setItem('ya_theme', theme); } catch { /* maxfiy rejim */ }
  }, [theme]);

  return (
    <>
      <Navbar />
      <LiveNotifier />
      <div className="page">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/books" element={<Books />} />
          <Route path="/books/:id" element={<BookDetail />} />
          <Route path="/cart" element={<Cart />} />
          <Route path="/checkout" element={<RequireAuth><Checkout /></RequireAuth>} />
          <Route path="/pay/:id" element={<RequireAuth><Pay /></RequireAuth>} />
          <Route path="/orders" element={<RequireAuth><MyOrders /></RequireAuth>} />
          <Route path="/profile" element={<RequireAuth><Profile /></RequireAuth>} />
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/admin" element={<RequireAuth admin><AdminLayout /></RequireAuth>}>
            <Route index element={<Dashboard />} />
            <Route path="orders" element={<AdminOrders />} />
            <Route path="books" element={<AdminBooks />} />
            <Route path="warehouse" element={<Warehouse />} />
            <Route path="production" element={<Production />} />
            <Route path="expenses" element={<Expenses />} />
            <Route path="report" element={<Report />} />
            <Route path="teachers" element={<Teachers />} />
            <Route path="users" element={<AdminUsers />} />
            <Route path="payment" element={<PaySettings />} />
            <Route path="settings" element={<Settings />} />
          </Route>
          <Route path="*" element={<NotFound />} />
        </Routes>
      </div>
      <footer className="footer">
        <div className="container foot-inner">
          <Logo />
          <p>© {new Date().getFullYear()} Young Adults Team</p>
          <button className="theme-link" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>{theme === 'dark' ? '☀️ Yorug\' ko\'rinish' : '🌙 Qorong\'i ko\'rinish'}</button>
        </div>
      </footer>
    </>
  );
}
