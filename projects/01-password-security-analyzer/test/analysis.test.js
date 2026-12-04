const test = require('node:test');
const assert = require('node:assert/strict');

const { analyzePassword } = require('../analysis');

test('empty input has no score or entropy estimate', () => {
  const result = analyzePassword('');
  assert.equal(result.level, 'Not checked');
  assert.equal(result.entropyBits, null);
});

test('a known common example receives a low entropy estimate', () => {
  const result = analyzePassword('Password123!');
  assert.equal(result.commonExample, true);
  assert.equal(result.level, 'Weak');
  assert.ok(result.entropyBits < 5);
});

test('repeated characters and obvious sequences are penalized', () => {
  const repeated = analyzePassword('aaaaaaaaaaaa');
  const sequence = analyzePassword('abcdefghijk');
  assert.equal(repeated.level, 'Weak');
  assert.equal(sequence.level, 'Weak');
  assert.ok(repeated.entropyBits < 10);
  assert.ok(sequence.entropyBits < 20);
  assert.ok(repeated.suggestions.some((suggestion) => /repeated characters/.test(suggestion)));
});

test('a varied phrase receives the character-set estimate and all checklist results', () => {
  const result = analyzePassword('BungaPagi2026!');
  assert.equal(result.level, 'Strong');
  assert.equal(result.checks.length, 5);
  assert.ok(result.entropyBits > 50);
});

test('rejects non-string input', () => {
  assert.throws(() => analyzePassword(null), /must be a string/);
});
