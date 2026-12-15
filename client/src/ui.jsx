import React, { createContext, useState, useEffect, useContext } from 'react'
import axios from 'axios'
import toast from 'react-hot-toast'
import { Link } from 'react-router-dom'

export const api = axios.create({ baseURL: '/api', headers: { 'X-CSRF': '1' }, timeout: 35000 })
export const Session = createContext(null)
export const explain = (e) =>
  e.response?.data?.error?.message || 'Could not reach the API. Check the server and retry.'
export const date = (value) => (value ? new Date(value).toLocaleString() : '—')
export const duration = (ms) =>
  ms == null ? '—' : ms < 1000 ? ms + ' ms' : Math.round(ms / 1000) + ' s'
export const withQuery = (url, params) =>
  url + (url.includes('?') ? '&' : '?') + new URLSearchParams(params)

export function useData(url) {
  const { revision } = useContext(Session)
  const [state, set] = useState({})
  const [attempt, retry] = useState(0)
  useEffect(() => {
    if (!url) return
    const controller = new AbortController()
    api
      .get(url, { signal: controller.signal })
      .then(({ data }) => set({ url, ...data }))
      .catch((e) => {
        if (!controller.signal.aborted) set({ url, error: explain(e) })
      })
    return () => controller.abort()
  }, [url, revision, attempt])
  return { ...(state.url === url ? state : {}), retry: () => retry((i) => i + 1) }
}

export function useAction() {
  const { refresh } = useContext(Session)
  const [busy, set] = useState(false)
  async function run(fn, message) {
    if (busy) return
    set(true)
    try {
      const result = await fn()
      if (message) toast.success(message)
      refresh()
      return result
    } catch (e) {
      toast.error(explain(e))
    } finally {
      set(false)
    }
  }
  return { busy, run }
}

export function Load({ request, children }) {
  if (request.error)
    return (
      <section role="alert" className="card">
        {request.error} <button onClick={request.retry}>Retry</button>
      </section>
    )
  if (request.data === undefined)
    return <div role="status" aria-label="Loading" className="skeleton" />
  return children(request.data)
}

export function Heading({ title, children }) {
  return (
    <div className="row heading">
      <h1>{title}</h1>
      {children}
    </div>
  )
}
export function Badge({ value }) {
  return (
    <span className="badge" data-state={value}>
      {value}
    </span>
  )
}
export function Empty({ children }) {
  return <p className="empty">{children}</p>
}

export function List({ url, render, renderPage, empty, limit = 20 }) {
  const [pages, set] = useState([])
  const cursor = pages.at(-1)
  const req = useData(withQuery(url, { limit, ...(cursor ? { cursor } : {}) }))
  useEffect(() => set([]), [url])
  return (
    <Load request={req}>
      {(items) => (
        <>
          {items.length ? (
            renderPage ? (
              renderPage(items)
            ) : (
              items.map((item) => <React.Fragment key={item._id}>{render(item)}</React.Fragment>)
            )
          ) : (
            <Empty>{empty}</Empty>
          )}
          {(cursor || req.nextCursor) && (
            <div className="row pager">
              <button disabled={!cursor} onClick={() => set(pages.slice(0, -1))}>
                Previous
              </button>
              <button disabled={!req.nextCursor} onClick={() => set([...pages, req.nextCursor])}>
                Next
              </button>
            </div>
          )}
        </>
      )}
    </Load>
  )
}

export function MonitorRow({ item }) {
  return (
    <Link className="row entry" to={'/monitors/' + item._id}>
      <div>
        <b>{item.name}</b>
        <p>
          {item.method} · {item.url}
        </p>
      </div>
      <Badge value={item.currentStatus} />
    </Link>
  )
}
export function incidentTitle(item) {
  return item.status === 'Resolved' ? item.title.replace(/ is down$/, ' recovered') : item.title
}
export function IncidentRow({ item }) {
  return (
    <Link className="row entry" to={'/incidents/' + item._id}>
      <div>
        <b>{incidentTitle(item)}</b>
        <p>
          {item.failureCategory} · {date(item.startedAt)}
        </p>
      </div>
      <Badge value={item.status} />
    </Link>
  )
}
export function DeployRow({ item }) {
  return (
    <Link className="row entry" to={'/deployments/' + item._id}>
      <div>
        <b>{item.workflowName || item.repository}</b>
        <p>
          {item.isDeployment ? 'Deployment' : 'Workflow'} · {item.commitSha.slice(0, 7)} ·{' '}
          {date(item.eventAt)}
        </p>
      </div>
      <Badge value={item.conclusion || item.status} />
    </Link>
  )
}
