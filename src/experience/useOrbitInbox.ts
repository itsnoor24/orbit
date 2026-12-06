import { useCallback, useEffect, useRef, useState } from 'react'
import { playEffect } from '../audio/effects'
import {
  loadIntroductions, loadOrbitMessages, markOrbitMessagesRead, processRecommendationJobs,
  requestIntroduction as requestIntroductionCall, respondToIntroduction as respondToIntroductionCall,
  type OrbitIntroduction, type OrbitMessage, type OrbitMessageKind,
} from '../supabase/recommendations'
import { supabase } from '../supabase/client'

export function visibleOrbitMessage(message: OrbitMessage) {
  return message.kind !== 'recommendation' || message.recommendation?.active === true
}

export function useOrbitInbox(
  localId: string,
  eventId: string,
  readKinds: readonly OrbitMessageKind[] | null,
  enabled = true,
) {
  const [messages, setMessages] = useState<OrbitMessage[]>([])
  const [introductions, setIntroductions] = useState<OrbitIntroduction[]>([])
  const known = useRef<Set<string> | null>(null)
  const request = useRef(0)
  const timer = useRef<number | undefined>(undefined)

  const reload = useCallback(async () => {
    const id = ++request.current
    try {
      const [nextMessages, nextIntroductions] = await Promise.all([
        loadOrbitMessages(),
        loadIntroductions(),
      ])
      if (id !== request.current) return
      const ids = new Set(nextMessages.filter(visibleOrbitMessage).map((message) => message.id))
      if (known.current) {
        for (const messageId of ids) {
          if (!known.current.has(messageId)) {
            playEffect('notification')
            break
          }
        }
      }
      known.current = ids
      setMessages(nextMessages)
      setIntroductions(nextIntroductions)
    } catch (error) {
      console.error(error)
    }
  }, [])

  const refreshRecommendations = useCallback(async () => {
    try {
      await processRecommendationJobs()
    } catch (error) {
      console.error(error)
    }
    await reload()
  }, [reload])

  const schedule = useCallback(() => {
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => { void refreshRecommendations() }, 400)
  }, [refreshRecommendations])

  useEffect(() => {
    if (!enabled) return
    void reload()
    const channel = supabase.channel(`orbit-inbox:${localId}:${eventId}:${crypto.randomUUID()}`)
      .on('postgres_changes', {
        event: '*', schema: 'public', table: 'event_attendees', filter: `event_id=eq.${eventId}`,
      }, () => schedule())
      .on('postgres_changes', {
        event: '*', schema: 'public', table: 'connections', filter: `user_low=eq.${localId}`,
      }, () => schedule())
      .on('postgres_changes', {
        event: '*', schema: 'public', table: 'connections', filter: `user_high=eq.${localId}`,
      }, () => schedule())
      .on('postgres_changes', {
        event: '*', schema: 'public', table: 'orbit_messages', filter: `recipient_id=eq.${localId}`,
      }, () => { void reload() })
      .on('postgres_changes', {
        event: '*', schema: 'public', table: 'recommendations', filter: `recipient_id=eq.${localId}`,
      }, () => { void reload() })
      .on('postgres_changes', {
        event: '*', schema: 'public', table: 'introduction_requests', filter: `requester_id=eq.${localId}`,
      }, () => { void reload() })
      .on('postgres_changes', {
        event: '*', schema: 'public', table: 'introduction_requests', filter: `intermediary_id=eq.${localId}`,
      }, () => { void reload() })
      .on('postgres_changes', {
        event: '*', schema: 'public', table: 'introduction_requests', filter: `target_id=eq.${localId}`,
      }, () => { void reload() })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') schedule()
      })

    const onOnline = () => schedule()
    window.addEventListener('online', onOnline)
    return () => {
      window.clearTimeout(timer.current)
      window.removeEventListener('online', onOnline)
      void supabase.removeChannel(channel)
    }
  }, [enabled, eventId, localId, reload, schedule])

  const visible = messages.filter(visibleOrbitMessage)
  const unread = visible.filter((message) => !message.readAt).length
  const readKey = readKinds?.join(',') ?? ''
  const pendingRead = readKinds
    ? visible.filter((message) => !message.readAt && readKinds.some((kind) => kind === message.kind)).length
    : 0

  useEffect(() => {
    if (!readKinds || pendingRead === 0) return
    let cancel = false
    void markOrbitMessagesRead(readKinds)
      .then(() => { if (!cancel) return reload() })
      .catch((error) => console.error(error))
    return () => { cancel = true }
  }, [pendingRead, readKey, readKinds, reload])

  return {
    messages: visible,
    introductions,
    unread,
    async requestIntroduction(recommendationId: string) {
      await requestIntroductionCall(recommendationId)
      await reload()
    },
    async respondToIntroduction(requestId: string, decision: 'accepted' | 'declined') {
      await respondToIntroductionCall(requestId, decision)
      await reload()
    },
  }
}
