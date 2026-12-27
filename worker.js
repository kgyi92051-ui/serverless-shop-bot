// Serverless MLBB shop bot — Cloudflare Worker + D1.
// Test bot only. Secrets come from env vars; nothing is hardcoded.

export const PLAYER_INFO_PROMPT =
  "Top-up အတွက် အောက်ပါ format အတိုင်း ပို့ပေးပါ —\n\n" +
  "Id: 123456789\n" +
  "Server: 1234\n" +
  "Name: သင့် game နာမည်\n\n" +
  "Id နဲ့ Server က ဂဏန်းတွေ ဖြစ်ရပါမယ်။ " +
  "Id / Server / Name သုံးခုလုံး မဖြစ်မနေ ထည့်ပေးပါ။\n" +
  "⏱️ ကြာချိန်: 5 မိနစ်မှ 10 မိနစ်ခန့် ကြာနိုင်ပါသည်။";

export const PREMIUM_USERNAME_PROMPT =
  "Telegram Premium အတွက် Premium ရမယ့် account ရဲ့ " +
  "<b>Telegram username</b> ကို ပို့ပေးပါ —\n\n" +
  "Username: @username\n\n" +
  "Password / code လုံးဝ မလိုပါ။ Username ပဲ ပို့ပါ။\n" +
  "⏱️ ကြာချိန်: 10 မိနစ်မှ 30 မိနစ်ခန့် ကြာနိုင်ပါသည်။";

const fmt = (n) => Number(n).toLocaleString("en-US");
const esc = (s) =>
  String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function isPremium(product) {
  return !!product && /telegram premium/i.test(product.name || "");
}
export function isBareAmount(text) {
  return /^\d[\d,]*$/.test((text || "").trim());
}
export function parseAmount(text) {
  const t = (text || "").trim();
  if (!isBareAmount(t)) return null;
  const n = parseInt(t.replace(/,/g, ""), 10);
  return Number.isFinite(n) ? n : null;
}

export function parsePlayerInfo(text) {
  const lines = (text || "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length >= 3) {
    const id = lines[0].replace(/^(?:player\s*)?id\s*[:\-]?\s*/i, "");
    const server = lines[1].replace(/^server\s*[:\-]?\s*\(?\s*/i, "").replace(/\)$/, "");
    const name = lines.slice(2).join("\n").replace(/^(?:name|နာမည်)\s*[:\-]\s*/i, "").trim();
    if (/^\d{5,}$/.test(id) && /^\d{3,5}$/.test(server) && name)
      return `ID: ${id} | Server: ${server} | Name: ${name}`;
    return null;
  }
  const idM = text.match(/(?:player\s*)?id\s*[:\-]?\s*(\d{5,})/i);
  const svM = text.match(/server\s*[:\-]?\s*\(?\s*(\d{3,5})/i);
  const nmM = text.match(/(?:name|နာမည်)\s*[:\-]\s*(.+)/i);
  if (idM && svM && nmM && nmM[1].trim())
    return `ID: ${idM[1]} | Server: ${svM[1]} | Name: ${nmM[1].trim().split(/\r?\n/)[0].trim()}`;
  return null;
}

export function parseTelegramUsername(text) {
  const m = (text || "").trim().match(/(?:t\.me\/|@)?([A-Za-z][A-Za-z0-9_]{4,31})\b/);
  return m ? `Telegram: @${m[1]}` : null;
}

function customerInfoPrompt(product) {
  return isPremium(product) ? PREMIUM_USERNAME_PROMPT : PLAYER_INFO_PROMPT;
}
function parseCustomerInfo(product, text) {
  return isPremium(product) ? parseTelegramUsername(text) : parsePlayerInfo(text);
}
function customerLink(order) {
  return order && order.username ? `\n💬 Customer: https://t.me/${order.username}` : "";
}
function mismatchText(expected, amount) {
  return (
    `⚠️ ပမာဏ ကွာနေပါတယ်။\n` +
    `လိုအပ်တဲ့ ပမာဏ: <b>${fmt(expected)} Ks</b>\n` +
    `လွှဲထားတဲ့ ပမာဏ: <b>${fmt(amount)} Ks</b>\n` +
    `ကွာခြားချက်: <b>${fmt(Math.abs(expected - amount))} Ks</b>\n` +
    `ပမာဏ မှန်အောင် ပြန်လွှဲပြီး ပြေစာ screenshot ပြန်ပို့ပေးပါ။`
  );
}

function adminIds(env) {
  return String(env.ADMIN_IDS || "")
    .split(/[,;]/).map((s) => s.trim()).filter((s) => /^\d+$/.test(s)).map(Number);
}

// ---------- Stores ----------
const ORDER_FIELDS = [
  "status", "typed_amount", "receipt_file_id", "transaction_no",
  "customer_info", "payment_method",
];

export class D1Store {
  constructor(db) { this.db = db; }
  async listProducts() {
    const r = await this.db.prepare(
      "SELECT * FROM products WHERE active=1 ORDER BY sort_order, id").all();
    return r.results || [];
  }
  async getProduct(id) {
    return this.db.prepare("SELECT * FROM products WHERE id=?").bind(id).first();
  }
  async createOrder(o) {
    const r = await this.db.prepare(
      `INSERT INTO orders (user_id, username, product_id, product_name, price_ks,
         payment_method, status) VALUES (?,?,?,?,?,?,'pending_payment')`)
      .bind(o.user_id, o.username || null, o.product_id, o.product_name,
        o.price_ks, o.payment_method).run();
    return r.meta.last_row_id;
  }
  async getOrder(id) {
    return this.db.prepare("SELECT * FROM orders WHERE id=?").bind(id).first();
  }
  async latestOrder(userId, statuses) {
    const ph = statuses.map(() => "?").join(",");
    return this.db.prepare(
      `SELECT * FROM orders WHERE user_id=? AND status IN (${ph}) ORDER BY id DESC LIMIT 1`)
      .bind(userId, ...statuses).first();
  }
  async updateOrder(id, fields) {
    const keys = Object.keys(fields).filter((k) => ORDER_FIELDS.includes(k));
    if (!keys.length) return;
    const set = keys.map((k) => `${k}=?`).join(", ");
    await this.db.prepare(
      `UPDATE orders SET ${set}, updated_at=datetime('now') WHERE id=?`)
      .bind(...keys.map((k) => fields[k]), id).run();
  }
  async cancelPending(userId) {
    const r = await this.db.prepare(
      "UPDATE orders SET status='cancelled', updated_at=datetime('now') " +
      "WHERE user_id=? AND status='pending_payment'").bind(userId).run();
    return r.meta.changes || 0;
  }
}

export class MemoryStore {
  constructor(products) {
    this.products = products; this.orders = []; this.nextId = 1;
  }
  async listProducts() { return this.products; }
  async getProduct(id) { return this.products.find((p) => p.id === id) || null; }
  async createOrder(o) {
    const id = this.nextId++;
    this.orders.push({ id, status: "pending_payment", typed_amount: null,
      receipt_file_id: null, customer_info: null, ...o });
    return id;
  }
  async getOrder(id) { return this.orders.find((o) => o.id === id) || null; }
  async latestOrder(userId, statuses) {
    const list = this.orders.filter(
      (o) => o.user_id === userId && statuses.includes(o.status));
    return list.length ? list[list.length - 1] : null;
  }
  async updateOrder(id, fields) {
    const o = await this.getOrder(id);
    if (o) Object.assign(o, fields);
  }
  async cancelPending(userId) {
    let n = 0;
    for (const o of this.orders)
      if (o.user_id === userId && o.status === "pending_payment") {
        o.status = "cancelled"; n++;
      }
    return n;
  }
}

// ---------- Telegram ----------
export function makeTelegram(env) {
  const base = `https://api.telegram.org/bot${env.BOT_TOKEN}`;
  async function call(method, payload) {
    const res = await fetch(`${base}/${method}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    });
    return res.json().catch(() => ({}));
  }
  return {
    sendMessage: (chat_id, text, reply_markup) =>
      call("sendMessage", { chat_id, text, parse_mode: "HTML", reply_markup }),
    sendPhoto: (chat_id, photo, caption) =>
      call("sendPhoto", { chat_id, photo, caption }),
    editMessageText: (chat_id, message_id, text, reply_markup) =>
      call("editMessageText",
        { chat_id, message_id, text, parse_mode: "HTML", reply_markup }),
    answerCallbackQuery: (callback_query_id) =>
      call("answerCallbackQuery", { callback_query_id }),
  };
}

// ---------- Bot logic ----------
export async function handleUpdate(update, env, store, tg) {
  const admins = adminIds(env);
  const isAdmin = (id) => admins.includes(id);

  async function notifyAdmins(text, reply_markup) {
    for (const id of admins) {
      try { await tg.sendMessage(id, text, reply_markup); } catch { /* keep going */ }
    }
  }
  function shopKeyboard(products) {
    return { inline_keyboard: products.map((p) => [{
      text: `${p.name} — ${fmt(p.price_ks)} Ks`,
      callback_data: `item:${p.id}`,
    }]) };
  }
  async function sendShop(chatId) {
    const products = await store.listProducts();
    await tg.sendMessage(chatId, "🛍️ <b>MLBB Store</b>\n\nပစ္စည်းရွေးပါ:",
      shopKeyboard(products));
  }
  function paymentInfoText() {
    const kbz = env.KBZ_NUMBER || "မသတ်မှတ်ရသေးပါ";
    const wave = env.WAVE_NUMBER || "မသတ်မှတ်ရသေးပါ";
    return (
      "💳 <b>ငွေပေးချေမှု အချက်အလက်</b>\n\n" +
      `🏦 KBZPay: <code>${esc(kbz)}</code>` +
      (env.KBZ_NAME ? ` — ${esc(env.KBZ_NAME)}` : "") + "\n" +
      `📱 WavePay: <code>${esc(wave)}</code>` +
      (env.WAVE_NAME ? ` — ${esc(env.WAVE_NAME)}` : "") +
      "\n\nငွေလွှဲပြီးရင် ပမာဏ (ဂဏန်း) နဲ့ ငွေလွှဲပြေစာ screenshot ပို့ပေးပါ။"
    );
  }

  async function submitForApproval(order) {
    await store.updateOrder(order.id, { status: "awaiting_approval" });
    const method = order.payment_method === "kbz" ? "KBZPay" : "WavePay";
    await tg.sendMessage(order.user_id,
      "✅ ငွေပေးချေမှု အချက်အလက် ရရှိပါတယ်။\n" +
      "Admin မှ KBZPay / WavePay ထဲမှာ စစ်ဆေးပြီးမှ ပစ္စည်းပို့ပါမယ်။\n" +
      `Order #: ${order.id}`);
    const adminText =
      `💰 <b>NEW PAYMENT — ${method}</b>\n` +
      `Order #${order.id} | ${esc(order.product_name)} | ${fmt(order.price_ks)} Ks\n` +
      `User: ${order.user_id} (@${order.username || "-"})` + customerLink(order) + "\n" +
      `Amount: ${fmt(order.typed_amount)} Ks\n` +
      "📷 ငွေလွှဲပြေစာ: screenshot ကို ကိုယ်တိုင် စစ်ပါ (OCR မပါသေးပါ)\n" +
      "🧾 Transaction No: receipt screenshot ထဲမှာ စစ်ဆေးပါ\n" +
      "အောက်က button နှိပ်ပါ။";
    const kb = { inline_keyboard: [[
      { text: "✅ Confirm", callback_data: `adm:approve:${order.id}` },
      { text: "❌ Reject", callback_data: `adm:reject:${order.id}` },
    ]] };
    await notifyAdmins(adminText, kb);
    if (order.receipt_file_id) {
      for (const id of admins) {
        try {
          await tg.sendPhoto(id, order.receipt_file_id,
            `Order #${order.id} payment screenshot`);
        } catch { /* keep going */ }
      }
    }
  }

  // ----- callbacks -----
  if (update.callback_query) {
    const q = update.callback_query;
    await tg.answerCallbackQuery(q.id);
    const data = q.data || "";
    const chatId = q.message?.chat?.id;
    const msgId = q.message?.message_id;

    if (data.startsWith("adm:")) {
      if (!isAdmin(q.from.id)) {
        await tg.editMessageText(chatId, msgId, "Admin သာ သုံးလို့ရပါတယ်။");
        return;
      }
      const [, action, rawId] = data.split(":");
      const order = await store.getOrder(parseInt(rawId, 10));
      if (!order) return;
      if (action === "approve") {
        await store.updateOrder(order.id, { status: "awaiting_info" });
        const product = await store.getProduct(order.product_id);
        await tg.sendMessage(order.user_id,
          "✅ ငွေပေးချေမှု အတည်ပြုပြီးပါပြီ။\n\n" + customerInfoPrompt(product));
        await tg.editMessageText(chatId, msgId,
          `✅ Order #${order.id} approved — customer info စောင့်နေပါတယ်။`);
      } else {
        await store.updateOrder(order.id, { status: "rejected" });
        await tg.sendMessage(order.user_id,
          `❌ Order #${order.id} ကို ပယ်ဖျက်လိုက်ပါတယ်။ ` +
          "ငွေလွှဲပမာဏ မမှန်ကန်ကြောင်း စစ်ဆေးတွေ့ရှိပါတယ်။ /shop ကနေ ပြန်စလို့ရပါတယ်။");
        await tg.editMessageText(chatId, msgId, `❌ Order #${order.id} rejected.`);
      }
      return;
    }

    if (data === "shop") {
      const products = await store.listProducts();
      await tg.editMessageText(chatId, msgId,
        "🛍️ <b>MLBB Store</b>\n\nပစ္စည်းရွေးပါ:", shopKeyboard(products));
      return;
    }

    if (data.startsWith("item:")) {
      const product = await store.getProduct(parseInt(data.split(":")[1], 10));
      if (!product) {
        await tg.editMessageText(chatId, msgId, "ပစ္စည်း မရှိတော့ပါ။");
        return;
      }
      let text =
        `<b>${esc(product.name)}</b>\n\n${esc(product.description || "")}\n\n` +
        `💰 ဈေး: <b>${fmt(product.price_ks)} Ks</b> (KBZPay / WavePay)\n`;
      text += isPremium(product)
        ? "\nℹ️ ငွေပေးချေပြီးနောက် Premium ရမယ့် Telegram username (@...) ပို့ရပါမယ်။ Password မလိုပါ。"
        : "\nℹ️ ငွေပေးချေပြီးနောက် Player ID + Server + Name ပို့ရပါမယ်။";
      const kb = { inline_keyboard: [
        [
          { text: "🏦 KBZPay", callback_data: `method:${product.id}:kbz` },
          { text: "📱 WavePay", callback_data: `method:${product.id}:wave` },
        ],
        [{ text: "◀️ ပြန်သွား", callback_data: "shop" }],
      ] };
      await tg.editMessageText(chatId, msgId, text, kb);
      return;
    }

    if (data.startsWith("method:")) {
      const [, rawId, method] = data.split(":");
      const product = await store.getProduct(parseInt(rawId, 10));
      if (!product) {
        await tg.editMessageText(chatId, msgId, "ပစ္စည်း မရှိတော့ပါ။");
        return;
      }
      const label = method === "kbz" ? "KBZPay" : "WavePay";
      const number = (method === "kbz" ? env.KBZ_NUMBER : env.WAVE_NUMBER)
        || "မသတ်မှတ်ရသေးပါ";
      const account = method === "kbz" ? env.KBZ_NAME : env.WAVE_NAME;
      const orderId = await store.createOrder({
        user_id: q.from.id,
        username: q.from.username || null,
        product_id: product.id,
        product_name: product.name,
        price_ks: product.price_ks,
        payment_method: method,
      });
      await tg.editMessageText(chatId, msgId,
        `💳 <b>${label} နဲ့ ငွေပေးချေပါ</b>\n\n` +
        `ပစ္စည်း: ${esc(product.name)}\n` +
        `ပမာဏ: <b>${fmt(product.price_ks)} Ks</b>\n\n` +
        `📲 အကောင့်နံပါတ်: <code>${esc(number)}</code>\n` +
        (account ? `👤 အမည်: ${esc(account)}\n` : "") +
        "\nငွေပေးပြီးရင် <b>လွှဲထားတဲ့ ပမာဏကို ဂဏန်းနဲ့</b> ပို့ပါ " +
        `(ဥပမာ ${product.price_ks})။\n` +
        "<b>ငွေလွှဲပြေစာ (screenshot) ကို မဖြစ်မနေ ပို့ပေးပါ။</b> " +
        "ပြေစာမပါရင် အတည်ပြုခိုင်းမှာ မဟုတ်ပါဘူး။\n" +
        `Order #: ${orderId}`);
      return;
    }
    return;
  }

  // ----- messages -----
  const msg = update.message;
  if (!msg || !msg.from) return;
  const userId = msg.from.id;
  const chatId = msg.chat.id;
  const text = (msg.text || "").trim();

  if (text.startsWith("/")) {
    const cmd = text.split(/\s+/)[0].split("@")[0].toLowerCase();
    if (cmd === "/start") {
      await tg.sendMessage(chatId,
        "👋 MLBB Store မှ ကြိုဆိုပါတယ်။\n\n" +
        "/shop — ပစ္စည်းစာရင်း\n" +
        "/paymentinfo — ငွေပေးချေမှု အချက်အလက်\n" +
        "/cancel — order ပယ်ဖျက်ရန်",
        { inline_keyboard: [[{ text: "🛍️ ပစ္စည်းစာရင်း", callback_data: "shop" }]] });
    } else if (cmd === "/shop") {
      await sendShop(chatId);
    } else if (cmd === "/paymentinfo") {
      await tg.sendMessage(chatId, paymentInfoText());
    } else if (cmd === "/cancel") {
      const n = await store.cancelPending(userId);
      await tg.sendMessage(chatId, n
        ? `ပယ်ဖျက်လိုက်ပါပြီ။ မပေးရသေးတဲ့ order ${n} ခု ဖျက်လိုက်ပါတယ်။\n/shop ကနေ အသစ် ပြန်စလို့ရပါတယ်။`
        : "ပယ်ဖျက်လိုက်ပါပြီ။");
    } else {
      await tg.sendMessage(chatId, "မင်းပို့တာ နားမလည်သေးဘူး 🙏\n/shop — ပစ္စည်းစာရင်း");
    }
    return;
  }

  const infoOrder = await store.latestOrder(userId, ["awaiting_info"]);
  const payOrder = await store.latestOrder(userId, ["pending_payment"]);
  // Approved order waiting for Id/Server/Name wins. Only a bare single-line
  // amount for a NEWER pending order goes to the payment flow; a multi-line
  // details message is never read as a payment amount.
  const infoWins = infoOrder &&
    !(payOrder && payOrder.id > infoOrder.id && isBareAmount(text));

  if (msg.photo && msg.photo.length) {
    if (infoOrder && !(payOrder && payOrder.id > infoOrder.id)) {
      const product = await store.getProduct(infoOrder.product_id);
      await tg.sendMessage(chatId,
        "ငွေပေးချေမှု အတည်ပြုပြီးပါပြီ ✅\n" + customerInfoPrompt(product));
      return;
    }
    if (!payOrder) {
      await tg.sendMessage(chatId,
        "မင်းပို့တာ နားမလည်သေးဘူး 🙏\n/shop — ပစ္စည်းစာရင်း");
      return;
    }
    const fileId = msg.photo[msg.photo.length - 1].file_id;
    const captionAmount = parseAmount(msg.caption || "");
    const amount = captionAmount ?? payOrder.typed_amount;
    if (amount != null && amount !== payOrder.price_ks) {
      await store.updateOrder(payOrder.id,
        { typed_amount: null, receipt_file_id: null });
      await tg.sendMessage(chatId, mismatchText(payOrder.price_ks, amount));
      return;
    }
    await store.updateOrder(payOrder.id, { receipt_file_id: fileId });
    if (amount == null) {
      await tg.sendMessage(chatId,
        "ငွေလွှဲပြေစာ ရရှိပါတယ်။ လွှဲထားတဲ့ <b>ပမာဏကို ဂဏန်းနဲ့</b> ပါပို့ပါ " +
        `(ဥပမာ ${payOrder.price_ks})။`);
      return;
    }
    const order = await store.getOrder(payOrder.id);
    await store.updateOrder(order.id, { typed_amount: amount });
    order.typed_amount = amount;
    order.receipt_file_id = fileId;
    await submitForApproval(order);
    return;
  }

  if (!text) return;

  if (infoWins) {
    const product = await store.getProduct(infoOrder.product_id);
    const info = parseCustomerInfo(product, text);
    if (!info) {
      await tg.sendMessage(chatId,
        "ငွေပေးချေမှု အတည်ပြုပြီးပါပြီ ✅\n" + customerInfoPrompt(product));
      return;
    }
    await store.updateOrder(infoOrder.id,
      { status: "info_received", customer_info: info });
    const ok = isPremium(product)
      ? "✅ Telegram username ရရှိပါတယ်။ Admin က Premium gift ပို့ပေးပါမယ်။\n"
      : `✅ Id / Server / Name ရရှိပါတယ်။\n${esc(info)}\nAdmin က top-up လုပ်ပေးပါမယ်။\n`;
    await tg.sendMessage(chatId,
      ok + `Order #: ${infoOrder.id}\nကျေးဇူးတင်ပါတယ်။`);
    await notifyAdmins(
      `📥 Order #${infoOrder.id} Customer info:\n${info}\n` +
      `User: ${infoOrder.user_id} (@${infoOrder.username || "-"})` +
      customerLink(infoOrder));
    return;
  }

  if (payOrder) {
    const amount = parseAmount(text);
    if (amount == null) {
      await tg.sendMessage(chatId,
        "လွှဲထားတဲ့ <b>ပမာဏကို ဂဏန်းနဲ့</b> ပို့ပါ " +
        `(ဥပမာ ${payOrder.price_ks})။\n` +
        "ပြီးရင် <b>ငွေလွှဲပြေစာ (screenshot)</b> ကိုပါ မဖြစ်မနေ ပို့ပေးပါ။");
      return;
    }
    if (amount !== payOrder.price_ks) {
      // Mismatch: tell the customer only. No admin approval request.
      await tg.sendMessage(chatId, mismatchText(payOrder.price_ks, amount));
      return;
    }
    await store.updateOrder(payOrder.id, { typed_amount: amount });
    if (!payOrder.receipt_file_id) {
      await tg.sendMessage(chatId,
        `✅ ပမာဏ ${fmt(amount)} Ks ရရှိပါတယ်။\n` +
        "ငွေလွှဲပြေစာ <b>(screenshot)</b> ကို ဆက်လက် ပို့ပေးပါ — " +
        "ပြေစာမပါရင် order အတည်ပြုခိုင်းမှာ မဟုတ်ပါဘူး။");
      return;
    }
    const order = await store.getOrder(payOrder.id);
    await submitForApproval(order);
    return;
  }

  await tg.sendMessage(chatId,
    "မင်းပို့တာ နားမလည်သေးဘူး 🙏\n\n/shop — ပစ္စည်းစာရင်း\n" +
    "ငွေလွှဲပြီးရင် ပမာဏ (ဂဏန်း) နဲ့ ငွေလွှဲပြေစာ screenshot နှစ်ခုလုံး ပို့ပေးပါ။");
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === "GET" && url.pathname === "/") {
      return new Response("MLBB shop bot (serverless test) is running.");
    }
    if (request.method === "POST" && url.pathname === "/admin/price") { if (!env.ADMIN_SECRET || request.headers.get("x-admin-secret") !== env.ADMIN_SECRET) return new Response("Forbidden", { status: 403 }); let body; try { body = await request.json(); } catch { return new Response("Bad request", { status: 400 }); } const product_id = body?.product_id; const price_ks = body?.price_ks; if (!Number.isInteger(product_id) || !Number.isInteger(price_ks) || price_ks <= 0) return new Response("Bad request", { status: 400 }); const result = await env.DB.prepare("UPDATE products SET price_ks = ? WHERE id = ?").bind(price_ks, product_id).run(); if (!result.meta || result.meta.changes === 0) return new Response("Not found", { status: 404 }); return Response.json({ ok: true, product_id, price_ks }); } if (request.method !== "POST") return new Response("Method not allowed", { status: 405 });
    if (env.WEBHOOK_SECRET) {
      const got = request.headers.get("x-telegram-bot-api-secret-token");
      if (got !== env.WEBHOOK_SECRET) return new Response("Forbidden", { status: 403 });
    }
    let update;
    try { update = await request.json(); }
    catch { return new Response("Bad request", { status: 400 }); }
    const store = new D1Store(env.DB);
    const tg = makeTelegram(env);
    try {
      await handleUpdate(update, env, store, tg);
    } catch (err) {
      console.error("handleUpdate failed", err);
    }
    return new Response("ok");
  },
};
