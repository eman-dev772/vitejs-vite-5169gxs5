import { supabase } from './supabase.js';

// ==========================================
// DATABASE LAYER (Supabase)
// Har user ko sirf apna data milta hai (Row Level Security).
// ==========================================

let uid = null;

// Login ke baad ek dafa load hota hai, phir main.js yahin se shuru karta hai
let cache = { settings: {}, counter: 0, quotes: [] };

// Asal error screen par dikhane ke liye (debug)
function reportError(where, error) {
  const message = error?.message || String(error || 'unknown error');

  console.error(`${where}:`, error);

  const el = document.createElement('div');

  el.className = 'toast';
  el.style.bottom = '90px';
  el.style.maxWidth = '420px';
  el.textContent = `${where}: ${message}`;

  document.body.appendChild(el);

  setTimeout(() => el.classList.add('hide'), 7000);
  setTimeout(() => el.remove(), 7500);
}

async function fetchRemote() {
  try {
    const { data: auth, error: authError } = await supabase.auth.getUser();

    if (authError || !auth.user) {
      reportError('Login check', authError || 'user nahi mila');
      return null;
    }

    uid = auth.user.id;

    const [settingsRes, quotesRes] = await Promise.all([
      supabase.from('settings').select('data').eq('user_id', uid).maybeSingle(),
      supabase.from('quotes').select('data').eq('user_id', uid),
    ]);

    if (settingsRes.error) {
      reportError('Settings load', settingsRes.error);
      return null;
    }

    if (quotesRes.error) {
      reportError('Quotes load', quotesRes.error);
      return null;
    }

    const raw = settingsRes.data?.data || {};
    const { quoteCounter, ...settings } = raw;

    const quotes = (quotesRes.data || [])
      .map((row) => row.data)
      .filter((quote) => quote && typeof quote === 'object')
      .sort((a, b) =>
        String(a.number || '').localeCompare(String(b.number || ''))
      );

    return { settings, counter: Number(quoteCounter) || 0, quotes };
  } catch (error) {
    reportError('Load', error);
    return null;
  }
}

export async function loadAll() {
  const remote = await fetchRemote();

  if (!remote) return false;

  cache = remote;

  return true;
}

// Backup ke liye taza data
export function fetchAll() {
  return fetchRemote();
}

export const getStartSettings = () => cache.settings;
export const getStartCounter = () => cache.counter;
export const getStartQuotes = () => cache.quotes.map((quote) => ({ ...quote }));

async function writeSettingsRow() {
  const { error } = await supabase.from('settings').upsert({
    user_id: uid,
    data: { ...cache.settings, quoteCounter: cache.counter },
    updated_at: new Date().toISOString(),
  });

  if (error) {
    reportError('Settings save', error);
    return false;
  }

  return true;
}

export async function saveSettingsRemote(settings) {
  try {
    cache.settings = settings;
    return await writeSettingsRow();
  } catch (error) {
    reportError('Settings save', error);
    return false;
  }
}

export async function saveCounterRemote(counter) {
  try {
    cache.counter = counter;
    return await writeSettingsRow();
  } catch (error) {
    reportError('Counter save', error);
    return false;
  }
}

export async function upsertQuote(quote) {
  try {
    const { error } = await supabase
      .from('quotes')
      .upsert(
        { id: String(quote.id), user_id: uid, data: quote },
        { onConflict: 'user_id,id' }
      );

    if (error) {
      reportError('Quote save', error);
      return false;
    }

    return true;
  } catch (error) {
    reportError('Quote save', error);
    return false;
  }
}

export async function deleteQuoteRemote(id) {
  try {
    const { error } = await supabase
      .from('quotes')
      .delete()
      .eq('user_id', uid)
      .eq('id', String(id));

    if (error) {
      reportError('Quote delete', error);
      return false;
    }

    return true;
  } catch (error) {
    reportError('Quote delete', error);
    return false;
  }
}

// Backup restore: purane quotes hata kar backup wale daal deta hai
export async function replaceAllRemote({ settings, quotes, counter }) {
  try {
    if (!uid) return false;

    const removed = await supabase.from('quotes').delete().eq('user_id', uid);

    if (removed.error) {
      reportError('Restore (delete)', removed.error);
      return false;
    }

    const stamp = Date.now();

    const rows = quotes.map((quote, index) => {
      const id = String(quote.id || `imp-${stamp}-${index}`);

      return { id, user_id: uid, data: { ...quote, id } };
    });

    for (let i = 0; i < rows.length; i += 100) {
      const res = await supabase
        .from('quotes')
        .upsert(rows.slice(i, i + 100), { onConflict: 'user_id,id' });

      if (res.error) {
        reportError('Restore (quotes)', res.error);
        return false;
      }
    }

    cache.settings = settings;
    cache.counter = counter;

    return await writeSettingsRow();
  } catch (error) {
    reportError('Restore', error);
    return false;
  }
}

export async function signOut() {
  await supabase.auth.signOut();
}
