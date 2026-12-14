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
