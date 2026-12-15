const { z } = require('zod')
const { rateLimit } = require('express-rate-limit')
const { User } = require('./models/accounts')
const { fail, required } = require('./http')
const { destinations, serverKey, encrypt, submit } = require('./services/mail')

const address = z.string().trim().toLowerCase().email().max(254)
const options = z.strictObject({
  enabled: z.boolean(),
  recipients: z
    .array(z.strictObject({ email: address, key: z.string().trim().uuid().optional() }))
    .max(6),
})
function settings(user, secret) {
  const targets = destinations(user, secret)
  return {
    enabled: user.mail?.enabled ?? Boolean(serverKey(user)),
    primary: user.email,
    recipients: Array.from(targets, ([email, key]) => ({
      email,
      managed: email === user.email && Boolean(serverKey(user)),
      valid: Boolean(key),
    })),
  }
}

module.exports = function emailRoutes(api, secret) {
  const load = async (req) => required(await User.findById(req.user._id).select('+mail'))
  api.get('/email-alerts', async (req, res) =>
    res.json({ data: settings(await load(req), secret) }),
  )
  api.put('/email-alerts', async (req, res) => {
    const { enabled, recipients } = options.parse(req.body)
    const user = await load(req)
    const configured = serverKey(user)
    const existing = destinations(user, secret)
    const emails = new Set(configured ? [user.email] : [])
    const keys = new Set(configured ? [configured] : [])
    const saved = recipients.map(({ email, key }) => {
      if (emails.has(email)) fail(400, 'Enter each address once')
      const value = key || existing.get(email)
      if (!value) fail(400, 'Each new inbox needs its own Web3Forms key')
      if (keys.has(value)) fail(400, 'Each inbox must use a different key')
      emails.add(email)
      keys.add(value)
      return { email, ciphertext: encrypt(user._id, email, value, secret) }
    })
    if (enabled && !emails.has(user.email)) fail(400, 'Connect your account inbox first')
    if (emails.size > 6) fail(400, 'Add up to five extra inboxes')
    user.mail = { enabled, recipients: saved }
    await user.save()
    res.json({ data: settings(user, secret) })
  })
  api.post(
    '/email-alerts/test',
    rateLimit({
      windowMs: 600000,
      limit: 5,
      keyGenerator: (req) => req.user.id,
      handler: () => fail(429, 'Please wait before testing again'),
    }),
    async (req, res) => {
      const { email } = z.strictObject({ email: address }).parse(req.body)
      const key = destinations(await load(req), secret).get(email)
      if (!key) fail(400, 'Save a valid inbox first')
      try {
        await submit(
          key,
          'DeployGuard test alert',
          'This is a test of your email alerts. No incident has occurred.',
        )
      } catch (error) {
        if (error.message === 'Web3Forms rejected alert (HTTP 403)')
          fail(
            502,
            'Web3Forms denied access. Ask support to enable server-side submissions for this server IP.',
          )
        fail(502, 'Web3Forms did not confirm the test. Check the key and provider settings.')
      }
      res.json({ data: { accepted: true } })
    },
  )
}
