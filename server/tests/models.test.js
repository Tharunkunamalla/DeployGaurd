const mongoose = require('mongoose')
const { MongoMemoryServer } = require('../temporary')
const { User, Project } = require('../src/models/accounts')
const { Monitor, HealthCheck } = require('../src/models/monitoring')
const { Incident, Deployment, Notification } = require('../src/models/events')

const id = () => new mongoose.Types.ObjectId()
const project = { ownerId: id(), projectId: id() }
const scope = { ...project, monitorId: id() }
const target = { ...project, name: 'Docs', url: 'https://example.org' }

test('normalizes user email and hides password hashes', () => {
  const user = new User({ name: 'Dev', email: ' DEV@example.org ', passwordHash: 'test' })
  expect(user.email).toBe('dev@example.org')
  expect(user.toJSON()).not.toHaveProperty('passwordHash')
})

test('requires project ownership', async () => {
  await expect(new Project({ name: 'Docs' }).validate()).rejects.toThrow(/ownerId/)
})

test.each([
  { interval: 45 },
  { method: 'POST' },
  { expectedStatusCode: 600 },
  { url: 'file:///tmp/example' },
  { url: 'https://user:pass@example.org' },
  { url: 'https://example.org:8080' },
  { latencyThreshold: 11000 },
  { currentStatus: 'PAUSED' },
])('rejects invalid monitor settings %j', async (overrides) => {
  await expect(new Monitor({ ...target, ...overrides }).validate()).rejects.toThrow()
})

test('initial states follow enabled flag', () => {
  expect(new Monitor(target).currentStatus).toBe('PENDING')
  expect(new Monitor({ ...target, enabled: false }).currentStatus).toBe('PAUSED')
})

test('paused state cannot count as a completed check', async () => {
  const check = new HealthCheck({ ...scope, responseTime: 0, status: 'PAUSED' })
  await expect(check.validate()).rejects.toThrow(/status/)
})

describe('MongoDB constraints', () => {
  let db
  beforeAll(async () => {
    db = await MongoMemoryServer.create()
    await mongoose.connect(db.getUri())
    await Promise.all(Object.values(mongoose.models).map((model) => model.init()))
  }, 180000)
  afterAll(async () => {
    await mongoose.disconnect()
    await db?.stop()
  })

  test('only one active incident survives concurrent inserts and acknowledgment', async () => {
    const data = { ...scope, title: 'Unavailable', failureCategory: 'HTTP', startedAt: new Date() }
    const writes = await Promise.allSettled([Incident.create(data), Incident.create(data)])
    expect(writes.filter((w) => w.status === 'fulfilled')).toHaveLength(1)
    expect(writes.find((w) => w.status === 'rejected').reason.code).toBe(11000)
    await Incident.updateOne(scope, { status: 'Acknowledged' })
    await expect(Incident.create(data)).rejects.toMatchObject({ code: 11000 })
    await Incident.updateOne(scope, { status: 'Resolved', resolvedAt: new Date() })
    expect((await Incident.create(data)).status).toBe('Open')
  })

  test('deduplicates deliveries per project and keeps builds separate', async () => {
    const event = {
      ...project,
      repository: 'org/docs',
      deliveryId: 'one',
      event: 'workflow_run',
      commitSha: 'a'.repeat(40),
      status: 'completed',
      eventAt: new Date(),
    }
    expect((await Deployment.create(event)).isDeployment).toBe(false)
    await expect(Deployment.create(event)).rejects.toMatchObject({ code: 11000 })
    await Deployment.create({ ...event, projectId: id() })
  })

  test('deduplicates alerts', async () => {
    const alert = {
      ...project,
      title: 'Slow',
      message: 'Above threshold',
      type: 'latency',
      eventKey: 'one',
    }
    await Notification.create(alert)
    await expect(Notification.create(alert)).rejects.toMatchObject({ code: 11000 })
  })

  test('installs the configured history TTL', async () => {
    const indexes = await HealthCheck.collection.indexes()
    expect(indexes.find((i) => i.name === 'checkedAt_1').expireAfterSeconds).toBe(
      Number(process.env.RETENTION_DAYS ?? 30) * 86400,
    )
  })
})
