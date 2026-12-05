import { useLayoutEffect, useRef, type CSSProperties } from 'react'
import { archetypes } from '../experience/characterAssets'
import type { Attendee } from '../experience/attendees'
import type { ConnectionStatus } from '../experience/useMockConnections'
import { linkedInProfileUrl } from '../onboarding/data'
import { taxonomy, type TaxonomyId } from '../onboarding/taxonomy'
import './attendeeProfile.css'

const connectionLabels: Record<ConnectionStatus, string> = {
  new: "We've met!",
  awaiting: 'Awaiting confirmation',
  connected: 'Connected',
}

export function AttendeeProfile({ attendee, own, status, onMeet, onClose }: {
  attendee: Attendee
  own: boolean
  status: ConnectionStatus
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
          <header>
            <p className="attendee-profile-archetype">{archetype.name}</p>
            <h2 id="attendee-profile-name">{name}</h2>
            {profile?.occupation && <p className="attendee-profile-occupation">{profile.occupation}</p>}
          </header>
          {profile?.bio && <p className="attendee-profile-bio">{profile.bio}</p>}
          {profile && <>
            <ProfileChips ids={profile.offering} field="offering" title="Can offer" />
            <ProfileChips ids={profile.seeking} field="seeking" title="Seeking" />
          </>}
          {linkedIn && <a className="attendee-profile-link" href={linkedIn} target="_blank" rel="noopener noreferrer">
            LinkedIn <svg viewBox="0 0 20 20" aria-hidden="true">
              <path d="M10 4h6v6m0-6-7 7m4 0v5H4V7h5" />
            </svg>
          </a>}
        </div>
        {!own && <footer className="attendee-profile-footer">
          {status === 'new' ? (
            <button className="attendee-profile-meet" type="button" onClick={onMeet}
              aria-label={connectionLabels.new} aria-describedby="attendee-profile-meet-description">
              <strong>{connectionLabels.new}</strong>
              <span id="attendee-profile-meet-description">Bring this person into your Orbit.</span>
            </button>
          ) : (
            <div className="attendee-profile-status" data-status={status} role="status">
              {connectionLabels[status]}
            </div>
          )}
        </footer>}
      </div>
    </dialog>
  )
}

function ProfileChips({ ids, field, title }: { ids: TaxonomyId[]; field: 'offering' | 'seeking'; title: string }) {
  const selected = taxonomy.filter(({ id }) => ids.includes(id))
  if (!selected.length) return null
  return (
    <section className="attendee-profile-tags">
      <h3>{title}</h3>
      <ul>{selected.map((item) => <li key={item.id}>{item[field]}</li>)}</ul>
    </section>
  )
}
