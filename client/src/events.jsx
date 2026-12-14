import React, { useContext, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  api,
  incidentTitle,
  Session,
  useData,
  Load,
  useAction,
  Heading,
  Badge,
  date,
  duration,
} from './ui'

export function Incident() {
  const { id } = useParams()
  const path = '/incidents/' + id
  const req = useData(path)
  const { busy, run } = useAction()
  async function note(e) {
    e.preventDefault()
    const form = e.currentTarget
    if (
      await run(() => api.post(path + '/notes', { text: form.elements.text.value }), 'Note added')
    )
      form.reset()
  }
  return (
    <Load request={req}>
      {(i) => (
        <>
          <Heading title={incidentTitle(i)}>
            <Badge value={i.status} />
          </Heading>
          <section className="card grid gap-3">
            <div className="row">
              <b>
                {i.severity} · {i.details}
              </b>
              {i.status === 'Open' && (
                <button
                  disabled={busy}
                  onClick={() => run(() => api.patch(path + '/acknowledge'), 'Acknowledged')}
                >
                  Acknowledge
                </button>
              )}
            </div>
            <p>Estimated downtime {duration(i.duration ?? Date.now() - Date.parse(i.startedAt))}</p>
            <Link to={'/monitors/' + i.monitorId}>View monitor →</Link>
            <h2>Investigation suggestions</h2>
            {i.recommendations.map((t) => (
              <p key={t}>{t}</p>
            ))}
            {i.relatedDeploymentId && (
              <Deployment id={i.relatedDeploymentId} failure={i.startedAt} />
            )}
          </section>
          <section className="card">
            <h2>Timeline</h2>
            {i.timeline.map((event, n) => (
              <div key={n} className="entry">
                <small>{date(event.at)}</small>
                <h3>{event.type}</h3>
                <p>{event.text}</p>
              </div>
            ))}
            <form onSubmit={note} className="grid gap-3">
              <textarea
                aria-label="Investigation note"
                name="text"
                required
                maxLength={2000}
                placeholder="Add an investigation note"
              />
              <button disabled={busy}>Add note</button>
            </form>
          </section>
        </>
      )}
    </Load>
  )
}
export function Deployment({ id, failure }) {
  const params = useParams()
  const req = useData('/deployments/' + (id || params.id))
  return (
    <Load request={req}>
      {(d) => (
        <section className="card grid gap-3">
          <div className="row">
            <h2>{d.workflowName || d.repository}</h2>
            <Badge value={d.conclusion || d.status} />
          </div>
          <p>
            {d.repository} · {d.branch} · {d.environment || 'Unmapped environment'} ·{' '}
            {d.isDeployment ? 'Deployment' : 'Workflow'}
          </p>
          <code>{d.commitSha}</code>
          <p>{d.commitMessage}</p>
          <p>
            {date(d.eventAt)} {d.workflowRunId && ' · Run ' + d.workflowRunId}
          </p>
          {failure && (
            <p>
              First failure at {date(failure)},{' '}
              {duration(Date.parse(failure) - Date.parse(d.deployedAt))} after this deployment.
              Compare the commit with application logs. Timing alone does not establish the cause.
            </p>
          )}
          {d.workflowUrl && (
            <a href={d.workflowUrl} target="_blank" rel="noreferrer">
              Open GitHub ↗
            </a>
          )}
        </section>
      )}
    </Load>
  )
}
export function Integrations() {
  const { projects } = useContext(Session)
  const [id, set] = useState('')
  const project = projects.find((p) => p._id === id)
  const [key, show] = useState(null)
  const { run, busy } = useAction()
  async function generate() {
    if (
      project.integrationId &&
      !confirm('Rotate this webhook key? The current hook will stop working.')
    )
      return
    const response = await run(() => api.post('/projects/' + id + '/integration'))
    if (response) show(response.data.data)
  }
  return (
    <>
      <Heading title="Integrations" />
      <section className="card grid gap-4">
        <h2>GitHub Actions</h2>
        <label>
          Project
          <select
            disabled={busy}
            value={id}
            onChange={(e) => {
              set(e.target.value)
              show(null)
            }}
          >
            <option value="">Choose a project</option>
            {projects.map((p) => (
              <option key={p._id} value={p._id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        {project && (
          <>
            <Link to={'/projects/' + id + '/edit'}>
              {project.repository || 'Set a repository'} · Edit project →
            </Link>
            {project.repository && (
              <button disabled={busy} onClick={generate}>
                {project.integrationId ? 'Rotate webhook key' : 'Generate webhook key'}
              </button>
            )}
            {(key || project.integrationId) && (
              <code>
                {location.origin}/api/webhooks/github/{key?.integrationId || project.integrationId}
              </code>
            )}
            {key && (
              <label>
                Secret · copy now, shown once
                <input readOnly value={key.secret} onFocus={(e) => e.target.select()} />
              </label>
            )}
          </>
        )}
        <p>
          1. Set the repository as owner/repo. Enter the exact deployment workflow name to count
          successful runs as releases in the project environment.
        </p>
        <p>
          2. Under GitHub repository Settings → Webhooks, add this path on your public HTTPS host.
          GitHub cannot deliver to localhost. Select application/json and paste the generated
          secret.
        </p>
        <p>
          3. Select Workflow runs and Deployment statuses. Check recent deliveries, then open
          Deployments. Only matching environments can be linked to an incident.
        </p>
        <Link to="/deployments">View deployments →</Link>
      </section>
    </>
  )
}
