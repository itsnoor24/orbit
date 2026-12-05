import { scaleAboutPivot } from './courtyardExpansion'

export const WORLD_URL = '/models/world.glb'

/** Standing eye height, in the model's meter-scale units. */
export const EYE_HEIGHT = 1.62

export const WALK_SPEED = 2.2
export const INTRO_HOLD = 1.15
export const INTRO_SECONDS = 10
export const INTRO_START_SECONDS = 2
export const INTRO_FLIGHT_SECONDS = 6.5

export const PITCH_MIN = -1.02
export const PITCH_MAX = 0.78

/** Soft body radius used to keep the view off walls. */
export const BODY_RADIUS = 0.3
export const STEP_HEIGHT = 0.42

/** Authored fence, then shifted with the courtyard so the same margins remain. */
const AUTHORED_LIMIT = {
  minX: -26,
  maxX: 8.6,
  minZ: -10.2,
  maxZ: 9.6,
}

export const WORLD_LIMIT = {
  minX: scaleAboutPivot(AUTHORED_LIMIT.minX, 'x'),
  maxX: scaleAboutPivot(AUTHORED_LIMIT.maxX, 'x'),
  minZ: scaleAboutPivot(AUTHORED_LIMIT.minZ, 'z'),
  maxZ: scaleAboutPivot(AUTHORED_LIMIT.maxZ, 'z'),
}
