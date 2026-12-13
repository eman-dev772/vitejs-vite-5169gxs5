import './style.css';
import {
  COMPANY,
  SERVICES,
  SIZES,
  ADDONS,
  EXTRA_CLEANER_FEE,
  renderSettings,
  printBrandHTML,
  printFooterHTML,
} from './settings.js';
import { renderInsights, demoQuotes } from './insights.js';
import {
  getStartQuotes,
  getStartCounter,
  upsertQuote,
  deleteQuoteRemote,
  saveCounterRemote,
  signOut,
} from './data.js';

// ==========================================
// CLEANQUOTE BUSINESS MANAGEMENT SOFTWARE
// UAE Edition
// ==========================================

const VAT_RATE = 0.05; // UAE VAT 5%

const AREAS = [
  'Dubai Marina',
  'JVC',
  'JLT',
  'Business Bay',
  'Downtown Dubai',
  'Palm Jumeirah',
  'Dubai Hills',
  'Al Barsha',
  'Deira',
  'Sharjah',
  'Ajman',
  'Abu Dhabi',
  'Al Ain',
];

// ------------------------------------------
// APP LAYOUT
// ------------------------------------------

document.querySelector('#app').innerHTML = `
  <div class="app">

    <aside class="sidebar">
      <h2 class="logo">Clean<span>Quote</span></h2>
      <p class="menu-label">WORKSPACE</p>

      <nav>
        <a class="active" href="#" data-page="dashboard">Dashboard</a>
        <a href="#" data-page="leads">Leads</a>
        <a href="#" data-page="quotes">Quotes</a>
        <a href="#" data-page="bookings">Bookings</a>
        <a href="#" data-page="customers">Customers</a>
        <a href="#" data-page="services">Services</a>
        <a href="#" data-page="insights">AI Insights</a>
        <a href="#" data-page="settings">Settings</a>
        <a href="#" id="navLogout">Log out</a>
      </nav>

      <div class="sidebar-bottom">
        <p>UAE Edition</p>
        <small>Business Management</small>
        <button type="button" class="logout-btn" id="logoutBtn">Log out</button>
      </div>
    </aside>

    <main class="main-content" id="mainContent"></main>

  </div>
`;

// ==========================================
// DATA (Supabase se aata hai, data.js ke zariye)
// ==========================================

let savedQuotes = getStartQuotes();
let quoteCounter = getStartCounter();

// Purani quotes ko naye format ke mutabiq theek karna
savedQuotes.forEach((quote, index) => {
  if (!quote.id) quote.id = `legacy-${index}`;
  if (!quote.status) quote.status = 'New';

  if (typeof quote.total !== 'number') {
    quote.total = Number(quote.price) || 0;
  }

  if (!quote.number) {
    quote.number = 'CQ-' + String(index + 1).padStart(4, '0');
  }
});

quoteCounter = Math.max(quoteCounter, savedQuotes.length);

// Nakli (sample) leads hata di gayi hain; ab sirf asli quotes dikhti hain
const defaultLeads = [];

// ==========================================
// HELPER FUNCTIONS
// ==========================================

function escapeHTML(value) {
  return String(value ?? '').replace(
    /[&<>"']/g,
    (char) =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
      }[char])
  );
}

function round2(value) {
  return Math.round((Number(value) || 0) * 100) / 100;
}

function money(value) {
  return (
    'AED ' +
    (Number(value) || 0).toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })
  );
}

function formatDate(value) {
  if (!value) return '—';

  const date = new Date(`${value}T00:00:00`);

  if (Number.isNaN(date.getTime())) return escapeHTML(value);

  return date.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function currentPage() {
  return (
    document.querySelector('.sidebar nav a.active')?.dataset.page || 'dashboard'
  );
}

function getAllLeads() {
  return [
    ...defaultLeads.map((lead) => ({
      ...lead,
      demo: true,
    })),
    ...savedQuotes.map((quote) => ({
      ...quote,
      demo: false,
    })),
  ];
}

function getStatusClass(status) {
  const value = String(status || 'New').toLowerCase();

  if (value === 'confirmed') return 'confirmed';
  if (value === 'pending') return 'pending';

  return 'new';
}

function statusSelect(quote) {
  return `
    <select class="lead-status" data-status-id="${escapeHTML(quote.id)}">
      ${['New', 'Pending', 'Confirmed']
        .map(
          (status) =>
            `<option value="${status}" ${
              quote.status === status ? 'selected' : ''
            }>${status}</option>`
        )
        .join('')}
    </select>
  `;
}

function optionsFromList(list) {
  return list.map((item) => `<option>${escapeHTML(item)}</option>`).join('');
}

// ==========================================
// PRICE CALCULATOR
// ==========================================

function calculateQuote({ service, size, cleaners, addons, discountPct }) {
  const lines = [];

  const base = SERVICES[service] || 0;
  const multiplier = SIZES[size] || 0;

  if (service && size) {
    lines.push({
      label: `${service} (${size})`,
      amount: round2(base * multiplier),
    });
  }

  const extraCleaners = Math.max(0, (Number(cleaners) || 1) - 1);

  if (extraCleaners > 0) {
    lines.push({
      label: `Extra cleaners (${extraCleaners} x AED ${EXTRA_CLEANER_FEE})`,
      amount: extraCleaners * EXTRA_CLEANER_FEE,
    });
  }

  (addons || []).forEach((name) => {
    if (ADDONS[name]) {
      lines.push({ label: name, amount: ADDONS[name] });
    }
  });

  const subtotal = round2(lines.reduce((sum, line) => sum + line.amount, 0));

  const pct = Math.min(100, Math.max(0, Number(discountPct) || 0));
  const discount = round2((subtotal * pct) / 100);
  const taxable = round2(subtotal - discount);
  const vat = round2(taxable * VAT_RATE);
  const total = round2(taxable + vat);

  return { lines, subtotal, discountPct: pct, discount, vat, total };
}

// ==========================================
// WHATSAPP AND PRINT
// ==========================================

// Aaj ki tareekh (UAE ke local time ke mutabiq, UTC nahi)
function localDate(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');

  return `${y}-${m}-${d}`;
}

// UAE number ko +971 format mein badalta hai.
// 050 123 4567, 50 123 4567, 971501234567, +971 50 123 4567 -> "+971 50 123 4567"
// Doosre mulk ka number tab chalta hai jab woh + ya 00 se shuru ho.
// Number sahi na ho to null wapas aata hai.
function normalizePhone(input) {
  const raw = String(input || '').trim();

  if (!raw) return null;

  let digits = raw.replace(/\D/g, '');

  const international = raw.startsWith('+') || digits.startsWith('00');

  if (digits.startsWith('00')) digits = digits.slice(2);

  if (international && !digits.startsWith('971')) {
    return digits.length >= 8 && digits.length <= 15 ? '+' + digits : null;
  }

  if (digits.startsWith('971')) digits = digits.slice(3);

  digits = digits.replace(/^0+/, '');

  // Mobile: 5X XXX XXXX (9 digits)
  if (digits.length === 9 && digits.startsWith('5')) {
    return `+971 ${digits.slice(0, 2)} ${digits.slice(2, 5)} ${digits.slice(
      5
    )}`;
  }

  // Landline: 4 XXX XXXX (8 digits, area code 2/3/4/6/7/9)
  if (digits.length === 8 && /^[234679]/.test(digits)) {
    return `+971 ${digits.slice(0, 1)} ${digits.slice(1, 4)} ${digits.slice(
      4
    )}`;
  }

  return null;
}

function toWhatsAppNumber(phone) {
  const normalized = normalizePhone(phone);

  if (normalized) return normalized.replace(/\D/g, '');

  // Purani quotes ke ajeeb numbers ke liye
  let digits = String(phone || '').replace(/\D/g, '');

  if (digits.startsWith('00')) {
    digits = digits.slice(2);
  } else if (digits.startsWith('0')) {
    digits = '971' + digits.slice(1);
  }

  return digits;
}

function openWhatsApp(phone, message) {
  const number = toWhatsAppNumber(phone);

  if (!number) {
    showToast('Is customer ka phone number nahi hai.');
    return;
  }

  window.open(
    `https://wa.me/${number}?text=${encodeURIComponent(message)}`,
    '_blank',
    'noopener'
  );
}

function buildQuoteMessage(quote) {
  const rows = [
    `Hello ${quote.customer},`,
    `Thank you for choosing ${COMPANY.name}.`,
    '',
    `Quote: ${quote.number}`,
    `Service: ${quote.service}`,
  ];

  if (quote.size) rows.push(`Property size: ${quote.size}`);
  if (quote.location) rows.push(`Location: ${quote.location}`);
  if (quote.date) rows.push(`Preferred date: ${formatDate(quote.date)}`);

  rows.push('');

  if (typeof quote.subtotal === 'number') {
    rows.push(`Subtotal: ${money(quote.subtotal)}`);

    if (quote.discount > 0) {
      rows.push(`Discount (${quote.discountPct}%): -${money(quote.discount)}`);
    }

    rows.push(`VAT (5%): ${money(quote.vat)}`);
  }

  rows.push(`Total: ${money(quote.total)} (incl. 5% VAT)`);
  rows.push('');
  rows.push('Please reply to confirm your booking.');
  rows.push('');
  rows.push(
    `مرحباً ${quote.customer}، شكراً لاختياركم ${COMPANY.name}. يرجى الرد لتأكيد الحجز.`
  );

  return rows.join('\n');
}

function buildConfirmationMessage(quote) {
  const rows = [
    `Hello ${quote.customer},`,
    '',
    `Your booking with ${COMPANY.name} is confirmed. ✅`,
    '',
    `Booking: ${quote.number}`,
    `Service: ${quote.service}`,
  ];

  if (quote.size) rows.push(`Property size: ${quote.size}`);
  if (quote.date) rows.push(`Date: ${formatDate(quote.date)}`);
  if (quote.location) rows.push(`Location: ${quote.location}`);
  if (quote.cleaners) rows.push(`Cleaners: ${quote.cleaners}`);

  rows.push(`Total: ${money(quote.total)} (incl. 5% VAT)`);
  rows.push('');
  rows.push('Our team will contact you before arrival.');
  rows.push(`Thank you for choosing ${COMPANY.name}!`);
  rows.push('');
  rows.push(`تم تأكيد حجزك مع ${COMPANY.name}. شكراً لاختياركم لنا.`);

  if (COMPANY.phone) rows.push(COMPANY.phone);

  return rows.join('\n');
}

function buildThankYouMessage(quote) {
  const rows = [
    `Hello ${quote.customer},`,
    '',
    `Thank you for choosing ${COMPANY.name}! 🙏`,
    `We hope you are happy with your ${quote.service} service (${quote.number}).`,
    '',
    'Your feedback matters to us. Please reply with your rating or any comments.',
    'If you need us again, we are just a message away.',
    '',
    `شكراً لاختياركم ${COMPANY.name}. نأمل أن تكونوا راضين عن خدمتنا، ورأيكم يهمنا.`,
  ];

  if (COMPANY.phone) rows.push(COMPANY.phone);

  return rows.join('\n');
}

// Chhota popup: ek click mein WhatsApp message customer ko
function offerMessage(quote, title, question, buildMessage) {
  if (document.querySelector('.quote-modal')) return;

  const modal = document.createElement('div');

  modal.className = 'quote-modal';

  modal.innerHTML = `
    <div class="quote-form" style="max-width: 440px">
      <div class="form-header">
        <h2>${escapeHTML(title)}</h2>
        <button type="button" class="close-modal">&times;</button>
      </div>

      <p style="margin-bottom: 18px; color: var(--muted)">
        ${escapeHTML(quote.customer)} (${escapeHTML(
    quote.number
  )}) ${escapeHTML(question)}
      </p>

      <button type="button" class="submit-quote" id="sendWaBtn">
        Send WhatsApp message
      </button>
    </div>
  `;

  document.body.appendChild(modal);

  modal.querySelector('.close-modal').addEventListener('click', () => {
    modal.remove();
  });

  modal.addEventListener('click', (event) => {
    if (event.target === modal) modal.remove();
  });

  modal.querySelector('#sendWaBtn').addEventListener('click', () => {
    openWhatsApp(quote.phone, buildMessage(quote));
    modal.remove();
  });
}

function offerConfirmation(quote) {
  offerMessage(
    quote,
    'Booking confirmed',
    'ko booking ka WhatsApp message bhejein?',
    buildConfirmationMessage
  );
}

function offerThankYou(quote) {
  offerMessage(
    quote,
    'Service completed',
    'ko shukriya (thank-you) ka WhatsApp message bhejein?',
    buildThankYouMessage
  );
}

function printQuote(quote) {
  const lines =
    quote.lines && quote.lines.length
      ? quote.lines
      : [{ label: quote.service, amount: quote.total }];

  const rowsHTML = lines
    .map(
      (line) => `
        <tr>
          <td>${escapeHTML(line.label)}</td>
          <td class="r">${money(line.amount)}</td>
        </tr>`
    )
    .join('');

  const totalsHTML =
    typeof quote.subtotal === 'number'
      ? `
        <tr><td class="r">Subtotal</td><td class="r">${money(
          quote.subtotal
        )}</td></tr>
        ${
          quote.discount > 0
            ? `<tr><td class="r">Discount (${escapeHTML(
                quote.discountPct
              )}%)</td><td class="r">-${money(quote.discount)}</td></tr>`
            : ''
        }
        <tr><td class="r">VAT (5%)</td><td class="r">${money(
          quote.vat
        )}</td></tr>`
      : '';

  const html = `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<title>${escapeHTML(quote.number)}</title>
<style>
  body { font-family: Arial, sans-serif; color: #172033; padding: 40px; max-width: 760px; margin: 0 auto; }
  .top { display: flex; justify-content: space-between; border-bottom: 3px solid #d4a84b; padding-bottom: 18px; margin-bottom: 26px; }
  h1 { font-size: 24px; margin: 0 0 4px; color: #0b1a30; }
  h2 { font-size: 20px; margin: 0; color: #a87a2c; text-align: right; }
  p { margin: 3px 0; font-size: 13px; }
  .muted { color: #6b778c; }
  table { width: 100%; border-collapse: collapse; margin-top: 22px; }
  th { text-align: left; font-size: 12px; color: #6b778c; padding: 10px 8px; border-bottom: 1px solid #dde3ec; }
  td { padding: 11px 8px; font-size: 13px; border-bottom: 1px solid #eef1f6; }
  .r { text-align: right; }
  .grand td { font-size: 16px; font-weight: bold; border-top: 2px solid #0b1a30; border-bottom: none; }
  .note { margin-top: 36px; font-size: 12px; color: #6b778c; }
</style>
</head>
<body>
  <div class="top">
    <div>${printBrandHTML()}</div>
    <div>
      <h2>QUOTATION</h2>
      <p class="r muted" style="text-align:right">${escapeHTML(
        quote.number
      )}</p>
      <p class="r muted" style="text-align:right">${escapeHTML(
        quote.createdAt ? formatDate(quote.createdAt) : ''
      )}</p>
    </div>
  </div>

  <p><strong>Prepared for:</strong> ${escapeHTML(quote.customer)}</p>
  ${quote.phone ? `<p>${escapeHTML(quote.phone)}</p>` : ''}
  ${quote.email ? `<p>${escapeHTML(quote.email)}</p>` : ''}
  ${quote.location ? `<p>Location: ${escapeHTML(quote.location)}</p>` : ''}
  ${quote.date ? `<p>Preferred date: ${formatDate(quote.date)}</p>` : ''}

  <table>
    <thead><tr><th>Description</th><th class="r">Amount</th></tr></thead>
    <tbody>
      ${rowsHTML}
      ${totalsHTML}
      <tr class="grand"><td class="r">Total (incl. VAT)</td><td class="r">${money(
        quote.total
      )}</td></tr>
    </tbody>
  </table>

  ${
    quote.notes
      ? `<p class="note"><strong>Notes:</strong> ${escapeHTML(quote.notes)}</p>`
      : ''
  }
  ${printFooterHTML()}
</body>
</html>`;

  const win = window.open('', '_blank');

  if (!win) {
    showToast('Pop-up block ho gaya. Browser mein pop-ups allow karein.');
    return;
  }

  win.document.write(html);
  win.document.close();
  win.focus();

  setTimeout(() => win.print(), 500);
}

// ==========================================
// SMALL NOTIFICATION (TOAST)
// ==========================================

function showToast(message) {
  const toast = document.createElement('div');

  toast.className = 'toast';
  toast.textContent = message;

  document.body.appendChild(toast);

  setTimeout(() => toast.classList.add('hide'), 2600);
  setTimeout(() => toast.remove(), 3000);
}

// ==========================================
// COUNT-UP NUMBERS ANIMATION
// ==========================================

function animateNumbers() {
  const reduceMotion = window.matchMedia(
    '(prefers-reduced-motion: reduce)'
  ).matches;

  document.querySelectorAll('[data-count]').forEach((element) => {
    const target = Number(element.dataset.count) || 0;
    const prefix = element.dataset.prefix || '';

    const format = (value) =>
      prefix + value.toLocaleString('en-US', { maximumFractionDigits: 2 });

    if (reduceMotion || target === 0) {
      element.textContent = format(target);
      return;
    }

    const duration = 900;
    const start = performance.now();

    function step(now) {
      if (!element.isConnected) return;

      const progress = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);

      element.textContent = format(
        progress === 1 ? target : Math.round(target * eased)
      );

      if (progress < 1) requestAnimationFrame(step);
    }

    element.textContent = format(0);
    requestAnimationFrame(step);
  });
}

// ==========================================
// LEAD ROWS
// ==========================================

function createLeadRows(leads, showActions = true) {
  const columns = showActions ? 5 : 4;

  if (!leads.length) {
    return `
      <tr>
        <td colspan="${columns}">No leads found.</td>
      </tr>
    `;
  }

  return leads
    .map(
      (lead) => `
    <tr>
      <td>${escapeHTML(lead.customer)}</td>
      <td>${escapeHTML(lead.service)}</td>
      <td>${escapeHTML(lead.location)}</td>

      <td>
        ${
          lead.demo || !showActions
            ? `
          <span class="status ${getStatusClass(lead.status)}">
            ${escapeHTML(lead.status)}
          </span>
        `
            : statusSelect(lead)
        }
      </td>

      ${
        showActions
          ? `
      <td>
        ${
          lead.demo
            ? `<span>Sample</span>`
            : `
          <button class="delete-lead"
            data-delete-id="${escapeHTML(lead.id)}">
            Delete
          </button>
        `
        }
      </td>`
          : ''
      }
    </tr>
  `
    )
    .join('');
}

// ==========================================
// PAGE HEADER
// ==========================================

function pageHeader(title, subtitle, withButton = true) {
  return `
    <header class="topbar">
      <div>
        <h1>${title}</h1>
        <p>${subtitle}</p>
      </div>
      ${withButton ? '<button class="new-quote">+ Create Quote</button>' : ''}
    </header>
  `;
}

// ==========================================
// DASHBOARD
// ==========================================

function renderDashboard() {
  const mainContent = document.querySelector('#mainContent');

  const leads = getAllLeads();

  const pendingQuotes = savedQuotes.filter(
    (quote) => quote.status === 'New' || quote.status === 'Pending'
  ).length;

  const confirmed = savedQuotes.filter((quote) => quote.status === 'Confirmed');

  const revenue = confirmed.reduce(
    (total, quote) => total + (Number(quote.total) || 0),
    0
  );

  mainContent.innerHTML = `
    ${pageHeader('Dashboard', "Welcome back! Here's your business overview.")}

    <section class="stats">

      <div class="stat-card">
        <p>Total Leads</p>
        <h2 data-count="${leads.length}">${leads.length}</h2>
        <small>Customer inquiries</small>
      </div>

      <div class="stat-card">
        <p>Pending Quotes</p>
        <h2 data-count="${pendingQuotes}">${pendingQuotes}</h2>
        <small>Awaiting response</small>
      </div>

      <div class="stat-card">
        <p>Bookings</p>
        <h2 data-count="${confirmed.length}">${confirmed.length}</h2>
        <small>Confirmed quotes</small>
      </div>

      <div class="stat-card">
        <p>Revenue</p>
        <h2 data-count="${revenue}" data-prefix="AED ">${money(revenue)}</h2>
        <small>Confirmed, incl. VAT</small>
      </div>

    </section>

    <section class="leads-section">

      <div class="section-heading">
        <div>
          <h2>Recent Leads</h2>
          <p>Latest customer inquiries</p>
        </div>

        <a href="#" data-page="leads">View all</a>
      </div>

      <div class="table-wrapper">
        <table>
          <thead>
            <tr>
              <th>Customer</th>
              <th>Service</th>
              <th>Location</th>
              <th>Status</th>
            </tr>
          </thead>

          <tbody>
            ${createLeadRows(leads.slice(-5).reverse(), false)}
          </tbody>
        </table>
      </div>

    </section>
  `;

  animateNumbers();
}

// ==========================================
// LEADS PAGE
// ==========================================

function renderLeads() {
  const leads = getAllLeads();

  return `
    ${pageHeader('Leads', 'Manage your customer inquiries.')}

    <section class="leads-section">

      <div class="section-heading">
        <div>
          <h2>All Leads</h2>
          <p>Manage your customer inquiries</p>
        </div>
      </div>

      <div class="lead-search">
        <input
          type="search"
          id="leadSearch"
          placeholder="Search customer, service or location..."
        >
      </div>

      <div class="table-wrapper">
        <table>
          <thead>
            <tr>
              <th>Customer</th>
              <th>Service</th>
              <th>Location</th>
              <th>Status</th>
              <th>Action</th>
            </tr>
          </thead>

          <tbody id="leadsTableBody">
            ${createLeadRows(leads)}
          </tbody>
        </table>
      </div>

    </section>
  `;
}

// ==========================================
// QUOTES PAGE
// ==========================================

function renderQuotes() {
  const quotes = [...savedQuotes].reverse();

  const rows = quotes.length
    ? quotes
        .map(
          (quote) => `
        <tr>
          <td><strong>${escapeHTML(quote.number)}</strong></td>
          <td>
            ${escapeHTML(quote.customer)}
            <span class="cell-sub">${escapeHTML(quote.phone || '')}</span>
          </td>
          <td>
            ${escapeHTML(quote.service)}
            <span class="cell-sub">${escapeHTML(quote.size || '')}</span>
          </td>
          <td>${escapeHTML(quote.location)}</td>
          <td class="money">${money(quote.total)}</td>
          <td>${statusSelect(quote)}</td>
          <td>
            <div class="row-actions">
              <button class="action-btn wa-btn"
                data-wa-id="${escapeHTML(quote.id)}">WhatsApp</button>
              <button class="action-btn print-btn"
                data-print-id="${escapeHTML(quote.id)}">Print</button>
              <button class="action-btn"
                data-edit-id="${escapeHTML(quote.id)}">Edit</button>
              <button class="delete-lead"
                data-delete-id="${escapeHTML(quote.id)}">Delete</button>
            </div>
          </td>
        </tr>`
        )
        .join('')
    : `
        <tr>
          <td colspan="7">
            <div class="empty-state">
              Abhi koi quote nahi hai. Upar "+ Create Quote" se pehla quote banayein.
            </div>
          </td>
        </tr>`;

  return `
    ${pageHeader('Quotes', 'Create, send and track your quotes.')}

    <section class="leads-section">

      <div class="section-heading">
        <div>
          <h2>All Quotes</h2>
          <p>${quotes.length} saved quote${quotes.length === 1 ? '' : 's'}</p>
        </div>
      </div>

      <div class="table-wrapper table-wide">
        <table>
          <thead>
            <tr>
              <th>Quote</th>
              <th>Customer</th>
              <th>Service</th>
              <th>Location</th>
              <th>Total (incl. VAT)</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>

          <tbody>${rows}</tbody>
        </table>
      </div>

    </section>
  `;
}

// ==========================================
// BOOKINGS PAGE
// ==========================================

function renderBookings() {
  const bookings = savedQuotes
    .filter((quote) => quote.status === 'Confirmed')
    .sort((a, b) =>
      String(a.date || '9999').localeCompare(String(b.date || '9999'))
    );

  const rows = bookings.length
    ? bookings
        .map(
          (quote) => `
        <tr>
          <td><strong>${escapeHTML(quote.number)}</strong></td>
          <td>${formatDate(quote.date)}</td>
          <td>
            ${escapeHTML(quote.customer)}
            <span class="cell-sub">${escapeHTML(quote.phone || '')}</span>
          </td>
          <td>${escapeHTML(quote.service)}</td>
          <td>${escapeHTML(quote.location)}</td>
          <td>${escapeHTML(quote.cleaners || '—')}</td>
          <td class="money">${money(quote.total)}</td>
          <td>
            <div class="row-actions">
              <button class="action-btn wa-btn"
                data-confirm-id="${escapeHTML(quote.id)}">Confirmation</button>
              ${
                quote.completed
                  ? `<span class="status confirmed">Completed</span>
                     <button class="action-btn wa-btn"
                       data-thanks-id="${escapeHTML(
                         quote.id
                       )}">Thank-you</button>`
                  : `<button class="action-btn"
                       data-complete-id="${escapeHTML(
                         quote.id
                       )}">Mark completed</button>`
              }
            </div>
          </td>
        </tr>`
        )
        .join('')
    : `
        <tr>
          <td colspan="8">
            <div class="empty-state">
              Abhi koi confirmed booking nahi hai. Quotes page par kisi quote ka status "Confirmed" karein.
            </div>
          </td>
        </tr>`;

  return `
    ${pageHeader('Bookings', 'Confirmed jobs, date ke hisaab se.')}

    <section class="leads-section">

      <div class="section-heading">
        <div>
          <h2>Confirmed Bookings</h2>
          <p>${bookings.length} upcoming job${
    bookings.length === 1 ? '' : 's'
  }</p>
        </div>
      </div>

      <div class="table-wrapper table-wide">
        <table>
          <thead>
            <tr>
              <th>Quote</th>
              <th>Date</th>
              <th>Customer</th>
              <th>Service</th>
              <th>Location</th>
              <th>Cleaners</th>
              <th>Total</th>
              <th>Actions</th>
            </tr>
          </thead>

          <tbody>${rows}</tbody>
        </table>
      </div>

    </section>
  `;
}

// ==========================================
// CUSTOMERS PAGE
// ==========================================

function getCustomers() {
  const map = new Map();

  savedQuotes.forEach((quote) => {
    const key =
      toWhatsAppNumber(quote.phone) ||
      String(quote.email || '').toLowerCase() ||
      String(quote.customer || '').toLowerCase();

    if (!map.has(key)) {
      map.set(key, {
        name: quote.customer,
        phone: quote.phone,
        email: quote.email,
        quotes: 0,
        spent: 0,
      });
    }

    const customer = map.get(key);

    customer.quotes += 1;

    if (quote.status === 'Confirmed') {
      customer.spent += Number(quote.total) || 0;
    }
  });

  return [...map.values()].sort((a, b) => b.spent - a.spent);
}

function renderCustomers() {
  const customers = getCustomers();

  const rows = customers.length
    ? customers
        .map(
          (customer) => `
        <tr>
          <td><strong>${escapeHTML(customer.name)}</strong></td>
          <td>${escapeHTML(customer.phone || '—')}</td>
          <td>${escapeHTML(customer.email || '—')}</td>
          <td>${customer.quotes}</td>
          <td class="money">${money(customer.spent)}</td>
          <td>
            <button class="action-btn wa-btn"
              data-wa-phone="${escapeHTML(customer.phone || '')}"
              data-wa-name="${escapeHTML(customer.name)}">WhatsApp</button>
          </td>
        </tr>`
        )
        .join('')
    : `
        <tr>
          <td colspan="6">
            <div class="empty-state">
              Customers apne aap yahan aa jayenge jab aap quotes banayenge.
            </div>
          </td>
        </tr>`;

  return `
    ${pageHeader('Customers', 'Aap ke saare customers aur unka total kharch.')}

    <section class="leads-section">

      <div class="section-heading">
        <div>
          <h2>All Customers</h2>
          <p>${customers.length} customer${
    customers.length === 1 ? '' : 's'
  }</p>
        </div>
      </div>

      <div class="table-wrapper table-wide">
        <table>
          <thead>
            <tr>
              <th>Name</th>
              <th>Phone</th>
              <th>Email</th>
              <th>Quotes</th>
              <th>Confirmed spend</th>
              <th>Contact</th>
            </tr>
          </thead>

          <tbody>${rows}</tbody>
        </table>
      </div>

    </section>
  `;
}

// ==========================================
// SERVICES PAGE
// ==========================================

function renderServices() {
  const serviceRows = Object.entries(SERVICES)
    .map(
      ([name, price]) => `
      <tr>
        <td><strong>${escapeHTML(name)}</strong></td>
        <td class="money">${money(price)}</td>
      </tr>`
    )
    .join('');

  const sizeRows = Object.entries(SIZES)
    .map(
      ([name, multiplier]) => `
      <tr>
        <td>${escapeHTML(name)}</td>
        <td>x ${multiplier}</td>
      </tr>`
    )
    .join('');

  const addonRows = Object.entries(ADDONS)
    .map(
      ([name, price]) => `
      <tr>
        <td>${escapeHTML(name)}</td>
        <td class="money">${money(price)}</td>
      </tr>`
    )
    .join('');

  return `
    ${pageHeader(
      'Services',
      'Aap ki price list. Prices badalne ke liye Settings page par jayein.'
    )}

    <section class="leads-section">
      <div class="section-heading">
        <div>
          <h2>Services</h2>
          <p>Base price sab se chhote size ke liye</p>
        </div>
      </div>

      <div class="table-wrapper">
        <table>
          <thead><tr><th>Service</th><th>Base price</th></tr></thead>
          <tbody>${serviceRows}</tbody>
        </table>
      </div>
    </section>

    <section class="leads-section">
      <div class="section-heading">
        <div>
          <h2>Property size</h2>
          <p>Base price ko is se multiply kiya jata hai</p>
        </div>
      </div>

      <div class="table-wrapper">
        <table>
          <thead><tr><th>Size</th><th>Multiplier</th></tr></thead>
          <tbody>${sizeRows}</tbody>
        </table>
      </div>
    </section>

    <section class="leads-section">
      <div class="section-heading">
        <div>
          <h2>Add-ons</h2>
          <p>Extra cleaner: ${money(
            EXTRA_CLEANER_FEE
          )} har cleaner ka (pehle ke baad). VAT: 5%</p>
        </div>
      </div>

      <div class="table-wrapper">
        <table>
          <thead><tr><th>Add-on</th><th>Price</th></tr></thead>
          <tbody>${addonRows}</tbody>
        </table>
      </div>
    </section>
  `;
}

// ==========================================
// NAVIGATION
// ==========================================

function navigateTo(page) {
  const mainContent = document.querySelector('#mainContent');

  document.querySelectorAll('.sidebar nav a').forEach((link) => {
    link.classList.toggle('active', link.dataset.page === page);
  });

  if (page === 'dashboard') {
    renderDashboard();
  } else if (page === 'leads') {
    mainContent.innerHTML = renderLeads();
  } else if (page === 'quotes') {
    mainContent.innerHTML = renderQuotes();
  } else if (page === 'bookings') {
    mainContent.innerHTML = renderBookings();
  } else if (page === 'customers') {
    mainContent.innerHTML = renderCustomers();
  } else if (page === 'services') {
    mainContent.innerHTML = renderServices();
  } else if (page === 'insights') {
    mainContent.innerHTML = renderInsights(savedQuotes, money);
  } else if (page === 'settings') {
    mainContent.innerHTML = renderSettings();
  }
}

// ==========================================
// CREATE QUOTE MODAL
// ==========================================

function openQuoteModal(editQuote = null) {
  if (document.querySelector('.quote-modal')) return;

  const today = localDate();

  const modal = document.createElement('div');

  modal.className = 'quote-modal';

  modal.innerHTML = `
    <div class="quote-form">

      <div class="form-header">
        <h2>${
          editQuote
            ? 'Edit Quote ' + escapeHTML(editQuote.number)
            : 'Create New Quote'
        }</h2>
        <button type="button" class="close-modal">&times;</button>
      </div>

      <form id="quoteForm">

        <label>Customer Name</label>
        <input type="text" name="customer"
          placeholder="Enter customer name" required>

        <div class="form-row">
          <div>
            <label>Phone (UAE WhatsApp)</label>
            <input type="tel" name="phone"
              placeholder="050 123 4567" required>
          </div>
          <div>
            <label>Email (optional)</label>
            <input type="email" name="email"
              placeholder="name@email.com">
          </div>
        </div>

        <div class="form-row">
          <div>
            <label>Service</label>
            <select name="service" required>
              <option value="">Select service</option>
              ${optionsFromList(Object.keys(SERVICES))}
            </select>
          </div>
          <div>
            <label>Property size</label>
            <select name="size" required>
              <option value="">Select size</option>
              ${optionsFromList(Object.keys(SIZES))}
            </select>
          </div>
        </div>

        <div class="form-row">
          <div>
            <label>Number of cleaners</label>
            <input type="number" name="cleaners" min="1" max="50" value="1" required>
          </div>
          <div>
            <label>Discount (%)</label>
            <input type="number" name="discountPct" min="0" max="100" value="0">
          </div>
        </div>

        <label>Add-ons</label>
        <div class="addons-grid">
          ${Object.entries(ADDONS)
            .map(
              ([name, price]) => `
            <label class="addon">
              <input type="checkbox" name="addons" value="${escapeHTML(name)}">
              <span>${escapeHTML(name)}</span>
              <small>+${price}</small>
            </label>`
            )
            .join('')}
        </div>

        <div class="form-row">
          <div>
            <label>Location</label>
            <input type="text" name="location" list="areaList"
              placeholder="e.g. Dubai Marina" required>
            <datalist id="areaList">
              ${AREAS.map(
                (area) => `<option value="${escapeHTML(area)}">`
              ).join('')}
            </datalist>
          </div>
          <div>
            <label>Preferred date</label>
            <input type="date" name="date" ${editQuote ? '' : `min="${today}"`}>
          </div>
        </div>

        <label>Notes (optional)</label>
        <input type="text" name="notes"
          placeholder="e.g. Gate code, pets, parking">

        <div class="quote-summary">
          <div class="summary-row">
            <span>Subtotal</span><span id="sumSubtotal">AED 0.00</span>
          </div>
          <div class="summary-row">
            <span>Discount</span><span id="sumDiscount">- AED 0.00</span>
          </div>
          <div class="summary-row">
            <span>VAT (5%)</span><span id="sumVat">AED 0.00</span>
          </div>
          <div class="summary-row total">
            <span>Total</span><span id="sumTotal">AED 0.00</span>
          </div>
        </div>

        <button type="submit" class="submit-quote">
          ${editQuote ? 'Save changes' : 'Save Quote'}
        </button>

      </form>
    </div>
  `;

  document.body.appendChild(modal);

  const form = modal.querySelector('#quoteForm');

  // Edit mode: purani quote ki values form mein bhar do
  if (editQuote) {
    const setValue = (name, value) => {
      const el = form.elements[name];

      if (el) el.value = value ?? '';
    };

    ['customer', 'phone', 'email', 'location', 'date', 'notes'].forEach(
      (name) => setValue(name, editQuote[name])
    );

    setValue('cleaners', editQuote.cleaners || 1);
    setValue('discountPct', editQuote.discountPct || 0);

    [
      ['service', editQuote.service],
      ['size', editQuote.size],
    ].forEach(([name, value]) => {
      const select = form.elements[name];

      if (value && ![...select.options].some((o) => o.value === value)) {
        select.add(new Option(value, value));
      }

      select.value = value || '';
    });

    form.querySelectorAll('input[name="addons"]').forEach((box) => {
      box.checked = (editQuote.addons || []).includes(box.value);
    });
  }

  function readForm() {
    const data = new FormData(form);

    return {
      service: data.get('service'),
      size: data.get('size'),
      cleaners: Math.max(1, Math.floor(Number(data.get('cleaners')) || 1)),
      addons: data.getAll('addons'),
      discountPct: data.get('discountPct'),
    };
  }

  function updateSummary() {
    const result = calculateQuote(readForm());

    modal.querySelector('#sumSubtotal').textContent = money(result.subtotal);
    modal.querySelector('#sumDiscount').textContent =
      '- ' + money(result.discount);
    modal.querySelector('#sumVat').textContent = money(result.vat);
    modal.querySelector('#sumTotal').textContent = money(result.total);
  }

  form.addEventListener('input', updateSummary);
  form.addEventListener('change', updateSummary);

  // Number likhte hi +971 khud lag jata hai
  form.querySelector('[name="phone"]').addEventListener('blur', (event) => {
    const formatted = normalizePhone(event.target.value);

    if (formatted) event.target.value = formatted;
  });

  if (editQuote) updateSummary();

  modal.querySelector('.close-modal').addEventListener('click', () => {
    modal.remove();
  });

  modal.addEventListener('click', (event) => {
    if (event.target === modal) modal.remove();
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();

    const data = new FormData(form);
    const input = readForm();
    const result = calculateQuote(input);

    const phone = normalizePhone(data.get('phone'));

    if (!phone) {
      showToast(
        'Phone number sahi nahi. UAE number likhein, jaise 050 123 4567.'
      );
      return;
    }

    const fields = {
      customer: String(data.get('customer')).trim(),
      email: String(data.get('email') || '').trim(),
      phone,
      service: input.service,
      size: input.size,
      cleaners: input.cleaners,
      addons: input.addons,
      location: String(data.get('location')).trim(),
      date: data.get('date') || '',
      notes: String(data.get('notes') || '').trim(),
      lines: result.lines,
      subtotal: result.subtotal,
      discountPct: result.discountPct,
      discount: result.discount,
      vat: result.vat,
      total: result.total,
    };

    if (!editQuote) quoteCounter += 1;

    const quote = editQuote
      ? { ...editQuote, ...fields }
      : {
          id: Date.now().toString(),
          number: 'CQ-' + String(quoteCounter).padStart(4, '0'),
          createdAt: localDate(),
          ...fields,
          status: 'New',
        };

    const submitBtn = form.querySelector('.submit-quote');
    submitBtn.disabled = true;

    const ok = editQuote
      ? await upsertQuote(quote)
      : (await upsertQuote(quote)) && (await saveCounterRemote(quoteCounter));

    if (!ok) {
      if (!editQuote) quoteCounter -= 1;
      submitBtn.disabled = false;
      showToast('Quote save nahi hua. Internet check karein.');
      return;
    }

    if (editQuote) {
      const index = savedQuotes.findIndex(
        (item) => String(item.id) === String(quote.id)
      );

      if (index >= 0) savedQuotes[index] = quote;
      else savedQuotes.push(quote);
    } else {
      savedQuotes.push(quote);
    }

    modal.remove();

    navigateTo('quotes');

    showToast(
      editQuote
        ? `Quote ${quote.number} update ho gaya`
        : `Quote ${quote.number} save ho gaya`
    );
  });
}

// ==========================================
// EVENT LISTENERS
// ==========================================

// Log out
document.querySelector('#logoutBtn').addEventListener('click', () => {
  signOut();
});

document.querySelector('#navLogout').addEventListener('click', (event) => {
  event.preventDefault();
  signOut();
});

// Sidebar navigation
document.querySelector('.sidebar nav').addEventListener('click', (event) => {
  const link = event.target.closest('a[data-page]');

  if (!link) return;

  event.preventDefault();
  navigateTo(link.dataset.page);
});

// Main content clicks
document
  .querySelector('#mainContent')
  .addEventListener('click', async (event) => {
    // Demo data (AI Insights page)
    if (event.target.closest('[data-load-demo]')) {
      const demo = demoQuotes(quoteCounter);

      quoteCounter += demo.length;

      await Promise.all(demo.map((item) => upsertQuote(item)));
      await saveCounterRemote(quoteCounter);

      savedQuotes.push(...demo);
      navigateTo('insights');
      return;
    }

    // Quote edit karna
    const editButton = event.target.closest('[data-edit-id]');

    if (editButton) {
      const quote = savedQuotes.find(
        (item) => String(item.id) === String(editButton.dataset.editId)
      );

      if (quote) openQuoteModal(quote);

      return;
    }

    // Service ho gayi: Completed mark karo, phir thank-you message offer karo
    const completeButton = event.target.closest('[data-complete-id]');

    if (completeButton) {
      const quote = savedQuotes.find(
        (item) => String(item.id) === String(completeButton.dataset.completeId)
      );

      if (!quote) return;

      quote.completed = true;
      quote.completedAt = localDate();

      if (!(await upsertQuote(quote))) {
        delete quote.completed;
        delete quote.completedAt;
        showToast('Save nahi hua. Internet check karein.');
        return;
      }

      navigateTo('bookings');
      offerThankYou(quote);
      return;
    }

    // Thank-you message dobara bhejna
    const thanksButton = event.target.closest('[data-thanks-id]');

    if (thanksButton) {
      const quote = savedQuotes.find(
        (item) => String(item.id) === String(thanksButton.dataset.thanksId)
      );

      if (quote) openWhatsApp(quote.phone, buildThankYouMessage(quote));

      return;
    }

    // Booking confirmation WhatsApp (Bookings page)
    const confirmButton = event.target.closest('[data-confirm-id]');

    if (confirmButton) {
      const quote = savedQuotes.find(
        (item) => String(item.id) === String(confirmButton.dataset.confirmId)
      );

      if (quote) openWhatsApp(quote.phone, buildConfirmationMessage(quote));

      return;
    }

    const viewAll = event.target.closest('[data-page="leads"]');

    if (viewAll) {
      event.preventDefault();
      navigateTo('leads');
      return;
    }

    if (event.target.closest('.new-quote')) {
      openQuoteModal();
      return;
    }

    const whatsappButton = event.target.closest('.wa-btn');

    if (whatsappButton) {
      if (whatsappButton.dataset.waId) {
        const quote = savedQuotes.find(
          (item) => String(item.id) === String(whatsappButton.dataset.waId)
        );

        if (quote) openWhatsApp(quote.phone, buildQuoteMessage(quote));
      } else {
        openWhatsApp(
          whatsappButton.dataset.waPhone,
          `Hello ${whatsappButton.dataset.waName || ''}, this is ${
            COMPANY.name
          }.`
        );
      }

      return;
    }

    const printButton = event.target.closest('.print-btn');

    if (printButton) {
      const quote = savedQuotes.find(
        (item) => String(item.id) === String(printButton.dataset.printId)
      );

      if (quote) printQuote(quote);

      return;
    }

    const deleteButton = event.target.closest('.delete-lead');

    if (deleteButton) {
      const id = deleteButton.dataset.deleteId;

      if (!confirm('Are you sure you want to delete this quote?')) {
        return;
      }

      if (!(await deleteQuoteRemote(id))) {
        showToast('Delete nahi hua. Internet check karein.');
        return;
      }

      savedQuotes = savedQuotes.filter(
        (quote) => String(quote.id) !== String(id)
      );

      navigateTo(currentPage());
    }
  });

// Search leads
document.querySelector('#mainContent').addEventListener('input', (event) => {
  if (event.target.id !== 'leadSearch') return;

  const searchValue = event.target.value.toLowerCase();

  const filteredLeads = getAllLeads().filter((lead) => {
    return [lead.customer, lead.service, lead.location, lead.status].some(
      (value) =>
        String(value || '')
          .toLowerCase()
          .includes(searchValue)
    );
  });

  document.querySelector('#leadsTableBody').innerHTML =
    createLeadRows(filteredLeads);
});

// Update quote status
document
  .querySelector('#mainContent')
  .addEventListener('change', async (event) => {
    if (!event.target.matches('.lead-status')) return;

    const id = event.target.dataset.statusId;

    const quote = savedQuotes.find((item) => String(item.id) === String(id));

    if (!quote) return;

    const oldStatus = quote.status;

    quote.status = event.target.value;

    const saved = await upsertQuote(quote);

    if (!saved) {
      quote.status = oldStatus;
      showToast('Status save nahi hua. Internet check karein.');
    }

    navigateTo(currentPage());

    if (saved && quote.status === 'Confirmed' && oldStatus !== 'Confirmed') {
      offerConfirmation(quote);
    }
  });

// ==========================================
// START APPLICATION
// ==========================================

renderDashboard();
