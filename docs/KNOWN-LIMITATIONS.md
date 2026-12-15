# Operational limits

- An always-on API runs the scheduler. A stopped or sleeping host creates gaps. Missing periods do not count toward observed availability.
- Checks record time to response headers from one location. This measures endpoint availability, not full browser performance. Redirects are recorded. Authentication headers, custom ports and private networks are unsupported.
- Three consecutive failures open an incident. Shorter interruptions still affect availability. Estimated downtime runs from first failure to recovery and can include a pause. Summed monitor downtime may exceed the reporting window.
- The default check retention is 30 days. Expiration runs asynchronously. Changing the setting on an existing database requires a TTL index migration. Incident, notification and deployment history need an independent archival policy.
- GitHub delivery requires a reachable HTTPS webhook. Only explicitly configured workflow names and actual deployment events can qualify. Correlation looks for an already received deployment in the same project and environment. Late arrivals are not backfilled. Matching timestamps cannot establish causation.
- Private updates require MongoDB change streams and WebSocket support. The client refetches after reconnect. Restart the API if its database change stream fails permanently.
- Compose supplies one local replica member without authentication. It offers persistence but no failover. Use managed replicas and protected credentials for shared deployments.
- Web3Forms routes each key to its registered inbox. The worker retries failed deliveries up to three total attempts. A crash after provider acceptance but before recording it can cause a duplicate.
