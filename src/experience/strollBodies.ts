const bodies = new Map<string, { x: number; z: number }>()

export function publishBody(id: string, x: number, z: number) {
  const body = bodies.get(id)
  if (body) {
    body.x = x
    body.z = z
  } else {
    bodies.set(id, { x, z })
  }
}

export function releaseBody(id: string) {
  bodies.delete(id)
}

/** Live ground position while a character is away from their seat. */
export function bodyAt(id: string) {
  return bodies.get(id)
}

/** True when another character is already standing inside the gap. */
export function crowded(id: string, x: number, z: number, gap: number) {
  for (const [other, body] of bodies) {
    if (other === id) continue
    if ((x - body.x) ** 2 + (z - body.z) ** 2 < gap * gap) return true
  }
  return false
}
