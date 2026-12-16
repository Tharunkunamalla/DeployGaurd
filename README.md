# DeployGuard

Deploy confidently. Monitor continuously. Resolve faster.

[Open DeployGuard](https://deployguard-eight.vercel.app/) · [Create an account](https://deployguard-eight.vercel.app/register) · [API health](https://deployguard-api-4xz4.onrender.com/api/health) · [Run locally](#docker-quick-start)

The hosted app uses Vercel, Render and MongoDB Atlas. The landing page simulates five checks. Sign in to create projects and run real checks. The free API service can sleep during inactivity, which pauses monitoring and can delay the first request. Email delivery requires SMTP configuration.

[![Verify DeployGuard](https://github.com/Tharunkunamalla/DeployGaurd/actions/workflows/ci.yml/badge.svg)](https://github.com/Tharunkunamalla/DeployGaurd/actions/workflows/ci.yml)

When a website goes down after a release, the health checks, deployment logs and incident notes often live in different tools. DeployGuard brings them together so developers can investigate across hosting providers.

The React dashboard tracks live service checks, availability, latency and incidents. GitHub webhook events can identify a recent deployment for investigation. The public walkthrough remains a local simulation.

## Features

- Group monitors by project and environment. Run a check on demand or schedule repeated checks.
- Filter the dashboard by project and time range to compare availability, average response time, P95 latency and estimated downtime.
- Track one incident across repeated failures, acknowledge it and see when the service recovers.
- Compare incidents with recent GitHub deployments. Use the timing to decide which release to investigate.
- Receive live in-app notifications and optionally email the account owner and up to five teammates.

## Technology

| Layer | Tools |
| --- | --- |
| Dashboard | React, Vite, Tailwind CSS, GSAP, React Hot Toast |
| API and monitoring | Node.js, Express, Undici, Socket.IO, Nodemailer |
| Storage | MongoDB replica set, Mongoose |
| Testing and delivery | Jest, Vitest, Supertest, React Testing Library, GitHub Actions, Docker Compose, Nginx |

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

Protect outbound traffic with network egress controls before public hosting. Do not put credentials or sensitive query parameters in monitored URLs.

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
- [Code0 review notes and prompts](docs/CODE0-USAGE.md)
- [Security checklist](docs/SECURITY.md)
- [Testing and sample workspace](docs/TESTING.md)
- [Operational limits and future work](docs/KNOWN-LIMITATIONS.md)

## Verification and development notes

GitHub Actions verifies the application and container stack on pushes to main and pull requests. The workflow builds and tests disposable images on its runner. To receive live GitHub events, configure a signed webhook for each project.

## AI development experience

I used Code0 (CodeZero) in VS Code with GitHub Copilot for three backend reviews. For each review I asked what could go wrong and how a test could catch it. The most useful finding came from testing two separate promises after a monitor resumes. The old result must be discarded, and the next check must be able to start.

| Code0 review | What I verified in the [API tests](server/tests/api.test.js) |
| --- | --- |
| Pause and resume during a check | Code0 confirmed that the old request should leave history empty. Testing the next request revealed an HTTP 409. I fixed the reset logic to clear the lease expiry along with its token. |
| Duplicate GitHub deliveries | Code0 suggested changing the delivery ID and payload bytes while preserving the workflow event key. Replaying a failed run with reordered JSON produced one alert. |
| Dashboard data isolation | Code0 suggested a check in one project referencing a monitor from another. The dashboard kept the check and returned a null monitor name, even with the same owner. |

The [review log](docs/CODE0-USAGE.md) includes the prompts, findings and reproduction steps. I also used OpenAI Codex for implementation, debugging and automated tests.

| Task | What Codex helped me change | How to verify it |
| --- | --- | --- |
| [Dashboard filters](https://github.com/Tharunkunamalla/DeployGaurd/commit/033f3ee) | Remember the selected time range and label the project scope of the metrics. | Select Last 1h, visit Monitors and return to Overview. |
| [Team alerts](https://github.com/Tharunkunamalla/DeployGaurd/commit/4997b11) | Send individual copies of the same alert and retry only failed recipients. | Run the server tests. The mail test simulates one failed recipient and checks who gets the retry. |
| [Recipient management](https://github.com/Tharunkunamalla/DeployGaurd/commit/819fe43) | Separate the entry field from saved addresses and clear it after a successful save. | Add a teammate, reload, remove the address and reload again. |
| [Delivery diagnostics](https://github.com/Tharunkunamalla/DeployGaurd/commit/4692fe0) | Show skipped messages and explain when email delivery is paused. | Open Notifications with SMTP unset and check the warning. |

## License

The owner has not selected a license.

## Email alerts

Configure one sender in the server .env file using SMTP_HOST, SMTP_PORT (587 for STARTTLS or 465 for implicit TLS), SMTP_USER, SMTP_PASS and SMTP_FROM (an authorized sender address). Restart the API. Keep credentials private. The previous Web3Forms key cannot authenticate SMTP.

In Settings → Email alerts, save up to five team addresses. The account email is included automatically. Alerts default to enabled and can be switched off independently of browser notifications. Send test checks a single saved inbox.

Outages after three consecutive failures, slow responses, recoveries and failed deployments trigger separate copies of the same message. Each includes the project, environment, time and observed details. Notifications show mail server acceptance, which does not guarantee inbox delivery. Missing SMTP settings prevent delivery.
