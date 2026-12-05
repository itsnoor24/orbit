/** Shared input, written by DOM controls and read from the render loop. */
export const input = {
  moveX: 0,
  moveY: 0,
  lookX: 0,
  lookY: 0,
  forward: 0,
  back: 0,
  left: 0,
  right: 0,
}

export function movementAxes() {
  let x = input.moveX + (input.right - input.left)
  let y = input.moveY + (input.forward - input.back)
  const mag = Math.hypot(x, y)
  if (mag > 1) {
    x /= mag
    y /= mag
  }
  return { x, y }
}
