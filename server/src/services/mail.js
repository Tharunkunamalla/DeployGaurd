const { createHash } = require('node:crypto')
const nodemailer = require('nodemailer')
const { User, Project } = require('../models/accounts')
const { Notification } = require('../models/events')
const { logger } = require('../http')

function configured() {
  return ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASS', 'SMTP_FROM'].every((name) =>
    Boolean(process.env[name]?.trim()),
  )
}
function destinations(user) {
  return [
    ...new Set(
      [user.email, ...(user.mail?.recipients || []).map((r) => r.email)].map((email) =>
        email.trim().toLowerCase(),
      ),
    ),
  ]
}
let transport
async function submit(email, subject, text) {
  if (!configured()) throw Error('Mail sender unavailable')
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM } = process.env
  const port = Number(SMTP_PORT || 587)
  transport ??= nodemailer.createTransport({
    host: SMTP_HOST,
    port,
    secure: port === 465,
    requireTLS: true,
    auth: { user: SMTP_USER, pass: SMTP_PASS },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
    disableFileAccess: true,
    disableUrlAccess: true,
  })
  await transport.sendMail({ from: SMTP_FROM, to: { address: email, name: '' }, subject, text })
}
const fingerprint = (value) => createHash('sha256').update(value).digest('hex')
const labels = {
  outage: 'Service down',
  latency: 'Slow response',
  recovery: 'Service recovered',
  deployment: 'Deployment failed',
}
const clean = (value) => value.replace(/[\r\n<>]/g, ' ').slice(0, 1000)

async function deliverOne(send = submit) {
  // A committed notification doubles as a job. Expiring leases allow recovery after restarts.
  const job = await Notification.findOneAndUpdate(
    { mailDueAt: { $lte: new Date() } },
    {
      $set: { mailStatus: 'sending', mailDueAt: new Date(Date.now() + 300000) },
      $inc: { mailAttempts: 1 },
    },
    { sort: { mailDueAt: 1 }, returnDocument: 'after' },
  ).select('+mailAccepted +mailAttempts')
  if (!job) return false
  const filter = { _id: job._id, mailAttempts: job.mailAttempts }
  async function finish(mailStatus) {
    await Notification.updateOne(filter, { $set: { mailStatus }, $unset: { mailDueAt: 1 } })
    return true
  }
  const [user, project] = await Promise.all([
    User.findById(job.ownerId).select('+mail'),
    Project.findOne({ _id: job.projectId, ownerId: job.ownerId }),
  ])
  if (!project || !user || user.mail?.enabled === false) return finish('skipped')
  const targets = destinations(user)
  if (send === submit && !configured()) return finish('failed')
  const subject = 'DeployGuard · ' + labels[job.type] + ' · ' + clean(project.name)
  const message = [
    clean(job.title),
    clean(job.message),
    'Project · ' + clean(project.name),
    'Environment · ' + project.environment,
    job.createdAt.toISOString(),
  ].join('\n')
  const accepted = new Set(job.mailAccepted)
  let errors = 0
  for (const email of targets) {
    const token = fingerprint(email)
    if (accepted.has(token)) continue
    try {
      await send(email, subject, message)
    } catch {
      errors++
      continue
    }
    accepted.add(token)
    await Notification.updateOne(filter, { $addToSet: { mailAccepted: token } })
  }
  if (!errors) return finish('accepted')
  if (job.mailAttempts >= 3) return finish(accepted.size ? 'partial' : 'failed')
  await Notification.updateOne(filter, {
    $set: { mailStatus: 'queued', mailDueAt: new Date(Date.now() + 30000 * job.mailAttempts) },
  })
  return true
}

function startMailer() {
  let stopped = false
  let timer
  async function work() {
    let more = false
    try {
      more = await deliverOne()
    } catch (error) {
      logger.error({ type: error.name }, 'Email worker failed')
    }
    if (!stopped)
      timer = setTimeout(
        () => {
          active = work()
        },
        more ? 250 : 5000,
      )
  }
  let active = work()
  return () => {
    stopped = true
    clearTimeout(timer)
    return active
  }
}
module.exports = { startMailer, deliverOne, configured, destinations, submit }
