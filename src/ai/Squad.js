// Squad layer: shares sightings between bots on the same team (1v1 by default, ready for 2v2+).
// Information is only shared if a teammate actually perceived it.
export class Squad {
  constructor(team) {
    this.team = team;
    this.members = [];
  }

  add(ctrl) { this.members.push(ctrl); }

  share(time) {
    let freshest = null;
    for (const m of this.members) {
      const bb = m.bb;
      if (bb.lastKnownPos && (!freshest || bb.lastSeenTime > freshest.lastSeenTime)) freshest = bb;
    }
    if (!freshest) return;
    for (const m of this.members) {
      const bb = m.bb;
      if (bb === freshest || bb.lastSeenTime >= freshest.lastSeenTime) continue;
      // callout arrives with a small delay
      if (time - freshest.lastSeenTime > 0.5) {
        bb.heardPos = freshest.lastKnownPos.clone();
        bb.heardTime = freshest.lastSeenTime;
      }
    }
  }
}
