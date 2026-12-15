const {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  hkdfSync,
  createHash,
} = require('node:crypto')
const { User, Project } = require('../models/accounts')
const { Notification } = require('../models/events')
const { logger } = require('../http')

function keyFor(ownerId, email, secret) {
  return hkdfSync('sha256', secret, String(ownerId), 'web3forms:' + email, 32)
}
function encrypt(ownerId, email, value, secret) {
  const nonce = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', keyFor(ownerId, email, secret), nonce)
  return Buffer.concat([
    nonce,
    cipher.update(value, 'utf8'),
    cipher.final(),
    cipher.getAuthTag(),
  ]).toString('base64')
}
function decrypt(ownerId, { email, ciphertext }, secret) {
  const data = Buffer.from(ciphertext, 'base64')
  const decipher = createDecipheriv(
    'aes-256-gcm',
    keyFor(ownerId, email, secret),
    data.subarray(0, 12),
  )
  decipher.setAuthTag(data.subarray(-16))
  return Buffer.concat([decipher.update(data.subarray(12, -16)), decipher.final()]).toString()
}

function serverKey(user) {
  const { WEB3FORMS_EMAIL, WEB3FORMS_ACCESS_KEY } = process.env
  return WEB3FORMS_EMAIL?.trim().toLowerCase() === user.email
    ? WEB3FORMS_ACCESS_KEY?.trim()
    : undefined
}

function destinations(user, secret) {
  const targets = new Map()
  const primary = serverKey(user)
  if (primary) targets.set(user.email, primary)
  for (const entry of user.mail?.recipients || []) {
    try {
      targets.set(entry.email, decrypt(user._id, entry, secret))
    } catch {
      targets.set(entry.email, null)
    }
  }
  return targets
}

async function submit(key, subject, message, send = fetch) {
  const response = await send('https://api.web3forms.com/submit', {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(10000),
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ access_key: key, subject, from_name: 'DeployGuard', message }),
  })
  if (!response.ok || (await response.json()).success !== true)
    throw Error('Web3Forms rejected alert (HTTP ' + response.status + ')')
}
const fingerprint = (value) => createHash('sha256').update(value).digest('hex')
const labels = {
  outage: 'Service down',
  latency: 'Slow response',
  recovery: 'Service recovered',
  deployment: 'Deployment failed',
}
const clean = (value) => value.replace(/[\r\n<>]/g, ' ').slice(0, 500)

async function deliverOne(secret, send = submit) {
  // A committed notification doubles as a job. Expiring leases allow recovery after restarts.
  const job = await Notification.findOneAndUpdate(
    { mailDueAt: { $lte: new Date() } },
    {
      $set: { mailStatus: 'sending', mailDueAt: new Date(Date.now() + 90000) },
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
  const targets = destinations(user, secret)
  if (!targets.size) return finish('skipped')
  const subject = 'DeployGuard · ' + labels[job.type] + ' · ' + clean(project.name)
  const message = [
    clean(job.title),
    clean(job.message),
    project.environment,
    job.createdAt.toISOString(),
  ].join('\n')
  const accepted = new Set(job.mailAccepted)
  let errors = 0
  for (const key of new Set(targets.values())) {
    if (!key) {
      errors++
      continue
    }
    const token = fingerprint(key)
    if (accepted.has(token)) continue
    try {
      await send(key, subject, message)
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

function startMailer(secret) {
  let stopped = false
  let timer
  async function work() {
    let more = false
    try {
      more = await deliverOne(secret)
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
module.exports = { startMailer, deliverOne, encrypt, serverKey, destinations, submit }
