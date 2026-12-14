# Security checklist

## Sessions and data

Use a unique random JWT_SECRET for each environment, outside source control. Set NODE_ENV=production on HTTPS hosts. Authentication uses bcrypt and an eight-hour HttpOnly SameSite cookie. Browser mutations require the configured Origin and X-CSRF header. Login and general API traffic have separate limits. Logout invalidates all sessions for the account. Socket.IO validates both the origin and the cookie, then subscribes to that user's changes.

Controllers derive ownership from the authenticated user. References are scoped to the owner and project. Deletion requires an explicit matching ID and related changes run inside a transaction. Monitor URLs are stored as configured. Never put credentials, private tokens or other secrets in paths or query parameters. Do not paste secrets into incident notes.

## Outbound monitoring

Only HTTP and HTTPS on their default ports are supported. Each check validates DNS answers before connecting and uses a dedicated dispatcher pinned to a validated IP. Hostname and TLS checks still use the original URL. Private, local, reserved and metadata targets are rejected. The client records redirect responses without following them and cancels response bodies. Request deadlines include name resolution. Only sanitized errors and status metadata enter check history.

The application filter is one control. Isolate the scheduler from internal infrastructure, enforce outbound policy independently, and limit signup and monitor volume before opening a public service. The demo uses a separate process. The local test transport never changes production address rules.

## GitHub

Raw request bytes are verified using HMAC SHA-256 and constant-time signature comparison. The repository must match the project. Delivery IDs, payload fingerprints and event keys have database uniqueness constraints. Unknown or stale events are rejected. Keep the generated signing secret in the GitHub webhook configuration. If it leaks, rotate the project key and update the hook URL and secret. A master key change also requires webhook replacement.

## Before publishing

- Verify that .env and credentials are absent from staged files and Docker build contexts.
- Use a restricted database account, HTTPS, a controlled origin and backups. Keep administrative services private.
- Review dependency audit results and run the checks in [Testing](TESTING.md).
- Review screenshot and log content for sensitive data before sharing. Report vulnerabilities privately to the repository owner.
