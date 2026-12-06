import { archetypeIds, type Archetype } from '../experience/characterAssets'
import { normalizeTaxonomySelections, type TaxonomyId } from './taxonomy'

export type OnboardingData = {
  fullName: string
  occupation: string
  bio: string
  linkedIn: string
  offering: TaxonomyId[]
  seeking: TaxonomyId[]
  archetype: Archetype | null
}

export const fieldLimits = {
  fullName: 80, occupation: 100, linkedIn: 300,
} as const
export const bioLimit = 160

const storageKey = 'orbit:onboarding:v2'
const legacyStorageKey = 'orbit:onboarding:v1'
const blank: OnboardingData = {
  fullName: '', occupation: '', bio: '', linkedIn: '', offering: [], seeking: [], archetype: null,
}

export function readOnboarding(eventSlug: string): { data: OnboardingData; step: number; completed: boolean } {
  try {
    const saved = localStorage.getItem(`${storageKey}:${eventSlug}`)
    const legacy = JSON.parse(localStorage.getItem(storageKey) ?? localStorage.getItem(legacyStorageKey) ?? 'null')
    const raw = JSON.parse(saved ?? 'null')
    if (!raw?.data) {
      const seeded = { ...blank }
      const source = legacy?.data
      if (source) {
        for (const key of Object.keys(fieldLimits) as Array<keyof typeof fieldLimits>) {
          if (typeof source[key] === 'string') seeded[key] = source[key].slice(0, fieldLimits[key])
        }
        if (typeof source.bio === 'string') seeded.bio = source.bio.slice(0, bioLimit)
      }
      return { data: seeded, step: 0, completed: false }
    }
    const source = raw.data
    const data: OnboardingData = { ...blank }
    for (const key of Object.keys(fieldLimits) as Array<keyof typeof fieldLimits>) {
      if (typeof source[key] === 'string') data[key] = source[key].slice(0, fieldLimits[key])
    }
    if (typeof source.bio === 'string') data.bio = source.bio.slice(0, bioLimit)
    if (saved !== null) {
      data.offering = normalizeTaxonomySelections(source.offering)
      data.seeking = normalizeTaxonomySelections(source.seeking)
    }
    data.archetype = archetypeIds.find((id) => id === source.archetype) ?? null
    const step = Number.isInteger(raw.step) ? Math.max(0, Math.min(4, raw.step)) : 0
    const profileIncomplete = Boolean(validateStep(1, data))
    const completed = raw.completed === true && !profileIncomplete && !validateStep(4, data)
    let resumeStep = step
    if (raw.questionOrder !== 'character-offer-seek' && step > 1) {
      if (completed) resumeStep = 4
      else if (!data.archetype || (step === 2 && raw.questionOrder === 'character-first')) resumeStep = 2
      else resumeStep = 3
    }
    if (profileIncomplete) resumeStep = Math.min(resumeStep, 1)
    if (!data.archetype) resumeStep = Math.min(resumeStep, 2)
    return { data, step: resumeStep, completed }
  } catch {
    return { data: blank, step: 0, completed: false }
  }
}

export function saveOnboarding(data: OnboardingData, step: number, completed: boolean, eventSlug: string) {
  try {
    localStorage.setItem(`${storageKey}:${eventSlug}`, JSON.stringify({ data, step, completed, questionOrder: 'character-offer-seek' }))
  } catch {
    // Storage may be unavailable in private or embedded browsers.
  }
}

export function validateStep(step: number, data: OnboardingData) {
  if (step === 1) {
    if (!data.fullName.trim()) return 'Enter your full name.'
    if (!data.occupation.trim()) return 'Tell us what you do.'
    if (!data.bio.trim()) return 'Write a short bio.'
    if (!data.linkedIn.trim()) return 'Enter your LinkedIn URL.'
    if (!linkedInProfileUrl(data.linkedIn)) return 'Enter a valid LinkedIn URL.'
  }
  if ((step === 2 || step === 4) && !data.archetype) return 'Choose your character.'
  if ((step === 3 || step === 4) && !data.offering.length) return 'Select at least one thing you can offer.'
  if (step === 4 && !data.seeking.length) return 'Select at least one thing you are seeking.'
  return ''
}

export function linkedInProfileUrl(value: string) {
  value = value.trim()
  try {
    const url = new URL(value.includes('://') ? value : `https://${value}`)
    return ['https:', 'http:'].includes(url.protocol) &&
      /(^|\.)linkedin\.com$/i.test(url.hostname) && url.pathname.length > 1 &&
      !url.username && !url.password ? url.href : null
  } catch {
    return null
  }
}
