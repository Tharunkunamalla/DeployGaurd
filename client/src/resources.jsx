import React, { useContext, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  api,
  Session,
  useData,
  Load,
  useAction,
  Heading,
  Badge,
  date,
  List,
  MonitorRow,
  IncidentRow,
  DeployRow,
} from './ui'
import { Stats, Range, Checks } from './dashboard'

const rows = {
  projects: (item) => (
    <Link className="row entry" to={'/projects/' + item._id}>
      <div>
        <b>{item.name}</b>
        <p>{item.description || item.repository}</p>
      </div>
      <Badge value={item.environment} />
    </Link>
  ),
  monitors: (item) => <MonitorRow item={item} />,
  incidents: (item) => <IncidentRow item={item} />,
  deployments: (item) => <DeployRow item={item} />,
}

export function Collection({ type }) {
  const { data: mail } = useData(type === 'notifications' ? '/email-alerts' : null)
  const { filter } = useContext(Session)
  const { busy, run } = useAction()
  const title = type[0].toUpperCase() + type.slice(1)
  const [status, set] = useState('')
  const url =
    '/' +
    type +
    (type === 'projects' ? '' : filter) +
    (status ? (filter ? '&' : '?') + 'status=' + status : '')
  return (
    <>
      <Heading title={title}>
        {['projects', 'monitors'].includes(type) && (
          <Link className="primary" to={'/' + type + '/new' + filter}>
            + New {type.slice(0, -1)}
          </Link>
        )}
        {type === 'incidents' && (
          <select aria-label="Incident status" onChange={(e) => set(e.target.value)}>
            <option value="">All statuses</option>
            <option>Open</option>
            <option>Acknowledged</option>
            <option>Resolved</option>
          </select>
        )}
        {type === 'notifications' && (
          <button
            disabled={busy}
            onClick={() =>
              run(() => api.patch('/notifications/read-all' + filter), 'Marked as read')
            }
          >
            Mark all read
          </button>
        )}
        {type === 'deployments' && <Link to="/integrations">Connect GitHub →</Link>}
      </Heading>
      {type === 'notifications' && mail && (!mail.enabled || !mail.configured) && (
        <aside className="card row" role="status">
          <div>
            <b style={{ color: '#ff995e' }}>Email delivery paused</b>
            {!mail.enabled && <p>Email alerts are switched off for your account.</p>}
            {!mail.configured && <p>The server needs an SMTP sender before it can send alerts.</p>}
          </div>
          <Link to="/settings">Email settings →</Link>
        </aside>
      )}
      <section className="card">
        <List
          url={url}
          empty={'No ' + type + ' found.'}
          render={
            rows[type] ||
            ((n) => (
              <div className="entry row">
                <div>
                  <b>{n.title}</b>
                  <p>{n.message}</p>
                  <p>
                    {date(n.createdAt)}
                    {n.mailStatus ? ' · Email ' + n.mailStatus : ' · No email record'}
                  </p>
                </div>
                {!n.read && (
                  <button
                    disabled={busy}
                    onClick={() => run(() => api.patch('/notifications/' + n._id + '/read'))}
                  >
                    Mark read
                  </button>
                )}
              </div>
            ))
          }
        />
      </section>
    </>
  )
}

export function Service({ monitor = false }) {
  const { id } = useParams()
  const { setProject, range } = useContext(Session)
  const path = (monitor ? '/monitors/' : '/projects/') + id
  const req = useData(path)
  const { busy, run } = useAction()
  const navigate = useNavigate()
  async function remove() {
    if (!window.confirm('Permanently delete ' + req.data.name + ' and its monitoring history?'))
      return
    if (await run(() => api.delete(path, { headers: { 'X-Confirm-Delete': id } }), 'Deleted')) {
      if (!monitor) setProject('')
      navigate(monitor ? '/monitors' : '/projects')
    }
  }
  const action = (verb, message) => run(() => api.post(path + '/' + verb), message)
  const filter = '?projectId=' + id
  return (
    <Load request={req}>
      {(item) => (
        <>
          <Heading title={item.name}>
            <div className="tools">
              <Link to={path + '/edit'}>Edit</Link>
              <button className="danger" disabled={busy} onClick={remove}>
                Delete
              </button>
            </div>
          </Heading>
          {monitor ? (
            <>
              <section className="card grid gap-4">
                <div className="row">
                  <b>
                    {item.method} {item.url}
                  </b>
                  <Badge value={item.currentStatus} />
                </div>
                <p>
                  {item.serviceType} · {item.environment} · Every {item.interval}s · Expected{' '}
                  {item.expectedStatusCode} · Threshold {item.latencyThreshold} ms · Timeout{' '}
                  {item.timeout} ms
                </p>
                <p>
                  Last checked {date(item.lastCheckedAt)} · {item.consecutiveFailures} consecutive
                  failures
                </p>
                <div className="row">
                  <div className="tools">
                    <button
                      className="primary"
                      disabled={busy || !item.enabled}
                      onClick={() => action('check', 'Check completed')}
                    >
                      Check now
                    </button>
                    <button
                      disabled={busy}
                      onClick={() => action(item.enabled ? 'pause' : 'resume', 'Monitor updated')}
                    >
                      {item.enabled ? 'Pause' : 'Resume'}
                    </button>
                    <Link to={'/projects/' + item.projectId}>Project →</Link>
                  </div>
                  <Range />
                </div>
              </section>
              <Stats range={range} url={path + '/analytics?range=' + range} />
              <section className="card">
                <h2>Check history</h2>
                <List
                  url={path + '/history'}
                  renderPage={(items) => <Checks items={items} />}
                  empty="Waiting for the first check."
                />
              </section>
            </>
          ) : (
            <>
              <section className="card">
                <Badge value={item.environment} />
                <p>{item.description}</p>
                <p>{item.repository}</p>
              </section>
              <section className="card">
                <div className="row">
                  <h2>Monitors</h2>
                  <Link className="primary" to={'/monitors/new' + filter}>
                    + Monitor
                  </Link>
                </div>
                <List url={'/monitors' + filter} render={rows.monitors} empty="No monitors yet." />
              </section>
              <section className="card">
                <h2>GitHub history</h2>
                <List
                  url={'/deployments' + filter}
                  render={rows.deployments}
                  empty="No events yet."
                />
              </section>
            </>
          )}
        </>
      )}
    </Load>
  )
}
