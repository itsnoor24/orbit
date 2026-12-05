import type { Attendee } from './attendees'
import { archetypeIds, type Archetype } from './characterAssets'

const profiles: Record<Archetype, NonNullable<Attendee['profile']>> = {
  builder: {
    fullName: 'Mira Chen', occupation: 'Product engineer',
    bio: 'I build tools that help small teams get good ideas off the ground.',
    offering: ['software-development', 'mentorship'], seeking: ['product-design', 'project-collaboration'],
    linkedIn: 'https://www.linkedin.com/in/orbit-demo-profile/',
  },
  artist: {
    fullName: 'Amara Vale', occupation: 'Visual storyteller',
    bio: 'I turn research and ideas into identities, illustrations, and shared stories.',
    offering: ['branding', 'graphic-design'], seeking: ['software-development', 'project-collaboration'],
    linkedIn: '',
  },
  explorer: {
    fullName: 'Rowan Kim', occupation: 'Research designer',
    bio: 'I’m interested in how people learn and how communities adapt.',
    offering: ['scientific-research', 'data-science'], seeking: ['education', 'social-impact'],
    linkedIn: '',
  },
  connector: {
    fullName: 'Leila Reyes', occupation: 'Community strategist',
    offering: ['professional-introductions', 'business-partnerships'], seeking: ['entrepreneurial-experience'],
    linkedIn: '',
  },
}

const givenNames = ['Avery', 'Samir', 'Sofia', 'Jules', 'Nadia', 'Emery', 'Dara', 'Casey', 'Alex', 'Robin']
const familyNames = ['Brooks', 'Das', 'Romero', 'Martin', 'Patel', 'Lin', 'Nguyen', 'Diaz', 'Morgan', 'Bell']

export function mockAttendee(id: string, archetype: Archetype, index = 0): Attendee {
  const profile = profiles[archetype]
  if (index === 0) return { id, archetype, profile }
  const first = givenNames[(index - 1) % givenNames.length]
  const last = familyNames[Math.floor((index - 1) / givenNames.length) % familyNames.length]
  return {
    id, archetype,
    profile: { ...profile, fullName: first + ' ' + last, bio: undefined, linkedIn: '' },
  }
}

export function initialMockAttendees() {
  return archetypeIds.map((id, index) => mockAttendee('guest-' + index, id))
}

export function mockPopulation(total: number, local: Attendee, previous: readonly Attendee[] = []): Attendee[] {
  const attendees = previous.slice(0, total - 1)
  const counts = { builder: 0, artist: 0, explorer: 0, connector: 0 }
  counts[local.archetype]++
  for (const attendee of attendees) counts[attendee.archetype]++

  while (attendees.length < total - 1) {
    const archetype = archetypeIds.reduce((least, id) => counts[id] < counts[least] ? id : least)
    attendees.push(mockAttendee('population-' + attendees.length + '-' + archetype, archetype, attendees.length + 1))
    counts[archetype]++
  }
  return attendees
}
