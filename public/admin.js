const STATUS_LABELS = {
  new: 'Новый',
  confirmed: 'Подтверждён',
  in_progress: 'В работе',
  ready: 'Готов',
  completed: 'Выдан',
  cancelled: 'Отменён'
};

const PALETTES = {
  berry: { bg: '#fffdf9', bgSoft: '#faf4ec', surface: '#ffffff', ink: '#3a261e', berry: '#c96a76', berryDark: '#b25561', caramel: '#c4845b' },
  choco: { bg: '#fcf8f4', bgSoft: '#f3eae2', surface: '#ffffff', ink: '#2d1c15', berry: '#8c4a32', berryDark: '#6f3824', caramel: '#c99746' },
  pistachio: { bg: '#fbfcf8', bgSoft: '#eef4e8', surface: '#ffffff', ink: '#243222', berry: '#6b9454', berryDark: '#53773f', caramel: '#c5955b' },
  lavender: { bg: '#fcfaff', bgSoft: '#f2ecfa', surface: '#ffffff', ink: '#2d233a', berry: '#8e6bb8', berryDark: '#715199', caramel: '#c4849f' }
};

const STATS_API_BASE = 'https://abacus.jasoncameron.dev';
const STATS_NS = 'sladkaya-pomoshch-ru-v1';

let appMode = 'static'; // 'server' | 'static'
let ordersCache = [];
let catalogData = { products: [], fillings: [], settings: {}, gallery: [], site: null };
let pendingUploads = {}; // { 'uploads/file.jpg': { path: 'public/uploads/file.jpg', base64: '...' } }

function showToast(text, duration = 3500) {
  const el = document.getElementById('toast');
  el.textContent = text;
  el.classList.remove('hidden');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.add('hidden'), duration);
}

function escapeHtml(str) {
  return String(str || '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function resolveAssetUrl(url) {
  const s = String(url || '');
  return s.startsWith('/uploads/') ? '.' + s : s;
}

async function sha256Hex(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function api(url, options = {}) {
  const res = await fetch(url, options);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Ошибка ${res.status}`);
  return data;
}

function saveDraft() {
  try {
    localStorage.setItem('sp_site_draft', JSON.stringify(catalogData));
  } catch {}
}

function readFileAsBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const base64 = dataUrl.split(',')[1] || '';
      resolve({ dataUrl, base64 });
    };
    reader.onerror = () => reject(new Error('Не удалось прочитать файл'));
    reader.readAsDataURL(file);
  });
}

async function handleImageUpload(file) {
  const safeName = `${Date.now()}-${file.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
  if (appMode === 'server') {
    const fd = new FormData();
    fd.append('image', file);
    const data = await api('/api/admin/upload', { method: 'POST', body: fd });
    return data.url;
  }
  const { base64 } = await readFileAsBase64(file);
  const relPath = `uploads/${safeName}`;
  pendingUploads[relPath] = { path: `public/${relPath}`, base64 };
  return relPath;
}

function ensureSiteDefaults() {
  if (!catalogData.site) catalogData.site = {};
  const s = catalogData.site;
  s.theme = s.theme || { ...PALETTES.berry, radius: 20 };
  s.sections = s.sections || [
    { id: 'hero', label: 'Первый экран (Hero)', visible: true },
    { id: 'about', label: 'О Наталье и преимущества', visible: true },
    { id: 'catalog', label: 'Каталог десертов', visible: true },
    { id: 'fillings', label: 'Популярные начинки', visible: true },
    { id: 'constructor', label: 'Конструктор торта', visible: true },
    { id: 'gallery', label: 'Работы Натальи', visible: true },
    { id: 'contacts', label: 'Контакты и доставка', visible: true }
  ];
  s.customBlocks = s.customBlocks || [];
  s.header = s.header || { mark: '🎂', brandName: 'Сладкая помощь', brandSub: 'домашняя кондитерская Натальи', nav: {} };
  s.hero = s.hero || { stats: [] };
  s.about = s.about || { pillars: [] };
  s.catalog = s.catalog || {};
  s.fillingsSection = s.fillingsSection || {};
  s.constructorSection = s.constructorSection || { formats: {}, biscuits: [], creams: [], layers: [] };
  s.gallerySection = s.gallerySection || { maxItems: 12 };
  s.extrasSection = s.extrasSection || {
    eyebrow: 'Домашняя кухня',
    title: 'Дополнительные услуги — Домашние пельмени',
    lead: 'Лепим вручную из отборного мяса и тонкого домашнего теста.',
    items: []
  };
  s.contactsSection = s.contactsSection || {};
  s.footer = s.footer || {};
}

async function checkSession() {
  try {
    await api('/api/admin/me');
    appMode = 'server';
    showAdminApp();
    await loadAll();
    return;
  } catch {
    // Check if static catalog.json exists (GitHub Pages mode)
    try {
      const res = await fetch('./catalog.json?v=' + Date.now(), { cache: 'no-store' });
      if (res.ok) {
        appMode = 'static';
        const base = await res.json();
        const draftRaw = localStorage.getItem('sp_site_draft');
        catalogData = draftRaw ? JSON.parse(draftRaw) : base;
        ensureSiteDefaults();
        if (sessionStorage.getItem('sp_static_auth') === '1') {
          showAdminApp();
          renderEverything();
          return;
        }
      }
    } catch {}
  }
  document.getElementById('loginView').classList.remove('hidden');
  document.getElementById('adminApp').classList.add('hidden');
}

function readLocalStats() {
  try {
    return JSON.parse(localStorage.getItem('sp_local_stats') || '{}');
  } catch {
    return {};
  }
}

async function fetchRemoteStat(key) {
  const res = await fetch(`${STATS_API_BASE}/get/${STATS_NS}/${key}`, { cache: 'no-store' });
  if (res.status === 404) return 0;
  if (!res.ok) throw new Error('stats error');
  const data = await res.json();
  return Number(data.value) || 0;
}

async function loadStats() {
  const elVisitors = document.getElementById('statVisitors');
  const elVisits = document.getElementById('statVisits');
  const elOrders = document.getElementById('statOrders');
  const note = document.getElementById('statsSourceNote');
  if (!elVisitors || !elVisits || !elOrders || !note) return;

  note.textContent = 'Загрузка...';
  if (appMode === 'server') {
    try {
      const data = await api('/api/admin/stats');
      elVisitors.textContent = String(Number(data.visitors) || 0);
      elVisits.textContent = String(Number(data.visits) || 0);
      elOrders.textContent = String(Number(data.orders) || 0);
      note.textContent = 'Серверная база';
    } catch {
      note.textContent = 'Ошибка загрузки';
    }
    return;
  }

  try {
    const [visitors, visits, orders] = await Promise.all([
      fetchRemoteStat('visitors'),
      fetchRemoteStat('visits'),
      fetchRemoteStat('orders')
    ]);
    elVisitors.textContent = String(visitors);
    elVisits.textContent = String(visits);
    elOrders.textContent = String(orders);
    note.textContent = 'Общая статистика со всех устройств';
  } catch {
    const local = readLocalStats();
    elVisitors.textContent = String(Number(local.visitors) || 0);
    elVisits.textContent = String(Number(local.visits) || 0);
    elOrders.textContent = String(Number(local.orders) || 0);
    note.textContent = 'Только это устройство (нет связи со счётчиком)';
  }
}

function showAdminApp() {
  document.getElementById('loginView').classList.add('hidden');
  document.getElementById('adminApp').classList.remove('hidden');
  document.getElementById('adminModeLabel').textContent =
    appMode === 'server' ? 'Серверный режим' : 'Режим GitHub Pages (конструктор)';
  loadStats();
}

async function loadAll() {
  const [ord, prod, fill, set] = await Promise.all([
    api('/api/admin/orders'),
    api('/api/admin/products'),
    api('/api/admin/fillings'),
    api('/api/admin/settings')
  ]);
  ordersCache = ord.orders || [];
  catalogData.products = prod.products || [];
  catalogData.fillings = fill.fillings || [];
  catalogData.settings = set.settings || {};
  if (catalogData.settings.site_config) {
    try { catalogData.site = JSON.parse(catalogData.settings.site_config); } catch {}
  }
  ensureSiteDefaults();
  renderEverything();
}

function renderEverything() {
  renderOrders();
  renderProducts();
  renderFillings();
  renderGalleryAdmin();
  renderExtrasAdmin();
  fillSettingsForm();
  fillBuilderForm();
  loadGhConfigInputs();
}

/* ---------- Builder UI ---------- */
function renderSectionsList() {
  const list = document.getElementById('sectionsList');
  const sections = catalogData.site.sections || [];
  list.innerHTML = sections
    .map((sec, idx) => {
      const isCustom = sec.id.startsWith('custom-');
      const customId = isCustom ? sec.id.replace('custom-', '') : '';
      return `
        <div class="section-row">
          <label>
            <input type="checkbox" data-sec-vis="${idx}" ${sec.visible !== false ? 'checked' : ''} />
            <span>${escapeHtml(sec.label)}</span>
          </label>
          <div class="section-row-actions">
            <button type="button" class="btn btn-ghost btn-sm" data-sec-up="${idx}" ${idx === 0 ? 'disabled' : ''}>↑</button>
            <button type="button" class="btn btn-ghost btn-sm" data-sec-down="${idx}" ${idx === sections.length - 1 ? 'disabled' : ''}>↓</button>
            ${isCustom ? `<button type="button" class="btn btn-secondary btn-sm" data-cb-edit="${escapeHtml(customId)}">Ред.</button>` : ''}
            ${isCustom ? `<button type="button" class="btn btn-ghost btn-sm" data-cb-del="${escapeHtml(customId)}">Удалить</button>` : ''}
          </div>
        </div>
      `;
    })
    .join('');

  list.querySelectorAll('[data-sec-vis]').forEach((chk) => {
    chk.addEventListener('change', () => {
      sections[Number(chk.dataset.secVis)].visible = chk.checked;
      saveDraft();
    });
  });
  list.querySelectorAll('[data-sec-up]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const i = Number(btn.dataset.secUp);
      if (i <= 0) return;
      [sections[i - 1], sections[i]] = [sections[i], sections[i - 1]];
      saveDraft();
      renderSectionsList();
    });
  });
  list.querySelectorAll('[data-sec-down]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const i = Number(btn.dataset.secDown);
      if (i >= sections.length - 1) return;
      [sections[i], sections[i + 1]] = [sections[i + 1], sections[i]];
      saveDraft();
      renderSectionsList();
    });
  });
  list.querySelectorAll('[data-cb-edit]').forEach((btn) => {
    btn.addEventListener('click', () => openCustomBlockModal(btn.dataset.cbEdit));
  });
  list.querySelectorAll('[data-cb-del]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.cbDel;
      catalogData.site.customBlocks = (catalogData.site.customBlocks || []).filter((b) => String(b.id) !== id);
      catalogData.site.sections = sections.filter((s) => s.id !== `custom-${id}`);
      saveDraft();
      renderSectionsList();
    });
  });
}

function renderHeroStatsEditor() {
  const wrap = document.getElementById('heroStatsEditor');
  const stats = catalogData.site.hero.stats || [];
  wrap.innerHTML = stats
    .map(
      (st, idx) => `
      <div class="repeat-item">
        <input type="text" value="${escapeHtml(st.value)}" placeholder="от 1500 ₽" data-stat-val="${idx}" />
        <input type="text" value="${escapeHtml(st.label)}" placeholder="за 1 кг торта" data-stat-lbl="${idx}" />
        <button type="button" class="btn btn-ghost btn-sm" data-stat-del="${idx}">✕</button>
      </div>
    `
    )
    .join('');

  wrap.querySelectorAll('[data-stat-val]').forEach((inp) => {
    inp.addEventListener('input', () => {
      stats[Number(inp.dataset.statVal)].value = inp.value;
      saveDraft();
    });
  });
  wrap.querySelectorAll('[data-stat-lbl]').forEach((inp) => {
    inp.addEventListener('input', () => {
      stats[Number(inp.dataset.statLbl)].label = inp.value;
      saveDraft();
    });
  });
  wrap.querySelectorAll('[data-stat-del]').forEach((btn) => {
    btn.addEventListener('click', () => {
      stats.splice(Number(btn.dataset.statDel), 1);
      saveDraft();
      renderHeroStatsEditor();
    });
  });
}

function renderPillarsEditor() {
  const wrap = document.getElementById('aboutPillarsEditor');
  const pillars = catalogData.site.about.pillars || [];
  wrap.innerHTML = pillars
    .map(
      (p, idx) => `
      <div class="repeat-item pillar-row">
        <input type="text" value="${escapeHtml(p.icon)}" placeholder="⏱️" data-pil-icon="${idx}" />
        <input type="text" value="${escapeHtml(p.title)}" placeholder="Заголовок" data-pil-title="${idx}" />
        <input type="text" value="${escapeHtml(p.text)}" placeholder="Описание" data-pil-text="${idx}" />
        <button type="button" class="btn btn-ghost btn-sm" data-pil-del="${idx}">✕</button>
      </div>
    `
    )
    .join('');

  wrap.querySelectorAll('[data-pil-icon]').forEach((inp) => {
    inp.addEventListener('input', () => { pillars[Number(inp.dataset.pilIcon)].icon = inp.value; saveDraft(); });
  });
  wrap.querySelectorAll('[data-pil-title]').forEach((inp) => {
    inp.addEventListener('input', () => { pillars[Number(inp.dataset.pilTitle)].title = inp.value; saveDraft(); });
  });
  wrap.querySelectorAll('[data-pil-text]').forEach((inp) => {
    inp.addEventListener('input', () => { pillars[Number(inp.dataset.pilText)].text = inp.value; saveDraft(); });
  });
  wrap.querySelectorAll('[data-pil-del]').forEach((btn) => {
    btn.addEventListener('click', () => {
      pillars.splice(Number(btn.dataset.pilDel), 1);
      saveDraft();
      renderPillarsEditor();
    });
  });
}

function bindInput(id, getter, setter) {
  const el = document.getElementById(id);
  if (!el) return;
  el.value = getter() ?? '';
  el.oninput = () => {
    setter(el.value);
    saveDraft();
  };
}

function fillBuilderForm() {
  ensureSiteDefaults();
  const s = catalogData.site;
  renderSectionsList();
  renderHeroStatsEditor();
  renderPillarsEditor();

  // Theme
  bindInput('themeBg', () => s.theme.bg, (v) => { s.theme.bg = v; });
  bindInput('themeBgSoft', () => s.theme.bgSoft, (v) => { s.theme.bgSoft = v; });
  bindInput('themeSurface', () => s.theme.surface, (v) => { s.theme.surface = v; });
  bindInput('themeInk', () => s.theme.ink, (v) => { s.theme.ink = v; });
  bindInput('themeBerry', () => s.theme.berry, (v) => { s.theme.berry = v; s.theme.berryDark = v; });
  bindInput('themeCaramel', () => s.theme.caramel, (v) => { s.theme.caramel = v; });
  const rad = document.getElementById('themeRadius');
  const radVal = document.getElementById('themeRadiusVal');
  rad.value = s.theme.radius ?? 20;
  radVal.textContent = rad.value;
  rad.oninput = () => {
    s.theme.radius = Number(rad.value);
    radVal.textContent = rad.value;
    saveDraft();
  };

  // Header & Hero
  bindInput('hdrMark', () => s.header.mark, (v) => { s.header.mark = v; });
  bindInput('hdrBrandName', () => s.header.brandName, (v) => { s.header.brandName = v; });
  bindInput('hdrBrandSub', () => s.header.brandSub, (v) => { s.header.brandSub = v; });
  bindInput('heroBadge', () => s.hero.badge, (v) => { s.hero.badge = v; });
  bindInput('heroTitle1', () => s.hero.titleLine1, (v) => { s.hero.titleLine1 = v; });
  bindInput('heroTitle2', () => s.hero.titleLine2, (v) => { s.hero.titleLine2 = v; });
  bindInput('heroBtn1', () => s.hero.primaryBtn, (v) => { s.hero.primaryBtn = v; });
  bindInput('heroBtn2', () => s.hero.secondaryBtn, (v) => { s.hero.secondaryBtn = v; });
  bindInput('heroLead', () => s.hero.lead, (v) => { s.hero.lead = v; });
  bindInput('heroImageInput', () => catalogData.settings.hero_image, (v) => { catalogData.settings.hero_image = v; });
  bindInput('heroFloatIcon', () => s.hero.floatingIcon, (v) => { s.hero.floatingIcon = v; });
  bindInput('heroFloatTitle', () => s.hero.floatingTitle, (v) => { s.hero.floatingTitle = v; });
  bindInput('heroFloatSub', () => s.hero.floatingSub, (v) => { s.hero.floatingSub = v; });

  // About
  bindInput('aboutEyebrowInput', () => s.about.eyebrow, (v) => { s.about.eyebrow = v; });
  bindInput('aboutTitleInput', () => s.about.title, (v) => { s.about.title = v; });
  bindInput('aboutLeadInput', () => s.about.lead, (v) => { s.about.lead = v; });

  // Constructor
  const f = s.constructorSection.formats;
  f.cake = f.cake || { label: 'Торт на заказ', basePrice: 1500, hasWeight: true, unit: 'кг' };
  f.bento = f.bento || { label: 'Бенто-торт (~0,5 кг)', basePrice: 1200, hasWeight: false, unit: 'шт' };
  f.roll = f.roll || { label: 'Меренговый рулет (~0,5 кг)', basePrice: 1000, hasWeight: false, unit: 'шт' };
  f.trifles = f.trifles || { label: 'Трайфлы / капкейки (9 шт)', basePrice: 1800, hasWeight: false, unit: 'набор' };
  bindInput('fmtCakeLabel', () => f.cake.label, (v) => { f.cake.label = v; });
  bindInput('fmtCakePrice', () => f.cake.basePrice, (v) => { f.cake.basePrice = Number(v); });
  bindInput('fmtBentoLabel', () => f.bento.label, (v) => { f.bento.label = v; });
  bindInput('fmtBentoPrice', () => f.bento.basePrice, (v) => { f.bento.basePrice = Number(v); });
  bindInput('fmtRollLabel', () => f.roll.label, (v) => { f.roll.label = v; });
  bindInput('fmtRollPrice', () => f.roll.basePrice, (v) => { f.roll.basePrice = Number(v); });
  bindInput('fmtTriflesLabel', () => f.trifles.label, (v) => { f.trifles.label = v; });
  bindInput('fmtTriflesPrice', () => f.trifles.basePrice, (v) => { f.trifles.basePrice = Number(v); });

  bindInput('ctorBiscuits', () => (s.constructorSection.biscuits || []).join('\n'), (v) => {
    s.constructorSection.biscuits = v.split('\n').map((x) => x.trim()).filter(Boolean);
  });
  bindInput('ctorCreams', () => (s.constructorSection.creams || []).join('\n'), (v) => {
    s.constructorSection.creams = v.split('\n').map((x) => x.trim()).filter(Boolean);
  });
  bindInput('ctorLayers', () => (s.constructorSection.layers || []).join('\n'), (v) => {
    s.constructorSection.layers = v.split('\n').map((x) => x.trim()).filter(Boolean);
  });
  bindInput('ctorSummaryNote', () => s.constructorSection.summaryNote, (v) => { s.constructorSection.summaryNote = v; });

  // Headings & Footer
  bindInput('catTitleInput', () => s.catalog.title, (v) => { s.catalog.title = v; });
  bindInput('catLeadInput', () => s.catalog.lead, (v) => { s.catalog.lead = v; });
  bindInput('fillTitleInput', () => s.fillingsSection.title, (v) => { s.fillingsSection.title = v; });
  bindInput('fillLeadInput', () => s.fillingsSection.lead, (v) => { s.fillingsSection.lead = v; });
  bindInput('galTitleInput', () => s.gallerySection.title, (v) => { s.gallerySection.title = v; });
  bindInput('galMaxInput', () => s.gallerySection.maxItems, (v) => { s.gallerySection.maxItems = Number(v) || 12; });
  bindInput('cntTitleInput', () => s.contactsSection.title, (v) => { s.contactsSection.title = v; });
  bindInput('cntNoteTitleInput', () => s.contactsSection.noteTitle, (v) => { s.contactsSection.noteTitle = v; });
  bindInput('ftrCopyInput', () => s.footer.copyright, (v) => { s.footer.copyright = v; });
  bindInput('ftrAdminInput', () => s.footer.adminLinkText, (v) => { s.footer.adminLinkText = v; });
}

/* ---------- Orders ---------- */
function renderOrders() {
  const list = document.getElementById('ordersList');
  if (appMode === 'static') {
    list.innerHTML =
      '<div class="settings-card"><p>В режиме GitHub Pages заявки от клиентов сразу приходят вам в <strong>MAX</strong> и <strong>ВКонтакте</strong> с готовым текстом заказа.</p></div>';
    return;
  }
  const filter = document.getElementById('orderStatusFilter').value;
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
        .map((i) => `<li><strong>${escapeHtml(i.title)}</strong> × ${i.quantity} (${i.price * i.quantity} ₽)</li>`)
        .join('');
      const statusOptions = Object.entries(STATUS_LABELS)
        .map(([k, v]) => `<option value="${k}" ${o.status === k ? 'selected' : ''}>${v}</option>`)
        .join('');
      return `
        <article class="order-card">
          <div class="order-top">
            <div><strong>${escapeHtml(o.order_number)}</strong> — ${escapeHtml(o.customer_name)} (${escapeHtml(o.customer_phone)})</div>
            <span class="status-pill status-${o.status}">${STATUS_LABELS[o.status] || o.status}</span>
          </div>
          <div>${o.event_date ? `<span>📅 ${escapeHtml(o.event_date)}</span> • ` : ''}<strong>${o.total_price} ₽</strong></div>
          <ul class="order-items-list">${itemsHtml}</ul>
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
      } catch (err) { showToast(err.message); }
    });
  });
  list.querySelectorAll('[data-delete-order]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!confirm('Удалить заказ?')) return;
      try {
        await api(`/api/admin/orders/${btn.dataset.deleteOrder}`, { method: 'DELETE' });
        showToast('Заказ удалён');
        await loadAll();
      } catch (err) { showToast(err.message); }
    });
  });
}

/* ---------- Products ---------- */
function renderProducts() {
  const grid = document.getElementById('adminProductsList');
  grid.innerHTML = catalogData.products
    .map(
      (p) => `
      <article class="admin-product-card">
        <img src="${resolveAssetUrl(p.image_url || 'uploads/cake-strawberry-pistachio.jpg')}" alt="${escapeHtml(p.title)}" />
        <div class="admin-product-body">
          <strong>${escapeHtml(p.title)}</strong>
          <div>${p.price} ${escapeHtml(p.unit)} • ${escapeHtml(p.weight_info)}</div>
          <small>${p.is_active === 0 ? 'Скрыт' : 'Активен'}</small>
          <div class="admin-product-actions">
            <button type="button" class="btn btn-secondary btn-sm" data-edit-prod="${p.id}">Изменить</button>
            <button type="button" class="btn btn-ghost btn-sm" data-del-prod="${p.id}">Удалить</button>
          </div>
        </div>
      </article>
    `
    )
    .join('');

  grid.querySelectorAll('[data-edit-prod]').forEach((btn) => {
    btn.addEventListener('click', () => openProductModal(Number(btn.dataset.editProd)));
  });
  grid.querySelectorAll('[data-del-prod]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!confirm('Удалить десерт?')) return;
      const id = Number(btn.dataset.delProd);
      if (appMode === 'server') {
        await api(`/api/admin/products/${id}`, { method: 'DELETE' });
        await loadAll();
      } else {
        catalogData.products = catalogData.products.filter((p) => p.id !== id);
        saveDraft();
        renderProducts();
      }
      showToast('Десерт удалён');
    });
  });
}

function openProductModal(id = null) {
  const modal = document.getElementById('productModal');
  const p = id ? catalogData.products.find((x) => x.id === id) : null;
  document.getElementById('productModalTitle').textContent = p ? 'Редактировать десерт' : 'Новый десерт';
  document.getElementById('prodId').value = p ? p.id : '';
  document.getElementById('prodCategory').value = p ? p.category : 'cakes';
  document.getElementById('prodTitle').value = p ? p.title : '';
  document.getElementById('prodPrice').value = p ? p.price : '';
  document.getElementById('prodUnit').value = p ? p.unit : '₽/кг';
  document.getElementById('prodWeight').value = p ? p.weight_info : 'от 1,5 кг';
  document.getElementById('prodActive').value = p && p.is_active === 0 ? '0' : '1';
  document.getElementById('prodDesc').value = p ? p.description : '';
  document.getElementById('prodImageUrl').value = p ? p.image_url : '';
  document.getElementById('prodImageFile').value = '';
  const prev = document.getElementById('prodImagePreview');
  if (p && p.image_url) {
    prev.src = resolveAssetUrl(p.image_url);
    prev.classList.remove('hidden');
  } else {
    prev.classList.add('hidden');
  }
  modal.classList.remove('hidden');
}

/* ---------- Fillings ---------- */
function renderFillings() {
  const list = document.getElementById('adminFillingsList');
  list.innerHTML = catalogData.fillings
    .map(
      (f) => `
      <article class="order-card">
        <div class="order-top">
          <div><strong>${escapeHtml(f.name)}</strong> ${f.extra_price ? `(+${f.extra_price} ₽/кг)` : ''}</div>
          <div class="order-actions">
            <button type="button" class="btn btn-secondary btn-sm" data-edit-fill="${f.id}">Изменить</button>
            <button type="button" class="btn btn-ghost btn-sm" data-del-fill="${f.id}">Удалить</button>
          </div>
        </div>
        <p>${escapeHtml(f.description)}</p>
      </article>
    `
    )
    .join('');

  list.querySelectorAll('[data-edit-fill]').forEach((btn) => {
    btn.addEventListener('click', () => openFillingModal(Number(btn.dataset.editFill)));
  });
  list.querySelectorAll('[data-del-fill]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!confirm('Удалить начинку?')) return;
      const id = Number(btn.dataset.delFill);
      if (appMode === 'server') {
        await api(`/api/admin/fillings/${id}`, { method: 'DELETE' });
        await loadAll();
      } else {
        catalogData.fillings = catalogData.fillings.filter((f) => f.id !== id);
        saveDraft();
        renderFillings();
      }
      showToast('Начинка удалена');
    });
  });
}

function openFillingModal(id = null) {
  const modal = document.getElementById('fillingModal');
  const f = id ? catalogData.fillings.find((x) => x.id === id) : null;
  document.getElementById('fillingModalTitle').textContent = f ? 'Редактировать начинку' : 'Новая начинка';
  document.getElementById('fillId').value = f ? f.id : '';
  document.getElementById('fillName').value = f ? f.name : '';
  document.getElementById('fillDesc').value = f ? f.description : '';
  document.getElementById('fillTags').value = f ? f.tags : '';
  document.getElementById('fillExtra').value = f ? f.extra_price : 0;
  modal.classList.remove('hidden');
}

/* ---------- Gallery ---------- */
function renderGalleryAdmin() {
  const grid = document.getElementById('adminGalleryList');
  const items = catalogData.gallery || [];
  grid.innerHTML = items
    .map(
      (src, idx) => `
      <div class="admin-gallery-card">
        <img src="${resolveAssetUrl(src)}" alt="Фото ${idx + 1}" />
        <div class="admin-gallery-actions">
          <button type="button" class="btn btn-ghost btn-sm" data-gal-up="${idx}" ${idx === 0 ? 'disabled' : ''}>←</button>
          <button type="button" class="btn btn-ghost btn-sm" data-gal-down="${idx}" ${idx === items.length - 1 ? 'disabled' : ''}>→</button>
          <button type="button" class="btn btn-ghost btn-sm" data-gal-del="${idx}">✕</button>
        </div>
      </div>
    `
    )
    .join('');

  grid.querySelectorAll('[data-gal-up]').forEach((b) => {
    b.addEventListener('click', () => {
      const i = Number(b.dataset.galUp);
      if (i <= 0) return;
      [items[i - 1], items[i]] = [items[i], items[i - 1]];
      saveDraft();
      renderGalleryAdmin();
    });
  });
  grid.querySelectorAll('[data-gal-down]').forEach((b) => {
    b.addEventListener('click', () => {
      const i = Number(b.dataset.galDown);
      if (i >= items.length - 1) return;
      [items[i], items[i + 1]] = [items[i + 1], items[i]];
      saveDraft();
      renderGalleryAdmin();
    });
  });
  grid.querySelectorAll('[data-gal-del]').forEach((b) => {
    b.addEventListener('click', () => {
      items.splice(Number(b.dataset.galDel), 1);
      saveDraft();
      renderGalleryAdmin();
    });
  });
}

/* ---------- Custom Block Modal ---------- */
function openCustomBlockModal(id = null) {
  const modal = document.getElementById('customBlockModal');
  const b = id ? (catalogData.site.customBlocks || []).find((x) => String(x.id) === String(id)) : null;
  document.getElementById('cbId').value = b ? b.id : '';
  document.getElementById('cbEyebrow').value = b ? b.eyebrow || '' : '';
  document.getElementById('cbTitle').value = b ? b.title || '' : '';
  document.getElementById('cbText').value = b ? b.text || '' : '';
  document.getElementById('cbBtnText').value = b ? b.buttonText || '' : '';
  document.getElementById('cbBtnUrl').value = b ? b.buttonUrl || '' : '#contacts';
  document.getElementById('cbImageUrl').value = b ? b.imageUrl || '' : '';
  document.getElementById('cbImageFile').value = '';
  modal.classList.remove('hidden');
}

/* ---------- Settings & GitHub Publish ---------- */
function fillSettingsForm() {
  const form = document.getElementById('settingsForm');
  const s = catalogData.settings || {};
  ['brand_name', 'baker_name', 'city', 'phone', 'vk_url', 'delivery_info', 'preorder_days', 'max_url', 'max_qr_image'].forEach((k) => {
    if (form.elements[k]) form.elements[k].value = s[k] || '';
  });
}

function syncSettingsFromForm() {
  const form = document.getElementById('settingsForm');
  if (!form) return;
  const fd = new FormData(form);
  catalogData.settings = { ...catalogData.settings, ...Object.fromEntries(fd.entries()) };
}

function updateGhTokenStatus() {
  const el = document.getElementById('ghTokenStatus');
  const alertEl = document.getElementById('ghTokenAlert');
  if (!el) return;
  const saved = (localStorage.getItem('sp_gh_token') || '').trim();
  if (saved) {
    el.textContent = '🟢 Токен сохранён — кнопка «Опубликовать на сайт» готова к работе';
    el.className = 'token-status token-ok';
    if (alertEl) alertEl.classList.add('hidden');
  } else {
    el.textContent = '🔴 Токен не задан на этом устройстве — публикация не подключена';
    el.className = 'token-status token-missing';
  }
}

function loadGhConfigInputs() {
  document.getElementById('ghRepoInput').value = localStorage.getItem('sp_gh_repo') || 'filllobov48/sladkaya-pomoshch';
  document.getElementById('ghBranchInput').value = localStorage.getItem('sp_gh_branch') || 'main';
  document.getElementById('ghTokenInput').value = localStorage.getItem('sp_gh_token') || '';
  updateGhTokenStatus();
}

async function githubPutFile(repo, branch, token, path, base64Content, message) {
  const apiUrl = `https://api.github.com/repos/${repo}/contents/${path}`;
  let sha = null;
  const getRes = await fetch(`${apiUrl}?ref=${encodeURIComponent(branch)}`, {
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json' }
  });
  if (getRes.ok) {
    const info = await getRes.json();
    sha = info.sha;
  }
  const body = { message, content: base64Content, branch };
  if (sha) body.sha = sha;
  const putRes = await fetch(apiUrl, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(body)
  });
  if (!putRes.ok) {
    const err = await putRes.json().catch(() => ({}));
    throw new Error(err.message || `GitHub API ${putRes.status}`);
  }
}

async function publishSite() {
  syncSettingsFromForm();
  saveDraft();

  if (appMode === 'server') {
    await api('/api/admin/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...catalogData.settings,
        site_config: JSON.stringify(catalogData.site)
      })
    });
    showToast('Изменения сохранены на сервере!');
    return;
  }

  const inputToken = document.getElementById('ghTokenInput').value.trim();
  const token = inputToken || (localStorage.getItem('sp_gh_token') || '').trim();
  const repo = (document.getElementById('ghRepoInput').value || localStorage.getItem('sp_gh_repo') || 'filllobov48/sladkaya-pomoshch').trim();
  const branch = (document.getElementById('ghBranchInput').value || localStorage.getItem('sp_gh_branch') || 'main').trim() || 'main';

  if (inputToken) {
    localStorage.setItem('sp_gh_token', inputToken);
    localStorage.setItem('sp_gh_repo', repo);
    localStorage.setItem('sp_gh_branch', branch);
    updateGhTokenStatus();
  }

  const alertEl = document.getElementById('ghTokenAlert');
  if (!token) {
    document.querySelector('[data-tab="settings"]')?.click();
    if (alertEl) {
      alertEl.textContent = 'Чтобы публиковать изменения с этого устройства, вставьте GitHub Token ниже и нажмите «Сохранить токен».';
      alertEl.classList.remove('hidden');
    }
    const card = document.getElementById('ghPublishCard');
    if (card) card.scrollIntoView({ behavior: 'smooth', block: 'center' });
    document.getElementById('ghTokenInput')?.focus();
    showToast('Сначала укажите GitHub Token (см. блок ниже)', 5000);
    return;
  }
  if (alertEl) alertEl.classList.add('hidden');

  const btn = document.getElementById('publishSiteBtn');
  btn.disabled = true;
  btn.textContent = 'Публикую...';
  try {
    for (const key of Object.keys(pendingUploads)) {
      const up = pendingUploads[key];
      await githubPutFile(repo, branch, token, up.path, up.base64, `Upload ${up.path} from admin`);
    }
    pendingUploads = {};
    const jsonStr = JSON.stringify(catalogData, null, 2);
    const bytes = new TextEncoder().encode(jsonStr);
    let bin = '';
    bytes.forEach((b) => { bin += String.fromCharCode(b); });
    const b64 = btoa(bin);
    await githubPutFile(repo, branch, token, 'public/catalog.json', b64, 'Update site constructor from admin');
    saveDraft();
    showToast('Опубликовано! Сайт обновится через ~30 секунд.', 4500);
  } catch (err) {
    showToast(`Ошибка публикации: ${err.message}`, 5000);
  } finally {
    btn.disabled = false;
    btn.textContent = '🚀 Опубликовать на сайт';
  }
}

/* ---------- Events ---------- */
document.getElementById('loginForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const errEl = document.getElementById('loginError');
  errEl.classList.add('hidden');
  const password = document.getElementById('adminPassword').value;
  try {
    if (appMode === 'static') {
      const hash = await sha256Hex(password);
      const expected = (catalogData.site && catalogData.site.adminPasswordHash) || '';
      if (expected && hash !== expected) throw new Error('Неверный пароль');
      sessionStorage.setItem('sp_static_auth', '1');
      showAdminApp();
      renderEverything();
      return;
    }
    await api('/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password })
    });
    await checkSession();
  } catch (err) {
    errEl.textContent = err.message;
    errEl.classList.remove('hidden');
  }
});

document.getElementById('logoutBtn').addEventListener('click', async () => {
  sessionStorage.removeItem('sp_static_auth');
  if (appMode === 'server') await api('/api/admin/logout', { method: 'POST' });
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

document.querySelectorAll('[data-palette]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const pal = PALETTES[btn.dataset.palette];
    if (!pal) return;
    catalogData.site.theme = { ...catalogData.site.theme, ...pal };
    saveDraft();
    fillBuilderForm();
    showToast('Палитра применена');
  });
});

document.getElementById('previewSiteBtn').addEventListener('click', () => {
  syncSettingsFromForm();
  saveDraft();
  window.open('./index.html?preview=1', '_blank');
});

document.getElementById('publishSiteBtn').addEventListener('click', publishSite);

document.getElementById('resetDraftBtn').addEventListener('click', async () => {
  if (!confirm('Сбросить несохранённые изменения черновика?')) return;
  localStorage.removeItem('sp_site_draft');
  pendingUploads = {};
  await checkSession();
  showToast('Черновик сброшен');
});

document.getElementById('addHeroStatBtn').addEventListener('click', () => {
  catalogData.site.hero.stats.push({ value: '100%', label: 'ручная работа' });
  saveDraft();
  renderHeroStatsEditor();
});

document.getElementById('addPillarBtn').addEventListener('click', () => {
  catalogData.site.about.pillars.push({ icon: '🎂', title: 'Новое преимущество', text: 'Описание' });
  saveDraft();
  renderPillarsEditor();
});

document.getElementById('heroImageFile').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const url = await handleImageUpload(file);
  catalogData.settings.hero_image = url;
  document.getElementById('heroImageInput').value = url;
  saveDraft();
  showToast('Главное фото обновлено');
});

document.getElementById('addCustomBlockBtn').addEventListener('click', () => openCustomBlockModal());
document.getElementById('closeCustomBlockModal').addEventListener('click', () => {
  document.getElementById('customBlockModal').classList.add('hidden');
});

document.getElementById('customBlockForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const idVal = document.getElementById('cbId').value || String(Date.now());
  const file = document.getElementById('cbImageFile').files[0];
  let imageUrl = document.getElementById('cbImageUrl').value.trim();
  if (file) imageUrl = await handleImageUpload(file);
  const block = {
    id: idVal,
    eyebrow: document.getElementById('cbEyebrow').value.trim(),
    title: document.getElementById('cbTitle').value.trim(),
    text: document.getElementById('cbText').value.trim(),
    buttonText: document.getElementById('cbBtnText').value.trim(),
    buttonUrl: document.getElementById('cbBtnUrl').value.trim(),
    imageUrl
  };
  const blocks = catalogData.site.customBlocks;
  const idx = blocks.findIndex((b) => String(b.id) === idVal);
  if (idx >= 0) {
    blocks[idx] = block;
    const sec = catalogData.site.sections.find((s) => s.id === `custom-${idVal}`);
    if (sec) sec.label = block.title;
  } else {
    blocks.push(block);
    catalogData.site.sections.push({ id: `custom-${idVal}`, label: block.title, visible: true });
  }
  saveDraft();
  document.getElementById('customBlockModal').classList.add('hidden');
  renderSectionsList();
  showToast('Блок сохранён');
});

document.getElementById('orderStatusFilter').addEventListener('change', renderOrders);
document.getElementById('addProductBtn').addEventListener('click', () => openProductModal());
document.getElementById('closeProductModal').addEventListener('click', () => document.getElementById('productModal').classList.add('hidden'));
document.getElementById('addFillingBtn').addEventListener('click', () => openFillingModal());
document.getElementById('closeFillingModal').addEventListener('click', () => document.getElementById('fillingModal').classList.add('hidden'));

document.getElementById('prodImageFile').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const url = await handleImageUpload(file);
  document.getElementById('prodImageUrl').value = url;
  const prev = document.getElementById('prodImagePreview');
  prev.src = resolveAssetUrl(url);
  prev.classList.remove('hidden');
  showToast('Фото загружено');
});

document.getElementById('productForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const id = document.getElementById('prodId').value;
  const payload = {
    category: document.getElementById('prodCategory').value,
    title: document.getElementById('prodTitle').value,
    price: Number(document.getElementById('prodPrice').value),
    unit: document.getElementById('prodUnit').value,
    weight_info: document.getElementById('prodWeight').value,
    is_active: Number(document.getElementById('prodActive').value),
    description: document.getElementById('prodDesc').value,
    image_url: document.getElementById('prodImageUrl').value
  };
  if (appMode === 'server') {
    await api(id ? `/api/admin/products/${id}` : '/api/admin/products', {
      method: id ? 'PUT' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    await loadAll();
  } else {
    if (id) {
      const idx = catalogData.products.findIndex((p) => p.id === Number(id));
      if (idx >= 0) catalogData.products[idx] = { ...catalogData.products[idx], ...payload };
    } else {
      const maxId = catalogData.products.reduce((m, p) => Math.max(m, p.id || 0), 0);
      catalogData.products.push({ id: maxId + 1, is_featured: 0, ...payload });
    }
    saveDraft();
    renderProducts();
  }
  document.getElementById('productModal').classList.add('hidden');
  showToast('Десерт сохранён');
});

document.getElementById('fillingForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const id = document.getElementById('fillId').value;
  const payload = {
    name: document.getElementById('fillName').value,
    description: document.getElementById('fillDesc').value,
    tags: document.getElementById('fillTags').value,
    extra_price: Number(document.getElementById('fillExtra').value || 0)
  };
  if (appMode === 'server') {
    await api(id ? `/api/admin/fillings/${id}` : '/api/admin/fillings', {
      method: id ? 'PUT' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    await loadAll();
  } else {
    if (id) {
      const idx = catalogData.fillings.findIndex((f) => f.id === Number(id));
      if (idx >= 0) catalogData.fillings[idx] = { ...catalogData.fillings[idx], ...payload };
    } else {
      const maxId = catalogData.fillings.reduce((m, f) => Math.max(m, f.id || 0), 0);
      catalogData.fillings.push({ id: maxId + 1, ...payload });
    }
    saveDraft();
    renderFillings();
  }
  document.getElementById('fillingModal').classList.add('hidden');
  showToast('Начинка сохранена');
});

document.getElementById('galleryUploadInput').addEventListener('change', async (e) => {
  for (const file of e.target.files) {
    const url = await handleImageUpload(file);
    catalogData.gallery.unshift(url);
  }
  saveDraft();
  renderGalleryAdmin();
  showToast('Фото добавлены в галерею');
});

const settingsFormEl = document.getElementById('settingsForm');
settingsFormEl.addEventListener('input', () => {
  syncSettingsFromForm();
  saveDraft();
});
settingsFormEl.addEventListener('change', () => {
  syncSettingsFromForm();
  saveDraft();
});
settingsFormEl.addEventListener('submit', async (e) => {
  e.preventDefault();
  syncSettingsFromForm();
  saveDraft();
  if (appMode === 'server') {
    await api('/api/admin/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(catalogData.settings)
    });
    showToast('Контакты сохранены на сервере');
    return;
  }
  showToast('Контакты сохранены в черновик. Нажмите «🚀 Опубликовать на сайт», чтобы обновить сайт.', 4500);
});

document.getElementById('saveGhConfigBtn').addEventListener('click', () => {
  localStorage.setItem('sp_gh_repo', document.getElementById('ghRepoInput').value.trim());
  localStorage.setItem('sp_gh_branch', document.getElementById('ghBranchInput').value.trim());
  localStorage.setItem('sp_gh_token', document.getElementById('ghTokenInput').value.trim());
  updateGhTokenStatus();
  showToast('Настройки GitHub сохранены в браузере');
});

document.getElementById('downloadCatalogBtn').addEventListener('click', () => {
  const blob = new Blob([JSON.stringify(catalogData, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'catalog.json';
  a.click();
});

document.getElementById('importCatalogInput').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    catalogData = JSON.parse(await file.text());
    ensureSiteDefaults();
    saveDraft();
    renderEverything();
    showToast('catalog.json загружен в черновик');
  } catch {
    showToast('Неверный формат JSON');
  }
});

document.getElementById('changePasswordBtn').addEventListener('click', async () => {
  const pw = document.getElementById('newAdminPassword').value;
  if (pw.length < 4) return showToast('Пароль должен быть не короче 4 символов');
  catalogData.site.adminPasswordHash = await sha256Hex(pw);
  saveDraft();
  document.getElementById('newAdminPassword').value = '';
  showToast('Пароль обновлён (нажмите «Опубликовать на сайт»)');
});

document.getElementById('refreshStatsBtn')?.addEventListener('click', async () => {
  await loadStats();
  showToast('Статистика обновлена');
});

checkSession();


/* ---------- Extras (Pelmeni) Admin ---------- */
function renderExtrasAdmin() {
  ensureSiteDefaults();
  const sec = catalogData.site.extrasSection;
  bindInput('extrasTitleInput', () => sec.title, (v) => { sec.title = v; });
  bindInput('extrasLeadInput', () => sec.lead, (v) => { sec.lead = v; });

  const grid = document.getElementById('adminExtrasList');
  if (!grid) return;
  const items = sec.items || [];
  grid.innerHTML = items
    .map(
      (item) => `
      <article class="admin-product-card">
        <img src="${resolveAssetUrl(item.image_url || 'uploads/pelmeni-classic.jpg')}" alt="${escapeHtml(item.title)}" />
        <div class="admin-product-body">
          <strong>${escapeHtml(item.title)}</strong>
          <div>${item.price} ${escapeHtml(item.unit || '₽/кг')} • ${(item.weights || []).join(', ')} ${escapeHtml(item.weightUnit || 'кг')}</div>
          <label style="display:flex;align-items:center;gap:6px;margin:4px 0;cursor:pointer;">
            <input type="checkbox" data-extra-avail="${item.id}" ${item.available !== false ? 'checked' : ''} />
            <span>В наличии</span>
          </label>
          <div class="admin-product-actions">
            <button type="button" class="btn btn-secondary btn-sm" data-edit-extra="${item.id}">Изменить</button>
            <button type="button" class="btn btn-ghost btn-sm" data-del-extra="${item.id}">Удалить</button>
          </div>
        </div>
      </article>
    `
    )
    .join('');

  grid.querySelectorAll('[data-extra-avail]').forEach((chk) => {
    chk.addEventListener('change', () => {
      const it = items.find((x) => Number(x.id) === Number(chk.dataset.extraAvail));
      if (it) {
        it.available = chk.checked;
        saveDraft();
        showToast(chk.checked ? 'Позиция включена' : 'Позиция скрыта');
      }
    });
  });

  grid.querySelectorAll('[data-edit-extra]').forEach((btn) => {
    btn.addEventListener('click', () => openExtraModal(Number(btn.dataset.editExtra)));
  });

  grid.querySelectorAll('[data-del-extra]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!confirm('Удалить позицию?')) return;
      const id = Number(btn.dataset.delExtra);
      sec.items = items.filter((x) => Number(x.id) !== id);
      saveDraft();
      renderExtrasAdmin();
      showToast('Позиция удалена');
    });
  });
}

function openExtraModal(id = null) {
  const modal = document.getElementById('extraModal');
  const items = catalogData.site.extrasSection.items || [];
  const item = id ? items.find((x) => Number(x.id) === Number(id)) : null;
  document.getElementById('extraModalTitle').textContent = item ? 'Редактировать начинку / услугу' : 'Новая начинка / услуга';
  document.getElementById('extraId').value = item ? item.id : '';
  document.getElementById('extraTitle').value = item ? item.title : '';
  document.getElementById('extraPrice').value = item ? item.price : 650;
  document.getElementById('extraWeights').value = item && Array.isArray(item.weights) ? item.weights.join(', ') : '0.5, 1, 1.5, 2';
  document.getElementById('extraWeightUnit').value = item ? item.weightUnit || 'кг' : 'кг';
  document.getElementById('extraAvailable').value = item && item.available === false ? '0' : '1';
  document.getElementById('extraDesc').value = item ? item.description || '' : '';
  document.getElementById('extraImageUrl').value = item ? item.image_url || '' : 'uploads/pelmeni-classic.jpg';
  document.getElementById('extraImageFile').value = '';
  const prev = document.getElementById('extraImagePreview');
  if (item && item.image_url) {
    prev.src = resolveAssetUrl(item.image_url);
    prev.classList.remove('hidden');
  } else {
    prev.classList.add('hidden');
  }
  modal.classList.remove('hidden');
}

document.getElementById('addExtraBtn')?.addEventListener('click', () => openExtraModal());
document.getElementById('closeExtraModal')?.addEventListener('click', () => {
  document.getElementById('extraModal').classList.add('hidden');
});

document.getElementById('extraImageFile')?.addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const url = await handleImageUpload(file);
  document.getElementById('extraImageUrl').value = url;
  const prev = document.getElementById('extraImagePreview');
  prev.src = resolveAssetUrl(url);
  prev.classList.remove('hidden');
  showToast('Фото загружено');
});

document.getElementById('extraForm')?.addEventListener('submit', (e) => {
  e.preventDefault();
  ensureSiteDefaults();
  const items = catalogData.site.extrasSection.items;
  const idVal = document.getElementById('extraId').value;
  const weights = document.getElementById('extraWeights').value
    .split(',')
    .map((x) => Number(x.trim().replace(',', '.')))
    .filter((n) => !Number.isNaN(n) && n > 0);

  const payload = {
    title: document.getElementById('extraTitle').value.trim(),
    description: document.getElementById('extraDesc').value.trim(),
    price: Number(document.getElementById('extraPrice').value || 0),
    unit: `₽/${document.getElementById('extraWeightUnit').value.trim() || 'кг'}`,
    weights: weights.length ? weights : [1],
    weightUnit: document.getElementById('extraWeightUnit').value.trim() || 'кг',
    available: document.getElementById('extraAvailable').value === '1',
    image_url: document.getElementById('extraImageUrl').value.trim() || 'uploads/pelmeni-classic.jpg'
  };

  if (idVal) {
    const idx = items.findIndex((x) => Number(x.id) === Number(idVal));
    if (idx >= 0) items[idx] = { ...items[idx], ...payload };
  } else {
    const maxId = items.reduce((m, x) => Math.max(m, Number(x.id) || 0), 0);
    items.push({ id: maxId + 1, ...payload });
  }
  saveDraft();
  renderExtrasAdmin();
  document.getElementById('extraModal').classList.add('hidden');
  showToast('Позиция сохранена');
});

document.getElementById('maxQrFile')?.addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const url = await handleImageUpload(file);
  catalogData.settings.max_qr_image = url;
  const inp = document.getElementById('setMaxQr');
  if (inp) inp.value = url;
  saveDraft();
  showToast('QR-код MAX обновлён');
});
