const input = document.getElementById('password');
const result = document.getElementById('analysis-message');
const strengthLabel = document.getElementById('strength-label');
const strengthMeter = document.getElementById('strength-meter');
const progressBar = document.querySelector('[role="progressbar"]');
const entropyLabel = document.getElementById('entropy-label');
const visibilityButton = document.getElementById('toggle-visibility');
const { analyzePassword } = window.PasswordAnalyzer;

function updateAnalysis() {
  const password = input.value;

  if (!password) {
    document.querySelectorAll('.checks li').forEach((check) => {
      check.dataset.passed = 'false';
    });
    strengthLabel.textContent = 'Not checked';
    strengthMeter.style.width = '0%';
    strengthMeter.dataset.level = '';
    progressBar.setAttribute('aria-valuenow', '0');
    progressBar.setAttribute('aria-valuetext', 'Not checked');
    entropyLabel.textContent = 'Rough estimate: —';
    result.textContent = 'Enter a password to see suggestions.';
    result.dataset.kind = '';
    return;
  }

  const analysis = analyzePassword(password);
  analysis.checks.forEach(({ id, passed }) => {
    document.getElementById(id).dataset.passed = String(passed);
  });

  strengthLabel.textContent = analysis.level;
  strengthMeter.style.width = `${(analysis.score / analysis.checks.length) * 100}%`;
  strengthMeter.dataset.level = analysis.level.toLowerCase();
  progressBar.setAttribute('aria-valuenow', String(analysis.score));
  progressBar.setAttribute('aria-valuetext', `${analysis.level}, strength score ${analysis.score} out of ${analysis.checks.length}`);
  entropyLabel.textContent = `Rough estimate: ~${analysis.entropyBits} bits`;

  if (analysis.suggestions.length) {
    result.textContent = analysis.suggestions.join(' ');
    result.dataset.kind = analysis.commonExample || analysis.predictablePattern ? 'warning' : '';
  } else {
    result.textContent = 'All basic checks passed. Use a unique password for every account.';
    result.dataset.kind = 'success';
  }
}

input.addEventListener('input', updateAnalysis);

visibilityButton.addEventListener('click', () => {
  const isVisible = input.type === 'text';
  input.type = isVisible ? 'password' : 'text';
  visibilityButton.textContent = isVisible ? 'Show' : 'Hide';
  visibilityButton.setAttribute('aria-pressed', String(!isVisible));
  visibilityButton.setAttribute('aria-label', `${isVisible ? 'Show' : 'Hide'} password`);
});
