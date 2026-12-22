const STATS_API_BASE = 'https://abacus.jasoncameron.dev';
const STATS_NS = 'sladkaya-pomoshch-ru-v1';

const state = {
  products: [],
  fillings: [],
  settings: {},
  gallery: [],
  site: null,
  activeCategory: 'all',
  cart: JSON.parse(localStorage.getItem('sp_cart') || '[]'),
  constructorFormat: 'cake',
  lastOrderText: '',
  staticMode: false
};

function resolveAssetUrl(url) {
  const s = String(url || '');
  return s.startsWith('/uploads/') ? '.' + s : s;
}

const FORMAT_CONFIG = {
  cake: { label: 'Торт на заказ', basePrice: 1800, hasWeight: true, unit: 'кг' },
  bento: { label: 'Бенто-торт (~0,5 кг)', basePrice: 1200, hasWeight: false, unit: 'шт' },
  roll: { label: 'Меренговый рулет (~0,5 кг)', basePrice: 1000, hasWeight: false, unit: 'шт' },
  trifles: { label: 'Трайфлы / капкейки (9 шт)', basePrice: 1800, hasWeight: false, unit: 'набор' }
};

function showToast(text) {
  const el = document.getElementById('toast');
  el.textContent = text;
  el.classList.remove('hidden');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.add('hidden'), 2600);
}

function saveCart() {
  localStorage.setItem('sp_cart', JSON.stringify(state.cart));
  updateCartBadge();
}

function updateCartBadge() {
  const count = state.cart.reduce((sum, item) => sum + item.quantity, 0);
  document.getElementById('cartBadge').textContent = String(count);
}

function addToCart(item) {
  const existing = state.cart.find(
    (c) => c.title === item.title && c.details === item.details && c.price === item.price
  );
  if (existing) {
    existing.quantity += item.quantity || 1;
  } else {
    state.cart.push({
      title: item.title,
      price: item.price,
      quantity: item.quantity || 1,
      details: item.details || ''
    });
  }
  saveCart();
  renderCart();
  showToast(`Добавлено: ${item.title}`);
}

function renderProducts() {
  const grid = document.getElementById('productsGrid');
  const filtered =
    state.activeCategory === 'all'
      ? state.products
      : state.products.filter((p) => p.category === state.activeCategory);

  if (filtered.length === 0) {
    grid.innerHTML = '<p>В этой категории пока нет десертов.</p>';
    return;
  }

  grid.innerHTML = filtered
    .map(
      (p) => `
      <article class="product-card">
        <div class="product-media">
          <img src="${resolveAssetUrl(p.image_url || 'uploads/cake-strawberry-pistachio.jpg')}" alt="${escapeHtml(p.title)}" loading="lazy" />
          <span class="weight-tag">${escapeHtml(p.weight_info)}</span>
        </div>
        <div class="product-body">
          <h3>${escapeHtml(p.title)}</h3>
          <p>${escapeHtml(p.description)}</p>
          <div class="product-foot">
            <span class="price">${p.price} ${escapeHtml(p.unit)}</span>
            <button type="button" class="btn btn-primary btn-sm" data-add-id="${p.id}">В корзину</button>
          </div>
        </div>
      </article>
    `
    )
    .join('');

  grid.querySelectorAll('[data-add-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const prod = state.products.find((p) => p.id === Number(btn.dataset.addId));
      if (!prod) return;
      addToCart({
        title: prod.title,
        price: prod.price,
        quantity: 1,
        details: `${prod.weight_info} (${prod.unit})`
      });
    });
  });
}

function renderFillings() {
  const grid = document.getElementById('fillingsGrid');
  const select = document.getElementById('fillingSelect');

  grid.innerHTML = state.fillings
    .map((f) => {
      const tags = (f.tags || '')
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean)
        .map((t) => `<span class="tag">${escapeHtml(t)}</span>`)
        .join('');
      return `
        <article class="filling-card">
          <h3>${escapeHtml(f.name)}</h3>
          <div class="filling-tags">${tags}</div>
          <p>${escapeHtml(f.description)}</p>
          <button type="button" class="btn btn-secondary btn-sm" data-pick-filling="${escapeHtml(f.name)}">
            Выбрать в конструкторе
          </button>
        </article>
      `;
    })
    .join('');

  select.innerHTML =
    state.fillings
      .map(
        (f) =>
          `<option value="${escapeHtml(f.name)}" data-extra="${f.extra_price || 0}">${escapeHtml(f.name)}${
            f.extra_price ? ` (+${f.extra_price} ₽/кг)` : ''
          }</option>`
      )
      .join('') + '<option value="__custom__" data-extra="0">Собрать свой вкус (бисквит + крем + прослойка)</option>';

  grid.querySelectorAll('[data-pick-filling]').forEach((btn) => {
    btn.addEventListener('click', () => {
      select.value = btn.dataset.pickFilling;
      select.dispatchEvent(new Event('change'));
      document.getElementById('constructor').scrollIntoView({ behavior: 'smooth' });
    });
  });
}

function renderGallery() {
  const grid = document.getElementById('galleryGrid');
  const maxItems = (state.site && state.site.gallerySection && Number(state.site.gallerySection.maxItems)) || 12;
  const items = state.gallery.slice(0, maxItems);
  grid.innerHTML = items
    .map(
      (src) => `
      <div class="gallery-item" data-zoom="${resolveAssetUrl(src)}">
        <img src="${resolveAssetUrl(src)}" alt="Работа Натальи" loading="lazy" />
      </div>
    `
    )
    .join('');

  grid.querySelectorAll('[data-zoom]').forEach((el) => {
    el.addEventListener('click', () => {
      document.getElementById('lightboxImg').src = el.dataset.zoom;
      document.getElementById('lightbox').classList.remove('hidden');
    });
  });
}

function renderExtras() {
  const grid = document.getElementById('extrasGrid');
  if (!grid) return;
  const items = ((state.site && state.site.extrasSection && state.site.extrasSection.items) || []).filter(
    (item) => item.available !== false
  );
  if (items.length === 0) {
    grid.innerHTML = '<p>Сейчас нет доступных позиций.</p>';
    return;
  }

  grid.innerHTML = items
    .map((item) => {
      const weights = Array.isArray(item.weights) && item.weights.length ? item.weights : [1];
      const defaultW = weights.includes(1) ? 1 : weights[0];
      const wUnit = item.weightUnit || 'кг';
      const total = Math.round(Number(item.price || 0) * Number(defaultW));
      return `
        <article class="extra-card" data-extra-id="${item.id}">
          <div class="extra-media">
            <img src="${resolveAssetUrl(item.image_url || 'uploads/pelmeni-classic.jpg')}" alt="${escapeHtml(item.title)}" loading="lazy" />
          </div>
          <div class="extra-body">
            <h3>${escapeHtml(item.title)}</h3>
            <p>${escapeHtml(item.description)}</p>
            <div class="extra-weights">
              ${weights
                .map(
                  (w) =>
                    `<button type="button" class="weight-pill ${Number(w) === Number(defaultW) ? 'active' : ''}" data-weight="${w}">${w} ${escapeHtml(wUnit)}</button>`
                )
                .join('')}
            </div>
            <div class="extra-foot">
              <span class="price" data-extra-price="${item.id}">${total} ₽ <small style="font-weight:400;font-size:0.8em;color:var(--muted);">(${item.price} ${escapeHtml(item.unit || '₽/кг')})</small></span>
              <button type="button" class="btn btn-primary btn-sm" data-add-extra="${item.id}">В корзину</button>
            </div>
          </div>
        </article>
      `;
    })
    .join('');

  grid.querySelectorAll('.extra-card').forEach((card) => {
    const id = Number(card.dataset.extraId);
    const item = items.find((x) => Number(x.id) === id);
    if (!item) return;
    let selectedWeight = Number(card.querySelector('.weight-pill.active')?.dataset.weight || 1);

    card.querySelectorAll('.weight-pill').forEach((pill) => {
      pill.addEventListener('click', () => {
        card.querySelectorAll('.weight-pill').forEach((p) => p.classList.remove('active'));
        pill.classList.add('active');
        selectedWeight = Number(pill.dataset.weight);
        const total = Math.round(Number(item.price || 0) * selectedWeight);
        const priceEl = card.querySelector(`[data-extra-price="${id}"]`);
        if (priceEl) {
          priceEl.innerHTML = `${total} ₽ <small style="font-weight:400;font-size:0.8em;color:var(--muted);">(${item.price} ${escapeHtml(item.unit || '₽/кг')})</small>`;
        }
      });
    });

    card.querySelector(`[data-add-extra="${id}"]`)?.addEventListener('click', () => {
      const total = Math.round(Number(item.price || 0) * selectedWeight);
      addToCart({
        title: item.title,
        price: total,
        quantity: 1,
        details: `${selectedWeight} ${item.weightUnit || 'кг'}`
      });
    });
  });
}

function openMaxContact(withOrderText = false) {
  if (withOrderText && state.lastOrderText) {
    navigator.clipboard?.writeText(state.lastOrderText).catch(() => {});
  }
  const url = ((state.settings && state.settings.max_url) || '').trim();
  if (url) {
    if (withOrderText) showToast('Текст заказа скопирован — вставьте в чат MAX');
    window.open(url, '_blank', 'noopener');
    return;
  }
  if (withOrderText && state.lastOrderText) {
    showToast('Открываю MAX с готовым текстом заказа');
    window.open(`https://max.ru/:share?text=${encodeURIComponent(state.lastOrderText)}`, '_blank', 'noopener');
    return;
  }
  const qr = resolveAssetUrl((state.settings && state.settings.max_qr_image) || 'uploads/max-qr.jpg');
  document.getElementById('lightboxImg').src = qr;
  document.getElementById('lightbox').classList.remove('hidden');
}

function openVkContact(withOrderText = false) {
  if (withOrderText && state.lastOrderText) {
    navigator.clipboard?.writeText(state.lastOrderText).catch(() => {});
    showToast('Текст заказа скопирован — вставьте в сообщение ВКонтакте');
  }
  const url = ((state.settings && state.settings.vk_url) || 'https://vk.ru/id31025360').trim();
  if (url) window.open(url, '_blank', 'noopener');
}

function applySettings() {
  const s = state.settings;
  if (s.brand_name) document.getElementById('headerBrandName').textContent = s.brand_name;
  if (s.hero_image) document.getElementById('heroImage').src = resolveAssetUrl(s.hero_image);
  if (s.delivery_info) document.getElementById('deliveryInfoText').textContent = s.delivery_info;
  if (s.city) document.getElementById('contactCity').textContent = s.city;
  if (s.preorder_days) document.getElementById('preorderDaysText').textContent = s.preorder_days;
  const maxQrImg = document.getElementById('contactMaxQrImg');
  if (maxQrImg && s.max_qr_image) maxQrImg.src = resolveAssetUrl(s.max_qr_image);

  const phoneEl = document.getElementById('contactPhone');
  if (s.phone) {
    phoneEl.textContent = s.phone;
    phoneEl.href = `tel:${s.phone.replace(/[^\d+]/g, '')}`;
  }

  const vkBtn = document.getElementById('contactVkBtn');
  if (vkBtn) {
    const vkUrl = (s.vk_url || '').trim();
    if (vkUrl) vkBtn.href = vkUrl;
    vkBtn.classList.toggle('hidden', !vkUrl);
  }

  const days = Math.max(0, Number(s.preorder_days) || 2);
  const minDate = new Date(Date.now() + days * 86400000).toISOString().split('T')[0];
  document.getElementById('constructorDate').min = minDate;
  document.getElementById('orderDate').min = minDate;
}

function updateConstructorSummary() {
  const cfg = FORMAT_CONFIG[state.constructorFormat];
  const weight = Number(document.getElementById('weightRange').value);
  const fillingSelect = document.getElementById('fillingSelect');
  const selectedOpt = fillingSelect.options[fillingSelect.selectedIndex];
  const extraPerKg = selectedOpt ? Number(selectedOpt.dataset.extra || 0) : 0;

  const isCustom = fillingSelect.value === '__custom__';
  document.getElementById('customCombo').classList.toggle('hidden', !isCustom);
  document.getElementById('weightGroup').classList.toggle('hidden', !cfg.hasWeight);
  document.getElementById('weightLabel').textContent = `${weight} кг`;

  const fillingText = isCustom
    ? `${document.getElementById('biscuitSelect').value} / ${document.getElementById('creamSelect').value} / ${document.getElementById('layerSelect').value}`
    : fillingSelect.value || 'По выбору';

  const price = cfg.hasWeight ? Math.round((cfg.basePrice + extraPerKg) * weight) : cfg.basePrice;
  const dateVal = document.getElementById('constructorDate').value;
  const inscription = document.getElementById('inscriptionInput').value.trim();

  const rows = [
    ['Формат', cfg.label],
    cfg.hasWeight ? ['Вес', `${weight} кг`] : null,
    ['Начинка', fillingText],
    dateVal ? ['Дата', dateVal] : null,
    inscription ? ['Надпись', inscription] : null
  ].filter(Boolean);

  document.getElementById('constructorSummaryList').innerHTML = rows
    .map(([k, v]) => `<li><span>${escapeHtml(k)}</span><strong>${escapeHtml(v)}</strong></li>`)
    .join('');

  document.getElementById('constructorPrice').textContent = `${price.toLocaleString('ru-RU')} ₽`;
  return { cfg, weight, fillingText, price, dateVal, inscription };
}

function renderCart() {
  const container = document.getElementById('cartItemsContainer');
  const form = document.getElementById('checkoutForm');
  const successBox = document.getElementById('orderSuccessBox');
  successBox.classList.add('hidden');

  if (state.cart.length === 0) {
    container.innerHTML = '<p>Корзина пока пуста. Добавьте десерт из каталога или соберите свой торт!</p>';
    form.classList.add('hidden');
    return;
  }

  form.classList.remove('hidden');
  container.innerHTML = state.cart
    .map(
      (item, idx) => `
      <div class="cart-item">
        <div class="cart-item-top">
          <span>${escapeHtml(item.title)}</span>
          <span>${(item.price * item.quantity).toLocaleString('ru-RU')} ₽</span>
        </div>
        ${item.details ? `<div class="cart-item-details">${escapeHtml(item.details)}</div>` : ''}
        <div class="cart-item-controls">
          <div class="qty-box">
            <button type="button" data-qty-minus="${idx}">−</button>
            <span>${item.quantity}</span>
            <button type="button" data-qty-plus="${idx}">+</button>
          </div>
          <button type="button" class="btn btn-ghost btn-sm" data-remove="${idx}">Удалить</button>
        </div>
      </div>
    `
    )
    .join('');

  const total = state.cart.reduce((s, i) => s + i.price * i.quantity, 0);
  document.getElementById('cartTotalPrice').textContent = `${total.toLocaleString('ru-RU')} ₽`;

  container.querySelectorAll('[data-qty-minus]').forEach((b) =>
    b.addEventListener('click', () => {
      const i = Number(b.dataset.qtyMinus);
      if (state.cart[i].quantity > 1) state.cart[i].quantity -= 1;
      else state.cart.splice(i, 1);
      saveCart();
      renderCart();
    })
  );
  container.querySelectorAll('[data-qty-plus]').forEach((b) =>
    b.addEventListener('click', () => {
      const i = Number(b.dataset.qtyPlus);
      state.cart[i].quantity += 1;
      saveCart();
      renderCart();
    })
  );
  container.querySelectorAll('[data-remove]').forEach((b) =>
    b.addEventListener('click', () => {
      state.cart.splice(Number(b.dataset.remove), 1);
      saveCart();
      renderCart();
    })
  );
}

function openCart() {
  document.getElementById('cartBackdrop').classList.remove('hidden');
  document.getElementById('cartDrawer').classList.remove('hidden');
  renderCart();
}

function closeCart() {
  document.getElementById('cartBackdrop').classList.add('hidden');
  document.getElementById('cartDrawer').classList.add('hidden');
}

function escapeHtml(str) {
  return String(str || '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function buildStaticOrder(payload) {
  const total_price = payload.items.reduce((sum, item) => sum + Number(item.price || 0) * Number(item.quantity || 1), 0);
  const order_number = `SP-${String(Math.floor(1000 + Math.random() * 9000))}`;
  const deliveryLabel = payload.delivery_type === 'delivery' ? 'Доставка' : 'Самовывоз';
  const lines = [
    `Новый заказ ${order_number} — «Сладкая помощь»`,
    '',
    ...payload.items.map((item, idx) => {
      const qty = Number(item.quantity || 1);
      const sub = Number(item.price || 0) * qty;
      return `${idx + 1}. ${item.title}${item.details ? ` (${item.details})` : ''} × ${qty} = ${sub.toLocaleString('ru-RU')} ₽`;
    }),
    '',
    `Итого: ${total_price.toLocaleString('ru-RU')} ₽`,
    `Имя: ${payload.customer_name}`,
    `Телефон: ${payload.customer_phone}`,
    payload.event_date ? `Дата праздника: ${payload.event_date}` : null,
    `Получение: ${deliveryLabel}`,
    payload.delivery_type === 'delivery' && payload.address ? `Адрес: ${payload.address}` : null,
    payload.comment ? `Комментарий: ${payload.comment}` : null
  ].filter((v) => v !== null);

  const message_text = lines.join('\n');

  return {
    order: { order_number, total_price },
    message_text
  };
}

function setText(id, val) {
  const el = document.getElementById(id);
  if (el && val !== undefined && val !== null) el.textContent = val;
}

function applySiteConfig(site) {
  if (!site) return;

  // 1. Theme CSS variables
  if (site.theme) {
    const root = document.documentElement.style;
    if (site.theme.bg) root.setProperty('--bg', site.theme.bg);
    if (site.theme.bgSoft) root.setProperty('--bg-soft', site.theme.bgSoft);
    if (site.theme.surface) root.setProperty('--surface', site.theme.surface);
    if (site.theme.ink) root.setProperty('--ink', site.theme.ink);
    if (site.theme.berry) root.setProperty('--berry', site.theme.berry);
    if (site.theme.berryDark) root.setProperty('--berry-dark', site.theme.berryDark);
    if (site.theme.caramel) root.setProperty('--caramel', site.theme.caramel);
    if (site.theme.radius !== undefined) root.setProperty('--radius', `${Number(site.theme.radius)}px`);
  }

  // 2. Header & Title
  if (site.header) {
    setText('headerBrandMark', site.header.mark);
    setText('headerBrandName', site.header.brandName);
    setText('headerBrandSub', site.header.brandSub);
    if (site.header.brandName) {
      document.title = `${site.header.brandName} — домашние торты и десерты`;
    }
    if (site.header.nav) {
      setText('navCatalog', site.header.nav.catalog);
      setText('navFillings', site.header.nav.fillings);
      setText('navConstructor', site.header.nav.constructor);
      setText('navGallery', site.header.nav.gallery);
      setText('navAbout', site.header.nav.about);
      setText('navExtras', site.header.nav.extras);
      setText('navContacts', site.header.nav.contacts);
    }
  }

  // 3. Hero
  if (site.hero) {
    setText('heroBadge', site.hero.badge);
    setText('heroTitleLine1', site.hero.titleLine1);
    setText('heroTitleLine2', site.hero.titleLine2);
    setText('heroLead', site.hero.lead);
    setText('heroPrimaryBtn', site.hero.primaryBtn);
    setText('heroSecondaryBtn', site.hero.secondaryBtn);
    setText('heroFloatingIcon', site.hero.floatingIcon);
    setText('heroFloatingTitle', site.hero.floatingTitle);
    setText('heroFloatingSub', site.hero.floatingSub);
    if (Array.isArray(site.hero.stats)) {
      const statsEl = document.getElementById('heroStats');
      if (statsEl) {
        statsEl.innerHTML = site.hero.stats
          .map((st) => `<div><strong>${escapeHtml(st.value)}</strong><span>${escapeHtml(st.label)}</span></div>`)
          .join('');
      }
    }
  }

  // 4. About & Pillars
  if (site.about) {
    setText('aboutEyebrow', site.about.eyebrow);
    setText('aboutTitle', site.about.title);
    setText('aboutLead', site.about.lead);
    if (Array.isArray(site.about.pillars)) {
      const pillarsEl = document.getElementById('aboutPillarsGrid');
      if (pillarsEl) {
        pillarsEl.innerHTML = site.about.pillars
          .map(
            (p) => `
            <article class="pillar-card">
              <div class="pillar-icon">${escapeHtml(p.icon)}</div>
              <h3>${escapeHtml(p.title)}</h3>
              <p>${escapeHtml(p.text)}</p>
            </article>
          `
          )
          .join('');
      }
    }
  }

  // 5. Catalog
  if (site.catalog) {
    setText('catalogEyebrow', site.catalog.eyebrow);
    setText('catalogTitle', site.catalog.title);
    setText('catalogLead', site.catalog.lead);
    if (Array.isArray(site.catalog.categories)) {
      const tabsEl = document.getElementById('categoryTabs');
      if (tabsEl) {
        tabsEl.innerHTML = site.catalog.categories
          .map(
            (c, idx) =>
              `<button class="tab-btn ${idx === 0 ? 'active' : ''}" data-category="${escapeHtml(c.id)}" type="button">${escapeHtml(c.label)}</button>`
          )
          .join('');
      }
    }
  }

  // 6. Fillings & Constructor
  if (site.fillingsSection) {
    setText('fillingsEyebrow', site.fillingsSection.eyebrow);
    setText('fillingsTitle', site.fillingsSection.title);
    setText('fillingsLead', site.fillingsSection.lead);
  }
  if (site.constructorSection) {
    setText('constructorEyebrow', site.constructorSection.eyebrow);
    setText('constructorTitle', site.constructorSection.title);
    setText('constructorLead', site.constructorSection.lead);
    setText('constructorSummaryNote', site.constructorSection.summaryNote);
    if (site.constructorSection.formats) {
      Object.entries(site.constructorSection.formats).forEach(([k, v]) => {
        if (FORMAT_CONFIG[k]) {
          FORMAT_CONFIG[k].label = v.label || FORMAT_CONFIG[k].label;
          if (v.basePrice !== undefined) FORMAT_CONFIG[k].basePrice = Number(v.basePrice);
        }
        const pill = document.querySelector(`#formatPills [data-format="${k}"]`);
        if (pill && v.label) pill.textContent = v.label;
      });
    }
    const fillSelectList = (id, items) => {
      const el = document.getElementById(id);
      if (!el || !Array.isArray(items) || items.length === 0) return;
      el.innerHTML = items.map((v) => `<option value="${escapeHtml(v)}">${escapeHtml(v)}</option>`).join('');
    };
    fillSelectList('biscuitSelect', site.constructorSection.biscuits);
    fillSelectList('creamSelect', site.constructorSection.creams);
    fillSelectList('layerSelect', site.constructorSection.layers);
  }

  // 7. Gallery, Contacts, Footer
  if (site.gallerySection) {
    setText('galleryEyebrow', site.gallerySection.eyebrow);
    setText('galleryTitle', site.gallerySection.title);
    setText('galleryLead', site.gallerySection.lead);
  }
  if (site.extrasSection) {
    setText('extrasEyebrow', site.extrasSection.eyebrow);
    setText('extrasTitle', site.extrasSection.title);
    setText('extrasLead', site.extrasSection.lead);
  }
  if (site.contactsSection) {
    setText('contactsEyebrow', site.contactsSection.eyebrow);
    setText('contactsTitle', site.contactsSection.title);
    setText('contactsNoteTitle', site.contactsSection.noteTitle);
    setText('contactsNoteText2', site.contactsSection.noteText2);
  }
  if (site.footer) {
    setText('footerCopyright', site.footer.copyright);
    setText('adminLink', site.footer.adminLinkText);
  }

  // 8. Custom blocks & Section ordering/visibility
  const main = document.getElementById('siteMain');
  if (main) {
    main.querySelectorAll('.custom-block-section').forEach((el) => el.remove());
    if (Array.isArray(site.customBlocks)) {
      site.customBlocks.forEach((b) => {
        const sec = document.createElement('section');
        sec.className = 'section custom-block-section';
        sec.dataset.section = `custom-${b.id}`;
        const hasImg = Boolean(b.imageUrl);
        sec.innerHTML = `
          <div class="container">
            <div class="custom-block-card ${hasImg ? 'has-image' : ''}">
              <div>
                ${b.eyebrow ? `<span class="eyebrow">${escapeHtml(b.eyebrow)}</span>` : ''}
                ${b.title ? `<h2>${escapeHtml(b.title)}</h2>` : ''}
                ${b.text ? `<p>${escapeHtml(b.text)}</p>` : ''}
                ${b.buttonText ? `<a href="${escapeHtml(b.buttonUrl || '#contacts')}" class="btn btn-primary">${escapeHtml(b.buttonText)}</a>` : ''}
              </div>
              ${hasImg ? `<div class="custom-block-media"><img src="${resolveAssetUrl(b.imageUrl)}" alt="${escapeHtml(b.title || '')}" loading="lazy" /></div>` : ''}
            </div>
          </div>
        `;
        main.appendChild(sec);
      });
    }

    if (Array.isArray(site.sections)) {
      site.sections.forEach((s) => {
        const sec = main.querySelector(`[data-section="${s.id}"]`);
        if (sec) {
          sec.classList.toggle('hidden', s.visible === false);
          main.appendChild(sec);
        }
      });
    }
  }
}

function bumpLocalStat(key) {
  try {
    const raw = JSON.parse(localStorage.getItem('sp_local_stats') || '{}');
    raw[key] = (Number(raw[key]) || 0) + 1;
    localStorage.setItem('sp_local_stats', JSON.stringify(raw));
  } catch {}
}

function hitRemoteStat(key) {
  try {
    fetch(`${STATS_API_BASE}/hit/${STATS_NS}/${key}`, { mode: 'cors', cache: 'no-store' }).catch(() => {});
  } catch {}
}

function trackSiteVisit() {
  try {
    if (new URLSearchParams(location.search).get('preview') === '1') return;
    const isUnique = !localStorage.getItem('sp_counted_visitor_v1');
    const isNewSession = !sessionStorage.getItem('sp_counted_visit_v1');
    if (!isUnique && !isNewSession) return;

    localStorage.setItem('sp_counted_visitor_v1', '1');
    sessionStorage.setItem('sp_counted_visit_v1', '1');

    if (isUnique) bumpLocalStat('visitors');
    if (isNewSession) bumpLocalStat('visits');

    if (state.staticMode) {
      if (isUnique) hitRemoteStat('visitors');
      if (isNewSession) hitRemoteStat('visits');
    } else {
      fetch('/api/stats/visit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ unique: isUnique, visit: isNewSession })
      }).catch(() => {});
    }
  } catch {}
}

function trackStaticOrder() {
  bumpLocalStat('orders');
  hitRemoteStat('orders');
}

async function init() {
  try {
    let data = null;
    const isPreview = new URLSearchParams(location.search).get('preview') === '1';
    if (isPreview) {
      try {
        const draftRaw = localStorage.getItem('sp_site_draft');
        if (draftRaw) {
          data = JSON.parse(draftRaw);
          state.staticMode = true;
          const banner = document.createElement('div');
          banner.className = 'preview-banner';
          banner.innerHTML = '<span>👁 Режим предпросмотра (черновик из админки)</span> <a href="./admin.html">← Вернуться в админку</a>';
          document.body.prepend(banner);
        }
      } catch {}
    }

    if (!data) {
      try {
        const res = await fetch('/api/storefront');
        if (res.ok) data = await res.json();
      } catch {
        // Fallback to static catalog.json on GitHub Pages
      }
    }
    if (!data) {
      const res = await fetch('./catalog.json?v=' + Date.now(), { cache: 'no-store' });
      if (!res.ok) throw new Error('Не удалось загрузить catalog.json');
      data = await res.json();
      state.staticMode = true;
    }

    const adminLink = document.getElementById('adminLink');
    if (adminLink) {
      adminLink.href = state.staticMode ? './admin.html' : '/admin';
    }
    if (!isPreview) trackSiteVisit();

    state.products = data.products || [];
    state.fillings = data.fillings || [];
    state.settings = data.settings || {};
    state.gallery = data.gallery || [];
    if (data.site) {
      state.site = data.site;
    } else if (data.settings && data.settings.site_config) {
      try { state.site = JSON.parse(data.settings.site_config); } catch {}
    }

    applySettings();
    applySiteConfig(state.site);
    renderProducts();
    renderFillings();
    renderGallery();
    renderExtras();
    updateConstructorSummary();
    updateCartBadge();
  } catch (err) {
    console.error(err);
    showToast('Не удалось загрузить каталог');
  }

  document.querySelectorAll('#categoryTabs .tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#categoryTabs .tab-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      state.activeCategory = btn.dataset.category;
      renderProducts();
    });
  });

  document.querySelectorAll('#formatPills .pill-choice').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#formatPills .pill-choice').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      state.constructorFormat = btn.dataset.format;
      updateConstructorSummary();
    });
  });

  ['weightRange', 'fillingSelect', 'biscuitSelect', 'creamSelect', 'layerSelect', 'constructorDate', 'inscriptionInput'].forEach(
    (id) => document.getElementById(id).addEventListener('input', updateConstructorSummary)
  );

  document.getElementById('constructorForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const info = updateConstructorSummary();
    const decor = document.getElementById('decorInput').value.trim();
    const detailsParts = [
      info.cfg.hasWeight ? `Вес: ${info.weight} кг` : null,
      `Начинка: ${info.fillingText}`,
      info.dateVal ? `Дата: ${info.dateVal}` : null,
      info.inscription ? `Надпись: «${info.inscription}»` : null,
      decor ? `Декор: ${decor}` : null
    ].filter(Boolean);

    addToCart({
      title: `Конструктор: ${info.cfg.label}`,
      price: info.price,
      quantity: 1,
      details: detailsParts.join(' • ')
    });

    if (info.dateVal && !document.getElementById('orderDate').value) {
      document.getElementById('orderDate').value = info.dateVal;
    }
  });

  document.getElementById('openCartBtn').addEventListener('click', openCart);
  document.getElementById('closeCartBtn').addEventListener('click', closeCart);
  document.getElementById('cartBackdrop').addEventListener('click', closeCart);

  document.getElementById('lightboxClose').addEventListener('click', () =>
    document.getElementById('lightbox').classList.add('hidden')
  );
  document.getElementById('lightbox').addEventListener('click', (e) => {
    if (e.target.id === 'lightbox') e.target.classList.add('hidden');
  });

  document.querySelectorAll('input[name="deliveryType"]').forEach((r) => {
    r.addEventListener('change', () => {
      const isDelivery = document.querySelector('input[name="deliveryType"]:checked').value === 'delivery';
      document.getElementById('addressGroup').classList.toggle('hidden', !isDelivery);
    });
  });

  document.getElementById('checkoutForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const submitBtn = document.getElementById('submitOrderBtn');
    submitBtn.disabled = true;
    submitBtn.textContent = 'Отправка...';

    try {
      const payload = {
        customer_name: document.getElementById('customerName').value.trim(),
        customer_phone: document.getElementById('customerPhone').value.trim(),
        event_date: document.getElementById('orderDate').value,
        delivery_type: document.querySelector('input[name="deliveryType"]:checked').value,
        address: document.getElementById('orderAddress').value.trim(),
        comment: document.getElementById('orderComment').value.trim(),
        items: state.cart
      };

      let data = null;
      if (!state.staticMode) {
        try {
          const res = await fetch('/api/orders', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
          });
          if (res.status === 404 || res.status === 405) {
            state.staticMode = true;
          } else {
            data = await res.json();
            if (!res.ok) throw new Error(data.error || 'Ошибка оформления заказа');
          }
        } catch (err) {
          if (err && err.name === 'TypeError') {
            state.staticMode = true;
          } else if (data) {
            throw err;
          } else {
            state.staticMode = true;
          }
        }
      }
      if (!data) {
        data = buildStaticOrder(payload);
      }

      state.cart = [];
      saveCart();
      if (state.staticMode) trackStaticOrder();
      state.lastOrderText = data.message_text || '';
      if (state.lastOrderText) {
        navigator.clipboard?.writeText(state.lastOrderText).catch(() => {});
      }

      document.getElementById('cartItemsContainer').innerHTML = '';
      document.getElementById('checkoutForm').classList.add('hidden');
      document.getElementById('successOrderNumber').textContent = data.order.order_number;

      const successNote = document.querySelector('#orderSuccessBox p');
      if (successNote && state.staticMode) {
        successNote.textContent = 'Нажмите «Отправить заказ в MAX» или «Отправить заказ во ВКонтакте» ниже — текст заказа уже скопирован в буфер, просто вставьте его в чат.';
      }

      const vkSuccessBtn = document.getElementById('successVkBtn');
      if (vkSuccessBtn) {
        vkSuccessBtn.classList.toggle('hidden', !(state.settings && state.settings.vk_url && state.settings.vk_url.trim()));
      }

      document.getElementById('orderSuccessBox').classList.remove('hidden');
      showToast('Заказ отправлен!');
    } catch (err) {
      showToast(err.message);
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Отправить заявку';
    }
  });

  document.getElementById('copyOrderTextBtn').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(state.lastOrderText);
      showToast('Текст заказа скопирован');
    } catch {
      showToast('Не удалось скопировать');
    }
  });

  document.getElementById('contactMaxBtn')?.addEventListener('click', () => openMaxContact(false));
  document.getElementById('contactMaxQrCard')?.addEventListener('click', () => openMaxContact(false));
  document.getElementById('successMaxBtn')?.addEventListener('click', () => openMaxContact(true));
  document.getElementById('successVkBtn')?.addEventListener('click', () => openVkContact(true));
}

init();
