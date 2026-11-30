import { Link } from 'react-router-dom';
import { BookCover } from './common.jsx';
import { useCart } from '../context/CartContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { money } from '../utils.js';

export default function BookCard({ book }) {
  const { add } = useCart();
  const toast = useToast();
  return (
    <article className="card book-card">
      <Link to={`/books/${book.id}`} className="book-cover-link">
        <BookCover book={book} />
        {!book.inStock && <span className="ribbon">Tugagan</span>}
      </Link>
      <div className="book-info">
        <span className="chip">{book.category}</span>
        <Link to={`/books/${book.id}`}><h3>{book.title}</h3></Link>
        {book.author && <p className="muted">{book.author}</p>}
        <div className="book-bottom">
          <strong className="price">{money(book.price)}</strong>
          <button
            className="btn btn-primary btn-sm"
            disabled={!book.inStock}
            onClick={() => { add(book); toast(`"${book.title}" savatga qo'shildi`, 'success'); }}
          >
            🛒 Savatga
          </button>
        </div>
        {book.inStock && book.stock <= 5 && <small className="warn-text">Faqat {book.stock} dona qoldi</small>}
      </div>
    </article>
  );
}
