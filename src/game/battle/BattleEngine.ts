import {statsAtLevel,calculateDPS,Skill} from '../models';
import type {GameData,CharacterData,Stats,SkillData,EffectDefinition,EffectSpec,Target,Stat} from '../models';
import {BattleMinerals} from '../MineralPool';
import {buffsForMember} from '../teamBuffs';
import type {OwnedCharacter} from '../Player';
export type Side='player'|'enemy';
export type Tone='physical'|'magical'|'heal'|'info';
export interface Status {kind:string; name:string; turns:number; percent:number; stat?:Stat|'healing_received'; source?:Unit; def?:EffectDefinition; spec?:EffectSpec; amount?:number; mult?:number}
export interface Unit {id:string; side:Side; data:CharacterData; level:number; base:Stats; hp:number; skills:SkillData[]; cd:Record<string,number>; statuses:Status[]; berserkUsed:boolean; doomed:boolean; first:boolean}
export interface BattleEvent {unit:Unit; text:string; tone:Tone; hit?:boolean; death?:boolean}
export interface Choice {skill?:SkillData; target:Unit}
export const ENCOUNTER=[['u91055-eugene',15],['u91044-akira',12],['u91044-akira',12],['u91022-thor',13],['u91022-thor',13]] as const;
const points=new Set(['hit_rate','skill_hit_rate','evade','skill_evade','critical_rate','critical_damage']);
export class BattleEngine {
 readonly units:Unit[]; readonly minerals=new BattleMinerals(); readonly events:BattleEvent[]=[];
 private catalog:GameData; private random:()=>number; private queue:Unit[]=[]; private extras:Unit[]=[]; private startStatuses:Status[]=[]; private startCD:string[]=[]; private bonusTurn=false;
 current:Unit|null=null; round=0; result:'victory'|'defeat'|null=null;
 constructor(catalog:GameData,roster:OwnedCharacter[],random=Math.random){this.catalog=catalog;this.random=random;
 const make=(data:CharacterData,level:number,id:string,side:Side):Unit=>{const base=statsAtLevel(data,level);return {id,side,data,level,base,hp:base.hp,skills:data.skill.map(id=>{const s=catalog.skills.find(s=>s.id===id);if(!s)throw Error('Missing skill '+id);return new Skill(s).atLevel(level)}),cd:{},statuses:[],berserkUsed:false,doomed:false,first:true}};
 this.units=[...roster.map(r=>{const c=catalog.characters.find(c=>c.id===r.characterId);if(!c)throw Error('Missing character '+r.characterId);return make(c,r.level,r.instanceId,'player')}),...ENCOUNTER.map(([id,level],i)=>{const c=catalog.enemies.find(c=>c.id===id);if(!c)throw Error('Missing enemy '+id);return make(c,level,`enemy-${i}`,'enemy')})];
 for(const u of this.units){for(const r of this.rules(u)){if(r.kind==='initial_shield')this.shield(u,u.base.hp*r.maxHpPercent/100,-1);if(r.kind==='until_first_turn_immunity')this.add(u,{kind:'first_immunity',name:'Covert Action',turns:-1,percent:100});}
 for(const b of buffsForMember(u.data,this.units.filter(v=>v.side===u.side).map(v=>v.data))){if(b.kind==='shield')this.shield(u,u.base.hp*b.percent/100,b.turns);else if(b.kind==='regen')this.add(u,{kind:'regen',name:'Team regen',turns:b.turns,percent:b.percent});else if(b.kind==='stat')for(const stat of b.stats)this.add(u,{kind:'buff',name:'Team '+stat,stat,turns:b.turns,percent:b.percent});else if(b.kind==='control_immunity')this.add(u,{kind:'control_immunity',name:'Team immunity',turns:b.turns,percent:0});}}
 this.next();}
 rules(u:Unit){return u.data.ability.flatMap(id=>this.catalog.abilities.find(a=>a.id===id)?.rules??[])}
 alive(side?:Side){return this.units.filter(u=>u.hp>0&&(!side||u.side===side))}
 peekTurnOrder(count=8):Unit[]{
  const alive=this.alive();
  const list:Unit[]=[];
  const push=(u?:Unit|null)=>{if(u&&u.hp>0)list.push(u);};
  push(this.current);
  this.extras.forEach(push);
  this.queue.forEach(push);
  while(list.length<count&&alive.length){
   const cycle=alive.slice().sort((a,b)=>this.stat(b,'speed')-this.stat(a,'speed'));
   for(const u of cycle){list.push(u);if(list.length>=count)break;}
  }
  return list.slice(0,count);
 }
 stat(u:Unit,k:Stat|'healing_received'):number {let n=k==='healing_received'?100:k==='dps'?calculateDPS(u.data.type,this.stat(u,'atk'),this.stat(u,'magical_atk')):u.base[k];let mult=1,add=0;
 for(const s of u.statuses)if(s.stat===k){const p=s.percent*(s.kind==='debuff'?-1:1);if(points.has(k))add+=p;else mult+=p/100;}
 for(const r of this.rules(u)){if(r.kind==='speed_boost'&&k==='speed')mult+=r.percent/100;if(r.kind==='skill_evade_boost'&&k==='skill_evade')add+=r.percent;if(r.kind==='accuracy_boost')add+=k==='hit_rate'?r.hitRate:k==='skill_hit_rate'?r.skillHitRate:0;if(r.kind==='conditional_defense'&&(k==='physical_def'||k==='magical_def'))mult+=(this.shieldHP(u)>0?r.shieldedPercent:r.basePercent)/100;}
 return Math.max(0,n*mult+add);}
 shieldHP(u:Unit){return u.statuses.filter(s=>s.kind==='shield').reduce((n,s)=>n+(s.amount??0),0)}
 private add(u:Unit,s:Status){u.statuses.push(s)}
 private emit(unit:Unit,text:string,tone:Tone='info',hit=false,death=false){this.events.push({unit,text,tone,hit,death})}
 private shield(u:Unit,n:number,turns:number){if(!u.statuses.some(s=>s.kind==='shield_break')){this.add(u,{kind:'shield',name:'Shield',amount:Math.round(n),percent:0,turns});this.emit(u,'Shield +'+Math.round(n))}}
 private heal(u:Unit,n:number){if(u.hp<=0)return;const v=Math.max(0,Math.min(this.stat(u,'hp')-u.hp,Math.round(n*this.stat(u,'healing_received')/100)));u.hp+=v;if(v)this.emit(u,'+'+v,'heal')}
 private damage(a:Unit,t:Unit,n:number,tone:'physical'|'magical',skill:boolean,reflect=false,guaranteed=false){if(t.hp<=0)return;
 if(t.statuses.some(s=>s.kind==='immunity'||s.kind==='first_immunity'||s.kind==='berserk')){this.emit(t,'IMMUNE');return;}
 if(!guaranteed&&this.random()*100>=Math.min(100,Math.max(0,this.stat(a,skill?'skill_hit_rate':'hit_rate')-this.stat(t,skill?'skill_evade':'evade')))){this.emit(t,'MISS');return;}
 let def=this.stat(t,tone==='physical'?'physical_def':'magical_def');const pen=a.statuses.find(s=>s.kind==='penetration');if(pen)def*=1-(pen.def?.defIgnorePercent??50)/100;
 let raw=n*1000/(1000+def);for(const s of t.statuses)if(s.kind==='weakness'&&s.def?.weaknessElement===a.data.element)raw*=s.def.damageTakenMultiplier??2;
 const crit=!skill&&!reflect&&!guaranteed&&this.random()*100<this.stat(a,'critical_rate');if(crit)raw*=this.stat(a,'critical_damage')/100;
 let remaining=Math.max(0,Math.round(raw));if(!pen?.def?.bypassShield)for(const s of t.statuses.filter(s=>s.kind==='shield')){const used=Math.min(remaining,s.amount??0);s.amount=(s.amount??0)-used;remaining-=used;if(used)this.emit(t,'Shield −'+used);}
 t.statuses=t.statuses.filter(s=>s.kind!=='shield'||(s.amount??0)>0);const lost=Math.min(t.hp,remaining);t.hp-=lost;this.emit(t,`−${lost}${crit?' CRIT':''}`,tone,true);
 if(t.hp<=0){const berserk=this.rules(t).find(r=>r.kind==='berserk');if(berserk&&!t.berserkUsed){t.berserkUsed=true;t.doomed=true;t.hp=berserk.hp;this.add(t,{kind:'berserk',name:'Berserk',turns:berserk.turns,percent:0});for(const stat of ['atk','magical_atk'] as const)this.add(t,{kind:'buff',name:'Berserk',stat,turns:berserk.turns,percent:berserk.attackIncreasePercent});this.emit(t,'BERSERK');}else this.emit(t,'KO','info',false,true);}
 if(!reflect&&lost>0){for(const r of this.rules(a))if(r.kind==='lifesteal')this.heal(a,lost*r.damagePercent/100);for(const s of t.statuses.filter(s=>s.kind==='damage_reflect'))if(a.hp>0)this.damage(t,a,lost*s.percent/100,'physical',false,true,true);}}
 private definition(s:EffectSpec){const d=this.catalog.effects.find(e=>e.id===s.effect_id);if(!d)throw Error('Missing effect '+s.effect_id);return d}
 targets(a:Unit,target:Target):Unit[]{const own=this.alive(a.side),foes=this.alive(a.side==='player'?'enemy':'player'),taunters=foes.filter(v=>v.statuses.some(s=>s.def?.kind==='taunt')),other=taunters.length?taunters:foes;switch(target){case 'self':return [a];case 'one_ally':return own.filter(v=>v!==a);case 'self_or_ally':case 'all_allies':return own;default:return other}}
 choices(a:Unit,skill?:SkillData):Unit[]{if(!skill)return this.targets(a,'enemy');const single=skill.effects.map(s=>s.target??this.definition(s).target).filter(t=>t==='enemy'||t==='one_ally'||t==='self_or_ally');return single.length?this.targets(a,single[0]!):[a]}
 available(a:Unit,s:SkillData){return !a.statuses.some(t=>t.def?.control==='silence')&&(a.cd[s.id]??0)===0&&this.minerals.pool(a.side).amount>=s.cost&&this.choices(a,s).length>0}
 private value(a:Unit,s:EffectSpec,d:EffectDefinition){const b=s.basis??d.bases[0];return (b?this.stat(a,b):100)*s.percent/100}
 private apply(a:Unit,t:Unit,s:EffectSpec,d:EffectDefinition,periodic=false,mult=1){if(t.hp<=0)return;const n=this.value(a,s,d),turns=s.turns;
 if(d.kind==='damage'){if(d.periodic&&turns>0&&!periodic){this.add(t,{kind:'dot',name:d.name,turns,percent:s.percent,source:a,spec:s,def:d,mult});return;}this.damage(a,t,n*mult,d.damageType==='magical'||(d.damageType==='unspecified'&&a.data.type==='intelligence')?'magical':'physical',true,false,periodic);}
 else if(d.kind==='heal'){if(d.periodic&&turns>0&&!periodic){this.add(t,{kind:'hot',name:d.name,turns,percent:s.percent,source:a,spec:s,def:d});return;}this.heal(t,n);}
 else if(d.kind==='mineral_restore'){if(d.periodic&&turns>0&&!periodic){this.add(t,{kind:'mineral_regen',name:d.name,turns,percent:s.percent,source:a,spec:s,def:d});return;}const got=this.minerals.pool(a.side).restore(Math.max(0,Math.round(n)));if(got)this.emit(t,'+'+got+' Mineral');}
 else if(d.kind==='cleanse_control'){const before=t.statuses.length;t.statuses=t.statuses.filter(v=>v.kind!=='control');this.emit(t,before!==t.statuses.length?'CLEANSE CONTROL':'NO CONTROL');}
 else if(d.kind==='shield')this.shield(t,n,Math.max(1,turns));
 else if(d.kind==='cleanse'){const i=t.statuses.findIndex(v=>v.kind==='debuff'||v.kind==='weakness'||v.kind==='dot'||v.kind==='shield_break');if(i>=0)t.statuses.splice(i,1);this.emit(t,'CLEANSE');}
 else if(d.kind==='extra_turn'){if(!this.bonusTurn&&!this.extras.includes(t)){this.extras.push(t);this.emit(t,'EXTRA TURN');}}
 else if(d.kind==='reset_skill_cooldown'){t.cd={};this.emit(t,'RESET CD');}
 else {if((d.kind==='debuff'||d.kind==='weakness'||d.kind==='control'||d.kind==='shield_break')&&this.random()*100>=Math.min(100,Math.max(0,this.stat(a,'skill_hit_rate')-this.stat(t,'skill_evade')))){this.emit(t,'RESIST');return;}if(d.kind==='control'&&t.statuses.some(v=>v.kind==='control_immunity'))return;this.add(t,{kind:d.kind,name:d.name,turns:Math.max(1,turns),percent:s.percent,stat:d.kind==='max_hp'?'hp':d.stat,def:d});this.emit(t,d.name);}}
 act(choice:Choice){const a=this.current;if(!a||this.result||a.hp<=0)throw Error('No active turn');const s=choice.skill;if(s&&(!a.skills.includes(s)||!this.available(a,s)))throw Error('Skill unavailable');if(!this.choices(a,s).includes(choice.target))throw Error('Invalid target');
 if(s){this.minerals.pool(a.side).spend(s.cost);a.cd[s.id]=s.cooldown;this.startCD=this.startCD.filter(id=>id!==s.id);this.emit(a,s.name);for(const spec of s.effects){const d=this.definition(spec),target=spec.target??d.target;const possible=this.targets(a,target);const selected=target==='all_allies'||target==='all_enemies'||target==='self'?possible:possible.includes(choice.target)?[choice.target]:possible.slice(0,1);const taunter=target==='all_enemies'?selected.find(v=>v.statuses.some(s=>s.def?.kind==='taunt')):undefined,mult=taunter?(taunter.statuses.find(s=>s.def?.kind==='taunt')?.def?.aoeMultiplier??2.5):1;for(const t of selected)this.apply(a,t,spec,d,false,mult);}}
 else {const weights=a.data.type==='intelligence'?'magical':'physical';this.damage(a,choice.target,this.stat(a,'dps'),weights,false);for(const r of this.rules(a))if(r.kind==='mineral_restore')this.minerals.pool(a.side).restore(r.amount);}
 this.finish(a);}
 private finish(a:Unit){for(const id of this.startCD)if((a.cd[id]??0)>0)a.cd[id]--;for(const s of this.startStatuses)if(s.turns>0)s.turns--;const expiredBerserk=a.statuses.some(s=>s.kind==='berserk'&&s.turns===0);a.statuses=a.statuses.filter(s=>s.turns!==0);if(expiredBerserk&&a.doomed){a.hp=0;this.emit(a,'KO','info',false,true);}a.hp=Math.min(a.hp,this.stat(a,'hp'));if(!this.bonusTurn)this.minerals.endTurn(a.side);this.current=null;this.check();}
 check(){if(!this.alive('enemy').length)this.result='victory';else if(!this.alive('player').length)this.result='defeat';return this.result}
 next():Unit|null {if(this.current)return this.current;while(!this.check()){if(!this.extras.length&&!this.queue.length){this.round++;this.queue=this.alive().sort((a,b)=>this.stat(b,'speed')-this.stat(a,'speed'));}this.bonusTurn=this.extras.length>0;const a=this.extras.shift()??this.queue.shift();if(!a||a.hp<=0)continue;this.current=a;this.startCD=Object.keys(a.cd);a.statuses=a.statuses.filter(s=>s.kind!=='first_immunity');a.first=false;this.startStatuses=[...a.statuses];for(const s of this.startStatuses){if(s.kind==='regen')this.heal(a,this.stat(a,'hp')*s.percent/100);else if((s.kind==='dot'||s.kind==='hot'||s.kind==='mineral_regen')&&s.source&&s.spec&&s.def)this.apply(s.source,a,s.spec,s.def,true,s.mult);}if(this.check()){this.current=null;return null;}if(a.hp<=0||a.statuses.some(s=>s.def?.control==='stun'||s.def?.control==='charm')){this.emit(a,'SKIP TURN');this.finish(a);continue;}return a;}return null;}
 ai():Choice {const a=this.current;if(!a)throw Error('No actor');const pool=this.minerals.pool(a.side);if(pool.upgradeCost!==null&&pool.amount>=pool.upgradeCost+3&&pool.level<3)pool.upgrade();const enemies=this.targets(a,'enemy').sort((x,y)=>x.hp-y.hp);let best:Choice={target:enemies[0]!};let score=1;for(const skill of a.skills.filter(s=>this.available(a,s)))for(const target of this.choices(a,skill)){let value=0;for(const s of skill.effects){const d=this.definition(s),n=this.value(a,s,d);if(d.kind==='damage')value+=n*(d.periodic?s.turns:1)*(s.target==='all_enemies'?enemies.length:1)/Math.max(1,this.stat(a,'dps'));else if(d.kind==='cleanse')value+=target.statuses.some(v=>['debuff','dot','weakness'].includes(v.kind))?2:0;else if(d.kind==='damage_reflect')value+=a.statuses.some(v=>v.kind===d.kind)?0:1.25;else if(d.kind==='heal')value+=Math.min(n,this.stat(target,'hp')-target.hp)/300;else if(d.kind==='extra_turn')value+=this.bonusTurn?0:1.5;else if(d.kind==='debuff'||d.kind==='weakness'||d.kind==='buff')value+=target.statuses.some(v=>v.def?.id===d.id)?0:0.35;else value+=0.35;}if(value>score){score=value;best={skill,target};}}return best;}
}
