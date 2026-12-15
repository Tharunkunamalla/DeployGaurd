# DeployGuard API

The local base URL is http://127.0.0.1:4000/api.

- Include Origin matching CLIENT_ORIGIN and X-CSRF set to 1 on every browser mutation, including login and registration. Browser clients must send credentials. The exact origin and non-simple header work together to prevent cross-origin form submissions.
- Registration requires a name, email and password of at least 10 characters and at most 72 UTF-8 bytes. Login accepts email and password only. Sessions expire after eight hours. Logout invalidates all sessions for that account.
- For DELETE include X-Confirm-Delete equal to the resource ID after confirming with the user. Project deletion cascades to child records. Monitor deletion removes checks and incidents. Project-level notification history remains.
- Monitor creation requires projectId, name and url. Defaults are GET, Website, 60 seconds, expected 200, threshold 1000 ms, timeout 10000 ms, enabled and the project environment. Intervals accept 30, 60, 300, 600 or 900 seconds.
- Analytics returns availability in percent, estimatedDowntime in milliseconds and UTC history buckets with no synthetic values. Recent checks and status counts are available from /dashboard. Incident detail includes timeline. Filter incidents by status Open, Acknowledged or Resolved.
- See the [PowerShell walkthrough](../README.md#verify-in-powershell).

All paths below start with /api. Send JSON. Success returns {data}, lists add {nextCursor}. Use ISO UTC dates, string ObjectIds and milliseconds for durations. POST creation returns 201, reads and updates 200, delete and logout 204. Failures return {error:{code,message}}. Use 400 for invalid input, 401 for expired sessions, 403 for invalid origin or signature, 404 for missing or foreign records, 409 for conflicts, 429 for limits and 500 for sanitized internal errors.

Use an expiring HttpOnly SameSite cookie, Secure in production. Require exact allowed Origin and CSRF header for browser mutations. Only health, registration, login and signed webhooks are public.

| Method | Path | Inputs or result |
| --- | --- | --- |
| GET | /health | readiness, 503 if disconnected |
| POST | /auth/register, /auth/login | email, password and name on registration. Sets cookie |
| POST | /auth/logout | invalidate session |
| GET | /auth/me | safe profile |
| GET, POST | /projects | list or create with name, description, environment, optional repository and deployWorkflow |
| GET, PATCH, DELETE | /projects/:id | project fields |
| GET, POST | /monitors | list or create with projectId, name, url, serviceType, environment, method, interval (seconds), expectedStatusCode, latencyThreshold, timeout, enabled |
| GET, PATCH, DELETE | /monitors/:id | projectId immutable |
| POST | /monitors/:id/check, /monitors/:id/pause, /monitors/:id/resume | reject paused or busy manual checks |
| GET | /monitors/:id/history, /monitors/:id/analytics | samples or aggregates |
| GET | /incidents, /incidents/:id | timeline and deployment context |
| PATCH | /incidents/:id/acknowledge | open incidents only |
| POST | /incidents/:id/notes | text |
| GET | /deployments, /deployments/:id | workflow and deployment events |
| POST | /projects/:id/integration | require a repository, generate or rotate the ID and signing secret. Only the owner receives the secret on creation |
| POST | /webhooks/github/:integrationId | raw body, X-Hub-Signature-256, X-GitHub-Delivery and X-GitHub-Event. Duplicate returns 200 |
| GET | /notifications | include unread count |
| POST | /auth/live | authenticated, returns a WebSocket ticket valid for 60 seconds. An established connection expires with the original session |
| GET | /email-alerts | account inbox, enabled flag and inbox labels without keys |
| PUT | /email-alerts | enabled and recipients array of up to five unique team email addresses. The owner is included automatically |
| POST | /email-alerts/test | email of a saved inbox, limited to five requests per ten minutes |
| PATCH | /notifications/:id/read, /notifications/read-all | idempotent |
| GET | /dashboard, /dashboard/analytics | current state or range metrics. Dashboard checks include monitorId and the current monitorName, which can be null if removed during the request |

Filter lists by projectId where applicable. Page newest first by timestamp and _id with cursor and limit (default 25, max 100). Analytics range accepts 1h, 24h (default), 7d or 30d. Socket.IO uses WebSocket transport on /socket.io, the session cookie and an exact Origin match. The private change event contains type and id, plus an alert title for new notifications. Clients refetch after reconnect and poll during outages. Logout disconnects all signed-in tabs.

GitHub posts signed raw JSON without browser CSRF headers. Enable workflow_run and deployment_status. The receiver rejects unrecognized repositories and stale events. Successful workflow runs only count toward incident correlation when deployWorkflow matches the workflow name. An eligible deployment is within CORRELATION_MINUTES before the first failed check and in the same environment.
