# DeployGuard architecture

Target design for one always-on Node process and MongoDB. React on Vite uses same-origin /api and Socket.IO behind a reverse proxy. Express controllers validate with Zod and invoke domain services. Services own writes through Mongoose. Scheduled checks use the same service as manual checks.

## Ownership and storage

- User 1 → many Projects. Project 1 → many Monitors and Deployments. A repository may feed multiple projects through separate integration IDs.
- Monitor 1 → many HealthChecks and Incidents. An incident optionally references one Deployment. Notifications belong to a user and project.
- Carry ownerId and projectId on descendants for scoped reads. Derive both from authenticated parent lookups. Mongo references do not enforce this. Reject cross-owner and mismatched parent writes. Never accept ownership or internal state from request bodies.
- On deletion stop dispatch first, invalidate leases, then remove dependent records. Use transactions on a replica set for related writes. Emit private events only after commit. A standalone database can run model tests, but transactional integration needs a replica set.

## Check lifecycle

1. Enabled monitors start PENDING and due now. Pause sets PAUSED and cancels pending work. Resume resets the streak and schedules PENDING immediately. Pause alone cannot resolve an incident.
2. Poll indexed due times with a bounded worker pool. Claim via atomic conditional update with a unique token and lease longer than the timeout. Require the token on completion. Discard stale results after edits or pause. Advance nextCheckAt from completion. Never queue missed periods.
3. Permit HTTP(S) on default ports without credentials. Reject internal names and non-public addresses including IPv4-mapped IPv6. Validate every DNS answer, pin the connection to a validated address and preserve TLS hostname checks. Disable redirects and proxy inheritance. Bound total time including DNS and cap bytes. Do not persist response bodies. Schema syntax checks alone cannot enforce network safety.
4. Unexpected status or network failure → DOWN. Expected status above latency threshold → DEGRADED, otherwise UP. Record elapsed milliseconds and sanitized errors.
5. First DOWN starts a streak. Third consecutive DOWN opens one incident dated from the first failure. Further failures keep it active. Open → Acknowledged on user action. Either active state → Resolved on UP or DEGRADED. Reset streak on either success. Deduplicate active incidents with a partial unique index. Notify once per transition.
6. Link the latest confirmed successful deployment in the same project and environment within 15 minutes before first failure. A matching workflow must be explicitly configured. Timing suggests a lead only.

## Reporting and risks

Count UP and DEGRADED as successes over completed samples only. Empty windows return null rates and latency. Use nearest-rank P95, UTC half-open windows and incident intervals clipped to the requested range. Distinguish monitor downtime from project-wide downtime. TTL expiry is asynchronous. Update existing TTL indexes explicitly when changing retention.

Use private user rooms, reconnect refetches and origin checks for cookie sessions. Verify raw webhook bytes before parsing, deduplicate deliveries and reject stale signed events. Keep integration secrets outside public documents. Scale first with separate leased workers, then a Socket.IO adapter and a durable queue if needed.
