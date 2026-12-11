// DOM HUD: team score bar + round timer, player card with scoreboard, perf card (FPS, frame-time
// graph with the 144 Hz budget line, draw calls, triangles, verdict), kill feed, weapon card
// (magazine/reserve, reload, grenades, slots), crosshair, hit marker, banners, prompts, shield.
import { budgetMs } from '../perf/FrameBudget.js';
import { GUNS, GUN_ORDER } from '../weapon/Guns.js';

const CLASS_TAG = { spring: 'SNIPER', pump: 'PUMP', auto: 'AUTO' };
const hex = (c) => `#${c.toString(16).padStart(6, '0')}`;
const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

export class HUD {
  constructor(root) {
    this.root = root;
    this.el = document.createElement('div');
    this.el.className = 'hud';
    this.el.innerHTML = `
      <div class="h-top">
        <div class="h-team t0"><span class="h-label">ALPHA</span><b data-hud="r0">0</b></div>
        <div class="h-clock"><span class="h-label" data-hud="round">ROUND 01</span><b data-hud="timer">00:00</b><span class="h-sub" data-hud="alive">2 ACTIVE</span></div>
        <div class="h-team t1"><b data-hud="r1">0</b><span class="h-label">BRAVO</span></div>
      </div>
      <div class="h-card h-player">
        <div class="h-row"><span class="h-label">CALLSIGN</span><span class="h-chip" data-hud="status">ALIVE</span></div>
        <div class="h-name">YOU</div>
        <div class="h-stats">
          <div><span class="h-label">ELIMS</span><b data-hud="kills">0</b></div>
          <div><span class="h-label">OUTS</span><b data-hud="deaths">0</b></div>
          <div><span class="h-label">SCORE</span><b data-hud="score">0000</b></div>
        </div>
        <div class="h-label h-sbtitle">SCOREBOARD</div>
        <div class="h-board" data-hud="board"></div>
      </div>
      <div class="h-card h-perf" data-hud="perf">
        <div class="h-row"><span class="h-label">FPS</span><b class="h-fps" data-hud="fps">0</b></div>
        <div class="h-row"><span><b data-hud="ms">0.00</b> <span class="h-label">MS FRAME</span></span><span class="h-label">P95 <b data-hud="p95">0</b></span></div>
        <canvas width="240" height="56" data-hud="graph"></canvas>
        <div class="h-row h-small"><span>DC <b data-hud="calls">0</b></span><span>TRI <b data-hud="tris">0</b></span></div>
        <div class="h-verdict" data-hud="verdict">144 HZ —</div>
      </div>
      <div class="h-feed" data-hud="feed"></div>
      <div class="h-card h-weapon">
        <div class="h-row"><span class="h-tag" data-hud="tag">AUTO</span><span class="h-gun" data-hud="weapon">Auto</span></div>
        <div class="h-mag"><b data-hud="mag">0</b><span>/ <span data-hud="reserve">0</span></span></div>
        <div class="h-reload"><i data-hud="reloadbar"></i></div>
        <div class="h-row"><span class="h-nade">NADE <b data-hud="nades">2</b></span><span class="h-label" data-hud="hint2"></span></div>
        <div class="h-slots" data-hud="slots">${GUN_ORDER.map((g, i) => `<div data-slot="${g}"><span>${i + 1}</span>${GUNS[g].name}<b>0</b></div>`).join('')}</div>
      </div>
      <div class="h-pill" data-hud="pill">● ALIVE</div>
      <div class="crosshair" data-hud="crosshair"><i></i><i></i><i></i><i></i></div>
      <div class="hitmarker" data-hud="hitmarker"><i></i><i></i><i></i><i></i></div>
      <div class="h-shield" data-hud="shield">SPAWN SHIELD <b>5.0</b></div>
      <div class="h-prompt" data-hud="prompt"></div>
      <div class="banner" data-hud="banner"><b></b><span></span></div>
      <div class="h-vignette" data-hud="vignette"></div>
      <div class="ai-debug" data-hud="ai"></div>
      <div class="hint" data-hud="hint">Click to play · WASD move · Shift sprint · C/Ctrl crouch (slide while sprinting) · Space jump / climb · Mouse aim · LMB fire · RMB sights · R reload · G grenade · 1/2/3 · Esc options</div>
    `;
    root.appendChild(this.el);
    this.q = (k) => this.el.querySelector(`[data-hud="${k}"]`);
    this.graph = this.q('graph').getContext('2d');
    this.hitTimer = 0;
    this.bannerTimer = 0;
    this.showPerf = true;
    this.showAI = false;
    this._acc = 1;
    this._feedKey = '';
    this._boardKey = '';
    this.touch = false;
  }

  hitMarker(kill = false) { this.hitTimer = 0.3; this.q('hitmarker').classList.toggle('kill', kill); }

  banner(text, secs = 2, sub = '', cls = '') {
    const b = this.q('banner');
    b.querySelector('b').textContent = text;
    b.querySelector('span').textContent = sub;
    b.className = `banner show ${cls}`;
    this.bannerTimer = secs;
  }

  setHint(visible) { this.q('hint').style.display = visible ? '' : 'none'; }

  update(dt, { perf, player, players, points, ai, ads, time, roundTime, prompt, hz = 144 }) {
    const a = player.ammo;
    this.q('tag').textContent = CLASS_TAG[player.weaponId];
    this.q('weapon').textContent = player.gun.name;
    this.q('mag').textContent = a.mag;
    this.q('reserve').textContent = a.reserve;
    this.q('reloadbar').style.width = a.isReloading ? `${(a.reloadProgress * 100).toFixed(0)}%` : '0%';
    this.q('nades').textContent = player.grenades;
    for (const el of this.q('slots').children) {
      const id = el.dataset.slot;
      el.classList.toggle('on', id === player.weaponId);
      el.querySelector('b').textContent = player.weapons[id].mag;
    }
    this.q('crosshair').style.opacity = player.alive && !player.mantle ? Math.max(0, 1 - ads * 2) * (player.sprinting ? 0.35 : 1) : 0;
    const spread = player.spreadRad() * 180 / Math.PI;
    this.q('crosshair').style.setProperty('--gap', `${6 + spread * 9}px`);
    this.hitTimer -= dt;
    this.q('hitmarker').style.opacity = this.hitTimer > 0 ? 1 : 0;
    this.bannerTimer -= dt;
    if (this.bannerTimer <= 0) this.q('banner').classList.remove('show');

    // shield / status / prompt
    const sh = player.shielded(time) ? player.shieldUntil - time : 0;
    const shEl = this.q('shield');
    shEl.style.display = sh > 0 ? '' : 'none';
    if (sh > 0) shEl.querySelector('b').textContent = sh.toFixed(1);
    const status = !player.alive ? 'OUT' : sh > 0 ? 'SHIELD' : 'ALIVE';
    this.q('status').textContent = status;
    this.q('status').className = `h-chip ${status.toLowerCase()}`;
    this.q('pill').textContent = `● ${status}`;
    this.q('pill').className = `h-pill ${status.toLowerCase()}`;
    this.q('vignette').style.opacity = player.alive ? 0 : 1;
    const pr = this.q('prompt');
    pr.textContent = prompt || '';
    pr.style.display = prompt ? '' : 'none';

    // scores
    this.q('r0').textContent = points.rounds[0];
    this.q('r1').textContent = points.rounds[1];
    this.q('round').textContent = `ROUND ${String(points.round).padStart(2, '0')}`;
    const t = Math.max(0, roundTime);
    this.q('timer').textContent = `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
    this.q('alive').textContent = `${players.filter((p) => p.alive).length} ACTIVE`;
    this.q('kills').textContent = player.stats.eliminations;
    this.q('deaths').textContent = player.stats.deaths;
    this.q('score').textContent = String(points.score[0]).padStart(4, '0');

    const boardKey = players.map((p) => `${p.alive}${p.stats.eliminations}${points.score[p.id]}${p.shielded(time) ? 's' : ''}`).join('|');
    if (boardKey !== this._boardKey) {
      this._boardKey = boardKey;
      this.q('board').innerHTML = players.map((p) => `<div class="${p.alive ? '' : 'out'}${p.id === 0 ? ' me' : ''}"><i style="background:${hex(p.color)}"></i><span>${esc(p.name)}</span><em>${p.alive ? (p.shielded(time) ? 'SHIELD' : '') : 'OUT'}</em><b>${p.stats.eliminations}</b><b>${points.score[p.id]}</b></div>`).join('');
    }
    const feedKey = points.feed.length ? `${points.feed.length}:${points.feed[points.feed.length - 1].t}` : '';
    if (feedKey !== this._feedKey) {
      this._feedKey = feedKey;
      const name = (id) => { const p = players[id]; return p ? `<span style="color:${hex(p.color)}">${esc(p.name)}</span>` : '?'; };
      this.q('feed').innerHTML = points.feed.slice(-5).map((f) => `<div>${name(f.shooter)} <em>${f.zone === 'grenade' ? '✹ NADE' : f.zone === 'head' ? '◎ HEAD' : '●'}</em> ${name(f.target)}</div>`).join('');
    }

    this._acc += dt;
    if (this._acc > 0.25) {
      this._acc = 0;
      const s = perf.stats();
      this.q('fps').textContent = s.fps.toFixed(0);
      this.q('ms').textContent = s.avgMs.toFixed(2);
      this.q('calls').textContent = s.drawCalls;
      this.q('tris').textContent = s.triangles >= 1000 ? `${(s.triangles / 1000).toFixed(1)}k` : s.triangles;
      this.q('p95').textContent = s.p95.toFixed(1);
      const b = budgetMs(hz);
      const over = s.p95 - b;
      const v = this.q('verdict');
      v.textContent = over <= b * 0.05 ? `${hz} HZ OK · ${(-over).toFixed(2)} MS HEADROOM` : `${hz} HZ OVER · +${over.toFixed(2)} MS`;
      v.className = `h-verdict ${over <= b * 0.05 ? 'ok' : 'over'}`;
      if (this.showAI && ai) this.q('ai').textContent = ai;
    }
    this.q('perf').style.display = this.showPerf ? '' : 'none';
    this.q('ai').style.display = this.showAI ? '' : 'none';
    if (this.showPerf) this.drawGraph(perf);
  }

  drawGraph(perf) {
    const g = this.graph, w = 240, h = 56;
    g.clearRect(0, 0, w, h);
    const s = perf.samples();
    const maxMs = 20;
    const y = (ms) => h - Math.min(ms / maxMs, 1) * h;
    const n = s.length;
    for (let i = 0; i < n; i++) {
      const v = s[i];
      g.fillStyle = v <= budgetMs(144) * 1.05 ? 'rgba(80,220,255,0.9)' : v <= budgetMs(60) ? 'rgba(255,200,70,0.9)' : 'rgba(255,80,90,0.95)';
      const x = (i / perf.size) * w;
      g.fillRect(x, y(v), Math.max(1, w / perf.size), h - y(v));
    }
    g.setLineDash([3, 3]);
    g.strokeStyle = 'rgba(120,255,170,0.9)';
    g.beginPath(); g.moveTo(0, y(budgetMs(144)) + 0.5); g.lineTo(w, y(budgetMs(144)) + 0.5); g.stroke();
    g.strokeStyle = 'rgba(255,200,70,0.6)';
    g.beginPath(); g.moveTo(0, y(budgetMs(60)) + 0.5); g.lineTo(w, y(budgetMs(60)) + 0.5); g.stroke();
    g.setLineDash([]);
    g.fillStyle = 'rgba(255,255,255,0.65)'; g.font = '9px ui-monospace, monospace';
    g.fillText('6.94 ms · 144 Hz', 4, y(budgetMs(144)) - 3);
  }
}
