import { useCallback, useEffect, useState } from 'react'
import {
  loadConnections, loadMeetings, loadNames, meetPerson, respondToConnection,
  type ConnectionEdge, type MeetingRecord,
} from '../supabase/api'
import { supabase } from '../supabase/client'

export type ConnectionStatus = 'new' | 'awaiting' | 'connected'

export type IncomingRequest = {
  id: string
  peerId: string
  name: string
}

export function edgeFor(edges: readonly ConnectionEdge[], local: string, peer: string) {
  return edges.find((edge) =>
    (edge.userLow === local && edge.userHigh === peer) ||
    (edge.userLow === peer && edge.userHigh === local)
  ) ?? null
}

export function otherUser(edge: ConnectionEdge, local: string) {
  return edge.userLow === local ? edge.userHigh : edge.userLow
}

export function connectionStatus(edge: ConnectionEdge | null): ConnectionStatus {
  if (!edge || edge.status === 'declined') return 'new'
  if (edge.status === 'confirmed') return 'connected'
  return 'awaiting'
}

export function useConnections(localId: string, eventId: string) {
  const [edges, setEdges] = useState<ConnectionEdge[]>([])
  const [meetings, setMeetings] = useState<MeetingRecord[]>([])
  const [names, setNames] = useState<ReadonlyMap<string, string>>(new Map())

  const refresh = useCallback(async () => {
    const [nextEdges, nextMeetings] = await Promise.all([
      loadConnections(),
      loadMeetings(eventId),
    ])
    setEdges(nextEdges)
    setMeetings(nextMeetings)
    const incomingIds = nextEdges
      .filter((edge) => edge.status === 'pending' && edge.initiatedBy !== localId)
      .map((edge) => otherUser(edge, localId))
    setNames(await loadNames(incomingIds))
  }, [eventId, localId])

  useEffect(() => {
    let cancel = false
    const run = async () => {
      try {
        const [nextEdges, nextMeetings] = await Promise.all([
          loadConnections(),
          loadMeetings(eventId),
        ])
        if (cancel) return
        setEdges(nextEdges)
        setMeetings(nextMeetings)
        const incomingIds = nextEdges
          .filter((edge) => edge.status === 'pending' && edge.initiatedBy !== localId)
          .map((edge) => otherUser(edge, localId))
        const loaded = await loadNames(incomingIds)
        if (!cancel) setNames(loaded)
      } catch (error) {
        console.error(error)
      }
    }
    void run()
    const channel = supabase.channel(`social:${localId}:${eventId}:${crypto.randomUUID()}`)
      .on('postgres_changes', {
        event: '*', schema: 'public', table: 'connections', filter: `user_low=eq.${localId}`,
      }, () => { void run() })
      .on('postgres_changes', {
        event: '*', schema: 'public', table: 'connections', filter: `user_high=eq.${localId}`,
      }, () => { void run() })
      .on('postgres_changes', {
        event: '*', schema: 'public', table: 'meetings', filter: `event_id=eq.${eventId}`,
      }, () => { void run() })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') void run()
      })
    const onOnline = () => { void run() }
    window.addEventListener('online', onOnline)
    return () => {
      cancel = true
      window.removeEventListener('online', onOnline)
      void supabase.removeChannel(channel)
    }
  }, [eventId, localId])

  const incoming: IncomingRequest[] = edges
    .filter((edge) => edge.status === 'pending' && edge.initiatedBy !== localId)
    .map((edge) => {
      const peerId = otherUser(edge, localId)
      return { id: edge.id, peerId, name: names.get(peerId) || 'Someone at Orbit' }
    })

  return {
    incoming,
    statusFor(peer: string) {
      return connectionStatus(edgeFor(edges, localId, peer))
    },
    metAtEvent(peer: string) {
      const edge = edgeFor(edges, localId, peer)
      if (!edge || edge.status !== 'confirmed') return false
      return meetings.some((meeting) => meeting.connectionId === edge.id && meeting.eventId === eventId)
    },
    async meet(peer: string) {
      await meetPerson(eventId, peer)
      await refresh()
    },
    async respond(connectionId: string, decision: 'confirmed' | 'declined') {
      await respondToConnection(connectionId, decision)
      await refresh()
    },
  }
}
