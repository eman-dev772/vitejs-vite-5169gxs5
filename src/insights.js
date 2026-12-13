import './insights.css';

// Insights dashboard: every number is calculated from the saved quotes.

const esc = (v) =>
  String(v ?? '').replace(
    /[&<>"']/g,
    (c) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[
        c
      ])
  );

// Chance that an open quote turns into a booking
const PROB = { New: 0.35, Pending: 0.7, Confirmed: 1 };
const MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

const num = (q) => Number(q.total) || 0;
const sum = (list) => list.reduce((s, q) => s + num(q), 0);
const short = (v) =>
  v >= 1000
    ? (v / 1000).toFixed(1).replace(/\.0$/, '') + 'k'
    : String(Math.round(v));

function age(q) {
  const d = new Date(`${q.createdAt}T00:00:00`);
  return Number.isNaN(d.getTime())
    ? 0
    : Math.max(0, Math.floor((Date.now() - d.getTime()) / 864e5));
}

function analyze(quotes) {
  const confirmed = quotes.filter((q) => q.status === 'Confirmed');
  const open = quotes.filter((q) => q.status !== 'Confirmed');
  const risky = open.filter((q) => age(q) >= 5);
  const weighted = open.reduce(
    (s, q) => s + num(q) * (PROB[q.status] || 0.35),
    0
  );
  const conv = quotes.length ? confirmed.length / quotes.length : 0;
  const riskShare = open.length ? risky.length / open.length : 0;
  const health = quotes.length
    ? Math.round(Math.min(100, conv * 70 + (1 - riskShare) * 30))
    : 0;

  const year = new Date().getFullYear();
  const actual = Array(12).fill(0);
  const expected = Array(12).fill(0);

  quotes.forEach((q) => {
    const d = new Date(`${q.createdAt}T00:00:00`);
    if (Number.isNaN(d.getTime()) || d.getFullYear() !== year) return;
    const m = d.getMonth();
    if (q.status === 'Confirmed') {
      actual[m] += num(q);
      expected[m] += num(q);
    } else {
      expected[m] += num(q) * (PROB[q.status] || 0.35);
    }
  });

  return {
    confirmed,
    open,
    risky,
    weighted,
    health,
    won: sum(confirmed),
    predicted: sum(confirmed) + weighted,
    highProb: open.filter((q) => q.status === 'Pending'),
    actual,
    expected,
  };
}

// ---------- chart ----------

function smoothPath(points) {
  return points.reduce((d, p, i) => {
    if (i === 0) return `M${p[0]},${p[1]}`;
    const prev = points[i - 1];
    const mid = (prev[0] + p[0]) / 2;
    return `${d} C${mid},${prev[1]} ${mid},${p[1]} ${p[0]},${p[1]}`;
  }, '');
}

function chartSVG(a) {
  const W = 640,
    H = 250,
    L = 52,
    R = 16,
    T = 16,
    B = 200;
  const max = Math.max(1, ...a.expected, ...a.actual) * 1.15;
  const x = (i) => L + (i * (W - L - R)) / 11;
  const y = (v) => B - (v / max) * (B - T);
  const line = (arr) => smoothPath(arr.map((v, i) => [x(i), y(v)]));
  const now = new Date().getMonth();

  const grid = [0.25, 0.5, 0.75, 1]
    .map((f) => {
      const v = (max / 1.15) * f;
      return `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(
        v
      )}" class="ins-grid"/>
              <text x="4" y="${y(v) + 4}" class="ins-axis">${short(v)}</text>`;
    })
    .join('');

  const labels = MONTHS.map(
    (m, i) =>
      `<text x="${x(i)}" y="${
        H - 14
      }" text-anchor="middle" class="ins-axis">${m}</text>`
  ).join('');

  return `
    <svg viewBox="0 0 ${W} ${H}" class="ins-chart" role="img" aria-label="Revenue forecast chart">
      <defs>
        <linearGradient id="gExp" x1="0" x2="1"><stop offset="0" stop-color="#4f8cff"/><stop offset="1" stop-color="#8b5cf6"/></linearGradient>
        <linearGradient id="gBeam" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4f8cff" stop-opacity="0"/><stop offset="1" stop-color="#4f8cff"/></linearGradient>
      </defs>
      ${grid}
      <rect x="${x(now) - 1.5}" y="${T}" width="3" height="${
    B - T
  }" fill="url(#gBeam)"/>
      <path d="${line(
        a.expected
      )}" fill="none" stroke="url(#gExp)" stroke-width="3" stroke-linecap="round"/>
      <path d="${line(
        a.actual
      )}" fill="none" stroke="#5ee0a0" stroke-width="2.5" stroke-linecap="round"/>
      <circle cx="${x(now)}" cy="${y(a.expected[now])}" r="5" fill="#fff"/>
      <circle cx="${x(now)}" cy="${y(a.actual[now])}" r="5" fill="#5ee0a0"/>
      ${labels}
    </svg>`;
}

// ---------- sections ----------

function recommendations(a, money) {
  const items = [];
  const oldest = [...a.open].sort((p, q) => age(q) - age(p))[0];
  if (oldest) {
    items.push({
      tone: 'green',
      title: `Follow up with ${oldest.customer} within 24 hours`,
      sub: `${age(oldest)} days waiting, ${money(oldest.total)} quote`,
    });
  }
  const biggest = [...a.open]
    .sort((p, q) => num(q) - num(p))
    .find((q) => q !== oldest);
  if (biggest) {
    items.push({
      tone: 'blue',
      title: `Send a reminder to ${biggest.customer}`,
      sub: `High value quote: ${money(biggest.total)}`,
    });
  }
  const job = a.confirmed
    .filter((q) => q.date)
    .sort((p, q) => p.date.localeCompare(q.date))[0];
  if (job) {
    items.push({
      tone: 'violet',
      title: `Prepare the team for ${job.customer}`,
      sub: `${job.service} on ${job.date}`,
    });
  }
  if (!items.length) {
    items.push({
      tone: 'blue',
      title: 'Create your first quote',
      sub: 'Recommendations appear once you have quotes.',
    });
  }
  return items
    .map(
      (i) =>
        `<div class="ins-rec"><span class="ins-dot ${
          i.tone
        }"></span><div><strong>${esc(i.title)}</strong><small>${esc(
          i.sub
        )}</small></div></div>`
    )
    .join('');
}

function opportunities(a, money) {
  const top = [...a.open].sort((p, q) => num(q) - num(p)).slice(0, 5);
  if (!top.length)
    return '<p class="empty-state">No open quotes right now.</p>';
  return top
    .map((q) => {
      const p = Math.round((PROB[q.status] || 0.35) * 100);
      return `<div class="ins-row">
        <div class="ins-row-main"><strong>${esc(
          q.customer
        )}</strong><small>${esc(q.service)}</small></div>
        <div class="ins-bar"><i style="width:${p}%"></i></div>
        <div class="ins-row-end"><strong>${money(
          q.total
        )}</strong><small>${p}% chance</small></div>
      </div>`;
    })
    .join('');
}

function customers(quotes, money) {
  const map = new Map();
  quotes.forEach((q) => {
    const key = String(q.customer || '').toLowerCase();
    const c = map.get(key) || { name: q.customer, n: 0, value: 0 };
    c.n += 1;
    c.value += num(q);
    map.set(key, c);
  });
  const list = [...map.values()].sort((p, q) => q.value - p.value).slice(0, 5);
  if (!list.length)
    return '<p class="empty-state">Customers appear here automatically.</p>';
  return list
    .map(
      (c) => `<div class="ins-row">
        <div class="ins-avatar">${esc(
          String(c.name || '?')
            .charAt(0)
            .toUpperCase()
        )}</div>
        <div class="ins-row-main"><strong>${esc(c.name)}</strong><small>${
        c.n
      } quote${c.n === 1 ? '' : 's'}</small></div>
        <div class="ins-row-end"><strong>${money(c.value)}</strong></div>
      </div>`
    )
    .join('');
}

function askAnswers(a, money) {
  const names = (list) =>
    list
      .slice(0, 3)
      .map((q) => `${q.customer} (${money(q.total)})`)
      .join(', ');
  return {
    close: a.highProb.length
      ? `Most likely to close: ${names(a.highProb)}.`
      : 'No pending quotes yet. Set a quote to Pending after the customer replies.',
    risky: a.risky.length
      ? `${a.risky.length} quote(s) waiting 5+ days: ${names(
          a.risky
        )}. Follow up today.`
      : 'No risky quotes. Every open quote is recent.',
    next: `Expected from the open pipeline: ${money(
      a.weighted
    )}. Confirmed so far: ${money(a.won)}.`,
  };
}

// ---------- page ----------

export function renderInsights(quotes, money) {
  const a = analyze(quotes);
  const ans = askAnswers(a, money);
  const riskValue = sum(a.risky);

  return `
    <header class="topbar">
      <div>
        <h1>AI Insights</h1>
        <p>Smart predictions and recommendations from your quotes.</p>
      </div>
      <div class="ins-head-actions">
        ${
          quotes.length
            ? ''
            : '<button class="action-btn" data-load-demo>Load demo data</button>'
        }
        <button class="new-quote">+ Create Quote</button>
      </div>
    </header>

    <section class="stats">
      <div class="stat-card"><p>Predicted revenue</p><h2>${money(
        a.predicted
      )}</h2><small>Confirmed + weighted pipeline</small></div>
      <div class="stat-card"><p>High probability deals</p><h2>${
        a.highProb.length
      }</h2><small>Pending quotes</small></div>
      <div class="stat-card"><p>Risk deals</p><h2>${
        a.risky.length
      }</h2><small>Potential loss ${money(riskValue)}</small></div>
      <div class="stat-card"><p>Pipeline health</p><h2>${
        a.health
      } / 100</h2><small>${
    a.health >= 60 ? 'Strong momentum' : 'Needs attention'
  }</small></div>
    </section>

    <div class="ins-grid-main">
      <section class="leads-section">
        <div class="section-heading"><div><h2>Revenue Forecast</h2><p>${new Date().getFullYear()} by month</p></div>
          <div class="ins-legend"><span><i class="l-exp"></i>Expected</span><span><i class="l-act"></i>Actual</span></div></div>
        ${chartSVG(a)}
      </section>

      <section class="leads-section">
        <div class="section-heading"><div><h2>Recommendations</h2><p>What to do next</p></div></div>
        ${recommendations(a, money)}
      </section>
    </div>

    <div class="ins-grid-three">
      <section class="leads-section">
        <div class="section-heading"><div><h2>Lead Opportunities</h2><p>Biggest open quotes</p></div></div>
        ${opportunities(a, money)}
      </section>

      <section class="leads-section">
        <div class="section-heading"><div><h2>Top Customers</h2><p>By quote value</p></div></div>
        ${customers(quotes, money)}
      </section>

      <section class="leads-section">
        <div class="section-heading"><div><h2>Ask CleanQuote AI</h2><p>Quick answers from your data</p></div></div>
        <div class="ins-gauge">
          <svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="52" class="g-bg"/>
            <circle cx="60" cy="60" r="52" class="g-fg" stroke-dasharray="${(
              (a.health / 100) *
              326.7
            ).toFixed(1)} 326.7"/></svg>
          <span>${a.health}<small>/100</small></span>
        </div>
        <div class="ins-ask">
          <button class="ask-btn" data-answer="${esc(
            ans.close
          )}">Which quotes will close this week?</button>
          <button class="ask-btn" data-answer="${esc(
            ans.risky
          )}">Show risky accounts</button>
          <button class="ask-btn" data-answer="${esc(
            ans.next
          )}">Predict next 30 days</button>
          <p id="askAnswer" class="ins-answer">Pick a question above.</p>
        </div>
      </section>
    </div>
  `;
}

// ---------- demo data (for showing the software to buyers) ----------

export function demoQuotes(startCounter = 0) {
  const people = [
    ['Ahmed Khan', 'Deep Cleaning', 'Dubai Marina', 900],
    ['Sarah Ali', 'Sofa Cleaning', 'JVC', 320],
    ['Omar Hassan', 'Office Cleaning', 'Business Bay', 1250],
    ['Fatima Noor', 'Move-out Cleaning', 'Al Barsha', 780],
    ['Khalid Mansoor', 'Deep Cleaning', 'Palm Jumeirah', 2100],
    ['Layla Saeed', 'Move-in Cleaning', 'Downtown Dubai', 640],
    ['Yusuf Rahman', 'Office Cleaning', 'Sharjah', 1480],
    ['Mariam Haddad', 'Sofa Cleaning', 'Deira', 260],
    ['Hassan Ali', 'Deep Cleaning', 'Dubai Hills', 1320],
    ['Noor Ahmed', 'Move-out Cleaning', 'Abu Dhabi', 990],
    ['Zainab Malik', 'Deep Cleaning', 'JLT', 540],
    ['Rashid Obaid', 'Office Cleaning', 'Ajman', 870],
  ];
  const offsets = [1, 2, 4, 7, 12, 25, 45, 70, 100, 140, 190, 250];
  const status = [
    'New',
    'Pending',
    'Pending',
    'New',
    'Confirmed',
    'Confirmed',
    'Confirmed',
    'Confirmed',
    'Confirmed',
    'Confirmed',
    'Confirmed',
    'Confirmed',
  ];

  return people.map(([customer, service, location, total], i) => {
    const created = new Date(Date.now() - offsets[i] * 864e5)
      .toISOString()
      .slice(0, 10);
    const subtotal = Math.round((total / 1.05) * 100) / 100;
    return {
      id: `demo-${Date.now()}-${i}`,
      number: 'CQ-' + String(startCounter + i + 1).padStart(4, '0'),
      createdAt: created,
      customer,
      email: '',
      phone: '+971500000000',
      service,
      size: 'Medium (2 BR)',
      cleaners: 2,
      addons: [],
      location,
      date: created,
      notes: '',
      lines: [{ label: service, amount: subtotal }],
      subtotal,
      discountPct: 0,
      discount: 0,
      vat: Math.round((total - subtotal) * 100) / 100,
      total,
      status: status[i],
    };
  });
}

// Ask AI buttons
document.addEventListener('click', (event) => {
  const btn = event.target.closest('.ask-btn');
  if (!btn) return;
  const out = document.querySelector('#askAnswer');
  if (out) out.textContent = btn.dataset.answer;
});
