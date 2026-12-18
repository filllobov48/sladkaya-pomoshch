const SESSION_COOKIE_NAME = 'sp_admin_session';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const VALID_STATUSES = ['new', 'confirmed', 'in_progress', 'ready', 'completed', 'cancelled'];
const ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
const MAX_UPLOAD_BYTES = 900 * 1024;

const STATIC_GALLERY = [
  '/uploads/cake-strawberry-pistachio.jpg',
  '/uploads/cake-berry-cherry.jpg',
  '/uploads/cake-cherry-choco.jpg',
  '/uploads/cake-two-tier-18.jpg',
  '/uploads/cake-butterflies.jpg',
  '/uploads/cake-red-gold.jpg',
  '/uploads/cake-peach-butterflies.jpg',
  '/uploads/cake-pink-jubilee.jpg',
  '/uploads/cake-blue-classic.jpg',
  '/uploads/cake-choco-crumb-berries.jpg',
  '/uploads/cake-raspberry-pink.jpg',
  '/uploads/cake-berry-souffle.jpg',
  '/uploads/cake-choco-gratitude.jpg',
  '/uploads/cake-mens-birthday.jpg',
  '/uploads/meringue-roll-1.jpg',
  '/uploads/meringue-roll-2.jpg',
  '/uploads/trifles-strawberry.jpg',
  '/uploads/trifles-butterflies.jpg'
];

const enc = new TextEncoder();

function jsonResponse(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...headers }
  });
}

function toBase64Url(bytes) {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

function fromBase64Url(str) {
  const pad = '='.repeat((4 - (str.length % 4)) % 4);
  const b64 = (str + pad).replaceAll('-', '+').replaceAll('_', '/');
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

function bytesToBase64(bytes) {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

function base64ToBytes(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

function timingSafeEqualBytes(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

async function sha256(text) {
  const buf = await crypto.subtle.digest('SHA-256', enc.encode(text));
  return new Uint8Array(buf);
}

async function hmacSign(payload, secret) {
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(payload));
  return toBase64Url(new Uint8Array(sig));
}

async function verifyPassword(input, env) {
  if (typeof input !== 'string') return false;
  const expected = env.ADMIN_PASSWORD || 'natasha112';
  const [a, b] = await Promise.all([sha256(input), sha256(expected)]);
  return timingSafeEqualBytes(a, b);
}

async function createSessionToken(env) {
  const secret = env.SESSION_SECRET || 'sladkaya-pomoshch-change-me-secret-2026';
  const payload = toBase64Url(enc.encode(JSON.stringify({ role: 'admin', exp: Date.now() + SESSION_TTL_MS })));
  const sig = await hmacSign(payload, secret);
  return `${payload}.${sig}`;
}

async function isAdminRequest(request, env) {
  const cookieHeader = request.headers.get('Cookie') || '';
  let token = '';
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    if (part.slice(0, idx).trim() === SESSION_COOKIE_NAME) {
      token = decodeURIComponent(part.slice(idx + 1).trim());
      break;
    }
  }
  if (!token) return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  const secret = env.SESSION_SECRET || 'sladkaya-pomoshch-change-me-secret-2026';
  const expectedSig = await hmacSign(payload, secret);
  if (!timingSafeEqualBytes(enc.encode(sig), enc.encode(expectedSig))) return false;
  try {
    const data = JSON.parse(new TextDecoder().decode(fromBase64Url(payload)));
    return data.role === 'admin' && typeof data.exp === 'number' && data.exp > Date.now();
  } catch {
    return false;
  }
}

function formatOrderMessage(order, items) {
  const deliveryLabel = order.delivery_type === 'delivery' ? 'Доставка' : 'Самовывоз';
  const lines = [
    `🎂 Новый заказ ${order.order_number} — «Сладкая помощь»`,
    `👤 Клиент: ${order.customer_name}`,
    `📞 Телефон: ${order.customer_phone}`,
    order.event_date ? `📅 Дата праздника: ${order.event_date}` : null,
    `🚚 Получение: ${deliveryLabel}${order.address ? ` (${order.address})` : ''}`,
    '',
    '🧁 Состав заказа:'
  ].filter((l) => l !== null);

  items.forEach((item, idx) => {
    const qty = Number(item.quantity || 1);
    const lineTotal = Number(item.price || 0) * qty;
    lines.push(`${idx + 1}. ${item.title} × ${qty} — ${lineTotal} ₽`);
    if (item.details) lines.push(`   ${item.details}`);
  });

  lines.push('');
  lines.push(`💰 Итого: ${order.total_price} ₽`);
  if (order.comment) lines.push(`💬 Комментарий: ${order.comment}`);
  return lines.join('\n');
}

async function sendTelegramNotification(order, items, env) {
  const token = (env.TELEGRAM_BOT_TOKEN || '').trim();
  const chatId = (env.TELEGRAM_CHAT_ID || '').trim();
  if (!token || !chatId) return { sent: false };

  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text: formatOrderMessage(order, items) })
    });
    return { sent: res.ok };
  } catch {
    return { sent: false };
  }
}

async function getSettingsMap(db) {
  const { results } = await db.prepare('SELECT key, value FROM settings').all();
  const map = {};
  for (const r of results || []) map[r.key] = r.value;
  return map;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const pathname = decodeURIComponent(url.pathname);
    const isHttps = url.protocol === 'https:';

    try {
      // Serve uploaded images stored in D1 first, fallback to static assets
      if (request.method === 'GET' && pathname.startsWith('/uploads/')) {
        const name = pathname.slice('/uploads/'.length);
        if (name && !name.includes('/')) {
          const row = await env.DB.prepare('SELECT mime_type, data_base64 FROM uploads WHERE name = ?')
            .bind(name)
            .first();
          if (row) {
            return new Response(base64ToBytes(row.data_base64), {
              status: 200,
              headers: {
                'Content-Type': row.mime_type,
                'Cache-Control': 'public, max-age=31536000'
              }
            });
          }
        }
        return env.ASSETS.fetch(request);
      }

      // Public API
      if (request.method === 'GET' && pathname === '/api/storefront') {
        const [prodRes, fillRes, settings, uploadsRes] = await Promise.all([
          env.DB.prepare('SELECT * FROM products WHERE is_active = 1 ORDER BY sort_order ASC, id DESC').all(),
          env.DB.prepare('SELECT * FROM fillings WHERE is_active = 1 ORDER BY sort_order ASC, id ASC').all(),
          getSettingsMap(env.DB),
          env.DB.prepare('SELECT name FROM uploads ORDER BY created_at DESC').all()
        ]);
        const dynamicGallery = (uploadsRes.results || []).map((u) => `/uploads/${u.name}`);
        const gallery = [...dynamicGallery, ...STATIC_GALLERY];
        return jsonResponse({
          products: prodRes.results || [],
          fillings: fillRes.results || [],
          settings,
          gallery
        });
      }

      if (request.method === 'POST' && pathname === '/api/orders') {
        const body = await request.json().catch(() => ({}));
        const { customer_name, customer_phone, event_date, delivery_type, address, comment, items } = body || {};

        if (!customer_name || typeof customer_name !== 'string' || !customer_name.trim()) {
          return jsonResponse({ error: 'Укажите, пожалуйста, ваше имя' }, 400);
        }
        if (!customer_phone || typeof customer_phone !== 'string' || customer_phone.trim().length < 5) {
          return jsonResponse({ error: 'Укажите корректный номер телефона' }, 400);
        }
        if (!Array.isArray(items) || items.length === 0) {
          return jsonResponse({ error: 'Корзина пуста' }, 400);
        }

        const normalizedItems = items.map((item) => ({
          title: String(item.title || 'Десерт').slice(0, 140),
          price: Math.max(0, Math.round(Number(item.price) || 0)),
          quantity: Math.max(1, Math.min(50, Math.round(Number(item.quantity) || 1))),
          details: item.details ? String(item.details).slice(0, 400) : ''
        }));

        const totalPrice = normalizedItems.reduce((sum, item) => sum + item.price * item.quantity, 0);
        const lastRow = await env.DB.prepare('SELECT COALESCE(MAX(id), 0) AS max_id FROM orders').first();
        const orderNumber = `SP-${1001 + Number(lastRow?.max_id || 0)}`;
        const cleanDelivery = delivery_type === 'delivery' ? 'delivery' : 'pickup';

        const insertRes = await env.DB.prepare(
          `INSERT INTO orders (
            order_number, customer_name, customer_phone, event_date,
            delivery_type, address, comment, items_json, total_price, status, telegram_sent
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'new', 0)`
        )
          .bind(
            orderNumber,
            customer_name.trim(),
            customer_phone.trim(),
            String(event_date || '').trim(),
            cleanDelivery,
            String(address || '').trim(),
            String(comment || '').trim(),
            JSON.stringify(normalizedItems),
            totalPrice
          )
          .run();

        const createdOrder = await env.DB.prepare('SELECT * FROM orders WHERE id = ?')
          .bind(insertRes.meta.last_row_id)
          .first();

        const tgResult = await sendTelegramNotification(createdOrder, normalizedItems, env);
        if (tgResult.sent) {
          await env.DB.prepare('UPDATE orders SET telegram_sent = 1 WHERE id = ?').bind(createdOrder.id).run();
          createdOrder.telegram_sent = 1;
        }

        const settings = await getSettingsMap(env.DB);
        const messageText = formatOrderMessage(createdOrder, normalizedItems);
        const encodedText = encodeURIComponent(messageText);
        const tgUser = (settings.telegram_username || '').replace(/^@/, '').trim();
        const waPhone = (settings.whatsapp_phone || '').replace(/\D/g, '');

        return jsonResponse(
          {
            order: createdOrder,
            telegram_sent: tgResult.sent,
            message_text: messageText,
            telegram_link: tgUser ? `https://t.me/${tgUser}?text=${encodedText}` : '',
            whatsapp_link: waPhone ? `https://wa.me/${waPhone}?text=${encodedText}` : ''
          },
          201
        );
      }

      // Admin Auth
      if (request.method === 'POST' && pathname === '/api/admin/login') {
        const { password } = await request.json().catch(() => ({}));
        if (!(await verifyPassword(password, env))) {
          return jsonResponse({ error: 'Неверный пароль' }, 401);
        }
        const token = await createSessionToken(env);
        const secureFlag = isHttps ? '; Secure' : '';
        return jsonResponse(
          { ok: true },
          200,
          {
            'Set-Cookie': `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; Max-Age=604800; HttpOnly; SameSite=Lax${secureFlag}`
          }
        );
      }

      if (request.method === 'POST' && pathname === '/api/admin/logout') {
        return jsonResponse(
          { ok: true },
          200,
          { 'Set-Cookie': `${SESSION_COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax` }
        );
      }

      if (request.method === 'GET' && pathname === '/api/admin/me') {
        if (!(await isAdminRequest(request, env))) {
          return jsonResponse({ authenticated: false }, 401);
        }
        return jsonResponse({ authenticated: true });
      }

      if (pathname.startsWith('/api/admin')) {
        if (!(await isAdminRequest(request, env))) {
          return jsonResponse({ error: 'Требуется вход в админ-панель' }, 401);
        }

        if (request.method === 'GET' && pathname === '/api/admin/orders') {
          const { results } = await env.DB.prepare('SELECT * FROM orders ORDER BY id DESC').all();
          return jsonResponse({ orders: results || [] });
        }

        const orderStatusMatch = pathname.match(/^\/api\/admin\/orders\/(\d+)\/status$/);
        if (request.method === 'PATCH' && orderStatusMatch) {
          const { status } = await request.json().catch(() => ({}));
          if (!VALID_STATUSES.includes(status)) {
            return jsonResponse({ error: 'Некорректный статус заказа' }, 400);
          }
          const id = Number(orderStatusMatch[1]);
          const res = await env.DB.prepare('UPDATE orders SET status = ? WHERE id = ?').bind(status, id).run();
          if ((res.meta?.changes || 0) === 0) return jsonResponse({ error: 'Заказ не найден' }, 404);
          const order = await env.DB.prepare('SELECT * FROM orders WHERE id = ?').bind(id).first();
          return jsonResponse({ order });
        }

        const orderIdMatch = pathname.match(/^\/api\/admin\/orders\/(\d+)$/);
        if (request.method === 'DELETE' && orderIdMatch) {
          const res = await env.DB.prepare('DELETE FROM orders WHERE id = ?').bind(Number(orderIdMatch[1])).run();
          if ((res.meta?.changes || 0) === 0) return jsonResponse({ error: 'Заказ не найден' }, 404);
          return jsonResponse({ ok: true });
        }

        if (request.method === 'GET' && pathname === '/api/admin/products') {
          const { results } = await env.DB.prepare('SELECT * FROM products ORDER BY sort_order ASC, id DESC').all();
          return jsonResponse({ products: results || [] });
        }

        if (request.method === 'POST' && pathname === '/api/admin/products') {
          const body = await request.json().catch(() => ({}));
          const { category, title, description, price, unit, weight_info, image_url, is_featured, is_active, sort_order } =
            body || {};
          if (!title || !category) return jsonResponse({ error: 'Укажите название и категорию' }, 400);
          const res = await env.DB.prepare(
            `INSERT INTO products (category, title, description, price, unit, weight_info, image_url, is_featured, is_active, sort_order)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
            .bind(
              String(category).trim(),
              String(title).trim(),
              String(description || '').trim(),
              Math.max(0, Math.round(Number(price) || 0)),
              String(unit || '₽/кг').trim(),
              String(weight_info || 'от 1 кг').trim(),
              String(image_url || '').trim(),
              is_featured ? 1 : 0,
              is_active === false || is_active === 0 ? 0 : 1,
              Number(sort_order) || 0
            )
            .run();
          const product = await env.DB.prepare('SELECT * FROM products WHERE id = ?')
            .bind(res.meta.last_row_id)
            .first();
          return jsonResponse({ product }, 201);
        }

        const productIdMatch = pathname.match(/^\/api\/admin\/products\/(\d+)$/);
        if (request.method === 'PUT' && productIdMatch) {
          const id = Number(productIdMatch[1]);
          const existing = await env.DB.prepare('SELECT * FROM products WHERE id = ?').bind(id).first();
          if (!existing) return jsonResponse({ error: 'Товар не найден' }, 404);
          const body = await request.json().catch(() => ({}));
          const { category, title, description, price, unit, weight_info, image_url, is_featured, is_active, sort_order } =
            body || {};
          await env.DB.prepare(
            `UPDATE products
             SET category = ?, title = ?, description = ?, price = ?, unit = ?, weight_info = ?,
                 image_url = ?, is_featured = ?, is_active = ?, sort_order = ?
             WHERE id = ?`
          )
            .bind(
              String(category ?? existing.category).trim(),
              String(title ?? existing.title).trim(),
              String(description ?? existing.description).trim(),
              price !== undefined ? Math.max(0, Math.round(Number(price) || 0)) : existing.price,
              String(unit ?? existing.unit).trim(),
              String(weight_info ?? existing.weight_info).trim(),
              String(image_url ?? existing.image_url).trim(),
              is_featured !== undefined ? (is_featured ? 1 : 0) : existing.is_featured,
              is_active !== undefined ? (is_active ? 1 : 0) : existing.is_active,
              sort_order !== undefined ? Number(sort_order) || 0 : existing.sort_order,
              id
            )
            .run();
          const product = await env.DB.prepare('SELECT * FROM products WHERE id = ?').bind(id).first();
          return jsonResponse({ product });
        }

        if (request.method === 'DELETE' && productIdMatch) {
          const res = await env.DB.prepare('DELETE FROM products WHERE id = ?').bind(Number(productIdMatch[1])).run();
          if ((res.meta?.changes || 0) === 0) return jsonResponse({ error: 'Товар не найден' }, 404);
          return jsonResponse({ ok: true });
        }

        if (request.method === 'POST' && pathname === '/api/admin/upload') {
          const formData = await request.formData();
          const file = formData.get('image');
          if (!file || typeof file.arrayBuffer !== 'function') {
            return jsonResponse({ error: 'Файл изображения не получен' }, 400);
          }
          if (!ALLOWED_MIME.has(file.type)) {
            return jsonResponse({ error: 'Разрешены только изображения (JPG, PNG, WEBP, GIF)' }, 400);
          }
          if (file.size > MAX_UPLOAD_BYTES) {
            return jsonResponse({ error: 'Файл слишком большой (максимум 900 КБ)' }, 400);
          }
          const extMap = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/gif': '.gif' };
          const filename = `upload-${crypto.randomUUID()}${extMap[file.type] || '.jpg'}`;
          const bytes = new Uint8Array(await file.arrayBuffer());
          await env.DB.prepare('INSERT INTO uploads (name, mime_type, data_base64) VALUES (?, ?, ?)')
            .bind(filename, file.type, bytesToBase64(bytes))
            .run();
          return jsonResponse({ url: `/uploads/${filename}` }, 201);
        }

        if (request.method === 'GET' && pathname === '/api/admin/fillings') {
          const { results } = await env.DB.prepare('SELECT * FROM fillings ORDER BY sort_order ASC, id ASC').all();
          return jsonResponse({ fillings: results || [] });
        }

        if (request.method === 'POST' && pathname === '/api/admin/fillings') {
          const { name, description, tags, extra_price, is_active, sort_order } = await request.json().catch(() => ({}));
          if (!name) return jsonResponse({ error: 'Укажите название начинки' }, 400);
          const res = await env.DB.prepare(
            `INSERT INTO fillings (name, description, tags, extra_price, is_active, sort_order)
             VALUES (?, ?, ?, ?, ?, ?)`
          )
            .bind(
              String(name).trim(),
              String(description || '').trim(),
              String(tags || '').trim(),
              Math.max(0, Math.round(Number(extra_price) || 0)),
              is_active === false || is_active === 0 ? 0 : 1,
              Number(sort_order) || 0
            )
            .run();
          const filling = await env.DB.prepare('SELECT * FROM fillings WHERE id = ?')
            .bind(res.meta.last_row_id)
            .first();
          return jsonResponse({ filling }, 201);
        }

        const fillingIdMatch = pathname.match(/^\/api\/admin\/fillings\/(\d+)$/);
        if (request.method === 'PUT' && fillingIdMatch) {
          const id = Number(fillingIdMatch[1]);
          const existing = await env.DB.prepare('SELECT * FROM fillings WHERE id = ?').bind(id).first();
          if (!existing) return jsonResponse({ error: 'Начинка не найдена' }, 404);
          const { name, description, tags, extra_price, is_active, sort_order } = await request.json().catch(() => ({}));
          await env.DB.prepare(
            `UPDATE fillings
             SET name = ?, description = ?, tags = ?, extra_price = ?, is_active = ?, sort_order = ?
             WHERE id = ?`
          )
            .bind(
              String(name ?? existing.name).trim(),
              String(description ?? existing.description).trim(),
              String(tags ?? existing.tags).trim(),
              extra_price !== undefined ? Math.max(0, Math.round(Number(extra_price) || 0)) : existing.extra_price,
              is_active !== undefined ? (is_active ? 1 : 0) : existing.is_active,
              sort_order !== undefined ? Number(sort_order) || 0 : existing.sort_order,
              id
            )
            .run();
          const filling = await env.DB.prepare('SELECT * FROM fillings WHERE id = ?').bind(id).first();
          return jsonResponse({ filling });
        }

        if (request.method === 'DELETE' && fillingIdMatch) {
          const res = await env.DB.prepare('DELETE FROM fillings WHERE id = ?').bind(Number(fillingIdMatch[1])).run();
          if ((res.meta?.changes || 0) === 0) return jsonResponse({ error: 'Начинка не найдена' }, 404);
          return jsonResponse({ ok: true });
        }

        if (request.method === 'GET' && pathname === '/api/admin/settings') {
          return jsonResponse({ settings: await getSettingsMap(env.DB) });
        }

        if (request.method === 'PUT' && pathname === '/api/admin/settings') {
          const updates = await request.json().catch(() => ({}));
          for (const [key, value] of Object.entries(updates || {})) {
            if (typeof key === 'string' && key.length <= 64) {
              await env.DB.prepare(
                'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
              )
                .bind(key, String(value ?? ''))
                .run();
            }
          }
          return jsonResponse({ settings: await getSettingsMap(env.DB) });
        }

        return jsonResponse({ error: 'Маршрут не найден' }, 404);
      }

      if (pathname === '/admin') {
        const adminUrl = new URL('/admin.html', url.origin);
        return env.ASSETS.fetch(new Request(adminUrl, request));
      }

      return env.ASSETS.fetch(request);
    } catch (err) {
      console.error(JSON.stringify({ level: 'error', pathname, message: err?.message || 'Worker error' }));
      return jsonResponse({ error: err?.message || 'Внутренняя ошибка сервера' }, 500);
    }
  }
};
