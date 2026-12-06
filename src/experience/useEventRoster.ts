import { useCallback, useEffect, useRef, useState } from 'react'
import type { Attendee } from './attendees'
import { noteRoster, replacePeople, type ArrivalState } from './attendees'
import { loadRoster } from '../supabase/api'
import { supabase } from '../supabase/client'

export function useEventRoster(eventId: string, local: Attendee) {
  const [people, setPeople] = useState<Attendee[]>([local])
  const [dropping, setDropping] = useState<ReadonlySet<string>>(new Set())
  const [notice, setNotice] = useState('')
  const arrival = useRef<ArrivalState>({ ready: false, seen: new Set(), dropping: new Set() })
  const localRef = useRef(local)
  localRef.current = local

  const apply = useCallback((list: Attendee[]) => {
    const localAttendee = localRef.current
    const withLocal = list.some((person) => person.id === localAttendee.id) ? list : [localAttendee, ...list]
    const merged = replacePeople(withLocal)
    const next = noteRoster(arrival.current, merged.map((person) => person.id), localAttendee.id)
    arrival.current = next
    setDropping(next.dropping)
    setPeople(merged)
  }, [])

  useEffect(() => {
    let cancel = false
    let retry = 0
    let loading = false
    let dirty = false

    const load = async () => {
      if (loading) {
        dirty = true
        return
      }
      loading = true
      try {
        const list = await loadRoster(eventId)
        if (!cancel) {
          apply(list)
          setNotice('')
        }
      } catch (error) {
        console.error(error)
        if (!cancel) {
          setNotice('Reconnecting to the garden…')
          retry = window.setTimeout(() => { void load() }, 2000)
        }
      } finally {
        loading = false
        if (dirty && !cancel) {
          dirty = false
          void load()
        }
      }
    }

    void load()
    const onOnline = () => { void load() }
    const onVisible = () => {
      if (document.visibilityState === 'visible') void load()
    }
    window.addEventListener('online', onOnline)
    document.addEventListener('visibilitychange', onVisible)

    const channel = supabase.channel(`roster:${eventId}:${crypto.randomUUID()}`)
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'event_attendees',
        filter: `event_id=eq.${eventId}`,
      }, () => { void load() })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') void load()
      })

    return () => {
      cancel = true
      window.clearTimeout(retry)
      window.removeEventListener('online', onOnline)
      document.removeEventListener('visibilitychange', onVisible)
      void supabase.removeChannel(channel)
    }
  }, [apply, eventId])

  return { people, dropping, notice }
}
