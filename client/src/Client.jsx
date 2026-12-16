import React, { useState, useContext, useEffect, useCallback } from 'react'
import { Link, NavLink, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import {
  Activity,
  LayoutDashboard,
  Folder,
  TriangleAlert,
  GitBranch,
  Bell,
  Plug,
  Settings,
  PanelLeft,
  ShieldCheck,
  LogOut,
} from 'lucide-react'
import { MotionConfig, motion } from 'framer-motion'
import { io } from 'socket.io-client'
import toast from 'react-hot-toast'
import { api, Session, useData, Heading, date, explain } from './ui'
import { Auth, Editor } from './forms'
import { Overview, useTimeRange } from './dashboard'
import { Service, Collection } from './resources'
import { Incident, Deployment, Integrations } from './events'

const links = {
  overview: LayoutDashboard,
  projects: Folder,
  monitors: Activity,
  incidents: TriangleAlert,
  deployments: GitBranch,
  notifications: Bell,
  integrations: Plug,
  settings: Settings,
}
function Account() {
  const { user } = useContext(Session)
  return (
    <>
      <Heading title="Account" />
      <section className="card grid gap-4">
        <h2>{user.name}</h2>
        <p>{user.email}</p>
        <p>Joined {date(user.createdAt)}</p>
        <Link to="/settings">Settings →</Link>
      </section>
    </>
  )
}
import EmailAlerts from './EmailAlerts'

function Preferences() {
  const { alerts, setAlerts } = useContext(Session)
  return (
    <>
      <Heading title="Settings" />
      <section className="card grid gap-5">
        <label className="tools">
          <input type="checkbox" checked={alerts} onChange={(e) => setAlerts(e.target.checked)} />
          Show live alerts in this browser
        </label>
        <Link to="/profile">View profile →</Link>
        <Link to="/integrations">Manage integrations →</Link>
      </section>
      <EmailAlerts />
    </>
  )
}

function Workspace() {
  const { user, setUser, refresh, revision } = useContext(Session)
  const [collapsed, collapse] = useState(false)
  const [project, setProject] = useState('')
  const timeRange = useTimeRange(user._id)
  const [projects, setProjects] = useState([])
  const [online, setOnline] = useState(false)
  const [alerts, setAlerts] = useState(() => localStorage.getItem(user._id + 'alerts') !== 'false')
  const notices = useData('/notifications?limit=1')
  const { pathname } = useLocation()
  const navigate = useNavigate()
  useEffect(() => {
    const controller = new AbortController()
    async function load() {
      const list = []
      let cursor = ''
      do {
        const { data } = await api.get(
          '/projects?limit=100' + (cursor ? '&cursor=' + cursor : ''),
          { signal: controller.signal },
        )
        list.push(...data.data)
        cursor = data.nextCursor
      } while (cursor)
      setProjects(list)
      if (project && !list.some((p) => p._id === project)) setProject('')
    }
    load().catch((e) => {
      if (!controller.signal.aborted) toast.error(explain(e), { id: 'projects' })
    })
    return () => controller.abort()
  }, [revision, project])
  useEffect(() => {
    localStorage.setItem(user._id + 'alerts', String(alerts))
  }, [alerts, user])
  useEffect(() => {
    const liveOrigin = import.meta.env.VITE_LIVE_ORIGIN
    const socket = io(liveOrigin || window.location.origin, {
      transports: ['websocket'],
      reconnectionDelayMax: 5000,
      ...(liveOrigin && {
        auth: (done) =>
          api
            .post('/auth/live')
            .then(({ data }) => done(data.data))
            .catch(() => done({ unavailable: true })),
      }),
    })
    let timer,
      reconnect,
      stale = false
    const changed = () => {
      if (!timer)
        timer = setTimeout(() => {
          timer = null
          refresh()
        }, 3200)
    }
    socket.on('connect', () => {
      clearTimeout(reconnect)
      stale = false
      setOnline(true)
      refresh()
    })
    socket.on('stale', () => {
      stale = true
      setOnline(false)
    })
    socket.on('disconnect', (reason) => {
      setOnline(false)
      if (reason === 'io server disconnect') setUser(null)
    })
    socket.on('connect_error', (e) => {
      if (e.message === 'Unauthorized' && !liveOrigin) setUser(null)
      else if (!socket.active && liveOrigin) {
        clearTimeout(reconnect)
        reconnect = setTimeout(() => socket.connect(), 10000)
      }
    })
    socket.on('change', (event) => {
      changed()
      if (event.alert && localStorage.getItem(user._id + 'alerts') !== 'false') toast(event.alert)
    })
    const sync = setInterval(() => {
      if (stale || !socket.connected) refresh()
    }, 30000)
    return () => {
      clearTimeout(timer)
      clearTimeout(reconnect)
      clearInterval(sync)
      socket.disconnect()
    }
  }, [user, refresh, setUser])
  async function logout() {
    try {
      await api.post('/auth/logout')
      setUser(null)
      navigate('/login')
    } catch (e) {
      toast.error(explain(e))
    }
  }
  return (
    <Session.Provider
      value={{
        user,
        projects,
        ...timeRange,
        projectName: project
          ? (projects.find((p) => p._id === project)?.name ?? 'Selected project')
          : 'All projects',
        revision,
        refresh,
        filter: project ? '?projectId=' + project : '',
        setProject,
        alerts,
        setAlerts,
      }}
    >
      <div className={'workspace shell ' + (collapsed ? 'compact' : '')}>
        <aside>
          <Link className="brand" to="/">
            <ShieldCheck color="#ff742e" />
            <span>DeployGuard</span>
          </Link>
          <nav>
            {Object.entries(links).map(([name, Icon]) => (
              <NavLink title={name} key={name} to={'/' + name}>
                <Icon size={18} />
                <span>{name}</span>
              </NavLink>
            ))}
          </nav>
          <button title="Sign out" onClick={logout}>
            <LogOut size={17} />
            <span>Sign out</span>
          </button>
        </aside>
        <div className="content">
          <header className="row">
            <div className="tools">
              <button
                title="Toggle navigation"
                className="toggle"
                onClick={() => collapse(!collapsed)}
              >
                <PanelLeft size={17} />
              </button>
              <select
                aria-label="Project filter"
                value={project}
                onChange={(e) => {
                  setProject(e.target.value)
                  if (
                    ![
                      '/overview',
                      '/monitors',
                      '/incidents',
                      '/deployments',
                      '/notifications',
                    ].includes(pathname)
                  )
                    navigate('/overview')
                }}
              >
                <option value="">All projects</option>
                {projects.map((p) => (
                  <option key={p._id} value={p._id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="tools">
              <small className="live">{online ? '● Live' : '○ Reconnecting'}</small>
              <Link to="/notifications" title="Notifications">
                <Bell size={18} />
                {notices.unread || 0}
              </Link>
              <button className="avatar" aria-label="Account menu" popoverTarget="account-menu">
                {user.name.slice(0, 1)}
              </button>
              <div id="account-menu" className="card" popover="auto">
                <b>{user.name}</b>
                <p>{user.email}</p>
                <Link to="/profile" onClick={(e) => e.currentTarget.parentElement.hidePopover()}>
                  My profile
                </Link>
                <Link to="/settings" onClick={(e) => e.currentTarget.parentElement.hidePopover()}>
                  Settings
                </Link>
                <button onClick={logout}>
                  <LogOut size={16} />
                  Sign out
                </button>
              </div>
            </div>
          </header>
          <MotionConfig reducedMotion="user">
            <motion.div
              key={pathname}
              className="screen"
              initial={{ opacity: 0, y: 5 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2 }}
            >
              <Routes>
                <Route path="/overview" element={<Overview />} />
                {['projects', 'monitors', 'incidents', 'deployments', 'notifications'].map(
                  (type) => (
                    <Route key={type} path={'/' + type} element={<Collection type={type} />} />
                  ),
                )}
                {['projects', 'monitors'].map((type) => (
                  <React.Fragment key={type}>
                    <Route
                      path={'/' + type + '/:id'}
                      element={<Service monitor={type === 'monitors'} />}
                    />
                    {['new', ':id/edit'].map((end) => (
                      <Route
                        key={end}
                        path={'/' + type + '/' + end}
                        element={<Editor monitor={type === 'monitors'} />}
                      />
                    ))}
                  </React.Fragment>
                ))}
                <Route path="/incidents/:id" element={<Incident />} />
                <Route path="/deployments/:id" element={<Deployment />} />
                <Route path="/integrations" element={<Integrations />} />
                <Route path="/settings" element={<Preferences />} />
                <Route path="/profile" element={<Account />} />
                <Route path="*" element={<Navigate to="/overview" replace />} />
              </Routes>
            </motion.div>
          </MotionConfig>
        </div>
      </div>
    </Session.Provider>
  )
}

export function Startup({ onReady }) {
  const [attempt, retry] = useState(0)
  const [state, setState] = useState('checking')
  const [seconds, setSeconds] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    const start = Date.now()
    let next
    const elapsed = setInterval(() => setSeconds(Math.floor((Date.now() - start) / 1000)), 1000)
    const reveal = setTimeout(() => setState('waiting'), 700)
    const deadline = setTimeout(() => stop('timeout'), 90000)
    function stop(reason) {
      controller.abort()
      clearInterval(elapsed)
      clearTimeout(next)
      clearTimeout(reveal)
      clearTimeout(deadline)
      if (reason) setState(reason)
    }
    async function check() {
      // Only repeat the session read. A 401 also means the API is awake.
      try {
        const { data } = await api.get('/auth/me', { signal: controller.signal, timeout: 12000 })
        if (controller.signal.aborted) return
        if (data?.data?._id) return onReady(data.data)
      } catch (e) {
        if (controller.signal.aborted) return
        const status = e.response?.status
        if (status === 401) return onReady(null)
        if (status === 429) return stop('limited')
        if (status && status < 500 && status !== 408) return stop('timeout')
      }
      next = setTimeout(check, 4000)
    }
    check()
    return () => stop()
  }, [attempt, onReady])
  if (state === 'checking') return <div aria-label="Checking session" role="status" />
  const waiting = state === 'waiting'
  const limited = state === 'limited'
  return (
    <main className="startup">
      <section className="panel">
        <div className={'beacon' + (waiting ? ' running' : '')} aria-hidden="true">
          <ShieldCheck size={40} strokeWidth={1.6} />
        </div>
        <div role="status">
          <small>DeployGuard</small>
          <h1>
            {waiting
              ? 'Waking up the server'
              : limited
                ? 'Too many requests'
                : 'Server unavailable'}
          </h1>
          <p>
            {waiting
              ? 'The server sleeps when idle. This can take a minute. Your page will open automatically.'
              : limited
                ? 'Please wait a minute before trying again.'
                : 'We couldn’t reach the server. Check your connection and try again.'}
          </p>
        </div>
        {waiting ? (
          <div className="wake-time">
            <Activity size={16} />
            Connecting · {seconds}s
          </div>
        ) : (
          <button
            onClick={() => {
              setSeconds(0)
              setState('checking')
              retry((n) => n + 1)
            }}
          >
            Try again
          </button>
        )}
        <Link to="/">Back to home</Link>
      </section>
    </main>
  )
}

export default function Client() {
  const [user, setUser] = useState()
  const [revision, bump] = useState(0)
  const refresh = useCallback(() => bump((n) => n + 1), [])
  useEffect(() => {
    const id = api.interceptors.response.use(
      (r) => r,
      (e) => {
        if (e.response?.status === 401 && !e.config.url.startsWith('/auth/')) {
          setUser(null)
          toast.error('Please sign in again', { id: 'expired' })
        }
        return Promise.reject(e)
      },
    )
    return () => api.interceptors.response.eject(id)
  }, [])
  if (user === undefined) return <Startup onReady={setUser} />
  return (
    <Session.Provider value={{ user, setUser, revision, refresh }}>
      <Routes>
        <Route path="/login" element={<Auth key="login" />} />
        <Route path="/register" element={<Auth key="register" register />} />
        <Route
          path="*"
          element={user ? <Workspace key={user._id} /> : <Navigate to="/login" replace />}
        />
      </Routes>
    </Session.Provider>
  )
}
