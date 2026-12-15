const {
  Schema,
  model,
  text,
  choice,
  ref,
  projectScope,
  monitorScope,
  options,
} = require('./fields')

const active = ['Open', 'Acknowledged']
const incident = new Schema(
  {
    ...monitorScope,
    title: text(200),
    severity: choice(['Warning', 'Critical'], 'Critical'),
    status: choice([...active, 'Resolved'], 'Open'),
    failureCategory: text(100),
    details: text(500, false),
    startedAt: { type: Date, required: true },
    detectedAt: { type: Date, required: true, default: Date.now },
    acknowledgedAt: Date,
    resolvedAt: Date,
    duration: { type: Number, min: 0 },
    relatedDeploymentId: ref('Deployment', false),
    notes: [{ text: text(2000), createdAt: { type: Date, default: Date.now } }],
    recommendations: [String],
  },
  options,
)
incident.index(
  { monitorId: 1 },
  {
    unique: true,
    partialFilterExpression: { status: { $in: active } },
  },
)
incident.index({ ownerId: 1, status: 1, detectedAt: -1, _id: -1 })

const deployment = new Schema(
  {
    ...projectScope,
    repository: text(200),
    deliveryId: text(100),
    event: choice(['workflow_run', 'deployment_status']),
    isDeployment: { type: Boolean, default: false },
    commitSha: text(64),
    commitMessage: text(2000, false),
    branch: text(255, false),
    workflowName: text(255, false),
    workflowRunId: String,
    workflowUrl: { ...text(2048, false), match: /^https:\/\/github\.com\// },
    environment: text(255, false),
    fingerprint: { type: String, select: false },
    eventKey: { type: String, select: false },
    status: text(50),
    conclusion: text(50, false),
    eventAt: { type: Date, required: true },
    deployedAt: Date,
    receivedAt: { type: Date, default: Date.now },
  },
  options,
)
for (const field of ['fingerprint', 'eventKey']) {
  deployment.index(
    { projectId: 1, [field]: 1 },
    { unique: true, partialFilterExpression: { [field]: { $type: 'string' } } },
  )
}
deployment.index({ projectId: 1, deliveryId: 1 }, { unique: true })
deployment.index({ ownerId: 1, projectId: 1, environment: 1, deployedAt: -1 })
deployment.index({ ownerId: 1, eventAt: -1, _id: -1 })

const notification = new Schema(
  {
    ...projectScope,
    type: choice(['outage', 'recovery', 'latency', 'deployment']),
    title: text(200),
    message: text(1000),
    read: { type: Boolean, default: false },
    mailStatus: choice(
      ['queued', 'sending', 'accepted', 'partial', 'failed', 'skipped'],
      function () {
        return this.isNew ? 'queued' : 'skipped'
      },
    ),
    mailDueAt: { type: Date, default: Date.now, select: false },
    mailAttempts: { type: Number, default: 0, select: false },
    mailAccepted: { type: [String], select: false },
    eventKey: text(200),
  },
  options,
)
notification.index({ ownerId: 1, eventKey: 1 }, { unique: true })
notification.index({ mailDueAt: 1 }, { sparse: true })
notification.index({ ownerId: 1, read: 1, createdAt: -1, _id: -1 })

module.exports = {
  Incident: model('Incident', incident),
  Deployment: model('Deployment', deployment),
  Notification: model('Notification', notification),
}
