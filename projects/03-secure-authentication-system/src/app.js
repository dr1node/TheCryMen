const crypto = require('node:crypto');
const path = require('node:path');
const argon2 = require('argon2');
const express = require('express');
const rateLimit = require('express-rate-limit').rateLimit;
const session = require('express-session');
const helmet = require('helmet');
const speakeasy = require('speakeasy');
const QRCode = require('qrcode');

const asyncRoute = (handler) => (req, res, next) => {
  Promise.resolve(handler(req, res, next)).catch(next);
};

function normalizeEmail(value) {
  if (typeof value !== 'string') {
    return null;
  }
  const email = value.trim().toLowerCase();
  if (
    email.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
  ) {
    return null;
  }
  return email;
}

function validatePassword(value) {
  if (
    typeof value !== 'string' ||
    Array.from(value).length < 12 ||
    Array.from(value).length > 128 ||
    Buffer.byteLength(value, 'utf8') > 1024
  ) {
    return false;
  }
  return true;
}

function validTotp(authenticator, secret, token) {
  if (typeof token !== 'string' || !/^\d{6}$/.test(token)) {
    return null;
  }
  const delta = authenticator.totp.verifyDelta({
    secret,
    encoding: 'base32',
    token,
    window: 1
  });
  if (!delta || !Number.isInteger(delta.delta)) {
    return null;
  }
  return Math.floor(Date.now() / 30000) + delta.delta;
}

function regenerateSession(req) {
  return new Promise((resolve, reject) => {
    req.session.regenerate((error) => {
      if (error) {
        reject(error);
      } else {
        resolve();
      }
    });
  });
}

function createApp(options) {
  const {
    repository,
    sessionStore,
    sessionSecret,
    mfaCrypto,
    production = false,
    registerLimiter = rateLimit({
      windowMs: 60 * 60 * 1000,
      max: 5,
      standardHeaders: true,
      legacyHeaders: false,
      message: { error: 'Too many registration attempts. Try again later.' }
    }),
    loginLimiter = rateLimit({
      windowMs: 15 * 60 * 1000,
      max: 10,
      standardHeaders: true,
      legacyHeaders: false,
      message: { error: 'Too many sign-in attempts. Try again later.' }
    }),
    mfaLimiter = rateLimit({
      windowMs: 15 * 60 * 1000,
      max: 10,
      standardHeaders: true,
      legacyHeaders: false,
      message: { error: 'Too many verification attempts. Try again later.' }
    })
  } = options;

  if (!repository || !sessionSecret || !mfaCrypto) {
    throw new Error('Repository, session secret, and MFA encryption are required');
  }

  const app = express();
  const sessionCookieName = production ? '__Host-thecrymen.sid' : 'thecrymen.sid';
  const dummyPasswordHash = argon2.hash(crypto.randomBytes(32).toString('base64url'), {
    type: argon2.argon2id
  });

  if (production) {
    app.set('trust proxy', 1);
  }
  app.disable('x-powered-by');
  app.use(helmet());
  app.use(express.json({ limit: '8kb', strict: true }));
  app.use(session({
    name: sessionCookieName,
    secret: sessionSecret,
    store: sessionStore,
    resave: false,
    saveUninitialized: false,
    rolling: true,
    cookie: {
      httpOnly: true,
      secure: production,
      sameSite: 'strict',
      path: '/',
      maxAge: 30 * 60 * 1000
    }
  }));
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  app.get('/api/csrf', (req, res) => {
    if (!req.session.csrfToken) {
      req.session.csrfToken = crypto.randomBytes(32).toString('base64url');
    }
    res.json({ csrfToken: req.session.csrfToken });
  });

  app.use('/api', (req, res, next) => {
    if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
      next();
      return;
    }
    if (!req.is('application/json')) {
      res.status(415).json({ error: 'Send requests as application/json' });
      return;
    }

    const expected = req.session.csrfToken;
    const provided = req.get('X-CSRF-Token');
    if (typeof expected !== 'string' || typeof provided !== 'string' || provided.length > 128) {
      res.status(403).json({ error: 'Invalid CSRF token' });
      return;
    }
    const expectedBytes = Buffer.from(expected);
    const providedBytes = Buffer.from(provided);
    if (expectedBytes.length !== providedBytes.length || !crypto.timingSafeEqual(expectedBytes, providedBytes)) {
      res.status(403).json({ error: 'Invalid CSRF token' });
      return;
    }
    next();
  });

  const requireUser = asyncRoute(async (req, res, next) => {
    if (!req.session.userId) {
      res.status(401).json({ error: 'Sign in required' });
      return;
    }
    const user = await repository.findById(req.session.userId);
    if (!user) {
      res.status(401).json({ error: 'Sign in required' });
      return;
    }
    req.user = user;
    next();
  });

  const requireFreshAuthentication = (req, res, next) => {
    const authenticatedAt = req.session.authenticatedAt;
    if (!authenticatedAt || Date.now() - authenticatedAt > 10 * 60 * 1000) {
      res.status(403).json({ error: 'Sign in again before changing MFA settings' });
      return;
    }
    next();
  };

  const requireRole = (role) => (req, res, next) => {
    if (!req.user || req.user.role !== role) {
      res.status(403).json({ error: 'Not authorized' });
      return;
    }
    next();
  };

  async function setAuthenticatedSession(req, user) {
    await regenerateSession(req);
    req.session.userId = user.id;
    req.session.authenticatedAt = Date.now();
    req.session.cookie.maxAge = 30 * 60 * 1000;
  }

  app.post('/api/auth/register', registerLimiter, asyncRoute(async (req, res) => {
    const email = normalizeEmail(req.body && req.body.email);
    const password = req.body && req.body.password;
    if (!email || !validatePassword(password)) {
      res.status(400).json({ error: 'Enter a valid email and a password of 12 to 128 characters' });
      return;
    }

    const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
    let user;
    try {
      user = await repository.createUser({ email, passwordHash });
    } catch (error) {
      if (error.code === '23505') {
        res.status(409).json({ error: 'An account with that email already exists' });
        return;
      }
      throw error;
    }

    await setAuthenticatedSession(req, user);
    res.status(201).json({ user: { id: user.id, email: user.email, role: user.role, mfaEnabled: user.mfaEnabled } });
  }));

  app.post('/api/auth/login', loginLimiter, asyncRoute(async (req, res) => {
    const email = normalizeEmail(req.body && req.body.email);
    const password = req.body && req.body.password;
    if (!email || typeof password !== 'string' || Buffer.byteLength(password, 'utf8') > 1024) {
      res.status(400).json({ error: 'Enter a valid email and password' });
      return;
    }

    const user = await repository.findByEmail(email);
    const passwordMatches = await argon2.verify(user ? user.passwordHash : await dummyPasswordHash, password);
    if (!user || !passwordMatches) {
      res.status(401).json({ error: 'Invalid email or password' });
      return;
    }

    if (user.mfaEnabled) {
      await regenerateSession(req);
      req.session.pendingMfaUserId = user.id;
      req.session.pendingMfaStartedAt = Date.now();
      req.session.cookie.maxAge = 5 * 60 * 1000;
      res.json({ mfaRequired: true });
      return;
    }

    await setAuthenticatedSession(req, user);
    res.json({ user: { id: user.id, email: user.email, role: user.role, mfaEnabled: user.mfaEnabled } });
  }));

  app.post('/api/auth/mfa/verify', mfaLimiter, asyncRoute(async (req, res) => {
    const userId = req.session.pendingMfaUserId;
    const startedAt = req.session.pendingMfaStartedAt;
    const token = req.body && req.body.token;
    if (!userId || !startedAt || Date.now() - startedAt > 5 * 60 * 1000) {
      res.status(401).json({ error: 'Sign-in challenge expired. Sign in again.' });
      return;
    }

    const user = await repository.findById(userId);
    if (!user || !user.mfaEnabled || !user.mfaSecretEncrypted) {
      res.status(401).json({ error: 'Invalid authentication code' });
      return;
    }
    const secret = mfaCrypto.decrypt(user.mfaSecretEncrypted);
    const counter = validTotp(speakeasy, secret, token);
    if (counter === null || !(await repository.consumeMfaCounter(user.id, counter))) {
      res.status(401).json({ error: 'Invalid authentication code' });
      return;
    }

    await setAuthenticatedSession(req, user);
    res.json({ user: { id: user.id, email: user.email, role: user.role, mfaEnabled: user.mfaEnabled } });
  }));

  app.post('/api/auth/logout', requireUser, asyncRoute(async (req, res) => {
    await new Promise((resolve, reject) => {
      req.session.destroy((error) => error ? reject(error) : resolve());
    });
    res.clearCookie(sessionCookieName, {
      httpOnly: true,
      secure: production,
      sameSite: 'strict',
      path: '/'
    });
    res.status(204).end();
  }));

  app.get('/api/me', requireUser, (req, res) => {
    res.json({ user: { id: req.user.id, email: req.user.email, role: req.user.role, mfaEnabled: req.user.mfaEnabled } });
  });

  app.post('/api/mfa/setup', requireUser, requireFreshAuthentication, asyncRoute(async (req, res) => {
    if (req.user.mfaEnabled) {
      res.status(409).json({ error: 'MFA is already enabled' });
      return;
    }
    const secret = speakeasy.generateSecret({
      length: 20,
      name: req.user.email,
      issuer: 'TheCryMen'
    });
    const saved = await repository.saveMfaSetup(req.user.id, mfaCrypto.encrypt(secret.base32));
    if (!saved) {
      res.status(409).json({ error: 'MFA settings changed. Refresh and try again.' });
      return;
    }
    const qrCode = await QRCode.toDataURL(secret.otpauth_url);
    res.json({ secret: secret.base32, qrCode });
  }));

  app.post('/api/mfa/confirm', mfaLimiter, requireUser, requireFreshAuthentication, asyncRoute(async (req, res) => {
    const user = await repository.findById(req.user.id);
    if (!user || !user.mfaSecretEncrypted || !user.mfaSetupExpiresAt || new Date(user.mfaSetupExpiresAt).getTime() <= Date.now()) {
      await repository.clearMfaSetup(req.user.id);
      res.status(400).json({ error: 'MFA setup expired. Start setup again.' });
      return;
    }
    const secret = mfaCrypto.decrypt(user.mfaSecretEncrypted);
    const counter = validTotp(speakeasy, secret, req.body && req.body.token);
    if (counter === null || !(await repository.enableMfa(user.id, counter))) {
      res.status(400).json({ error: 'Invalid code or expired setup. Try again.' });
      return;
    }
    res.json({ mfaEnabled: true });
  }));

  app.post('/api/mfa/disable', mfaLimiter, requireUser, requireFreshAuthentication, asyncRoute(async (req, res) => {
    const user = await repository.findById(req.user.id);
    if (!user || !user.mfaEnabled || !user.mfaSecretEncrypted) {
      res.status(400).json({ error: 'MFA is not enabled' });
      return;
    }
    const secret = mfaCrypto.decrypt(user.mfaSecretEncrypted);
    const counter = validTotp(speakeasy, secret, req.body && req.body.token);
    if (counter === null || !(await repository.consumeMfaCounter(user.id, counter))) {
      res.status(400).json({ error: 'Invalid authentication code' });
      return;
    }
    await repository.disableMfa(user.id);
    res.json({ mfaEnabled: false });
  }));

  app.get('/api/admin/summary', requireUser, requireRole('admin'), asyncRoute(async (req, res) => {
    res.json({ userCount: await repository.countUsers() });
  }));

  app.use('/api', (req, res) => {
    res.status(404).json({ error: 'API route not found' });
  });
  app.use(express.static(path.join(__dirname, '..', 'public'), { index: 'index.html' }));
  app.use((req, res) => {
    res.status(404).send('Not found');
  });
  app.use((error, req, res, next) => {
    if (res.headersSent) {
      next(error);
      return;
    }
    if (error.type === 'entity.too.large') {
      res.status(413).json({ error: 'Request body is too large' });
      return;
    }
    if (error.type === 'entity.parse.failed') {
      res.status(400).json({ error: 'Invalid JSON body' });
      return;
    }
    console.error(error);
    res.status(500).json({ error: 'An unexpected server error occurred' });
  });

  return app;
}

module.exports = { createApp, normalizeEmail, validatePassword };
