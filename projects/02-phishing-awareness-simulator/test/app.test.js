const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const assert = require('node:assert/strict');

const appSource = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');

class FakeStorage {
  constructor(values = new Map(), shouldFail = false) {
    this.values = values;
    this.shouldFail = shouldFail;
  }

  getItem(key) {
    if (this.shouldFail) throw new Error('Storage disabled');
    return this.values.has(key) ? this.values.get(key) : null;
  }

  setItem(key, value) {
    if (this.shouldFail) throw new Error('Storage disabled');
    this.values.set(key, value);
  }

  removeItem(key) {
    if (this.shouldFail) throw new Error('Storage disabled');
    this.values.delete(key);
  }
}

function createSimulator(storage) {
  const ids = [
    'quiz', 'summary', 'question-count', 'score-count', 'progress-bar',
    'email-sender', 'email-subject', 'email-body', 'check-answer',
    'feedback', 'next-question', 'final-score', 'restart',
    'dashboard-attempts', 'dashboard-best', 'dashboard-latest',
    'dashboard-last', 'storage-status', 'clear-progress'
  ];
  const nodes = Object.fromEntries(ids.map((id) => [id, {
    textContent: '',
    hidden: ['summary', 'next-question'].includes(id),
    disabled: id === 'check-answer',
    dataset: {},
    attrs: {},
    style: {},
    listeners: {},
    addEventListener(name, handler) {
      this.listeners[name] = handler;
    },
    setAttribute(name, value) {
      this.attrs[name] = value;
    }
  }]));
  const choices = ['suspicious', 'likely-legitimate'].map((answer) => ({
    dataset: { answer },
    disabled: false,
    attrs: {},
    listeners: {},
    addEventListener(name, handler) {
      this.listeners[name] = handler;
    },
    setAttribute(name, value) {
      this.attrs[name] = value;
    }
  }));
  const progress = { attrs: {}, setAttribute(name, value) { this.attrs[name] = value; } };
  const document = {
    getElementById(id) { return nodes[id]; },
    querySelector(selector) { return selector === '#progress-bar' ? nodes['progress-bar'] : progress; },
    querySelectorAll() { return choices; }
  };
  vm.runInNewContext(appSource, { document, window: { localStorage: storage } });
  return { nodes, choices };
}

function completeQuiz(simulator, answers = ['suspicious', 'likely-legitimate', 'suspicious', 'likely-legitimate']) {
  for (const answer of answers) {
    const choice = simulator.choices.find((item) => item.dataset.answer === answer);
    choice.listeners.click();
    simulator.nodes['check-answer'].listeners.click();
    simulator.nodes['next-question'].listeners.click();
  }
}

test('completed attempts persist only aggregate scores and reload into the dashboard', () => {
  const values = new Map();
  const storage = new FakeStorage(values);
  const simulator = createSimulator(storage);
  assert.equal(simulator.nodes['dashboard-attempts'].textContent, '0');
  completeQuiz(simulator);
  assert.equal(simulator.nodes['dashboard-attempts'].textContent, '1');
  assert.equal(simulator.nodes['dashboard-best'].textContent, '4/4');
  assert.equal(simulator.nodes['dashboard-latest'].textContent, '4/4');
  assert.equal(simulator.nodes.quiz.hidden, true);

  const saved = JSON.parse(values.get('thecrymen.phishing-awareness.progress.v1'));
  assert.deepEqual(Object.keys(saved).sort(), ['attempts', 'bestScore', 'lastCompletedAt', 'lastScore', 'version']);
  assert.equal(saved.attempts, 1);
  assert.equal(saved.lastScore, 4);

  const reloaded = createSimulator(storage);
  assert.equal(reloaded.nodes['dashboard-attempts'].textContent, '1');
  assert.equal(reloaded.nodes['dashboard-best'].textContent, '4/4');
});

test('corrupt saved progress is surfaced and only replaced after the user clears it', () => {
  const key = 'thecrymen.phishing-awareness.progress.v1';
  const values = new Map([[key, '{broken']]);
  const simulator = createSimulator(new FakeStorage(values));
  assert.match(simulator.nodes['storage-status'].textContent, /unreadable/i);
  completeQuiz(simulator);
  assert.equal(values.get(key), '{broken');
  simulator.nodes['clear-progress'].listeners.click();
  assert.equal(values.has(key), false);
  assert.equal(simulator.nodes['dashboard-attempts'].textContent, '0');
  assert.match(simulator.nodes['storage-status'].textContent, /cleared/i);
});

test('unavailable browser storage is reported instead of claiming progress was saved', () => {
  const simulator = createSimulator(new FakeStorage(new Map(), true));
  assert.match(simulator.nodes['storage-status'].textContent, /storage is unavailable/i);
  completeQuiz(simulator);
  assert.equal(simulator.nodes['dashboard-attempts'].textContent, '1');
  assert.match(simulator.nodes['storage-status'].textContent, /cannot persist/i);
});
