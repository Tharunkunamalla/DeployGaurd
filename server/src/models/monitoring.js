const {
  Schema,
  model,
  text,
  choice,
  integer,
  projectScope,
  monitorScope,
  environment,
  options,
} = require('./fields')

const outcomes = ['UP', 'DEGRADED', 'DOWN']
const retention = Number(process.env.RETENTION_DAYS ?? 30)
if (!Number.isInteger(retention) || retention < 1 || retention > 3650) {
  throw new Error('RETENTION_DAYS must be between 1 and 3650')
}

// Syntax only. The network layer must also validate and pin the resolved address.
function validEndpoint(value) {
  try {
    const url = new URL(value)
    return (
      ['http:', 'https:'].includes(url.protocol) &&
      !url.username &&
      !url.password &&
      !url.port &&
      !url.hash
    )
  } catch {
    return false
  }
}

const monitor = new Schema(
  {
    ...projectScope,
    name: text(100),
    url: { ...text(2048), validate: validEndpoint },
    serviceType: choice(['Website', 'REST API'], 'Website'),
    method: choice(['GET', 'HEAD'], 'GET'),
    environment,
    interval: { type: Number, required: true, enum: [30, 60, 300, 600, 900], default: 60 },
    expectedStatusCode: integer(100, 599, 200),
    latencyThreshold: integer(1, 25000, 1000),
    timeout: integer(100, 25000, 10000),
    enabled: { type: Boolean, required: true, default: true },
    currentStatus: choice([...outcomes, 'PENDING', 'PAUSED'], function () {
      return this.enabled ? 'PENDING' : 'PAUSED'
    }),
    consecutiveFailures: integer(0, Number.MAX_SAFE_INTEGER, 0),
    firstFailureAt: Date,
    lastCheckedAt: Date,
    nextCheckAt: { type: Date, default: Date.now },
    leaseUntil: Date,
    leaseToken: { type: String, select: false },
  },
  options,
)
monitor.pre('validate', function () {
  if (this.enabled === (this.currentStatus === 'PAUSED')) {
    this.invalidate('currentStatus', 'Disabled monitors must be paused')
  }
  if (this.latencyThreshold > this.timeout) {
    this.invalidate('latencyThreshold', 'Threshold exceeds timeout')
  }
})
monitor.index({ enabled: 1, nextCheckAt: 1 })
monitor.index({ ownerId: 1, projectId: 1, currentStatus: 1 })

const check = new Schema(
  {
    ...monitorScope,
    statusCode: { type: Number, min: 100, max: 599, validate: Number.isInteger },
    responseTime: integer(0, Number.MAX_SAFE_INTEGER),
    status: choice(outcomes),
    errorType: text(80, false),
    errorMessage: text(500, false),
    checkedAt: { type: Date, required: true, default: Date.now },
  },
  options,
)
check.index({ checkedAt: 1 }, { expireAfterSeconds: retention * 86400 })
for (const scope of [{}, { projectId: 1 }, { monitorId: 1 }]) {
  check.index({ ownerId: 1, ...scope, checkedAt: -1, _id: -1 })
}

module.exports = { Monitor: model('Monitor', monitor), HealthCheck: model('HealthCheck', check) }
