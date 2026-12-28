import React, { useState } from 'react'
import { ShieldCheck, UserPlus, Users } from 'lucide-react'
import { Head, Modal, Select, initials } from '../workspace/core.jsx'
import { Action, Link, PanelTitle, submit, useLive } from './ui.jsx'

const roles = ['Viewer', 'Operator']
function Role({ value, onChange }) {
  return (
    <label>
      Role
      <Select name="role" label="Role" value={value} onChange={onChange} options={roles} />
    </label>
  )
}
export function Team() {
  const { user, data, owner, act, busy, error, clearError } = useLive()
  const [editing, edit] = useState(null)
  const [role, setRole] = useState('Viewer')
  const [remove, setRemove] = useState(false)
  function manage(member) {
    clearError()
    edit(member)
    setRole(member.role || 'Viewer')
    setRemove(false)
  }
  function close() {
    if (!busy) {
      edit(null)
      clearError()
    }
  }
  const adding = editing && !editing.id
  return (
    <>
      <Head
        title="Team"
        subtitle={
          data.workspace.name +
          ' · ' +
          data.members.length +
          (data.members.length === 1 ? ' member' : ' members')
        }
      >
        {owner && (
          <Action primary onClick={() => manage({})}>
            <UserPlus size={15} />
            Add member
          </Action>
        )}
      </Head>
      <div className="ax-grid">
        <section className="ax-panel">
          <PanelTitle title="Workspace members">
            <Users size={16} />
          </PanelTitle>
          {data.members.map((m) => (
            <div key={m.id} className="lv-row">
              <span className="ax-avatar">{initials(m.name)}</span>
              <div>
                <strong>
                  {m.name}
                  {m.id === user.id ? ' (you)' : ''}
                </strong>
                <small>@{m.username}</small>
              </div>
              <div className="ax-actions">
                <span>{m.role}</span>
                {owner && m.role !== 'Owner' && <Action onClick={() => manage(m)}>Manage</Action>}
              </div>
            </div>
          ))}
        </section>
        <aside className="ax-panel">
          <PanelTitle title="Access levels" to="policies" link="Policies" />
          <div className="ax-padded lv-copy">
            <strong>Owner</strong>
            <p>Manage members, configure connectors, change approval policy and operate incidents.</p>
            <strong>Operator</strong>
            <p>Import records, sync sources and manage incidents from investigation to verification.</p>
            <strong>Viewer</strong>
            <p>Read incidents, evidence, connector details and the audit trail.</p>
          </div>
        </aside>
      </div>
      {editing && (
        <Modal
          title={adding ? 'Add member' : remove ? 'Remove access' : 'Manage member'}
          onClose={close}
          toast={error && { error: true, message: error }}
        >
          <form
            className="ax-form"
            onSubmit={submit(async (params) => {
              const username = adding ? params.username.trim().toLowerCase() : editing.username
              const next = await act(
                remove ? 'removeMember' : 'member',
                remove ? { username } : { username, role },
                remove ? 'Member removed' : adding ? 'Member added' : 'Access updated'
              )
              if (next) edit(null)
            })}
          >
            {adding ? (
              <>
                <label>
                  Username
                  <input
                    required
                    name="username"
                    placeholder="Exact username"
                    pattern="[a-z0-9_\-]{3,32}"
                    minLength={3}
                    maxLength={32}
                    autoComplete="off"
                  />
                </label>
                <p>
                  The person must already have an AxiomOps account. Confirm the username with them before
                  granting access to workspace data.
                </p>
              </>
            ) : (
              <p>
                {editing.name} · @{editing.username}
              </p>
            )}
            {remove ? (
              <p>
                This person will lose access to the workspace. Their past activity stays in the audit trail.
              </p>
            ) : (
              <Role value={role} onChange={(e) => setRole(e.target.value)} />
            )}
            <div className="ax-actions">
              {!adding && !remove && (
                <button type="button" className="ax-link ax-red" onClick={() => setRemove(true)}>
                  Remove access
                </button>
              )}
              <Action primary={!remove} danger={remove} disabled={!remove && role === editing.role}>
                {adding ? 'Add member' : remove ? 'Confirm removal' : 'Save role'}
              </Action>
            </div>
          </form>
        </Modal>
      )}
    </>
  )
}
export function Policies() {
  const { data, owner, act } = useLive()
  const { requireSecond } = data.workspace
  const operators = data.members.filter((m) => m.role !== 'Viewer').length
  const [draft, set] = useState(null)
  const enabled = draft ?? requireSecond
  return (
    <>
      <Head title="Policies" subtitle="Control who can approve incident response plans." />
      <div className="ax-grid">
        <section className="ax-panel">
          <PanelTitle title="Approval policy">
            <ShieldCheck size={17} />
          </PanelTitle>
          <form
            className="ax-form ax-assign"
            onSubmit={submit(async () => {
              if (await act('policy', { requireSecond: enabled }, 'Policy updated')) set(null)
            })}
          >
            <label className="lv-check">
              <input
                type="checkbox"
                checked={enabled}
                disabled={!owner}
                onChange={(e) => set(e.target.checked)}
              />
              Require a second reviewer
            </label>
            <p>
              {enabled
                ? 'A different operator or owner must approve the proposal. The person who submitted it cannot approve their own work.'
                : 'Owners and operators can approve their own proposals. Every approval is recorded in the audit trail.'}
            </p>
            {enabled && operators < 2 && (
              <p className="ax-amber">
                This workspace needs another operator before proposals can be approved.{' '}
                <Link to="team" className="ax-link">
                  Manage team
                </Link>
              </p>
            )}
            {owner ? (
              <div className="ax-actions">
                <Action primary disabled={enabled === requireSecond}>
                  Save policy
                </Action>
              </div>
            ) : (
              <p>Only the workspace owner can change this policy.</p>
            )}
          </form>
        </section>
        <section className="ax-panel ax-padded lv-copy">
          <h2>Human review</h2>
          <p>
            Review the incident evidence before approving a plan. The AI model can suggest steps but cannot
            act on connected systems.
          </p>
          <p>
            Operators carry out approved actions and record a verified outcome before closing the incident.
          </p>
          <Link className="ax-link" to="audit">
            View audit trail
          </Link>
        </section>
      </div>
    </>
  )
}
