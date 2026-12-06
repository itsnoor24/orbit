import { useLayoutEffect, useRef, useState } from 'react'
import type { DirectMessage, DirectPeer } from '../supabase/messages'
import { CharacterThumb } from './CharacterThumb'
import { timeLabel, timeTitle } from './timeLabel'

export function Conversation({
  peer,
  localId,
  messages,
  loading,
  sending,
  error,
  onBack,
  onClose,
  onViewProfile,
  onSend,
}: {
  peer: DirectPeer | null
  localId: string
  messages: DirectMessage[]
  loading: boolean
  sending: boolean
  error: string
  onBack: () => void
  onClose: () => void
  onViewProfile: (userId: string) => void
  onSend: (body: string) => Promise<void>
}) {
  const logRef = useRef<HTMLDivElement>(null)
  const [draft, setDraft] = useState('')
  const [localError, setLocalError] = useState('')
  const name = peer?.name || 'Conversation'

  useLayoutEffect(() => {
    const node = logRef.current
    if (!node) return
    node.scrollTop = node.scrollHeight
  }, [messages, loading, peer?.id])

  async function submitMessage() {
    const text = draft.trim()
    if (!text || sending || loading) return
    setLocalError('')
    try {
      await onSend(text)
      setDraft('')
    } catch (caught) {
      setLocalError(caught instanceof Error ? caught.message : 'Orbit could not send that message.')
    }
  }

  const notice = localError || error

  return (
    <div className="orbit-chat">
      <header className="orbit-chat-header">
        <div className="orbit-chat-top">
          <button type="button" className="orbit-chat-back" onClick={onBack} aria-label="Back to inbox">
            <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M12.5 4.5 7 10l5.5 5.5" /></svg>
          </button>
          <button
            type="button"
            className="orbit-chat-person"
            disabled={!peer}
            onClick={() => { if (peer) onViewProfile(peer.id) }}
            aria-label={`View ${name}'s profile`}
          >
            <CharacterThumb archetype={peer?.archetype ?? null} label={name} />
            <strong>{name}</strong>
          </button>
          <button type="button" className="orbit-inbox-close" onClick={onClose} aria-label="Close inbox">
            <svg viewBox="0 0 20 20" aria-hidden="true"><path d="m5 5 10 10M15 5 5 15" /></svg>
          </button>
        </div>
      </header>
      <div className="orbit-chat-log" ref={logRef} role="log" aria-label={`Messages with ${name}`}>
        {loading && messages.length === 0 ? (
          <p className="orbit-inbox-empty">Opening the conversation.</p>
        ) : messages.length === 0 ? (
          <p className="orbit-inbox-empty">Say hello.</p>
        ) : messages.map((message) => {
          const mine = message.senderId === localId
          const label = timeLabel(message.createdAt, true)
          return (
            <div key={message.id} className={mine ? 'orbit-bubble-row is-out' : 'orbit-bubble-row is-in'}>
              <p className="orbit-bubble">{message.body}</p>
              <time dateTime={message.createdAt} title={timeTitle(message.createdAt)}>{label}</time>
            </div>
          )
        })}
      </div>
      {notice && <p className="orbit-inbox-error" role="alert">{notice}</p>}
      <form className="orbit-composer" onSubmit={(event) => { event.preventDefault(); void submitMessage() }}>
        <input
          value={draft}
          maxLength={1000}
          placeholder="Message"
          aria-label={`Message ${name}`}
          enterKeyHint="send"
          disabled={sending || loading}
          onChange={(event) => { setDraft(event.target.value); setLocalError('') }}
          onFocus={() => {
            const node = logRef.current
            if (!node) return
            window.requestAnimationFrame(() => { node.scrollTop = node.scrollHeight })
          }}
        />
        <button type="submit" disabled={sending || loading || draft.trim() === ''}>Send</button>
      </form>
    </div>
  )
}
