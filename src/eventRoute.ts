export const TEST_EVENT_SLUG = 'hackai-2026'

export function eventSlugFromPath(pathname: string) {
  const match = pathname.match(/^\/event\/([a-z0-9]+(?:-[a-z0-9]+)*)$/)
  return match?.[1] ?? null
}

export function normalizeEntryUrl() {
  if (window.location.pathname === '/') {
    window.history.replaceState(null, '', `/event/${TEST_EVENT_SLUG}`)
  }
}
