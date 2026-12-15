const { Server } = require('socket.io')
const parseCookie = require('cookie-parser')()
const jwt = require('jsonwebtoken')
const mongoose = require('mongoose')
const { User } = require('./models/accounts')
const { logger } = require('./http')

const watched = [
  'healthchecks',
  'incidents',
  'deployments',
  'notifications',
  'monitors',
  'projects',
  'users',
]
module.exports = function live(
  server,
  {
    secret = process.env.JWT_SECRET,
    origin = process.env.CLIENT_ORIGIN || 'http://localhost:5173',
  } = {},
) {
  const io = new Server(server, {
    transports: ['websocket'],
    maxHttpBufferSize: 8192,
    allowRequest: (req, done) => done(null, req.headers.origin === origin),
  })
  io.engine.use(parseCookie)
  io.use(async (socket, next) => {
    try {
      const ticket = socket.handshake.auth?.ticket
      const claims = ticket
        ? jwt.verify(ticket, secret + ':live', {
            algorithms: ['HS256'],
            audience: 'deployguard-live',
          })
        : jwt.verify(socket.request.cookies.dg, secret, { algorithms: ['HS256'] })
      const expiry = ticket ? claims.sessionExpiry : claims.exp
      if (!Number.isFinite(expiry) || expiry * 1000 <= Date.now()) throw Error()
      if (!(await User.exists({ _id: claims.sub, sessionVersion: claims.v }))) throw Error()
      socket.data.owner = claims.sub
      socket.data.expires = expiry * 1000
      next()
    } catch {
      next(new Error('Unauthorized'))
    }
  })
  io.on('connection', (socket) => {
    socket.join(socket.data.owner)
    const expiry = setTimeout(
      () => socket.disconnect(true),
      Math.max(0, socket.data.expires - Date.now()),
    )
    socket.once('disconnect', () => clearTimeout(expiry))
  })

  // Database change events arrive only after transaction commit.
  const changes = mongoose.connection.db.watch(
    [
      {
        $match: {
          'ns.coll': { $in: watched },
          operationType: { $in: ['insert', 'update', 'replace'] },
        },
      },
    ],
    { fullDocument: 'updateLookup' },
  )
  changes.on('change', (event) => {
    const doc = event.fullDocument
    if (!doc) return
    const type = event.ns.coll
    if (type === 'users') {
      if (event.updateDescription?.updatedFields?.sessionVersion != null)
        io.in(String(doc._id)).disconnectSockets(true)
      return
    }
    if (!doc.ownerId) return
    const message = { type, id: String(doc._id) }
    if (type === 'notifications' && event.operationType === 'insert') message.alert = doc.title
    io.to(String(doc.ownerId)).emit('change', message)
  })
  changes.on('error', (error) => {
    logger.error({ type: error.name }, 'Change stream unavailable')
    io.emit('stale')
  })
  return async () => {
    await changes.close()
    await io.close()
  }
}
