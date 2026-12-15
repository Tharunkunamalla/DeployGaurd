const bcrypt = require('bcrypt')
const jwt = require('jsonwebtoken')
const { z } = require('zod')
const { rateLimit } = require('express-rate-limit')
const { User } = require('./models/accounts')
const { fail } = require('./http')

const credentials = z.strictObject({
  email: z.string().trim().toLowerCase().email().max(254),
  password: z
    .string()
    .min(10)
    .refine((value) => Buffer.byteLength(value) <= 72),
})
const registration = credentials.extend({ name: z.string().trim().min(1).max(80) })
const profile = ({ _id, name, email, preferences, createdAt }) => ({
  _id,
  name,
  email,
  preferences,
  createdAt,
})

function auth(api, secret, secure) {
  if (!secret || Buffer.byteLength(secret) < 32)
    throw new Error('JWT_SECRET needs at least 32 bytes')
  const cookie = { httpOnly: true, secure, sameSite: 'strict', path: '/' }
  const limit = rateLimit({
    windowMs: 900000,
    limit: 25,
    handler: () => fail(429, 'Try again later'),
  })
  function issue(res, user, status) {
    const token = jwt.sign({ v: user.sessionVersion }, secret, {
      subject: user.id,
      expiresIn: '8h',
      algorithm: 'HS256',
    })
    res
      .cookie('dg', token, { ...cookie, maxAge: 28800000 })
      .status(status)
      .json({ data: profile(user) })
  }
  api.post('/auth/register', limit, async (req, res) => {
    const { name, email, password } = registration.parse(req.body)
    const user = await User.create({ name, email, passwordHash: await bcrypt.hash(password, 12) })
    issue(res, user, 201)
  })
  api.post('/auth/login', limit, async (req, res) => {
    const { email, password } = credentials.parse(req.body)
    const user = await User.findOne({ email }).select('+passwordHash +sessionVersion')
    if (!user || !(await bcrypt.compare(password, user.passwordHash)))
      fail(401, 'Invalid credentials')
    issue(res, user, 200)
  })
  api.use(async (req, res, next) => {
    let claims
    try {
      claims = jwt.verify(req.cookies.dg, secret, { algorithms: ['HS256'] })
    } catch {
      fail(401, 'Sign in required')
    }
    req.user = await User.findOne({ _id: claims.sub, sessionVersion: claims.v })
    if (!req.user) fail(401, 'Session expired')
    req.sessionClaims = claims
    next()
  })
  api.post('/auth/live', (req, res) => {
    const { sub, v, exp } = req.sessionClaims
    const ticket = jwt.sign({ v, sessionExpiry: exp }, secret + ':live', {
      subject: sub,
      audience: 'deployguard-live',
      expiresIn: 60,
      algorithm: 'HS256',
    })
    res.json({ data: { ticket } })
  })
  api.get('/auth/me', (req, res) => res.json({ data: profile(req.user) }))
  api.post('/auth/logout', async (req, res) => {
    await User.updateOne({ _id: req.user._id }, { $inc: { sessionVersion: 1 } })
    res.clearCookie('dg', cookie).sendStatus(204)
  })
}

module.exports = auth
