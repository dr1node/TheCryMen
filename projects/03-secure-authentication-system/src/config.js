function required(name, env = process.env) {
  const value = env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

function loadConfig(env = process.env) {
  const nodeEnv = env.NODE_ENV || 'development';
  const port = Number(env.PORT || 3000);
  const host = env.HOST || '127.0.0.1';
  const sessionSecret = required('SESSION_SECRET', env);
  const mfaEncryptionKeyValue = required('MFA_ENCRYPTION_KEY', env);
  const mfaEncryptionKey = Buffer.from(mfaEncryptionKeyValue, 'base64');
  const databaseSsl = env.DATABASE_SSL === 'true';

  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('PORT must be an integer between 1 and 65535');
  }
  if (sessionSecret.length < 32) {
    throw new Error('SESSION_SECRET must contain at least 32 characters');
  }
  if (
    !/^[A-Za-z0-9+/]{43}=$/.test(mfaEncryptionKeyValue) ||
    mfaEncryptionKey.length !== 32 ||
    mfaEncryptionKey.toString('base64') !== mfaEncryptionKeyValue
  ) {
    throw new Error('MFA_ENCRYPTION_KEY must be a base64-encoded 32-byte key');
  }
  if (nodeEnv === 'production' && !databaseSsl) {
    throw new Error('DATABASE_SSL=true is required in production');
  }

  return {
    nodeEnv,
    port,
    host,
    databaseUrl: required('DATABASE_URL', env),
    databaseSsl,
    sessionSecret,
    mfaEncryptionKey,
    production: nodeEnv === 'production'
  };
}

module.exports = { loadConfig };
