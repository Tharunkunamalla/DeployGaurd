# DeployGuard

Deploy confidently. Monitor continuously. Resolve faster.

DeployGuard aims to put availability checks and GitHub deployment history on one timeline so developers can investigate outages across hosting providers.

**Backend available** The Express API supports cookie authentication, projects, public HTTP monitoring, incident management, notifications and analytics. The React preview still simulates an outage locally. The dashboard integration is still pending.

## Local development

Install Node.js 22.12+ and npm. From the repository root run

```sh
npm ci
npm test
npm run build
npm run dev
```

Open the local URL printed by Vite. Advance through five simulated checks and restart the sequence. The third consecutive 503 opens an example incident and the following 200 shows recovery.

The client uses React, Vite, Tailwind, Inter, GSAP, Lucide and React Hot Toast. Jest starts an isolated MongoDB process for index tests. The first run needs internet access and disk space for MongoDB 7.0.24. If a slow download exceeds the test timeout, retry after it finishes.

## Running the API

Use Node 22.12+ and run `npm ci` from the repository root. Choose a backend mode.

- `npm run api:dev` starts a disposable single-node MongoDB replica set and the API on 127.0.0.1:4000. The first run downloads MongoDB. All data disappears on exit.
- For persistent monitoring, copy .env.example to .env. Set MONGODB_URI to a MongoDB replica set (7+), JWT_SECRET to an independent random secret of at least 32 bytes, and CLIENT_ORIGIN to the exact browser origin. Run `npm run api`. Production requires HTTPS and NODE_ENV=production. The scheduler only runs while this process is online.
- `npm run dev` starts the existing frontend walkthrough separately. It does not call the backend yet.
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

To exercise incidents without a public demo host, run `npm test -w server -- api.test.js`. This uses the real demo routes and temporary database with a test-only transport. No external site is contacted by those checks.

### Operational limits

Checks measure elapsed time to response headers. Bodies are discarded and redirects are never followed. The six workers poll every two seconds and schedule from completion. A cancelled or failed write can leave a lease for up to 60 seconds. Monitoring history expires after RETENTION_DAYS (default 30). Changing an existing TTL index requires a database migration. Incident downtime sums the clipped durations of confirmed incidents across monitors, including pauses during unresolved incidents. It can exceed wall-clock time. Availability counts only completed checks.

Protect outbound traffic with network egress controls before public hosting. Do not put credentials or sensitive query parameters in monitored URLs. There is no public hosting or GitHub webhook receiver yet.

## Planned architecture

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

Users own projects. Projects group monitors and deployment events. Each monitor has check history and at most one active incident. Notifications are deduplicated per owner and event. The scheduler will need a continuously running server. Checks validate DNS answers and pin the chosen address before connecting.

- [Architecture and security decisions](docs/ARCHITECTURE.md)
- [REST API](docs/API.md)
- [Implementation checklist and limitations](docs/DEVELOPMENT-PLAN.md)
- [Code0 activity template](docs/CODE0-USAGE.md)

## Release notes

Docker, CI, webhook setup instructions and verified dashboard screenshots are pending implementation. Codex assisted with the initial scaffolding and model tests. No Code0 sessions are claimed. License selection is pending.
