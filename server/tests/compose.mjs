import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { io } from 'socket.io-client'

// Run only on the isolated CI stack. Creates a disposable account.
const base = 'http://127.0.0.1:8080'
const origin = 'http://localhost:8080'
const demo = 'http://127.0.0.1:4100'
let cookie = ''
async function call(path, status, body) {
  const response = await fetch(base + '/api' + path, {
    method: body ? 'POST' : 'GET',
    headers: { Origin: origin, 'X-CSRF': '1', Cookie: cookie, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10000),
  })
  assert.equal(response.status, status, path)
  if (response.headers.has('set-cookie')) cookie = response.headers.get('set-cookie').split(';')[0]
  if (status !== 204) return (await response.json()).data
}
const html = await (await fetch(base + '/overview')).text()
assert.match(html, /id="root"/)
const asset = html.match(/src="(\/assets\/[^"]+\.js)"/)?.[1]
assert.ok(asset)
assert.match((await fetch(base + asset)).headers.get('content-type'), /javascript/)
assert.equal((await call('/health', 200)).ready, true)
await call('/auth/me', 401)
await call('/auth/register', 201, {
  name: 'CI',
  email: randomUUID() + '@example.org',
  password: randomUUID(),
})
const socket = io(base, {
  transports: ['websocket'],
  extraHeaders: { Origin: origin, Cookie: cookie },
  reconnection: false,
})
try {
  await once(socket, 'connect', { signal: AbortSignal.timeout(10000) })
  const update = once(socket, 'change', { signal: AbortSignal.timeout(10000) })
  const project = await call('/projects', 201, { name: 'Release check' })
  assert.equal((await update)[0].id, project._id)
  assert.equal((await call('/dashboard', 200)).totalProjects, 1)
} finally {
  socket.disconnect()
}
await call('/auth/logout', 204, {})
await call('/auth/me', 401)
assert.equal((await fetch(demo + '/state/down', { method: 'POST' })).status, 403)
for (const [state, status] of [
  ['down', 503],
  ['up', 200],
]) {
  const changed = await fetch(demo + '/state/' + state, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + process.env.DEMO_TOKEN },
  })
  assert.equal(changed.status, 204)
  assert.equal((await fetch(demo + '/service')).status, status)
}
console.log('Verified web assets, API sessions, replica writes, live updates and demo recovery')
