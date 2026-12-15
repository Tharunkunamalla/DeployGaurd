import React, { useContext, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  AreaChart,
  Area,
  BarChart,
  Bar,
  ResponsiveContainer,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts'
import { Activity, Clock3, ShieldAlert, Radio } from 'lucide-react'
import {
  Session,
  Load,
  useData,
  List,
  MonitorRow,
  IncidentRow,
  DeployRow,
  Empty,
  Heading,
  Badge,
  date,
  duration,
} from './ui'

const count = (n, label) => n + ' ' + label + (n === 1 ? '' : 's')
const fmt = (v, unit = '') => (v == null ? '—' : Number(v.toFixed(2)) + unit)
const ranges = ['1h', '24h', '7d', '30d']

export function useTimeRange(userId) {
  const key = 'deployguard:range:' + userId
  const [range, setRange] = useState(() => {
    const saved = localStorage.getItem(key)
    return ranges.includes(saved) ? saved : '24h'
  })
  function selectRange(value) {
    if (!ranges.includes(value)) return
    localStorage.setItem(key, value)
    setRange(value)
  }
  return { range, selectRange }
}

export function Range() {
  const { range, selectRange } = useContext(Session)
  return (
    <select aria-label="Time range" value={range} onChange={(e) => selectRange(e.target.value)}>
      {ranges.map((v) => (
        <option key={v} value={v}>
          Last {v}
        </option>
      ))}
    </select>
  )
}
function Chart({ title, data, metric, unit = '', area = false }) {
  const Graph = area ? AreaChart : BarChart
  return (
    <section className="card chart">
      <h2>{title}</h2>
      {!data.length ? (
        <Empty>No samples in this range.</Empty>
      ) : (
        <ResponsiveContainer width="100%" height={192}>
          <Graph data={data} margin={{ top: 12, right: 10, bottom: 0, left: -14 }}>
            <CartesianGrid stroke="#272729" vertical={false} />
            <XAxis dataKey="label" fontSize={11} tickLine={false} minTickGap={22} stroke="#999" />
            <YAxis
              allowDecimals={metric !== 'count'}
              domain={unit === '%' ? [0, 100] : [0, 'auto']}
              fontSize={11}
              stroke="#999"
              axisLine={false}
              tickLine={false}
            />
            <Tooltip
              contentStyle={{ background: '#171719', border: '1px solid #39393b', borderRadius: 8 }}
              cursor={{ fill: '#ffffff08' }}
              formatter={(v) => [fmt(v, unit), title]}
              labelFormatter={(l, p) => (p?.[0]?.payload?.at ? date(p[0].payload.at) : l)}
            />
            {area ? (
              <Area
                dataKey={metric}
                type="linear"
                stroke="#ff762e"
                fill="#ff762e"
                fillOpacity={0.1}
                strokeWidth={2}
                dot={{ r: 2 }}
                isAnimationActive={false}
              />
            ) : (
              <Bar
                dataKey={metric}
                fill={unit === '%' ? '#71c8a2' : '#ff8347'}
                radius={[3, 3, 0, 0]}
                maxBarSize={36}
                isAnimationActive={false}
              />
            )}
          </Graph>
        </ResponsiveContainer>
      )}
    </section>
  )
}
export function Stats({ url, range }) {
  const req = useData(url)
  return (
    <Load request={req}>
      {(m) => {
        const points = (rows) =>
          rows.map((p) => ({
            ...p,
            label: new Date(p.at).toLocaleString(
              undefined,
              ['7d', '30d'].includes(range)
                ? { month: 'short', day: 'numeric' }
                : { hour: '2-digit', minute: '2-digit' },
            ),
          }))
        return (
          <>
            <div className="metrics">
              {[
                ['Availability', fmt(m.availability, '%'), Radio],
                ['Avg. response', fmt(m.averageResponseTime, ' ms'), Activity],
                ['P95 latency', fmt(m.p95, ' ms'), Clock3],
                ['Est. downtime', duration(m.estimatedDowntime), ShieldAlert],
              ].map(([label, value, Icon]) => (
                <div className="card" key={label}>
                  <span className="tools">
                    <Icon size={16} />
                    {label}
                  </span>
                  <strong>{value}</strong>
                </div>
              ))}
            </div>
            <div className="row muted">
              <span>{count(m.total, 'completed check')}</span>
              <span>
                {m.successful} successful · {m.failed} failed
              </span>
            </div>
            <div className="pair">
              <Chart
                title="Response time (ms)"
                data={points(m.history)}
                metric="averageResponseTime"
                unit=" ms"
                area
              />
              <Chart
                title="Availability (%)"
                data={points(m.history)}
                metric="availability"
                unit="%"
              />
              <Chart
                title="HTTP responses"
                data={Object.entries(m.httpCodes).map(([label, count]) => ({ label, count }))}
                metric="count"
              />
              <Chart title="Incidents opened" data={points(m.incidentFrequency)} metric="count" />
            </div>
          </>
        )
      }}
    </Load>
  )
}
export function Checks({ items }) {
  return items.length ? (
    <div className="check-list">
      <table aria-label="Health checks">
        <thead>
          <tr>
            <th>Check</th>
            <th>Time</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {items.map((c) => (
            <tr key={c._id}>
              <td>
                {c.monitorName && <Link to={'/monitors/' + c.monitorId}>{c.monitorName}</Link>}
                <p>{c.errorMessage || 'HTTP ' + c.statusCode}</p>
                <p>{date(c.checkedAt)}</p>
              </td>
              <td>{c.responseTime} ms</td>
              <td>
                <Badge value={c.status} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  ) : (
    <Empty>Waiting for checks.</Empty>
  )
}
export function StatusBreakdown({ statuses }) {
  const entries = Object.entries(statuses)
  const total = entries.reduce((sum, [, value]) => sum + value, 0)
  return (
    <div className="status-summary">
      {total > 0 && (
        <div
          className="status-strip"
          role="img"
          aria-label={entries.map(([key, n]) => key + ' ' + n).join(', ')}
        >
          {entries
            .filter(([, n]) => n > 0)
            .map(([key, n]) => (
              <span key={key} data-state={key} style={{ flex: n }} title={key + ' ' + n} />
            ))}
        </div>
      )}
      <div className="tools">
        {entries.map(([key, n]) => (
          <span key={key}>
            <Badge value={key} /> {n}
          </span>
        ))}
      </div>
    </div>
  )
}
export function Overview() {
  const { filter, range, projectName } = useContext(Session)
  const request = useData('/dashboard' + filter)
  return (
    <>
      <Heading title={'Overview · ' + projectName}>
        <div className="tools">
          <Range />
          <Link className="primary" to={'/monitors/new' + filter}>
            + Monitor
          </Link>
        </div>
      </Heading>
      <Load request={request}>
        {(d) => (
          <>
            {!d.totalProjects ? (
              <section className="card">
                <h2>Monitor your first service</h2>
                <p>Create a project, then add a public website or API endpoint.</p>
                <Link className="primary mt-4" to="/projects/new">
                  Create project →
                </Link>
              </section>
            ) : (
              <>
                <section className="card row">
                  <div>
                    <b>
                      {count(d.totalProjects, 'project')} · {count(d.totalMonitors, 'monitor')}
                    </b>
                    <p>{count(d.activeIncidents, 'active incident')}</p>
                  </div>
                  <StatusBreakdown statuses={d.statuses} />
                </section>
                <Stats
                  range={range}
                  url={'/dashboard/analytics' + filter + (filter ? '&' : '?') + 'range=' + range}
                />
                <div className="pair">
                  <section className="card">
                    <h2>Services</h2>
                    <List
                      url={'/monitors' + filter}
                      limit={5}
                      render={(item) => <MonitorRow item={item} />}
                      empty="Add a monitor to begin."
                    />
                  </section>
                  <section className="card">
                    <h2>Active incidents</h2>
                    {d.incidents.length ? (
                      d.incidents.map((item) => <IncidentRow key={item._id} item={item} />)
                    ) : (
                      <Empty>No active incidents.</Empty>
                    )}
                  </section>
                  <section className="card">
                    <h2>Recent checks</h2>
                    <Checks items={d.checks} />
                  </section>
                  <section className="card">
                    <h2>Recent deployments and workflows</h2>
                    {d.deployments.length ? (
                      d.deployments.map((item) => <DeployRow key={item._id} item={item} />)
                    ) : (
                      <Empty>No GitHub events yet.</Empty>
                    )}
                  </section>
                </div>
              </>
            )}
          </>
        )}
      </Load>
    </>
  )
}
