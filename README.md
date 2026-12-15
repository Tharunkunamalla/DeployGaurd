# DeployGuard

Deploy confidently. Monitor continuously. Resolve faster.

[![Verify DeployGuard](https://github.com/Tharunkunamalla/DeployGaurd/actions/workflows/ci.yml/badge.svg)](https://github.com/Tharunkunamalla/DeployGaurd/actions/workflows/ci.yml)

When a website goes down after a release, the health checks, deployment logs and incident notes often live in different tools. DeployGuard brings them together so developers can investigate across hosting providers.

The React dashboard tracks live service checks, availability, latency and incidents. GitHub webhook events can identify a recent deployment for investigation. The public walkthrough remains a local simulation.

## Screenshots

![DeployGuard overview with response times, availability and incident counts](docs/screenshots/overview.png)

[Landing page](docs/screenshots/landing.png) · [Resolved incident timeline](docs/screenshots/recovery.png)

These browser captures use a disposable account and real checks against example.com. A second monitor deliberately expected HTTP 204 from a route returning 200. Three failed comparisons opened an incident. Changing the expected code to 200 triggered automatic recovery on the next check.

## Docker quick start

Set JWT_SECRET to a random private value of at least 32 bytes in a local .env file. Preserve an existing secret. Run from the repository root with Linux containers enabled.

```sh
docker compose up -d --build --wait
docker compose ps
```

Open [localhost:8080](http://localhost:8080/register). The stack includes the React build behind Nginx, Express, Socket.IO and a dedicated MongoDB replica set. The optional demo service runs with `docker compose --profile demo up -d --build --wait`. Stop with `docker compose --profile demo down` to preserve the database volume.

For environment variables, troubleshooting and an HTTPS hosting plan, see [Deployment](docs/DEPLOYMENT.md).

## Local development

Install Node.js 22.12+ and npm. From the repository root run

```sh
npm ci
npm test
npm run build
npm run dev
```

Start the API in a second terminal as described below. Open [the app](http://localhost:5173/register), create an account and add a project. Create a monitor for a public endpoint you control. Open the monitor to run a check or wait for the scheduler. The overview uses completed samples only.

The client uses React, Vite, Tailwind, Inter, GSAP, Lucide and React Hot Toast. Jest checks the transport. Vitest runs the React Testing Library and Supertest suites, including isolated MongoDB processes for indexes and transactions. Run `npm run lint` and `npm run format:check` for source checks. The first run needs internet access and disk space for MongoDB 7.0.24. If a slow download exceeds the test timeout, retry after it finishes.

## Running the API

Use Node 22.12+ and run `npm ci` from the repository root. Choose a backend mode.

- `npm run api:dev` starts a disposable single-node MongoDB replica set and the API on 127.0.0.1:4000. The first run downloads MongoDB. All data disappears on exit.
- For persistent monitoring, copy .env.example to .env. Set MONGODB_URI to a MongoDB replica set (7+), JWT_SECRET to an independent random secret of at least 32 bytes, and CLIENT_ORIGIN to the exact browser origin. Run `npm run api`. Production requires HTTPS and NODE_ENV=production. The scheduler only runs while this process is online.
- `npm run dev` starts Vite on localhost:5173. It proxies /api and /socket.io to the API on 127.0.0.1:4000. Use localhost in the browser to match CLIENT_ORIGIN.
- `npm run demo` starts the independent demo service on port 4100. Test /health, /error, /unavailable, /rate-limited, /slow and /service. To switch /service, configure DEMO_TOKEN (32+ random characters) and POST /state/down or /state/up with a Bearer token. Use HTTPS for remote access. Never expose the token in a URL. Monitoring requires a public default-port origin. Local tests inject the demo transport without bypassing production checks.

### Verify in PowerShell

Start the development API first. In another terminal, register a temporary account and monitor a public website you control. Replace the example URL as needed.

```powershell
$api = 'http://127.0.0.1:4000/api'
$headers = @{ Origin = 'http://localhost:5173'; 'X-CSRF' = '1' }
$signup = @{ name = 'Demo'; email = 'demo@example.org'; password = [guid]::NewGuid().ToString() }
Invoke-RestMethod "$api/auth/register" -Method Post -Headers $headers -SessionVariable session -ContentType 'application/json' -Body ($signup | ConvertTo-Json)
$opts = @{ Headers = $headers; WebSession = $session; ContentType = 'application/json' }
$project = Invoke-RestMethod "$api/projects" @opts -Method Post -Body '{"name":"Demo"}'
$settings = @{ name = 'Homepage'; projectId = $project.data._id; url = 'https://example.com'; interval = 30 }
$monitor = Invoke-RestMethod "$api/monitors" @opts -Method Post -Body ($settings | ConvertTo-Json)
Start-Sleep -Seconds 5
(Invoke-RestMethod "$api/monitors/$($monitor.data._id)/history" @opts).data
(Invoke-RestMethod "$api/dashboard/analytics?range=1h" @opts).data
```

To exercise incidents without a public demo host, run `npm test -w server`. This uses the real demo routes and temporary database with a test-only transport. No external site is contacted by those checks.

### Operational limits

Checks measure elapsed time to response headers. Bodies are discarded and redirects are never followed. The six workers poll every two seconds and schedule from completion. A cancelled or failed write can leave a lease for up to 60 seconds. Monitoring history expires after RETENTION_DAYS (default 30). Changing an existing TTL index requires a database migration. Incident downtime sums the clipped durations of confirmed incidents across monitors, including pauses during unresolved incidents. It can exceed wall-clock time. Availability counts only completed checks.

Protect outbound traffic with network egress controls before public hosting. Do not put credentials or sensitive query parameters in monitored URLs. The app has no public hosting configured.

## GitHub integration

1. Edit a project and enter the repository in owner/repo format. Set the exact workflow name and environment for deployment tracking. Other workflow runs remain visible as builds.
2. Open Integrations, choose the project and generate a signing secret. Copy it before leaving. Rotating the key changes both URL and secret. Changing the repository revokes the old hook.
3. On GitHub, open repository Settings → Webhooks. Supply the displayed path on a publicly reachable HTTPS API, select application/json, enter the secret and subscribe to Workflow runs and Deployment statuses. A local address is unreachable from GitHub.
4. Check the ping delivery and inspect Deployments after a workflow completes. Signed events have a 24-hour acceptance window, five minutes of future clock tolerance and a 2 MB payload limit. Deployments must match project and environment. CORRELATION_MINUTES defaults to 15. The link is an investigation lead.

Webhook keys are derived per integration from JWT_SECRET. Rotating JWT_SECRET also invalidates existing webhook secrets. Never share that master key. The API uses authenticated Socket.IO rooms and MongoDB change streams for owner-specific refreshes. A replica set and WebSocket proxy support are required.

## Architecture

```mermaid
flowchart LR
    UI[React] --> API[Express]
    API --> Services
    GitHub --> API
    Scheduler --> Services
    Services --> MongoDB
    Services --> Transport[Validated HTTP client]
    Services --> Socket.IO --> UI
```

Users own projects. Projects group monitors and deployment events. Each monitor has check history and at most one active incident. Notifications are deduplicated per owner and event. The scheduler needs a continuously running server. Checks validate DNS answers and pin the chosen address before connecting.

- [Architecture and security decisions](docs/ARCHITECTURE.md)
- [REST API](docs/API.md)
- [Implementation checklist and limitations](docs/DEVELOPMENT-PLAN.md)
- [Code0 activity template](docs/CODE0-USAGE.md)
- [Security checklist](docs/SECURITY.md)
- [Testing and sample workspace](docs/TESTING.md)
- [Operational limits and future work](docs/KNOWN-LIMITATIONS.md)

## Verification and development notes

GitHub Actions verifies the application and container stack on pushes to main and pull requests. The workflow builds and tests disposable images on its runner. Public hosting and a live GitHub webhook require a separate deployment.

Codex assisted with implementation, tests and debugging. One issue arose when the MongoDB driver handshake failed under Jest. The database and API suites now use Vitest, with Jest retained for isolated probe tests. The Code0 activity log is reserved for the applicant’s actual VS Code sessions.

## License

The owner has not selected a license.
## Email alerts

Open Settings → Email alerts to connect the Web3Forms key for your sign-in email. Add up to five extra inboxes with a separate key for each. Each key determines the actual destination. Save and use Send test to verify each inbox. The browser alert switch is independent.

For automatic setup on one account, set WEB3FORMS_EMAIL to the matching sign-in email and WEB3FORMS_ACCESS_KEY in the server environment. Restart the API. Keys entered in Settings are encrypted using a key derived from JWT_SECRET. Reconnect them after rotating that secret.

New outages, high latency, recovery and failed deployments are processed in the background. Web3Forms receives the project name, environment, notification title, message and timestamp. Notifications show provider acceptance, which does not guarantee inbox delivery. If Web3Forms returns HTTP 403, ask their support to enable server-side submissions for your server IP.
