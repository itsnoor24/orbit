import { supabase } from './client'

export type RecommendationKind = 'direct' | 'reciprocal' | 'warm_introduction' | 'mutual_connection'
export type IntroductionStatus = 'pending_intermediary' | 'pending_target' | 'accepted' | 'declined'
export type OrbitMessageKind =
  | 'recommendation'
  | 'introduction_ask'
  | 'introduction_forward'
  | 'introduction_accepted'
  | 'introduction_declined'

export type OrbitRecommendation = {
  id: string
  kind: RecommendationKind
  subjectId: string
  subjectName: string
  subjectArchetype: string
  counterpartId: string | null
  counterpartName: string | null
  active: boolean
}

export type OrbitIntroduction = {
  id: string
  status: IntroductionStatus
  requesterId: string
  intermediaryId: string
  targetId: string
  recommendationId: string | null
  eventId: string
}

export type OrbitMessage = {
  id: string
  kind: OrbitMessageKind
  body: string
  readAt: string | null
  createdAt: string
  subjectId: string | null
  recommendation: OrbitRecommendation | null
  introduction: Pick<OrbitIntroduction, 'id' | 'status' | 'requesterId' | 'intermediaryId' | 'targetId'> | null
}

const recommendationKinds = new Set<RecommendationKind>(['direct', 'reciprocal', 'warm_introduction', 'mutual_connection'])
const introductionStatuses = new Set<IntroductionStatus>(['pending_intermediary', 'pending_target', 'accepted', 'declined'])
const messageKinds = new Set<OrbitMessageKind>([
  'recommendation', 'introduction_ask', 'introduction_forward', 'introduction_accepted', 'introduction_declined',
])

export async function loadOrbitMessages(): Promise<OrbitMessage[]> {
  const { data, error } = await supabase
    .from('orbit_messages')
    .select(`
      id, kind, body, read_at, created_at, subject_id,
      recommendations (
        id, kind, subject_id, subject_name, subject_archetype,
        counterpart_id, counterpart_name, active
      ),
      introduction_requests (
        id, status, requester_id, intermediary_id, target_id
      )
    `)
    .order('created_at', { ascending: false })
  if (error) {
    console.error(error)
    throw new Error('Orbit could not open your inbox.')
  }
  return (data ?? []).flatMap((row) => {
    const message = messageFromRow(row)
    return message ? [message] : []
  })
}

export async function loadIntroductions(): Promise<OrbitIntroduction[]> {
  const { data, error } = await supabase
    .from('introduction_requests')
    .select('id, status, requester_id, intermediary_id, target_id, recommendation_id, event_id')
  if (error) {
    console.error(error)
    throw new Error('Orbit could not open your inbox.')
  }
  return (data ?? []).flatMap((row) => {
    if (!introductionStatuses.has(row.status)) return []
    return [{
      id: row.id,
      status: row.status,
      requesterId: row.requester_id,
      intermediaryId: row.intermediary_id,
      targetId: row.target_id,
      recommendationId: row.recommendation_id,
      eventId: row.event_id,
    }]
  })
}

export async function processRecommendationJobs() {
  const { error } = await supabase.rpc('process_recommendation_jobs')
  if (error) {
    console.error(error)
    throw new Error('Orbit could not refresh recommendations.')
  }
}

export async function requestIntroduction(recommendationId: string) {
  const { error } = await supabase.rpc('request_introduction', { p_recommendation: recommendationId })
  if (error) throw mapped(error, 'Orbit could not request that introduction.')
}

export async function respondToIntroduction(requestId: string, decision: 'accepted' | 'declined') {
  const { error } = await supabase.rpc('respond_to_introduction', {
    p_request: requestId,
    p_decision: decision,
  })
  if (error) throw mapped(error, 'Orbit could not update that introduction.')
}

export async function markOrbitMessagesRead(kinds?: readonly string[]) {
  const { error } = await supabase.rpc('mark_orbit_messages_read', kinds ? { p_kinds: [...kinds] } : {})
  if (error) {
    console.error(error)
    throw new Error('Orbit could not update your inbox.')
  }
}

function messageFromRow(row: {
  id: string
  kind: string
  body: string
  read_at: string | null
  created_at: string
  subject_id: string | null
  recommendations: RecommendationRow | RecommendationRow[] | null
  introduction_requests: IntroductionRow | IntroductionRow[] | null
}): OrbitMessage | null {
  if (!messageKinds.has(row.kind as OrbitMessageKind)) return null
  return {
    id: row.id,
    kind: row.kind as OrbitMessageKind,
    body: row.body,
    readAt: row.read_at,
    createdAt: row.created_at,
    subjectId: row.subject_id,
    recommendation: recommendationFromRow(one(row.recommendations)),
    introduction: introductionFromRow(one(row.introduction_requests)),
  }
}

type RecommendationRow = {
  id: string
  kind: string
  subject_id: string
  subject_name: string
  subject_archetype: string
  counterpart_id: string | null
  counterpart_name: string | null
  active: boolean
}

type IntroductionRow = {
  id: string
  status: string
  requester_id: string
  intermediary_id: string
  target_id: string
}

function recommendationFromRow(row: RecommendationRow | null): OrbitRecommendation | null {
  if (!row || !recommendationKinds.has(row.kind as RecommendationKind)) return null
  return {
    id: row.id,
    kind: row.kind as RecommendationKind,
    subjectId: row.subject_id,
    subjectName: row.subject_name,
    subjectArchetype: row.subject_archetype,
    counterpartId: row.counterpart_id,
    counterpartName: row.counterpart_name,
    active: row.active,
  }
}

function introductionFromRow(row: IntroductionRow | null): OrbitMessage['introduction'] {
  if (!row || !introductionStatuses.has(row.status as IntroductionStatus)) return null
  return {
    id: row.id,
    status: row.status as IntroductionStatus,
    requesterId: row.requester_id,
    intermediaryId: row.intermediary_id,
    targetId: row.target_id,
  }
}

function one<T>(value: T | T[] | null): T | null {
  if (Array.isArray(value)) return value[0] ?? null
  return value
}

function mapped(error: { message: string }, fallback: string) {
  const message = error.message || fallback
  console.error(message)
  if (/already requested/i.test(message)) return new Error('You already requested this introduction.')
  if (/no longer available|no longer at this event/i.test(message)) return new Error('That introduction is no longer available.')
  if (/already connected/i.test(message)) return new Error('You are already connected.')
  if (/no longer pending/i.test(message)) return new Error('This introduction has already been answered.')
  if (/not allowed|not found|introduce yourself/i.test(message)) return new Error('Orbit could not update that introduction.')
  return new Error(fallback)
}
