/**
 * Shared movement tuning. Both the physics and the procedural generator read
 * these numbers so every generated jump is comfortably within reach.
 */
export const PHYS = {
  runSpeed: 6.2,
  accelGround: 72,
  accelAir: 44,
  frictionGround: 68,
  frictionAir: 20,
  jumpVel: 13.2,
  gravityUp: 32,
  gravityFall: 40,
  maxFall: 21,
  coyoteTime: 0.11,
  jumpBuffer: 0.14,
  jumpCut: 0.48,
  playerHalfW: 0.27,
  playerHeight: 1.04,
  playerZ: 0.74,
} as const;

export const JUMP_APEX =
  (PHYS.jumpVel * PHYS.jumpVel) / (2 * PHYS.gravityUp);

/** Horizontal travel available during a full-speed jump that lands `rise` higher. */
export function jumpReach(rise: number, speed: number = PHYS.runSpeed): number {
  if (rise > JUMP_APEX - 0.05) return 0;
  const tUp = PHYS.jumpVel / PHYS.gravityUp;
  const tDown = Math.sqrt((2 * Math.max(0, JUMP_APEX - rise)) / PHYS.gravityFall);
  return speed * (tUp + tDown);
}

/**
 * Conservative check used by the generator: edge-to-edge gap plus player body
 * allowance must fit inside the jump arc with a healthy safety margin.
 */
export function canMakeJump(rise: number, gap: number, safety = 0.8): boolean {
  if (rise > JUMP_APEX - 0.35) return false;
  return gap + 0.62 <= jumpReach(rise) * safety;
}

/** World units → friendly "metres above the clouds" for the HUD. */
export const METRES_PER_UNIT = 2;

export function altMetres(y: number): number {
  return Math.max(0, Math.round(y * METRES_PER_UNIT));
}
