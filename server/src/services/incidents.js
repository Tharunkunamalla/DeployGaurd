const { Incident, Notification, Deployment } = require('../models/events')

const minutes = Number(process.env.CORRELATION_MINUTES ?? 15)
if (!Number.isInteger(minutes) || minutes < 1 || minutes > 1440)
  throw new Error('Invalid correlation window')
const tips = {
  DNS: ['Verify the hostname and public DNS records.'],
  TIMEOUT: ['Inspect slow queries, server load and upstream request times.'],
  TLS: ['Check the certificate expiry, hostname and chain.'],
  REFUSED: ['Verify the process is listening and inspect firewall rules.'],
  BLOCKED: ['Check whether DNS changed to a non-public destination.'],
  'HTTP 400': ['Verify the request path and required parameters.'],
  'HTTP 401': ['Check whether this route requires authentication. Use a public health route.'],
  'HTTP 403': ['Review access rules and network restrictions.'],
  'HTTP 404': ['Verify the deployed route, base path and HTTP method.'],
  'HTTP 429': ['Check API quotas and increase the monitoring interval.'],
  'HTTP 500': [
    'Inspect application logs and recent releases.',
    'Verify database connectivity and environment variables.',
  ],
  'HTTP 502': ['Check reverse proxy routing and upstream process health.'],
  'HTTP 503': ['Check maintenance mode, capacity and dependency health.'],
  'HTTP 504': ['Compare gateway timeouts with upstream latency.'],
}

async function evaluate(monitor, sample, previous, session) {
  const { ownerId, projectId, monitorId, checkedAt, status, errorType } = sample
  const scope = { ownerId, projectId, monitorId }
  const notify = (type, title, message) =>
    new Notification({
      ownerId,
      projectId,
      type,
      title,
      message,
      eventKey: type + ':' + sample.id,
    }).save({ session })

  if (status === 'DOWN' && monitor.consecutiveFailures < 3) return
  const incident = await Incident.findOne({
    ...scope,
    status: { $in: ['Open', 'Acknowledged'] },
  }).session(session)
  if (status === 'DOWN') {
    if (incident) return
    const title = monitor.name + ' is down'
    const latest = await Deployment.findOne({
      ownerId,
      projectId,
      isDeployment: true,
      conclusion: 'success',
      environment: { $regex: '^' + monitor.environment + '$', $options: 'i' },
      deployedAt: {
        $gte: new Date(+monitor.firstFailureAt - minutes * 60000),
        $lte: monitor.firstFailureAt,
      },
    })
      .sort({ deployedAt: -1 })
      .session(session)
    const opened = await new Incident({
      relatedDeploymentId: latest?._id,
      ...scope,
      title,
      failureCategory: errorType,
      details: sample.errorMessage,
      startedAt: monitor.firstFailureAt,
      detectedAt: checkedAt,
      recommendations: tips[errorType] || [
        'Compare the expected response with server logs and verify upstream connectivity.',
      ],
    }).save({ session })
    await notify(
      'outage',
      title,
      [
        errorType,
        'Three consecutive checks failed.',
        sample.errorMessage,
        ...opened.recommendations,
      ]
        .filter(Boolean)
        .join(' ')
        .slice(0, 1000),
    )
    return
  }

  if (incident) {
    incident.status = 'Resolved'
    incident.resolvedAt = checkedAt
    incident.duration = Math.max(0, checkedAt - incident.startedAt)
    await incident.save({ session })
    await notify('recovery', monitor.name + ' recovered', 'Expected HTTP response received.')
  }
  if (status === 'DEGRADED' && previous !== 'DEGRADED') {
    await notify(
      'latency',
      monitor.name + ' is slow',
      sample.responseTime +
        ' ms exceeded the ' +
        monitor.latencyThreshold +
        ' ms threshold. Inspect database queries and external dependencies.',
    )
  }
}

module.exports = evaluate
