import React, { useState } from 'react'
import { Mail, Plus, Trash2 } from 'lucide-react'
import { api, Load, useAction, useData } from './ui'

function RecipientSettings({ settings }) {
  const { busy, run } = useAction()
  const [enabled, setEnabled] = useState(settings.enabled)
  const [rows, setRows] = useState(settings.recipients)
  const [saved, setSaved] = useState(settings.recipients)
  async function save(event) {
    event.preventDefault()
    const recipients = rows.map((r) => r.trim().toLowerCase()).filter(Boolean)
    const response = await run(
      () => api.put('/email-alerts', { enabled, recipients }),
      'Alert preferences saved',
    )
    if (response) {
      setRows(response.data.data.recipients)
      setSaved(response.data.data.recipients)
    }
  }
  function test(email) {
    return (
      settings.configured && (
        <button
          type="button"
          disabled={busy}
          onClick={() =>
            run(() => api.post('/email-alerts/test', { email }), 'Test accepted by mail server')
          }
        >
          Send test
        </button>
      )
    )
  }
  return (
    <form className="card grid gap-5" onSubmit={save}>
      <div className="row">
        <h2 className="tools">
          <Mail size={19} color="#ff8448" />
          Email alerts
        </h2>
        <label className="tools">
          <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
          Enable alerts
        </label>
      </div>
      <p>
        You and your team get the same alert when a monitor fails three checks in a row, exceeds its
        latency limit, recovers, or a deployment fails.
      </p>
      {!settings.configured && (
        <p role="status" style={{ color: '#ff995e' }}>
          Email delivery is paused until the server administrator configures SMTP. You can still
          save your team.
        </p>
      )}
      <div className="row">
        <div>
          <small>Account email</small>
          <h3>{settings.primary}</h3>
        </div>
        {test(settings.primary)}
      </div>
      <div className="row">
        <b>Team emails · {rows.length}/5</b>
        {rows.length < 5 && (
          <button type="button" disabled={busy} onClick={() => setRows([...rows, ''])}>
            <Plus size={16} />
            Add email
          </button>
        )}
      </div>
      {rows.map((email, index) => (
        <div className="row" key={index}>
          <input
            style={{ flex: '1 1 220px', minWidth: 0 }}
            aria-label={'Team email ' + (index + 1)}
            type="email"
            value={email}
            placeholder="teammate@example.com"
            disabled={busy}
            onChange={(e) => setRows(rows.map((r, i) => (i === index ? e.target.value : r)))}
          />
          <div className="tools">
            {saved.includes(email) && test(email)}
            <button
              type="button"
              className="danger"
              disabled={busy}
              aria-label={'Remove team email ' + (index + 1)}
              onClick={() => setRows(rows.filter((_, i) => i !== index))}
            >
              <Trash2 size={16} />
            </button>
          </div>
        </div>
      ))}
      <div className="tools">
        <button disabled={busy} className="primary">
          Save email settings
        </button>
      </div>
    </form>
  )
}
export default function EmailAlerts() {
  const req = useData('/email-alerts')
  return <Load request={req}>{(settings) => <RecipientSettings settings={settings} />}</Load>
}
