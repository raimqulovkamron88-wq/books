import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { useLive } from '../context/AuthContext.jsx';
import { useCart } from '../context/CartContext.jsx';
import BookCard from '../components/BookCard.jsx';
import { Empty, Spinner } from '../components/common.jsx';

export default function Books() {
  const [books, setBooks] = useState(null);
  const [cats, setCats] = useState([]);
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('');
  const [sort, setSort] = useState('new');
  const { syncBooks } = useCart();

  const load = useCallback(() => {
    const p = new URLSearchParams();
    if (q) p.set('q', q);
    if (cat) p.set('category', cat);
    return api.get(`/api/books?${p}`).then(setBooks);
  }, [q, cat]);

  useEffect(() => { const t = setTimeout(load, 200); return () => clearTimeout(t); }, [load]);
  useEffect(() => { api.get('/api/categories').then(setCats); }, []);
  useLive('books:changed', () => { load(); api.get('/api/categories').then(setCats); });
  useEffect(() => { if (books && !q && !cat) syncBooks(books); }, [books]); // eslint-disable-line

  const list = books && [...books].sort((a, b) =>
    sort === 'cheap' ? a.price - b.price : sort === 'expensive' ? b.price - a.price : sort === 'title' ? a.title.localeCompare(b.title) : b.id - a.id);

  return (
    <div className="container section">
      <h1 className="page-title">Kitoblar</h1>
      <div className="filters">
        <input className="input" placeholder="🔍 Kitob nomini yozib qidiring..." value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="input" value={sort} onChange={(e) => setSort(e.target.value)}>
          <option value="new">Avval yangilari</option>
          <option value="cheap">Avval arzonlari</option>
          <option value="expensive">Avval qimmatlari</option>
          <option value="title">Alifbo bo'yicha</option>
        </select>
      </div>
      <div className="chips">
        <button className={`chip-btn ${cat === '' ? 'active' : ''}`} onClick={() => setCat('')}>Barchasi</button>
        {cats.map((c) => <button key={c} className={`chip-btn ${cat === c ? 'active' : ''}`} onClick={() => setCat(c)}>{c}</button>)}
      </div>
      {!list ? <Spinner /> : list.length === 0 ? <Empty icon="🔎" text="Hech narsa topilmadi" /> : (
        <div className="grid">{list.map((b) => <BookCard key={b.id} book={b} />)}</div>
      )}
    </div>
  );
}
