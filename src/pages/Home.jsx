import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth, useLive } from '../context/AuthContext.jsx';
import BookCard from '../components/BookCard.jsx';
import { LogoMark } from '../components/Logo.jsx';
import { Spinner } from '../components/common.jsx';

const HOW = [
  ['1', '📖', 'Kitobni tanlang', 'Kitoblar bo\'limidan kerakli kitobni toping va «Savatga» tugmasini bosing.'],
  ['2', '📝', 'Filialni tanlang', 'Savatni oching va kitoblarni qaysi filialdan olishingizni tanlang.'],
  ['3', '🚚', 'Filialdan olib keting', 'Kitoblar tayyor bo\'lgach, o\'zingizga qulay filialdan olasiz va to\'laysiz.'],
];

export default function Home() {
  const { user } = useAuth();
  const [books, setBooks] = useState(null);
  const load = useCallback(() => api.get('/api/books').then(setBooks), []);
  useEffect(() => { load(); }, [load]);
  useLive('books:changed', load);

  return (
    <>
      <section className="hero">
        <div className="container hero-inner">
          <div>
            <span className="hero-tag">👩‍🏫 Faqat ustozlar uchun · Young Adults Team</span>
            <h1>Ustozlar uchun ingliz tili va IELTS kitoblari — <span className="grad">tez va oson</span></h1>
            <p>Ro'yxatdan o'ting, kerakli kitobni tanlab buyurtma bering va o'zingizga qulay filialdan olib keting. SMS yoqilgan bo'lsa telefoningizga, email sozlangan bo'lsa pochtangizga buyurtma tasdiqlanishi, tayyorlanishi, filialdan olishga tayyor bo'lishi, topshirilishi yoki bekor qilinishi haqida xabar yuboriladi.</p>
            <div className="hero-actions">
              <Link to="/books" className="btn btn-accent btn-lg">📚 Kitoblarni ko'rish</Link>
              {!user && <Link to="/register" className="btn btn-outline-light btn-lg">Ro'yxatdan o'tish</Link>}
            </div>
          </div>
          <div className="hero-art"><LogoMark size={210} /></div>
        </div>
      </section>

      <section className="container section how">
        <div className="section-head center-head"><h2>Buyurtma berish juda oson</h2><p className="muted">Hammasi 3 ta qadamda</p></div>
        <div className="how-grid">
          {HOW.map(([n, ico, t, d]) => (
            <div key={n} className="card how-card">
              <span className="how-num">{n}</span>
              <span className="how-ico">{ico}</span>
              <h3>{t}</h3>
              <p className="muted">{d}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="container section">
        <div className="section-head">
          <h2>Kitoblarimiz</h2>
          <Link to="/books" className="link">Hammasini ko'rish →</Link>
        </div>
        {!books ? <Spinner /> : <div className="grid">{books.slice(0, 8).map((b) => <BookCard key={b.id} book={b} />)}</div>}
        <div className="center mt"><Link to="/books" className="btn btn-primary btn-lg">Barcha kitoblarni ko'rish</Link></div>
      </section>
    </>
  );
}
