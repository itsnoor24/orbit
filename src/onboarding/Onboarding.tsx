import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { playEffect, prepareEffects } from '../audio/effects'
import { CharacterPicker } from './CharacterPicker'
import { TaxonomyPicker } from './TaxonomyPicker'
import { bioLimit, fieldLimits, linkedInProfileUrl, readOnboarding, saveOnboarding, validateStep, type OnboardingData } from './data'
import './onboarding.css'

function mergeSeed(eventSlug: string, saved: Partial<OnboardingData> | null) {
  const stored = readOnboarding(eventSlug)
  if (!saved) return stored
  return {
    ...stored,
    data: {
      ...stored.data,
      fullName: saved.fullName || stored.data.fullName,
      occupation: saved.occupation || stored.data.occupation,
      bio: (saved.bio ?? stored.data.bio).slice(0, bioLimit),
      linkedIn: saved.linkedIn || stored.data.linkedIn,
      archetype: saved.archetype ?? stored.data.archetype,
      offering: saved.offering?.length ? saved.offering : stored.data.offering,
      seeking: saved.seeking?.length ? saved.seeking : stored.data.seeking,
    },
  }
}

const headings = [
  'Discover people in your',
  'Tell us about yourself.',
  'Who are you?',
  'What can you offer?',
  'What are you seeking?',
]

export function Onboarding({ eventSlug, savedProfile = null, onEnter, onPreload }: {
  eventSlug: string
  savedProfile?: Partial<OnboardingData> | null
  onEnter: (data: OnboardingData) => void | Promise<void>
  onPreload: (archetype: NonNullable<OnboardingData['archetype']>) => void
}) {
  const [initial] = useState(() => mergeSeed(eventSlug, savedProfile))
  const [data, setData] = useState(initial.data)
  const [step, setStep] = useState(() => !initial.data.offering.length ? Math.min(initial.step, 3) : initial.step)
  const [error, setError] = useState('')
  const [entering, setEntering] = useState(false)
  const [completed, setCompleted] = useState(initial.completed)
  const heading = useRef<HTMLHeadingElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const navigated = useRef(false)
  const choosingCharacter = step === 2
  const selectionMode = step === 3 ? 'offering' : step === 4 ? 'seeking' : null
  const selectionError = selectionMode ? validateStep(step, data) : ''

  useEffect(() => { saveOnboarding(data, step, completed, eventSlug) }, [data, step, completed, eventSlug])
  const archetype = data.archetype
  useEffect(() => {
    if (step >= 3 && archetype) onPreload(archetype)
  }, [archetype, onPreload, step])
  useEffect(() => {
    if (!navigated.current) return
    panel.current?.scrollTo(0, 0)
    heading.current?.focus({ preventScroll: true })
  }, [step])

  function update<K extends keyof OnboardingData>(key: K, value: OnboardingData[K]) {
    setData((current) => ({ ...current, [key]: value }))
    setCompleted(false)
    setError('')
  }

  function navigate(next: number) {
    navigated.current = true
    setError('')
    setStep(next)
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (entering) return
    prepareEffects()
    playEffect('toggle')
    const invalid = validateStep(step, data)
    if (invalid) { setError(invalid); return }
    if (step < 4) {
      navigate(step + 1)
      return
    }
    const profile = {
      ...data,
      fullName: data.fullName.trim(),
      occupation: data.occupation.trim(),
      bio: data.bio.trim(),
      linkedIn: linkedInProfileUrl(data.linkedIn) ?? data.linkedIn.trim(),
    }
    saveOnboarding(profile, step, true, eventSlug)
    setEntering(true)
    void Promise.resolve(onEnter(profile)).catch((reason: unknown) => {
      setEntering(false)
      setCompleted(false)
      setError(reason instanceof Error ? reason.message : 'Orbit could not save your profile.')
    })
  }

  function field(key: keyof typeof fieldLimits, label: string, options: {
    placeholder?: string; autoComplete?: string
  } = {}) {
    const props = {
      id: key, name: key, value: data[key], maxLength: fieldLimits[key],
      placeholder: options.placeholder, onChange: (event: ChangeEvent<HTMLInputElement>) => update(key, event.target.value),
      'aria-required': true,
    }
    return (
      <label className="onboarding-field" htmlFor={key}>
        <span>{label}</span>
        <input {...props} inputMode={key === 'linkedIn' ? 'url' : 'text'} autoComplete={options.autoComplete} />
      </label>
    )
  }

  return (
    <main className={`onboarding onboarding-step-${step}${selectionMode ? ' onboarding-taxonomy' : ''}${choosingCharacter ? ' onboarding-character' : ''}`} aria-labelledby="onboarding-heading">
      <Atmosphere />
      <div ref={panel} className="onboarding-scroll">
        <div className="onboarding-shell">
          <header className="onboarding-top">
            <div className="onboarding-progress" role={step > 0 ? 'progressbar' : undefined} aria-hidden={step === 0 || undefined}
              aria-label={step > 0 ? 'Onboarding progress' : undefined} aria-valuemin={step > 0 ? 1 : undefined}
              aria-valuemax={step > 0 ? headings.length - 1 : undefined} aria-valuenow={step || undefined}>
              {headings.slice(1).map((title, index) => <span key={title} className={index + 1 === step ? 'is-current' : index + 1 < step ? 'is-reached' : undefined} />)}
            </div>
          </header>
          <form className="onboarding-form" onSubmit={submit} inert={entering} noValidate>
            <div key={step} className="onboarding-content">
              <h1 ref={heading} id="onboarding-heading" tabIndex={-1}>
                {headings[step]}
                {step === 0 && <> <span className="onboarding-wordmark">Orbit</span></>}
              </h1>
              {step === 1 && (
                <div className="onboarding-fields">
                  {field('fullName', 'Full name', { autoComplete: 'name' })}
                  {field('occupation', 'Occupation / what you do', { autoComplete: 'organization-title' })}
                  {field('linkedIn', 'LinkedIn URL', { placeholder: 'linkedin.com/in/your-name', autoComplete: 'url' })}
                  <label className="onboarding-field" htmlFor="bio">
                    <span>Short bio</span>
                    <textarea id="bio" name="bio" rows={2} value={data.bio} maxLength={bioLimit}
                      aria-required="true" aria-describedby="onboarding-bio-limit"
                      onChange={(event) => update('bio', event.target.value)} />
                    <small id="onboarding-bio-limit" className="onboarding-field-count">
                      {data.bio.length}/{bioLimit} characters
                    </small>
                  </label>
                </div>
              )}
              {selectionMode && (
                <>
                  <p className="taxonomy-subtitle">
                    {selectionMode === 'offering' ? 'Select at least one thing you can offer.' : 'Select at least one thing you are seeking.'}
                  </p>
                  <TaxonomyPicker mode={selectionMode} value={data[selectionMode]} onChange={(value) => update(selectionMode, value)} />
                </>
              )}
              {choosingCharacter && <fieldset className="archetype-field">
                <legend className="onboarding-sr-only">Choose your character</legend>
                <CharacterPicker selected={data.archetype} onChange={(id) => { playEffect('toggle'); update('archetype', id) }} />
              </fieldset>}
            </div>
            {error && <p className="onboarding-error" role="alert">{error}</p>}
            <footer className="onboarding-actions">
              {step > 0 && <button type="button" className="onboarding-back" onClick={() => { playEffect('toggle'); navigate(step - 1) }}>‹ <span>Back</span></button>}
              <button type="submit" disabled={(choosingCharacter && !data.archetype) || Boolean(selectionError)} className={`onboarding-primary${step === 4 ? ' onboarding-enter' : step > 0 ? ' onboarding-continue' : ''}`}
              >
                {step === 0 ? 'Start' : step === 4 ? 'Enter Orbit' : 'Continue'}
                {(step === 0 || step === 4) && <span aria-hidden="true">→</span>}
              </button>
            </footer>
          </form>
        </div>
      </div>
    </main>
  )
}

export function ArrivalCover({ leaving = false, progress }: { leaving?: boolean; progress?: number }) {
  return (
    <div className={`onboarding arrival-cover${leaving ? ' is-leaving' : ''}`} aria-hidden={leaving || undefined}>
      <Atmosphere />
      <div className="arrival-copy">
        <Wordmark />
        <div role="status">
          <h1>Entering Orbit</h1>
          <div className={`arrival-progress${progress === undefined ? ' is-waiting' : ''}`} aria-hidden="true">
            <span style={{ width: progress === undefined ? undefined : `${Math.max(8, Math.min(100, progress))}%` }} />
          </div>
        </div>
      </div>
    </div>
  )
}

export function RotationCover({ leaving = false }: { leaving?: boolean }) {
  return (
    <div className={`onboarding arrival-cover rotation-cover${leaving ? ' is-leaving' : ''}`}
      aria-hidden={leaving || undefined} data-ui="rotation">
      <Atmosphere />
      <div className="rotation-copy" role="status">
        <div className="rotation-art" aria-hidden="true">
          <span className="rotation-phone" />
          <span className="rotation-arrow" />
        </div>
        <h1>Rotate your phone to enter Orbit.</h1>
        <p>Waiting for landscape</p>
      </div>
    </div>
  )
}

function Atmosphere() {
  return (
    <div className="onboarding-atmosphere" aria-hidden="true">
      <div className="onboarding-mist" />
      <div className="onboarding-motes" />
    </div>
  )
}

function Wordmark() {
  return <div className="onboarding-wordmark">Orbit</div>
}
