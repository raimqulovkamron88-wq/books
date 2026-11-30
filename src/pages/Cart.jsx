import { Link, useNavigate } from 'react-router-dom';
import { useCart } from '../context/CartContext.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { BookCover, Empty } from '../components/common.jsx';
import Steps from '../components/Steps.jsx';
import { money } from '../utils.js';

export default function Cart() {
  const { items, setQty, remove, clear, total } = useCart();
  const { user } = useAuth();
  const nav = useNavigate();

  if (items.length === 0)
    return (
      <div className="container section">
        <Empty icon="🛒" text="Savatingiz bo'sh" />
        <div className="center"><Link to="/books" className="btn btn-primary">Kitoblarni ko'rish</Link></div>
      </div>
    );

  return (
    <div className="container section narrow-wide">
      <Steps current={0} />
      <h1 className="page-title">Savatingiz</h1>
      <div className="cart-layout">
        <div className="card list">
          {items.map((i) => (
            <div className="cart-row" key={i.id}>
              <BookCover book={i} size="sm" />
              <div className="grow">
                <Link to={`/books/${i.id}`}><b>{i.title}</b></Link>
                {i.author && <p className="muted">{i.author}</p>}
                <strong>{money(i.price)}</strong>
              </div>
              <div className="qty">
                <button onClick={() => setQty(i.id, i.qty - 1)}>−</button>
                <span>{i.qty}</span>
                <button onClick={() => setQty(i.id, i.qty + 1)}>+</button>
              </div>
              <b className="line-total">{money(i.price * i.qty)}</b>
              <button className="btn btn-ghost btn-sm danger-text" onClick={() => remove(i.id)}>O'chirish</button>
            </div>
          ))}
        </div>
        <aside className="card summary">
          <h3>Hisob</h3>
          <div className="sum-row"><span>Kitoblar soni</span><b>{items.reduce((s, i) => s + i.qty, 0)} dona</b></div>
          <div className="sum-row total"><span>Jami to'lov</span><b>{money(total)}</b></div>
          <button className="btn btn-accent btn-lg block" onClick={() => nav(user ? '/checkout' : '/login', { state: { from: '/checkout' } })}>
            {user ? 'Davom etish →' : 'Kirish va davom etish →'}
          </button>
          <button className="link center" onClick={clear}>Savatni bo'shatish</button>
          {!user && <p className="muted small center">Buyurtma berish uchun avval tizimga kirishingiz kerak</p>}
        </aside>
      </div>
    </div>
  );
}
