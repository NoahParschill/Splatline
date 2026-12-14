// Touch UI for phones: floating move joystick (left half), drag-to-look (right half) and buttons.
// The fire button doubles as a look stick: while held, dragging the same finger turns the camera
// and firing continues for the whole drag, even outside the button bounds.
// Move stick: full push forward sprints; a quick swipe down out of a forward push slides. The stick
// stays where it is; after the slide the run continues forward while the thumb rests low (the
// knob shows "forward"), until the thumb goes back up (normal control, ready for the next
// slide), moves far sideways, or lifts. That leaves the right thumb free to hold FIRE through the
// whole sprint -> slide -> shoot sequence.

import { WHEEL_OPEN } from './Input.js';

const FLICK_MS = 240;      // leaving forward -> down within this time counts as a slide swipe
const FLICK_DOWN = -0.35;  // stick y that completes the swipe

export function isTouchDevice() {
  if (typeof window === 'undefined') return false;
  const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  return coarse || 'ontouchstart' in window || navigator.maxTouchPoints > 0;
}

const BUTTONS = [
  { id: 'fire', label: 'FIRE', cls: 'tc-fire', hold: true },
  { id: 'aim', label: 'Aim', cls: 'tc-aim', path:'M12 1v6m0 10v6M1 12h6m10 0h6M12 4a8 8 0 1 1 0 16 8 8 0 1 1 0-16M11 12h2' },
  { id: 'reload', label: 'Reload', cls: 'tc-reload', path:'M20 10a8 8 0 1 0 0 5M20 4v6h-6' },
  { id: 'nextWeapon', label: 'Swap', cls: 'tc-weapon', path:'M3 7h17l-4-4M21 17H4l4 4' },
  { id: 'grenade', label: 'Grenade', cls: 'tc-grenade', path:'M9 7h6l4 6v5l-3 3H8l-3-3v-5l4-6ZM9 7V3h6v4m0-4h3l3 5M8 13h8m-8 4h8' },
  { id: 'lights', label: 'Lights', cls: 'tc-lights', path:'M3 9h6l5-3v12l-5-3H3zM18 7l3-2m-3 7h5m-5 5 3 2' },
  { id: 'crouch', label: 'Crouch', cls: 'tc-crouch', toggle:true, path:'M14 4a2 2 0 1 1 4 0 2 2 0 0 1-4 0M14 8l-6 6 8 1-5 6m-3-7-2 6H2m10-10 4 2h5' },
];
const lightActions=['head','laser','allLights','flash'];
const lightDirections=['up','right','down','left'];
function button(b) {
  const icon=b.path?'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="'+b.path+'"/></svg>':'';
  return '<button class="tc-btn '+b.cls+'" data-act="'+b.id+'" aria-label="'+b.label+'">'+icon+b.label+'</button>';
}
export const TOUCH_BUTTONS = BUTTONS.map((b) => b.id);

export class TouchControls {
  constructor(input, root) {
    this.input = input;
    this.root = root;
    this.layoutScale = 1;
    this.aimToggled = false;
    this.crouchToggled = false;
    this.move = null;   // { id, ox, oy }
    this.looks = new Map(); // touch id -> { x, y, fire }
    this.radius = 60;
    this.el = document.createElement('div');
    this.el.className = 'touch-ui';
    this.el.innerHTML = `
      <div class="tc-zone tc-left"></div>
      <div class="tc-zone tc-right"></div>
      <div class="tc-edge" aria-label="Swipe up to jump"><span>⌃<br>⌃</span><b>JUMP</b></div>
      <div class="tc-stick"><div class="tc-knob"></div></div>
      ${BUTTONS.map(button).join('')}
      <div class="h-wheel tc-gear">${['HEAD LAMP','LASER','ALL','LIGHT'].map((name,i)=>'<div class="w-'+lightDirections[i]+'"><i>'+['◉','⊙','✦','☀'][i]+'</i>'+name+'<b></b></div>').join('')}<em></em></div>
    `;
    root.appendChild(this.el);
    this.stick = this.el.querySelector('.tc-stick');
    this.knob = this.el.querySelector('.tc-knob');
    this._bind();
    this.indicator=this.el.querySelector('.tc-gear');
    this.edge=this.el.querySelector('.tc-edge');
    window.addEventListener('blur',()=>this.reset());
    document.addEventListener('visibilitychange',()=>{if(document.hidden)this.reset();});
  }

  reset(){
    this.move=this.edgeSwipe=this.aimSwipe=this.radial=null;
    this.looks.clear();this.stick.style.display='none';
    this.stick.classList.remove('sprint','slide');
    this.input.setTouchMove(0,0);this.input.touchSprint=false;
    if(this.input.wheel?.touch)this.input.wheel=null;
    this.aimToggled=this.crouchToggled=false;
    this.input.touchHeld.clear();
    this.indicator.classList.remove('show');
    this.el.querySelectorAll('.active').forEach(b=>b.classList.remove('active'));
  }

  setVisible(v) { this.el.style.display = v ? '' : 'none'; }
  updateGear(gear){
    const w=this.radial;
    if(!w || w.act!=='lights') return;
    this.indicator.classList.toggle('show',performance.now()-w.t0>=WHEEL_OPEN);
    const dir=this.input.wheelDir(w);
    lightActions.forEach((act,i)=>{
      const el=this.indicator.children[i];
      const on=act==='allLights'?gear.head&&gear.flash&&gear.laser:gear[act];
      el.classList.toggle('sel',i===dir);
      el.classList.toggle('cur',on);
      el.querySelector('b').textContent=on?'ON':'OFF';
    });
    this.indicator.lastElementChild.style.transform='translate('+w.x*.55+'px,'+w.y*.55+'px)';
  }
  setScale(s) { this.layoutScale = s; this.el.style.setProperty('--tc-scale', s); }

  _bind() {
    const opt = { passive: false };
    const left = this.el.querySelector('.tc-left');
    const right = this.el.querySelector('.tc-right');

    left.addEventListener('touchstart', (e) => {
      e.preventDefault();
      for (const t of e.changedTouches) {
        if (this.move) continue;
        this.move = { id: t.identifier, ox: t.clientX, oy: t.clientY };
        this.stick.style.display = 'block';
        this.stick.style.left = `${t.clientX}px`;
        this.stick.style.top = `${t.clientY}px`;
        this.knob.style.transform = 'translate(-50%,-50%)';
      }
    }, opt);

    right.addEventListener('touchstart', (e) => {
      e.preventDefault();
      for (const t of e.changedTouches) this.looks.set(t.identifier, { x: t.clientX, y: t.clientY, fire: false });
    }, opt);

    this.el.querySelector('.tc-edge').addEventListener('touchstart',e=>{
      e.preventDefault();
      const t=e.changedTouches[0];
      if(!this.edgeSwipe)this.edgeSwipe={id:t.identifier,x:t.clientX,y:t.clientY};
    },opt);
    for(const btn of this.el.querySelectorAll('.tc-btn')){
      const act=btn.dataset.act;
      btn.addEventListener('touchstart',e=>{
        e.preventDefault();e.stopPropagation();
        const t=e.changedTouches[0],id=t.identifier;
        if(act==='fire'){
          this.looks.set(id,{x:t.clientX,y:t.clientY,fire:true});
          this.input.setTouchHeld('fire',true);
        }else if(act==='grenade'||act==='lights'){
          if(this.radial || this.input.wheel)return;
          this.radial={act,id,btn,t0:performance.now(),ox:t.clientX,oy:t.clientY,x:0,y:0,touch:true};
          if(act==='grenade')this.input.wheel=this.radial;
        }else if(act==='aim'){
          if(this.aimSwipe)return;
          this.aimSwipe={id,x:t.clientX,btn};
        }else if(act==='crouch'){
          this.crouchToggled=!this.crouchToggled;
          this.input.setTouchHeld(act,this.crouchToggled);
          btn.classList.toggle('active',this.crouchToggled);
          return;
        }else{
          this.input.tap(act);
          setTimeout(()=>btn.classList.remove('active'),120);
        }
        btn.classList.add('active');
      },opt);
    }

    const onMove = (e) => {
      let handled = false;
      for (const t of e.changedTouches) {
        const swipe=this.edgeSwipe,aim=this.aimSwipe,w=this.radial;
        if(t.identifier===swipe?.id){
          const rise=swipe.y-t.clientY;
          if(!swipe.jumped && rise>27 && rise>Math.abs(swipe.x-t.clientX)){
            swipe.jumped=true;this.input.setTouchHeld('jump',true);this.edge.classList.add('active');
          }
          handled=true;continue;
        }
        if(t.identifier===aim?.id){
          const dx=t.clientX-aim.x;
          if(Math.abs(dx)>25){
            aim.dragged=true;
            this.input.setTouchHeld('aim',true);
            this.input.setTouchHeld('leanL',dx<0);
            this.input.setTouchHeld('leanR',dx>0);
          }
          handled=true;continue;
        }
        if(t.identifier===w?.id){
          const dx=t.clientX-w.ox,dy=t.clientY-w.oy;
          const k=Math.min(1.35,90/Math.max(1,Math.hypot(dx,dy)));
          w.x=dx*k;w.y=dy*k;
          handled=true;continue;
        }
        if (this.move && t.identifier === this.move.id) {
          let dx = t.clientX - this.move.ox, dy = t.clientY - this.move.oy;
          const r = this.radius * this.layoutScale;
          const len = Math.hypot(dx, dy);
          if (len > r) { dx *= r / len; dy *= r / len; }
          const dead = 0.12;
          let x = dx / r, y = -dy / r;
          const m = Math.hypot(x, y);
          if (m < dead) { x = 0; y = 0; } else { const k = (m - dead) / (1 - dead) / m; x *= k; y *= k; }
          const now = e.timeStamp || performance.now();
          const mv = this.move;
          // after a slide: keep running forward until the thumb comes back up or goes sideways
          if (mv.latch && (y > 0.6 || Math.abs(x) > 0.8)) mv.latch = false;
          if (mv.latch) {
            this.knob.style.transform = `translate(-50%, calc(-50% - ${r}px))`;
            this.input.touchSprint = true;    // the Actor drops the sprint by itself while firing
            this.input.setTouchMove(0, 1);
            this.stick.classList.add('sprint');
            handled = true;
            continue;
          }
          this.knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
          // the swipe window starts when the thumb leaves the forward zone (a thumb held still
          // sends no events, so the time of the last forward event says nothing)
          if (y > 0.6) { mv.inFwd = true; mv.fwd = { x, y, sprint: m > 0.95 && y > 0.7 }; }
          else if (mv.inFwd) { mv.inFwd = false; mv.leftAt = now; }
          if (mv.fwd && !mv.inFwd && now - mv.leftAt < FLICK_MS) {
            if (y < FLICK_DOWN) {
              // swipe down out of a forward push: slide, then keep running forward
              this.input.tap('slide');
              this.slides = (this.slides || 0) + 1;
              this.knob.style.transform = `translate(-50%, calc(-50% - ${r}px))`;
              this.stick.classList.add('slide');
              setTimeout(() => this.stick.classList.remove('slide'), 350);
              mv.fwd = null;
              mv.latch = true;
              this.input.touchSprint = true;   // the slide starts out of the sprint
              this.input.setTouchMove(0, 1);
              handled = true;
              continue;
            }
            // while a swipe may be in progress the last forward input is held, so the downward
            // motion of the thumb does not brake the run before the slide starts
            x = mv.fwd.x; y = mv.fwd.y;
            this.input.touchSprint = mv.fwd.sprint;
          } else {
            this.input.touchSprint = m > 0.95 && y > 0.7;   // pushed fully forward -> auto-sprint
          }
          this.input.setTouchMove(x, y);
          this.stick.classList.toggle('sprint', this.input.touchSprint);
          handled = true;
        }
        const l = this.looks.get(t.identifier);
        if (l) {
          const s = this.input.touchSensitivity;
          this.input.addLook((t.clientX - l.x) * s, (t.clientY - l.y) * s);
          l.x = t.clientX; l.y = t.clientY;
          handled = true;
        }
      }
      if (handled) e.preventDefault();
    };

    const onEnd = (e) => {
      const canceled=e.type==='touchcancel';
      for (const t of e.changedTouches) {
        const w=this.radial,aim=this.aimSwipe;
        if(t.identifier===this.edgeSwipe?.id){
          this.input.setTouchHeld('jump',false);
          this.edge.classList.remove('active');this.edgeSwipe=null;
        }
        if(t.identifier===aim?.id){
          if(!aim.dragged&&!canceled)this.aimToggled=!this.aimToggled;
          for(const action of ['leanL','leanR'])this.input.setTouchHeld(action,false);
          this.input.setTouchHeld('aim',this.aimToggled);
          aim.btn.classList.toggle('active',this.aimToggled);
          this.aimSwipe=null;
        }
        if(t.identifier===w?.id){
          if(w.act==='grenade'){
            if(canceled)this.input.wheel=null;
            else this.input.wheelUp();
          }else if(!canceled){
            const dir=this.input.wheelDir(w);
            if(dir>=0)this.input.tap(lightActions[dir]);
            else if(performance.now()-w.t0<WHEEL_OPEN)this.input.tap('flash');
          }
          this.radial=null;
          this.indicator.classList.remove('show');w.btn.classList.remove('active');
        }
        if (this.move && t.identifier === this.move.id) {
          this.move = null;
          this.stick.style.display = 'none';
          this.input.setTouchMove(0, 0);
          this.input.touchSprint = false;
        }
        const l = this.looks.get(t.identifier);
        if (l) {
          this.looks.delete(t.identifier);
          if (l.fire) {
            if ([...this.looks.values()].some(q=>q.fire)) continue;
            this.input.setTouchHeld('fire', false);
            this.el.querySelector('.tc-fire').classList.remove('active');
          }
        }
      }
    };

    // Listen on the whole document so a finger that leaves its control keeps working.
    document.addEventListener('touchmove', onMove, opt);
    document.addEventListener('touchend', onEnd, opt);
    document.addEventListener('touchcancel', onEnd, opt);
  }
}
