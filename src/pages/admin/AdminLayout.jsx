import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { LogoMark } from '../../components/Logo.jsx';

// [yo'l, belgi, nom, qisqa tushuntirish]
const links = [
  ['/admin', '🏠', 'Umumiy ko\'rinish', 'Do\'konda hozir nima bo\'layotganini bir qarashda ko\'ring.', true],
  ['/admin/orders', '🧾', 'Buyurtmalar', 'Ustozlar bergan buyurtmalar. Har birini ochib, keyingi qadamga o\'tkazing: qabul qilish → tayyorlash → filialga yuborish → topshirish.'],
  ['/admin/books', '📚', 'Kitoblar', 'Saytda ko\'rinadigan kitoblar va narxlari. Yangi kitob qo\'shing yoki narxni o\'zgartiring.'],
  ['/admin/warehouse', '🏬', 'Ombor', 'Qaysi kitobdan nechta qolgani. Kerak bo\'lsa qo\'lda kirim yoki chiqim yozing.'],
  ['/admin/production', '🏭', 'Kitob chop etish', 'Yangi kitob chop etilganda shu yerga yozing — omborga o\'zi qo\'shiladi.'],
  ['/admin/expenses', '💸', 'Xarajatlar', 'Siyoh va qog\'oz uchun qilingan xarajatlarni yozib boring.'],
  ['/admin/report', '🧮', 'Hisobot', 'Pul qancha kirdi, qancha chiqdi va qancha foyda qoldi.'],
  ['/admin/teachers', '👩‍🏫', 'Ustozlar jadvali', 'Saytdan ro\'yxatdan o\'tgan har bir ustoz shu jadvalga o\'zi tushadi. Kim, qaysi kitob, nechta, qachon va qancha pul — hammasi shu yerda.'],
  ['/admin/users', '👥', 'Akkauntlar', 'Saytga kirish uchun ro\'yxatdan o\'tgan ustozlar. Akkauntlar hech qachon o\'chmaydi; ro\'yxatni yuklab olish va parolni tiklash shu yerda.'],
  ['/admin/payment', '💳', 'Karta to\'lovi', 'Ustozlar pul o\'tkazadigan karta raqamini shu yerda kiriting.'],
  ['/admin/settings', '🔔', 'Xabarnomalar', 'Yangi buyurtma kelganda Telegram, SMS yoki email orqali xabar olish.'],
];

export default function AdminLayout() {
  const { pathname } = useLocation();
  const cur = [...links].reverse().find(([to]) => pathname === to || pathname.startsWith(`${to}/`)) || links[0];
  return (
    <div className="admin">
      <aside className="sidebar">
        <div className="side-title"><LogoMark size={30} /> <span>Boshqaruv paneli</span></div>
        <nav>
          {links.map(([to, icon, label, , end]) => (
            <NavLink key={to} to={to} end={end}><span>{icon}</span> {label}</NavLink>
          ))}
        </nav>
      </aside>
      <main className="admin-main">
        <p className="page-help">{cur[1]} {cur[3]}</p>
        <Outlet />
      </main>
    </div>
  );
}
