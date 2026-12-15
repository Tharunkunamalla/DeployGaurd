const express = require('express')
const mongoose = require('mongoose')
const helmet = require('helmet')
const cors = require('cors')
const { rateLimit } = require('express-rate-limit')
const { errors, fail } = require('./http')
const auth = require('./auth')
const projects = require('./projects')

module.exports = function createApp({
  engine = require('./services/engine')(),
  validateTarget = require('./services/probe').validateTarget,
  secret = process.env.JWT_SECRET,
  origin = process.env.CLIENT_ORIGIN || 'http://localhost:5173',
} = {}) {
  const app = express()
  const api = express.Router()
  app.use(helmet(), cors({ origin, credentials: true }), require('cookie-parser')())
  app.use('/api', api)
  api.get('/health', (req, res) => {
    const ready = mongoose.connection.readyState === 1
    res.status(ready ? 200 : 503).json({ data: { ready } })
  })
  api.use(rateLimit({ windowMs: 60000, limit: 180, handler: () => fail(429, 'Try again later') }))
  require('./github').webhook(api, secret)
  api.use((req, res, next) => {
    res.set('Cache-Control', 'no-store')
    if (
      !['GET', 'HEAD', 'OPTIONS'].includes(req.method) &&
      (req.get('Origin') !== origin || req.get('X-CSRF') !== '1')
    )
      fail(403, 'Invalid request origin or header')
    next()
  })
  api.use(express.json({ limit: '32kb' }))
  auth(api, secret, process.env.NODE_ENV === 'production')
  require('./email')(api, secret)
  projects(api)
  require('./github').routes(api, secret)
  require('./monitors')(api, engine, validateTarget)
  require('./events')(api)
  require('./services/analytics').routes(api)
  app.use(() => fail(404, 'Route not found'))
  app.use(errors)
  return app
}
