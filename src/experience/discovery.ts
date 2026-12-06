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

export function findDiscoveryMatches(
  attendees: readonly Attendee[],
  localId: string,
  filters: ReadonlySet<DiscoveryFilter>,
): ReadonlySet<string> {
  const matches = new Set<string>()
  if (!filters.size) return matches

  for (const { id, profile } of attendees) {
    if (id === localId || !profile) continue
    if (profile.offering.some((topic) => activeTopics.has(topic) && filters.has(`offering:${topic}`)) ||
        profile.seeking.some((topic) => activeTopics.has(topic) && filters.has(`seeking:${topic}`))) {
      matches.add(id)
    }
  }
  return matches
}
