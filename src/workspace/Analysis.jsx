import React, { useState } from 'react'
import { Download, FlaskConical, History, Play, Search } from 'lucide-react'
import { api, download, Empty, Head, Link, PanelHead, Select, dateTime, useWorkspace } from './core.jsx'
import { Pagination } from './Operations.jsx'

export function Audit() {
  const { data, query, tenant } = useWorkspace()
  const [term, setTerm] = useState(query.get('case') || query.get('q') || '')
  const [actor, setActor] = useState('All actors')
  const [page, setPage] = useState(0)
  const [kind, setKind] = useState('All actions')
  const choices = (key) => [...new Set(data.audit.map((a) => a[key]))].sort()
  const entries = data.audit.filter(
    (a) =>
      (actor === 'All actors' || a.actor === actor) &&
      (kind === 'All actions' || a.action === kind) &&
      [a.actor, a.action, a.id, a.detail, a.correlationId]
        .join(' ')
        .toLowerCase()
        .includes(term.trim().toLowerCase())
  )
  return (
    <>
      <Head
        title="Audit trail"
        subtitle="Inspect the sequence of events for each investigation and approval."
      >
        <button
          className="ax-btn"
          disabled={!entries.length}
          onClick={() => download(tenant + '-audit', entries)}
        >
          <Download size={15} />
          Export JSON
        </button>
      </Head>
      <section className="ax-panel">
        <div className="ax-filters">
          <label className="ax-search-input">
            <Search size={15} />
            <input
              type="search"
              value={term}
              onChange={(e) => {
                setTerm(e.target.value)
                setPage(0)
              }}
              placeholder="Find an event or correlation ID…"
              aria-label="Search audit trail"
            />
          </label>
          <Select
            label="Actor"
            value={actor}
            onChange={(e) => {
              setActor(e.target.value)
              setPage(0)
            }}
            options={['All actors', ...choices('actor')]}
          />
          <Select
            label="Action"
            value={kind}
            onChange={(e) => {
              setKind(e.target.value)
              setPage(0)
            }}
            options={['All actions', ...choices('action')]}
          />
        </div>
        {!entries.length && <Empty title="No matching events" icon={History} />}
        {entries.slice(page * 12, (page + 1) * 12).map((a) => (
          <div className="ax-audit" key={a.id}>
            <span>
              <time title={a.at}>{dateTime(a.at)}</time>
              <small>{a.id}</small>
            </span>
            <span>
              <strong>{a.action}</strong>
              <small>{a.detail}</small>
            </span>
            <span>
              {a.actor}
              <small>
                {a.incidentId ? (
                  <Link className="ax-link" to={'incidents/' + a.incidentId}>
                    {a.correlationId}
                  </Link>
                ) : (
                  a.correlationId
                )}
              </small>
            </span>
          </div>
        ))}
        <Pagination page={page} setPage={setPage} total={entries.length} size={12} />
      </section>
    </>
  )
}

export function Evaluation() {
  const { tenant } = useWorkspace()
  const [report, setReport] = useState(null)
  const [error, setError] = useState('')
  const [working, setWorking] = useState(false)
  const [page, setPage] = useState(0)
  async function run() {
    setError('')
    setWorking(true)
    try {
      setReport(await api('evaluate?tenant=' + encodeURIComponent(tenant), null, AbortSignal.timeout(20000)))
      setPage(0)
    } catch (e) {
      setError(e.message)
    } finally {
      setWorking(false)
    }
  }
  return (
    <>
      <Head
        title="Evaluation lab"
        subtitle="Benchmark deterministic investigation rules against synthetic cases."
      >
        {report && (
          <button className="ax-btn" onClick={() => download('axiomops-evaluation', report)}>
            <Download size={14} />
            Export JSON
          </button>
        )}
        <button className="ax-btn ax-primary" onClick={run} disabled={working}>
          <Play size={14} />
          {working ? 'Running…' : 'Run evaluation'}
        </button>
      </Head>
      {error && (
        <p role="alert" className="ax-alert ax-red">
          {error}
        </p>
      )}
      {!report ? (
        <section className="ax-panel">
          <Empty title="Run a benchmark to see measured results" icon={FlaskConical}>
            <p>Tests run locally without calling a paid AI provider or changing any operational data.</p>
          </Empty>
        </section>
      ) : (
        <>
          <section className="ax-panel">
            <PanelHead title={'Evaluation results · ' + report.samples + ' cases'} />
            <div className="ax-report">
              {report.results.map((r) => (
                <div key={r.name}>
                  <h3>{r.name}</h3>
                  <dl className="ax-rows">
                    <div>
                      <dt>Accuracy</dt>
                      <dd className="ax-green">{r.accuracy}%</dd>
                    </div>
                    <div>
                      <dt>Evidence precision</dt>
                      <dd>{r.refs ? r.precision + '%' : 'N/A'}</dd>
                    </div>
                    <div>
                      <dt>Unsupported claims</dt>
                      <dd>{r.claims ? r.unsupported + '%' : 'N/A'}</dd>
                    </div>
                    <div>
                      <dt>Latency</dt>
                      <dd>{r.latency} ms</dd>
                    </div>
                  </dl>
                </div>
              ))}
            </div>
            <p className="ax-padded">
              Latency measures local rule execution per case. The category baseline cites no evidence. This
              test uses synthetic records and cannot predict production accuracy.
            </p>
          </section>
          <section className="ax-panel">
            <PanelHead title="Case results · Correlated rules" />
            {report.cases.slice(page * 10, (page + 1) * 10).map((c) => (
              <div className="ax-audit" key={c.id}>
                <code>{c.id}</code>
                <span>
                  {c.scenario}
                  <small>Expected · {c.expected}</small>
                </span>
                <span className={c.expected === c.predicted ? 'ax-green' : 'ax-amber'}>{c.predicted}</span>
              </div>
            ))}
            <Pagination page={page} setPage={setPage} total={report.cases.length} size={10} />
          </section>
        </>
      )}
    </>
  )
}
