const mongoose = require('mongoose')
const { z } = require('zod')
const { Project } = require('./models/accounts')
const { Monitor, HealthCheck } = require('./models/monitoring')
const { Incident } = require('./models/events')
const { id, environment, name, scope, owned, required, page, fail } = require('./http')

const settings = z.strictObject({
  name,
  url: z.string().trim().min(1).max(2048),
  environment: environment.optional(),
  enabled: z.boolean().optional(),
  serviceType: z.enum(['Website', 'REST API']).optional(),
  method: z.enum(['GET', 'HEAD']).optional(),
  interval: z.number().int().optional(),
  timeout: z.number().int().optional(),
  latencyThreshold: z.number().int().optional(),
  expectedStatusCode: z.number().int().optional(),
})

module.exports = function monitors(api, engine, validateTarget) {
  api.get('/monitors', async (req, res) => res.json(await page(req, Monitor, scope(req))))
  api.post('/monitors', async (req, res) => {
    const { projectId, ...values } = settings.extend({ projectId: id }).parse(req.body)
    const ownerId = req.user._id
    const parent = { _id: projectId, ownerId }
    required(await Project.exists(parent))
    await validateTarget(values.url)
    const data = await mongoose.connection.transaction(async (session) => {
      // Touch the parent to serialize creation against concurrent project deletion.
      const project = required(
        await Project.findOneAndUpdate(parent, { $inc: { __v: 1 } }, { session }),
      )
      return new Monitor({ environment: project.environment, ...values, projectId, ownerId }).save({
        session,
      })
    })
    res.status(201).json({ data })
  })

  api.get('/monitors/:id', async (req, res) => {
    res.json({ data: required(await Monitor.findOne(owned(req))) })
  })

  async function update(req, res, changes) {
    if (!Object.keys(changes).length) fail(400, 'No changes supplied')
    const filter = owned(req)
    required(await Monitor.exists(filter))
    if (changes.url) await validateTarget(changes.url)
    const data = await mongoose.connection.transaction(async (session) => {
      const monitor = required(await Monitor.findOne(filter).session(session))
      if (Object.keys(changes).every((key) => monitor[key] === changes[key])) return monitor
      const reset = Object.keys(changes).some(
        (key) => !['name', 'interval', 'serviceType'].includes(key),
      )
      monitor.set(changes)
      if (reset) {
        monitor.set({
          currentStatus: monitor.enabled ? 'PENDING' : 'PAUSED',
          nextCheckAt: new Date(),
          firstFailureAt: null,
          consecutiveFailures: 0,
          leaseToken: null,
          leaseUntil: null,
        })
      }
      await monitor.save({ session })
      return monitor
    })
    res.json({ data })
  }
  api.patch('/monitors/:id', (req, res) => update(req, res, settings.partial().parse(req.body)))
  api.post('/monitors/:id/pause', (req, res) => update(req, res, { enabled: false }))
  api.post('/monitors/:id/resume', (req, res) => update(req, res, { enabled: true }))
  api.post('/monitors/:id/check', async (req, res) => {
    const filter = owned(req)
    required(await Monitor.exists(filter))
    res.json({ data: await engine.manual(filter) })
  })
  api.get('/monitors/:id/history', async (req, res) => {
    const { ownerId, _id } = required(await Monitor.findOne(owned(req)))
    res.json(await page(req, HealthCheck, { ownerId, monitorId: _id }, 'checkedAt'))
  })
  api.delete('/monitors/:id', async (req, res) => {
    const { ownerId, _id } = owned(req)
    if (req.get('X-Confirm-Delete') !== req.params.id) fail(400, 'Confirm monitor ID')
    await mongoose.connection.transaction(async (session) => {
      required(await Monitor.findOneAndDelete({ ownerId, _id }, { session }))
      await HealthCheck.deleteMany({ ownerId, monitorId: _id }, { session })
      await Incident.deleteMany({ ownerId, monitorId: _id }, { session })
    })
    res.sendStatus(204)
  })
}
