export function timeLabel(iso: string | null, withDate = false) {
  if (!iso) return ''
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  const time = date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
  if (date.toDateString() === new Date().toDateString()) return time
  const day = date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
  return withDate ? `${day}, ${time}` : day
}

export function timeTitle(iso: string | null) {
  if (!iso) return undefined
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return undefined
  return date.toLocaleString()
}
