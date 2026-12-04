const announcement = document.getElementById('announcement');
const authPanel = document.getElementById('auth-panel');
const loginForm = document.getElementById('login-form');
const registerForm = document.getElementById('register-form');
const mfaChallenge = document.getElementById('mfa-challenge');
const dashboard = document.getElementById('dashboard');
const mfaSetup = document.getElementById('mfa-setup');
const setupMfaButton = document.getElementById('setup-mfa');
const mfaConfirmForm = document.getElementById('mfa-confirm-form');
const mfaDisableForm = document.getElementById('mfa-disable-form');
const adminPanel = document.getElementById('admin-panel');

class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

async function request(url, options = {}) {
  const method = options.method || 'GET';
  const headers = {};
  let body;

  if (method !== 'GET' && method !== 'HEAD') {
    const csrfResponse = await fetch('/api/csrf', { cache: 'no-store' });
    const csrfData = await csrfResponse.json();
    if (!csrfResponse.ok) {
      throw new ApiError(csrfData.error || 'Could not start a secure request', csrfResponse.status);
    }
    headers['Content-Type'] = 'application/json';
    headers['X-CSRF-Token'] = csrfData.csrfToken;
    body = JSON.stringify(options.body || {});
  }

  const response = await fetch(url, {
    method,
    headers,
    body,
    cache: 'no-store',
    credentials: 'same-origin'
  });
  if (response.status === 204) {
    return null;
  }
  const data = await response.json();
  if (!response.ok) {
    throw new ApiError(data.error || 'Request failed', response.status);
  }
  return data;
}

function showMessage(message) {
  announcement.textContent = message;
}

function showAuth() {
  authPanel.hidden = false;
  mfaChallenge.hidden = true;
  dashboard.hidden = true;
}

async function showDashboard(user) {
  authPanel.hidden = true;
  mfaChallenge.hidden = true;
  dashboard.hidden = false;
  document.getElementById('profile-email').textContent = user.email;
  document.getElementById('profile-role').textContent = user.role;
  document.getElementById('profile-mfa').textContent = user.mfaEnabled ? 'Enabled' : 'Not enabled';
  document.getElementById('mfa-status').textContent = user.mfaEnabled
    ? 'MFA is enabled for this account.'
    : 'MFA is optional. Set it up while your sign-in is recent.';
  setupMfaButton.hidden = user.mfaEnabled;
  mfaDisableForm.hidden = !user.mfaEnabled;
  mfaSetup.hidden = true;
  mfaConfirmForm.hidden = true;
  adminPanel.hidden = user.role !== 'admin';
  if (user.role === 'admin') {
    const summary = await request('/api/admin/summary');
    document.getElementById('admin-summary').textContent = `Registered accounts: ${summary.userCount}`;
  }
}

document.querySelectorAll('.tab').forEach((tab) => {
  tab.addEventListener('click', () => {
    const isLogin = tab.dataset.view === 'login';
    loginForm.hidden = !isLogin;
    registerForm.hidden = isLogin;
    document.querySelectorAll('.tab').forEach((item) => {
      item.setAttribute('aria-pressed', String(item === tab));
    });
    showMessage('');
  });
});

registerForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = new FormData(registerForm);
  try {
    const result = await request('/api/auth/register', {
      method: 'POST',
      body: { email: form.get('email'), password: form.get('password') }
    });
    registerForm.reset();
    await showDashboard(result.user);
    showMessage('Account created. You are signed in.');
  } catch (error) {
    showMessage(error.message);
  }
});

loginForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = new FormData(loginForm);
  try {
    const result = await request('/api/auth/login', {
      method: 'POST',
      body: { email: form.get('email'), password: form.get('password') }
    });
    loginForm.reset();
    if (result.mfaRequired) {
      authPanel.hidden = true;
      mfaChallenge.hidden = false;
      showMessage('Enter your authenticator code to finish signing in.');
      return;
    }
    await showDashboard(result.user);
    showMessage('Signed in.');
  } catch (error) {
    showMessage(error.message);
  }
});

document.getElementById('mfa-login-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  try {
    const result = await request('/api/auth/mfa/verify', {
      method: 'POST',
      body: { token: form.get('token') }
    });
    event.currentTarget.reset();
    await showDashboard(result.user);
    showMessage('Signed in with MFA.');
  } catch (error) {
    showMessage(error.message);
  }
});

setupMfaButton.addEventListener('click', async () => {
  try {
    const setup = await request('/api/mfa/setup', { method: 'POST' });
    document.getElementById('mfa-qr').src = setup.qrCode;
    document.getElementById('mfa-secret').textContent = setup.secret;
    mfaSetup.hidden = false;
    setupMfaButton.hidden = true;
    mfaConfirmForm.hidden = false;
    showMessage('Scan the QR code, then confirm with a current code.');
  } catch (error) {
    showMessage(error.message);
  }
});

mfaConfirmForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = new FormData(mfaConfirmForm);
  try {
    await request('/api/mfa/confirm', {
      method: 'POST',
      body: { token: form.get('token') }
    });
    mfaConfirmForm.reset();
    const profile = await request('/api/me');
    await showDashboard(profile.user);
    showMessage('MFA is enabled.');
  } catch (error) {
    showMessage(error.message);
  }
});

mfaDisableForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = new FormData(mfaDisableForm);
  try {
    await request('/api/mfa/disable', {
      method: 'POST',
      body: { token: form.get('token') }
    });
    mfaDisableForm.reset();
    const profile = await request('/api/me');
    await showDashboard(profile.user);
    showMessage('MFA is disabled.');
  } catch (error) {
    showMessage(error.message);
  }
});

document.getElementById('logout').addEventListener('click', async () => {
  try {
    await request('/api/auth/logout', { method: 'POST' });
    showAuth();
    showMessage('Signed out.');
  } catch (error) {
    showMessage(error.message);
  }
});

(async function initialize() {
  try {
    const result = await request('/api/me');
    await showDashboard(result.user);
  } catch (error) {
    if (error.status !== 401) {
      showMessage(error.message);
    }
  }
})();
