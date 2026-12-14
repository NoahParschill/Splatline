import { CaseComms } from './CaseComms.js';
import { CATALOG, focus } from '../core/Undercover.js';

export class CaseView {
  constructor(game){
    this.game=game;
    const root=this.root=document.createElement('section');
    root.className='case-ui';root.hidden=true;
    root.innerHTML=`<button class="case-tag"><img alt=""><span><b></b><small></small></span></button>
      <div class="case-lead"></div><button class="case-check">I · INSPECT</button>
      <div class="case-target"></div><div class="case-file">
        <header><span>FIELD OFFICE</span><button aria-label="Close">×</button></header>
        <h2></h2><p></p><nav class="case-tabs"></nav><div class="case-items"></div><footer></footer></div>`;
    game.ui.append(root);
    this.comms=new CaseComms(game,root);
    this.page=0;
    this.previews=new Map();
    this.tag=root.querySelector('.case-tag');
    this.panel=root.querySelector('.case-file');
    this.check=root.querySelector('.case-check');
    this.tag.onclick=()=>this.toggle();
    this.panel.querySelector('header button').onclick=()=>this.toggle();
    this.check.onclick=()=>this.send(this.check.dataset.action);
    for(const ev of ['touchstart','mousedown','pointerdown'])root.addEventListener(ev,e=>e.stopPropagation());
    window.addEventListener('keydown',e=>{
      if(!this.active() || e.repeat)return;
      if(e.code==='KeyB'||(this.open&&e.code==='Escape'))this.toggle();
      else if(e.code==='KeyI')this.send('inspect');
      else if(e.code==='KeyT')this.send('call');
      else if(this.open&&['ArrowLeft','ArrowRight'].includes(e.code)){
        this.page=(this.page+(e.code==='ArrowRight'?1:3))%4;
      }
      else if(this.open&&/^Digit[123]$/.test(e.code))this.panel.querySelectorAll('.case-items button')[Number(e.key)-1]?.click();
      else return;
      e.stopImmediatePropagation();e.preventDefault();
    },true);
  }
  active(){const g=this.game;return g.sim?.mode==='undercover'&&!g.paused&&!g.startEl&&!g.options.visible;}
  toggle(){this.open=!this.open;this.panel.hidden=!this.open;}
  send(action){
    const {sim,me}=this.game;
    if(sim.net)sim.client.send({t:'case',action});
    else sim.caseGame.action(me,action);
    this.open=false;
  }
  update(){
    const g=this.game,{sim,me}=g;
    if(!this.active()){this.comms.stop();this.root.hidden=true;this.open=false;return;}
    const state=sim.caseState||sim.caseGame?.view(me);
    if(!state)return;
    const {role,credits,roles,used,report,note,winner}=state;
    const over=winner!==null;
    const round=sim.points.round;
    if(this.lastSim!==sim||round!==this.round||this.role!==role){
      this.comms.reset();this.page=0;
      this.open=false;this.lastSim=sim;this.round=round;this.role=role;this.key='';
    }
    this.comms.update(state,this.open||over);
    const name=id=>sim.players[id]?.name||'—';
    const list=Object.entries(roles).filter(([id,r])=>r==='traitor'&&Number(id)!==me.id).map(([id])=>name(id));
    const detective='Detective · '+name(state.detective);
    const objective=role==='traitor'?'Eliminate the other side before time runs out.':'Find the traitors or survive until time runs out.';
    const items=CATALOG[role]||[];
    const canBuy=me.alive&&!over&&items.length>0;
    if(canBuy&&!this.previews.has(role)){
      // Warm only this role's icons while the player is still moving.
      this.previews.set(role,items.map(([id])=>{
        const img=new Image();
        img.src='assets/undercover/'+id+'.png';
        img.decode().catch(()=>{});
        return img;
      }));
    }
    this.root.hidden=false;
    this.root.dataset.role=role;
    this.panel.hidden=!(this.open||over);
    const key=[this.page,!!state.locked,g.touch,role,credits,used.join(),winner,me.alive,detective,list.join(),report,note].join('|');
    if(this.key!==key){
      this.key=key;
      this.tag.querySelector('img').src='assets/undercover/'+({detective:'badge',traitor:'mask'}[role]||'watch')+'.png';
      this.tag.querySelector('b').textContent=role;
      this.tag.querySelector('small').textContent=(g.touch?'':'B · ')+(canBuy?'SHOP  /  '+credits+' CR':'CASE FILE');
      this.root.querySelector('.case-lead').textContent=detective+(list.length&&!over?(role==='traitor'?'  •  Ally · ':'  •  Confirmed · ')+list.join(', '):'');
      this.panel.querySelector('header span').textContent=over?'CASE CLOSED':canBuy?'SUPPLY OFFICE    /    '+credits+' CR':'CASE FILE';
      this.panel.querySelector('header button').hidden=over;
      this.panel.querySelector('h2').textContent=over?(winner?'Traitors win':'Innocents win'):role+(canBuy?' shop':'');
      this.panel.querySelector('p').textContent=over?Object.entries(roles).map(([id,r])=>name(id)+' · '+r).join('     /     '):objective+' '+detective;
      const row=this.panel.querySelector('.case-items');row.replaceChildren();
      const tabs=this.panel.querySelector('.case-tabs');
      tabs.hidden=!canBuy;
      tabs.replaceChildren();
      const names=role==='traitor'?['Kit','Deception','Disruption','Action']:['Kit','Evidence','Support','Action'];
      if(canBuy)names.forEach((name,index)=>{
        const btn=document.createElement('button');
        btn.textContent=name;
        btn.setAttribute('aria-pressed',String(index===this.page));
        btn.onclick=()=>{this.page=index;};
        tabs.append(btn);
      });
      if(canBuy)items.slice(this.page*3,this.page*3+3).forEach(([id,label,cost,desc],i)=>{
        const btn=document.createElement('button');
        btn.innerHTML='<img src="assets/undercover/'+id+'.png" alt=""><b>'+(g.touch?'':(i+1)+' · ')+label+'</b><small>'+desc+'</small><em>'+(used.includes(id)?'SOLD':cost+' CR')+'</em>';
        btn.disabled=!!state.locked||used.includes(id)||credits<cost;
        btn.onclick=()=>this.send(id);row.append(btn);
      });
      this.panel.querySelector('footer').textContent=over?'Next case starts shortly':(g.touch?'Tap':'Press I')+' near a fallen player to reveal their role. '+(g.touch?'Tap SUSPECT':'Press T')+' to report a suspect.'+(canBuy&&!g.touch?'  ← → tabs · 1–3 buy.':'')+(role==='traitor'?'':'  Friendly elimination costs 8 s. A second ends your round.');
    }
    const body=me.alive&&!over&&(focus(sim,me,true,{has:id=>roles[id]!=null})||focus(sim,me,true));
    const aim=me.alive&&!over&&focus(sim,me);
    const inspect=body&&!roles[body.id];
    this.check.hidden=this.open||(!inspect&&!aim);
    this.check.dataset.action=inspect?'inspect':'call';
    this.check.textContent=inspect?(g.touch?'INSPECT':'I · INSPECT'):(g.touch?'SUSPECT':'T · SUSPECT');
    const label=aim?aim.name+'  /  '+(roles[aim.id]||'unknown'):'';
    const text=note||(report.includes(' suspects ')?report:'')||label||(body&&roles[body.id]?body.name+' · '+roles[body.id]:report);
    const target=this.root.querySelector('.case-target');
    if(target.textContent!==text)target.textContent=text;
    target.hidden=!text||this.open||over;
  }
}
