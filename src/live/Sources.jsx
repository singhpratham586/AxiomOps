import React, { useState } from 'react'
import {
  Activity,
  ArrowRight,
  Check,
  Copy,
  Download,
  FileSpreadsheet,
  Github,
  PlugZap,
  RefreshCw,
  Unplug,
  Webhook,
} from 'lucide-react'
import { Head, Empty, Select, Modal, dateTime } from '../workspace/core.jsx'
import { Action, Link, PanelTitle, submit, useLive } from './ui.jsx'

const types = {
  github: [Github, 'GitHub Issues', 'Import open issues from a repository.'],
  statuspage: [Activity, 'Status feeds', 'Monitor unresolved service incidents.'],
  webhook: [Webhook, 'Inbound webhook', 'Receive events from an external system.'],
  csv: [FileSpreadsheet, 'CSV import', 'Upload exported incident records.'],
}
const services = { github: 'GitHub', cloudflare: 'Cloudflare', openai: 'OpenAI', vercel: 'Vercel' }
function CopyField({ title, value, hide }) {
  const [state, set] = useState('')
  return (
    <div>
      <label>
        {title}
        <input readOnly type={hide ? 'password' : 'text'} value={value} onFocus={(e) => e.target.select()} />
      </label>
      <button
        className="ax-link"
        type="button"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value)
            set('Copied')
          } catch {
            set('Select the field and copy manually.')
          }
        }}
      >
        {state === 'Copied' ? <Check size={14} /> : <Copy size={14} />}
        {state || 'Copy ' + title.toLowerCase()}
      </button>
    </div>
  )
}
function WebhookSetup({ info, close }) {
  return (
    <Modal title="Webhook created" onClose={close}>
      <form className="ax-form" autoComplete="off" onSubmit={submit(close)}>
        <p>
          Save the token in your sending service now. It will only be shown once. Disconnect this source to
          revoke access.
        </p>
        <CopyField title="Endpoint" value={info.url} />
        <CopyField title="Bearer token" value={info.token} hide />
        <div>
          <strong>Send a JSON event</strong>
          <p>
            Use POST with <code>Authorization: Bearer &lt;token&gt;</code> and{' '}
            <code>Content-Type: application/json</code>. Use a unique reference for each incident.
          </p>
        </div>
        <pre className="lv-preview">
          {JSON.stringify(
            {
              externalId: '<event-id>',
              title: '<incident title>',
              description: '<observations>',
              severity: 'High',
            },
            null,
            2
          )}
        </pre>
        <Action primary>Done</Action>
      </form>
    </Modal>
  )
}
function Config({ type, close, created }) {
  const { act, error, clearError, busy, go } = useLive()
  const [problem, setProblem] = useState('')
  const csv = type === 'csv'
  const [Icon, title] = types[type]
  async function save(params) {
    setProblem('')
    clearError()
    if (csv) {
      const file = params.file
      if (!file?.size || file.size > 131072) return setProblem('Choose a nonempty CSV file up to 128 KiB.')
      try {
        params = { text: new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer()) }
      } catch {
        return setProblem('Save this file as UTF-8 CSV and try again.')
      }
    } else params.type = type
    const result = await act(
      csv ? 'csv' : 'connect',
      params,
      type === 'webhook' ? '' : csv ? 'CSV imported' : 'Source connected'
    )
    if (!result) return
    close()
    if (result.webhook) created(result.webhook)
    if (csv) go('incidents')
  }
  return (
    <Modal
      title={title}
      toast={(problem || error) && { error: true, message: problem || error }}
      onClose={() => {
        if (!busy) close()
      }}
    >
      <form className="ax-form" onSubmit={submit(save)}>
        {type === 'github' && (
          <>
            <label>
              Repository
              <input
                name="target"
                placeholder="owner/repository"
                required
                maxLength={140}
                autoComplete="off"
              />
            </label>
            <label>
              GitHub token (optional)
              <input
                type="password"
                name="secret"
                placeholder="Leave empty for public repositories"
                autoComplete="new-password"
                maxLength={500}
              />
            </label>
            <p>
              For private repositories use a fine-grained token limited to this repository with read access to
              Issues. Imported issue titles and descriptions are visible to your workspace members.
            </p>
            <p>
              Sync scans the 30 most recently updated open issues and pull requests, importing only issues.
            </p>
          </>
        )}
        {type === 'statuspage' && (
          <>
            <label>
              Service
              <Select label="Service" name="target">
                {Object.entries(services).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
            </label>
            <p>
              Sync imports up to 30 unresolved events from the public status feed. A healthy service may
              return zero incidents.
            </p>
          </>
        )}
        {type === 'webhook' && (
          <>
            <label>
              Source name
              <input name="target" required minLength={2} maxLength={60} placeholder="Monitoring service" />
            </label>
            <p>
              Generate an endpoint and a private token. Authorized JSON events create incidents in this
              workspace.
            </p>
          </>
        )}
        {csv && (
          <>
            <label>
              UTF-8 CSV file
              <input type="file" name="file" accept=".csv,text/csv" required />
            </label>
            <p>
              Up to 100 rows and 128 KiB. Include a title column. Optional columns are description, severity
              and externalId. Choose Critical, High, Medium or Low for severity.
            </p>
            <p>
              Titles can contain up to 160 characters and descriptions up to 1,200. Supply a unique externalId
              to identify each event.
            </p>
            <a
              download="axiomops-incidents.csv"
              className="ax-link"
              href="data:text/csv;charset=utf-8,title%2Cdescription%2Cseverity%2CexternalId%0D%0A"
            >
              <Download size={15} />
              Download CSV template
            </a>
          </>
        )}
        <Action primary loading={busy}>
          {!busy && <Icon size={15} />}
          {csv ? 'Import CSV' : type === 'webhook' ? 'Create webhook' : 'Connect source'}
        </Action>
      </form>
    </Modal>
  )
}
export default function Sources() {
  const { data, query, owner, write, act, busy, pending, error, clearError } = useLive()
  const [type, setType] = useState(write && query.get('import') === 'csv' ? 'csv' : null)
  const [remove, setRemove] = useState(null)
  const [info, setInfo] = useState(null)
  function close() {
    setType(null)
    setRemove(null)
    clearError()
  }
  return (
    <>
      <Head
        title="Connectors"
        subtitle="Import issues and service alerts on demand or receive events through authenticated webhooks."
      >
        <Link className="ax-btn" to="incidents">
          View incidents <ArrowRight size={15} />
        </Link>
      </Head>
      {write && (
        <section className="ax-panel">
          <PanelTitle title={owner ? 'Add a source' : 'Import records'} />
          <div className="lv-source-list">
            {Object.entries(types)
              .filter(([key]) => owner || key === 'csv')
              .map(([key, [Icon, label, description]]) => (
                <button
                  key={key}
                  disabled={busy}
                  className="lv-source"
                  onClick={() => {
                    clearError()
                    setType(key)
                  }}
                >
                  <span className="ax-invest-icon">
                    <Icon size={21} />
                  </span>
                  <strong>
                    {label}
                    <ArrowRight size={14} />
                  </strong>
                  <p>{description}</p>
                </button>
              ))}
          </div>
        </section>
      )}
      <section className="ax-panel">
        <PanelTitle title="Configured sources">
          <code>{data.connectors.length}</code>
        </PanelTitle>
        {!data.connectors.length && (
          <Empty title="No connected sources" icon={Unplug}>
            <p>
              {owner
                ? 'Choose a source above to get started. CSV files are imported once.'
                : 'An owner can configure integrations for this workspace.'}
            </p>
          </Empty>
        )}
        {data.connectors.map((c) => {
          const [Icon, label] = types[c.type] || [PlugZap, c.type]
          const sync = pending?.action === 'sync' && pending.id === c.id
          return (
            <div key={c.id} className="lv-row">
              <span className="ax-invest-icon">
                <Icon size={21} />
              </span>
              <div>
                <strong>{c.type === 'statuspage' ? services[c.target] || c.target : c.target}</strong>
                <small>
                  {label} · {c.type === 'webhook' ? 'Last event' : 'Last sync'} {dateTime(c.lastSync)} ·{' '}
                  {c.count} records
                </small>
              </div>
              <div className="ax-actions">
                {write && c.type !== 'webhook' && (
                  <Action loading={sync} onClick={() => act('sync', { id: c.id }, 'Sync complete')}>
                    {!sync && <RefreshCw size={15} />}Sync now
                  </Action>
                )}
                {owner && (
                  <Action
                    danger
                    onClick={() => {
                      clearError()
                      setRemove(c)
                    }}
                  >
                    Disconnect
                  </Action>
                )}
              </div>
            </div>
          )
        })}
      </section>
      {type && <Config type={type} close={close} created={setInfo} />}
      {info && <WebhookSetup info={info} close={() => setInfo(null)} />}
      {remove && (
        <Modal
          title="Disconnect source"
          toast={error && { error: true, message: error }}
          onClose={() => {
            if (!busy) close()
          }}
        >
          <div className="ax-form">
            <p>
              Stop receiving data from <strong>{remove.target}</strong> in this workspace. Existing incidents
              remain available.
            </p>
            <Action
              danger
              onClick={async () => {
                if (await act('disconnect', { id: remove.id }, 'Source disconnected')) close()
              }}
            >
              Confirm disconnect
            </Action>
          </div>
        </Modal>
      )}
    </>
  )
}
