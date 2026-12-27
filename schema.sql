-- D1 schema + product seed for the serverless test shop bot.
-- Prices mirror the live bot (price_update_v2, 2026-12-21) + Premium.
-- The MLBB Account (code/stock) product is intentionally not included in v1.

CREATE TABLE IF NOT EXISTS products (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT,
  price_ks INTEGER NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  username TEXT,
  product_id INTEGER NOT NULL REFERENCES products(id),
  product_name TEXT NOT NULL,
  price_ks INTEGER NOT NULL,
  payment_method TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending_payment',
  typed_amount INTEGER,
  receipt_file_id TEXT,
  transaction_no TEXT,
  customer_info TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_orders_user_status ON orders(user_id, status);

INSERT OR REPLACE INTO products (id, name, description, price_ks, sort_order) VALUES
  (6,  '💎 63 Diamonds (58+5)',       'MLBB diamonds', 4600,   1),
  (1,  '💎 86 Diamonds (78+8)',       'MLBB diamonds', 6300,   2),
  (7,  '💎 173 Diamonds (158+15)',    'MLBB diamonds', 13500,  3),
  (2,  '💎 172 Diamonds (156+16)',    'MLBB diamonds', 14200,  4),
  (3,  '💎 257 Diamonds (234+23)',    'MLBB diamonds', 20500,  5),
  (8,  '💎 283 Diamonds (258+25)',    'MLBB diamonds', 20800,  6),
  (9,  '💎 565 Diamonds (500+65)',    'MLBB diamonds', 44000,  7),
  (4,  '💎 706 Diamonds (625+81)',    'MLBB diamonds', 54500,  8),
  (13, '💎 1335 Diamonds (1000+335)', 'MLBB diamonds', 103000, 9),
  (14, '💎 3698 Diamonds (3099+599)', 'MLBB diamonds', 273000, 10),
  (15, '💎 5452 Diamonds (4649+803)', 'MLBB diamonds', 411000, 11),
  (16, '💎 9296 Diamonds (7748+1548)','MLBB diamonds', 691000, 12),
  (18, '🎫 Weekly Elite Bundle',      'MLBB diamonds', 4600,   13),
  (17, '🎫 Weekly Pass',              'MLBB diamonds', 8800,   14),
  (19, '🎫 Monthly Epic Bundle',      'MLBB diamonds', 22400,  15),
  (20, '🎫 Twilight Pass',            'MLBB diamonds', 45800,  16),
  (21, '⭐ Telegram Premium 3 လ',    'Telegram Premium 3 လ — username ထဲ တိုက်ရိုက် gift ပို့ပေးပါမယ်။',  68000,  17),
  (22, '⭐ Telegram Premium 6 လ',    'Telegram Premium 6 လ — username ထဲ တိုက်ရိုက် gift ပို့ပေးပါမယ်။',  91000,  18),
  (23, '⭐ Telegram Premium 12 လ',   'Telegram Premium 12 လ — username ထဲ တိုက်ရိုက် gift ပို့ပေးပါမယ်။', 180000, 19);
