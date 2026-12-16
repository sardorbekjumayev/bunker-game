# Bunker — onlayn ziyofat o'yini (React)

"Bunker" o'yinining veb-versiyasi: telefon va kompyuterda o'ynash mumkin, interfeys va barcha kartalar **ingliz tilida**.
Ma'lumotlar bazasi (MySQL) va server **yo'q** — Vercel yoki Netlify'ga oddiy statik sayt sifatida joylanadi.

## Qanday ishlaydi

- Bir kishi **xona ochadi** va 5 belgili **kod** oladi (masalan `K7MQX`). Qolganlar saytni ochib, shu kodni terib kiradi
  (yoki "Share invite link" orqali havolani yuboradi).
- **Xonani ochgan qurilma o'yinni yuritadi**: barcha holat shu brauzerning xotirasida (localStorage) saqlanadi.
  Sahifa yangilansa ham o'yin davom etadi.
- **Bitta qurilma — bitta o'yin.** O'yinda turgan qurilma boshqa xona ochishi yoki boshqasiga qo'shilishi mumkin emas
  (avval "Leave game" bosiladi). O'yin boshlangandan keyin xonaga yangi odam kira olmaydi.
- Qurilmalar bepul ommaviy MQTT relay (WebSocket, `wss://broker.hivemq.com`, zaxira `broker.emqx.io`) orqali bog'lanadi.
  Har bir o'yinchining yashirin kartalari va ovozlari **shifrlanadi** (ECDH + AES-GCM), relay ularni o'qiy olmaydi.

## O'yin qoidalari (qisqa)

1. **Xona ochuvchi** xona nomini, maksimal o'yinchilar sonini, **bunkerdagi joylar sonini** (nechta odam omon qoladi)
   va o'yin tempini (Fast / Standard / Relaxed yoki alohida taymerlar) tanlaydi. Lobbida bot qo'shish mumkin.
2. Har kimga 6 ta yashirin karta: Profession, Biology, Health, Hobby, Baggage, Fact + 1 ta Special card.
   Yashirin kartani faqat egasi ko'radi; ochilgan karta hammaga ko'rinadi.
3. Har raund **o'zi yuradi** — hech kim "keyingi" tugmasini bosmaydi:
   - **Card opening** — hamma bir vaqtda o'z kartasidan bittasini ochadi (1-raundda Profession). Vaqt tugasa, tasodifiy karta ochiladi.
   - **Introductions** — navbat bilan har kimga o'zini himoya qilish uchun vaqt.
   - **Discussion** — umumiy muhokama; hamma "Ready" bossa, erta tugaydi.
   - **Voting** — har kim bir marta ovoz beradi (o'zgartirib bo'lmaydi). Eng ko'p ovoz olgan chiqib ketadi.
4. Teng bo'lsa: teng kelganlar qisqa himoya qiladi → qayta ovoz; yana teng bo'lsa (yoki hech kim ovoz bermasa) — qur'a.
5. Bunkerda joylar soniga teng odam qolganda (yoki 5-raunddan keyin) eshik yopiladi: tahdidlar ochiladi va hamma
   "bu guruh omon qoladimi?" deb ovoz beradi. Natijada kim omon qolgani va kim chiqib ketgani ko'rsatiladi.

Barcha taymerlar host qurilmasida ishlaydi (u "server" vazifasini bajaradi), muddat holat ichida saqlanadi —
sahifa yangilansa ham taymer qaytadan boshlanmaydi. Ovozli chat (WebRTC) va emoji reaksiyalar bor.

## Lokal ishga tushirish

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # o'yin mexanikasi testlari
npm run build      # dist/ papkaga tayyor sayt
```

> Eslatma: brauzer shifrlash (WebCrypto) faqat **https** yoki `localhost` da ishlaydi. Telefonda lokal IP (http://192.168…)
> orqali ochsangiz ishlamaydi — Vercel/Netlify'ga joylab o'ynang.

## Vercel'ga joylash

1. Loyihani GitHub'ga yuklang.
2. https://vercel.com → **Add New → Project** → repozitoriyni tanlang.
3. Framework: **Vite** (avtomatik aniqlanadi). Build: `npm run build`, Output: `dist` (`vercel.json` da bor).
4. **Deploy** → berilgan havolani do'stlarga yuboring.

CLI orqali: `npm i -g vercel && vercel --prod`

## Netlify'ga joylash

- GitHub orqali: https://app.netlify.com → **Add new site → Import from Git** (sozlamalar `netlify.toml` da).
- Yoki qo'lda: `npm run build`, so'ng `dist` papkasini https://app.netlify.com/drop ga sudrab tashlang.

## Muhim maslahatlar

- **Xona egasi (host) telefoni/oynasini yopmasin** — o'yin shu qurilmada ishlaydi. Ekran o'chmasligi uchun ilova
  Wake Lock'dan foydalanadi, lekin boshqa ilovaga o'tib ketmaslik kerak. Host qaytib kirsa, o'yin davom etadi.
- O'z relay serveringiz bo'lsa: `.env` faylga `VITE_MQTT_URL=wss://sizning-broker:8884/mqtt` yozing.

## Tuzilma

```
src/data/cards.en.json   kartalar (cards.json'ning inglizcha 1:1 tarjimasi)
src/data/cards.ru.json   asl ruscha kartalar
src/game/engine.js       o'yin qoidalari (faqat host qurilmasida bajariladi)
src/net/                 relay, shifrlash, host (o'yin soati), o'yinchi ulanishi, ovozli chat, localStorage
src/components/          ekranlar: Home, Lobby, Game (TopBar, PhaseHeader, Scenario, ActionCard, MyCards, PlayerList)
tests/engine.test.js     to'liq o'yinlar va special kartalar testlari
```
