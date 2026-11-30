export const money = (n) => `${new Intl.NumberFormat('ru-RU').format(Number(n) || 0)} so'm`;

export const fmtDate = (s) => {
  if (!s) return '';
  const d = new Date(s.replace(' ', 'T') + 'Z');
  return d.toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
};

export const fmtDay = (s) => {
  if (!s) return '';
  const [y, m, d] = String(s).slice(0, 10).split('-');
  return `${d}.${m}.${y}`;
};
export const todayStr = () => new Date().toISOString().slice(0, 10);

export const STATUS = {
  new: { label: 'Yangi', cls: 'b-blue', icon: '🆕' },
  confirmed: { label: 'Qabul qilindi', cls: 'b-yellow', icon: '✅' },
  packing: { label: 'Tayyorlanmoqda', cls: 'b-orange', icon: '📦' },
  shipping: { label: 'Filialda tayyor', cls: 'b-purple', icon: '🏫' },
  delivered: { label: 'Topshirildi', cls: 'b-green', icon: '🎉' },
  cancelled: { label: 'Bekor qilindi', cls: 'b-red', icon: '✖' },
};
export const FLOW = ['new', 'confirmed', 'packing', 'shipping', 'delivered'];

export const EXPENSE_CATS = {
  ink: { label: 'Siyoh', icon: '🖨', hint: 'blok bilan olinadi (1 blok = 20 idishcha)' },
  paper: { label: 'A4 qog\'oz', icon: '📄', hint: 'pachka bilan olinadi (1 pachka = 500 varaq)' },
};
export const catOf = (k) => EXPENSE_CATS[k] || { label: 'Boshqa', icon: '🧾' };
export const SHEETS_PER_PACK = 500;
export const BOTTLES_PER_BLOCK = 20;
export const num = (n) => new Intl.NumberFormat('ru-RU').format(Math.round(Number(n) || 0));

export const REASON = {
  production: 'Ishlab chiqarildi',
  production_undo: 'Partiya bekor',
  restock: 'Kirim (qo\'lda)',
  writeoff: 'Chiqim',
  order: 'Buyurtma',
  cancel: 'Bekor (qaytdi)',
  adjust: 'Tuzatish',
  teacher: 'Ustozga berildi',
  teacher_order: 'Ustoz buyurtmasi topshirildi',
  teacher_undo: 'Ustoz yozuvi o\'chirildi',
};

// ---------- to'lov ----------
export const PAY_STATE = {
  unpaid: { label: 'To\'lanmagan', cls: 'b-gray' },
  checking: { label: 'Tekshirilmoqda', cls: 'b-yellow' },
  paid: { label: 'To\'langan', cls: 'b-green' },
};
// karta raqamini 4 tadan guruhlash: 8600 1234 5678 9012
export const fmtCard = (n = '') => String(n).replace(/\D/g, '').replace(/(.{4})/g, '$1 ').trim();

// buyurtma holati — ustozga tushunarli gap bilan
export const STATUS_HELP = {
  new: 'Buyurtmangiz qabul qilindi. Tez orada siz bilan bog\'lanamiz.',
  confirmed: 'Buyurtmangiz tasdiqlandi.',
  packing: 'Kitoblaringiz tayyorlanmoqda.',
  shipping: 'Kitoblaringiz filialda tayyor — kelib olib ketishingiz mumkin.',
  delivered: 'Kitoblar sizga topshirildi. Xaridingiz uchun rahmat!',
  cancelled: 'Buyurtma bekor qilindi.',
};

// rasmni kichraytirib (kompyuter/telefon surati katta bo'ladi), JPEG data URL qaytaradi
export function shrinkImage(file, max = 1280, quality = 0.82) {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) return reject(new Error('Faqat rasm tanlang (JPG yoki PNG)'));
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL('image/jpeg', quality));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Rasmni o\'qib bo\'lmadi')); };
    img.src = url;
  });
}

// bekor qilingan buyurtma uchun pul qaytarish holati
export const REFUND = {
  pending: { label: 'Pul qaytarilishi kerak', cls: 'b-orange' },
  refunded: { label: 'Pul qaytarildi', cls: 'b-green' },
};
