# Verification and demonstration

## Reproduce the checks

Run from a fresh checkout with Node 22.12+ and npm.

```sh
npm ci
npm run lint
npm run format:check
npm test
npm run build
npm audit
```

The automated suite uses isolated MongoDB processes. The first run downloads MongoDB 7.0.24 unless MONGOMS_SYSTEM_BINARY points to a compatible executable. Allow sufficient disk space for extraction and two temporary databases. No Atlas credentials, production data or external HTTP probes are required by the test suite.

| Checks | What to inspect |
| --- | --- |
| Jest | Public address filtering, mixed DNS answers, status and network error classification |
| Supertest and Vitest | Session revocation, ownership, project deletion, scheduler overlap, rollback, history, recovery, analytics, GitHub replay and Socket.IO isolation |
| Database tests | Validation, incident uniqueness, alert deduplication and retention |
| React Testing Library | Invalid credentials, numeric monitor settings, loading, errors, retries and status text |
| Container smoke test | Register through Nginx, create a project, receive a private socket event, log out and toggle the isolated demo service |

The GitHub Actions workflow runs on pushes to main, pull requests and manual dispatch. It builds all three images, waits for Compose health checks, exercises the deployed services on the runner and removes its disposable stack. The smoke script creates test data. Only use it on an isolated stack. See [workflow history](https://github.com/Tharunkunamalla/DeployGaurd/actions/workflows/ci.yml) for current results.

## Live walkthrough

1. Start the API and client in separate terminals. Register a test account, create a project and add a monitor with a 30-second interval for a public endpoint you control that reliably returns 200. Wait for UP.
2. Add a second monitor for the same URL. Name it Status mismatch demo and set expected status to 204. Leave the endpoint itself unchanged.
3. After three failed comparisons, inspect Incidents. Acknowledge the incident and add an investigation note. The fourth failure should leave a single open incident.
4. Restore expected status 200 on the second monitor. After a successful check, review the recovery timestamp, duration and both alerts. Select Last 1h in Overview. All responses may be HTTP 200 while observed availability is below 100% because the configured status differed.
5. Close the browser while leaving the API running. Reopen after another interval and inspect the history. Pause both monitors when finished.
6. For the GitHub path, follow the [integration guide](../README.md#github-integration) on a reachable HTTPS host. Verify a successful build stays a workflow. Compare a configured successful release against an incident that begins within the correlation window. The automated tests use signed fixtures.

## Offline history after initial setup

For a temporary demonstration without contacting a public endpoint, use the seed option with a new local password. The account and history are isolated from the persistent API. Stop any other API on port 4000 or select another port and update the Vite proxy accordingly.

```powershell
$env:SAMPLE_PASSWORD = [guid]::NewGuid().ToString()
$env:SAMPLE_PASSWORD
npm run api:dev -- --seed
```

Start npm run dev separately and log in as sample@example.org using the generated password displayed in your terminal. Keep the password private. Open the last 24 hours to see 96 synthetic checks and a resolved incident. The sample monitor starts paused. The database is discarded when this process exits.
