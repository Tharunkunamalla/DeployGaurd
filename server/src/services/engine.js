const mongoose = require('mongoose')
const { randomUUID } = require('node:crypto')
const { Monitor, HealthCheck } = require('../models/monitoring')
const { probe } = require('./probe')
const { fail, logger } = require('../http')

function createEngine({ check = probe, evaluate = require('./incidents'), concurrency = 6 } = {}) {
  let running = 0
  const local = new Set()
  let timer

  async function run(filter = null) {
    if (running >= concurrency) {
      if (filter) fail(409, 'Check workers busy')
      return null
    }
    running++
    const token = randomUUID()
    let key
    try {
      const now = new Date()
      const monitor = await Monitor.findOneAndUpdate(
        {
          ...(filter || { nextCheckAt: { $lte: now }, _id: { $nin: [...local] } }),
          enabled: true,
          $or: [{ leaseUntil: null }, { leaseUntil: { $lte: now } }],
        },
        {
          $set: { leaseToken: token, leaseUntil: new Date(+now + 60000) },
        },
        { sort: { nextCheckAt: 1 }, returnDocument: 'after' },
      )
      if (!monitor) {
        if (filter) fail(409, 'Monitor paused or already running')
        return null
      }
      key = monitor.id
      local.add(key)
      const outcome = await check(monitor)
      const checkedAt = new Date()
      const { ownerId, projectId, _id: monitorId } = monitor
      return await mongoose.connection.transaction(async (session) => {
        const current = await Monitor.findOne({
          _id: monitorId,
          leaseToken: token,
          enabled: true,
        }).session(session)
        if (!current) return null
        const previous = current.currentStatus
        current.currentStatus = outcome.status
        current.lastCheckedAt = checkedAt
        current.nextCheckAt = new Date(+checkedAt + current.interval * 1000)
        current.leaseUntil = null
        current.set('leaseToken', null)
        if (outcome.status === 'DOWN') {
          current.consecutiveFailures++
          current.firstFailureAt ||= checkedAt
        } else {
          current.consecutiveFailures = 0
          current.firstFailureAt = undefined
        }
        await current.save({ session })
        const sample = await new HealthCheck({
          ...outcome,
          ownerId,
          projectId,
          monitorId,
          checkedAt,
        }).save({ session })
        await evaluate(current, sample, previous, session)
        return sample
      })
    } finally {
      if (key) local.delete(key)
      running--
    }
  }

  async function manual(filter) {
    if (local.has(String(filter._id))) fail(409, 'Check in progress')
    return (await run(filter)) || fail(409, 'Monitor changed during check')
  }

  async function tick() {
    try {
      const count = concurrency - running
      await Promise.all(Array.from({ length: count }, () => run()))
    } catch (error) {
      logger.error({ type: error.name }, 'Scheduler tick failed')
    }
  }

  function start() {
    if (!timer) {
      timer = setInterval(tick, 2000)
      tick()
    }
  }

  async function stop() {
    clearInterval(timer)
    timer = null
    while (running) await new Promise((resolve) => setTimeout(resolve, 50))
  }

  return { manual, tick, start, stop }
}

module.exports = createEngine
