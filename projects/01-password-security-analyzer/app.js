// TODO for newbie: implement password checking logic here
// Check: length, uppercase, number, symbol
// Never send password to any server! All checks must be client-side only.
const input = document.getElementById('password');
const result = document.getElementById('result');
input.addEventListener('input', () => {
  const pw = input.value;
  let score = 0;
  if (pw.length >= 8) score++;
  if (/[A-Z]/.test(pw)) score++;
  if (/[0-9]/.test(pw)) score++;
  if (/[^A-Za-z0-9]/.test(pw)) score++;
  result.textContent = "Strength: " + score + "/4 - Length: " + pw.length;
});
