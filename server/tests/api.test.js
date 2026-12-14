const request = require('supertest')
const mongoose = require('mongoose')
const { MongoMemoryReplSet } = require('mongodb-memory-server-core')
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
  check: monitor => probe(monitor, async () => {
    if (beforeResponse) await beforeResponse()
    return (await request(demo).get(endpoint)).status
  })
})
const app = createApp({ engine, validateTarget: async () => {}, secret: randomBytes(32).toString('hex'), origin })
const client = request.agent(app).set(headers)
const other = request.agent(app).set(headers)
let db

beforeAll(async () => {
  db = await MongoMemoryReplSet.create({ replSet: { count: 1 } })
  await mongoose.connect(db.getUri())
  await Promise.all(Object.values(mongoose.models).map(model => model.init()))
  await client.post('/api/auth/register').send(account).expect(201)
  await other.post('/api/auth/register').send({ ...account, email: 'other@example.org' }).expect(201)
}, 240000)

afterAll(async () => {
  await mongoose.disconnect()
  await db?.stop()
})

test('protects mutations, validates credentials and invalidates old sessions', async () => {
  await request(app).get('/api/auth/me').expect(401)
  await request(app).post('/api/auth/login').send(account).expect(403)
  const guest = request.agent(app).set(headers)
  await guest.post('/api/auth/register').send({ ...account, password: 'x' }).expect(400)
  const credentials = { email: 'guest@example.org', password: account.password }
  await guest.post('/api/auth/register').send({ ...credentials, name: 'Guest' }).expect(201)
  await guest.post('/api/auth/login').send({ ...credentials, password: 'incorrect-password' }).expect(401)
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
  const projectId = (await client.post('/api/projects').send({ name: 'Demo' }).expect(201)).body.data._id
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
  const start = new Promise(resolve => { started = resolve })
  beforeResponse = () => new Promise(resolve => { release = resolve; started() })
  const pending = client.post(path + '/check').then(res => res.status)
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

test('groups consecutive failures, records investigation and resolves on recovery', async () => {
  const { path, projectId } = await setupMonitor()
  const project = '?projectId=' + projectId
  const incidents = '/api/incidents' + project
  const alerts = '/api/notifications' + project
  const stats = path + '/analytics?range=1h'
  expect((await client.get(stats)).body.data).toMatchObject({ availability: null, p95: null, total: 0 })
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
  await client.post(detail + '/notes').send({ text: 'Checking logs' }).expect(201)
  await check()
  expect((await client.get(incidents)).body.data).toHaveLength(1)
  expect((await client.get(alerts)).body.unread).toBe(1)
  expect((await client.get('/api/dashboard' + project)).body.data.activeIncidents).toBe(1)
  endpoint = '/health'
  await check()
  const resolved = (await client.get(detail)).body.data
  expect(resolved.status).toBe('Resolved')
  expect(resolved.duration).toBe(new Date(resolved.resolvedAt) - new Date(item.startedAt))
  expect(resolved.timeline.map(event => event.type)).toEqual([
    'First failure', 'Opened', 'Acknowledged', 'Note', 'Resolved'
  ])
  expect((await client.get(alerts)).body.unread).toBe(2)
  await client.patch('/api/notifications/read-all' + project).expect(200)
  expect((await client.get(alerts)).body.unread).toBe(0)
  const metrics = (await client.get(stats).expect(200)).body.data
  expect(metrics).toMatchObject({
    total: 5, availability: 20, successful: 1, failed: 4, estimatedDowntime: resolved.duration,
    httpCodes: { 503: 4, 200: 1 }
  })
  expect(metrics.incidentFrequency[0].count).toBe(1)
  const first = (await client.get(path + '/history?limit=2')).body
  const next = (await client.get(path + '/history?limit=2&cursor=' + first.nextCursor)).body
  expect(new Set([...first.data, ...next.data].map(row => row._id)).size).toBe(4)
  expect((await other.get('/api/dashboard/analytics' + project)).body.data.total).toBe(0)
  await client.delete('/api/projects/' + projectId).set('X-Confirm-Delete', projectId).expect(204)
  await client.get(path).expect(404)
  expect((await client.get(incidents)).body.data).toHaveLength(0)
  expect((await client.get('/api/dashboard/analytics' + project)).body.data.total).toBe(0)
})

test('computes nearest rank P95 and excludes empty samples', () => {
  const { percentile, availability } = require('../src/services/analytics')
  expect(percentile([{ _id: 10, count: 19 }, { _id: 500, count: 1 }], 20)).toBe(10)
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
  beforeResponse = () => new Promise(resolve => setTimeout(resolve, 15))
  endpoint = '/health'
  expect((await check()).status).toBe('DEGRADED')
  await check()
  beforeResponse = null
  endpoint = '/error'
  await check()
  endpoint = '/health'
  const alerts = await client.get('/api/notifications?projectId=' + projectId).expect(200)
  expect(alerts.body.data.map(item => item.type)).toEqual(['latency'])
  const metrics = (await client.get(path + '/analytics?range=30d').expect(200)).body.data
  expect(metrics).toMatchObject({ successful: 2, failed: 3, availability: 40, incidentFrequency: [] })
  await client.delete('/api/projects/' + projectId).set('X-Confirm-Delete', projectId).expect(204)
})

test('a failed incident write rolls back the check and monitor update', async () => {
  const { path, key } = await setupMonitor()
  const monitor = await Monitor.findById(key)
  const failing = require('../src/services/engine')({
    check: async () => ({ status: 'UP', responseTime: 12, statusCode: 200 }),
    evaluate: async () => { throw new Error('storage unavailable') }
  })
  await expect(failing.manual({ ownerId: monitor.ownerId, _id: monitor._id })).rejects.toThrow('storage unavailable')
  expect((await Monitor.findById(key)).currentStatus).toBe('PENDING')
  expect((await client.get(path + '/history')).body.data).toHaveLength(0)
})
