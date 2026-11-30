import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api.js';
import { useLive } from '../context/AuthContext.jsx';
import { useCart } from '../context/CartContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { BookCover, Empty, Spinner } from '../components/common.jsx';
import { money } from '../utils.js';

export default function BookDetail() {
  const { id } = useParams();
  const [book, setBook] = useState(undefined);
  const [qty, setQty] = useState(1);
  const { add } = useCart();
  const toast = useToast();
  const nav = useNavigate();

  const load = useCallback(() => api.get(`/api/books/${id}`).then(setBook).catch(() => setBook(null)), [id]);
  useEffect(() => { load(); }, [load]);
  useLive('books:changed', load);

  if (book === undefined) return <Spinner />;
  if (book === null) return <div className="container section"><Empty icon="😕" text="Kitob topilmadi" /></div>;
  const max = Math.max(1, book.stock);

  return (
    <div className="container section">
      <Link to="/books" className="link">← Barcha kitoblar</Link>
      <div className="detail">
        <BookCover book={book} size="lg" />
        <div className="detail-info">
          <span className="chip">{book.category}</span>
          <h1>{book.title}</h1>
          {book.author && <p className="muted big">{book.author}</p>}
          <p>{book.description || 'Tavsif kiritilmagan.'}</p>
          <ul className="meta">
            {book.pages > 0 && <li><span>Sahifalar</span><b>{book.pages}</b></li>}
            <li><span>Mavjudligi</span><b className="ok-text">Buyurtma asosida chop etiladi</b></li>
          </ul>
          <div className="detail-price">{money(book.price)}</div>
          {book.inStock && (
            <div className="row">
              <div className="qty">
                <button onClick={() => setQty(Math.max(1, qty - 1))}>−</button>
                <span>{qty}</span>
                <button onClick={() => setQty(Math.min(max, qty + 1))}>+</button>
              </div>
              <button className="btn btn-primary btn-lg" onClick={() => { add(book, qty); toast('Savatga qo\'shildi', 'success'); }}>🛒 Savatga qo'shish</button>
              <button className="btn btn-accent btn-lg" onClick={() => { add(book, qty); nav('/cart'); }}>Hoziroq buyurtma berish</button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
