import { useEffect, useState } from 'react'
import { archetypes, type Archetype } from '../experience/characterAssets'
import type { Attendee } from '../experience/attendees'
import type { ConnectionStatus, IncomingRequest } from '../experience/useConnections'
import type { DirectConversation, DirectMessage, DirectPeer } from '../supabase/messages'
import type { IntroductionStatus, OrbitIntroduction, OrbitMessage, OrbitRecommendation } from '../supabase/recommendations'
import { CharacterThumb } from './CharacterThumb'
import { Conversation } from './Conversation'
import { timeLabel, timeTitle } from './timeLabel'

const introductionLabels: Record<IntroductionStatus, string> = {
  pending_intermediary: 'Introduction requested',
  pending_target: 'Waiting for them to accept',
  accepted: 'Introduction accepted',
  declined: 'Introduction declined',
}

export type InboxTab = 'messages' | 'orbit' | 'requests'

const orbitKinds = new Set(['recommendation', 'introduction_accepted', 'introduction_declined'])
const requestKinds = new Set(['introduction_ask', 'introduction_forward'])

export function Inbox({
  tab,
  onTab,
  requests,
  messages,
  introductions,
  conversations,
  localId,
  roster,
  connectionStatusFor,
  threadOpen,
  peer,
  threadMessages,
  threadLoading,
  sending,
  directError,
  directUnread,
  onOpenConversation,
  onBack,
  onSend,
  onRespond,
  onRequestIntroduction,
  onRespondIntroduction,
  onViewProfile,
  onClose,
}: {
  tab: InboxTab
  onTab: (tab: InboxTab) => void
  requests: IncomingRequest[]
  messages: OrbitMessage[]
  introductions: readonly OrbitIntroduction[]
  conversations: DirectConversation[]
  localId: string
  roster: readonly Pick<Attendee, 'id' | 'archetype'>[]
  connectionStatusFor: (userId: string) => ConnectionStatus
  threadOpen: boolean
  peer: DirectPeer | null
  threadMessages: DirectMessage[]
  threadLoading: boolean
  sending: boolean
  directError: string
  directUnread: number
  onOpenConversation: (conversation: DirectConversation) => void
  onBack: () => void
  onSend: (body: string) => Promise<void>
  onRespond: (id: string, decision: 'confirmed' | 'declined') => Promise<void>
  onRequestIntroduction: (recommendationId: string) => Promise<void>
  onRespondIntroduction: (requestId: string, decision: 'accepted' | 'declined') => Promise<void>
  onViewProfile: (userId: string) => void
  onClose: () => void
}) {
  const [pendingId, setPendingId] = useState<string | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      if (threadOpen) onBack()
      else onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onBack, onClose, threadOpen])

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

  const orbitNotes = messages.filter((message) => orbitKinds.has(message.kind))
  const introNotes = messages.filter((message) => requestKinds.has(message.kind))
  const orbitUnread = orbitNotes.filter((message) => !message.readAt).length
  const requestUnread = introNotes.filter((message) => !message.readAt).length + requests.length

  const archetypeFor = (userId: string) => roster.find(({ id }) => id === userId)?.archetype
    ?? conversations.find(({ peerId }) => peerId === userId)?.peerArchetype
    ?? null

  function renderNote(message: OrbitMessage) {
    return (
      <OrbitNote
        key={message.id}
        message={message}
        introduction={introductionFor(introductions, message)}
        pending={pendingId === message.id}
        localId={localId}
        archetypeFor={archetypeFor}
        connectionStatusFor={connectionStatusFor}
        onViewProfile={onViewProfile}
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
    )
  }

  return (
    <section
      className={threadOpen ? 'orbit-inbox is-thread' : 'orbit-inbox'}
      data-ui="inbox"
      role="dialog"
      aria-labelledby="orbit-inbox-title"
    >
      {threadOpen ? (
        <Conversation
          peer={peer}
          localId={localId}
          messages={threadMessages}
          loading={threadLoading}
          sending={sending}
          error={directError}
          onBack={onBack}
          onClose={onClose}
          onViewProfile={onViewProfile}
          onSend={onSend}
        />
      ) : (
        <>
          <header className="orbit-inbox-header">
            <h2 id="orbit-inbox-title">Inbox</h2>
            <button type="button" className="orbit-inbox-close" onClick={onClose} aria-label="Close inbox">
              <svg viewBox="0 0 20 20" aria-hidden="true"><path d="m5 5 10 10M15 5 5 15" /></svg>
            </button>
          </header>
          <div className="orbit-inbox-tabs" role="tablist" aria-label="Inbox sections">
            <TabButton id="messages" label="Messages" selected={tab === 'messages'} unread={directUnread > 0} onSelect={onTab} />
            <TabButton id="orbit" label="Orbit" selected={tab === 'orbit'} unread={orbitUnread > 0} onSelect={onTab} />
            <TabButton id="requests" label="Requests" selected={tab === 'requests'} unread={requestUnread > 0} onSelect={onTab} />
          </div>
          <div className="orbit-inbox-scroll" role="tabpanel" aria-labelledby={`inbox-tab-${tab}`}>
            {tab === 'messages' && (
              conversations.length === 0 ? (
                <p className="orbit-inbox-empty">No messages yet. Visit someone at this event and say hello.</p>
              ) : (
                <ul className="orbit-inbox-list">
                  {conversations.map((conversation) => (
                    <ThreadPreview
                      key={conversation.id}
                      conversation={conversation}
                      localId={localId}
                      onOpen={onOpenConversation}
                    />
                  ))}
                </ul>
              )
            )}
            {tab === 'orbit' && (
              orbitNotes.length === 0 ? (
                <p className="orbit-inbox-empty">You're all caught up.</p>
              ) : (
                <ul className="orbit-inbox-list">
                  {orbitNotes.map(renderNote)}
                </ul>
              )
            )}
            {tab === 'requests' && (
              introNotes.length === 0 && requests.length === 0 ? (
                <p className="orbit-inbox-empty">No requests right now.</p>
              ) : (
                <>
                  {introNotes.length > 0 && (
                    <section aria-labelledby="orbit-intro-requests-title">
                      <h3 id="orbit-intro-requests-title" className="orbit-inbox-section">Introductions</h3>
                      <ul className="orbit-inbox-list">
                        {introNotes.map(renderNote)}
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
              )
            )}
          </div>
          {(error || directError) && <p className="orbit-inbox-error" role="alert">{error || directError}</p>}
        </>
      )}
    </section>
  )
}

function TabButton({
  id,
  label,
  selected,
  unread,
  onSelect,
}: {
  id: InboxTab
  label: string
  selected: boolean
  unread: boolean
  onSelect: (tab: InboxTab) => void
}) {
  return (
    <button
      type="button"
      role="tab"
      id={`inbox-tab-${id}`}
      aria-selected={selected}
      onClick={() => onSelect(id)}
    >
      {label}
      {unread && <span className="orbit-tab-dot"><span className="orbit-sr">Unread</span></span>}
    </button>
  )
}

function ThreadPreview({
  conversation,
  localId,
  onOpen,
}: {
  conversation: DirectConversation
  localId: string
  onOpen: (conversation: DirectConversation) => void
}) {
  const preview = !conversation.latestBody
    ? 'No messages yet'
    : conversation.latestSenderId === localId
      ? `You: ${conversation.latestBody}`
      : conversation.latestBody
  const when = timeLabel(conversation.latestAt)
  return (
    <li>
      <button
        type="button"
        className="orbit-thread"
        data-unread={conversation.unread ? 'true' : 'false'}
        onClick={() => onOpen(conversation)}
      >
        <CharacterThumb archetype={conversation.peerArchetype} label={conversation.peerName} />
        <span className="orbit-thread-copy">
          <span className="orbit-thread-name">{conversation.peerName}</span>
          <span className="orbit-thread-preview">{preview}</span>
        </span>
        <span className="orbit-thread-meta">
          {when && <time dateTime={conversation.latestAt ?? undefined} title={timeTitle(conversation.latestAt)}>{when}</time>}
          {conversation.unread && <span className="orbit-thread-unread"><span className="orbit-sr">Unread</span></span>}
        </span>
      </button>
    </li>
  )
}

function OrbitNote({
  message,
  introduction,
  pending,
  localId,
  archetypeFor,
  connectionStatusFor,
  onViewProfile,
  onRequest,
  onRespond,
}: {
  message: OrbitMessage
  introduction: OrbitIntroduction | null
  pending: boolean
  localId: string
  archetypeFor: (userId: string) => string | null
  connectionStatusFor: (userId: string) => ConnectionStatus
  onViewProfile: (userId: string) => void
  onRequest: () => void
  onRespond: (decision: 'accepted' | 'declined') => void
}) {
  const recommendation = message.recommendation
  const isRecommendation = message.kind === 'recommendation'
  const warm = recommendation?.kind === 'warm_introduction'
  const mutual = recommendation?.kind === 'mutual_connection'
  const network = isRecommendation && (warm || mutual)
  const character = !isRecommendation && recommendation ? characterLabel(recommendation.subjectArchetype) : null
  const canAsk = network && warm && recommendation.active && !!recommendation.counterpartId && !introduction
  const canAnswer = message.introduction && (
    (message.kind === 'introduction_ask' && message.introduction.status === 'pending_intermediary')
    || (message.kind === 'introduction_forward' && message.introduction.status === 'pending_target')
  )
  const profileId = message.subjectId

  return (
    <li className="orbit-note" data-kind={message.kind} data-network={network || undefined} data-unread={message.readAt ? 'false' : 'true'}>
      <div className="orbit-note-header">
        <p className="orbit-note-kicker">
          {isRecommendation ? (
            <svg className="orbit-note-sparkle" viewBox="0 0 16 16" aria-hidden="true">
              <path d="M7 1 8.6 5.4 13 7l-4.4 1.6L7 13 5.4 8.6 1 7l4.4-1.6L7 1Zm6 9 .8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8L13 10Z" />
            </svg>
          ) : <span className="orbit-note-mark" aria-hidden="true" />}
          <span>Orbit</span>
          {character && <span className="orbit-note-who">{character}</span>}
        </p>
        {network && (
          <span className="orbit-note-network-label">
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d="m6.6 5.2-3 5.6m5.8-5.6 3 5.6" />
              <circle cx="8" cy="3.5" r="2" /><circle cx="2.75" cy="12.5" r="2" /><circle cx="13.25" cy="12.5" r="2" />
            </svg>
            Through your network
          </span>
        )}
      </div>
      {isRecommendation && (
        <h3 className="orbit-note-title">
          {warm ? 'An introduction worth making' : mutual ? 'Someone you have in common' : 'A connection worth exploring'}
        </h3>
      )}
      <p className="orbit-note-body">{message.body}</p>
      {network && recommendation.counterpartId && recommendation.counterpartName && (
        <RecommendationNetwork
          recommendation={recommendation}
          counterpartName={recommendation.counterpartName}
          localArchetype={archetypeFor(localId)}
          counterpartArchetype={archetypeFor(recommendation.counterpartId)}
          intermediaryConnected={connectionStatusFor(recommendation.subjectId) === 'connected'}
          targetConnected={connectionStatusFor(recommendation.counterpartId) === 'connected'}
        />
      )}
      {!isRecommendation && warm && recommendation.counterpartName && (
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

function RecommendationNetwork({
  recommendation,
  counterpartName,
  localArchetype,
  counterpartArchetype,
  intermediaryConnected,
  targetConnected,
}: {
  recommendation: OrbitRecommendation
  counterpartName: string
  localArchetype: string | null
  counterpartArchetype: string | null
  intermediaryConnected: boolean
  targetConnected: boolean
}) {
  const warm = recommendation.kind === 'warm_introduction'
  const subject = { name: recommendation.subjectName, archetype: recommendation.subjectArchetype }
  const counterpart = { name: counterpartName, archetype: counterpartArchetype }
  const middle = warm ? subject : counterpart
  const target = warm ? counterpart : subject
  const description = warm
    ? `${intermediaryConnected ? 'You are connected to' : 'Orbit suggests reaching out to'} ${middle.name}, who is connected to ${target.name}. ${targetConnected ? 'You are connected to' : 'Proposed connection with'} ${target.name}.`
    : `You and ${target.name} are both connected to ${middle.name}.`

  return (
    <div className="orbit-network" data-warm={warm || undefined} role="img" aria-label={description}>
      <svg className="orbit-network-edges" viewBox="0 0 300 42" preserveAspectRatio="none" aria-hidden="true">
        <path d="M50 26h100" data-proposed={warm && !intermediaryConnected || undefined} />
        <path d="M150 26h100" />
        {warm && <path d="M50 26Q150 -16 250 26" data-proposed={!targetConnected || undefined} />}
      </svg>
      {[{ name: 'You', archetype: localArchetype }, middle, target].map(({ name, archetype }, index) => (
        <div key={index} className="orbit-network-node">
          <CharacterThumb archetype={archetype} label={name} portrait />
          <span className="orbit-network-name" title={name}>{name}</span>
        </div>
      ))}
    </div>
  )
}

function PathStep({ name }: { name: string }) {
  return (
    <li>
      <span>{name}</span>
    </li>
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
