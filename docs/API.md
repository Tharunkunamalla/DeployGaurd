# Planned API v1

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
| POST | /webhooks/github/:integrationId | raw body, X-Hub-Signature-256, X-GitHub-Delivery and X-GitHub-Event. Duplicate returns 200 |
| GET | /notifications | include unread count |
| PATCH | /notifications/:id/read, /notifications/read-all | idempotent |
| GET | /dashboard, /dashboard/analytics | current state or range metrics |

Filter lists by projectId where applicable. Page newest first by timestamp and _id with cursor and limit (default 25, max 100). Analytics range accepts 1h, 24h (default), 7d or 30d. Socket events check, monitor, incident, deployment and notification carry scoped IDs for refetch.
