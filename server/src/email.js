const { z } = require('zod')
const { rateLimit } = require('express-rate-limit')
const { User } = require('./models/accounts')
const { fail, required } = require('./http')
const { configured, destinations, submit } = require('./services/mail')
const address = z.string().trim().toLowerCase().email().max(254)
function settings(user) {
  return {
    enabled: user.mail?.enabled ?? true,
    primary: user.email,
    configured: configured(),
    recipients: destinations(user).slice(1),
  }
}
module.exports = function emailRoutes(api) {
  const load = async (req) => required(await User.findById(req.user._id).select('+mail'))
  api.get('/email-alerts', async (req, res) => res.json({ data: settings(await load(req)) }))
  api.put('/email-alerts', async (req, res) => {
    const { enabled, recipients } = z
      .strictObject({ enabled: z.boolean(), recipients: z.array(address).max(5) })
      .parse(req.body)
    const user = await load(req)
    if (new Set([user.email, ...recipients]).size !== recipients.length + 1)
      fail(400, 'Enter each email only once')
    user.mail = { enabled, recipients: recipients.map((email) => ({ email })) }
    await user.save()
    res.json({ data: settings(user) })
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
      if (!destinations(await load(req)).includes(email)) fail(400, 'Save this inbox first')
      if (!configured()) fail(503, 'Configure the server email sender first')
      try {
        await submit(
          email,
          'DeployGuard test alert',
          'This is a test of your email alerts. No incident has occurred.',
        )
      } catch {
        fail(502, 'Email submission failed. Check the server SMTP settings.')
      }
      res.json({ data: { accepted: true } })
    },
  )
}
