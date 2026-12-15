import React, { useState } from 'react'
import { Mail, Plus, Trash2 } from 'lucide-react'
import { api, Load, useAction, useData } from './ui'

function RecipientSettings({ settings }) {
  const { busy, run } = useAction()
  const [saved, setSaved] = useState(settings)
  const [draft, setDraft] = useState('')
  const { enabled, recipients } = saved
  async function update(next, message) {
    const response = await run(
      () => api.put('/email-alerts', { enabled, recipients, ...next }),
      message,
    )
    if (response) setSaved(response.data.data)
    return response
  }
  async function add(event) {
    event.preventDefault()
    const email = draft.trim().toLowerCase()
    if (email && (await update({ recipients: [...recipients, email] }, 'Team email added')))
      setDraft('')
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
    <section className="card grid gap-5">
      <div className="row">
        <h2 className="tools">
          <Mail size={19} color="#ff8448" />
          Email alerts
        </h2>
        <label className="tools">
          <input
            type="checkbox"
            checked={enabled}
            disabled={busy}
            onChange={(e) => update({ enabled: e.target.checked }, 'Alert preferences saved')}
          />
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
      <b aria-live="polite">Team emails · {recipients.length}/5</b>
      {recipients.length < 5 && (
        <form className="row" onSubmit={add}>
          <input
            style={{ flex: '1 1 220px', minWidth: 0 }}
            type="email"
            required
            maxLength={254}
            aria-label="New team email"
            placeholder="teammate@example.com"
            value={draft}
            disabled={busy}
            onChange={(e) => setDraft(e.target.value)}
          />
          <button className="primary" disabled={busy || !draft.trim()}>
            <Plus size={16} />
            Add email
          </button>
        </form>
      )}
      {recipients.length === 0 ? (
        <p>No team emails added yet.</p>
      ) : (
        <ul aria-label="Saved team emails" className="grid gap-3">
          {recipients.map((email) => (
            <li key={email} className="row">
              <span style={{ overflowWrap: 'anywhere' }}>{email}</span>
              <div className="tools">
                {test(email)}
                <button
                  type="button"
                  className="danger"
                  disabled={busy}
                  aria-label={'Remove ' + email}
                  onClick={() =>
                    update(
                      { recipients: recipients.filter((item) => item !== email) },
                      'Team email removed',
                    )
                  }
                >
                  <Trash2 size={16} />
                  Remove
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
export default function EmailAlerts() {
  const req = useData('/email-alerts')
  return <Load request={req}>{(settings) => <RecipientSettings settings={settings} />}</Load>
}
