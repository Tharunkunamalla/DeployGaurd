const { z } = require('zod')
const { Types } = require('mongoose')
const logger = require('pino')({ level: process.env.LOG_LEVEL || 'info' })

const id = z
  .string()
  .regex(/^[a-f\d]{24}$/i)
  .transform((value) => new Types.ObjectId(value))
const environment = z.enum(['Development', 'Staging', 'Production'])
const name = z.string().trim().min(1).max(100)
const fail = (status, message) => {
  throw Object.assign(new Error(message), { publicStatus: status })
}
const required = (value) => value ?? fail(404, 'Resource not found')
const owned = (req) => ({ ownerId: req.user._id, _id: id.parse(req.params.id) })
function scope(req) {
  const filter = { ownerId: req.user._id }
  if (req.query.projectId !== undefined) filter.projectId = id.parse(req.query.projectId)
  return filter
}

async function page(req, Model, filter, field = 'createdAt') {
  const limit = z.coerce
    .number()
    .int()
    .min(1)
    .max(100)
    .parse(req.query.limit ?? 25)
  if (req.query.cursor !== undefined) {
    const [time, key] = z
      .tuple([z.coerce.number().int().positive().max(8640000000000000), id])
      .parse(z.string().max(50).parse(req.query.cursor).split('.'))
    filter.$or = [
      { [field]: { $lt: new Date(time) } },
      { [field]: new Date(time), _id: { $lt: key } },
    ]
  }
  const data = await Model.find(filter)
    .sort({ [field]: -1, _id: -1 })
    .limit(limit + 1)
  const more = data.length > limit
  if (more) data.pop()
  const last = data.at(-1)
  return { data, nextCursor: more ? last[field].getTime() + '.' + last.id : null }
}

function errors(error, req, res, next) {
  if (res.headersSent) return next(error)
  let status = error.publicStatus || 500
  let message = error.publicStatus ? error.message : 'Internal server error'
  if (
    error instanceof z.ZodError ||
    error.name === 'ValidationError' ||
    error.type === 'entity.parse.failed'
  ) {
    status = 400
    const field = error.issues?.[0]?.path[0] || Object.keys(error.errors || {})[0]
    message = field ? 'Invalid field ' + field : 'Invalid request'
  } else if (error.code === 11000 || error.name === 'VersionError') {
    status = 409
    message = 'Record already exists or changed'
  } else if (error.status === 413) {
    status = 413
    message = 'Payload too large'
  }
  if (status >= 500) logger.error({ type: error.name, route: req.route?.path }, 'Request failed')
  res.status(status).json({ error: { code: status, message } })
}

module.exports = { id, environment, name, fail, required, owned, scope, page, errors, logger }
