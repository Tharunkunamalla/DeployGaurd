# Code0 activity log

Use the [VS Code extension](https://marketplace.visualstudio.com/items?itemName=frigga.code0). No sessions have been recorded. Copy the template for 3–5 real activities. Redact secrets.

## Suggested reviews in VS Code

These are starting questions for future sessions. Record the exact wording and results separately below. Use only source and test files. Exclude .env, private logs, account data and webhook secrets.

| Open these files | Question to investigate | Independent check |
| --- | --- | --- |
| server/src/services/engine.js and server/tests/api.test.js | What happens if a monitor is paused while its check is still running? Which write could leave a stale status? | Run the scheduling test and inspect the history count after pause. |
| server/src/services/probe.js and server/tests/probe.test.js | How does a public DNS response containing one private address affect validation? Which cases are missing from the tests? | Run the probe tests and check the mixed-answer case before accepting changes. |
| server/src/github.js and server/src/models/events.js | How do delivery IDs, fingerprints and event keys interact when GitHub retries an event? | Run the signed delivery test and compare the number of stored deployments and alerts. |
| server/src/services/analytics.js and client/src/dashboard.jsx | How does the recent-check list prevent another account's monitor name from appearing? | Inspect the owner filter and verify the other user's dashboard is empty in the API test. |

Run `npm test -w server` for backend verification or `npm test -w client` for the dashboard. Record the actual command and output for your checkout, including failures. If no change is appropriate, explain why.

## Activity template

- Development task and commit
- Problem encountered
- Exact prompt submitted to Code0
- Code0 suggestion
- Changes accepted
- Changes rejected or modified and why
- Independent verification
- Tests performed and actual output
- Final outcome
