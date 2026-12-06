import { coFoundingCollaboration, taxonomy, type TaxonomyId } from '../onboarding/taxonomy'
import type { Attendee } from './attendees'

export type DiscoverySide = 'offering' | 'seeking'
export type DiscoveryFilter = `${DiscoverySide}:${TaxonomyId}`

export const quickFilters = [
  { label: 'Hiring', filter: 'seeking:professional-talent' },
  { label: 'Open to work', filter: 'seeking:job-opportunities' },
  { label: 'Investors', filter: 'offering:investment-funding' },
  { label: 'Seeking funding', filter: 'seeking:investment-funding' },
  { label: coFoundingCollaboration.seeking, filter: `seeking:${coFoundingCollaboration.id}` },
  { label: 'Mentors', filter: 'offering:mentorship' },
  { label: 'Seeking mentorship', filter: 'seeking:mentorship' },
  { label: 'Freelancers', filter: 'offering:freelance-services' },
] as const satisfies readonly { label: string; filter: DiscoveryFilter }[]

const activeTopics = new Set<TaxonomyId>(taxonomy.map(({ id }) => id))
const topicLabels = new Map(taxonomy.map((topic) => [topic.id, topic]))

function topicSelected(topic: TaxonomyId, side: DiscoverySide, filters: ReadonlySet<DiscoveryFilter>) {
  return activeTopics.has(topic) && filters.has(`${side}:${topic}`)
}

export type DiscoveryHit = { side: DiscoverySide; id: TaxonomyId; label: string }

/** Topics on a profile that the active filters selected. Same rule as the match set. */
export function matchedDiscoveryTopics(
  profile: { offering: readonly TaxonomyId[]; seeking: readonly TaxonomyId[] } | undefined,
  filters: ReadonlySet<DiscoveryFilter>,
): DiscoveryHit[] {
  if (!profile || !filters.size) return []
  const hits: DiscoveryHit[] = []
  for (const side of ['offering', 'seeking'] as const) {
    for (const topic of profile[side]) {
      if (!topicSelected(topic, side, filters)) continue
      const entry = topicLabels.get(topic)
      if (!entry) continue
      hits.push({ side, id: topic, label: entry[side] })
    }
  }
  return hits
}

export function findDiscoveryMatches(
  attendees: readonly Attendee[],
  localId: string,
  filters: ReadonlySet<DiscoveryFilter>,
): ReadonlySet<string> {
  const matches = new Set<string>()
  if (!filters.size) return matches

  for (const { id, profile } of attendees) {
    if (id === localId || !profile) continue
    if (profile.offering.some((topic) => topicSelected(topic, 'offering', filters)) ||
        profile.seeking.some((topic) => topicSelected(topic, 'seeking', filters))) {
      matches.add(id)
    }
  }
  return matches
}
