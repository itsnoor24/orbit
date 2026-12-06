import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { playEffect } from '../audio/effects'
import type { Attendee } from '../experience/attendees'
import { archetypes, type Archetype } from '../experience/characterAssets'
import { matchedDiscoveryTopics, quickFilters, type DiscoveryFilter, type DiscoveryHit } from '../experience/discovery'
import './discover.css'

export function Discover({ filters, matches, people, localId, population, onOpen, onToggle, onClear }: {
  filters: ReadonlySet<DiscoveryFilter>
  matches: ReadonlySet<string>
  people: readonly Attendee[]
  localId: string
  population: number
  onOpen: (userId: string) => void
  onToggle: (filter: DiscoveryFilter) => void
  onClear: () => void
}) {
  const [open, setOpen] = useState(false)
  const panelId = useId()
  const trigger = useRef<HTMLButtonElement>(null)
  const resultsRef = useRef<HTMLUListElement>(null)
  const resultsScroll = useRef(0)
  const count = filters.size ? matches.size : population
  const results = useMemo(
    () => listMatches(people, localId, filters, matches),
    [people, localId, filters, matches],
  )
  const filterKey = [...filters].sort().join('|')
  const scrollKey = useRef(filterKey)
  const root = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    function dismiss(event: PointerEvent) {
      const target = event.target as Element | null
      if (!target || root.current?.contains(target)) return
      // Profiles opened from the results list are modal dialogs; keep the panel for when they close.
      if (target.closest?.('dialog[open]')) return
      setOpen(false)
    }
    document.addEventListener('pointerdown', dismiss, true)
    return () => document.removeEventListener('pointerdown', dismiss, true)
  }, [open])

  useLayoutEffect(() => {
    const node = resultsRef.current
    if (!node) return
    if (scrollKey.current !== filterKey) {
      scrollKey.current = filterKey
      resultsScroll.current = 0
    }
    if (node.scrollTop !== resultsScroll.current) node.scrollTop = resultsScroll.current
  }, [filterKey, results])

  function chip(filter: DiscoveryFilter, label: string) {
    return (
      <button key={filter} type="button" aria-pressed={filters.has(filter)} onClick={() => {
        playEffect('toggle')
        onToggle(filter)
      }}>
        {label}
      </button>
    )
  }

  return (
    <div ref={root} className="discover" data-ui="discover" onKeyDown={(event) => {
      if (event.key !== 'Escape' || !open) return
      setOpen(false)
      trigger.current?.focus()
    }}>
      <button
        ref={trigger}
        className="discover-trigger"
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => {
          playEffect('toggle')
          setOpen((value) => !value)
        }}
      >
        <svg viewBox="0 0 20 20" aria-hidden="true">
          <path d="M3.5 5h13M6 10h8m-5.8 5h3.6" />
        </svg>
        Discover
        {filters.size > 0 && <>
          <span className="discover-badge" aria-hidden="true">{filters.size}</span>
          <span className="discover-sr-only">, {filters.size} active {filters.size === 1 ? 'filter' : 'filters'}</span>
        </>}
      </button>
      <section id={panelId} className="discover-panel" aria-label="Attendee filters" inert={!open}>
        <div className="discover-status">
          <p role="status">{filters.size && !count
            ? 'No matching attendees'
            : `${count} ${filters.size ? 'matching ' : ''}${count === 1 ? 'attendee' : 'attendees'}`}</p>
          <button type="button" disabled={!filters.size} onClick={() => {
            playEffect('toggle')
            onClear()
          }}>Clear all</button>
        </div>
        <div className="discover-scroll">
          <div className="discover-chips" role="group" aria-label="Filters">
            {quickFilters.map(({ filter, label }) => chip(filter, label))}
          </div>
        </div>
        {filters.size > 0 && (
          <ul
            ref={resultsRef}
            className="discover-results"
            aria-label="Matching attendees"
            onScroll={(event) => { resultsScroll.current = event.currentTarget.scrollTop }}
          >
            {results.length === 0 ? (
              <li className="discover-empty">No one in the garden matches these filters.</li>
            ) : results.map(({ person, hits }) => {
              const archetype = archetypes[person.archetype]
              const name = person.profile?.fullName?.trim() || archetype.name
              return (
                <li key={person.id}>
                  <button type="button" className="discover-result" onClick={() => {
                    if (resultsRef.current) resultsScroll.current = resultsRef.current.scrollTop
                    onOpen(person.id)
                  }}>
                    <CharacterThumb archetype={person.archetype} />
                    <span className="discover-result-copy">
                      <span className="discover-result-name">{name}</span>
                      <span className="discover-result-role">{archetype.name}</span>
                      <span className="discover-result-hits">
                        {hits.map((hit) => (
                          <span key={`${hit.side}:${hit.id}`} className="discover-hit" data-side={hit.side}>{hit.label}</span>
                        ))}
                      </span>
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </section>
    </div>
  )
}

function listMatches(
  people: readonly Attendee[],
  localId: string,
  filters: ReadonlySet<DiscoveryFilter>,
  matches: ReadonlySet<string>,
) {
  const seen = new Set<string>()
  const rows: { person: Attendee; hits: DiscoveryHit[] }[] = []
  for (const person of people) {
    if (person.id === localId || seen.has(person.id) || !matches.has(person.id)) continue
    const hits = matchedDiscoveryTopics(person.profile, filters)
    if (!hits.length) continue
    seen.add(person.id)
    rows.push({ person, hits })
  }
  return rows
}

function CharacterThumb({ archetype }: { archetype: Archetype }) {
  const { color } = archetypes[archetype]
  return (
    <span className={`discover-thumb discover-thumb-${archetype}`} style={{ '--accent': color } as CSSProperties} aria-hidden="true">
      <ThumbArt archetype={archetype} />
    </span>
  )
}

function ThumbArt({ archetype }: { archetype: Archetype }) {
  if (archetype === 'artist') {
    return (
      <svg viewBox="0 0 36 36">
        <path d="M18 7.5 22 14h-8L18 7.5Z" />
        <circle cx="18" cy="18" r="4.2" />
        <path d="M10 29c1.4-4.4 4.2-6.4 8-6.4s6.6 2 8 6.4" />
      </svg>
    )
  }
  if (archetype === 'explorer') {
    return (
      <svg viewBox="0 0 36 36">
        <path d="M10 16.5c.4-6 3.2-9 8-9s7.6 3 8 9c-2.2-1.6-4.8-2.2-8-2.2s-5.8.6-8 2.2Z" />
        <circle cx="18" cy="19" r="3.6" />
        <path d="M10.5 29c1.3-4 4-5.8 7.5-5.8s6.2 1.8 7.5 5.8" />
      </svg>
    )
  }
  if (archetype === 'connector') {
    return (
      <svg viewBox="0 0 36 36">
        <circle cx="18" cy="17.5" r="4" />
        <path d="M11 15.5c.2-4.2 2.8-6.6 7-6.6 2.4 0 4.2.8 5.4 2.2" />
        <path d="M10.5 29c1.4-4.2 4.2-6.2 7.5-6.2s6.1 2 7.5 6.2" />
        <path d="M24.5 11.5c1.6.3 2.6 1.4 3 3" />
      </svg>
    )
  }
  return (
    <svg viewBox="0 0 36 36">
      <path d="M12 15.2c.3-4.6 2.6-7.2 6-7.2s5.7 2.6 6 7.2c-1.6 1.2-3.6 1.8-6 1.8s-4.4-.6-6-1.8Z" />
      <circle cx="18" cy="18.2" r="3.3" />
      <path d="M9.5 29c1.2-4.6 4.2-6.6 8.5-6.6s7.3 2 8.5 6.6" />
      <path d="M8.5 20.5h4.2v5H8.5z" />
    </svg>
  )
}
