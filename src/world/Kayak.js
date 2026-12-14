import { segmentCapsuleY } from '../core/math.js';

const START = -68, FINISH = 68, SPEED = 3.25, DRIFT = 1.95;
export function channel(x) {
  const u = Math.max(0, 1 - ((Math.abs(x)-30)/14)**2);
  return Math.sign(x)*3.05*u*u;
}

// One clock per arena, independent of rounds. Snapshots carry relative times so
// joining players don't need the host's clock or a history of past crossings.
export class Kayak {
  serial = 0;
  active = false;
  nextAt = 90;
  hitAt = null;
  start = 0;

  xAt(t) {
    return START + SPEED*(t-this.start) - (this.hitAt == null ? 0 : (SPEED-DRIFT)*Math.max(0,t-this.hitAt));
  }

  tick(t) {
    if (!this.active && t >= this.nextAt) {
      this.active = true;
      this.serial++;
      this.start = this.nextAt;
      this.hitAt = null;
    }
    if (this.active && this.xAt(t) >= FINISH) {
      this.active = false;
      this.nextAt = t + 90;
    }
  }

  tryHit(a,b,limit,t) {
    if (!this.active || this.hitAt != null) return false;
    const x = this.xAt(t);
    const u = segmentCapsuleY(a,b,x,channel(x),.41,1.04,.235);
    if (u < 0 || u >= limit) return false;
    this.hitAt = t;
    return true;
  }

  pack(t) {
    return this.active ? [this.serial,t-this.start,this.hitAt == null ? -1 : t-this.hitAt] : null;
  }

  unpack(data,t) {
    this.active = !!data;
    if (!data) return;
    const [serial,elapsed,fallen] = data;
    const offset = t-elapsed-this.start;
    this.start += serial !== this.serial || Math.abs(offset)>.25 ? offset : .08*offset;
    this.serial = serial;
    this.hitAt = fallen<0 ? null : this.start+elapsed-fallen;
  }
}
