const { z } = require('zod')
const { Incident, Notification } = require('./models/events')
const { owned, required, scope, page, fail } = require('./http')

function timeline(item) {
  const events = [
    { at: item.startedAt, type: 'First failure' },
    { at: item.detectedAt, type: 'Opened' },
    ...item.notes.map((note) => ({ at: note.createdAt, type: 'Note', text: note.text })),
  ]
  if (item.acknowledgedAt) events.push({ at: item.acknowledgedAt, type: 'Acknowledged' })
  if (item.resolvedAt) events.push({ at: item.resolvedAt, type: 'Resolved' })
  return events.sort((a, b) => a.at - b.at)
}

module.exports = function events(api) {
  api.get('/incidents', async (req, res) => {
    const filter = scope(req)
    if (req.query.status)
      filter.status = z.enum(['Open', 'Acknowledged', 'Resolved']).parse(req.query.status)
    res.json(await page(req, Incident, filter, 'detectedAt'))
  })
  api.get('/incidents/:id', async (req, res) => {
    const item = required(await Incident.findOne(owned(req)).lean())
    res.json({ data: { ...item, timeline: timeline(item) } })
  })
  api.patch('/incidents/:id/acknowledge', async (req, res) => {
    const filter = owned(req)
    required(await Incident.exists(filter))
    const data = await Incident.findOneAndUpdate(
      { ...filter, status: 'Open' },
      { status: 'Acknowledged', acknowledgedAt: new Date() },
      { returnDocument: 'after' },
    )
    if (!data) fail(409, 'Incident is no longer open')
    res.json({ data })
  })
  api.post('/incidents/:id/notes', async (req, res) => {
    const note = z.strictObject({ text: z.string().trim().min(1).max(2000) }).parse(req.body)
    const data = await Incident.findOneAndUpdate(
      owned(req),
      { $push: { notes: note } },
      { returnDocument: 'after' },
    )
    res.status(201).json({ data: required(data) })
  })
  api.get('/notifications', async (req, res) => {
    const filter = scope(req)
    const unread = await Notification.countDocuments({ ...filter, read: false })
    res.json({ ...(await page(req, Notification, filter)), unread })
  })
  api.patch('/notifications/read-all', async (req, res) => {
    const result = await Notification.updateMany({ ...scope(req), read: false }, { read: true })
    res.json({ data: { updated: result.modifiedCount } })
  })
  api.patch('/notifications/:id/read', async (req, res) => {
    const data = await Notification.findOneAndUpdate(
      owned(req),
      { read: true },
      { returnDocument: 'after' },
    )
    res.json({ data: required(data) })
  })
}
