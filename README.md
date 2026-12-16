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

1. Har kimga 6 ta yashirin karta: Profession, Biology, Health, Hobby, Baggage, Fact + 1 ta Special card.
2. Katastrofa e'lon qilinadi. Bunkerda o'yinchilarning **yarmiga** joy bor. 5 ta bunker kartasi har raundda bittadan ochiladi.
3. Har raundda navbat bilan har kim 1 ta kartasini ochadi va ~30 soniya o'zini himoya qiladi (1-raundda — **Profession** majburiy),
   keyin umumiy muhokama.
4. 2-raunddan boshlab jadval bo'yicha ovoz berish: eng ko'p ovoz olgan haydaladi. Teng bo'lsa — har biri oxirgi so'zni aytadi,
   qayta ovoz; yana teng bo'lsa — qur'a.
5. Haydalganlar o'yinda qoladi: gapiradi, oxirgi haydalgan keyingi ovozda qatnashadi, "exile" kartalarini o'ynaydi.
6. 5-raunddan keyin eshik yopiladi: bunkerdagilar kartalari to'liq ochiladi va **tahdidlar** (odatda 2 ta) chiqadi.
   Hamma (haydalganlar ham) "bu guruh omon qoladimi?" deb ovoz beradi.

Barcha 22 ta special karta avtomatik ishlaydi (Plan B, Kompromat, Loud voice, Protect… va h.k.).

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
src/net/                 relay, shifrlash, host va o'yinchi ulanishi, localStorage
src/components/          ekranlar: Home, Lobby, Game, ActionPanel, MyHand, PlayerBoard, BunkerPanel
tests/engine.test.js     to'liq o'yinlar va special kartalar testlari
```
