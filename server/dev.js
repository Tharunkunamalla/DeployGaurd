const { randomBytes } = require('node:crypto')
const { MongoMemoryReplSet } = require('./temporary')

async function dev() {
  if (process.env.NODE_ENV === 'production')
    throw new Error('Temporary database is development only')
  const db = await MongoMemoryReplSet.create({ replSet: { count: 1 } })
  try {
    process.env.MONGODB_URI = db.getUri()
    process.env.JWT_SECRET = randomBytes(32).toString('hex')
    process.env.HOST = '127.0.0.1'
    const { server } = await require('./src/server')()
    if (process.argv.includes('--seed')) {
      const email = await require('./seed')(process.env.SAMPLE_PASSWORD)
      console.log('Synthetic checks loaded for ' + email)
    }
    console.log('Temporary local database. Data is discarded on exit.')
    await new Promise((resolve) => server.once('close', resolve))
  } finally {
    await db.stop()
  }
}

dev().catch(() => {
  console.error(
    'Could not start the development API. Check MongoDB access, the port and SAMPLE_PASSWORD when seeding.',
  )
  process.exit(1)
})
