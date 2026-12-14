import React, { useState, useContext } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ShieldCheck } from 'lucide-react'
import { api, Session, useData, Load, useAction, Heading, explain } from './ui'

export function Auth({ register = false }) {
  const { user, setUser } = useContext(Session)
  const navigate = useNavigate()
  const [error, setError] = useState('')
  const [pending, set] = useState(false)
  async function submit(e) {
    e.preventDefault()
    const values = Object.fromEntries(new FormData(e.currentTarget))
    if (!/^\S+@\S+\.\S+$/.test(values.email)) return setError('Enter a valid email address.')
    if (values.password.length < 10 || new TextEncoder().encode(values.password).length > 72)
      return setError('Use at least 10 characters and at most 72 bytes.')
    set(true)
    try {
      const { data } = await api.post(register ? '/auth/register' : '/auth/login', values)
      setUser(data.data)
      navigate('/overview')
    } catch (e) {
      setError(explain(e))
    } finally {
      set(false)
    }
  }
  return (
    <main className="workspace auth">
      <form className="card grid gap-5" onSubmit={submit} noValidate>
        <Link to="/">
          <ShieldCheck color="#ff742e" />
          DeployGuard
        </Link>
        <h1>{register ? 'Create account' : 'Welcome back'}</h1>
        {user ? (
          <Link to="/overview">Go to overview →</Link>
        ) : (
          <>
            {register && (
              <label>
                Name
                <input name="name" autoComplete="name" maxLength={80} />
              </label>
            )}
            <label>
              Email
              <input name="email" type="email" autoComplete="email" />
            </label>
            <label>
              Password
              <input
                name="password"
                type="password"
                autoComplete={register ? 'new-password' : 'current-password'}
                placeholder="At least 10 characters"
              />
            </label>
            {error && <p role="alert">{error}</p>}
            <button disabled={pending} className="primary">
              {pending ? 'Please wait…' : register ? 'Create account' : 'Sign in'}
            </button>
            <Link to={register ? '/login' : '/register'}>
              {register ? 'Already registered? Sign in' : 'Create an account →'}
            </Link>
          </>
        )}
      </form>
    </main>
  )
}

function Select({ label, name, values, value }) {
  return (
    <label>
      {label}
      <select name={name} defaultValue={value}>
        {values.map((v) => (
          <option key={v}>{v}</option>
        ))}
      </select>
    </label>
  )
}
const environments = ['Production', 'Staging', 'Development']

export function Editor({ monitor = false }) {
  const { id } = useParams()
  const type = monitor ? 'monitors' : 'projects'
  const path = '/' + type + (id ? '/' + id : '')
  const request = useData(id ? path : null)
  const [params] = useSearchParams()
  const { projects } = useContext(Session)
  const { busy, run } = useAction()
  const navigate = useNavigate()
  async function submit(e) {
    e.preventDefault()
    const values = Object.fromEntries(new FormData(e.currentTarget))
    if (monitor) {
      for (const key of ['interval', 'expectedStatusCode', 'timeout', 'latencyThreshold'])
        values[key] = Number(values[key])
      if (!id) values.enabled = e.currentTarget.elements.enabled.checked
    } else values.repository = values.repository || null
    const saved = await run(() => (id ? api.patch(path, values) : api.post(path, values)), 'Saved')
    if (saved) navigate('/' + type + '/' + saved.data.data._id)
  }
  return (
    <>
      <Heading title={(id ? 'Edit ' : 'New ') + (monitor ? 'monitor' : 'project')} />
      <Load request={id ? request : { data: {} }}>
        {(item) => (
          <form className="card fields" onSubmit={submit}>
            <label>
              Name
              <input name="name" required maxLength={100} defaultValue={item.name} />
            </label>
            <Select
              label="Environment"
              name="environment"
              values={environments}
              value={
                item.environment ||
                projects.find((p) => p._id === params.get('projectId'))?.environment
              }
            />
            {monitor ? (
              <MonitorInputs item={item} projects={projects} projectId={params.get('projectId')} />
            ) : (
              <>
                <label className="wide">
                  Description
                  <textarea name="description" maxLength={1000} defaultValue={item.description} />
                </label>
                <label>
                  GitHub repository
                  <input
                    name="repository"
                    placeholder="owner/repo"
                    defaultValue={item.repository}
                  />
                </label>
                <label>
                  Deployment workflow
                  <input
                    name="deployWorkflow"
                    placeholder="Exact workflow name"
                    defaultValue={item.deployWorkflow}
                  />
                </label>
              </>
            )}
            <div className="wide tools">
              <button className="primary" disabled={busy}>
                {busy ? 'Saving…' : 'Save ' + (monitor ? 'monitor' : 'project')}
              </button>
              <Link to={path}>Cancel</Link>
            </div>
          </form>
        )}
      </Load>
    </>
  )
}

export function MonitorInputs({ item, projects, projectId }) {
  return (
    <>
      {!item._id && (
        <label>
          Project
          <select required name="projectId" defaultValue={projectId || ''}>
            <option value="">Select a project</option>
            {projects.map((p) => (
              <option key={p._id} value={p._id}>
                {p.name}
              </option>
            ))}
          </select>
          {!projects.length && <Link to="/projects/new">Create a project first →</Link>}
        </label>
      )}
      <label>
        Endpoint URL
        <input
          required
          name="url"
          type="url"
          pattern="https?://.+"
          placeholder="https://example.com/health"
          defaultValue={item.url}
        />
      </label>
      <Select
        label="Service type"
        name="serviceType"
        value={item.serviceType}
        values={['Website', 'REST API']}
      />
      <Select label="Method" name="method" value={item.method} values={['GET', 'HEAD']} />
      <Select
        label="Interval (seconds)"
        name="interval"
        value={item.interval ?? 60}
        values={[30, 60, 300, 600, 900]}
      />
      {[
        ['expectedStatusCode', 'Expected status', 200, 100, 599],
        ['latencyThreshold', 'Latency threshold (ms)', 1000, 1, 25000],
        ['timeout', 'Request timeout (ms)', 10000, 100, 25000],
      ].map(([name, label, value, min, max]) => (
        <label key={name}>
          {label}
          <input
            type="number"
            name={name}
            required
            min={min}
            max={max}
            defaultValue={item[name] ?? value}
          />
        </label>
      ))}
      {!item._id && (
        <label className="tools">
          <input type="checkbox" name="enabled" defaultChecked />
          Start monitoring immediately
        </label>
      )}
      <p className="wide">
        Use a public endpoint on its default port. Avoid sensitive query parameters. Redirects are
        recorded without following them.
      </p>
    </>
  )
}
