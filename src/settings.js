import './settings.css';
import { saveSettingsRemote, fetchAll, replaceAllRemote } from './data.js';
import { DEFAULT_LOGO } from './defaultLogo.js';

// ==========================================
// CLEANQUOTE SETTINGS
// Company details, logo, bank details, price list, backup
// ==========================================

const DEFAULT_TERMS =
  'This quotation is valid for 7 days. Thank you for your business.';

const DEFAULTS = {
  company: {
    name: 'PureSpace Cleaning Services LLC',
    phone: '+971 50 123 4567',
    email: 'info@purespace-demo.com',
    address: 'Business Bay, Dubai, UAE',
    trn: '',
    logo: DEFAULT_LOGO,
    bankName: '',
    accountName: '',
    iban: '',
    terms: '',
  },
  extraCleanerFee: 80,
  services: {
    'Deep Cleaning': 400,
    'Sofa Cleaning': 150,
    'Office Cleaning': 500,
    'Move-in Cleaning': 450,
    'Move-out Cleaning': 500,
  },
  sizes: {
    'Small (Studio / 1 BR)': 1,
    'Medium (2 BR)': 1.4,
    'Large (3 BR)': 1.8,
    'Extra Large (4+ BR / Villa)': 2.5,
  },
  addons: {
    'Inside fridge': 60,
    'Inside oven': 60,
    'Balcony cleaning': 50,
    'Interior windows': 100,
    'Carpet shampoo': 120,
    'Laundry & ironing': 80,
  },
};

// These objects are shared with main.js. Settings update them in place,
// so every page always sees the latest values.
export const COMPANY = {};
export const SERVICES = {};
export const SIZES = {};
export const ADDONS = {};
export let EXTRA_CLEANER_FEE = 80;

const LOGO_OK =
  /^data:image\/(png|jpe?g|webp|gif|svg\+xml);base64,[A-Za-z0-9+/=]+$/;

const PRICE_GROUPS = {
  services: {
    title: 'Services',
    hint: 'Base price (AED) for the smallest property size.',
    single: 'service',
    namePlaceholder: 'Service name',
    valuePlaceholder: 'Price (AED)',
  },
  sizes: {
    title: 'Property sizes',
    hint: 'The base price is multiplied by this number.',
    single: 'size',
    namePlaceholder: 'Size name',
    valuePlaceholder: 'Multiplier',
  },
  addons: {
    title: 'Add-ons',
    hint: 'Extra services the customer can tick.',
    single: 'add-on',
    namePlaceholder: 'Add-on name',
    valuePlaceholder: 'Price (AED)',
  },
};

// ---------- helpers ----------

const esc = (value) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (c) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[
        c
      ])
  );

const clone = (value) => JSON.parse(JSON.stringify(value));

function toast(message) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = message;
  document.body.appendChild(el);
  setTimeout(() => el.classList.add('hide'), 2600);
  setTimeout(() => el.remove(), 3000);
}

function replaceContents(target, source) {
  Object.keys(target).forEach((key) => delete target[key]);
  Object.assign(target, source);
}

function cleanPrices(obj, mustBePositive) {
  const out = {};

  if (obj && typeof obj === 'object') {
    Object.entries(obj).forEach(([name, value]) => {
      const number = Number(value);
      const valid = mustBePositive ? number > 0 : number >= 0;
      const label = String(name).trim();

      if (label && Number.isFinite(number) && valid) out[label] = number;
    });
  }

  return out;
}

function mergeSettings(raw) {
  const settings = clone(DEFAULTS);

  if (!raw || typeof raw !== 'object') return settings;

  const saved =
    raw.company && typeof raw.company === 'object' ? raw.company : {};

  Object.keys(settings.company).forEach((key) => {
    const value = saved[key];

    if (typeof value !== 'string') return;

    // Purana placeholder naam ya khali value ho to PureSpace wali default rehti hai
    if (key === 'name' && value === 'Your Cleaning Company') return;
    if (value === '' && settings.company[key] !== '') return;

    settings.company[key] = value;
  });

  if (!LOGO_OK.test(settings.company.logo)) {
    settings.company.logo = DEFAULT_LOGO;
  }

  const fee = Number(raw.extraCleanerFee);

  if (
    raw.extraCleanerFee !== undefined &&
    raw.extraCleanerFee !== null &&
    raw.extraCleanerFee !== '' &&
    Number.isFinite(fee) &&
    fee >= 0
  ) {
    settings.extraCleanerFee = fee;
  }

  [
    ['services', false],
    ['sizes', true],
    ['addons', false],
  ].forEach(([key, positive]) => {
    const cleaned = cleanPrices(raw[key], positive);
    const keepEmpty =
      key === 'addons' && raw[key] && typeof raw[key] === 'object';

    if (Object.keys(cleaned).length || keepEmpty) settings[key] = cleaned;
  });

  return settings;
}

function applySettings(settings) {
  replaceContents(COMPANY, settings.company);
  replaceContents(SERVICES, settings.services);
  replaceContents(SIZES, settings.sizes);
  replaceContents(ADDONS, settings.addons);
  EXTRA_CLEANER_FEE = settings.extraCleanerFee;
}

function snapshot() {
  return clone({
    company: COMPANY,
    extraCleanerFee: EXTRA_CLEANER_FEE,
    services: SERVICES,
    sizes: SIZES,
    addons: ADDONS,
  });
}

// Login ke baad start.js ye function chalata hai (Supabase se aayi settings ke saath)
export function initSettings(raw) {
  applySettings(mergeSettings(raw));
}

// ==========================================
// PRINT HELPERS (used by printQuote in main.js)
// ==========================================

export function printBrandHTML() {
  const line = (text) => (text ? `<p class="muted">${esc(text)}</p>` : '');

  const logo = COMPANY.logo
    ? `<img src="${COMPANY.logo}" alt="" style="display:block;max-width:220px;max-height:70px;margin-bottom:8px">`
    : '';

  return `
    ${logo}
    <h1>${esc(COMPANY.name)}</h1>
    ${line(COMPANY.phone)}
    ${line(COMPANY.email)}
    ${line(COMPANY.address)}
    ${COMPANY.trn ? line('TRN: ' + COMPANY.trn) : ''}
  `;
}

export function printFooterHTML() {
  const bankLines = [
    ['Bank', COMPANY.bankName],
    ['Account name', COMPANY.accountName],
    ['IBAN', COMPANY.iban],
  ].filter(([, value]) => value);

  const bank = bankLines.length
    ? `<div style="margin-top:26px;padding:12px 14px;border:1px solid #dde3ec;border-radius:6px;font-size:12px">
         <strong>Payment details</strong>
         ${bankLines
           .map(([label, value]) => `<p>${label}: ${esc(value)}</p>`)
           .join('')}
       </div>`
    : '';

  const terms = esc(COMPANY.terms || DEFAULT_TERMS).replace(/\n/g, '<br>');

  return `${bank}<p class="note">${terms}</p>`;
}

// ==========================================
// SETTINGS PAGE
// ==========================================

let pendingLogo = '';

function field(label, name, value, options = {}) {
  const { full, type = 'text', hint, required, placeholder = '' } = options;

  return `
    <div class="set-field${full ? ' full' : ''}">
      <label for="set-${name}">${label}</label>
      <input id="set-${name}" name="${name}" type="${type}"
        value="${esc(value)}" placeholder="${esc(placeholder)}"
        ${required ? 'required' : ''}>
      ${hint ? `<p class="set-hint">${hint}</p>` : ''}
    </div>
  `;
}

function priceRow(group, name = '', value = '') {
  const config = PRICE_GROUPS[group];

  return `
    <div class="price-row" data-group="${group}">
      <input type="text" class="pr-name"
        placeholder="${config.namePlaceholder}" value="${esc(name)}">
      <input type="number" class="pr-value" min="0" step="0.01"
        placeholder="${config.valuePlaceholder}" value="${esc(value)}">
      <button type="button" class="action-btn remove-price-row">Remove</button>
    </div>
  `;
}

function priceGroupHTML(group, data) {
  const config = PRICE_GROUPS[group];

  return `
    <p class="price-group-title">${config.title}</p>
    <p class="set-hint">${config.hint}</p>
    <div id="group-${group}">
      ${Object.entries(data)
        .map(([name, value]) => priceRow(group, name, value))
        .join('')}
    </div>
    <button type="button" class="action-btn add-price-row" data-group="${group}">
      + Add ${config.single}
    </button>
  `;
}

export function renderSettings() {
  pendingLogo = COMPANY.logo || '';

  return `
    <header class="topbar">
      <div>
        <h1>Settings</h1>
        <p>Apni company, price list aur backup yahan manage karein.</p>
      </div>
    </header>

    <form id="settingsForm" autocomplete="off">

      <section class="leads-section">
        <div class="section-heading">
          <div>
            <h2>Company details</h2>
            <p>Ye details print quote aur WhatsApp message par aati hain</p>
          </div>
        </div>

        <div class="set-grid">
          ${field('Company name', 'companyName', COMPANY.name, {
            required: true,
          })}
          ${field('Phone', 'phone', COMPANY.phone, {
            type: 'tel',
            placeholder: '+971 50 000 0000',
          })}
          ${field('Email', 'email', COMPANY.email, {
            type: 'email',
            placeholder: 'info@company.com',
          })}
          ${field('TRN (Tax Registration Number)', 'trn', COMPANY.trn, {
            placeholder: '15 digits',
            hint: 'UAE TRN 15 digits ka hota hai.',
          })}
          ${field('Address', 'address', COMPANY.address, {
            full: true,
            placeholder: 'Office address',
          })}
        </div>
      </section>

      <section class="leads-section">
        <div class="section-heading">
          <div>
            <h2>Company logo</h2>
            <p>Print quote ke upar dikhega</p>
          </div>
        </div>

        <div class="logo-box">
          <div id="logoPreview">${
            pendingLogo
              ? `<img src="${pendingLogo}" alt="Company logo">`
              : 'No logo'
          }</div>

          <div class="logo-actions">
            <label class="action-btn">
              Upload logo
              <input type="file" id="logoInput" accept="image/*" hidden>
            </label>
            <button type="button" class="action-btn" id="logoRemove">Remove logo</button>
          </div>
        </div>
        <p class="set-hint">PNG ya JPG. Transparent background best lagta hai. Logo apne aap chhota ho jata hai.</p>
      </section>

      <section class="leads-section">
        <div class="section-heading">
          <div>
            <h2>Bank details and terms</h2>
            <p>Customer ko payment ke liye print quote par dikhengi</p>
          </div>
        </div>

        <div class="set-grid">
          ${field('Bank name', 'bankName', COMPANY.bankName)}
          ${field('Account name', 'accountName', COMPANY.accountName)}
          ${field('IBAN', 'iban', COMPANY.iban, {
            full: true,
            placeholder: 'AE00 0000 0000 0000 0000 000',
          })}

          <div class="set-field full">
            <label for="set-terms">Quote terms</label>
            <textarea id="set-terms" name="terms"
              placeholder="${esc(DEFAULT_TERMS)}">${esc(
    COMPANY.terms
  )}</textarea>
            <p class="set-hint">Har nayi line print par alag line mein aayegi. Khali chhorein to default text use hoga.</p>
          </div>
        </div>
      </section>

      <section class="leads-section">
        <div class="section-heading">
          <div>
            <h2>Price list</h2>
            <p>Calculator isi list se quote banata hai. Purane quotes ki prices nahi badalti.</p>
          </div>
        </div>

        <div class="set-grid">
          ${field(
            'Extra cleaner fee (AED)',
            'extraCleanerFee',
            EXTRA_CLEANER_FEE,
            {
              type: 'number',
              hint: 'Pehle cleaner ke baad har cleaner ka charge.',
            }
          )}
        </div>

        ${priceGroupHTML('services', SERVICES)}
        ${priceGroupHTML('sizes', SIZES)}
        ${priceGroupHTML('addons', ADDONS)}
      </section>

      <div class="settings-actions">
        <button type="submit" class="save-settings">Save settings</button>
      </div>

    </form>

    <section class="leads-section">
      <div class="section-heading">
        <div>
          <h2>Backup and restore</h2>
          <p>Data online save hota hai. Phir bhi ek backup download karke mehfooz rakhein.</p>
        </div>
      </div>

      <div class="backup-row">
        <button type="button" class="action-btn" id="exportBackup">Download backup</button>
        <label class="action-btn">
          Restore from backup
          <input type="file" id="importInput" accept="application/json,.json" hidden>
        </label>
      </div>
    </section>
  `;
}

// ==========================================
// SAVE
// ==========================================

function readPriceGroup(group, mustBePositive) {
  const result = {};

  document
    .querySelectorAll(`.price-row[data-group="${group}"]`)
    .forEach((row) => {
      const name = row.querySelector('.pr-name').value.trim();
      const raw = row.querySelector('.pr-value').value.trim();
      const value = Number(raw);

      if (!name || raw === '' || !Number.isFinite(value)) return;
      if (mustBePositive ? value <= 0 : value < 0) return;

      result[name] = value;
    });

  return result;
}

async function saveFromForm(form) {
  const data = new FormData(form);
  const get = (name) => String(data.get(name) ?? '').trim();

  const trn = get('trn').replace(/[\s-]/g, '');

  if (trn && !/^\d{15}$/.test(trn)) {
    toast('TRN 15 digits ka hona chahiye.');
    return;
  }

  const fee = Number(get('extraCleanerFee'));

  if (!Number.isFinite(fee) || fee < 0) {
    toast('Extra cleaner fee sahi number honi chahiye.');
    return;
  }

  const services = readPriceGroup('services', false);
  const sizes = readPriceGroup('sizes', true);
  const addons = readPriceGroup('addons', false);

  if (!Object.keys(services).length) {
    toast('Kam az kam ek service rakhein.');
    return;
  }

  if (!Object.keys(sizes).length) {
    toast('Kam az kam ek property size rakhein (multiplier 0 se zyada).');
    return;
  }

  const next = {
    company: {
      name: get('companyName'),
      phone: get('phone'),
      email: get('email'),
      address: get('address'),
      trn,
      logo: pendingLogo,
      bankName: get('bankName'),
      accountName: get('accountName'),
      iban: get('iban').toUpperCase(),
      terms: String(data.get('terms') ?? '').trim(),
    },
    extraCleanerFee: fee,
    services,
    sizes,
    addons,
  };

  const saved = await saveSettingsRemote(next);

  if (!saved) {
    toast('Save nahi hua. Internet check karein ya chhota logo try karein.');
    return;
  }

  applySettings(next);

  // Redraw the page so the lists show exactly what was saved
  document.querySelector('#mainContent').innerHTML = renderSettings();

  toast('Settings save ho gayin');
}

// ==========================================
// LOGO
// ==========================================

function updateLogoPreview() {
  const box = document.querySelector('#logoPreview');

  if (!box) return;

  box.innerHTML = pendingLogo
    ? `<img src="${pendingLogo}" alt="Company logo">`
    : 'No logo';
}

function handleLogoFile(file) {
  if (!file) return;

  if (!file.type.startsWith('image/')) {
    toast('Sirf image file select karein.');
    return;
  }

  if (file.size > 3 * 1024 * 1024) {
    toast('Logo 3 MB se chhota hona chahiye.');
    return;
  }

  const reader = new FileReader();

  reader.onload = () => {
    const img = new Image();

    img.onload = () => {
      if (!img.width || !img.height) {
        toast('Ye logo read nahi ho saka.');
        return;
      }

      const scale = Math.min(1, 400 / img.width, 160 / img.height);
      const canvas = document.createElement('canvas');

      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);

      pendingLogo = canvas.toDataURL('image/png');
      updateLogoPreview();
    };

    img.onerror = () => toast('Ye logo read nahi ho saka.');
    img.src = String(reader.result);
  };

  reader.readAsDataURL(file);
}

// ==========================================
// BACKUP AND RESTORE
// ==========================================

async function exportBackup() {
  const remote = await fetchAll();

  if (!remote) {
    toast('Backup nahi ban saka. Internet check karein.');
    return;
  }

  const backup = {
    app: 'CleanQuote',
    version: 1,
    exportedAt: new Date().toISOString(),
    settings: snapshot(),
    quotes: remote.quotes,
    quoteCounter: remote.counter,
  };

  const blob = new Blob([JSON.stringify(backup, null, 2)], {
    type: 'application/json',
  });

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');

  link.href = url;
  link.download = `cleanquote-backup-${new Date()
    .toISOString()
    .slice(0, 10)}.json`;
  document.body.appendChild(link);
  link.click();
  link.remove();

  setTimeout(() => URL.revokeObjectURL(url), 1000);

  toast('Backup download ho gaya');
}

function importBackup(file) {
  if (!file) return;

  const reader = new FileReader();

  reader.onload = async () => {
    let backup = null;

    try {
      backup = JSON.parse(String(reader.result));
    } catch (error) {
      backup = null;
    }

    if (
      !backup ||
      backup.app !== 'CleanQuote' ||
      !Array.isArray(backup.quotes)
    ) {
      toast('Ye CleanQuote ki valid backup file nahi hai.');
      return;
    }

    if (
      !confirm(
        'Restore karne se maujooda quotes aur settings replace ho jayengi. Continue?'
      )
    ) {
      return;
    }

    const quotes = backup.quotes.filter((q) => q && typeof q === 'object');
    const counter = Math.max(Number(backup.quoteCounter) || 0, quotes.length);

    const ok = await replaceAllRemote({
      settings: mergeSettings(backup.settings),
      quotes,
      counter,
    });

    if (!ok) {
      toast('Restore nahi hua. Internet check karein.');
      return;
    }

    location.reload();
  };

  reader.readAsText(file);
}

// ==========================================
// EVENTS
// ==========================================

document.addEventListener('click', (event) => {
  const addButton = event.target.closest('.add-price-row');

  if (addButton) {
    const group = addButton.dataset.group;
    const list = document.querySelector(`#group-${group}`);

    if (list) {
      list.insertAdjacentHTML('beforeend', priceRow(group));
      list.lastElementChild.querySelector('.pr-name').focus();
    }

    return;
  }

  const removeButton = event.target.closest('.remove-price-row');

  if (removeButton) {
    removeButton.closest('.price-row')?.remove();
    return;
  }

  if (event.target.closest('#logoRemove')) {
    pendingLogo = '';
    updateLogoPreview();
    return;
  }

  if (event.target.closest('#exportBackup')) {
    exportBackup();
  }
});

document.addEventListener('submit', (event) => {
  if (event.target.id !== 'settingsForm') return;

  event.preventDefault();
  saveFromForm(event.target);
});

document.addEventListener('change', (event) => {
  if (event.target.id === 'logoInput') {
    handleLogoFile(event.target.files[0]);
    event.target.value = '';
  }

  if (event.target.id === 'importInput') {
    importBackup(event.target.files[0]);
    event.target.value = '';
  }
});
