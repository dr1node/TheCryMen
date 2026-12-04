const { randomUUID } = require('node:crypto');
const test = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const rateLimit = require('express-rate-limit').rateLimit;
const speakeasy = require('speakeasy');

const { createApp, normalizeEmail, validatePassword } = require('../src/app');
const { loadConfig } = require('../src/config');
const { createMfaCrypto } = require('../src/mfa');

const passThroughLimiter = (req, res, next) => next();
const mfaCrypto = createMfaCrypto(Buffer.alloc(32, 7));

class FakeUserRepository {
  constructor() {
    this.users = new Map();
  }

  async createUser({ email, passwordHash }) {
    if ([...this.users.values()].some((user) => user.email === email)) {
      const error = new Error('Duplicate email');
      error.code = '23505';
      throw error;
    }
    const user = {
      id: randomUUID(),
      email,
      passwordHash,
      role: 'user',
      mfaEnabled: false,
      mfaSecretEncrypted: null,
      mfaSetupExpiresAt: null,
      mfaLastCounter: null
    };
    this.users.set(user.id, user);
    return user;
  }

  async findByEmail(email) {
    return [...this.users.values()].find((user) => user.email === email) || null;
  }

  async findById(id) {
    return this.users.get(id) || null;
  }

  async saveMfaSetup(id, encryptedSecret) {
    const user = this.users.get(id);
    if (!user || user.mfaEnabled) {
      return false;
    }
    user.mfaSecretEncrypted = encryptedSecret;
    user.mfaSetupExpiresAt = new Date(Date.now() + 10 * 60 * 1000);
    user.mfaLastCounter = null;
    return true;
  }

  async enableMfa(id, counter) {
    const user = this.users.get(id);
    if (!user || user.mfaEnabled || user.mfaSetupExpiresAt.getTime() <= Date.now()) {
      return false;
    }
    user.mfaEnabled = true;
    user.mfaSetupExpiresAt = null;
    user.mfaLastCounter = counter;
    return true;
  }

  async consumeMfaCounter(id, counter) {
    const user = this.users.get(id);
    if (!user || !user.mfaEnabled || (user.mfaLastCounter !== null && user.mfaLastCounter >= counter)) {
      return false;
    }
    user.mfaLastCounter = counter;
    return true;
  }

  async clearMfaSetup(id) {
    const user = this.users.get(id);
    if (user && !user.mfaEnabled) {
      user.mfaSecretEncrypted = null;
      user.mfaSetupExpiresAt = null;
    }
  }

  async disableMfa(id) {
    const user = this.users.get(id);
    user.mfaEnabled = false;
    user.mfaSecretEncrypted = null;
    user.mfaSetupExpiresAt = null;
    user.mfaLastCounter = null;
  }

  async countUsers() {
    return this.users.size;
  }
}

function createTestApp(repository, options = {}) {
  return createApp({
    repository,
    sessionSecret: 'test-session-secret-with-more-than-32-characters',
    mfaCrypto,
    loginLimiter: options.loginLimiter || passThroughLimiter,
    registerLimiter: passThroughLimiter,
    mfaLimiter: passThroughLimiter
  });
}

async function postWithCsrf(agent, url, body) {
  const csrf = await agent.get('/api/csrf').expect(200);
  return agent
    .post(url)
    .set('X-CSRF-Token', csrf.body.csrfToken)
    .send(body);
}

test('normalizes email and enforces a bounded passphrase length', () => {
  assert.equal(normalizeEmail('  Example@Example.com '), 'example@example.com');
  assert.equal(normalizeEmail('not-an-email'), null);
  assert.equal(validatePassword('a-long-enough-test-passphrase'), true);
  assert.equal(validatePassword('short'), false);
  assert.equal(validatePassword('x'.repeat(129)), false);
});

test('requires valid secrets and TLS configuration for production', () => {
  const env = {
    NODE_ENV: 'development',
    DATABASE_URL: 'postgres://localhost/test',
    SESSION_SECRET: 'test-session-secret-with-more-than-32-characters',
    MFA_ENCRYPTION_KEY: Buffer.alloc(32, 8).toString('base64')
  };
  assert.equal(loadConfig(env).host, '127.0.0.1');
  assert.throws(() => loadConfig({ ...env, MFA_ENCRYPTION_KEY: 'not-a-key' }), /32-byte key/);
  assert.throws(() => loadConfig({ ...env, NODE_ENV: 'production' }), /DATABASE_SSL=true/);
});

test('encrypts MFA secrets and rejects modified ciphertext', () => {
  const encrypted = mfaCrypto.encrypt('JBSWY3DPEHPK3PXP');
  assert.notEqual(encrypted, 'JBSWY3DPEHPK3PXP');
  assert.equal(mfaCrypto.decrypt(encrypted), 'JBSWY3DPEHPK3PXP');
  const [iv, , ciphertext] = encrypted.split('.');
  const invalidTag = Buffer.alloc(16).toString('base64url');
  assert.throws(() => mfaCrypto.decrypt(`${iv}.${invalidTag}.${ciphertext}`));
});

test('registration, session protection, CSRF, role checks, and logout work', async () => {
  const repository = new FakeUserRepository();
  const agent = request.agent(createTestApp(repository));
  const initialCsrf = await agent.get('/api/csrf').expect(200);
  assert.match(initialCsrf.headers['cache-control'], /no-store/i);
  const oldSessionId = initialCsrf.headers['set-cookie'][0].match(/thecrymen\.sid=([^;]+)/)[1];

  await agent.post('/api/auth/register')
    .send({ email: 'person@example.invalid', password: 'a-long-enough-test-passphrase' })
    .expect(403);

  const registration = await agent.post('/api/auth/register')
    .set('X-CSRF-Token', initialCsrf.body.csrfToken)
    .send({ email: 'Person@Example.invalid', password: 'a-long-enough-test-passphrase' })
    .expect(201);
  assert.equal(registration.body.user.email, 'person@example.invalid');
  assert.equal(registration.body.user.role, 'user');
  assert.match(registration.headers['set-cookie'][0], /HttpOnly/i);
  assert.match(registration.headers['set-cookie'][0], /SameSite=Strict/i);
  const newSessionId = registration.headers['set-cookie'][0].match(/thecrymen\.sid=([^;]+)/)[1];
  assert.notEqual(newSessionId, oldSessionId);
  assert.equal((await agent.get('/api/me').expect(200)).body.user.email, 'person@example.invalid');
  await agent.get('/api/admin/summary').expect(403);
  const storedUser = await repository.findByEmail('person@example.invalid');
  assert.match(storedUser.passwordHash, /^\$argon2id\$/);
  assert.notEqual(storedUser.passwordHash, 'a-long-enough-test-passphrase');
  storedUser.role = 'admin';
  assert.equal((await agent.get('/api/admin/summary').expect(200)).body.userCount, 1);
  storedUser.role = 'user';
  await agent.get('/').expect(200);
  await agent.get('/app.js').expect(200);

  await postWithCsrf(agent, '/api/auth/register', {
    email: 'person@example.invalid',
    password: 'a-long-enough-test-passphrase'
  }).then((response) => assert.equal(response.status, 409));

  assert.equal((await postWithCsrf(agent, '/api/auth/logout', {})).status, 204);
  await agent.get('/api/me').expect(401);
  const loginCsrf = await agent.get('/api/csrf').expect(200);
  const beforeLoginId = loginCsrf.headers['set-cookie'][0].match(/thecrymen\.sid=([^;]+)/)[1];
  const login = await agent.post('/api/auth/login')
    .set('X-CSRF-Token', loginCsrf.body.csrfToken)
    .send({ email: 'person@example.invalid', password: 'a-long-enough-test-passphrase' })
    .expect(200);
  const afterLoginId = login.headers['set-cookie'][0].match(/thecrymen\.sid=([^;]+)/)[1];
  assert.notEqual(afterLoginId, beforeLoginId);
  await agent.get('/api/me').expect(200);
});

test('MFA setup, login challenge, and one-time counter checks work', async () => {
  const repository = new FakeUserRepository();
  const agent = request.agent(createTestApp(repository));
  await postWithCsrf(agent, '/api/auth/register', {
    email: 'mfa@example.invalid',
    password: 'another-long-test-passphrase'
  }).then((response) => assert.equal(response.status, 201));

  const setup = await postWithCsrf(agent, '/api/mfa/setup', {});
  assert.equal(setup.status, 200);
  assert.match(setup.body.qrCode, /^data:image\/png;base64,/);
  const setupToken = speakeasy.totp({ secret: setup.body.secret, encoding: 'base32' });
  assert.equal((await postWithCsrf(agent, '/api/mfa/confirm', { token: setupToken })).status, 200);
  await agent.get('/api/me').expect(200);

  const replay = await postWithCsrf(agent, '/api/mfa/disable', { token: setupToken });
  assert.equal(replay.status, 400);
  assert.match(replay.body.error, /Invalid authentication code/);

  assert.equal((await postWithCsrf(agent, '/api/auth/logout', {})).status, 204);
  const login = await postWithCsrf(agent, '/api/auth/login', {
    email: 'mfa@example.invalid',
    password: 'another-long-test-passphrase'
  });
  assert.equal(login.status, 200);
  assert.equal(login.body.mfaRequired, true);
  await agent.get('/api/me').expect(401);

  const nextCounter = Math.floor(Date.now() / 30000) + 1;
  const loginToken = speakeasy.totp({
    secret: setup.body.secret,
    encoding: 'base32',
    time: nextCounter * 30
  });
  const verified = await postWithCsrf(agent, '/api/auth/mfa/verify', { token: loginToken });
  assert.equal(verified.status, 200);
  assert.equal(verified.body.user.mfaEnabled, true);
  await agent.get('/api/me').expect(200);
});

test('login endpoint applies its configured rate limiter', async () => {
  const limiter = rateLimit({
    windowMs: 60 * 1000,
    max: 2,
    standardHeaders: true,
    legacyHeaders: false
  });
  const agent = request.agent(createTestApp(new FakeUserRepository(), { loginLimiter: limiter }));
  const csrf = await agent.get('/api/csrf').expect(200);
  for (let attempt = 0; attempt < 2; attempt += 1) {
    await agent.post('/api/auth/login')
      .set('X-CSRF-Token', csrf.body.csrfToken)
      .send({ email: 'invalid', password: 'x' })
      .expect(400);
  }
  await agent.post('/api/auth/login')
    .set('X-CSRF-Token', csrf.body.csrfToken)
    .send({ email: 'invalid', password: 'x' })
    .expect(429);
});
