# Contributing to TheCryMen

Welcome, newbie! Please read this first before coding.

## Rules for Newbies
1. Never push directly to `main`. Always create a new branch.
2. One branch = one feature / one project. Do not mix them.
3. One PR = one clear change. Do not submit 9 projects in one PR.
4. Always run `git pull origin main` before starting work.
5. Write clear commit messages, example: `feat: add password checker`
6. Never commit `.env`, `node_modules/`, passwords, or API keys.
7. All security testing must ONLY be done on our own projects / local lab. Testing on other people's websites is strictly forbidden.

## Branch Naming
- `feat/feature-name` -> for new features
- `fix/bug-name` -> for bug fixes
- `docs/doc-name` -> for documentation
- Example: `web_dev_rules` -> this branch is for rules

## Workflow
1. Create a GitHub Issue first
2. `git checkout -b feat/feature-name`
3. Do your work
4. `git add .`
5. `git commit -m "feat: ..."`
6. `git push -u origin feat/feature-name`
7. Open a Pull Request and wait for your partner to review
