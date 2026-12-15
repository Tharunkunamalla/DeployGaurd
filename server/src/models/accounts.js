const { Schema, model, text, ref, environment, options } = require('./fields')

const user = new Schema(
  {
    name: text(80),
    email: { ...text(254), lowercase: true, unique: true, match: /^[^\s@]+@[^\s@]+\.[^\s@]+$/ },
    sessionVersion: { type: Number, default: 0, select: false },
    passwordHash: { ...text(100), select: false },
    preferences: { liveAlerts: { type: Boolean, default: true } },
    mail: {
      type: new Schema(
        {
          enabled: Boolean,
          recipients: [{ email: String, ciphertext: String }],
        },
        { _id: false },
      ),
      select: false,
    },
  },
  {
    ...options,
    toJSON: {
      transform: (_, result) => {
        delete result.passwordHash
        delete result.sessionVersion
        delete result.mail
      },
    },
  },
)

const project = new Schema(
  {
    ownerId: ref('User'),
    name: text(100),
    description: text(1000, false),
    environment,
    repository: { ...text(200, false), lowercase: true, match: /^[\w.-]+\/[\w.-]+$/ },
    deployWorkflow: text(200, false),
    integrationId: { type: String, unique: true, sparse: true },
  },
  options,
)
project.index({ ownerId: 1, createdAt: -1, _id: -1 })

module.exports = { User: model('User', user), Project: model('Project', project) }
