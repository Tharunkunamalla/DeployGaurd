# DeployGuard

Deploy confidently. Monitor continuously. Resolve faster.

DeployGuard aims to put availability checks and GitHub deployment history on one timeline so developers can investigate outages across hosting providers.

**Current status** The React preview and seven Mongoose models are available. The walkthrough simulates an outage locally. Authentication, HTTP monitoring, dashboards and webhooks are planned. There is no deployed service.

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

The preview needs no credentials. The models read RETENTION_DAYS from the process environment (default 30). Other entries in .env.example reserve settings for the API. Keep real secrets outside Git.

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

Users own projects. Projects group monitors and deployment events. Each monitor has check history and at most one active incident. Notifications are deduplicated per owner and event. The scheduler will need a continuously running server. URL syntax validation is only a first step. Network checks must enforce public destinations before making requests.

- [Architecture and security decisions](docs/ARCHITECTURE.md)
- [Proposed REST API](docs/API.md)
- [Implementation checklist and limitations](docs/DEVELOPMENT-PLAN.md)
- [Code0 activity template](docs/CODE0-USAGE.md)

## Release notes

Docker, CI, webhook setup instructions and verified dashboard screenshots are pending implementation. Codex assisted with the initial scaffolding and model tests. No Code0 sessions are claimed. License selection is pending.
