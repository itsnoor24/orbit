import { useState } from 'react'
import { playEffect } from '../audio/effects'
import { taxonomy, taxonomyCategories, type TaxonomyCategory, type TaxonomyId } from './taxonomy'

const categories = (Object.keys(taxonomyCategories) as TaxonomyCategory[]).map((category) => ({
  id: category,
  label: taxonomyCategories[category],
  options: taxonomy.filter((option) => option.category === category),
}))

export function TaxonomyPicker({ mode, value, onChange }: {
  mode: 'offering' | 'seeking'
  value: TaxonomyId[]
  onChange: (value: TaxonomyId[]) => void
}) {
  const [expanded, setExpanded] = useState<TaxonomyCategory[]>(() => categories.map(({ id }) => id))

  return (
    <div className="taxonomy-categories">
      {categories.map(({ id, label, options }) => {
        const open = expanded.includes(id)
        const headingId = `${mode}-${id}-heading`
        const panelId = `${mode}-${id}-options`

        return (
          <div className="taxonomy-category" key={id}>
            <h2>
              <button type="button" id={headingId} aria-controls={panelId} aria-expanded={open} onClick={() => {
                playEffect('toggle')
                setExpanded((current) => open ? current.filter((category) => category !== id) : [...current, id])
              }}>
                <span>{label}</span>
              </button>
            </h2>
            <div id={panelId} role="group" aria-labelledby={headingId} inert={!open} className="taxonomy-panel">
              <div className="taxonomy-panel-inner">
                <div className="interest-list">
                  {options.map((option) => {
                    const selected = value.includes(option.id)
                    return (
                      <button type="button" key={option.id} aria-pressed={selected} onClick={() => {
                        playEffect('toggle')
                        onChange(selected ? value.filter((item) => item !== option.id) : [...value, option.id])
                      }}>
                        {option[mode]}
                      </button>
                    )
                  })}
                </div>
              </div>
            </div>
          </div>
        )
      })}
    </div>
  )
}
