import React, { useState } from 'react'
import { Mail, Plus, Trash2 } from 'lucide-react'
import { api, Load, useAction, useData } from './ui'

function RecipientSettings({ settings }) {
  const { busy, run } = useAction()
  const [enabled, setEnabled] = useState(settings.enabled)
  const [rows, setRows] = useState(settings.recipients)
  const primary = rows.find((item) => item.email === settings.primary)
  const extra = rows.filter((item) => item.email !== settings.primary)
  const [adding, setAdding] = useState(false)

  async function save(event) {
    event.preventDefault()
    const form = event.currentTarget
    const fields = new FormData(form)
    const recipients = rows.filter((item) => !item.managed).map(({ email }) => ({ email }))
    const key = fields.get('primaryKey')?.trim()
    if (key) {
      const current = recipients.find((item) => item.email === settings.primary)
      if (current) current.key = key
      else recipients.push({ email: settings.primary, key })
    }
    if (adding)
      recipients.push({ email: fields.get('email').trim(), key: fields.get('key').trim() })
    const response = await run(
      () => api.put('/email-alerts', { enabled, recipients }),
      'Email settings saved',
    )
    if (response) {
      form.reset()
      setRows(response.data.data.recipients)
      setAdding(false)
    }
  }
  function test(email) {
    run(
      () => api.post('/email-alerts/test', { email }),
      'Web3Forms accepted the test. Check the linked inbox.',
    )
  }
  return (
    <form className="card grid gap-5" onSubmit={save}>
      <div className="row">
        <h2 className="tools">
          <Mail size={19} color="#ff8448" /> Email alerts
        </h2>
        <label className="tools">
          <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
          Enable alerts
        </label>
      </div>
      <p>
        Across all your projects, get notified after three consecutive failures, on recovery, when
        latency crosses the monitor threshold, or when a deployment fails.
      </p>
      <div className="row">
        <div>
          <small>Account inbox</small>
          <h3>{settings.primary}</h3>
        </div>
        {primary?.valid && (
          <button type="button" disabled={busy} onClick={() => test(primary.email)}>
            Send test
          </button>
        )}
      </div>
      {!primary?.managed && (
        <label>
          Web3Forms key for your account email
          <input
            type="password"
            autoComplete="off"
            name="primaryKey"
            required={enabled && !primary?.valid}
            placeholder={
              primary?.valid ? 'Saved · leave blank to keep' : 'Enter the key linked to your email'
            }
          />
        </label>
      )}
      <p>
        Each free Web3Forms key delivers to its own registered inbox. The address here labels that
        inbox. Use Send test to verify delivery.
      </p>
      <a href="https://web3forms.com/#start" target="_blank" rel="noreferrer">
        Get a key from Web3Forms ↗
      </a>
      <div className="row">
        <b>Additional inboxes · {extra.length}/5</b>
        {!adding && extra.length < 5 && (
          <button type="button" disabled={busy} onClick={() => setAdding(true)}>
            <Plus size={16} />
            Add inbox
          </button>
        )}
      </div>
      {extra.map((item) => (
        <div className="row" key={item.email}>
          <span>{item.email}</span>
          <div className="tools">
            {item.valid ? (
              <button type="button" disabled={busy} onClick={() => test(item.email)}>
                Send test
              </button>
            ) : (
              <p>Reconnect this inbox.</p>
            )}
            <button
              type="button"
              className="danger"
              disabled={busy}
              aria-label={'Remove ' + item.email}
              onClick={() => {
                if (confirm('Remove ' + item.email + ' from the list when you save?'))
                  setRows(rows.filter((r) => r !== item))
              }}
            >
              <Trash2 size={16} />
            </button>
          </div>
        </div>
      ))}
      {adding && (
        <div className="fields">
          <label>
            Recipient email
            <input type="email" name="email" placeholder="teammate@example.com" required />
          </label>
          <label>
            Key for this inbox
            <input name="key" type="password" autoComplete="off" required />
          </label>
          <button type="button" onClick={() => setAdding(false)}>
            Cancel addition
          </button>
        </div>
      )}
      <div className="tools">
        <button disabled={busy} className="primary">
          {busy ? 'Please wait…' : 'Save email settings'}
        </button>
      </div>
    </form>
  )
}

export default function EmailAlerts() {
  const req = useData('/email-alerts')
  return <Load request={req}>{(settings) => <RecipientSettings settings={settings} />}</Load>
}
