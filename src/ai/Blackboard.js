// Per-bot memory shared by perception, utility scoring, behavior tree and skills.
import * as THREE from 'three';

export class Blackboard {
  constructor() {
    this.time = 0;
    // perception results (never raw enemy state!)
    this.targetVisible = false;     // currently in line of sight and FOV
    this.targetConfirmed = false;   // visible for longer than reaction time
    this.visibleSince = -1;
    this.lastSeenTime = -1e9;
    this.lastKnownPos = null;       // Vector3 feet position
    this.lastKnownVel = new THREE.Vector3();
    this.lastSeenEye = null;
    this.track = [];                // recent sightings { t, x, y, z } (aim works from these, delayed)
    this.heardPos = null;           // noisy estimate from sound
    this.heardTime = -1e9;
    this.pressure = 0;              // 0..1, from near misses / splats around me
    this.threatDir = null;          // where incoming paint came from (approx)
    this.lastNearMiss = -1e9;
    // decisions
    this.intent = 'search';
    this.intentSince = 0;
    this.cover = null;              // { x, z, height, box }
    this.moveTarget = null;
    this.path = null;
    this.pathIndex = 0;
    this.holdUntil = 0;
    this.lostSightAt = -1e9;
    this.stalemate = 0;             // seconds spent holding without seeing the enemy
    this.peek = 0;                  // peek phase timer
    this.events = [];               // decision log (tests / debug HUD)
    this.flankCount = 0;
    this.coverReached = 0;
    this.weaponSwitches = 0;
  }

  log(type, data = {}) {
    this.events.push({ t: Number(this.time.toFixed(2)), type, ...data });
    if (this.events.length > 400) this.events.shift();
  }

  knowledgeAge() { return this.time - Math.max(this.lastSeenTime, this.heardTime); }

  bestGuessPos() {
    if (this.lastKnownPos && this.lastSeenTime >= this.heardTime - 1.5) return this.lastKnownPos;
    return this.heardPos || this.lastKnownPos;
  }
}
