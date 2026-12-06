import { useCallback, useEffect, useRef, useState } from 'react'
import { playEffect } from '../audio/effects'
import {
  listDirectConversations, listDirectMessages, markConversationRead,
  openConversation, sendDirectMessage,
  type DirectConversation, type DirectMessage, type DirectPeer,
} from '../supabase/messages'
import { supabase } from '../supabase/client'

export function useDirectMessages(localId: string, eventId: string, enabled = true) {
  const [conversations, setConversations] = useState<DirectConversation[]>([])
  const [messages, setMessages] = useState<DirectMessage[]>([])
  const [activeId, setActiveId] = useState<string | null>(null)
  const [peer, setPeer] = useState<DirectPeer | null>(null)
  const [threadLoading, setThreadLoading] = useState(false)
  const [opening, setOpening] = useState(false)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const known = useRef<Set<string> | null>(null)
  const hydrated = useRef(false)
  const activeRef = useRef<string | null>(null)
  const eventRef = useRef(eventId)
  const localRef = useRef(localId)
  const listRequest = useRef(0)
  const messageRequest = useRef(0)
  const sendingRef = useRef(false)
  const timer = useRef<number | undefined>(undefined)
  activeRef.current = activeId
  eventRef.current = eventId
  localRef.current = localId

  const applyList = useCallback((list: DirectConversation[]) => {
    if (hydrated.current) {
      for (const item of list) {
        if (!item.latestId || known.current?.has(item.latestId)) continue
        if (item.latestSenderId && item.latestSenderId !== localRef.current) {
          playEffect('notification')
          break
        }
      }
    }
    const next = new Set(known.current ?? [])
    for (const item of list) {
      if (item.latestId) next.add(item.latestId)
    }
    known.current = next
    hydrated.current = true
    const open = activeRef.current
    setConversations(list.map((item) => item.id === open ? { ...item, unread: false } : item))
  }, [])

  const reloadList = useCallback(async () => {
    const requestId = ++listRequest.current
    try {
      const list = await listDirectConversations(eventRef.current)
      if (requestId !== listRequest.current) return
      applyList(list)
    } catch (reason) {
      console.error(reason)
    }
  }, [applyList])

  const reloadMessages = useCallback(async (conversationId: string, quiet = false) => {
    const requestId = ++messageRequest.current
    if (!quiet) setThreadLoading(true)
    try {
      const history = await listDirectMessages(conversationId)
      if (requestId !== messageRequest.current || activeRef.current !== conversationId) return
      setMessages(history)
    } catch (reason) {
      console.error(reason)
      if (requestId === messageRequest.current) {
        setError(reason instanceof Error ? reason.message : 'Orbit could not open that conversation.')
      }
    } finally {
      if (requestId === messageRequest.current) setThreadLoading(false)
    }
  }, [])

  const schedule = useCallback(() => {
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => {
      void reloadList()
      const open = activeRef.current
      if (open) void reloadMessages(open, true)
    }, 180)
  }, [reloadList, reloadMessages])

  useEffect(() => {
    if (!enabled) return
    hydrated.current = false
    known.current = null
    void reloadList()
    const channel = supabase.channel(`direct:${localId}:${crypto.randomUUID()}`)
      .on('postgres_changes', {
        event: 'INSERT', schema: 'public', table: 'direct_messages', filter: `recipient_id=eq.${localId}`,
      }, () => schedule())
      .on('postgres_changes', {
        event: 'INSERT', schema: 'public', table: 'direct_messages', filter: `sender_id=eq.${localId}`,
      }, () => schedule())
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') schedule()
      })
    const onOnline = () => schedule()
    const onVisible = () => {
      if (document.visibilityState === 'visible') schedule()
    }
    window.addEventListener('online', onOnline)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.clearTimeout(timer.current)
      window.removeEventListener('online', onOnline)
      document.removeEventListener('visibilitychange', onVisible)
      void supabase.removeChannel(channel)
    }
  }, [enabled, localId, reloadList, schedule])

  const newestId = messages[messages.length - 1]?.id ?? ''
  useEffect(() => {
    if (!activeId) return
    let cancel = false
    void markConversationRead(activeId)
      .then(() => { if (!cancel) return reloadList() })
      .catch((reason) => console.error(reason))
    return () => { cancel = true }
  }, [activeId, newestId, reloadList])

  const active = conversations.find((item) => item.id === activeId) ?? null
  const activePeer = active
    ? { id: active.peerId, name: active.peerName, archetype: active.peerArchetype }
    : peer

  const close = useCallback(() => {
    activeRef.current = null
    setActiveId(null)
    setPeer(null)
    setMessages([])
    setError('')
  }, [])

  return {
    conversations,
    unread: conversations.filter((item) => item.unread).length,
    activeId,
    peer: activePeer,
    messages,
    threadLoading,
    opening,
    sending,
    error,
    async openWith(person: DirectPeer) {
      setPeer(person)
      setMessages([])
      setError('')
      setOpening(true)
      try {
        const id = await openConversation(person.id)
        activeRef.current = id
        setActiveId(id)
        await Promise.all([reloadList(), reloadMessages(id)])
      } catch (reason) {
        activeRef.current = null
        setActiveId(null)
        setError(reason instanceof Error ? reason.message : 'Orbit could not open that conversation.')
      } finally {
        setOpening(false)
      }
    },
    openExisting(conversation: DirectConversation) {
      setError('')
      setMessages([])
      setPeer({ id: conversation.peerId, name: conversation.peerName, archetype: conversation.peerArchetype })
      activeRef.current = conversation.id
      setActiveId(conversation.id)
      void reloadMessages(conversation.id)
    },
    close,
    async send(body: string) {
      const conversationId = activeRef.current
      const text = body.trim()
      if (!text || sendingRef.current) return
      if (!conversationId) throw new Error('Orbit could not send that message.')
      sendingRef.current = true
      setSending(true)
      try {
        await sendDirectMessage(conversationId, text, eventRef.current)
        await Promise.all([reloadList(), reloadMessages(conversationId, true)])
      } finally {
        sendingRef.current = false
        setSending(false)
      }
    },
  }
}
