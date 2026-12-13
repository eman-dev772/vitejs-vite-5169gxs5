import './insights.css'; // style.css se PEHLE, taake soft colours sahi lagein
import './style.css';
import './auth.css';
import { supabase } from './supabase.js';
import { loadAll, getStartSettings } from './data.js';
import { initSettings } from './settings.js';

// ==========================================
// START: pehle login, phir asli software (main.js)
// ==========================================

const app = document.querySelector('#app');

let appStarted = false;

function showLogin(message = '') {
  app.innerHTML = `
    <div class="auth-screen">
      <form class="auth-card" id="loginForm">
        <h1 class="auth-logo">Clean<span>Quote</span></h1>
        <p class="auth-sub">Apne account mein login karein</p>

        <label for="loginEmail">Email</label>
        <input id="loginEmail" type="email" autocomplete="username" required>

        <label for="loginPassword">Password</label>
        <input id="loginPassword" type="password" autocomplete="current-password" required>

        <p class="auth-error" id="authError"></p>

        <button type="submit" class="auth-btn" id="loginBtn">Log in</button>

        <p class="auth-note">Account nahi hai? Apne software provider se rabta karein.</p>
      </form>
    </div>
  `;

  const error = app.querySelector('#authError');
  const button = app.querySelector('#loginBtn');

  error.textContent = message;

  app.querySelector('#loginForm').addEventListener('submit', async (event) => {
    event.preventDefault();

    error.textContent = '';
    button.disabled = true;
    button.textContent = 'Logging in...';

    const { error: loginError } = await supabase.auth.signInWithPassword({
      email: app.querySelector('#loginEmail').value.trim(),
      password: app.querySelector('#loginPassword').value,
    });

    if (loginError) {
      error.textContent = 'Email ya password ghalat hai.';
      button.disabled = false;
      button.textContent = 'Log in';
      return;
    }

    enter();
  });
}

function showLoadError() {
  app.innerHTML = `
    <div class="auth-screen">
      <div class="auth-card">
        <h1 class="auth-logo">Clean<span>Quote</span></h1>
        <p class="auth-error">Data load nahi hua. Internet check karke dobara try karein.</p>
        <button type="button" class="auth-btn" id="retryBtn">Try again</button>
        <button type="button" class="auth-link" id="logoutBtn2">Log out</button>
      </div>
    </div>
  `;

  app.querySelector('#retryBtn').addEventListener('click', enter);

  app.querySelector('#logoutBtn2').addEventListener('click', async () => {
    await supabase.auth.signOut();
    showLogin();
  });
}

async function enter() {
  app.innerHTML =
    '<div class="auth-screen"><p class="auth-loading">Loading...</p></div>';

  const loaded = await loadAll();

  if (!loaded) {
    showLoadError();
    return;
  }

  initSettings(getStartSettings());

  appStarted = true;

  await import('./main.js');
}

supabase.auth.onAuthStateChange((event) => {
  if (event === 'SIGNED_OUT' && appStarted) location.reload();
});

(async function boot() {
  const { data } = await supabase.auth.getSession();

  if (data.session) {
    enter();
  } else {
    showLogin();
  }
})();
