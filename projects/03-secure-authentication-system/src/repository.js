const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

class UserRepository {
  constructor(pool) {
    this.pool = pool;
  }

  async migrate() {
    const migrationPath = path.join(__dirname, '..', 'migrations', '001_users.sql');
    const migration = await fs.readFile(migrationPath, 'utf8');
    await this.pool.query(migration);
  }

  async createUser({ email, passwordHash }) {
    const id = randomUUID();
    const { rows } = await this.pool.query(
      'INSERT INTO users (id, email, password_hash) VALUES ($1, $2, $3) RETURNING id, email, role, mfa_enabled AS "mfaEnabled"',
      [id, email, passwordHash]
    );
    return rows[0];
  }

  async findByEmail(email) {
    const { rows } = await this.pool.query(
      'SELECT id, email, password_hash AS "passwordHash", role, mfa_enabled AS "mfaEnabled", mfa_secret_encrypted AS "mfaSecretEncrypted", mfa_setup_expires_at AS "mfaSetupExpiresAt" FROM users WHERE email = $1',
      [email]
    );
    return rows[0] || null;
  }

  async findById(id) {
    const { rows } = await this.pool.query(
      'SELECT id, email, role, mfa_enabled AS "mfaEnabled", mfa_secret_encrypted AS "mfaSecretEncrypted", mfa_setup_expires_at AS "mfaSetupExpiresAt" FROM users WHERE id = $1',
      [id]
    );
    return rows[0] || null;
  }

  async saveMfaSetup(id, encryptedSecret) {
    const { rowCount } = await this.pool.query(
      `UPDATE users
       SET mfa_secret_encrypted = $2,
           mfa_setup_expires_at = NOW() + INTERVAL '10 minutes',
           mfa_last_counter = NULL
       WHERE id = $1 AND mfa_enabled = FALSE`,
      [id, encryptedSecret]
    );
    return rowCount === 1;
  }

  async enableMfa(id, counter) {
    const { rowCount } = await this.pool.query(
      `UPDATE users
       SET mfa_enabled = TRUE, mfa_setup_expires_at = NULL, mfa_last_counter = $2
       WHERE id = $1 AND mfa_enabled = FALSE
         AND mfa_secret_encrypted IS NOT NULL AND mfa_setup_expires_at > NOW()`,
      [id, counter]
    );
    return rowCount === 1;
  }

  async consumeMfaCounter(id, counter) {
    const { rowCount } = await this.pool.query(
      `UPDATE users
       SET mfa_last_counter = $2
       WHERE id = $1 AND mfa_enabled = TRUE
         AND (mfa_last_counter IS NULL OR mfa_last_counter < $2)`,
      [id, counter]
    );
    return rowCount === 1;
  }

  async clearMfaSetup(id) {
    await this.pool.query(
      `UPDATE users
       SET mfa_secret_encrypted = NULL, mfa_setup_expires_at = NULL, mfa_last_counter = NULL
       WHERE id = $1 AND mfa_enabled = FALSE`,
      [id]
    );
  }

  async disableMfa(id) {
    await this.pool.query(
      `UPDATE users
       SET mfa_enabled = FALSE, mfa_secret_encrypted = NULL,
           mfa_setup_expires_at = NULL, mfa_last_counter = NULL
       WHERE id = $1`,
      [id]
    );
  }

  async countUsers() {
    const { rows } = await this.pool.query('SELECT COUNT(*)::INTEGER AS count FROM users');
    return rows[0].count;
  }
}

module.exports = { UserRepository };
