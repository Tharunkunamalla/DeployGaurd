const mongoose = require('mongoose')
const { z } = require('zod')
const { Project } = require('./models/accounts')
const { Monitor, HealthCheck } = require('./models/monitoring')
const { Incident, Deployment, Notification } = require('./models/events')
const { environment, name, owned, required, page, fail } = require('./http')

const fields = z.strictObject({
  name,
  environment: environment.optional(),
  description: z.string().trim().max(1000).optional(),
  repository: z
    .string()
    .trim()
    .max(200)
    .regex(/^[\w.-]+\/[\w.-]+$/)
    .nullable()
    .optional(),
  deployWorkflow: z.string().trim().max(200).optional(),
})

module.exports = function projects(api) {
  api.get('/projects', async (req, res) =>
    res.json(await page(req, Project, { ownerId: req.user._id })),
  )
  api.post('/projects', async (req, res) => {
    const data = await Project.create({ ...fields.parse(req.body), ownerId: req.user._id })
    res.status(201).json({ data })
  })
  api.get('/projects/:id', async (req, res) => {
    res.json({ data: required(await Project.findOne(owned(req))) })
  })
  api.patch('/projects/:id', async (req, res) => {
    const changes = fields.partial().parse(req.body)
    if (!Object.keys(changes).length) fail(400, 'No changes supplied')
    const filter = owned(req)
    const update = { $set: changes }
    if (Object.hasOwn(changes, 'repository')) {
      const current = required(await Project.findOne(filter))
      filter.repository = current.repository ?? null
      if ((changes.repository?.toLowerCase() || null) !== (current.repository || null))
        update.$unset = { integrationId: 1 }
    }
    const data = await Project.findOneAndUpdate(filter, update, {
      returnDocument: 'after',
      runValidators: true,
    })
    res.json({ data: required(data) })
  })
  api.delete('/projects/:id', async (req, res) => {
    const { ownerId, _id } = owned(req)
    if (req.get('X-Confirm-Delete') !== req.params.id) fail(400, 'Confirm project ID')
    await mongoose.connection.transaction(async (session) => {
      required(await Project.findOneAndDelete({ ownerId, _id }, { session }))
      for (const Model of [Monitor, HealthCheck, Incident, Deployment, Notification]) {
        await Model.deleteMany({ ownerId, projectId: _id }, { session })
      }
    })
    res.sendStatus(204)
  })
}
