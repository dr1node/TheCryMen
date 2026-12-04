# 01 - Password Security Analyzer

A client-side educational tool that checks basic password characteristics, estimates a rough search-space value, and gives improvement suggestions.

## Features

- Live strength estimate and checklist for length, letter case, numbers, and symbols.
- Suggestions for improvement and a small built-in list of common password examples.
- Rough entropy estimate based on character classes, with adjustments for exact common examples, repeated units, and obvious sequences.
- Show/hide control for the password field.
- Responsive interface with keyboard focus styles and screen-reader status announcements.
- No backend, network requests, password storage, or logging. Analysis runs in the browser.

## Run locally

Open `index.html` in a modern browser. No build step or dependencies are required.

## Limitations and safety

The estimate is only a heuristic. It cannot reliably identify all dictionary words, personal information, reused passwords, or the process used to generate a password. It must not be interpreted as a standardized entropy measurement or guarantee of security. The built-in common-password list is small.

Do not enter a password that you currently use for a real account. Use a trusted password manager to create and store unique passwords.

Run the analyzer logic tests with `node --test` from this directory.
