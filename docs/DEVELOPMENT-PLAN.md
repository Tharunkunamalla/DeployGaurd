# Development checklist

## Design

- [x] Inspect local and remote repositories. Both were empty.
- [x] Define ownership, background checks, recovery rules and API contracts.
- [x] Document Code0 checkpoints.

Files include .gitignore and docs/{ARCHITECTURE,API,CODE0-USAGE,DEVELOPMENT-PLAN}.md. Review the planned routes against the lifecycle in ARCHITECTURE.md.

## Foundation

- [x] Initialize npm workspaces and lock dependencies.
- [x] Model users, projects, monitors, health checks, incidents, deployments and notifications.
- [x] Write validation and temporary MongoDB tests.
- [x] Build a standalone React walkthrough to verify the visual direction.

Files include root and workspace package.json files, package-lock.json, .env.example, server/src/models/{fields,accounts,monitoring,events}.js, server/tests/models.test.js, client/{index.html,vite.config.js} and client/src/{main.jsx,style.css}.

Run npm ci, npm test, npm run build and npm run dev from the root. Check the simulated transition from failure to recovery. Review the unique indexes in Code0 before implementing authentication.

## Backend results

Run `npm ci`, `npm test`, and `npm run api:dev` from the root. Use the [walkthrough](../README.md#verify-in-powershell) to exercise the API. Shared changes include package.json, server/package.json, package-lock.json, .env.example, README.md and docs/API.md.

### Sessions and projects

Files under server/src include app.js, auth.js, http.js, projects.js and models/accounts.js. Integration coverage lives in server/tests/api.test.js. Two targeted tests passed. Try reading a project with another account, then try an old cookie after logout. Session versioning revokes all devices at once. Code0 checkpoint — review owner filters and cookie handling.

### Monitoring

Added server/src/{server,monitors}.js, services/{engine,probe}.js under server/src, server/dev.js, demo-service/src/server.js and server/tests/probe.test.js. Updated app.js and api.test.js. All 41 tests passed at this point. Verify two scheduled records with the browser closed. The live API smoke test recorded two 200 responses for example.com approximately 32 seconds apart. Local demo targets remain blocked by design. Code0 checkpoint — inspect DNS pinning and lease cancellation.

### Incidents and reporting

Added server/src/events.js and server/src/services/{incidents,analytics}.js. Updated engine.js, app.js and api.test.js. All 45 tests passed. The frontend build succeeded with a non-blocking React Hot Toast directive warning. Verify the third failure, acknowledgement, fourth failure, automatic recovery and histogram calculations with `npm test -w server -- api.test.js`. Estimated downtime is per-monitor incident time. Deployment correlation is covered in the signed webhook tests. Code0 checkpoint — review concurrent writes, recovery rules and empty windows. These are suggested reviews only.

## Acceptance checklist

- [x] Add Express, database connection, Zod, bcrypt, session cookies, CSRF protection and project CRUD. Test isolation between two accounts.
- [x] Add monitor CRUD, public HTTP transport, scheduler and separate demo service. Verify target validation, DNS pinning, timeouts and concurrency before enabling external requests.
- [x] Implement incident transitions, suggestions, notifications and analytics. Replay three failures and recovery. Verify P95, missing data and downtime.
- [x] Connect React Router, Axios and Recharts to protected pages. Test forms, loading, empty states and errors with Testing Library.
- [x] Add private Socket.IO rooms and signed GitHub events. Test reconnect, replay rejection and deployment attribution.
- [x] Review security, run Supertest integration tests and audit dependencies. Add ESLint and Prettier checks.
- [x] Build Docker images, Compose and GitHub Actions. Document setup, deployment and retention.
- [x] Verify a clean install, exercise real endpoints and capture genuine screenshots.
- [ ] Applicant follow-up — record genuine Code0 sessions using the [activity log](CODE0-USAGE.md).


## Connected workspace

- client/src/Client.jsx handles navigation, sessions, reconnects and browser notification preferences. ui.jsx and forms.jsx provide shared data requests and form handling. dashboard.jsx, resources.jsx and events.jsx display persisted records. client/vite.config.js proxies HTTP and WebSocket traffic.
- server/src/github.js verifies signatures before parsing JSON. Unique delivery, payload and event indexes handle redelivery. The incident service only considers a recent confirmed deployment in the monitor environment. server/src/live.js watches committed changes and emits owner-specific refresh signals.
- Run npm test from the root. Jest covers the HTTP transport, Vitest runs MongoDB and Supertest scenarios, and React Testing Library covers form validation, loading, retry, empty lists and service states. Run npm run lint, npm run format:check, npm run build and npm audit separately.
- Verified 22 probe tests, 26 model and API tests and 11 browser component tests. An isolated Chrome run registered a user, created a project, checked example.com, paused the monitor and displayed the result on the overview. GitHub delivery was verified using signed fixtures, with no public repository webhook configured.
- Independent checks include opening a second browser account to verify isolation, repeating a GitHub delivery and confirming one record, and logging out with another tab open. Suggested Code0 review topics include socket revocation, deployment matching and webhook deduplication. Document only actual sessions.


## Release verification

- Built the web, API and controlled demo images on a Linux GitHub Actions runner. Verified the Nginx proxy, MongoDB replica set, signed-in WebSocket events, demo state switch and health checks. [Container verification run](https://github.com/Tharunkunamalla/DeployGaurd/actions/runs/49354339425).
- Used a clean Windows checkout for npm ci, lint, formatting, tests and the Vite build. The dependency audit returned zero reported vulnerabilities.
- Captured real browser evidence with a disposable user. Two monitors checked the same public endpoint. A deliberate expected-status mismatch opened one incident and restoring the correct setting resolved it automatically.
- See [Testing](TESTING.md), [Deployment](DEPLOYMENT.md) and [Known limitations](KNOWN-LIMITATIONS.md) before demonstrating or hosting.
