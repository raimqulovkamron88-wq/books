import { createContext, useContext, useEffect, useMemo, useState } from 'react';

const CartCtx = createContext(null);
export const useCart = () => useContext(CartCtx);

export function CartProvider({ children }) {
  const [items, setItems] = useState(() => {
    try { return JSON.parse(localStorage.getItem('ya_cart')) || []; } catch { return []; }
  });
  useEffect(() => localStorage.setItem('ya_cart', JSON.stringify(items)), [items]);

  const add = (book, qty = 1) =>
    setItems((p) => {
      const ex = p.find((i) => i.id === book.id);
      const max = 999;
      if (ex) return p.map((i) => (i.id === book.id ? { ...i, ...snapshot(book), qty: Math.min(i.qty + qty, max) } : i));
      return [...p, { ...snapshot(book), qty: Math.min(qty, max) }];
    });
  const setQty = (id, qty) => setItems((p) => p.map((i) => (i.id === id ? { ...i, qty: Math.max(1, Math.min(qty, 999)) } : i)));
  const remove = (id) => setItems((p) => p.filter((i) => i.id !== id));
  const clear = () => setItems([]);
  const syncBooks = (books) =>
    setItems((p) => p.filter((i) => books.some((b) => b.id === i.id && b.inStock)).map((i) => {
      const b = books.find((x) => x.id === i.id);
      return { ...i, ...snapshot(b), qty: Math.min(i.qty, 999) };
    }));

  const count = items.reduce((s, i) => s + i.qty, 0);
  const total = items.reduce((s, i) => s + i.qty * i.price, 0);
  const value = useMemo(() => ({ items, add, setQty, remove, clear, syncBooks, count, total }), [items]); // eslint-disable-line
  return <CartCtx.Provider value={value}>{children}</CartCtx.Provider>;
}

const snapshot = (b) => ({ id: b.id, title: b.title, author: b.author, price: b.price, cover_a: b.cover_a, cover_b: b.cover_b, stock: b.stock });
