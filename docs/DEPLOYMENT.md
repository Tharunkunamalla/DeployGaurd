# Running DeployGuard

## Vercel and Render

The [public app](https://deployguard-eight.vercel.app/) uses the full client build and the [Render API](https://deployguard-api-4xz4.onrender.com/api/health). Use `npm run build -w client -- --mode demo` only for a standalone walkthrough without a backend.

1. Create a MongoDB Atlas replica set and a dedicated database user scoped to the DeployGuard database. Allow access from the Render service's outbound addresses. Keep the connection string in Render's secret settings.
2. Use [the Render blueprint](../render.yaml) from the repository root. Supply MONGODB_URI and set CLIENT_ORIGIN to the exact production Vercel origin. Preserve the generated JWT_SECRET across releases. The free service can sleep during inactivity, interrupting monitoring. Use an always-on instance for continuous checks.
3. Verify that the API's `/api/health` returns `data.ready` set to true. Build with VITE_LIVE_ORIGIN set to the Render HTTPS origin without a trailing slash. Run `npm run build -w client`.
4. Deploy just the contents of client/dist as static files with the following vercel.json inside the output directory. Replace the sample origin with the same Render HTTPS origin before deployment.

```json
{
  "rewrites": [
    { "source": "/api/:path*", "destination": "https://YOUR-SERVICE.onrender.com/api/:path*" },
    { "source": "/(.*)", "destination": "/index.html" }
  ]
}
```

HTTP requests stay on the frontend origin through the rewrite. The client obtains a short-lived ticket from the authenticated API for a direct WebSocket connection to Render. Verify registration, page reload, live events and logout on the public origin. Never put MongoDB credentials or signing keys in a VITE variable.

## Local containers

Use Linux containers and Docker Compose v2 with support for --wait. Build from the repository root. The build context contains only workspace manifests, lockfile, web configuration and application sources.

1. Supply JWT_SECRET through your shell or a local .env file. Use at least 32 random bytes. Keep a stable value for repeat sessions. The API refuses to start with a short value.
2. Run `docker compose --profile demo config --quiet` to check the configuration. Avoid sharing the expanded configuration because it contains secrets.
3. Run `docker compose up -d --build --wait`. Open [localhost:8080](http://localhost:8080/register). This origin is intentional. Access by another hostname requires a matching WEB_ORIGIN.
4. Check `docker compose ps` and [API health](http://localhost:8080/api/health). Register and create a project. Confirm the project survives a restart.
5. Stop with `docker compose down`. A named volume retains database records. Do not remove the volume unless you intend to erase that database.

The Compose database is independent of any MongoDB process running on the host. A health check initializes a single MongoDB replica member named mongo:27017 and waits for it to become primary. MongoDB and the API have no published ports. The web container serves the React build on loopback, forwards /api and upgrades /socket.io. The database runs without authentication on an internal Docker network for local development. Only trusted services should join that network.

For the demo, set DEMO_TOKEN to an independent random value of at least 32 characters. Run `docker compose --profile demo up -d --build --wait`. On localhost:4100 check /health, /slow, /error, /unavailable, /rate-limited or /service. POST /state/down or /state/up with the token as a Bearer credential to change /service. Stop with `docker compose --profile demo down`. The demo is isolated from the monitoring network. Use a public HTTPS test service for a monitored demonstration.

## Hosting on an always-on Linux VM

The following is a deployment plan. No public host is provisioned by these instructions.

- Use a dedicated VM with Docker, DNS, a TLS reverse proxy and a managed MongoDB replica set. Back up before schema or TTL changes. Use a least-privilege database user scoped to the application database, with change stream access. Enforce TLS on the database connection.
- Build from the checkout with `docker build -f server/Dockerfile -t deployguard-api:release .` and `docker build -f client/Dockerfile -t deployguard-web:release .`. Tag releases with immutable Git SHAs for rollback.
- Create a private application network with `docker network create deployguard`. Supply the API environment through a restricted file outside the checkout or a secret manager. Set MONGODB_URI, JWT_SECRET, CLIENT_ORIGIN (the exact HTTPS origin without a trailing slash), NODE_ENV=production, RETENTION_DAYS and CORRELATION_MINUTES. The API container listens on port 4000. Start it under the DNS name api. The sample file path below must contain real configuration on the host.
- Keep the scheduler running continuously. Use one API instance initially. Keep the demo and unauthenticated local Compose database off the public host.

```sh
docker run -d --name api --network deployguard --restart unless-stopped \
  --env-file /etc/deployguard/api.env deployguard-api:release
docker run -d --name web --network deployguard --restart unless-stopped \
  -p 127.0.0.1:8080:8080 deployguard-web:release
```

Terminate HTTPS at the host reverse proxy and forward the full site to 127.0.0.1:8080. Preserve Origin, request bodies and WebSocket upgrades. Set an idle timeout above 90 seconds. Keep ports 27017, 4000, 4100 and 8080 closed to external clients. The API currently applies IP limits at its immediate peer, so users behind one proxy share a budget. Configure per-client limits at the trusted edge before increasing traffic. Restrict outbound traffic to public targets and required database and DNS infrastructure.

Verify HTTPS /api/health, login, a WebSocket connection, a successful monitor check and one signed GitHub ping. Track errors and back up data. On regression, restore the previous image pair with compatible database indexes and repeat the checks. Restarting the API interrupts polling briefly. Missed samples stay unknown.

## Troubleshooting

- If Docker cannot reach its engine, start Docker Desktop or the Linux daemon and check available storage before pulling images.
- If a container remains unhealthy, inspect `docker compose logs --tail 60 mongo api web`. Check the replica set identity and JWT secret length. Do not share raw logs containing credentials.
- A 403 during sign-in usually indicates an origin mismatch. Native Vite uses CLIENT_ORIGIN=http://localhost:5173. Compose uses WEB_ORIGIN=http://localhost:8080. Keep HTTPS secure cookies enabled for production.
- A disconnected feed calls for checking proxy upgrade headers, database change-stream support and the API logs. An expired session requires sign-in.
- GitHub cannot deliver to localhost. Use the registered public hook URL, matching repository and correct one-time secret.
