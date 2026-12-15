const { z } = require('zod')
const { Project } = require('../models/accounts')
const { Monitor, HealthCheck } = require('../models/monitoring')
const { Incident, Deployment } = require('../models/events')
const { required, owned, scope } = require('../http')

const ranges = { '1h': [60, 1], '24h': [1440, 60], '7d': [10080, 360], '30d': [43200, 1440] }
const availability = (success, total) => (total ? (success / total) * 100 : null)

// Nearest rank over a sorted latency histogram avoids loading every check into Node.
function percentile(histogram, total) {
  let rank = Math.ceil(total * 0.95)
  for (const { _id, count } of histogram) {
    rank -= count
    if (rank <= 0) return _id
  }
  return null
}

async function analytics(filter, range, end = new Date()) {
  const [minutes, binSize] = ranges[z.enum(Object.keys(ranges)).parse(range ?? '24h')]
  const start = new Date(+end - minutes * 60000)
  const window = { $gte: start, $lt: end }
  const bucket = (date) => ({ $dateTrunc: { date, unit: 'minute', binSize } })
  const match = { $match: { ...filter, checkedAt: window } }
  const [rows, histogram, incidents, downtime] = await Promise.all([
    HealthCheck.aggregate([
      match,
      {
        $group: {
          _id: { at: bucket('$checkedAt'), code: '$statusCode', status: '$status' },
          count: { $sum: 1 },
          elapsed: { $sum: '$responseTime' },
        },
      },
      { $sort: { '_id.at': 1 } },
    ]).allowDiskUse(true),
    HealthCheck.aggregate([
      match,
      { $group: { _id: '$responseTime', count: { $sum: 1 } } },
      { $sort: { _id: 1 } },
    ]).allowDiskUse(true),
    Incident.aggregate([
      { $match: { ...filter, detectedAt: window } },
      { $group: { _id: bucket('$detectedAt'), count: { $sum: 1 } } },
      { $sort: { _id: 1 } },
    ]),
    Incident.aggregate([
      {
        $match: {
          ...filter,
          startedAt: { $lt: end },
          $or: [{ resolvedAt: null }, { resolvedAt: { $gt: start } }],
        },
      },
      {
        $group: {
          _id: null,
          duration: {
            $sum: {
              $subtract: [
                { $min: [{ $ifNull: ['$resolvedAt', end] }, end] },
                { $max: ['$startedAt', start] },
              ],
            },
          },
        },
      },
    ]),
  ])
  const history = new Map()
  const httpCodes = {}
  let total = 0,
    failed = 0,
    elapsed = 0
  for (const {
    _id: { at, code, status },
    count,
    elapsed: ms,
  } of rows) {
    const key = code ?? 'network'
    httpCodes[key] = (httpCodes[key] || 0) + count
    const point = history.get(+at) || { at, checks: 0, successful: 0, elapsed: 0 }
    point.checks += count
    point.elapsed += ms
    if (status !== 'DOWN') point.successful += count
    else failed += count
    history.set(+at, point)
    total += count
    elapsed += ms
  }
  return {
    start,
    end,
    total,
    successful: total - failed,
    failed,
    availability: availability(total - failed, total),
    averageResponseTime: total ? elapsed / total : null,
    p95: percentile(histogram, total),
    estimatedDowntime: downtime[0]?.duration ?? 0,
    httpCodes,
    history: Array.from(history.values(), (point) => ({
      at: point.at,
      checks: point.checks,
      availability: availability(point.successful, point.checks),
      averageResponseTime: point.elapsed / point.checks,
    })),
    incidentFrequency: incidents.map((item) => ({ at: item._id, count: item.count })),
  }
}

async function dashboard(filter) {
  const projects = { ownerId: filter.ownerId }
  if (filter.projectId) projects._id = filter.projectId
  const [totalProjects, distribution, activeIncidents, incidents, deployments, checks] =
    await Promise.all([
      Project.countDocuments(projects),
      Monitor.aggregate([
        { $match: filter },
        { $group: { _id: '$currentStatus', count: { $sum: 1 } } },
      ]),
      Incident.countDocuments({ ...filter, status: { $ne: 'Resolved' } }),
      Incident.find({ ...filter, status: { $ne: 'Resolved' } })
        .sort({ detectedAt: -1 })
        .limit(5),
      Deployment.find(filter).sort({ eventAt: -1 }).limit(5),
      HealthCheck.find(filter).sort({ checkedAt: -1 }).limit(10),
    ])
  const statuses = { PENDING: 0, UP: 0, DOWN: 0, DEGRADED: 0, PAUSED: 0 }
  for (const item of distribution) statuses[item._id] = item.count
  const totalMonitors = Object.values(statuses).reduce((a, b) => a + b, 0)
  const sources = await Monitor.find({
    ...filter,
    _id: { $in: checks.map((check) => check.monitorId) },
  }).select('name')
  const names = new Map(sources.map((monitor) => [monitor.id, monitor.name]))
  return {
    totalProjects,
    totalMonitors,
    statuses,
    activeIncidents,
    incidents,
    deployments,
    checks: checks.map((check) => ({
      ...check.toObject(),
      monitorName: names.get(String(check.monitorId)) ?? null,
    })),
  }
}

function routes(api) {
  api.get('/dashboard', async (req, res) => res.json({ data: await dashboard(scope(req)) }))
  api.get('/dashboard/analytics', async (req, res) => {
    res.json({ data: await analytics(scope(req), req.query.range) })
  })
  api.get('/monitors/:id/analytics', async (req, res) => {
    const { ownerId, _id } = required(await Monitor.findOne(owned(req)))
    res.json({ data: await analytics({ ownerId, monitorId: _id }, req.query.range) })
  })
}

module.exports = { routes, percentile, availability, analytics }
