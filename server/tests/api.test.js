const request = require('supertest')
const mongoose = require('mongoose')
const { MongoMemoryReplSet } = require('../temporary')
const { randomBytes } = require('node:crypto')
const createApp = require('../src/app')

const origin = 'http://localhost:5173'
const headers = { Origin: origin, 'X-CSRF': '1' }
const account = { name: 'Lin', email: 'lin@example.org', password: 'example-test-only' }
const demo = require('../../demo-service/src/server')
const { probe } = require('../src/services/probe')
const { Monitor } = require('../src/models/monitoring')
let endpoint = '/health'
let beforeResponse
const engine = require('../src/services/engine')({
  check: (monitor) =>
    probe(monitor, async () => {
      if (beforeResponse) await beforeResponse()
      return (await request(demo).get(endpoint)).status
    }),
})
const sessionSecret = randomBytes(32).toString('hex')
const app = createApp({ engine, validateTarget: async () => {}, secret: sessionSecret, origin })
const client = request.agent(app).set(headers)
const other = request.agent(app).set(headers)
let db

beforeAll(async () => {
  db = await MongoMemoryReplSet.create({ replSet: { count: 1 } })
  await mongoose.connect(db.getUri())
  await Promise.all(Object.values(mongoose.models).map((model) => model.init()))
  await client.post('/api/auth/register').send(account).expect(201)
  await other
    .post('/api/auth/register')
    .send({ ...account, email: 'other@example.org' })
    .expect(201)
}, 240000)

afterAll(async () => {
  await mongoose.disconnect()
  await db?.stop()
})

test('protects mutations, validates credentials and invalidates old sessions', async () => {
  await request(app).get('/api/auth/me').expect(401)
  await request(app).post('/api/auth/login').send(account).expect(403)
  const guest = request.agent(app).set(headers)
  await guest
    .post('/api/auth/register')
    .send({ ...account, password: 'x' })
    .expect(400)
  const credentials = { email: 'guest@example.org', password: account.password }
  await guest
    .post('/api/auth/register')
    .send({ ...credentials, name: 'Guest' })
    .expect(201)
  await guest
    .post('/api/auth/login')
    .send({ ...credentials, password: 'incorrect-password' })
    .expect(401)
  const login = await guest.post('/api/auth/login').send(credentials).expect(200)
  expect(login.body.data.passwordHash).toBeUndefined()
  const cookie = login.headers['set-cookie'][0]
  expect(cookie).toMatch(/HttpOnly/)
  await guest.get('/api/auth/me').expect(200)
  await guest.post('/api/auth/logout').expect(204)
  await request(app).get('/api/auth/me').set('Cookie', cookie.split(';')[0]).expect(401)
})

test('isolates projects and requires deletion confirmation', async () => {
  await client.post('/api/projects').send({ name: 'App', ownerId: 'x' }).expect(400)
  const { body } = await client.post('/api/projects').send({ name: 'App' }).expect(201)
  const path = '/api/projects/' + body.data._id
  await other.get(path).expect(404)
  await other.patch(path).send({ name: 'Private' }).expect(404)
  await client.patch(path).send({ name: 'API' }).expect(200)
  expect((await client.get(path)).body.data.name).toBe('API')
  await client.delete(path).expect(400)
  await client.delete(path).set('X-Confirm-Delete', body.data._id).expect(204)
  await client.get(path).expect(404)
})

async function setupMonitor() {
  const projectId = (await client.post('/api/projects').send({ name: 'Demo' }).expect(201)).body
    .data._id
  const settings = { projectId, url: 'https://example.org', name: 'Docs' }
  const { body } = await client.post('/api/monitors').send(settings).expect(201)
  const key = body.data._id
  return { key, path: '/api/monitors/' + key, projectId, settings }
}

test('schedules due checks, rejects overlap and discards paused results', async () => {
  const { key, path, settings } = await setupMonitor()
  await other.post('/api/monitors').send(settings).expect(404)
  await other.post(path + '/check').expect(404)
  await client.patch(path).send({ interval: 45 }).expect(400)
  await client.patch(path).send({ interval: 300 }).expect(200)
  await Promise.all([engine.tick(), engine.tick()])
  expect((await client.get(path + '/history')).body.data).toHaveLength(1)
  let release, started
  const start = new Promise((resolve) => {
    started = resolve
  })
  beforeResponse = () =>
    new Promise((resolve) => {
      release = resolve
      started()
    })
  const pending = client.post(path + '/check').then((res) => res.status)
  await start
  await client.post(path + '/check').expect(409)
  await client.post(path + '/pause').expect(200)
  release()
  beforeResponse = null
  expect(await pending).toBe(409)
  await client.post(path + '/check').expect(409)
  expect((await client.get(path + '/history')).body.data).toHaveLength(1)
  await client.post(path + '/resume').expect(200)
  expect((await Monitor.findById(key)).currentStatus).toBe('PENDING')
  await client.delete(path).set('X-Confirm-Delete', key).expect(204)
  await client.get(path).expect(404)
})

test('resuming during a check discards its result and allows a fresh check', async () => {
  const { path, key } = await setupMonitor()
  let release, started
  const start = new Promise((resolve) => {
    started = resolve
  })
  beforeResponse = () =>
    new Promise((resolve) => {
      release = resolve
      started()
    })
  const pending = client.post(path + '/check').then((res) => res.status)
  await start
  try {
    await client.post(path + '/pause').expect(200)
    await client.post(path + '/resume').expect(200)
  } finally {
    beforeResponse = null
    release()
  }
  expect(await pending).toBe(409)
  expect((await Monitor.findById(key)).currentStatus).toBe('PENDING')
  expect((await client.get(path + '/history')).body.data).toHaveLength(0)
  await client.post(path + '/check').expect(200)
  expect((await client.get(path + '/history')).body.data).toHaveLength(1)
})

test('groups consecutive failures, records investigation and resolves on recovery', async () => {
  const { path, projectId } = await setupMonitor()
  const project = '?projectId=' + projectId
  const incidents = '/api/incidents' + project
  const alerts = '/api/notifications' + project
  const stats = path + '/analytics?range=1h'
  expect((await client.get(stats)).body.data).toMatchObject({
    availability: null,
    p95: null,
    total: 0,
  })
  await client.get(path + '/analytics?range=invalid').expect(400)
  endpoint = '/unavailable'
  const check = () => client.post(path + '/check').expect(200)
  await check()
  await check()
  expect((await client.get(incidents)).body.data).toHaveLength(0)
  await check()
  const [item] = (await client.get(incidents)).body.data
  expect(item).toMatchObject({ status: 'Open', failureCategory: 'HTTP 503' })
  expect(item.recommendations.length).toBeGreaterThan(0)
  const detail = '/api/incidents/' + item._id
  await other.get(detail).expect(404)
  await client.patch(detail + '/acknowledge').expect(200)
  await client
    .post(detail + '/notes')
    .send({ text: 'Checking logs' })
    .expect(201)
  await check()
  expect((await client.get(incidents)).body.data).toHaveLength(1)
  expect((await client.get(alerts)).body.unread).toBe(1)
  const summary = (await client.get('/api/dashboard' + project)).body.data
  expect(summary.activeIncidents).toBe(1)
  expect(summary.checks[0].monitorName).toBe('Docs')
  expect((await other.get('/api/dashboard' + project)).body.data.checks).toEqual([])
  endpoint = '/health'
  await check()
  const resolved = (await client.get(detail)).body.data
  expect(resolved.status).toBe('Resolved')
  expect(resolved.duration).toBe(new Date(resolved.resolvedAt) - new Date(item.startedAt))
  expect(resolved.timeline.map((event) => event.type)).toEqual([
    'First failure',
    'Opened',
    'Acknowledged',
    'Note',
    'Resolved',
  ])
  expect((await client.get(alerts)).body.unread).toBe(2)
  await client.patch('/api/notifications/read-all' + project).expect(200)
  expect((await client.get(alerts)).body.unread).toBe(0)
  const metrics = (await client.get(stats).expect(200)).body.data
  expect(metrics).toMatchObject({
    total: 5,
    availability: 20,
    successful: 1,
    failed: 4,
    estimatedDowntime: resolved.duration,
    httpCodes: { 503: 4, 200: 1 },
  })
  expect(metrics.incidentFrequency[0].count).toBe(1)
  const first = (await client.get(path + '/history?limit=2')).body
  const next = (await client.get(path + '/history?limit=2&cursor=' + first.nextCursor)).body
  expect(new Set([...first.data, ...next.data].map((row) => row._id)).size).toBe(4)
  expect((await other.get('/api/dashboard/analytics' + project)).body.data.total).toBe(0)
  await client
    .delete('/api/projects/' + projectId)
    .set('X-Confirm-Delete', projectId)
    .expect(204)
  await client.get(path).expect(404)
  expect((await client.get(incidents)).body.data).toHaveLength(0)
  expect((await client.get('/api/dashboard/analytics' + project)).body.data.total).toBe(0)
})

test('dashboard hides monitor names from a different project owned by the same account', async () => {
  const { HealthCheck } = require('../src/models/monitoring')
  const { projectId } = await setupMonitor()
  const { key } = await setupMonitor()
  const { ownerId } = await Monitor.findById(key)
  const sample = await HealthCheck.create({
    ownerId,
    projectId,
    monitorId: key,
    status: 'UP',
    statusCode: 200,
    responseTime: 20,
  })
  try {
    const { body } = await client.get('/api/dashboard?projectId=' + projectId).expect(200)
    expect(body.data.checks).toHaveLength(1)
    expect(body.data.checks[0]).toMatchObject({ _id: sample.id, monitorName: null })
  } finally {
    await HealthCheck.deleteOne({ _id: sample._id })
  }
})

test('computes nearest rank P95 and excludes empty samples', () => {
  const { percentile, availability } = require('../src/services/analytics')
  expect(
    percentile(
      [
        { _id: 10, count: 19 },
        { _id: 500, count: 1 },
      ],
      20,
    ),
  ).toBe(10)
  expect(percentile([], 0)).toBeNull()
  expect(availability(0, 0)).toBeNull()
  expect(availability(3, 4)).toBe(75)
})

test('a slow success breaks the failure streak and alerts once', async () => {
  const { path, projectId } = await setupMonitor()
  await client.patch(path).send({ latencyThreshold: 1 }).expect(200)
  const check = async () => (await client.post(path + '/check').expect(200)).body.data
  endpoint = '/error'
  await check()
  await check()
  beforeResponse = () => new Promise((resolve) => setTimeout(resolve, 15))
  endpoint = '/health'
  expect((await check()).status).toBe('DEGRADED')
  await check()
  beforeResponse = null
  endpoint = '/error'
  await check()
  endpoint = '/health'
  const alerts = await client.get('/api/notifications?projectId=' + projectId).expect(200)
  expect(alerts.body.data.map((item) => item.type)).toEqual(['latency'])
  const metrics = (await client.get(path + '/analytics?range=30d').expect(200)).body.data
  expect(metrics).toMatchObject({
    successful: 2,
    failed: 3,
    availability: 40,
    incidentFrequency: [],
  })
  await client
    .delete('/api/projects/' + projectId)
    .set('X-Confirm-Delete', projectId)
    .expect(204)
})

test('a failed incident write rolls back the check and monitor update', async () => {
  const { path, key } = await setupMonitor()
  const monitor = await Monitor.findById(key)
  const failing = require('../src/services/engine')({
    check: async () => ({ status: 'UP', responseTime: 12, statusCode: 200 }),
    evaluate: async () => {
      throw new Error('storage unavailable')
    },
  })
  await expect(failing.manual({ ownerId: monitor.ownerId, _id: monitor._id })).rejects.toThrow(
    'storage unavailable',
  )
  expect((await Monitor.findById(key)).currentStatus).toBe('PENDING')
  expect((await client.get(path + '/history')).body.data).toHaveLength(0)
})

const { randomUUID, createHmac } = require('node:crypto')
const { once } = require('node:events')
const { io } = require('socket.io-client')

test('requires signed events, rejects replays and separates workflows from releases', async () => {
  const { path, projectId } = await setupMonitor()
  const project = '/api/projects/' + projectId
  await client
    .patch(project)
    .send({ repository: 'team/site', deployWorkflow: 'Publish' })
    .expect(200)
  await other.post(project + '/integration').expect(404)
  const { integrationId, secret } = (await client.post(project + '/integration').expect(201)).body
    .data
  const hook = '/api/webhooks/github/' + integrationId
  const event = {
    repository: { full_name: 'team/site' },
    action: 'completed',
    workflow_run: {
      id: 12,
      name: 'Build',
      head_sha: 'a'.repeat(40),
      head_branch: 'main',
      status: 'completed',
      conclusion: 'success',
      updated_at: new Date(Date.now() - 60000).toISOString(),
      html_url: 'https://github.com/team/site/actions/runs/12',
    },
  }
  function deliver(payload, kind = 'workflow_run', key = secret, delivery = randomUUID()) {
    const raw = JSON.stringify(payload)
    const signature = 'sha256=' + createHmac('sha256', key).update(raw).digest('hex')
    return request(app)
      .post(hook)
      .set({
        'Content-Type': 'application/json',
        'X-Hub-Signature-256': signature,
        'X-GitHub-Delivery': delivery,
        'X-GitHub-Event': kind,
      })
      .send(raw)
  }
  await deliver(event, 'workflow_run', 'wrong').expect(403)
  await deliver({ ...event, repository: { full_name: 'other/site' } }).expect(403)
  await deliver({
    ...event,
    workflow_run: { ...event.workflow_run, updated_at: '2020-01-01T00:00:00Z' },
  }).expect(400)
  const delivery = randomUUID()
  await deliver(event, 'workflow_run', secret, delivery).expect(201)
  await deliver(event, 'workflow_run', secret, delivery).expect(200)
  await deliver(event).expect(200)
  const list = '/api/deployments?projectId=' + projectId
  const initial = (await client.get(list)).body.data
  expect(initial).toHaveLength(1)
  expect(initial[0].isDeployment).toBe(false)
  await other.get('/api/deployments/' + initial[0]._id).expect(404)
  event.workflow_run.name = 'Publish'
  event.workflow_run.id++
  event.workflow_run.conclusion = 'failure'
  await deliver(event).expect(201)
  // A fresh delivery ID and reordered JSON leave only the workflow event key unchanged.
  const retry = {
    action: event.action,
    repository: event.repository,
    workflow_run: event.workflow_run,
  }
  expect(JSON.stringify(retry)).not.toBe(JSON.stringify(event))
  const replay = await deliver(retry).expect(200)
  expect(replay.body.data.duplicate).toBe(true)
  expect((await client.get(list)).body.data).toHaveLength(2)
  expect((await client.get('/api/notifications?projectId=' + projectId)).body.unread).toBe(1)
  const release = {
    repository: event.repository,
    action: 'created',
    deployment: { id: 44, ref: 'main', sha: 'c'.repeat(40), environment: 'production' },
    deployment_status: {
      id: 45,
      state: 'success',
      created_at: new Date(Date.now() - 30000).toISOString(),
    },
  }
  await deliver(release, 'deployment_status').expect(201)
  const releases = (await client.get(list)).body.data
  expect(releases).toHaveLength(3)
  endpoint = '/error'
  try {
    for (let i = 0; i < 3; i++) await client.post(path + '/check').expect(200)
    const incident = (await client.get('/api/incidents?projectId=' + projectId)).body.data[0]
    expect(incident.relatedDeploymentId).toBe(releases[0]._id)
  } finally {
    endpoint = '/health'
  }
  await client.post(project + '/integration').expect(201)
  await deliver(event).expect(404)
  await client.patch(project).send({ repository: 'team/changed' }).expect(200)
  expect((await client.get(project)).body.data.integrationId).toBeUndefined()
  await client.delete(project).set('X-Confirm-Delete', projectId).expect(204)
})

test('sockets authenticate, reconnect, isolate owners and expire on logout', async () => {
  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const stop = require('../src/live')(server, { secret: sessionSecret, origin })
  const url = 'http://127.0.0.1:' + server.address().port
  const sockets = []
  function connect(cookie = '', auth = {}) {
    const socket = io(url, {
      auth,
      transports: ['websocket'],
      forceNew: true,
      reconnection: false,
      extraHeaders: { Origin: origin, Cookie: cookie },
    })
    sockets.push(socket)
    return socket
  }
  async function login(email) {
    const response = await request(app)
      .post('/api/auth/login')
      .set(headers)
      .send({ email, password: account.password })
      .expect(200)
    return response.headers['set-cookie'][0].split(';')[0]
  }
  try {
    const bad = connect()
    expect((await once(bad, 'connect_error'))[0].message).toBe('Unauthorized')
    const cookie = await login(account.email)
    const { body } = await client.post('/api/auth/live').expect(200)
    const direct = connect('', body.data)
    await once(direct, 'connect')
    await request(app)
      .get('/api/auth/me')
      .set('Cookie', 'dg=' + body.data.ticket)
      .expect(401)
    const a = connect(cookie)
    await once(a, 'connect')
    const b = connect(await login('other@example.org'))
    await once(b, 'connect')
    const seen = []
    b.on('change', (e) => seen.push(e))
    a.disconnect()
    a.connect()
    await once(a, 'connect')
    const change = once(a, 'change')
    const response = await client.post('/api/projects').send({ name: 'Live' }).expect(201)
    const [event] = await change
    expect(event).toEqual({ type: 'projects', id: response.body.data._id })
    const closed = once(a, 'disconnect')
    await client.post('/api/auth/logout').expect(204)
    await closed
    expect(seen.some((e) => e.id === event.id)).toBe(false)
    expect((await once(connect(cookie), 'connect_error'))[0].message).toBe('Unauthorized')
    expect((await once(connect('', body.data), 'connect_error'))[0].message).toBe('Unauthorized')
  } finally {
    sockets.forEach((s) => s.disconnect())
    await stop()
  }
}, 20000)

test('sample history belongs to a separate account with monitoring paused', async () => {
  const password = randomBytes(20).toString('hex')
  const email = await require('../seed')(password)
  const sample = request.agent(app).set(headers)
  await sample.post('/api/auth/login').send({ email, password }).expect(200)
  const dashboard = (await sample.get('/api/dashboard').expect(200)).body.data
  expect(dashboard.statuses.PAUSED).toBe(1)
  const stats = (await sample.get('/api/dashboard/analytics?range=7d').expect(200)).body.data
  expect(stats).toMatchObject({ total: 96, failed: 4, estimatedDowntime: 3600000 })
  expect((await other.get('/api/dashboard/analytics?range=7d')).body.data.total).toBe(0)
}, 15000)

test('includes the owner, isolates team addresses and retries only rejected alerts', async () => {
  const { Notification } = require('../src/models/events')
  const { User } = require('../src/models/accounts')
  const { deliverOne } = require('../src/services/mail')
  const agent = request.agent(app).set(headers)
  const email = 'mail@example.org'
  await agent
    .post('/api/auth/register')
    .send({ ...account, email })
    .expect(201)
  const projectId = (await agent.post('/api/projects').send({ name: 'Shop' }).expect(201)).body.data
    ._id
  const ownerId = (await User.findOne({ email }))._id
  const path = '/api/email-alerts'
  const recipients = ['team@example.org']
  await agent
    .put(path)
    .send({ enabled: true, recipients: [email] })
    .expect(400)
  await agent
    .put(path)
    .send({ enabled: true, recipients: ['team@example.org', 'TEAM@example.org'] })
    .expect(400)
  const saved = await agent.put(path).send({ enabled: true, recipients }).expect(200)
  expect(saved.body.data.recipients).toEqual(recipients)
  expect((await other.get(path).expect(200)).text).not.toContain('team@example.org')
  await Notification.updateMany({}, { $unset: { mailDueAt: 1 } })
  const event = {
    ownerId,
    projectId,
    type: 'outage',
    title: 'Offline',
    message: 'Three failures',
    eventKey: randomUUID(),
  }
  const job = await Notification.create(event)
  const sent = []
  const messages = []
  const send = async (key, subject, message) => {
    messages.push(message)
    expect(subject).toContain('Shop')
    sent.push(key)
    if (sent.length === 2) throw Error('temporary')
  }
  await deliverOne(send)
  expect((await Notification.findById(job.id)).mailStatus).toBe('queued')
  await Notification.updateOne({ _id: job.id }, { mailDueAt: new Date(0) })
  await deliverOne(send)
  expect(sent).toEqual([email, recipients[0], recipients[0]])
  expect(new Set(messages).size).toBe(1)
  expect(messages[0]).toContain('Three failures')
  expect((await Notification.findById(job.id)).mailStatus).toBe('accepted')
  await agent.put(path).send({ enabled: false, recipients: [] }).expect(200)
  await Notification.create({ ...event, eventKey: randomUUID() })
  await deliverOne(send)
  expect(sent).toHaveLength(3)
})
