# 02 - Phishing Awareness Simulator

A browser-only quiz for practicing how to recognize common warning signs in fictional messages.

## Features

- Four fictional email scenarios with suspicious and likely legitimate examples.
- Answer feedback, progress indicator, and restart option.
- Local learning dashboard with attempt count, best/latest score, and last completion date.
- Short reminders for independently verifying unexpected requests.
- Responsive layout with keyboard-operable controls and screen-reader status announcements.
- No email sending, active links, accounts, personal-data collection, or network requests.
- Completed quiz scores and dates persist in this browser only and can be cleared from the dashboard.

## Run locally

Open `index.html` in a modern browser. No build step or dependencies are required.

## Safety and limitations

All senders use reserved `.invalid` example domains; message text is static and contains no active destinations. The quiz is for awareness practice only. A message classified as likely legitimate is not proven safe—verify unexpected requests through a contact method or site you already trust.

Only aggregate quiz scores and completion dates are saved in local browser storage; answers, email addresses, and other personal data are not stored or transmitted. Clear saved progress from the dashboard, or remove this site's local storage in browser settings. If browser storage is unavailable or malformed, the page displays a warning rather than silently claiming that progress was saved.

Run the quiz progress tests with `node --test` from this directory.
