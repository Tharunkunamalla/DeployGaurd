const bcrypt = require('bcrypt')
const { User, Project } = require('./src/models/accounts')
const { Monitor, HealthCheck } = require('./src/models/monitoring')
const { Incident } = require('./src/models/events')

// Only called by the disposable development launcher, never by the API entrypoint.
module.exports = async function seed(password) {
  if (
    process.env.NODE_ENV === 'production' ||
    !password ||
    password.length < 10 ||
    Buffer.byteLength(password) > 72
  )
    throw new Error('Choose a sample password of 10 characters to 72 bytes')
  const account = await User.create({
    name: 'Sample workspace',
    email: 'sample@example.org',
    passwordHash: await bcrypt.hash(password, 12),
  })
  const ownerId = account._id
  const project = await Project.create({
    ownerId,
    name: 'Sample data · Synthetic checks',
    environment: 'Development',
    description: 'Generated history for a disposable local demonstration.',
  })
  const projectId = project._id
  const now = Date.now()
  const at = (index) => new Date(now - (96 - index) * 900000)
  const monitor = await Monitor.create({
    ownerId,
    projectId,
    name: 'Sample only · Example website',
    url: 'https://example.com',
    enabled: false,
    environment: 'Development',
    interval: 900,
    lastCheckedAt: at(95),
  })
  const scope = { ownerId, projectId, monitorId: monitor._id }
  const checks = Array.from({ length: 96 }, (_, i) => {
    const failed = i >= 61 && i < 65
    const responseTime = i === 28 ? 1300 : 160 + Math.round(50 * Math.sin(i / 5)) + (i % 7) * 12
    return {
      ...scope,
      checkedAt: at(i),
      responseTime,
      statusCode: failed ? 503 : 200,
      status: failed ? 'DOWN' : responseTime > monitor.latencyThreshold ? 'DEGRADED' : 'UP',
      errorType: failed ? 'HTTP 503' : undefined,
      errorMessage: failed ? 'Sample HTTP 503' : undefined,
    }
  })
  await HealthCheck.insertMany(checks)
  await Incident.create({
    ...scope,
    title: 'Sample incident · Temporary unavailability',
    status: 'Resolved',
    failureCategory: 'HTTP 503',
    details: 'Synthetic example',
    startedAt: at(61),
    detectedAt: at(63),
    resolvedAt: at(65),
    duration: at(65) - at(61),
    recommendations: ['Check upstream dependencies.'],
  })
  return account.email
}
