/** Keyboard, touch buttons and gamepad merged into one tiny input state. */

const JUMP_KEYS = new Set(['Space', 'ArrowUp', 'KeyW', 'KeyZ']);
const LEFT_KEYS = new Set(['ArrowLeft', 'KeyA']);
const RIGHT_KEYS = new Set(['ArrowRight', 'KeyD']);

export class Input {
  private keys = new Set<string>();
  private touchLeft = false;
  private touchRight = false;
  private touchJump = false;
  private jumpQueued = false;
  private padJumpPrev = false;
  private padStartPrev = false;
  private padDir = 0;
  private padJump = false;
  private padPauseQueued = false;
  enabled = true;
  onPauseRequest: (() => void) | null = null;

  constructor() {
    window.addEventListener('keydown', this.onKeyDown, { passive: false });
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.releaseAll);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.releaseAll();
    });
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    if (e.code === 'Escape' || e.code === 'KeyP') {
      // handled by App via its own listener; avoid interfering with typing
      return;
    }
    if (JUMP_KEYS.has(e.code) || LEFT_KEYS.has(e.code) || RIGHT_KEYS.has(e.code)) {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      if (this.enabled) e.preventDefault();
    }
    if (!this.enabled) return;
    if (e.repeat) {
      if (LEFT_KEYS.has(e.code) || RIGHT_KEYS.has(e.code) || JUMP_KEYS.has(e.code)) this.keys.add(e.code);
      return;
    }
    if (LEFT_KEYS.has(e.code) || RIGHT_KEYS.has(e.code)) {
      this.keys.add(e.code);
    } else if (JUMP_KEYS.has(e.code)) {
      this.keys.add(e.code);
      this.jumpQueued = true;
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private releaseAll = (): void => {
    this.keys.clear();
    this.touchLeft = false;
    this.touchRight = false;
    this.touchJump = false;
  };

  reset(): void {
    this.releaseAll();
    this.jumpQueued = false;
    this.padJumpPrev = false;
    this.padJump = false;
    this.padDir = 0;
    this.padPauseQueued = false;
  }

  setTouchLeft(down: boolean): void {
    this.touchLeft = down;
  }

  setTouchRight(down: boolean): void {
    this.touchRight = down;
  }

  setTouchJump(down: boolean): void {
    if (down && !this.touchJump) this.jumpQueued = true;
    this.touchJump = down;
  }

  /** Call once per animation frame before physics steps. */
  pollGamepad(): void {
    this.padJump = false;
    this.padDir = 0;
    this.padPauseQueued = false;
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    let pad: Gamepad | null = null;
    for (const p of pads) {
      if (p && p.connected) {
        pad = p;
        break;
      }
    }
    if (!pad) {
      this.padJumpPrev = false;
      this.padStartPrev = false;
      return;
    }
    const start = !!pad.buttons[9]?.pressed;
    if (start && !this.padStartPrev) this.padPauseQueued = true;
    this.padStartPrev = start;
    if (!this.enabled) {
      this.padJumpPrev = false;
      return;
    }
    const ax = pad.axes[0] ?? 0;
    if (Math.abs(ax) > 0.28) this.padDir = Math.sign(ax);
    if (pad.buttons[14]?.pressed) this.padDir = -1;
    if (pad.buttons[15]?.pressed) this.padDir = 1;
    const jump = !!(pad.buttons[0]?.pressed || pad.buttons[1]?.pressed);
    if (jump && !this.padJumpPrev) this.jumpQueued = true;
    this.padJumpPrev = jump;
    this.padJump = jump;
  }

  get dir(): -1 | 0 | 1 {
    if (!this.enabled) return 0;
    let d = 0;
    if (this.keys.has('ArrowLeft') || this.keys.has('KeyA') || this.touchLeft) d -= 1;
    if (this.keys.has('ArrowRight') || this.keys.has('KeyD') || this.touchRight) d += 1;
    if (d === 0) d = this.padDir;
    return Math.max(-1, Math.min(1, d)) as -1 | 0 | 1;
  }

  get jumpHeld(): boolean {
    if (!this.enabled) return false;
    if (this.touchJump || this.padJump) return true;
    for (const code of JUMP_KEYS) if (this.keys.has(code)) return true;
    return false;
  }

  consumeJump(): boolean {
    const queued = this.jumpQueued;
    this.jumpQueued = false;
    return queued;
  }

  consumePadPause(): boolean {
    if (this.padPauseQueued) {
      this.padPauseQueued = false;
      return true;
    }
    return false;
  }
}
