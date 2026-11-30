# Young Adults Books — kitob do'koni

React + Node.js/Express + SQLite + Socket.IO. Node 22.13+ kerak.

```bash
npm i
npm run dev
```
Sayt: http://localhost:5173

Admin login uchun `ADMIN_EMAIL` va `ADMIN_PASSWORD` muhit o'zgaruvchilarini sozlang (Replit Secrets yoki faqat lokal `.env`). Haqiqiy `.env` faylini ommaga tarqatmang.

Zaxira nusxalar: `server/backups/` (har kuni, oxirgi 14 kun).

## Akkauntlar va ustozlar
- Bu sayt **faqat ustozlar uchun**. Ro'yxatdan o'tgan har bir kishi (admindan boshqa) **avtomatik ustoz** bo'ladi va Admin panel → **Ustozlar jadvali**ga o'zi tushadi (ism, telefon, email, filial). Telefon raqam majburiy — SMS shu raqamga boradi.
- Qo'lda kiritilgan ustoz bilan email yoki telefon bir xil bo'lsa, ikkinchi nusxa ochilmaydi — ular bog'lanadi.
- Admin panel → **Akkauntlar**: ro'yxatni Excel (CSV) qilib yuklab olish, butun baza nusxasini yuklab olish, parolni unutgan ustozga vaqtinchalik parol berish.

## Ma'lumotlarni saqlash (akkauntlar yo'qolmasligi uchun)
Hamma akkaunt va buyurtmalar **server/data.sqlite** faylida. Yangi versiyani o'rnatganda shu faylni **o'chirmang va almashtirmang**: yangi arxivni ochgach, eski papkadagi `server/data.sqlite` (va bo'lsa `data.sqlite-wal`) faylini yangisiga ko'chiring. Yangi jadval va ustunlar mavjud yozuvlarni o'chirmasdan qo'shiladi.
Zaxira: `server/backups/` (har soatda yangilanadi, oxirgi 14 kun). Yangi akkaunt ochilganda ham 20 soniyadan keyin zaxira olinadi.
Boshqa joyga saqlash uchun `DB_FILE=/yo'l/data.sqlite` o'zgaruvchisini yozing.

## Ish tartibi (ishlab chiqarish)
1. **Chiqimlar** — faqat siyoh va A4 qog'oz xaridi yoziladi (siyoh blok bilan: 1 blok = 20 idishcha; qog'oz pachka bilan: 1 pachka = 500 varaq).
2. **Ishlab chiqarish** — kitob chop etilganda partiya qo'shiladi: omborga avtomatik kirim, qog'oz qoldig'idan varaq ayriladi, kitob tannarxi o'zi hisoblanadi.
3. **Ombor** — qo'lda kirim/chiqim (brak, sovg'a) ham yoziladi. Boshlang'ich qoldiq 0.
4. **Buyurtmalar** — Yangi → Qabul qilindi → Tayyorlanmoqda → Kuryerda → Yetkazildi. Admin qabul qilayotganda kitob tayyor bo'ladigan sanani kiritadi; ustoz uni «Buyurtmalarim» sahifasida ko'radi.
5. **Hisobot** — pul (naqd/karta), kitoblar balansi (chiqarilgan + kirim − sotilgan − chiqim = qoldiq; mos kelmasa ogohlantiradi), xomashyo.
Sof foyda = to'langan buyurtmalar − siyoh va qog'oz chiqimlari.

## Ustoz buyurtmalari
Admin ustoz qo'sha olmaydi va ustozga kitob/buyurtma kirita olmaydi. Ustoz o'zi ro'yxatdan o'tadi va kitobni o'zi tanlaydi; uning saytdagi har bir buyurtmasi **Ustozlar jadvali**ga avtomatik tushadi (ism, kitob, soni, umumiy summa, bergan puli, qarzi, buyurtma sanasi, olish sanasi, necha kunda tayyor). Bunday buyurtmalar «Buyurtmalar» bo'limida boshqariladi. Ustozga ketgan har bir SMS/email nusxasi Telegram botga ham yuboriladi (Xabarnomalarda Telegram yoqilgan bo'lsa). Eski qo'lda kiritilgan yozuvlar saqlanib qoladi. Qarz umumiy summadan berilgan pulni ayirib hisoblanadi. Admin buyurtmani qabul qilganda tayyor bo'lish sanasini belgilaydi; kitob topshirilganda olish sanasi yoziladi va ombordagi qoldiq kamayadi. Bekor qilingan, qisman to'langan buyurtmada qaytarilishi kerak bo'lgan pul ko'rsatiladi.

Ustozga SMS/email faqat buyurtma qabul qilinganda (tayyor sanasi bilan), bekor qilinganda yoki tayyor sanasi o'zgartirilganda yuboriladi. Oraliq holatlar xabar yubormaydi. Email va SMS **Xabarnomalar** bo'limida qadamma-qadam tushuntirish bilan sozlanadi (Gmail uchun «ilova paroli», SMS uchun Eskiz). «Saqlash va sinab ko'rish» tugmasi hammasini tekshirib, ishlasa o'zi yoqadi.

## Karta orqali to'lov
1. Admin panel → **Karta to'lovi** — karta raqami, egasi va bankni kiriting, «yoqish»ni belgilang.
2. Ustoz «Karta orqali» ni tanlaydi, sizning kartaga pul o'tkazadi, chek rasmini yuklab «To'lov qildim» bosadi.
3. Admin → **Buyurtmalar** → buyurtmani oching → chekni ko'rib, «Pul tushdi» yoki «Pul tushmadi» ni bosing.
Eslatma: bu kartadan-kartaga o'tkazma (qo'lda tasdiqlash). Payme/Click orqali avtomatik to'lov uchun ularning merchant hisobi kerak.
