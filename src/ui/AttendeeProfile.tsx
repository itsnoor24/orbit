import { useLayoutEffect, useRef, type CSSProperties } from 'react'
import { archetypes } from '../experience/characterAssets'
import type { Attendee } from '../experience/attendees'
import type { ConnectionStatus } from '../experience/useConnections'
import { linkedInProfileUrl } from '../onboarding/data'
import { taxonomy, type TaxonomyId } from '../onboarding/taxonomy'
import './attendeeProfile.css'

const connectionLabels: Record<ConnectionStatus, string> = {
  new: "We've met!",
  awaiting: 'Awaiting confirmation',
  connected: 'Connected',
}

export function AttendeeProfile({ attendee, own, status, metHere = false, busy = false, error = '', onMeet, onClose }: {
  attendee: Attendee
  own: boolean
  status: ConnectionStatus
  metHere?: boolean
  busy?: boolean
  error?: string
  onMeet: () => void
  onClose: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const close = useRef<HTMLButtonElement>(null)
  const pressedOutside = useRef(false)
  const archetype = archetypes[attendee.archetype]
  const profile = attendee.profile
  const name = profile?.fullName || archetype.name
  const linkedIn = profile?.linkedIn ? linkedInProfileUrl(profile.linkedIn) : null

  useLayoutEffect(() => {
    const panel = dialog.current
    if (!panel) return
    panel.showModal()
    close.current?.focus({ preventScroll: true })
    return () => panel.close()
  }, [])

  return (
    <dialog ref={dialog} className="attendee-profile" data-ui="attendee-profile"
      aria-labelledby="attendee-profile-name" style={{ '--profile-accent': archetype.color } as CSSProperties}
      onCancel={(event) => { event.preventDefault(); onClose() }}
      onPointerDown={(event) => { pressedOutside.current = event.target === event.currentTarget }}
      onClick={(event) => { if (pressedOutside.current && event.target === event.currentTarget) onClose() }}>
      <div className="attendee-profile-shell">
        <button ref={close} type="button" className="attendee-profile-close" onClick={onClose} aria-label="Close profile">
          <svg viewBox="0 0 20 20" aria-hidden="true"><path d="m5 5 10 10M15 5 5 15" /></svg>
        </button>
        <div className="attendee-profile-content">
          <header className="attendee-profile-heading">
            <p className="attendee-profile-archetype">{archetype.name}</p>
            <h2 id="attendee-profile-name">{name}</h2>
            {profile?.occupation && <p className="attendee-profile-occupation">{profile.occupation}</p>}
            {linkedIn && <a className="attendee-profile-link" href={linkedIn} target="_blank" rel="noopener noreferrer">
              LinkedIn <svg viewBox="0 0 20 20" aria-hidden="true">
                <path d="M10 4h6v6m0-6-7 7m4 0v5H4V7h5" />
              </svg>
            </a>}
          </header>
          {profile?.bio && <p className="attendee-profile-bio">{profile.bio}</p>}
          {profile && <>
            <ProfileChips ids={profile.offering} field="offering" title="Can offer" />
            <ProfileChips ids={profile.seeking} field="seeking" title="Seeking" />
          </>}
        </div>
        {!own && <footer className="attendee-profile-footer">
          {status === 'new' || (status === 'connected' && !metHere) ? (
            <button className="attendee-profile-meet" type="button" onClick={onMeet} disabled={busy}
              aria-label={connectionLabels.new} aria-describedby="attendee-profile-meet-description">
              <strong>{connectionLabels.new}</strong>
              <span id="attendee-profile-meet-description">
                {status === 'connected' ? 'Record that you met at this event.' : 'Bring this person into your Orbit.'}
              </span>
            </button>
          ) : (
            <div className="attendee-profile-status" data-status={status} role="status">
              {connectionLabels[status]}
            </div>
          )}
          {error && <p className="attendee-profile-error" role="alert">{error}</p>}
        </footer>}
      </div>
    </dialog>
  )
}

function ProfileChips({ ids, field, title }: { ids: TaxonomyId[]; field: 'offering' | 'seeking'; title: string }) {
  const selected = taxonomy.filter(({ id }) => ids.includes(id))
  if (!selected.length) return null
  return (
    <section className="attendee-profile-tags" data-kind={field}>
      <h3>{title}</h3>
      <ul>{selected.map((item) => <li key={item.id}>{item[field]}</li>)}</ul>
    </section>
  )
}
