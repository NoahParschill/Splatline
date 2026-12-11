// Magazine / reload / fire-cadence state for one marker.
import { GUNS } from './Guns.js';

export class Ammo {
  constructor(gunId) {
    this.gun = GUNS[gunId];
    this.reset();
  }

  reset() {
    this.mag = this.gun.magSize;
    this.reserve = this.gun.magSize * this.gun.reserveMags;
    this.cooldown = 0;
    this.reloading = 0;   // seconds remaining, 0 = not reloading
    this.bloom = 0;
    this.shotsFired = 0;
  }

  get isReloading() { return this.reloading > 0; }
  get reloadProgress() { return this.reloading > 0 ? 1 - this.reloading / this.gun.reloadTime : 1; }
  canFire() { return this.cooldown <= 0 && this.reloading <= 0 && this.mag > 0; }

  startReload() {
    if (this.reloading > 0 || this.mag >= this.gun.magSize || this.reserve <= 0) return false;
    this.reloading = this.gun.reloadTime;
    return true;
  }

  cancelReload() { this.reloading = 0; }

  // Consumes a round. Caller must check canFire().
  consume() {
    this.mag--;
    this.cooldown = this.gun.interval;
    this.shotsFired++;
    this.bloom = Math.min(this.gun.bloomMax, this.bloom + this.gun.bloom);
  }

  update(dt) {
    if (this.cooldown > 0) this.cooldown -= dt;
    this.bloom = Math.max(0, this.bloom - 6 * dt);
    if (this.reloading > 0) {
      this.reloading -= dt;
      if (this.reloading <= 1e-6) {
        this.reloading = 0;
        const need = this.gun.magSize - this.mag;
        const take = Math.min(need, this.reserve);
        this.mag += take;
        this.reserve -= take;
        return 'reloaded';
      }
    }
    return null;
  }
}
