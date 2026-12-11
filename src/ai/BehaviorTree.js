// Minimal behavior tree used as the bot's top level. Leaves return SUCCESS / FAILURE / RUNNING.
export const SUCCESS = 1, FAILURE = 0, RUNNING = 2;

export class Node { constructor(name) { this.name = name; } tick() { return FAILURE; } }

export class Selector extends Node {
  constructor(name, children) { super(name); this.children = children; }
  tick(ctx) {
    for (const c of this.children) {
      const r = c.tick(ctx);
      if (r !== FAILURE) { ctx.trace?.push(c.name); return r; }
    }
    return FAILURE;
  }
}

export class Sequence extends Node {
  constructor(name, children) { super(name); this.children = children; }
  tick(ctx) {
    for (const c of this.children) {
      const r = c.tick(ctx);
      if (r !== SUCCESS) return r;
    }
    return SUCCESS;
  }
}

export class Condition extends Node {
  constructor(name, fn) { super(name); this.fn = fn; }
  tick(ctx) { return this.fn(ctx) ? SUCCESS : FAILURE; }
}

export class Action extends Node {
  constructor(name, fn) { super(name); this.fn = fn; }
  tick(ctx) { return this.fn(ctx); }
}

// Bot top level: emergencies first, then the utility layer picks a tactical intent.
export function buildBotTree(utility) {
  return new Selector('root', [
    new Sequence('dead', [
      new Condition('isDead', (c) => !c.self.alive),
      new Action('wait', (c) => { c.setIntent('dead'); return RUNNING; }),
    ]),
    new Sequence('emergencyReload', [
      new Condition('magEmpty', (c) => c.self.ammo.mag === 0 && c.self.ammo.reserve > 0),
      new Condition('noAlternative', (c) => !c.betterLoadedWeapon()),
      new Action('coverAndReload', (c) => { c.setIntent(c.bb.targetVisible || c.bb.pressure > 0.2 ? 'takeCover' : 'reload'); return RUNNING; }),
    ]),
    new Action('utility', (c) => { c.setIntent(utility.choose(c)); return RUNNING; }),
  ]);
}
