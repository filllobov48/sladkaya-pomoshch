const STATUS_LABELS = {
  new: 'Новый',
  confirmed: 'Подтверждён',
  in_progress: 'В работе',
  ready: 'Готов',
  completed: 'Выдан',
  cancelled: 'Отменён'
};

let ordersCache = [];
let productsCache = [];
let fillingsCache = [];

function showToast(text) {
  const el = document.getElementById('toast');
  el.textContent = text;
  el.classList.remove('hidden');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.add('hidden'), 2600);
}

function escapeHtml(str) {
  return String(str || '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

async function api(url, options = {}) {
  const res = await fetch(url, options);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Ошибка ${res.status}`);
  return data;
}

async function checkSession() {
  try {
    await api('/api/admin/me');
    document.getElementById('loginView').classList.add('hidden');
    document.getElementById('adminApp').classList.remove('hidden');
    await loadAll();
  } catch {
    document.getElementById('loginView').classList.remove('hidden');
    document.getElementById('adminApp').classList.add('hidden');
  }
}

async function loadAll() {
  const [ord, prod, fill, set] = await Promise.all([
    api('/api/admin/orders'),
    api('/api/admin/products'),
    api('/api/admin/fillings'),
    api('/api/admin/settings')
  ]);
  ordersCache = ord.orders || [];
  productsCache = prod.products || [];
  fillingsCache = fill.fillings || [];
  renderOrders();
  renderProducts();
  renderFillings();
  fillSettingsForm(set.settings || {});
}

function renderOrders() {
  const filter = document.getElementById('orderStatusFilter').value;
  const list = document.getElementById('ordersList');
  const filtered = filter === 'all' ? ordersCache : ordersCache.filter((o) => o.status === filter);

  if (filtered.length === 0) {
    list.innerHTML = '<p>Заказов пока нет.</p>';
    return;
  }

  list.innerHTML = filtered
    .map((o) => {
      let items = [];
      try { items = JSON.parse(o.items_json || '[]'); } catch {}
      const itemsHtml = items
        .map(
          (i) =>
            `<li><strong>${escapeHtml(i.title)}</strong> × ${i.quantity} (${i.price * i.quantity} ₽)${
              i.details ? `<br><small>${escapeHtml(i.details)}</small>` : ''
            }</li>`
        )
        .join('');

      const statusOptions = Object.entries(STATUS_LABELS)
        .map(([k, v]) => `<option value="${k}" ${o.status === k ? 'selected' : ''}>${v}</option>`)
        .join('');

      return `
        <article class="order-card">
          <div class="order-top">
            <div>
              <strong>${escapeHtml(o.order_number)}</strong> — ${escapeHtml(o.customer_name)}
              (<a href="tel:${escapeHtml(o.customer_phone)}">${escapeHtml(o.customer_phone)}</a>)
            </div>
            <span class="status-pill status-${o.status}">${STATUS_LABELS[o.status] || o.status}</span>
          </div>
          <div>
            ${o.event_date ? `<span>📅 ${escapeHtml(o.event_date)}</span> • ` : ''}
            <span>${o.delivery_type === 'delivery' ? `🚚 Доставка: ${escapeHtml(o.address)}` : '🏠 Самовывоз'}</span> •
            <strong>${o.total_price} ₽</strong>
          </div>
          <ul class="order-items-list">${itemsHtml}</ul>
          ${o.comment ? `<p><small>💬 ${escapeHtml(o.comment)}</small></p>` : ''}
          <div class="order-actions">
            <select class="compact-select" data-order-status="${o.id}">${statusOptions}</select>
            <button type="button" class="btn btn-ghost btn-sm" data-delete-order="${o.id}">Удалить</button>
          </div>
        </article>
      `;
    })
    .join('');

  list.querySelectorAll('[data-order-status]').forEach((sel) => {
    sel.addEventListener('change', async () => {
      try {
        await api(`/api/admin/orders/${sel.dataset.orderStatus}/status`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: sel.value })
        });
        showToast('Статус обновлён');
        await loadAll();
      } catch (err) {
        showToast(err.message);
      }
    });
  });

  list.querySelectorAll('[data-delete-order]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!confirm('Удалить этот заказ?')) return;
      try {
        await api(`/api/admin/orders/${btn.dataset.deleteOrder}`, { method: 'DELETE' });
        showToast('Заказ удалён');
        await loadAll();
      } catch (err) {
        showToast(err.message);
      }
    });
  });
}

function renderProducts() {
  const grid = document.getElementById('adminProductsList');
  grid.innerHTML = productsCache
    .map(
      (p) => `
      <article class="product-card">
        <div class="product-media">
          <img src="${p.image_url || '/uploads/cake-strawberry-pistachio.jpg'}" alt="${escapeHtml(p.title)}" />
          <span class="weight-tag">${p.is_active ? 'На сайте' : 'Скрыт'}</span>
        </div>
        <div class="product-body">
          <h3>${escapeHtml(p.title)}</h3>
          <p>${p.price} ${escapeHtml(p.unit)} • ${escapeHtml(p.weight_info)}</p>
          <div class="product-foot">
            <button type="button" class="btn btn-secondary btn-sm" data-edit-prod="${p.id}">Изменить</button>
            <button type="button" class="btn btn-ghost btn-sm" data-del-prod="${p.id}">Удалить</button>
          </div>
        </div>
      </article>
    `
    )
    .join('');

  grid.querySelectorAll('[data-edit-prod]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const prod = productsCache.find((p) => p.id === Number(btn.dataset.editProd));
      if (prod) openProductModal(prod);
    });
  });

  grid.querySelectorAll('[data-del-prod]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!confirm('Удалить десерт из каталога?')) return;
      await api(`/api/admin/products/${btn.dataset.delProd}`, { method: 'DELETE' });
      showToast('Десерт удалён');
      await loadAll();
    });
  });
}

function openProductModal(prod = null) {
  document.getElementById('productModalTitle').textContent = prod ? 'Редактировать десерт' : 'Новый десерт';
  document.getElementById('prodId').value = prod ? prod.id : '';
  document.getElementById('prodCategory').value = prod ? prod.category : 'cakes';
  document.getElementById('prodTitle').value = prod ? prod.title : '';
  document.getElementById('prodPrice').value = prod ? prod.price : 1500;
  document.getElementById('prodUnit').value = prod ? prod.unit : '₽/кг';
  document.getElementById('prodWeight').value = prod ? prod.weight_info : 'от 1,5 кг';
  document.getElementById('prodActive').value = prod ? String(prod.is_active) : '1';
  document.getElementById('prodDesc').value = prod ? prod.description : '';
  document.getElementById('prodImageUrl').value = prod ? prod.image_url : '';
  document.getElementById('prodImageFile').value = '';

  const preview = document.getElementById('prodImagePreview');
  if (prod && prod.image_url) {
    preview.src = prod.image_url;
    preview.classList.remove('hidden');
  } else {
    preview.classList.add('hidden');
  }
  document.getElementById('productModal').classList.remove('hidden');
}

function renderFillings() {
  const list = document.getElementById('adminFillingsList');
  list.innerHTML = fillingsCache
    .map(
      (f) => `
      <article class="filling-admin-card">
        <div class="order-top">
          <strong>${escapeHtml(f.name)}</strong>
          <span>${f.extra_price ? `+${f.extra_price} ₽/кг` : 'Базовая цена'}</span>
        </div>
        <p>${escapeHtml(f.description)}</p>
        <div class="order-actions">
          <button type="button" class="btn btn-secondary btn-sm" data-edit-fill="${f.id}">Изменить</button>
          <button type="button" class="btn btn-ghost btn-sm" data-del-fill="${f.id}">Удалить</button>
        </div>
      </article>
    `
    )
    .join('');

  list.querySelectorAll('[data-edit-fill]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const f = fillingsCache.find((x) => x.id === Number(btn.dataset.editFill));
      if (!f) return;
      document.getElementById('fillId').value = f.id;
      document.getElementById('fillName').value = f.name;
      document.getElementById('fillDesc').value = f.description;
      document.getElementById('fillTags').value = f.tags;
      document.getElementById('fillExtra').value = f.extra_price || 0;
      document.getElementById('fillingModal').classList.remove('hidden');
    });
  });

  list.querySelectorAll('[data-del-fill]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!confirm('Удалить начинку?')) return;
      await api(`/api/admin/fillings/${btn.dataset.delFill}`, { method: 'DELETE' });
      showToast('Начинка удалена');
      await loadAll();
    });
  });
}

function fillSettingsForm(s) {
  document.getElementById('setBrandName').value = s.brand_name || '';
  document.getElementById('setCity').value = s.city || '';
  document.getElementById('setPhone').value = s.phone || '';
  document.getElementById('setTelegram').value = s.telegram_username || '';
  document.getElementById('setWhatsapp').value = s.whatsapp_phone || '';
  document.getElementById('setPreorderDays').value = s.preorder_days || '2';
  document.getElementById('setDeliveryInfo').value = s.delivery_info || '';
}

// Event listeners
document.getElementById('loginForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const errEl = document.getElementById('loginError');
  errEl.classList.add('hidden');
  try {
    await api('/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: document.getElementById('adminPassword').value })
    });
    await checkSession();
  } catch (err) {
    errEl.textContent = err.message;
    errEl.classList.remove('hidden');
  }
});

document.getElementById('logoutBtn').addEventListener('click', async () => {
  await api('/api/admin/logout', { method: 'POST' });
  await checkSession();
});

document.querySelectorAll('.admin-tabs .tab-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.admin-tabs .tab-btn').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    document.querySelectorAll('.tab-panel').forEach((p) => p.classList.add('hidden'));
    document.getElementById(`tab-${btn.dataset.tab}`).classList.remove('hidden');
  });
});

document.getElementById('orderStatusFilter').addEventListener('change', renderOrders);
document.getElementById('addProductBtn').addEventListener('click', () => openProductModal(null));
document.getElementById('closeProductModal').addEventListener('click', () =>
  document.getElementById('productModal').classList.add('hidden')
);

async function compressImageFile(file, maxDim = 1200, quality = 0.82) {
  if (!file || !file.type.startsWith('image/') || file.size <= 350 * 1024) {
    return file;
  }
  return new Promise((resolve) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      let { width, height } = img;
      if (width > maxDim || height > maxDim) {
        const scale = maxDim / Math.max(width, height);
        width = Math.round(width * scale);
        height = Math.round(height * scale);
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      canvas.getContext('2d').drawImage(img, 0, 0, width, height);
      canvas.toBlob(
        (blob) => {
          if (!blob) return resolve(file);
          resolve(new File([blob], file.name.replace(/\.[^.]+$/, '.jpg'), { type: 'image/jpeg' }));
        },
        'image/jpeg',
        quality
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(file);
    };
    img.src = url;
  });
}

document.getElementById('prodImageFile').addEventListener('change', async (e) => {
  const rawFile = e.target.files[0];
  if (!rawFile) return;
  const file = await compressImageFile(rawFile);
  const fd = new FormData();
  fd.append('image', file);
  try {
    const data = await api('/api/admin/upload', { method: 'POST', body: fd });
    document.getElementById('prodImageUrl').value = data.url;
    const preview = document.getElementById('prodImagePreview');
    preview.src = data.url;
    preview.classList.remove('hidden');
    showToast('Фото загружено');
  } catch (err) {
    showToast(err.message);
  }
});

document.getElementById('productForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const id = document.getElementById('prodId').value;
  const payload = {
    category: document.getElementById('prodCategory').value,
    title: document.getElementById('prodTitle').value.trim(),
    price: Number(document.getElementById('prodPrice').value),
    unit: document.getElementById('prodUnit').value.trim(),
    weight_info: document.getElementById('prodWeight').value.trim(),
    is_active: Number(document.getElementById('prodActive').value),
    description: document.getElementById('prodDesc').value.trim(),
    image_url: document.getElementById('prodImageUrl').value.trim()
  };

  try {
    await api(id ? `/api/admin/products/${id}` : '/api/admin/products', {
      method: id ? 'PUT' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    document.getElementById('productModal').classList.add('hidden');
    showToast('Десерт сохранён');
    await loadAll();
  } catch (err) {
    showToast(err.message);
  }
});

document.getElementById('addFillingBtn').addEventListener('click', () => {
  document.getElementById('fillId').value = '';
  document.getElementById('fillName').value = '';
  document.getElementById('fillDesc').value = '';
  document.getElementById('fillTags').value = '';
  document.getElementById('fillExtra').value = 0;
  document.getElementById('fillingModal').classList.remove('hidden');
});

document.getElementById('closeFillingModal').addEventListener('click', () =>
  document.getElementById('fillingModal').classList.add('hidden')
);

document.getElementById('fillingForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const id = document.getElementById('fillId').value;
  const payload = {
    name: document.getElementById('fillName').value.trim(),
    description: document.getElementById('fillDesc').value.trim(),
    tags: document.getElementById('fillTags').value.trim(),
    extra_price: Number(document.getElementById('fillExtra').value)
  };
  await api(id ? `/api/admin/fillings/${id}` : '/api/admin/fillings', {
    method: id ? 'PUT' : 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  document.getElementById('fillingModal').classList.add('hidden');
  showToast('Начинка сохранена');
  await loadAll();
});

document.getElementById('settingsForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const fd = new FormData(e.target);
  const payload = Object.fromEntries(fd.entries());
  await api('/api/admin/settings', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  showToast('Настройки сохранены');
});

checkSession();
