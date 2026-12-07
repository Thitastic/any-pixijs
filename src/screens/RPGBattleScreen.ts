import {Container,Graphics,Text,Sprite,Assets,Ticker,Rectangle} from 'pixi.js';
import {SamAsset} from '../lib/sam';
import type {SamCharacter} from '../lib/sam';
import {resolveCharacterAnimation} from '../game/characterAnimations';
import type {CharacterAnimationAction} from '../game/characterAnimations';
import {characterAssets,extraAnimationAssets} from '../game/models';
import type {GameData,SkillData,Stat} from '../game/models';
import {BattleEngine} from '../game/battle/BattleEngine';
import type {Unit,Choice,BattleEvent,Status} from '../game/battle/BattleEngine';
import {battleRoster} from '../game/battle/roster';

const W=1920,H=1080;
const COLORS={physical:0xff6267,magical:0xc38aff,heal:0x67ef9d,info:0xffdf9a};
const TARGET_LABELS:Record<string,string>={self:'Bản thân',one_ally:'1 đồng minh',self_or_ally:'Bản thân hoặc 1 đồng minh',all_allies:'Toàn bộ đồng minh',enemy:'1 kẻ địch',all_enemies:'Toàn bộ kẻ địch'};
interface View {root:Container; visual:Container; actor?:SamCharacter; bar:Graphics; label:Text; mark:Graphics; x:number;y:number}
const txt=(text:string,size=24,fill=0xe8efff)=>new Text({text,style:{fontFamily:'Arial',fontSize:size,fill,fontWeight:'bold',lineHeight:size*1.2}});
const wait=(ms:number)=>new Promise<void>(r=>setTimeout(r,ms));

export class RPGBattleScreen extends Container {
 private ticker:Ticker;private engine?:BattleEngine;private data?:GameData;private views=new Map<Unit,View>();private assets=new Set<SamAsset>();private loaded=new Map<string,Promise<SamAsset>>();private board=new Container();private hud=new Container();private floats=new Container();private busy=true;private selected:SkillData|undefined;private eventIndex=0;private session=0;private log:string[]=[];private exit?:()=>void;
 private inspected?:Unit;private pendingTarget?:Unit;private introDone=false;
 private acting?:{unit:Unit;skill?:SkillData};
 private scrollPositions=new Map<string,number>();
 private scaleAnimations=new WeakMap<Container,number>();
 constructor(ticker=Ticker.shared,onExit?:()=>void){super();this.ticker=ticker;this.exit=onExit;this.floats.eventMode='none';this.addChild(this.board,this.hud,this.floats);}
 async init(){const response=await fetch('/data/game-data.json',{cache:'no-store'});if(!response.ok)throw Error('Cannot load game-data.json');this.data=await response.json() as GameData;await this.start();}
 private async start(){const token=++this.session;this.busy=true;this.selected=undefined;this.pendingTarget=undefined;this.acting=undefined;this.scrollPositions.clear();this.eventIndex=0;this.log=[];this.introDone=false;this.views.clear();for(const c of this.board.removeChildren())c.destroy({children:true});for(const c of this.floats.removeChildren())c.destroy({children:true});this.engine=new BattleEngine(this.data!,battleRoster(this.data!));this.inspected=this.engine.units.find(u=>u.side==='player')??this.engine.units[0];
  // All combatants have an exclusive arena; HUD never overlaps their hit areas.
  const arena=new Graphics().rect(0,0,W,H).fill(0x0b1420)
   .roundRect(28,232,1864,508,18).fill(0x192c3b).stroke({color:0x3b5365,width:2})
   .roundRect(42,246,900,480,14).fill({color:0x42637b,alpha:.12})
   .roundRect(978,246,900,480,14).fill({color:0x83515c,alpha:.10})
   .rect(959,267,2,435).fill({color:0x9aafc1,alpha:.23});
  this.board.addChild(arena);
  const jobs:Promise<void>[]=[];
  for(const side of ['player','enemy'] as const){
   const team=this.engine.units.filter(u=>u.side===side);
   team.forEach((u,i)=>{
    const slots=[[188,417],[470,417],[752,417],[330,654],[612,654]];
    const pos=slots[i]!;
    const x=side==='player'?pos[0]!:W-pos[0]!;
    const y=pos[1]!;
    const root=new Container();root.position.set(x,y);
    const mark=new Graphics();const visual=new Container();const bar=new Graphics();const label=txt('',20);label.anchor.set(.5,0);label.position.set(0,16);label.style.align='center';
    root.addChild(mark,visual,bar,label);root.interactiveChildren=false;root.eventMode='static';root.cursor='pointer';root.hitArea=new Rectangle(-126,-140,252,202);root.on('pointertap',()=>this.pick(u));
    root.on('pointerover',()=>this.animateScale(root,1.035));root.on('pointerout',()=>this.animateScale(root,1));
    this.board.addChild(root);const v:View={root,visual,mark,bar,label,x,y};this.views.set(u,v);jobs.push(this.loadUnit(u,v,token));
   });
  }
  this.render();
  await Promise.allSettled(jobs);
  if(this.destroyed||token!==this.session)return;
  await this.intro();
  await this.flush();
  this.advance();
 }
 private async intro(){
  if(this.introDone||this.destroyed)return;
  this.introDone=true;
  const overlay=new Container();overlay.eventMode='none';
  const cover=new Graphics().rect(0,0,W,H).fill({color:0x050c17,alpha:.62});
  const banner=new Container();banner.position.set(W/2,486);
  const bg=new Graphics().roundRect(-280,-96,560,192,20).fill(0x172c3b).stroke({color:0xd9b976,width:2});
  const title=txt('BATTLE START',66,0xffe4a4);title.anchor.set(.5);title.y=-15;
  const sub=txt('5 vs 5  •  PvE',25,0xbccbd5);sub.anchor.set(.5);sub.y=49;
  banner.addChild(bg,title,sub);overlay.addChild(cover,banner);this.floats.addChild(overlay);
  for(let i=0;i<=12;i++){if(this.destroyed)return;overlay.alpha=i/12;banner.scale.set(.9+.1*i/12);await wait(32);}
  await wait(700);
  for(let i=0;i<=10;i++){if(this.destroyed)return;overlay.alpha=1-i/10;banner.scale.set(1+.04*i/10);await wait(30);}
  if(!overlay.destroyed)overlay.destroy({children:true});
 }
 private async loadUnit(u:Unit,v:View,token:number){const fallback=characterAssets(u.data.id);const base=u.data.asset?.trim().replace(/\.(sam|plist|png)$/i,'').replace(/-body$/,'');const paths=base?{sam:base+'-body.sam',plist:base+'-body.plist',atlas:base+'-body.png',thumb:base+'-thum.png'}:fallback;try{let pending=this.loaded.get(paths.sam);if(!pending){pending=SamAsset.load(paths);this.loaded.set(paths.sam,pending);}const asset=await pending;if(this.destroyed){try{asset.destroy()}catch{}return;}this.assets.add(asset);if(token!==this.session)return;const actor=asset.create({ticker:this.ticker,idle:asset.clips.has('idle')?'idle':asset.clips.keys().next().value??false});v.actor=actor;v.visual.addChild(actor);const b=actor.getLocalBounds();const s=Math.min(192/Math.max(1,b.width),120/Math.max(1,b.height));actor.position.set(-b.x-b.width/2,-b.y-b.height);v.visual.scale.set((u.data.flipX?-1:1)*s,s);}catch{try{const texture=await Assets.load(paths.thumb);if(this.destroyed||token!==this.session)return;const sprite=new Sprite(texture);sprite.anchor.set(.5,1);const s=Math.min(180/Math.max(1,sprite.width),120/Math.max(1,sprite.height));sprite.scale.set((u.data.flipX?-1:1)*s,s);v.visual.addChild(sprite);}catch{if(this.destroyed||token!==this.session)return;const badge=new Graphics().roundRect(-55,-105,110,105,20).fill(u.side==='player'?0x426da5:0x9b4956);v.visual.addChild(badge);const letter=txt(u.data.name.slice(0,2),36);letter.anchor.set(.5);letter.y=-54;v.visual.addChild(letter);}}}
 private animateScale(c:Container,to:number){
  const generation=(this.scaleAnimations.get(c)??0)+1;this.scaleAnimations.set(c,generation);
  const from=c.scale.x;const begin=performance.now();
  const frame=(now:number)=>{if(this.destroyed||c.destroyed||this.scaleAnimations.get(c)!==generation)return;
   const t=Math.min(1,(now-begin)/110);const ease=1-Math.pow(1-t,3);c.scale.set(from+(to-from)*ease);
   if(t<1)requestAnimationFrame(frame);
  };requestAnimationFrame(frame);
 }
 private makePanel(x:number,y:number,w:number,h:number,title?:string){
  const c=new Container();c.position.set(x,y);
  c.addChild(new Graphics().roundRect(0,0,w,h,14).fill(0x122333).stroke({color:0x344c60,width:1.5}));
  if(title){const t=txt(title,18,0xa9bfce);t.position.set(16,12);c.addChild(t);}
  this.hud.addChild(c);return c;
 }
 private fit(t:Text,width:number,min=13){
  const size=Number(t.style.fontSize);if(t.width>width)t.style.fontSize=Math.max(min,Math.floor(size*width/t.width));
  if(t.width>width)t.scale.x=width/t.width;
 }
 private button(label:string,x:number,y:number,w:number,fn:()=>void,enabled=true,selected=false,h=48,parent:Container=this.hud){
  const c=new Container();c.pivot.set(w/2,h/2);c.position.set(x+w/2,y+h/2);
  const bg=new Graphics().roundRect(0,0,w,h,9).fill(!enabled?0x233140:selected?0x28625e:0x243d53).stroke({color:!enabled?0x354652:selected?0x80dbba:0x4b6478,width:1.5});
  const t=txt(label,20,enabled?0xf4f7fa:0x8191a0);t.anchor.set(.5);t.position.set(w/2,h/2);this.fit(t,w-18,15);c.addChild(bg,t);
  if(enabled){c.eventMode='static';c.cursor='pointer';c.on('pointerover',()=>this.animateScale(c,1.025));c.on('pointerout',()=>this.animateScale(c,1));c.on('pointerdown',()=>this.animateScale(c,.97));c.on('pointerup',()=>this.animateScale(c,1.025));c.on('pointerupoutside',()=>this.animateScale(c,1));c.on('pointertap',fn);}
  parent.addChild(c);return c;
 }
 // Clip overflowing text and keep per-panel scroll state. Scroll buttons also work on touch.
 private scrollText(parent:Container,key:string,lines:string[],x:number,y:number,w:number,h:number,size=19,followEnd=false){
  const viewport=new Container();viewport.position.set(x,y);parent.addChild(viewport);
  const content=txt(lines.join('\n'),size,0xdce6ed);content.style.wordWrap=true;content.style.wordWrapWidth=w-38;content.style.breakWords=true;content.style.fontWeight='normal';content.style.lineHeight=size*1.28;
  const max=Math.max(0,content.height-h);
  const mask=new Graphics().rect(0,0,w-30,h).fill(0xffffff);viewport.addChild(content,mask);content.mask=mask;let offset=Math.min(max,Math.max(0,followEnd?max:(this.scrollPositions.get(key)??0)));
  const track=new Graphics();viewport.addChild(track);
  const draw=()=>{content.y=-offset;this.scrollPositions.set(key,offset);track.clear();if(max>0){const len=Math.max(18,(h-60)*h/(h+max));track.roundRect(w-16,30,4,h-60,2).fill(0x31485c).roundRect(w-16,30+(h-60-len)*offset/max,4,len,2).fill(0x8ba7bb);}};
  const scroll=(delta:number)=>{offset=Math.max(0,Math.min(max,offset+delta));draw();};
  viewport.eventMode='static';viewport.hitArea=new Rectangle(0,0,w,h);viewport.on('wheel',event=>{if(max>0)scroll(event.deltaY);});
  if(max>0){this.button('▲',w-29,0,28,()=>scroll(-70),true,false,26,viewport);this.button('▼',w-29,h-26,28,()=>scroll(70),true,false,26,viewport);}
  draw();
 }
 private unitName(u:Unit,short=false){
  const siblings=this.engine!.units.filter(v=>v.side===u.side&&v.data.id===u.data.id);
  const name=short?(u.side==='player'?u.data.id.split('-').pop()??u.data.name:u.data.name):u.data.name;
  const display=short?name.charAt(0).toUpperCase()+name.slice(1):name;
  return display+(siblings.length>1?` #${siblings.indexOf(u)+1}`:'');
 }
 private formatStatValue(key:string,n:number){return Math.round(n).toLocaleString('en-US')+(['hit_rate','skill_hit_rate','evade','skill_evade','critical_rate','critical_damage'].includes(key)?'%':'');}
 private actionInfo(actor:Unit,skill?:SkillData){
  if(!skill)return [`Đánh thường  •  ${actor.data.type==='intelligence'?'Phép':'Vật lý'}  •  0 khoáng sản`,`DPS: ${Math.round(this.engine!.stat(actor,'dps'))}  |  Hit: ${Math.round(this.engine!.stat(actor,'hit_rate'))}%  |  Crit: ${Math.round(this.engine!.stat(actor,'critical_rate'))}%`,'Mục tiêu: 1 kẻ địch',actor.data.attackMoveToTarget?'Di chuyển đến mục tiêu.':'Thi triển tại chỗ.'];
  const lines=[`${skill.name}  •  ◆ ${skill.cost}  •  CD ${skill.cooldown}`];
  for(const fx of skill.effects){const def=this.data?.effects.find(e=>e.id===fx.effect_id);const basis=fx.basis??def?.bases[0];const target=fx.target??def?.target??'enemy';const value=fx.percent?` ${fx.percent}%${basis?' '+basis.toUpperCase():''}`:'';const turns=fx.turns?` · ${fx.turns} lượt`:'';lines.push(`• ${def?.name??fx.effect_id}${value}${turns} — ${TARGET_LABELS[target]??target}`);}
  lines.push(skill.moveToTarget?'Di chuyển đến mục tiêu.':'Thi triển tại chỗ.');
  if(skill.description?.trim())lines.push('Mô tả: '+skill.description.trim());
  return lines;
 }
 private statusLabel(s:Status){const turns=s.turns<0?'Không giới hạn':`${s.turns} lượt`;const amount=s.amount?` ${Math.round(s.amount)}`:'';const value=s.percent?` ${s.kind==='debuff'?'-':'+'}${Math.abs(s.percent)}%`:'';return `${s.name}${amount}${value} · ${turns}`;}
 private unitInfo(u:Unit){
  const e=this.engine!;const abilities=(this.data?.abilities??[]).filter(a=>u.data.ability.includes(a.id));
  const stats:[string,Stat][]=[['ATK','atk'],['M.ATK','magical_atk'],['DPS','dps'],['P.DEF','physical_def'],['M.DEF','magical_def'],['SPD','speed'],['HIT','hit_rate'],['S.HIT','skill_hit_rate'],['EVA','evade'],['S.EVA','skill_evade'],['CRIT','critical_rate'],['C.DMG','critical_damage']];
  const lines=[`${this.unitName(u)} · Lv.${u.level} · ${u.data.rarity} / ${u.data.element}`,`HP ${Math.round(u.hp).toLocaleString('en-US')} / ${Math.round(e.stat(u,'hp')).toLocaleString('en-US')}  |  Khiên ${e.shieldHP(u)}`,`Ability: ${abilities.length?abilities.map(a=>a.name).join(', '):'Không có'}`,`Hiệu ứng: ${u.statuses.length?u.statuses.map(v=>this.statusLabel(v)).join(' • '):'Không có'}`];
  for(let i=0;i<stats.length;i+=3)lines.push(stats.slice(i,i+3).map(([label,key])=>`${label} ${this.formatStatValue(key,e.stat(u,key))}`).join('   |   '));
  for(const a of abilities)if(a.description)lines.push(`${a.name}: ${a.description}`);
  return lines;
 }
 private inspect(u:Unit){if(this.inspected!==u){this.inspected=u;this.scrollPositions.delete('unit');}}
 private renderTurnPreview(){
  const e=this.engine!;const panel=this.makePanel(28,150,1864,70);const heading=txt('LƯỢT',18,0xa9bfce);heading.position.set(15,12);panel.addChild(heading);
  const hint=txt('Dự kiến',15,0x8197aa);hint.position.set(15,37);panel.addChild(hint);
  if(e.result)return;
  const list=e.peekTurnOrder(8);list.forEach((u,i)=>{
   const now=i===0&&e.current===u;const c=new Container();c.position.set(110+i*217,8);
   const bg=new Graphics().roundRect(0,0,207,54,8).fill(u.side==='player'?0x234156:0x472f3d).stroke({color:now?0xf2cf83:0x405468,width:now?2.5:1});
   const number=txt(now?'NOW':`${e.current?i:i+1}`,15,now?0xffd888:0x9bb2c2);number.position.set(9,8);
   const name=txt(this.unitName(u,true),20,0xf0f5fa);name.position.set(55,5);this.fit(name,142,14);
   const speed=txt(`SPD ${Math.round(e.stat(u,'speed'))}`,15,0xb9c7d1);speed.position.set(55,31);
   c.addChild(bg,number,name,speed);c.eventMode='static';c.cursor='pointer';c.on('pointerover',()=>this.animateScale(c,1.015));c.on('pointerout',()=>this.animateScale(c,1));c.on('pointertap',()=>{this.inspect(u);this.render();});panel.addChild(c);
  });
 }
 private render(){
  if(!this.engine||this.destroyed)return;const e=this.engine;
  for(const c of this.hud.removeChildren())c.destroy({children:true});
  const a=e.current;const controllable=!!a&&!this.busy&&!e.result&&a.side==='player';const eligible=controllable?e.choices(a!,this.selected):[];
  const focus=this.inspected??a??e.units[0]!;
  for(const [u,v] of this.views){
   const maxHp=e.stat(u,'hp');const active=(this.acting?.unit??a)===u;
   v.mark.clear().ellipse(0,0,104,17).fill({color:u.side==='player'?0x426480:0x784c55,alpha:.5});
   if(active)v.mark.ellipse(0,0,110,20).stroke({color:0xf4cf7e,width:3});
   if(eligible.includes(u))v.mark.ellipse(0,0,116,24).stroke({color:this.pendingTarget===u?0xffd38c:0x71d6aa,width:3});
   if(focus===u)v.mark.ellipse(0,0,122,28).stroke({color:0x8ac2ee,width:2});
   v.bar.clear().roundRect(-92,-140,184,11,5).fill(0x0c1724).roundRect(-92,-140,184*Math.min(1,Math.max(0,u.hp/Math.max(1,maxHp))),11,5).fill(u.side==='player'?0x75c9a1:0xe57c83);
   const shield=e.shieldHP(u);if(shield)v.bar.roundRect(-92,-126,184*Math.min(1,shield/Math.max(1,maxHp)),4,2).fill(0x8bdbf4);
   v.label.scale.set(1);v.label.style.fontSize=20;v.label.style.lineHeight=24;
   v.label.text=`${this.unitName(u)} · Lv.${u.level}\n${Math.round(u.hp)}/${Math.round(maxHp)}${shield?'  ◆'+shield:''}`;this.fit(v.label,248,16);v.root.alpha=u.hp>0?1:.35;
  }
  const title=txt('PvE  /  BATTLE',31,0xf2f5f7);title.position.set(30,19);this.hud.addChild(title);
  const round=txt(`ROUND ${String(e.round).padStart(2,'0')}`,22,0xd9b976);round.position.set(310,25);this.hud.addChild(round);
  const status=txt(e.result?(e.result==='victory'?'VICTORY — Chiến thắng':'DEFEAT — Thất bại'):!this.introDone?'Đang chuẩn bị trận đấu…':this.acting?`${this.unitName(this.acting.unit)}  •  ${this.acting.skill?.name??'Đánh thường'}`:a?`${this.unitName(a)}  •  ${a.side==='player'?(this.busy?'Đang xử lý':'Đến lượt bạn'):'Lượt kẻ địch'}`:'Đang chuyển lượt…',24,e.result==='victory'?0x80d6aa:0xf2ddad);status.position.set(530,23);this.fit(status,this.exit?1160:1330);this.hud.addChild(status);
  if(this.exit)this.button('Thoát',1760,12,132,()=>this.exit?.(),!this.busy,false,46);
  for(const side of ['player','enemy'] as const){
   const pool=e.minerals.pool(side);const panel=this.makePanel(side==='player'?28:978,72,914,66);
   const label=txt(`${side==='player'?'ALLY':'ENEMY'}  ◆ ${pool.amount}/${pool.max}`,21,side==='player'?0x94d4ee:0xe4a4a7);label.position.set(16,8);panel.addChild(label);
   const meta=txt(`Lv.${pool.level}  •  +${pool.restorePerTurn}/turn`,16,0xb8cad7);meta.position.set(16,36);panel.addChild(meta);
   const seg=26,gap=4;for(let i=0;i<pool.max;i++)panel.addChild(new Graphics().roundRect(255+i*(seg+gap),23,seg,20,4).fill(i<pool.amount?0x7fcde5:0x30485b));
   if(side==='player')this.button(pool.upgradeCost===null?'MAX':`Upgrade ◆${pool.upgradeCost}`,738,10,160,()=>{pool.upgrade();if(a&&this.selected&&!e.available(a,this.selected)){this.selected=undefined;this.pendingTarget=undefined;}this.render();},controllable&&pool.upgradeCost!==null&&pool.amount>=pool.upgradeCost,false,46,panel);
  }
  this.renderTurnPreview();
  const allies=txt('ĐỒNG MINH',16,0x8fb6d0);allies.position.set(55,244);this.hud.addChild(allies);
  const enemies=txt('KẺ ĐỊCH',16,0xd4a0aa);enemies.anchor.set(1,0);enemies.position.set(1865,244);this.hud.addChild(enemies);
  const actions=this.makePanel(28,752,744,308,'HÀNH ĐỘNG');
  const actor=this.acting?.unit??a;const actionSkill=this.acting?this.acting.skill:this.selected;
  if(e.result){this.button('Đấu lại',16,44,230,()=>void this.start(),!this.busy,false,48,actions);this.scrollText(actions,'action',[e.result==='victory'?'Toàn bộ kẻ địch đã bị tiêu diệt.':'Toàn bộ đồng minh đã bị tiêu diệt.'],16,108,712,140,20);}
  else if(a?.side==='player'&&!this.acting){
   this.button('Đánh thường',16,40,212,()=>{this.selected=undefined;this.pendingTarget=undefined;this.scrollPositions.delete('action');this.render();},controllable,!this.selected,50,actions);
   a.skills.forEach((skill,i)=>{const cd=a.cd[skill.id]??0;this.button(`${skill.name} ◆${skill.cost}${cd?' · CD '+cd:''}`,240+i*245,40,234,()=>{this.selected=skill;this.pendingTarget=undefined;this.scrollPositions.delete('action');const choices=e.choices(a,skill);if(choices.length===1&&choices[0]===a)this.pendingTarget=a;this.render();},controllable&&e.available(a,skill),this.selected===skill,50,actions);});
   this.scrollText(actions,'action',this.actionInfo(a,this.selected),16,103,712,137,19);
   const message=this.pendingTarget?`Mục tiêu: ${this.unitName(this.pendingTarget,true)}`:'Chọn nhân vật để xem / chọn mục tiêu.';const tip=txt(message,17,0xa9bfce);tip.position.set(16,270);this.fit(tip,472);actions.addChild(tip);
   this.button('Thi triển',524,254,204,()=>{if(this.pendingTarget)void this.perform({skill:this.selected,target:this.pendingTarget});},controllable&&!!this.pendingTarget&&eligible.includes(this.pendingTarget),true,42,actions);
  }else{this.scrollText(actions,'action',actor?this.actionInfo(actor,actionSkill):['Đang chuẩn bị hành động tiếp theo…'],16,52,712,234,20);}
  const info=this.makePanel(788,752,674,308,'NHÂN VẬT ĐANG XEM');this.scrollText(info,'unit',this.unitInfo(focus),16,42,642,252,19);
  const logs=this.makePanel(1478,752,414,308,'COMBAT LOG');this.scrollText(logs,'log',this.log.length?this.log:['Chưa có thông tin.'],16,42,382,252,18,true);
 }
 private pick(u:Unit){
  const e=this.engine,a=e?.current;if(!e||this.destroyed)return;this.inspect(u);
  const valid=!!a&&a.side==='player'&&!this.busy&&!e.result&&e.choices(a,this.selected).includes(u);
  if(valid){if(this.pendingTarget===u){void this.perform({skill:this.selected,target:u});return;}this.pendingTarget=u;}
  else this.pendingTarget=undefined;
  this.render();
 }
 private async clip(u:Unit,action:CharacterAnimationAction){const actor=this.views.get(u)?.actor;if(!actor||actor.destroyed)return;const clips=resolveCharacterAnimation(action,n=>actor.has(n));for(const clip of clips){if(this.destroyed||actor.destroyed)return;await new Promise<void>(resolve=>{const timeout=setTimeout(resolve,4000);if(!actor.play(clip,{loop:false,returnToIdle:false,onComplete:()=>{clearTimeout(timeout);resolve();}})){clearTimeout(timeout);resolve();}});}if(!actor.destroyed&&action!=='death')actor.idle();}
 private async move(v:View,x:number,y:number){const sx=v.root.x,sy=v.root.y;const actor=v.actor;const walk=actor&&resolveCharacterAnimation('walk',n=>actor.has(n))[0];if(walk)actor?.play(walk,{loop:true});for(let i=1;i<=14;i++){if(this.destroyed||v.root.destroyed)return;v.root.position.set(sx+(x-sx)*i/14,sy+(y-sy)*i/14);await wait(24);}actor?.idle();}
 private async extras(u:Unit,s?:SkillData){const v=this.views.get(u);if(!v)return;for(const config of s?.extraAnimations??[]){let asset:SamAsset|undefined;let fx:SamCharacter|undefined;try{asset=await SamAsset.load(extraAnimationAssets(config.asset));if(this.destroyed)return;const clip=config.clip||asset.clips.keys().next().value;if(!clip)continue;fx=asset.create({ticker:this.ticker,idle:false,autoPlay:false});fx.position.set((v.actor?.x??0)+(config.x??0),(v.actor?.y??0)+(config.y??0));fx.scale.set(config.scale??1);v.visual.addChild(fx);await new Promise<void>(resolve=>{const timer=setTimeout(resolve,3000);if(!fx!.play(clip,{loop:false,returnToIdle:false,onComplete:()=>{clearTimeout(timer);resolve()}})){clearTimeout(timer);resolve()}});}catch{}finally{fx?.destroy();asset?.destroy();}}}
 private async perform(choice:Choice){const e=this.engine,a=e?.current;if(!e||!a||this.busy||e.result||this.destroyed)return;if(choice.skill&&!e.available(a,choice.skill))return;this.busy=true;this.acting={unit:a,skill:choice.skill};this.scrollPositions.delete('action');this.render();const v=this.views.get(a),t=this.views.get(choice.target);try{await wait(350);if(this.destroyed)return;const move=choice.skill?.moveToTarget??(!choice.skill&&a.data.attackMoveToTarget);if(move&&v&&t&&v!==t)await this.move(v,t.x+(a.side==='player'?-130:130),t.y);if(this.destroyed)return;const action=choice.skill?(a.skills.indexOf(choice.skill)===0?'skill1':'skill2'):'attack';await this.clip(a,action);if(this.destroyed)return;e.act(choice);await Promise.all([this.flush(),this.extras(a,choice.skill)]);if(move&&v&&!this.destroyed){if(a.hp>0)await this.move(v,v.x,v.y);else v.root.position.set(v.x,v.y);}if(!this.destroyed)this.advance();}catch(error){console.error(error);this.acting=undefined;this.busy=false;this.render();}}
 private async flush(){const events=this.engine!.events.slice(this.eventIndex);this.eventIndex+=events.length;const hit=new Map<Unit,BattleEvent>();for(const event of events){if(this.destroyed)return;this.log.push(`${this.unitName(event.unit,true)}: ${event.text}`);if(this.log.length>60)this.log.shift();const v=this.views.get(event.unit);if(!v)continue;const label=txt(event.text,27,COLORS[event.tone]);label.anchor.set(.5);label.position.set(v.root.x,v.root.y-105-Math.random()*65);this.floats.addChild(label);void(async()=>{for(let i=0;i<20;i++){if(label.destroyed)return;label.y-=2;label.alpha=1-i/20;await wait(40);}if(!label.destroyed)label.destroy();})();if((event.hit||event.death)&&!hit.get(event.unit)?.death)hit.set(event.unit,event);}this.render();await Promise.all([...hit].map(([u,event])=>this.clip(u,event.death?'death':'hit')));if(events.length)await wait(300);}
 private advance(){if(this.destroyed)return;const e=this.engine!;this.acting=undefined;this.scrollPositions.delete('action');e.next();this.selected=undefined;this.pendingTarget=undefined;this.busy=true;this.render();void(async()=>{await this.flush();if(this.destroyed)return;this.busy=false;if(!this.inspected&&e.current)this.inspect(e.current);this.render();if(e.current?.side==='enemy'&&!e.result){this.busy=true;this.render();await wait(700);if(this.destroyed)return;this.busy=false;void this.perform(e.ai());}})();}
 override destroy(){if(this.destroyed)return;this.session++;for(const v of this.views.values())v.actor?.destroy();for(const asset of this.assets)asset.destroy();this.assets.clear();super.destroy({children:true});}
}
