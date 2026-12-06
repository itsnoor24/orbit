import { useEffect, useState } from 'react'
import { archetypes, type Archetype } from '../experience/characterAssets'
import type { IncomingRequest } from '../experience/useConnections'
import type { IntroductionStatus, OrbitIntroduction, OrbitMessage } from '../supabase/recommendations'

const introductionLabels: Record<IntroductionStatus, string> = {
  pending_intermediary: 'Introduction requested',
  pending_target: 'Waiting for them to accept',
  accepted: 'Introduction accepted',
  declined: 'Introduction declined',
}

export function Inbox({
  requests,
  messages,
  introductions,
  onRespond,
  onRequestIntroduction,
  onRespondIntroduction,
  onViewProfile,
  onLocate,
  onClose,
}: {
  requests: IncomingRequest[]
  messages: OrbitMessage[]
  introductions: readonly OrbitIntroduction[]
  onRespond: (id: string, decision: 'confirmed' | 'declined') => Promise<void>
  onRequestIntroduction: (recommendationId: string) => Promise<void>
  onRespondIntroduction: (requestId: string, decision: 'accepted' | 'declined') => Promise<void>
  onViewProfile: (userId: string) => void
  onLocate: (userId: string) => void
  onClose: () => void
}) {
  const [pendingId, setPendingId] = useState<string | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  async function run(id: string, action: () => Promise<void>) {
    if (pendingId) return
    setPendingId(id)
    setError('')
    try {
      await action()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Orbit could not update that message.')
    } finally {
      setPendingId(null)
    }
  }

  const caughtUp = messages.length === 0 && requests.length === 0

  return (
    <section className="orbit-inbox" role="dialog" aria-labelledby="orbit-inbox-title">
      <header className="orbit-inbox-header">
        <h2 id="orbit-inbox-title">Inbox</h2>
        <button type="button" className="orbit-inbox-close" onClick={onClose} aria-label="Close inbox">
          <svg viewBox="0 0 20 20" aria-hidden="true"><path d="m5 5 10 10M15 5 5 15" /></svg>
        </button>
      </header>
      {caughtUp ? (
        <p className="orbit-inbox-empty">You're all caught up.</p>
      ) : (
        <>
          {messages.length > 0 && (
            <section aria-labelledby="orbit-notes-title">
              <h3 id="orbit-notes-title" className="orbit-inbox-section">From Orbit</h3>
              <ul className="orbit-inbox-list">
                {messages.map((message) => (
                  <OrbitNote
                    key={message.id}
                    message={message}
                    introduction={introductionFor(introductions, message)}
                    pending={pendingId === message.id}
                    onViewProfile={onViewProfile}
                    onLocate={onLocate}
                    onRequest={() => {
                      const recommendationId = message.recommendation?.id
                      if (!recommendationId) return
                      void run(message.id, () => onRequestIntroduction(recommendationId))
                    }}
                    onRespond={(decision) => {
                      const requestId = message.introduction?.id
                      if (!requestId) return
                      void run(message.id, () => onRespondIntroduction(requestId, decision))
                    }}
                  />
                ))}
              </ul>
            </section>
          )}
          {requests.length > 0 && (
            <section aria-labelledby="orbit-requests-title">
              <h3 id="orbit-requests-title" className="orbit-inbox-section">Connections</h3>
              <ul className="orbit-inbox-list">
                {requests.map((request) => (
                  <li key={request.id} className="orbit-request">
                    <p><strong>{request.name}</strong> wants to confirm you met.</p>
                    <div>
                      <button type="button" disabled={pendingId === request.id} onClick={() => { void run(request.id, () => onRespond(request.id, 'confirmed')) }}>
                        Confirm
                      </button>
                      <button type="button" disabled={pendingId === request.id} onClick={() => { void run(request.id, () => onRespond(request.id, 'declined')) }}>
                        Decline
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
      {error && <p className="orbit-inbox-error" role="alert">{error}</p>}
    </section>
  )
}

function OrbitNote({
  message,
  introduction,
  pending,
  onViewProfile,
  onLocate,
  onRequest,
  onRespond,
}: {
  message: OrbitMessage
  introduction: OrbitIntroduction | null
  pending: boolean
  onViewProfile: (userId: string) => void
  onLocate: (userId: string) => void
  onRequest: () => void
  onRespond: (decision: 'accepted' | 'declined') => void
}) {
  const recommendation = message.recommendation
  const character = recommendation ? characterLabel(recommendation.subjectArchetype) : null
  const warm = recommendation?.kind === 'warm_introduction' && recommendation.counterpartName
  const canAsk = recommendation?.kind === 'warm_introduction' && recommendation.active && !introduction
  const canAnswer = message.introduction && (
    (message.kind === 'introduction_ask' && message.introduction.status === 'pending_intermediary')
    || (message.kind === 'introduction_forward' && message.introduction.status === 'pending_target')
  )
  const profileId = message.subjectId

  return (
    <li className="orbit-note" data-kind={message.kind} data-unread={message.readAt ? 'false' : 'true'}>
      <p className="orbit-note-kicker">
        <OrbitMark />
        Orbit
        {character && <span>{character}</span>}
      </p>
      <p className="orbit-note-body">{message.body}</p>
      {warm && recommendation && (
        <ol className="orbit-path" aria-label={`You, then ${recommendation.subjectName}, then ${recommendation.counterpartName}`}>
          <PathStep name="You" />
          <PathStep name={recommendation.subjectName} />
          <PathStep name={recommendation.counterpartName ?? ''} />
        </ol>
      )}
      {introduction && message.kind === 'recommendation' && (
        <p className="orbit-note-status">{introductionLabels[introduction.status]}</p>
      )}
      <div className="orbit-note-actions">
        {profileId && (
          <button type="button" onClick={() => onViewProfile(profileId)}>View profile</button>
        )}
        {(message.kind === 'recommendation' || message.kind === 'introduction_accepted') && profileId && (
          <button type="button" onClick={() => onLocate(profileId)}>Locate in world</button>
        )}
        {canAsk && (
          <button type="button" className="is-primary" disabled={pending} onClick={onRequest}>
            Request an introduction
          </button>
        )}
        {canAnswer && (
          <>
            <button type="button" className="is-primary" disabled={pending} onClick={() => onRespond('accepted')}>
              Accept
            </button>
            <button type="button" disabled={pending} onClick={() => onRespond('declined')}>
              Decline
            </button>
          </>
        )}
      </div>
    </li>
  )
}

function PathStep({ name }: { name: string }) {
  return (
    <li>
      <span>{name}</span>
    </li>
  )
}

function OrbitMark() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <path d="M8 1.2 9.1 6 14 8 9.1 10 8 14.8 6.9 10 2 8 6.9 6Z" />
    </svg>
  )
}

function characterLabel(id: string) {
  return id in archetypes ? archetypes[id as Archetype].name : null
}

function introductionFor(introductions: readonly OrbitIntroduction[], message: OrbitMessage) {
  const recommendationId = message.recommendation?.id
  if (!recommendationId) return null
  return introductions.find((item) => item.recommendationId === recommendationId) ?? null
}
