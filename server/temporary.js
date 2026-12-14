const { existsSync, mkdirSync } = require('node:fs')
const { join } = require('node:path')
const { homedir } = require('node:os')
const version = require('./package.json').config.mongodbMemoryServer.version
// A running Windows MongoDB executable cannot be replaced during a cache upgrade.
// Reuse the installed binary, never its data directory or port.
if (process.platform === 'win32') {
  // Keep temporary replicas off the system drive on split-drive workstations.
  const temp = join(__dirname, '..', 'node_modules', '.cache', 'mongodb-temp')
  mkdirSync(temp, { recursive: true })
  process.env.TEMP = temp
  process.env.TMP = temp
  const cached = join(
    homedir(),
    '.cache',
    'mongodb-binaries',
    'mongod-' + process.arch + '-win32-' + version + '.exe',
  )
  if (existsSync(cached)) process.env.MONGOMS_SYSTEM_BINARY ??= cached
}
process.env.MONGOMS_VERSION ??= version
module.exports = require('mongodb-memory-server-core')
