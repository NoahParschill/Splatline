// DOM HUD: team score bar + round timer, player card with scoreboard, perf card (FPS, frame-time
// graph with the 144 Hz budget line, draw calls, triangles, verdict), kill feed, weapon card
// (magazine/reserve, reload, grenades, slots), crosshair, hit marker, banners, prompts, shield.
import { budgetMs } from '../perf/FrameBudget.js';
import { GUNS, GUN_ORDER } from '../weapon/Guns.js';
import { NADES } from '../weapon/Grenades.js';
import { WAND_NAMES, WAND_TAGS } from '../weapon/WandModels.js';
import { STYLE_NAMES, STYLE_TAGS } from '../weapon/SciFiModels.js';

// grenade kinds: label, icon, wheel position (see Input.WHEEL: up, right, down, left)
export const NADE_UI = {
  splat: { name: 'SPLAT', icon: '\u2739', pos: 'up' },
  flash: { name: 'FLASH', icon: '\u2726', pos: 'right' },
  smoke: { name: 'SMOKE', icon: '\u2601', pos: 'down' },
  freeze: { name: 'FREEZE', icon: '\u2744', pos: 'left' },
};
const WHEEL_ORDER = ['splat', 'flash', 'smoke', 'freeze'];   // index = wheel direction

// power-up chips: label and colour
export const POWER_UI = {
  jetpack: { name: 'JETPACK', color: '#ffb347' }, broom: { name: 'BROOM', color: '#ffb347' },
  shield: { name: 'SHIELD', color: '#7ee0ff' },
  rapid: { name: 'RAPID FIRE', color: '#ff7ae0' }, armor: { name: 'ARMOR', color: '#7ec8ff' }, supply: { name: 'SUPPLY', color: '#ffe07a' },
};
const CLASS_TAG = { spring: 'SNIPER', pump: 'PUMP', auto: 'AUTO' };
const hex = (c) => `#${c.toString(16).padStart(6, '0')}`;
const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

export class HUD {
  constructor(root) {
    this.root = root;
    this.el = document.createElement('div');
    this.el.className = 'hud';
    this.el.innerHTML = `
      <div class="h-room" data-hud="room"></div>
      <div class="h-top">
        <div class="h-team t0"><span class="h-label" data-hud="l0">ALPHA</span><b data-hud="r0">0</b></div>
        <div class="h-clock"><span class="h-label" data-hud="round">ROUND 01</span><b data-hud="timer">00:00</b><span class="h-sub" data-hud="alive">2 ACTIVE</span></div>
        <div class="h-team t1"><b data-hud="r1">0</b><span class="h-label" data-hud="l1">BRAVO</span></div>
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
        <div class="h-row"><span class="h-nade"><i data-hud="nadeicon">\u2739</i> <span data-hud="nadename">SPLAT</span> <b data-hud="nades">2</b></span><span class="h-label" data-hud="hint2"></span></div>
        <div class="h-nadekinds" data-hud="nadekinds">${NADES.map((k) => `<span data-nade="${k}">${NADE_UI[k].icon}<b>2</b></span>`).join('')}</div>
        <div class="h-slots" data-hud="slots">${GUN_ORDER.map((g, i) => `<div data-slot="${g}"><span>${i + 1}</span>${GUNS[g].name}<b>0</b></div>`).join('')}</div>
      </div>
      <div class="h-pill" data-hud="pill">● ALIVE</div>
      <div class="h-marks" data-hud="marks"></div>
      <div class="h-powers" data-hud="powers"></div>
      <div class="h-vitals" data-hud="vitals"><div class="num"><span>HP <b data-hud="hp">100</b></span><span data-hud="armor"></span></div><div class="bar"><i data-hud="hpbar"></i><em data-hud="armorbar"></em></div></div>
      <div class="h-fpsc" data-hud="fpsc"></div>
      <div class="crosshair" data-hud="crosshair"><i></i><i></i><i></i><i></i></div>
      <div class="h-dmg" data-hud="dmg"></div>
      <div class="hitmarker" data-hud="hitmarker"><i></i><i></i><i></i><i></i></div>
      <div class="h-shield" data-hud="shield">SPAWN SHIELD <b>5.0</b></div>
      <div class="h-prompt" data-hud="prompt"></div>
      <div class="banner" data-hud="banner"><b></b><span></span></div>
      <div class="h-vignette" data-hud="vignette"></div>
      <div class="h-smoke" data-hud="smoke"></div>
      <div class="h-frost" data-hud="frost"></div>
      <div class="h-flash" data-hud="flash"></div>
      <div class="h-wheel" data-hud="wheel">${WHEEL_ORDER.map((k, i) => `<div class="w-${NADE_UI[k].pos}" data-wheel="${i}"><i>${NADE_UI[k].icon}</i><span>${NADE_UI[k].name}</span><b data-wcount="${k}">2</b></div>`).join('')}<em data-hud="wheeldot"></em></div>
      <div class="ai-debug" data-hud="ai"></div>
      <div class="hint" data-hud="hint">Click to play · WASD move · Shift sprint · C/Ctrl crouch (slide while sprinting) · Space jump / climb (hold: jetpack) · Q/E lean · Mouse aim · LMB fire · RMB sights · R reload · G grenade (hold G + mouse: choose) · 1/2/3 · X next weapon · F weapon light · H head lamp · L laser · J other hand · Esc options &amp; keys</div>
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

  // 'coop' shows team rounds; 'ffa' shows your kills vs the leader's (first to N).
  setMode(mode, roomCode = null) {
    this.mode = mode;
    this.q('feed').hidden = mode==='undercover';
    this.q('l0').textContent = mode === 'ffa' ? 'YOU' : mode==='undercover'?'CIVILS':'ALPHA';
    this.q('l1').textContent = mode === 'ffa' ? 'LEADER' : mode==='undercover'?'TRAITORS':'BRAVO';
    const room = this.q('room');
    room.textContent = roomCode ? `GAME ${roomCode}` : '';
    room.style.display = roomCode ? '' : 'none';
    this._netText = '';
    this._boardKey = ''; this._feedKey = '';
  }

  // Online: room code plus the measured round trip to the server.
  setNetInfo(roomCode, rttMs) {
    const text = `GAME ${roomCode}${rttMs > 0 ? ` · ${Math.round(rttMs)} MS` : ''}`;
    if (text === this._netText) return;
    this._netText = text;
    this.q('room').textContent = text;
  }

  // Weapon names: paint markers, or the wands of the wizard map.
  setWeaponStyle(style) {
    this.weaponStyle = style;
    for (const el of this.q('slots').children) {
      const id = el.dataset.slot;
      el.childNodes[1].textContent = (style === 'wand' ? WAND_NAMES : STYLE_NAMES[style] || {})[id] || GUNS[id].name;
    }
  }

  hitMarker(kill = false) { this.hitTimer = 0.3; this.q('hitmarker').classList.toggle('kill', kill); }

  banner(text, secs = 2, sub = '', cls = '') {
    const b = this.q('banner');
    b.querySelector('b').textContent = text;
    b.querySelector('span').textContent = sub;
    b.className = `banner show ${cls}`;
    this.bannerTimer = secs;
  }

  // Red arc around the crosshair pointing at where paint came from. angle: radians, 0 = straight
  // ahead, positive = to the right. strong = it hit you.
  direction(angle, strong = false) {
    const box = this.q('dmg');
    while (box.children.length >= 4) box.firstChild.remove();
    const el = document.createElement('i');
    el.style.setProperty('--a', `${angle}rad`);
    if (strong) el.className = 'strong';
    box.appendChild(el);
    this.dmgCount = (this.dmgCount || 0) + 1;
    this.lastDir = angle;
    setTimeout(() => el.remove(), strong ? 2400 : 1300);
  }

  // Grenade card, wheel and the grenade effects on the screen.
  updateNades(player, wheel, fx) {
    const ui = NADE_UI[player.nadeType] || NADE_UI.splat;
    const key = `${player.nadeType}|${NADES.map((k) => player.nades[k]).join(',')}`;
    if (key !== this._nadeKey) {
      this._nadeKey = key;
      this.q('nadeicon').textContent = ui.icon;
      this.q('nadename').textContent = ui.name;
      for (const el of this.q('nadekinds').children) {
        const k = el.dataset.nade;
        el.classList.toggle('on', k === player.nadeType);
        el.classList.toggle('empty', player.nades[k] <= 0);
        el.querySelector('b').textContent = player.nades[k];
      }
      for (const k of NADES) this.el.querySelector(`[data-wcount="${k}"]`).textContent = player.nades[k];
    }
    const w = this.q('wheel');
    const open = !!(wheel && wheel.open);
    w.classList.toggle('show', open);
    if (open) {
      const sel = wheel.dir >= 0 ? String(wheel.dir) : (WHEEL_ORDER.indexOf(player.nadeType) + '|cur');
      if (sel !== this._wheelSel) {
        this._wheelSel = sel;
        for (const el of w.querySelectorAll('[data-wheel]')) {
          const i = +el.dataset.wheel;
          el.classList.toggle('sel', i === wheel.dir);
          el.classList.toggle('cur', WHEEL_ORDER[i] === player.nadeType);
          el.classList.toggle('empty', player.nades[WHEEL_ORDER[i]] <= 0);
        }
      }
      this.q('wheeldot').style.transform = `translate(${wheel.x * 0.55}px, ${wheel.y * 0.55}px)`;
    } else this._wheelSel = null;
    const f = fx || { blind: 0, frost: 0, smoke: 0 };
    this.q('flash').style.opacity = Math.min(1, f.blind * 1.15).toFixed(3);
    this.q('frost').style.opacity = f.frost.toFixed(3);
    this.q('smoke').style.opacity = (f.smoke * 0.94).toFixed(3);
  }

  setHint(visible) { this.q('hint').style.display = visible ? '' : 'none'; }

  // HP / armour bar (100 HP mode or while armoured), active power-ups, revive markers, FPS counter.
  updateExtras(player, time, { hitMode, marks = [], fpsCounter = false, perf = null, dt = 0 }) {
    const showHp = player.alive && (hitMode === 'hp' || player.armor > 0);
    const v = this.q('vitals');
    v.style.display = showHp ? 'block' : 'none';
    if (showHp) {
      const hp = Math.max(0, Math.round(player.hp));
      this.q('hp').textContent = hitMode === 'hp' ? hp : '1 HIT';
      const bar = this.q('hpbar');
      bar.style.width = `${hitMode === 'hp' ? hp : 100}%`;
      bar.classList.toggle('low', hitMode === 'hp' && hp < 35);
      this.q('armor').textContent = player.armor > 0 ? `ARMOR ${hitMode === 'hp' ? Math.round(player.armor) : '✓'}` : '';
      this.q('armorbar').style.width = `${hitMode === 'hp' ? Math.min(100, player.armor * 2) : player.armor > 0 ? 100 : 0}%`;
    }
    const pw = [];
    if (player.alive) for (const k of ['jetpack', 'rapid'])   // the shield has its own badge (below)
      if (player.power[k] > time) pw.push([k === 'jetpack' && this.weaponStyle === 'wand' ? 'broom' : k, player.power[k] - time]);
    const key = this.itemTheme?.id + pw.map(([k, t]) => `${k}${t.toFixed(0)}`).join('|');
    if (key !== this._powKey) {
      this._powKey = key;
      this.q('powers').innerHTML = pw.map(([k, t]) => `<span style="--pc:${POWER_UI[k].color}">${this.itemTheme?.[k] ?? POWER_UI[k].name}<b>${Math.ceil(t)}</b></span>`).join('');
    }
    const mk = this.q('marks');
    while (mk.children.length < marks.length) mk.appendChild(document.createElement('div'));
    while (mk.children.length > marks.length) mk.lastChild.remove();
    marks.forEach((m, i) => {
      const el = mk.children[i];
      el.style.left = `${m.x}px`; el.style.top = `${m.y}px`;
      el.className = m.cls || '';
      const html = `${m.text}${m.progress >= 0 ? `<i><b style="width:${Math.round(m.progress * 100)}%"></b></i>` : ''}`;
      if (el._h !== html) { el._h = html; el.innerHTML = html; }
    });
    const fc = this.q('fpsc');
    fc.style.display = fpsCounter ? 'block' : 'none';
    this._fpsAcc = (this._fpsAcc || 0) + dt;
    if (fpsCounter && perf && this._fpsAcc > 0.25) { this._fpsAcc = 0; fc.textContent = `${perf.stats().fps.toFixed(0)} FPS`; }
  }

  update(dt, { perf, player, players, points, ai, ads, time, roundTime, prompt, hz = 144, wheel = null, fx = null }) {
    const a = player.ammo;
    const st = this.weaponStyle, wand = st === 'wand';
    this.q('tag').textContent = (wand ? WAND_TAGS : STYLE_TAGS[st] || CLASS_TAG)[player.weaponId];
    this.q('weapon').textContent = (wand ? WAND_NAMES : STYLE_NAMES[st] || {})[player.weaponId] || player.gun.name;
    const melee = !!player.gun.melee;
    this.q('mag').textContent = melee ? (player.blocking ? 'BLOCK' : '\u221e') : a.mag;
    this.q('reserve').textContent = a.reserve;
    this.q('reserve').parentElement.style.visibility = melee ? 'hidden' : '';
    this.q('reloadbar').style.width = a.isReloading ? `${(a.reloadProgress * 100).toFixed(0)}%` : '0%';
    this.q('nades').textContent = player.grenades;
    this.updateNades(player, wheel, fx);
    for (const el of this.q('slots').children) {
      const id = el.dataset.slot;
      el.classList.toggle('on', id === player.weaponId);
      el.querySelector('b').textContent = player.gunFor?.(id).melee ? '\u221e' : player.weapons[id].mag;
    }
    this.q('crosshair').style.opacity = player.alive && !player.mantle ? Math.max(0, 1 - ads * 2) * (player.sprinting ? 0.35 : 1) : 0;
    const spread = player.spreadRad() * 180 / Math.PI;
    this.q('crosshair').style.setProperty('--gap', `${6 + spread * 9}px`);
    this.hitTimer -= dt;
    this.q('hitmarker').style.opacity = this.hitTimer > 0 ? 1 : 0;
    this.bannerTimer -= dt;
    if (this.bannerTimer <= 0) this.q('banner').classList.remove('show');

    // shield / status / prompt
    // the spawn protection ends with the first own shot; the shield power-up does not
    const spawnSh = player.alive && player.shieldUntil > time && player.shieldUntil >= player.power.shield;
    const sh = !player.alive ? 0 : spawnSh ? player.shieldUntil - time : Math.max(0, player.power.shield - time);
    const shEl = this.q('shield');
    shEl.style.display = sh > 0 ? '' : 'none';
    if (sh > 0) {
      const label = spawnSh ? 'SPAWN SHIELD · ENDS WHEN YOU SHOOT' : this.itemTheme?.shield ?? 'SHIELD';
      if (shEl.firstChild.textContent !== `${label} `) shEl.firstChild.textContent = `${label} `;
      shEl.querySelector('b').textContent = sh.toFixed(1);
    }
    const status = !player.alive ? (player.downed ? 'DOWNED' : 'OUT') : player.shielded(time) ? 'SHIELD' : 'ALIVE';
    this.q('status').textContent = status;
    this.q('status').className = `h-chip ${status.toLowerCase()}`;
    this.q('pill').textContent = `● ${status}`;
    this.q('pill').className = `h-pill ${status.toLowerCase()}`;
    this.q('vignette').style.opacity = player.alive ? 0 : 1;
    const pr = this.q('prompt');
    pr.textContent = prompt || '';
    pr.style.display = prompt ? '' : 'none';

    // scores
    const ffa = this.mode === 'ffa';
    const me = player.id;
    if (ffa) {
      let lead = -1;
      for (const p of players) if (p && !p.left && (lead < 0 || points.kills[p.id] > points.kills[lead])) lead = p.id;
      this.q('r0').textContent = points.kills[me] ?? 0;
      this.q('r1').textContent = lead >= 0 ? points.kills[lead] : 0;
      this.q('round').textContent = `FIRST TO ${points.target}`;
    } else {
      // co-op: ALPHA is always your team
      this.q('r0').textContent = points.rounds[this.mode==='undercover'?0:player.team] ?? 0;
      this.q('r1').textContent = points.rounds[this.mode==='undercover'?1:1-player.team] ?? 0;
      this.q('round').textContent = `ROUND ${String(points.round).padStart(2, '0')}`;
    }
    const t = Math.max(0, roundTime);
    this.q('timer').textContent = `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
    const live = players.filter((p) => p && !p.left);
    this.q('alive').textContent = ffa ? `${live.length} PLAYERS` : `${live.filter((p) => p.alive).length} ACTIVE`;
    this.q('kills').textContent = player.stats.eliminations;
    this.q('deaths').textContent = player.stats.deaths;
    this.q('score').textContent = ffa ? `${points.kills[me] ?? 0}/${points.target}` : String(points.score[me] ?? 0).padStart(4, '0');

    const boardKey = live.map((p) => `${p.id}${p.alive}${p.downed}${p.joining}${p.stats.eliminations}${points.score[p.id]}${points.kills[p.id]}${p.shielded(time) ? 's' : ''}`).join('|');
    if (boardKey !== this._boardKey) {
      this._boardKey = boardKey;
      // free for all by kills; in team mode each team together (bot teammates come after the enemy bots in the list)
      const rows = [...live].sort(ffa ? (a, b) => (points.kills[b.id] ?? 0) - (points.kills[a.id] ?? 0) : (a, b) => a.team - b.team);
      this.q('board').innerHTML = rows.map((p) => {
        const st = p.joining ? 'NEXT' : p.alive ? (p.shielded(time) ? 'SHIELD' : '') : p.downed ? 'DOWN' : 'OUT';
        const tag = p.human && p.id !== me ? ' ●' : '';
        return `<div class="${p.alive ? '' : 'out'}${p.id === me ? ' me' : ''}"><i style="background:${hex(p.color)}"></i><span>${esc(p.name)}${tag}</span><em>${st}</em><b>${this.mode==='undercover'?'—':ffa ? points.kills[p.id] ?? 0 : p.stats.eliminations}</b><b>${this.mode==='undercover'?'—':ffa ? p.stats.deaths : points.score[p.id] ?? 0}</b></div>`;
      }).join('');
    }
    const feedKey = points.feed.length ? `${points.feed.length}:${points.feed[points.feed.length - 1].t}` : '';
    if (feedKey !== this._feedKey) {
      this._feedKey = feedKey;
      const name = (id) => { const p = players[id]; return p ? `<span style="color:${hex(p.color)}">${esc(p.name)}</span>` : '?'; };
      this.q('feed').innerHTML = points.feed.slice(-5).map((f) => `<div>${name(f.shooter)} <em>${f.zone === 'grenade' ? '✹ NADE' : f.zone === 'head' ? '◎ HEAD' : f.zone === 'trap' ? '☠ TRAP' : '●'}</em> ${name(f.target)}</div>`).join('');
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
