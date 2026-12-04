(function attachAnalyzer(root, factory) {
  const analyzer = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = analyzer;
  } else {
    root.PasswordAnalyzer = analyzer;
  }
}(typeof globalThis === 'undefined' ? this : globalThis, function createAnalyzer() {
  const checks = [
    { id: 'check-length-8', test: (password, length) => length >= 8 },
    { id: 'check-length-12', test: (password, length) => length >= 12 },
    { id: 'check-mixed-case', test: (password) => /[a-z]/.test(password) && /[A-Z]/.test(password) },
    { id: 'check-number', test: (password) => /[0-9]/.test(password) },
    { id: 'check-symbol', test: (password) => /[^\p{L}\p{N}\s]/u.test(password) }
  ];

  const commonPasswordExamples = new Set([
    '123456',
    '12345678',
    'abc123',
    'admin',
    'iloveyou',
    'letmein',
    'password',
    'password123',
    'qwerty',
    'qwerty123',
    'welcome'
  ]);

  const sequences = [
    'abcdefghijklmnopqrstuvwxyz',
    '0123456789',
    'qwertyuiop',
    'asdfghjkl',
    'zxcvbnm'
  ];

  function getCharacterPool(password) {
    let pool = 0;
    if (/[a-z]/.test(password)) pool += 26;
    if (/[A-Z]/.test(password)) pool += 26;
    if (/[0-9]/.test(password)) pool += 10;
    if (/[^\p{L}\p{N}\s]/u.test(password)) pool += 33;
    if (/\s/.test(password)) pool += 1;
    if (Array.from(password).some((character) => character.codePointAt(0) > 127)) pool += 100;
    return pool;
  }

  function getRepeatedUnit(password) {
    const characters = Array.from(password);
    for (let size = 1; size <= Math.floor(characters.length / 2); size += 1) {
      if (characters.length % size === 0) {
        const unit = characters.slice(0, size).join('');
        const repeats = characters.length / size;
        if (unit.repeat(repeats) === password) {
          return { size, repeats };
        }
      }
    }
    return null;
  }

  function getLongestSequence(password) {
    const value = password.toLowerCase();
    let longest = 0;
    for (const sequence of sequences) {
      for (const candidate of [sequence, Array.from(sequence).reverse().join('')]) {
        for (let start = 0; start <= candidate.length - 4; start += 1) {
          for (let end = start + 4; end <= candidate.length; end += 1) {
            const fragment = candidate.slice(start, end);
            if (value.includes(fragment)) {
              longest = Math.max(longest, fragment.length);
            }
          }
        }
      }
    }
    return longest;
  }

  function analyzePassword(password) {
    if (typeof password !== 'string') {
      throw new TypeError('Password must be a string');
    }
    if (!password) {
      return {
        checks: checks.map(({ id }) => ({ id, passed: false })),
        score: 0,
        level: 'Not checked',
        commonExample: false,
        entropyBits: null,
        suggestions: []
      };
    }

    const length = Array.from(password).length;
    const checkResults = checks.map(({ id, test }) => ({ id, passed: test(password, length) }));
    const passedChecks = checkResults.filter(({ passed }) => passed).length;
    const normalized = password.toLowerCase().replace(/[^a-z0-9]/g, '');
    const commonExample = commonPasswordExamples.has(normalized);
    const pool = getCharacterPool(password);
    const rawBits = length * Math.log2(Math.max(pool, 1));
    const repeatedUnit = getRepeatedUnit(password);
    const sequenceLength = getLongestSequence(password);
    const predictablePattern = Boolean(repeatedUnit || (sequenceLength >= 4 && sequenceLength >= length / 2));
    const score = commonExample || predictablePattern ? Math.min(passedChecks, 1) : passedChecks;
    const level = score <= 1 ? 'Weak' : score <= 3 ? 'Fair' : 'Strong';
    let entropyBits = rawBits;

    if (commonExample) {
      entropyBits = Math.min(entropyBits, Math.log2(10));
    } else if (repeatedUnit) {
      const repeatedPatternBits = repeatedUnit.size * Math.log2(Math.max(pool, 1)) + Math.log2(repeatedUnit.repeats);
      entropyBits = Math.min(entropyBits, repeatedPatternBits);
    } else if (predictablePattern) {
      entropyBits = Math.min(entropyBits, Math.log2(100 * sequenceLength));
    }

    const suggestions = [];
    if (commonExample) {
      suggestions.push('This matches a common example password. Choose something less predictable.');
    }
    if (length < 12) {
      suggestions.push('Aim for at least 12 characters.');
    }
    if (!/[a-z]/.test(password) || !/[A-Z]/.test(password)) {
      suggestions.push('Use a mix of uppercase and lowercase letters.');
    }
    if (!/[0-9]/.test(password)) {
      suggestions.push('Add a number.');
    }
    if (!/[^\p{L}\p{N}\s]/u.test(password)) {
      suggestions.push('Add a symbol.');
    }
    if (predictablePattern) {
      suggestions.push('Avoid repeated characters or predictable sequences.');
    }

    return {
      checks: checkResults,
      score,
      level,
      commonExample,
      predictablePattern,
      entropyBits: Math.round(entropyBits * 10) / 10,
      suggestions
    };
  }

  return { analyzePassword };
}));
