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

Added server/src/events.js and server/src/services/{incidents,analytics}.js. Updated engine.js, app.js and api.test.js. All 45 tests passed. The frontend build succeeded with a non-blocking React Hot Toast directive warning. Verify the third failure, acknowledgement, fourth failure, automatic recovery and histogram calculations with `npm test -w server -- api.test.js`. Estimated downtime is per-monitor incident time. Deployment correlation requires GitHub webhook support. Code0 checkpoint — review concurrent writes, recovery rules and empty windows. These are suggested reviews only.

## Acceptance checklist

- [x] 3. Add Express, database connection, Zod, bcrypt, session cookies, CSRF protection and project CRUD. Test isolation between two accounts.
- [x] 4. Add monitor CRUD, public HTTP transport, scheduler and separate demo service. Verify target validation, DNS pinning, timeouts and concurrency before enabling external requests.
- [x] 5. Implement incident transitions, suggestions, notifications and analytics. Replay three failures and recovery. Verify P95, missing data and downtime.
- [ ] 6. Connect React Router, Axios and Recharts to protected pages. Test forms, loading, empty states and errors with Testing Library.
- [ ] 7. Add private Socket.IO rooms and signed GitHub events. Test reconnect, replay rejection and deployment attribution.
- [ ] 8. Review security, run Supertest integration tests and audit dependencies. Add ESLint and Prettier checks.
- [ ] 9. Build Docker images, Compose and GitHub Actions. Document setup, deployment and retention.
- [ ] 10. Verify a clean install, exercise real endpoints, capture genuine screenshots and finish Code0 evidence.
