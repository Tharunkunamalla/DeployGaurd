# Code0 review log

Three read-only reviews in one CodeZero chat in VS Code used GitHub Copilot as the provider. Code0 inspected the monitor code for the first review. The other two reviews used the behavior described in the prompts. Codex implemented and ran the tests in [ee866b7](https://github.com/Tharunkunamalla/DeployGaurd/commit/ee866b7c954ab93f96c6342a423505d39db3e91e).

## 1. Pause and resume

> Review DeployGuard's monitor pause race. In server/src/monitors.js pausing clears leaseToken and sets enabled false. In server/src/services/engine.js the completion transaction re-reads by _id, leaseToken and enabled:true, returning null on mismatch before saving the monitor and history. What if we pause AND resume before the old request finishes? Suggest one regression assertion. Read-only, answer in 80 words.

Code0 confirmed that clearing the token prevents a late completion from matching the monitor. It endorsed the empty-history assertion already in the draft test.

The [test](../server/tests/api.test.js#L124) holds a request open, pauses and resumes the monitor, then releases the request. The old request returned 409 and history stayed empty. A fresh request also returned 409 because the original lease expiry was still set. Clearing both fields in [the monitor reset](../server/src/monitors.js) allowed the fresh request to return 200 and record exactly one check.

## 2. GitHub webhook retries

> Review DeployGuard's GitHub retry handling. server/src/github.js inserts deployment and notification in one transaction. Each project has unique indexes for deliveryId, raw body fingerprint and eventKey. Duplicate key errors are accepted only if a matching record exists. Workflow eventKey uses run ID, updated_at and action. Suggest one test that isolates eventKey from the other two and verifies no second alert. Read-only, answer in 80 words. Use only the supplied facts. No tools, commands or file access.

Code0 suggested varying both the delivery ID and the raw request bytes. The [signed webhook test](../server/tests/api.test.js#L369) reorders JSON fields and signs the new payload. The run ID, update time and action stay the same. The retry returns a duplicate flag, the deployment count stays unchanged and there is one unread alert. The existing [handler](../server/src/github.js) passed without changes.

## 3. Dashboard project boundaries

> Review DeployGuard's dashboard name lookup. In server/src/services/analytics.js HealthCheck.find(filter) and Monitor.find({...filter,_id:{$in:checks.map(c=>c.monitorId)}}) use the same owner and optional project filter. Missing monitor names map to null. What does the second filter protect against? Give one regression test beyond fetching another user's empty dashboard. Read-only, answer in 80 words. Use only the supplied facts. No tools, commands or file access.

Code0 suggested testing a mismatched reference. The [test](../server/tests/api.test.js#L224) creates two projects for one owner and inserts a check in the first that references the second project's monitor. The dashboard returns the check with a null monitor name. This exercises the project filter in [the lookup](../server/src/services/analytics.js) independently of account isolation.

## Reproduce

After installing dependencies, run `npm test` at the repository root. The review run passed 22 probe tests, 29 API and model tests, and 12 client tests. The API tests use a temporary MongoDB replica set. The webhook test uses signed fixtures and requires no live GitHub webhook.
