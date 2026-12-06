import { useId, useRef, useState } from 'react'
import { playEffect } from '../audio/effects'
import { quickFilters, type DiscoveryFilter, type DiscoverySide } from '../experience/discovery'
import { taxonomyGroups } from '../onboarding/taxonomy'
import './discover.css'

const sections: readonly { side: DiscoverySide; label: string }[] = [
  { side: 'offering', label: 'Offering' },
  { side: 'seeking', label: 'Seeking' },
]

export function Discover({ filters, matches, population, onToggle, onClear }: {
  filters: ReadonlySet<DiscoveryFilter>
  matches: number
  population: number
  onToggle: (filter: DiscoveryFilter) => void
  onClear: () => void
}) {
  const [open, setOpen] = useState(false)
  const panelId = useId()
  const trigger = useRef<HTMLButtonElement>(null)
  const count = filters.size ? matches : population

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
    <div className="discover" data-ui="discover" onKeyDown={(event) => {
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
          <div className="discover-chips" role="group" aria-label="Quick filters">
            {quickFilters.map(({ filter, label }) => chip(filter, label))}
          </div>
          {sections.map(({ side, label }) => (
            <details key={side} className="discover-section">
              <summary>{label}</summary>
              {taxonomyGroups.map((group) => (
                <details key={group.id} className="discover-category">
                  <summary>{group.label}</summary>
                  <div className="discover-chips">
                    {group.options.map((option) => chip(`${side}:${option.id}`, option[side]))}
                  </div>
                </details>
              ))}
            </details>
          ))}
        </div>
      </section>
    </div>
  )
}
