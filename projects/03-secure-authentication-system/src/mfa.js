const crypto = require('node:crypto');

function createMfaCrypto(key) {
  if (!Buffer.isBuffer(key) || key.length !== 32) {
    throw new Error('MFA encryption requires a 32-byte key');
  }

  function encrypt(plaintext) {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return [iv, tag, ciphertext].map((part) => part.toString('base64url')).join('.');
  }

  function decrypt(value) {
    const parts = value.split('.');
    if (parts.length !== 3) {
      throw new Error('Invalid encrypted MFA secret format');
    }

    const [iv, tag, ciphertext] = parts.map((part) => Buffer.from(part, 'base64url'));
    if (iv.length !== 12 || tag.length !== 16) {
      throw new Error('Invalid encrypted MFA secret format');
    }
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
  }

  return { encrypt, decrypt };
}

module.exports = { createMfaCrypto };
