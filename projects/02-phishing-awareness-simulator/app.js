const scenarios = [
  {
    sender: 'account-alerts@example.invalid',
    subject: 'Action required: mailbox access',
    body: 'Your mailbox will be suspended today. Confirm your account details immediately to keep access.',
    answer: 'suspicious',
    feedback: 'The message uses urgency, threatens account loss, and asks for account details. Do not reply; verify through your known IT support channel.'
  },
  {
    sender: 'team-updates@thecrymen.example.invalid',
    subject: 'Weekly planning notes',
    body: 'The notes from this morning’s planning session are available in the team’s usual workspace. Please check them when convenient.',
    answer: 'likely-legitimate',
    feedback: 'This refers to expected team context, has no credential or payment request, and creates no urgency. That is a more typical notice, but unexpected messages should still be verified independently.'
  },
  {
    sender: 'payroll@example.invalid',
    subject: 'Review your payment details',
    body: 'A change to your direct deposit is pending. Reply with your account password to prevent a delay.',
    answer: 'suspicious',
    feedback: 'A request for a password by email is a major warning sign, especially with a threat of delay. Never send credentials in a reply; contact payroll using a known channel.'
  },
  {
    sender: 'service-desk@example.invalid',
    subject: 'Scheduled maintenance notice',
    body: 'The internal service will be unavailable Saturday from 02:00 to 03:00. No action is needed; updates will appear in the usual company status page.',
    answer: 'likely-legitimate',
    feedback: 'The notice gives specific information and does not ask you to disclose information or take urgent action. Still, verify unexpected service notices using a source you already trust.'
  }
];

const quiz = document.getElementById('quiz');
const summary = document.getElementById('summary');
const questionCount = document.getElementById('question-count');
const scoreCount = document.getElementById('score-count');
const progressBar = document.querySelector('[role="progressbar"]');
const progressFill = document.getElementById('progress-bar');
const sender = document.getElementById('email-sender');
const subject = document.getElementById('email-subject');
const body = document.getElementById('email-body');
const choices = Array.from(document.querySelectorAll('.choice'));
const checkButton = document.getElementById('check-answer');
const feedback = document.getElementById('feedback');
const nextButton = document.getElementById('next-question');
const finalScore = document.getElementById('final-score');
const restartButton = document.getElementById('restart');
const dashboardAttempts = document.getElementById('dashboard-attempts');
const dashboardBest = document.getElementById('dashboard-best');
const dashboardLatest = document.getElementById('dashboard-latest');
const dashboardLast = document.getElementById('dashboard-last');
const storageStatus = document.getElementById('storage-status');
const clearProgressButton = document.getElementById('clear-progress');

let currentIndex = 0;
let score = 0;
let selectedAnswer = '';
const storageKey = 'thecrymen.phishing-awareness.progress.v1';
let progress = { version: 1, attempts: 0, bestScore: 0, lastScore: null, lastCompletedAt: null };
let storageAvailable = true;

function isValidProgress(value) {
  return value &&
    value.version === 1 &&
    Number.isSafeInteger(value.attempts) &&
    value.attempts >= 0 &&
    Number.isInteger(value.bestScore) &&
    value.bestScore >= 0 &&
    value.bestScore <= scenarios.length &&
    (value.lastScore === null || (Number.isInteger(value.lastScore) && value.lastScore >= 0 && value.lastScore <= scenarios.length)) &&
    (value.lastCompletedAt === null || (typeof value.lastCompletedAt === 'string' && !Number.isNaN(Date.parse(value.lastCompletedAt)))) &&
    ((value.attempts === 0 && value.lastScore === null && value.lastCompletedAt === null) ||
      (value.attempts > 0 && value.lastScore !== null && value.lastCompletedAt !== null));
}

function setStorageStatus(message, kind = '') {
  storageStatus.textContent = message;
  storageStatus.dataset.kind = kind;
}

function renderDashboard() {
  dashboardAttempts.textContent = String(progress.attempts);
  dashboardBest.textContent = progress.attempts ? `${progress.bestScore}/${scenarios.length}` : '—';
  dashboardLatest.textContent = progress.lastScore === null ? '—' : `${progress.lastScore}/${scenarios.length}`;
  dashboardLast.textContent = progress.lastCompletedAt
    ? new Date(progress.lastCompletedAt).toLocaleString()
    : '—';
}

function loadProgress() {
  try {
    const stored = window.localStorage.getItem(storageKey);
    if (stored === null) {
      setStorageStatus('No saved attempts yet. Completed scores stay on this device.');
      return;
    }
    let parsed;
    try {
      parsed = JSON.parse(stored);
    } catch (error) {
      storageAvailable = false;
      setStorageStatus('Saved progress is unreadable. Clear it before saving new progress.', 'warning');
      return;
    }
    if (!isValidProgress(parsed)) {
      storageAvailable = false;
      setStorageStatus('Saved progress has an invalid format. Clear it before saving new progress.', 'warning');
      return;
    }
    progress = {
      version: parsed.version,
      attempts: parsed.attempts,
      bestScore: parsed.bestScore,
      lastScore: parsed.lastScore,
      lastCompletedAt: parsed.lastCompletedAt
    };
    setStorageStatus('Progress is stored only in this browser; it is not sent anywhere.');
  } catch (error) {
    storageAvailable = false;
    setStorageStatus('Browser storage is unavailable. Quiz progress cannot persist after this page closes.', 'warning');
  }
}

function recordCompletion() {
  const completedAt = new Date().toISOString();
  progress = {
    version: 1,
    attempts: progress.attempts + 1,
    bestScore: Math.max(progress.bestScore, score),
    lastScore: score,
    lastCompletedAt: completedAt
  };
  if (storageAvailable) {
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(progress));
      setStorageStatus('Progress saved only in this browser; it is not sent anywhere.');
    } catch (error) {
      storageAvailable = false;
      setStorageStatus('The browser could not save progress. This attempt is visible until the page closes.', 'warning');
    }
  }
  renderDashboard();
}

function renderScenario() {
  const scenario = scenarios[currentIndex];
  questionCount.textContent = `Scenario ${currentIndex + 1} of ${scenarios.length}`;
  scoreCount.textContent = `Score: ${score}`;
  sender.textContent = scenario.sender;
  subject.textContent = scenario.subject;
  body.textContent = scenario.body;
  feedback.textContent = '';
  feedback.dataset.correct = '';
  selectedAnswer = '';
  choices.forEach((choice) => {
    choice.disabled = false;
    choice.setAttribute('aria-pressed', 'false');
  });
  checkButton.disabled = true;
  checkButton.hidden = false;
  nextButton.hidden = true;
  progressBar.setAttribute('aria-valuenow', String(currentIndex));
  progressFill.style.width = `${(currentIndex / scenarios.length) * 100}%`;
}

function showSummary() {
  recordCompletion();
  quiz.hidden = true;
  summary.hidden = false;
  finalScore.textContent = `You identified ${score} of ${scenarios.length} scenarios correctly.`;
}

choices.forEach((choice) => {
  choice.addEventListener('click', () => {
    selectedAnswer = choice.dataset.answer;
    choices.forEach((option) => {
      option.setAttribute('aria-pressed', String(option === choice));
    });
    checkButton.disabled = false;
  });
});

checkButton.addEventListener('click', () => {
  if (!selectedAnswer) {
    return;
  }

  const scenario = scenarios[currentIndex];
  const isCorrect = selectedAnswer === scenario.answer;
  if (isCorrect) {
    score += 1;
  }

  scoreCount.textContent = `Score: ${score}`;
  feedback.textContent = `${isCorrect ? 'Correct.' : `Not quite. This message is ${scenario.answer === 'suspicious' ? 'suspicious' : 'likely legitimate'}.`} ${scenario.feedback}`;
  feedback.dataset.correct = String(isCorrect);
  choices.forEach((choice) => {
    choice.disabled = true;
  });
  checkButton.hidden = true;
  nextButton.hidden = false;
  progressBar.setAttribute('aria-valuenow', String(currentIndex + 1));
  progressFill.style.width = `${((currentIndex + 1) / scenarios.length) * 100}%`;
  nextButton.textContent = currentIndex === scenarios.length - 1 ? 'View results' : 'Next scenario';
});

nextButton.addEventListener('click', () => {
  currentIndex += 1;
  if (currentIndex === scenarios.length) {
    showSummary();
    return;
  }
  renderScenario();
});

restartButton.addEventListener('click', () => {
  currentIndex = 0;
  score = 0;
  summary.hidden = true;
  quiz.hidden = false;
  renderScenario();
});

clearProgressButton.addEventListener('click', () => {
  try {
    window.localStorage.removeItem(storageKey);
    progress = { version: 1, attempts: 0, bestScore: 0, lastScore: null, lastCompletedAt: null };
    storageAvailable = true;
    setStorageStatus('Saved local progress has been cleared.');
    renderDashboard();
  } catch (error) {
    storageAvailable = false;
    setStorageStatus('The browser could not clear saved progress. Try clearing site data in browser settings.', 'warning');
  }
});

loadProgress();
renderDashboard();
renderScenario();
