const mongoose = require('mongoose')
const { once } = require('node:events')
const createApp = require('./app')
const createEngine = require('./services/engine')
const { logger } = require('./http')

async function start() {
  const engine = createEngine()
  const app = createApp({ engine })
  if (!process.env.MONGODB_URI) throw new Error('Missing MongoDB configuration')
  await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 10000 })
  const hello = await mongoose.connection.db.admin().command({ hello: 1 })
  if (!hello.setName && hello.msg !== 'isdbgrid') throw new Error('Replica set required')
  await Promise.all(Object.values(mongoose.models).map((model) => model.init()))
  const server = app.listen(Number(process.env.PORT || 4000), process.env.HOST || '127.0.0.1')
  await once(server, 'listening')
  const closeLive = require('./live')(server)
  const stopMailer = require('./services/mail').startMailer(process.env.JWT_SECRET)
  engine.start()
  logger.info({ port: server.address().port }, 'DeployGuard ready')

  async function shutdown() {
    await Promise.all([closeLive(), engine.stop(), stopMailer()])
    await mongoose.disconnect()
  }
  process.once('SIGINT', shutdown)
  process.once('SIGTERM', shutdown)
  return { server, shutdown }
}

if (require.main === module)
  start().catch(async (error) => {
    logger.error({ type: error.name }, 'Startup failed. Check JWT_SECRET, replica set URI and port')
    await mongoose.disconnect()
    process.exitCode = 1
  })
module.exports = start
