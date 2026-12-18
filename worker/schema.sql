CREATE TABLE IF NOT EXISTS products (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  category TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  price INTEGER NOT NULL,
  unit TEXT NOT NULL DEFAULT '₽/кг',
  weight_info TEXT NOT NULL DEFAULT 'от 1 кг',
  image_url TEXT DEFAULT '',
  is_featured INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS fillings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  tags TEXT NOT NULL DEFAULT '',
  extra_price INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_number TEXT NOT NULL UNIQUE,
  customer_name TEXT NOT NULL,
  customer_phone TEXT NOT NULL,
  event_date TEXT DEFAULT '',
  delivery_type TEXT NOT NULL DEFAULT 'pickup',
  address TEXT DEFAULT '',
  comment TEXT DEFAULT '',
  items_json TEXT NOT NULL,
  total_price INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'new',
  telegram_sent INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS uploads (
  name TEXT PRIMARY KEY,
  mime_type TEXT NOT NULL,
  data_base64 TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT OR IGNORE INTO products (id, category, title, description, price, unit, weight_info, image_url, is_featured, is_active, sort_order) VALUES
(1, 'cakes', 'Клубника и фисташка', 'Нежный бисквит, воздушный фисташковый крем-чиз и сочная клубника. Хит для любого праздника.', 1600, '₽/кг', 'от 1,5 кг', '/uploads/cake-strawberry-pistachio.jpg', 1, 1, 1),
(2, 'cakes', 'Ягодный бум с черешней', 'Классический бисквит, сливочный крем-чиз и щедрая шапка из свежей клубники, черешни и мяты.', 1650, '₽/кг', 'от 1,5 кг', '/uploads/cake-berry-cherry.jpg', 1, 1, 2),
(3, 'cakes', 'Шоколад и спелая черешня', 'Насыщенный шоколадный ганаш с потёками, нежный крем и свежая черешня с мятой.', 1600, '₽/кг', 'от 1,5 кг', '/uploads/cake-cherry-choco.jpg', 0, 1, 3),
(4, 'cakes', 'Двухъярусный праздничный', 'Торжественный двухъярусный торт с шоколадными потёками, ягодами и золотым декором.', 1750, '₽/кг', 'от 3 кг', '/uploads/cake-two-tier-18.jpg', 1, 1, 4),
(5, 'cakes', 'Сиреневые бабочки', 'Лёгкий кремовый декор с акварельными мазками, жемчужинами и съедобными бабочками.', 1550, '₽/кг', 'от 1,5 кг', '/uploads/cake-butterflies.jpg', 0, 1, 5),
(6, 'cakes', 'Красный бархат с золотом', 'Эффектный праздничный торт с алым бархатным декором, золотыми штрихами и топпером.', 1600, '₽/кг', 'от 1,5 кг', '/uploads/cake-red-gold.jpg', 0, 1, 6),
(7, 'cakes', 'Мужской праздничный торт', 'Стильный тематический торт для мужчины с индивидуальным оформлением и любой начинкой.', 1650, '₽/кг', 'от 1,5 кг', '/uploads/cake-mens-birthday.jpg', 0, 1, 7),
(8, 'bento', 'Бенто-торт «Благодарю»', 'Компактный тортик с нежным крем-чизом, шоколадной глазурью и индивидуальной надписью.', 1200, '₽', '~0,5 кг', '/uploads/cake-choco-gratitude.jpg', 1, 1, 8),
(9, 'bento', 'Бенто-суфле с ягодами', 'Нежный мини-торт с ягодным муссом, шоколадными потёками и свежей клубникой.', 1300, '₽', '~0,5 кг', '/uploads/cake-berry-souffle.jpg', 0, 1, 9),
(10, 'trifles', 'Трайфлы со свежей клубникой', 'Нежный десерт в стаканчиках: бисквит, крем-чиз и ягодная прослойка. Набор от 9 штук.', 1800, '₽/набор', '9 шт', '/uploads/trifles-strawberry.jpg', 1, 1, 10),
(11, 'trifles', 'Трайфлы «Нежные бабочки»', 'Праздничный набор трайфлов с воздушным кремом, жемчужинами и съедобными бабочками.', 1800, '₽/набор', '9 шт', '/uploads/trifles-butterflies.jpg', 0, 1, 11),
(12, 'trifles', 'Домашние эклеры', 'Заварные эклеры с любой начинкой и ягодным/кремовым декором. Набор ~10 штук.', 800, '₽/набор', '~10 шт', '/uploads/cake-raspberry-pink.jpg', 0, 1, 12),
(13, 'classics', 'Меренговый рулет с клубникой', 'Хрустящая меренга снаружи, нежный крем-чиз внутри, свежая клубника и мята.', 1000, '₽', '~0,5 кг', '/uploads/meringue-roll-1.jpg', 1, 1, 13),
(14, 'classics', 'Медовик домашний', 'Ароматные медовые коржи, сметанный или заварной крем и ягодная прослойка по желанию.', 1500, '₽/кг', 'от 1 кг', '/uploads/cake-choco-crumb-berries.jpg', 0, 1, 14),
(15, 'classics', 'Торт-суфле «3 шоколада»', 'Три нежных мусса из белого, молочного и тёмного шоколада на шоколадном бисквите.', 1700, '₽/кг', 'от 1,2 кг', '/uploads/cake-blue-classic.jpg', 0, 1, 15);

INSERT OR IGNORE INTO fillings (id, name, description, tags, extra_price, is_active, sort_order) VALUES
(1, 'Сникерс', 'Шоколадный бисквит, крем-чиз, домашняя карамель и жареный арахис.', 'Шоколад,Карамель,Орехи', 0, 1, 1),
(2, 'Красный бархат', 'Бархатный красный бисквит, нежный крем-чиз и яркая ягодная начинка.', 'Хит,Ягоды,Крем-чиз', 0, 1, 2),
(3, 'Фисташка–Ягода', 'Классический бисквит, фисташковый крем-чиз и сочная ягодная прослойка.', 'Фисташка,Ягоды', 100, 1, 3),
(4, 'Медовик', 'Тонкие ароматные медовые коржи, сметанный или заварной крем, начинки по желанию.', 'Классика,Мёд', 0, 1, 4),
(5, 'Баунти', 'Классический бисквит, кокосовая стружка и нежный крем-чиз на белом шоколаде.', 'Кокос,Белый шоколад', 0, 1, 5),
(6, '3 шоколада', 'Торт-суфле: три мусса из белого, молочного и тёмного шоколада на шоколадном бисквите.', 'Суфле,Шоколад', 150, 1, 6);

INSERT OR IGNORE INTO settings (key, value) VALUES
('brand_name', 'Сладкая помощь'),
('baker_name', 'Наташа'),
('city', 'Ваш город (укажите в админке)'),
('phone', '+7 (999) 000-00-00'),
('telegram_username', 'natasha_cakes'),
('whatsapp_phone', '79990000000'),
('delivery_info', 'Самовывоз или бережная доставка по городу. Рекомендуем оформлять заказ за 2–3 дня до праздника.'),
('preorder_days', '2'),
('hero_image', '/uploads/cake-strawberry-pistachio.jpg');
