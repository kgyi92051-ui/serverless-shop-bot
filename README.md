# Serverless ဆိုင် Bot (Test Bot)

Railway ပေါ်က live ဆိုင် bot ကို မထိဘဲ၊ **bot အသစ်တစ်ခု**နဲ့ serverless စမ်းဖို့
Cloudflare Worker + D1 version ပါ။ Customer message ဝင်မှပဲ run တာမို့
server အမြဲဖွင့်ထားစရာ မလိုဘူး၊ Cloudflare free quota နဲ့ ဆိုင်အသေးအတွက် လုံလောက်တယ်။

## ပါဝင်တဲ့ flow

- `/start`, `/shop` (ပစ္စည်း button တွေ), `/paymentinfo`, `/cancel`
- ပစ္စည်းရွေး → KBZPay / WavePay ရွေး → ငွေလွှဲနံပါတ် ပြတယ်
- Customer က လွှဲထားတဲ့ ပမာဏ ဂဏန်းနဲ့ ပို့ + ပြေစာ screenshot ပို့
- **ပမာဏ ကွာရင်** လိုအပ်တဲ့ ပမာဏ / လွှဲထားတဲ့ ပမာဏ / ကွာခြားချက် ပြပြီး
  customer ကိုပဲ ပြောတယ် — **admin ကို approve မတောင်းဘူး**
- ပမာဏ မှန်ပြီး ပြေစာပါမှ admin ဆီ approval message (Transaction No စစ်ရန် +
  customer ရဲ့ t.me link + ပြေစာ photo + Confirm/Reject button) သွားတယ်
- Approve ပြီးရင် Id / Server / Name (သုံးခုလုံး မဖြစ်မနေ၊ Id/Server ဂဏန်း၊
  5–10 မိနစ်) တောင်းတယ်။ Premium ဆိုရင် username ပဲ တောင်းတယ်
- ဈေးနှုန်းတွေက live bot အတိုင်း (86 Diamonds 6,300 / Weekly Pass 8,800 /
  Premium 68,000 · 91,000 · 180,000 Ks စသည်)

## ⚠️ v1 မှာ မပါသေးတာ — OCR receipt စစ်တာ

Live bot က ပြေစာ screenshot ကို OCR ဖတ်ပြီး ပမာဏ တိုက်စစ်တယ်။
**ဒီ serverless v1 မှာ OCR မပါဘူး** — customer ရိုက်ထည့်တဲ့ ပမာဏကိုပဲ စစ်တယ်။
ဆိုလိုတာက customer က ပမာဏ မှန်အောင် ရိုက်ပြီး ပြေစာ အတု/အဟောင်း ပို့ရင်
bot က မသိဘူး။ ဒါကြောင့် **admin က Confirm မနှိပ်ခင် ပြေစာ photo နဲ့
KBZPay/WavePay app ထဲက Transaction No ကို ကိုယ်တိုင် စစ်ရမယ်**။
Test အဆင့်မှာ ဒါ အဆင်ပြေတယ်၊ live ပြောင်းမယ်ဆိုရင် OCR (သို့) manual
စစ်တာ သေချာလုပ်ဖို့ လိုတယ်။

နောက်ထပ် မပါသေးတာ: Telegram Stars payment, MLBB Account (code/stock) ပစ္စည်း,
admin command တွေ (/setprice စသည်) — ဈေးပြောင်းချင်ရင် D1 ထဲက
products table ကို ပြင်ရမယ်။

## Deploy လုပ်နည်း (အဆင့်ဆင့်)

### 1. Test bot အသစ် ဆောက်ပါ (BotFather)
1. Telegram မှာ **@BotFather** ကို ဖွင့်ပါ
2. `/newbot` ပို့ပြီး နာမည်နဲ့ username (အဆုံးမှာ `bot` ပါရမယ်) ပေးပါ
3. BotFather ပေးတဲ့ **token** ကို မှတ်ထားပါ — chat ထဲ မပို့ပါနဲ့၊
   အောက်က secret ထည့်တဲ့နေရာမှာပဲ သုံးပါ
4. ကိုယ့် Telegram user ID သိဖို့ **@userinfobot** ကို စာပို့ကြည့်ပါ
   (ADMIN_IDS မှာ ထည့်ဖို့)

### 2. Cloudflare account ဖွင့်ပါ
1. https://dash.cloudflare.com/sign-up မှာ email နဲ့ free account ဖွင့်ပါ
2. Computer မှာ Node.js ရှိရင် terminal မှာ:
   ```
   npm install -g wrangler
   wrangler login
   ```

### 3. D1 database ဆောက်ပြီး schema ထည့်ပါ
```
cd serverless-shop-bot
wrangler d1 create mlbb-shop-test
```
ထွက်လာတဲ့ `database_id` ကို `wrangler.toml` ထဲက
`REPLACE_WITH_YOUR_D1_DATABASE_ID` နေရာမှာ အစားထိုးပါ။ ပြီးရင်:
```
wrangler d1 execute mlbb-shop-test --remote --file=schema.sql
```

### 4. Secret တွေ ထည့်ပါ (တစ်ခုချင်း)
```
wrangler secret put BOT_TOKEN        # BotFather token
wrangler secret put ADMIN_IDS        # ကိုယ့် Telegram user ID (ဥပမာ 123456789)
wrangler secret put KBZ_NUMBER       # KBZPay နံပါတ်
wrangler secret put WAVE_NUMBER      # WavePay နံပါတ်
wrangler secret put WEBHOOK_SECRET   # ကိုယ်ကြိုက်တဲ့ စာသားရှည်ရှည် တစ်ခု
```
KBZ_NAME / WAVE_NAME လည်း ထည့်လို့ရတယ် (အကောင့်အမည် ပြဖို့၊ optional)။

### 5. Deploy လုပ်ပါ
```
wrangler deploy
```
ထွက်လာတဲ့ URL (ဥပမာ `https://mlbb-shop-test-bot.<account>.workers.dev`)
ကို မှတ်ထားပါ။

### 6. Telegram webhook ချိတ်ပါ
Browser မှာ ဒီ URL ကို ဖွင့်ပါ (`<TOKEN>`, `<WORKER_URL>`, `<SECRET>` အစားထိုးပါ):
```
https://api.telegram.org/bot<TOKEN>/setWebhook?url=<WORKER_URL>&secret_token=<SECRET>
```
`{"ok":true,...}` ပြန်လာရင် ရပြီ။

### 7. စမ်းပါ
Test bot ကို `/start` → `/shop` → Weekly Pass → KBZPay →
ပမာဏ `8800` ပို့ → ပြေစာ screenshot ပို့ → admin account ဆီ
approval message ရောက်လာရင် Confirm နှိပ်ပါ → Id/Server/Name တောင်းလာမယ်။

## Local test (deploy မလုပ်ခင်)
```
node test/run-tests.mjs
```
Happy path, ပမာဏမှား (admin မတောင်း), Name မပါ, Id ကို ပမာဏလို့
မဖတ်တဲ့ scenario, Premium username, admin မဟုတ်သူ approve မရ — 6 ခု စစ်တယ်။

## File တွေ
- `src/worker.js` — Worker code (build step မလို)
- `schema.sql` — D1 table တွေ + ပစ္စည်း/ဈေးနှုန်း seed
- `wrangler.toml` — Cloudflare config template
- `test/run-tests.mjs` — local test တွေ
