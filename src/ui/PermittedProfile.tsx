import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { linkedInProfileUrl, type OnboardingData } from '../onboarding/data'
import { getProfile } from '../supabase/api'
import './attendeeProfile.css'

export function PermittedProfile({ userId, onClose }: { userId: string; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const close = useRef<HTMLButtonElement>(null)
  const pressedOutside = useRef(false)
  const [profile, setProfile] = useState<OnboardingData | null | undefined>(undefined)

  useLayoutEffect(() => {
    const panel = dialog.current
    if (!panel) return
    panel.showModal()
    close.current?.focus({ preventScroll: true })
    return () => panel.close()
  }, [])

  useEffect(() => {
    let cancel = false
    setProfile(undefined)
    void getProfile(userId)
      .then((next) => { if (!cancel) setProfile(next) })
      .catch(() => { if (!cancel) setProfile(null) })
    return () => { cancel = true }
  }, [userId])

  const linkedIn = profile?.linkedIn ? linkedInProfileUrl(profile.linkedIn) : null

  return (
    <dialog
      ref={dialog}
      className="attendee-profile"
      data-ui="permitted-profile"
      aria-labelledby="permitted-profile-name"
      style={{ '--profile-accent': '#c6a15b' } as CSSProperties}
      onCancel={(event) => { event.preventDefault(); onClose() }}
      onPointerDown={(event) => { pressedOutside.current = event.target === event.currentTarget }}
      onClick={(event) => { if (pressedOutside.current && event.target === event.currentTarget) onClose() }}
    >
      <div className="attendee-profile-shell">
        <button ref={close} type="button" className="attendee-profile-close" onClick={onClose} aria-label="Close profile">
          <svg viewBox="0 0 20 20" aria-hidden="true"><path d="m5 5 10 10M15 5 5 15" /></svg>
        </button>
        <div className="attendee-profile-content">
          {profile === undefined ? (
            <p className="attendee-profile-bio">Orbit is opening this profile.</p>
          ) : profile === null ? (
            <p className="attendee-profile-bio">Orbit can only show a profile you're allowed to see.</p>
          ) : (
            <>
              <header className="attendee-profile-heading">
                <p className="attendee-profile-archetype">Introduction</p>
                <h2 id="permitted-profile-name">{profile.fullName}</h2>
                {profile.occupation && <p className="attendee-profile-occupation">{profile.occupation}</p>}
                {linkedIn && <a className="attendee-profile-link" href={linkedIn} target="_blank" rel="noopener noreferrer">
                  LinkedIn <svg viewBox="0 0 20 20" aria-hidden="true">
                    <path d="M10 4h6v6m0-6-7 7m4 0v5H4V7h5" />
                  </svg>
                </a>}
              </header>
              {profile.bio && <p className="attendee-profile-bio">{profile.bio}</p>}
            </>
          )}
        </div>
      </div>
    </dialog>
  )
}
