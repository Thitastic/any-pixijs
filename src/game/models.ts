export const STAT_KEYS = ['hp','atk','magical_atk','dps','physical_def','magical_def','hit_rate','skill_hit_rate','speed','evade','skill_evade','critical_rate','critical_damage'] as const;
export type Stat = typeof STAT_KEYS[number];
export type Stats = Record<Stat, number>;
export const CHARACTER_TYPES = ['strength','agility','intelligence'] as const;
export type CharacterType = typeof CHARACTER_TYPES[number];
export const ELEMENTS = ['wood','fire','water','light','dark'] as const;
export type Element = typeof ELEMENTS[number];
export const RARITIES = ['R','SR','SSR'] as const;
export type Rarity = typeof RARITIES[number];
export const RARITY_ASSETS: Record<Rarity,string> = {R:'/res/rarity/rare.png',SR:'/res/rarity/sr.png',SSR:'/res/rarity/ssr.png'};
export const ELEMENT_ASSETS: Record<Element,string> = {wood:'/res/element/wood.png',fire:'/res/element/fire.png',water:'/res/element/water.png',light:'/res/element/light.png',dark:'/res/element/dark.png'};
export const TYPE_ASSETS: Record<CharacterType,string> = {strength:'/res/type/str.png',agility:'/res/type/agi.png',intelligence:'/res/type/int.png'};
export const EFFECT_GROUPS: Record<string,string> = {'1':'Sát thương','2':'Hồi phục & bảo vệ','3':'Khống chế','4':'Debuff','5':'Hiệu ứng khác','6':'Weakness','7':'Buff'};
export function effectGroup(id:string):string {return EFFECT_GROUPS[id.split('.')[0] ?? ''] ?? 'Khác';}

export const GROWTH_KEYS = ['hp','atk','magical_atk','physical_def','magical_def'] as const;
export type Growth = Record<typeof GROWTH_KEYS[number], number>;
export function defaultGrowth(): Growth { return {hp:0,atk:0,magical_atk:0,physical_def:0,magical_def:0}; }
export const BOOSTED_GROWTH_LEVEL = 160;
export const BOOSTED_GROWTH_MULTIPLIER = 3;
export function statsAtLevel(c: CharacterData, level = c.level): Stats {
 if (!Number.isInteger(level) || level < 1 || level > 180) throw Error('Level must be 1–180');
 const stats = Object.fromEntries(STAT_KEYS.map(k=>[k,c[k]])) as Stats;
 const boostedSteps = Math.max(0, level - BOOSTED_GROWTH_LEVEL + 1);
 const growthSteps = level - 1 + boostedSteps * (BOOSTED_GROWTH_MULTIPLIER - 1);
 for(const k of GROWTH_KEYS) stats[k] += c.growth[k]*growthSteps;
 stats.dps = normalAttackDamage(stats, c.type);
 return stats;
}
export const DPS_WEIGHTS = {
 strength: { atk: 1, magical_atk: 0.15 },
 agility: { atk: 1.1, magical_atk: 0.1 },
 intelligence: { atk: 0.5, magical_atk: 0.35 },
} as const satisfies Record<CharacterType, {atk:number; magical_atk:number}>;
export function calculateDPS(type: CharacterType, atk: number, magical_atk: number): number {
 const w = DPS_WEIGHTS[type];
 return Math.round(atk * w.atk + magical_atk * w.magical_atk);
}
export function normalAttackDamage(stats: Pick<Stats, 'atk' | 'magical_atk'> & {type?: CharacterType}, type: CharacterType = stats.type ?? 'strength'): number {
 return calculateDPS(type, stats.atk, stats.magical_atk);
}
export function characterAssets(id: string) {
 const base = `/res/units/${id}/${id}`;
 return { sam: `${base}-body.sam`, plist: `${base}-body.plist`, atlas: `${base}-body.png`, thumb: `${base}-thum.png` };
}
export type Basis = 'hp' | 'atk' | 'magical_atk' | 'dps';
export const TARGETS = ['self', 'one_ally', 'self_or_ally', 'all_allies', 'enemy', 'all_enemies'] as const;
export type Target = typeof TARGETS[number];
export const TARGET_LABELS: Record<Target,string> = {self:'Bản thân',one_ally:'Một đồng minh',self_or_ally:'Bản thân hoặc một đồng minh',all_allies:'Toàn bộ đồng minh',enemy:'Một kẻ địch',all_enemies:'Toàn bộ kẻ địch'};
export function effectTarget(spec: EffectSpec, definition: EffectDefinition): Target { return spec.target ?? definition.target; }
const STANDARD_EFFECTS: EffectDefinition[] = [
 {
  "id": "1.1",
  "name": "Sát thương theo ATK",
  "kind": "damage",
  "target": "enemy",
  "bases": [
   "atk"
  ],
  "percent": 100,
  "turns": 0,
  "periodic": false,
  "damageType": "physical"
 },
 {
  "id": "1.2",
  "name": "Sát thương theo MAGICAL_ATK",
  "kind": "damage",
  "target": "enemy",
  "bases": [
   "magical_atk"
  ],
  "percent": 100,
  "turns": 0,
  "periodic": false,
  "damageType": "magical"
 },
 {
  "id": "1.3",
  "name": "Sát thương theo DPS",
  "kind": "damage",
  "target": "enemy",
  "bases": [
   "dps"
  ],
  "percent": 100,
  "turns": 0,
  "periodic": false,
  "damageType": "unspecified"
 },
 {
  "id": "1.4",
  "name": "Sát thương theo HP",
  "kind": "damage",
  "target": "enemy",
  "bases": [
   "hp"
  ],
  "percent": 100,
  "turns": 0,
  "periodic": false,
  "damageType": "unspecified"
 },
 {
  "id": "1.5",
  "name": "Sát thương theo ATK mỗi lượt",
  "kind": "damage",
  "target": "enemy",
  "bases": [
   "atk"
  ],
  "percent": 100,
  "turns": 2,
  "periodic": true,
  "damageType": "physical"
 },
 {
  "id": "1.6",
  "name": "Sát thương theo MAGICAL_ATK mỗi lượt",
  "kind": "damage",
  "target": "enemy",
  "bases": [
   "magical_atk"
  ],
  "percent": 100,
  "turns": 2,
  "periodic": true,
  "damageType": "magical"
 },
 {
  "id": "1.7",
  "name": "Sát thương theo DPS mỗi lượt",
  "kind": "damage",
  "target": "enemy",
  "bases": [
   "dps"
  ],
  "percent": 100,
  "turns": 2,
  "periodic": true,
  "damageType": "unspecified"
 },
 {
  "id": "2.1",
  "name": "Hồi máu",
  "kind": "heal",
  "target": "self",
  "bases": [
   "hp",
   "atk",
   "magical_atk"
  ],
  "percent": 20,
  "turns": 2,
  "periodic": true
 },
 {
  "id": "2.4",
  "name": "Lá chắn",
  "kind": "shield",
  "target": "self",
  "bases": [
   "hp",
   "atk",
   "magical_atk"
  ],
  "percent": 20,
  "turns": 2,
  "periodic": false
 },
 {
  "id": "2.7",
  "name": "Miễn nhiễm sát thương một lượt",
  "kind": "immunity",
  "target": "self",
  "bases": [],
  "percent": 100,
  "turns": 2
 },
 {
  "id": "2.8",
  "name": "Tăng HP tối đa",
  "kind": "max_hp",
  "target": "self",
  "bases": [],
  "percent": 200,
  "turns": 2
 },
 {
  "id": "3.1",
  "name": "Choáng",
  "kind": "control",
  "target": "enemy",
  "bases": [],
  "percent": 0,
  "turns": 1,
  "control": "stun"
 },
 {
  "id": "3.2",
  "name": "Câm lặng",
  "kind": "control",
  "target": "enemy",
  "bases": [],
  "percent": 0,
  "turns": 1,
  "control": "silence"
 },
 {
  "id": "3.3",
  "name": "Mê hoặc",
  "kind": "control",
  "target": "enemy",
  "bases": [],
  "percent": 0,
  "turns": 1,
  "control": "charm"
 },
 {
  "id": "4.1",
  "name": "Giảm physical_def",
  "kind": "debuff",
  "target": "enemy",
  "bases": [],
  "percent": 25,
  "turns": 2,
  "stat": "physical_def"
 },
 {
  "id": "4.2",
  "name": "Giảm magical_def",
  "kind": "debuff",
  "target": "enemy",
  "bases": [],
  "percent": 25,
  "turns": 2,
  "stat": "magical_def"
 },
 {
  "id": "4.3",
  "name": "Giảm evade",
  "kind": "debuff",
  "target": "enemy",
  "bases": [],
  "percent": 25,
  "turns": 2,
  "stat": "evade"
 },
 {
  "id": "4.4",
  "name": "Giảm skill_evade",
  "kind": "debuff",
  "target": "enemy",
  "bases": [],
  "percent": 25,
  "turns": 2,
  "stat": "skill_evade"
 },
 {
  "id": "4.5",
  "name": "Giảm hit_rate",
  "kind": "debuff",
  "target": "enemy",
  "bases": [],
  "percent": 25,
  "turns": 2,
  "stat": "hit_rate"
 },
 {
  "id": "4.6",
  "name": "Giảm skill_hit_rate",
  "kind": "debuff",
  "target": "enemy",
  "bases": [],
  "percent": 25,
  "turns": 2,
  "stat": "skill_hit_rate"
 },
 {
  "id": "4.7",
  "name": "Giảm healing_received",
  "kind": "debuff",
  "target": "enemy",
  "bases": [],
  "percent": 25,
  "turns": 2,
  "stat": "healing_received"
 },
 {
  "id": "4.8",
  "name": "Giảm speed",
  "kind": "debuff",
  "target": "enemy",
  "bases": [],
  "percent": 25,
  "turns": 2,
  "stat": "speed"
 }
,
  {
    "id": "4.9",
    "name": "Phá khiên",
    "kind": "shield_break",
    "target": "enemy",
    "bases": [],
    "percent": 0,
    "turns": 2,
    "description": "Không thể tạo khiên chắn sát thương hoặc khiên HP."
  },
  {
    "id": "5.1",
    "name": "Giải 1 debuff",
    "kind": "cleanse",
    "target": "one_ally",
    "bases": [],
    "percent": 0,
    "turns": 0,
    "description": "Giải một debuff, không giải khống chế.",
    "cleanseCount": 1,
    "excludeControl": true
  },
  {
    "id": "5.2",
    "name": "Xuyên thấu",
    "kind": "penetration",
    "target": "self",
    "bases": [],
    "percent": 0,
    "turns": 2,
    "description": "Bỏ qua 50% phòng thủ vật lý và phép, bỏ qua khiên.",
    "defIgnorePercent": 50,
    "bypassShield": true
  },
  {
    "id": "5.3",
    "name": "Taunt",
    "kind": "taunt",
    "target": "self",
    "bases": [],
    "percent": 0,
    "turns": 2,
    "description": "Thu hút mọi nguồn sát thương; AoE nhận 50% × 5 sát thương.",
    "aoeMultiplier": 2.5
  },
  {
    "id": "6.1",
    "name": "Water weakness",
    "kind": "weakness",
    "target": "enemy",
    "bases": [],
    "percent": 0,
    "turns": 2,
    "description": "Chịu thêm 100% sát thương từ nhân vật hệ water.",
    "weaknessElement": "water",
    "damageTakenMultiplier": 2
  },
  {
    "id": "6.2",
    "name": "Fire weakness",
    "kind": "weakness",
    "target": "enemy",
    "bases": [],
    "percent": 0,
    "turns": 2,
    "description": "Chịu thêm 100% sát thương từ nhân vật hệ fire.",
    "weaknessElement": "fire",
    "damageTakenMultiplier": 2
  },
  {
    "id": "6.3",
    "name": "Wood weakness",
    "kind": "weakness",
    "target": "enemy",
    "bases": [],
    "percent": 0,
    "turns": 2,
    "description": "Chịu thêm 100% sát thương từ nhân vật hệ wood.",
    "weaknessElement": "wood",
    "damageTakenMultiplier": 2
  },
  {
    "id": "6.4",
    "name": "Light weakness",
    "kind": "weakness",
    "target": "enemy",
    "bases": [],
    "percent": 0,
    "turns": 2,
    "description": "Chịu thêm 100% sát thương từ nhân vật hệ light.",
    "weaknessElement": "light",
    "damageTakenMultiplier": 2
  },
  {
    "id": "6.5",
    "name": "Dark weakness",
    "kind": "weakness",
    "target": "enemy",
    "bases": [],
    "percent": 0,
    "turns": 2,
    "description": "Chịu thêm 100% sát thương từ nhân vật hệ dark.",
    "weaknessElement": "dark",
    "damageTakenMultiplier": 2
  }
,
{
  "id": "4.10",
  "name": "Giảm critical rate",
  "kind": "debuff",
  "target": "enemy",
  "bases": [],
  "percent": 10,
  "turns": 2,
  "stat": "critical_rate"
},
{
  "id": "7.1",
  "name": "Tăng critical rate",
  "kind": "buff",
  "target": "self",
  "bases": [],
  "percent": 10,
  "turns": 2,
  "stat": "critical_rate"
},
{
  "id": "7.2",
  "name": "Tăng critical damage",
  "kind": "buff",
  "target": "self",
  "bases": [],
  "percent": 10,
  "turns": 2,
  "stat": "critical_damage"
},
{
  "id": "7.3",
  "name": "Tăng DPS",
  "kind": "buff",
  "target": "self",
  "bases": [],
  "percent": 10,
  "turns": 2,
  "stat": "dps"
}
, {id:'7.4',name:'Tăng speed',kind:'buff',target:'self',bases:[],percent:25,turns:2,stat:'speed'},
 {id:'7.5',name:'Tăng evade',kind:'buff',target:'self',bases:[],percent:20,turns:2,stat:'evade'},
 {id:'7.6',name:'Tăng skill evade',kind:'buff',target:'self',bases:[],percent:20,turns:2,stat:'skill_evade'},
 {id:'7.7',name:'Phản sát thương vật lý',kind:'damage_reflect',target:'self',bases:[],percent:20,turns:2,damageType:'physical'},
 {id:'5.6',name:'Hồi mineral ngay',kind:'mineral_restore',target:'self',bases:[],percent:2,turns:0,description:'Hồi {x} mineral cho phe ta ngay lập tức. {x} = trường Hệ số.'},
 {id:'5.7',name:'Hồi mineral theo lượt',kind:'mineral_restore',target:'self',bases:[],percent:1,turns:2,periodic:true,description:'Hồi {x} mineral cho phe ta vào đầu mỗi lượt của người mang hiệu ứng, kéo dài {y} lượt. {x} = Hệ số, {y} = Số lượt.'},
 {id:'5.8',name:'Hóa giải khống chế',kind:'cleanse_control',target:'self_or_ally',bases:[],percent:0,turns:0,description:'Hóa giải ngay lập tức mọi khống chế (Choáng, Câm lặng, Mê hoặc) đang có trên mục tiêu.'},
 {id:'7.8',name:'Miễn nhiễm khống chế',kind:'control_immunity',target:'self',bases:[],percent:0,turns:2,description:'Miễn nhiễm mọi khống chế (Choáng, Câm lặng, Mê hoặc) trong {y} lượt.'},
];
export function migrateGameData(d: GameData): GameData {
 d.enemies ??= [];
 // Restore distinct effect IDs from v1.4's merged representation.
 const v14 = d.version === 5;
 if(v14) {
  const restore = (list: EffectSpec[]) => { for(const e of list ?? []) {
   const old = e as EffectSpec & {periodic?:boolean; damageType?:string; control?:string; stat?:string};
   if(e.effect_id==='1.1') {
    const basis=e.basis ?? 'atk';
    const ids: Record<string,string> = old.periodic ? {atk:'1.5',magical_atk:'1.6',dps:'1.7'} : {atk:'1.1',magical_atk:'1.2',dps:'1.3',hp:'1.4'};
    if(!ids[basis]) throw Error('Không thể tự chuyển sát thương HP theo lượt từ v1.4: cần chỉnh lại effect trước khi chuyển.');
    e.effect_id=ids[basis];
   } else if(e.effect_id==='3.1') e.effect_id=({stun:'3.1',silence:'3.2',charm:'3.3'} as Record<string,string>)[old.control ?? 'stun'] ?? e.effect_id;
   else if(e.effect_id==='4.1') e.effect_id=STANDARD_EFFECTS.find(x=>x.kind==='debuff'&&x.stat===(old.stat??'physical_def'))?.id ?? e.effect_id;
  }};
  for(const skill of d.skills ?? []) {restore(skill.effects); if(skill.upgrade?.effects) restore(skill.upgrade.effects);}
  for(const a of d.abilities ?? []) for(const r of a.rules ?? []) if(r.kind==='effect') restore([r.effect]);
  // Merged defaults cannot be reliably split; restore standard definitions.
  const reset=new Set(['1.1','3.1','4.1']);
  d.effects=d.effects.filter(x=>!reset.has(x.id));
 }
 const aliases: Record<string,Target> = {ally_one:'one_ally',enemy_one:'enemy'};
 const normalize = (t: Target): Target => aliases[t] ?? t;
 for(const def of d.effects ?? []) def.target = normalize(def.target);
 const merged: Record<string, {id:string; target:Target}> = {
  '2.2': {id:'2.1',target:'one_ally'}, '2.3': {id:'2.1',target:'all_allies'},
  '2.5': {id:'2.4',target:'one_ally'}, '2.6': {id:'2.4',target:'all_allies'},
 };
 const migrate = (list: EffectSpec[]) => {for(const e of list ?? []) {
  const def = d.effects.find(x=>x.id===e.effect_id);
  const alias = merged[e.effect_id];
  if(e.target !== undefined) e.target=normalize(e.target);
  else if(def) e.target=def.target;
  else if(alias) e.target=alias.target;
  if(alias) e.effect_id=alias.id;
 }};
 for(const skill of d.skills ?? []) {migrate(skill.effects); if(skill.upgrade?.effects) migrate(skill.upgrade.effects);}
 for(const ability of d.abilities ?? []) for(const rule of ability.rules ?? []) if(rule.kind==='effect') migrate([rule.effect]);
 for(const c of [...(d.characters ?? []),...(d.enemies ?? [])]) if(c.statusCaster) migrate(c.statusCaster);
 // Consolidate definitions only after migrating all references.
 for(const [id, name] of [['2.1','Hồi máu'],['2.4','Lá chắn']]) {
  let def=d.effects.find(x=>x.id===id);
  if(!def) {
   const old=d.effects.find(x=>merged[x.id]?.id===id);
   if(old) {def={...old,id,target:'self'};d.effects.push(def);}
  }
  if(def) def.name=name;
 }
 d.effects=d.effects.filter(x=>!merged[x.id]);
 for(const c of [...(d.characters ?? []), ...d.enemies]) {
  c.rarity ??= 'R'; c.type ??= 'strength'; c.element ??= 'wood';
  c.growth = {...defaultGrowth(), ...c.growth};
  if (CHARACTER_TYPES.includes(c.type)) c.dps = normalAttackDamage(c, c.type);
  c.critical_rate ??= 0; c.critical_damage ??= 150;
 }
 // Fill missing standard definitions without overwriting existing custom defaults.
 for(const def of STANDARD_EFFECTS) if(!d.effects.some(x=>x.id===def.id)) d.effects.push(structuredClone(def));
 d.effects.sort((a,b)=>a.id.localeCompare(b.id,undefined,{numeric:true}));
 // Add new abilities without overwriting existing catalog entries or IDs.
 for(const ability of NEW_ABILITIES) {
  if(d.abilities.some(a=>a.name===ability.name || a.rules?.some(r=>r.kind===ability.rules[0]?.kind && (r.kind!=='deploy_stun' || (ability.rules[0]?.kind==='deploy_stun' && r.enemyType===ability.rules[0].enemyType))))) continue;
  let id=ability.id; if(d.abilities.some(a=>a.id===id)){id='ability_'+ability.name.toLowerCase().replace(/[^a-z0-9]+/g,'_');while(d.abilities.some(a=>a.id===id))id+='_new';}
  d.abilities.push({...structuredClone(ability),id});
 }
 for(const s of d.skills) if(s.id==='hsk1626_cony' && ['u1627e-cony','u1276e-cony'].includes(s.character_id) && s.extraAnimations===undefined) s.extraAnimations=[{asset:'/res/units/u1627e-cony/u1627e-cony-bul3',scale:1,x:0,y:0}];
 for (const a of BARRIER_ABILITIES) {
  if (d.abilities.some(x=>x.name.toLowerCase()===a.name.toLowerCase())) continue;
  let id=a.id; while(d.abilities.some(x=>x.id===id)) id+='_new';
  d.abilities.push({...structuredClone(a),id});
 }
 d.version=9; return d;
}
export type Asset = string;
export type EffectKind = 'damage' | 'heal' | 'shield' | 'immunity' | 'max_hp' | 'control' | 'debuff' | 'shield_break' | 'cleanse' | 'penetration' | 'taunt' | 'weakness' | 'buff' | 'reset_skill_cooldown' | 'extra_turn' | 'damage_reflect' | 'mineral_restore' | 'cleanse_control' | 'control_immunity';
export interface EffectDefinition { asset?:Asset; description?:string; cleanseCount?:number; excludeControl?:boolean; defIgnorePercent?:number; bypassShield?:boolean; aoeMultiplier?:number; weaknessElement?:Element; damageTakenMultiplier?:number; id: string; name: string; kind: EffectKind; target: Target; bases: Basis[]; percent: number; turns: number; stat?: Stat | 'healing_received'; control?: 'stun'|'silence'|'charm'; periodic?: boolean; damageType?: 'physical'|'magical'|'unspecified'; }
export interface EffectSpec { effect_id: string; percent: number; turns: number; basis?: Basis; target?: Target; }
export interface SkillExtraAnimation { asset: string; clip?: string; x?: number; y?: number; scale?: number; }
export function extraAnimationAssets(path:string) {
 const raw=path.trim().replace(/\\/g,"/");
 const i=raw.lastIndexOf("/public/");
 const base=(i>=0?raw.slice(i+7):raw.replace(/^public\//,"/")).replace(/\.(sam|plist|png)$/i,"");
 if(!base.startsWith("/")||base.startsWith("//")||base.split("/").slice(1).some(p=>!p||p==="."||p===".."||/[:?#]/.test(p))) throw Error("Invalid extra animation asset: "+path);
 return {sam:base+".sam",plist:base+".plist",atlas:base+".png"};
}
export interface SkillData { moveToTarget?: boolean; extraAnimations?: SkillExtraAnimation[]; id: string; asset: Asset; cost: number; name: string; character_id: string; cooldown: number; description: string; effects: EffectSpec[]; upgrade?: { level: 160; moveToTarget?: boolean; extraAnimations?: SkillExtraAnimation[]; cost?: number; cooldown?: number; description?: string; effects?: EffectSpec[] }; }
export const ABILITY_TRIGGERS = ['turn_start','on_defeat','battle_start','before_attack','after_normal_attack','after_damage_taken','after_damage_dealt','passive'] as const;
export type Trigger = typeof ABILITY_TRIGGERS[number];
export type AbilityRule =
  | { kind:'skill_cost_increase'; amount:number; count:number; target:'random_enemies'; duration:number }
  | { kind:'revive'; chance:number; hpPercent:number; maxUses:number }
  | { kind:'damage_guard'; target:'self'|'all_allies'; reduction:number; debuffEvade:number; turns:number; excludeSelf?:boolean; breakOnPierce:boolean }
  | { kind:'mineral_steal'; amount:number }
  | { kind:'speed_reduce'; target:'fastest_enemy'; percent:number; turns:number|null; stacking:'reselect_fastest' }
  | { kind:'shield_pierce'; normalDefIgnore:number; skillDefIgnore:number; bypassDamageShield:boolean; guardBreak:'next_turn' }
  | { kind:'accuracy_boost'; hitRate:number; skillHitRate:number }
  | { kind:'deploy_stun'; enemyType:CharacterType; turns:number; target:'all_matching_enemies' }
  | { kind:'berserk'; hp:number; attackIncreasePercent:number; turns:number; damageImmune:boolean; bypassByShieldPierce:boolean; permanentDeath:boolean; maxUses:number }
  | { kind:'last_attack'; randomSkill:boolean; ignoreCooldown:boolean; ignoreCost:boolean; maxUses:number }
  | { kind:'mineral_restore'; amount:number }
  | { kind:'iron_body'; thresholdPercent:number; maxHpHealPercent:number; missingHpHealPercent:number }
  | { kind:'lifesteal'; damagePercent:number }
  | { kind:'conditional_defense'; basePercent:number; shieldedPercent:number }
  | { kind:'initial_shield'; maxHpPercent:number }
  | { kind:'until_first_turn_immunity'; damageImmune:boolean }
  | { kind:'speed_boost'; percent:number }
  | { kind:'skill_evade_boost'; percent:number }
  | { kind:'status_caster' } // hiệu ứng nhận khi kích hoạt lấy từ CharacterData.statusCaster (riêng từng nhân vật)
  | { kind:'effect'; effect:EffectSpec };
export interface AbilityData { id:string; name:string; asset:Asset; description:string; cooldown:number; trigger:Trigger; rules:AbilityRule[]; }
export const BARRIER_ABILITIES: AbilityData[] = [
 {id:'21',name:'Skill Barrier',asset:'',description:'Tăng Skill Evade 50 điểm phần trăm.',cooldown:0,trigger:'passive',rules:[{kind:'skill_evade_boost',percent:50}]},
 {id:'22',name:'Skill Barrier+',asset:'',description:'Tăng Skill Evade 70 điểm phần trăm.',cooldown:0,trigger:'passive',rules:[{kind:'skill_evade_boost',percent:70}]},
];
export const NEW_ABILITIES: AbilityData[] = [
 {id:'8',name:'Eagle Eyes',asset:'',description:'Tăng Hit Rate 10 điểm phần trăm và Skill Hit Rate 30 điểm phần trăm.',cooldown:0,trigger:'battle_start',rules:[{kind:'accuracy_boost',hitRate:10,skillHitRate:30}]},
 ...CHARACTER_TYPES.map((enemyType,i):AbilityData=>({id:String(9+i),name:'Deploy Stun: '+enemyType[0]!.toUpperCase()+enemyType.slice(1),asset:'',description:`Đầu lượt: choáng mọi kẻ địch hệ type ${enemyType} trong 1 lượt; CD 4 lượt.`,cooldown:4,trigger:'turn_start',rules:[{kind:'deploy_stun',enemyType,turns:1,target:'all_matching_enemies'}]})),
 {id:'12',name:'Berserk',asset:'',description:'Hồi sinh với 1 HP, tăng 300% ATK và Magical ATK, miễn sát thương 2 lượt (Shield Pierce xuyên được), sau đó chết vĩnh viễn.',cooldown:0,trigger:'on_defeat',rules:[{kind:'berserk',hp:1,attackIncreasePercent:300,turns:2,damageImmune:true,bypassByShieldPierce:true,permanentDeath:true,maxUses:1}]},
 {id:'13',name:'Last Attack',asset:'',description:'Khi bị hạ gục, thi triển một kỹ năng ngẫu nhiên, bỏ qua hồi chiêu và chi phí khoáng sản.',cooldown:0,trigger:'on_defeat',rules:[{kind:'last_attack',randomSkill:true,ignoreCooldown:true,ignoreCost:true,maxUses:1}]},
 {id:'14',name:'Mineral Restore',asset:'',description:'Hồi thêm 1 khoáng sản sau mỗi đòn đánh thường.',cooldown:0,trigger:'after_normal_attack',rules:[{kind:'mineral_restore',amount:1}]},
];
// Opt-in catalog additions: never overwrite entries or modify the saved JSON.
export const EXTRA_ABILITY_PRESETS: AbilityData[] = [
 {id:'15',name:'Iron Body',asset:'',description:'Sau khi chịu sát thương, nếu còn sống và HP dưới 50%, hồi 20% HP tối đa + 10% HP đã mất. CD 3 lượt.',cooldown:3,trigger:'after_damage_taken',rules:[{kind:'iron_body',thresholdPercent:50,maxHpHealPercent:20,missingHpHealPercent:10}]},
 {id:'16',name:'Vampire',asset:'',description:'Hồi HP bằng 20% sát thương thực tế gây lên HP đối thủ.',cooldown:0,trigger:'after_damage_dealt',rules:[{kind:'lifesteal',damagePercent:20}]},
 {id:'17',name:'Sturdy',asset:'',description:'Tăng Physical DEF và Magical DEF 10%; nếu đang có khiên, tăng 20% thay cho 10%.',cooldown:0,trigger:'passive',rules:[{kind:'conditional_defense',basePercent:10,shieldedPercent:20}]},
 {id:'18',name:'Toughees',asset:'',description:'Khi bắt đầu trận, nhận khiên bằng 20% HP tối đa.',cooldown:0,trigger:'battle_start',rules:[{kind:'initial_shield',maxHpPercent:20}]},
 {id:'19',name:'Covert Action',asset:'',description:'Miễn sát thương từ đầu trận đến ngay trước khi bắt đầu lượt đầu tiên của bản thân.',cooldown:0,trigger:'battle_start',rules:[{kind:'until_first_turn_immunity',damageImmune:true}]},
 {id:'20',name:'Haste',asset:'',description:'Tăng Speed bản thân 25%.',cooldown:0,trigger:'passive',rules:[{kind:'speed_boost',percent:25}]},
 {id:'23',name:'Status Caster',asset:'',description:'Khi bắt đầu trận, nhận thêm các hiệu ứng được chọn riêng cho từng nhân vật (chỉnh ở mục Status Caster của nhân vật).',cooldown:0,trigger:'battle_start',rules:[{kind:'status_caster'}]},
];
export const EXTRA_EFFECT_PRESETS: EffectDefinition[] = [
 {id:'5.4',name:'Reset Skill Cooldown',kind:'reset_skill_cooldown',target:'self',bases:[],percent:0,turns:0,description:'Đưa cooldown cả hai skill của mục tiêu về 0 ngay lập tức.'},
 {id:'5.5',name:'Extra Turn',kind:'extra_turn',target:'self',bases:[],percent:0,turns:0,description:'Nhận thêm một lượt hành động ngay sau lượt hiện tại.'},
];
export function isInstantEffect(kind:EffectKind):boolean {return kind==='reset_skill_cooldown'||kind==='extra_turn'||kind==='cleanse_control';}
/** Tức thời theo định nghĩa: gồm các kind tức thời và 'Hồi mineral ngay' (mineral_restore không periodic). Hệ số của loại này mang số mineral nên không bắt buộc = 0. */
export function isInstantDef(def:{kind:EffectKind; periodic?:boolean}|undefined):boolean {return Boolean(def)&&(isInstantEffect(def!.kind)||(def!.kind==='mineral_restore'&&!def!.periodic));}
export function addExtraCombatPresets(d:GameData):{added:number; conflicts:string[]} {
 let added=0; const conflicts:string[]=[];
 for(const a of EXTRA_ABILITY_PRESETS){
  if(d.abilities.some(x=>x.name.toLowerCase()===a.name.toLowerCase()))continue;
  let id=a.id; if(d.abilities.some(x=>x.id===id)){id='ability_'+a.name.toLowerCase().replace(/[^a-z0-9]+/g,'_');let n=2;const base=id;while(d.abilities.some(x=>x.id===id))id=base+'_'+n++;}
  d.abilities.push({...structuredClone(a),id});added++;
 }
 for(const e of EXTRA_EFFECT_PRESETS){
  if(d.effects.some(x=>x.kind===e.kind))continue;
  if(d.effects.some(x=>x.id===e.id)){conflicts.push(e.id+' · '+e.name);continue;}
  d.effects.push(structuredClone(e));added++;
 }
 d.effects.sort((a,b)=>a.id.localeCompare(b.id,undefined,{numeric:true}));return {added,conflicts};
}
export interface CharacterData extends Stats { flipX?: boolean; attackMoveToTarget?: boolean; rarity:Rarity; type:CharacterType; element:Element; growth:Growth; id:string; name:string; level:number; asset:Asset; skill:string[]; ability:string[]; /** Hiệu ứng riêng của nhân vật cho ability Status Caster. */ statusCaster?:EffectSpec[]; }
export type EnemyData = CharacterData;
export interface GameData { version:number; characters:CharacterData[]; enemies:EnemyData[]; skills:SkillData[]; abilities:AbilityData[]; effects:EffectDefinition[]; }
export class Effect { readonly definition:EffectDefinition; constructor(definition:EffectDefinition) {this.definition=definition;} resolve(spec:EffectSpec, caster:Stats) { const basis=spec.basis ?? this.definition.bases[0]; return basis ? caster[basis]*spec.percent/100 : spec.percent; } }
export class Skill { readonly data:SkillData; constructor(data:SkillData) {this.data=data;} atLevel(level:number):SkillData { const {upgrade,...base}=this.data; if(level<160 || !upgrade) return {...base}; const {level:_,...changes}=upgrade; return {...base,...changes}; } }
export class Ability { readonly data:AbilityData; constructor(data:AbilityData) {this.data=data;} }
export class Character { readonly data:CharacterData; private readonly catalog:GameData; constructor(data:CharacterData,catalog:GameData) {this.data=data;this.catalog=catalog;} get stats(){return statsAtLevel(this.data);} statsAtLevel(level:number){return statsAtLevel(this.data,level);} get skills(){ return this.data.skill.map(id=>{const s=this.catalog.skills.find(s=>s.id===id); if(!s) throw Error(`Missing skill ${id}`); return new Skill(s).atLevel(this.data.level);}); } get abilities(){return this.data.ability.map(id=>{const a=this.catalog.abilities.find(a=>a.id===id); if(!a) throw Error(`Missing ability ${id}`); return new Ability(a);});} }
export class Enemy extends Character { readonly faction = 'pve' as const; }
export type PvEEnemyData = EnemyData;
export class PvEEnemy extends Enemy {}
export function getPvEEnemy(catalog:GameData,id:string):PvEEnemy {
 const enemy=catalog.enemies.find(e=>e.id===id);
 if(!enemy) throw Error(`Missing PvE enemy ${id}`);
 return new PvEEnemy(enemy,catalog);
}
export async function loadGameData(url='/data/game-data.json'):Promise<GameData>{const r=await fetch(url);if(!r.ok)throw Error(`HTTP ${r.status}: ${url}`);const d=migrateGameData(await r.json() as GameData);const errors=validate(d);if(errors.length)throw Error(errors.join('\n'));return d;}
export function validate(d:GameData):string[]{
 const errors:string[]=[]; const fail=(s:string)=>errors.push(s);
 if(!d || !['characters','enemies','skills','abilities','effects'].every(k=>Array.isArray(d[k as keyof GameData])))return ['Invalid catalog structure'];
 for(const key of ['characters','enemies','skills','abilities','effects'] as const){const ids=new Set<string>();for(const item of d[key]){if(typeof item.id!=='string'||!item.id.trim()||ids.has(item.id))fail(`${key}: invalid/duplicate ID ${item.id}`);ids.add(item.id);if(!item.name?.trim())fail(`${key}/${item.id}: missing name`);}}
 const nonneg=(v:number)=>Number.isFinite(v)&&v>=0;
 const integer=(v:number)=>nonneg(v)&&Number.isInteger(v);
 const specs=(list:EffectSpec[],owner:string)=>{if(!Array.isArray(list)){fail(`${owner}: effects must be array`);return;}for(const e of list){const def=d.effects.find(x=>x.id===e.effect_id);if(!def){fail(`${owner}: missing effect ${e.effect_id}`);continue;}if(!TARGETS.includes(effectTarget(e,def)))fail(`${owner}: invalid target ${e.target}`);if(!nonneg(e.percent)||!integer(e.turns))fail(`${owner}: invalid percent/turns`);if(def.bases.length&&(!e.basis||!def.bases.includes(e.basis)))fail(`${owner}: invalid basis for ${e.effect_id}`);if(isInstantEffect(def.kind)&&(e.turns!==0||e.percent!==0))fail(`${owner}: instant effect ${e.effect_id} requires percent/turns = 0`);if(def.kind==='mineral_restore'&&(!Number.isInteger(e.percent)||(!def.periodic&&e.turns!==0)))fail(`${owner}: mineral effect ${e.effect_id} requires integer amount${def.periodic?'':' and turns = 0'}`);if((def.periodic||(def.kind!=='damage'&&def.kind!=='cleanse'&&!isInstantDef(def)))&&e.turns<1)fail(`${owner}: duration must be >= 1`);}};
 const unitIds=new Set<string>();
 for(const c of [...d.characters,...d.enemies]){if(c.flipX!==undefined&&typeof c.flipX!=='boolean')fail(`${c.id}: invalid flipX`);if(c.attackMoveToTarget!==undefined&&typeof c.attackMoveToTarget!=='boolean')fail(`${c.id}: invalid attackMoveToTarget`);if(unitIds.has(c.id))fail(`${c.id}: duplicate character/enemy ID`);unitIds.add(c.id);if(!integer(c.level)||c.level<1||c.level>180)fail(`${c.id}: level 1–180`);for(const k of STAT_KEYS)if(!nonneg(c[k]))fail(`${c.id}: invalid ${k}`);if(!RARITIES.includes(c.rarity))fail(`${c.id}: invalid rarity`);if(!CHARACTER_TYPES.includes(c.type))fail(`${c.id}: invalid type`);if(!ELEMENTS.includes(c.element))fail(`${c.id}: invalid element`);for(const k of GROWTH_KEYS)if(!nonneg(c.growth?.[k]))fail(`${c.id}: invalid growth ${k}`);if(c.critical_rate>100)fail(`${c.id}: critical rate must be 0–100`);if(c.critical_damage<100)fail(`${c.id}: critical damage must be >= 100`);if(c.hp<=0)fail(`${c.id}: HP must be > 0`);if(!Array.isArray(c.skill)||c.skill.length<(d.enemies.includes(c)?1:2)||c.skill.length>2||new Set(c.skill).size!==c.skill.length)fail(`${c.id}: requires ${d.enemies.includes(c)?"1–2":"2"} distinct skills`);else for(const id of c.skill)if(!d.skills.some(s=>s.id===id&&s.character_id===c.id))fail(`${c.id}: invalid skill ${id}`);if(!Array.isArray(c.ability)||c.ability.length>2||new Set(c.ability).size!==c.ability.length)fail(`${c.id}: invalid ability list (maximum 2 distinct abilities)`);else for(const id of c.ability)if(!d.abilities.some(a=>a.id===id))fail(`${c.id}: missing ability ${id}`);}
 const extras=(list:SkillExtraAnimation[]|undefined,owner:string)=>{if(list===undefined)return;if(!Array.isArray(list)){fail(owner+': extraAnimations must be array');return;}for(const e of list){try{extraAnimationAssets(e.asset);if(e.clip!==undefined&&typeof e.clip!=='string')throw Error('clip');if(e.scale!==undefined&&(!Number.isFinite(e.scale)||e.scale<=0))throw Error('scale');for(const v of [e.x,e.y])if(v!==undefined&&!Number.isFinite(v))throw Error('offset');}catch{fail(owner+': invalid extra animation');}}};
 for(const c of [...d.characters,...d.enemies])if(c.statusCaster!==undefined)specs(c.statusCaster,c.id+' statusCaster');
 for(const s of d.skills){for(const flag of [s.moveToTarget,s.upgrade?.moveToTarget])if(flag!==undefined&&typeof flag!=='boolean')fail(`${s.id}: invalid moveToTarget`);extras(s.extraAnimations,s.id);extras(s.upgrade?.extraAnimations,s.id+' upgrade');if(![...d.characters,...d.enemies].some(c=>c.id===s.character_id))fail(`${s.id}: missing character/enemy`);if(!integer(s.cost)||!integer(s.cooldown))fail(`${s.id}: invalid cost/cooldown`);specs(s.effects,s.id);if(s.upgrade){if(s.upgrade.level!==160)fail(`${s.id}: upgrade level must be 160`);if(s.upgrade.cost!==undefined&&!integer(s.upgrade.cost))fail(`${s.id}: invalid upgrade cost`);if(s.upgrade.cooldown!==undefined&&!integer(s.upgrade.cooldown))fail(`${s.id}: invalid upgrade cooldown`);if(s.upgrade.effects)specs(s.upgrade.effects,s.id+' upgrade');}}
 for(const e of d.effects){if(!TARGETS.includes(e.target))fail(`${e.id}: invalid default target`);if(!nonneg(e.percent)||!integer(e.turns)||!Array.isArray(e.bases))fail(`${e.id}: invalid effect definition`);if(isInstantEffect(e.kind)&&(e.percent!==0||e.turns!==0||e.bases.length))fail(`${e.id}: invalid instant effect defaults`);if(e.kind==='mineral_restore'&&(!Number.isInteger(e.percent)||e.bases.length||(!e.periodic&&e.turns!==0)))fail(`${e.id}: invalid mineral effect defaults`);}
 for(const a of d.abilities){if(!ABILITY_TRIGGERS.includes(a.trigger)||!integer(a.cooldown)||!Array.isArray(a.rules))fail(`${a.id}: invalid cooldown/rules`);else for(const r of a.rules){if(r.kind==='effect')specs([r.effect],a.id);else if(r.kind==='status_caster'){/* hiệu ứng nằm ở từng nhân vật */}else if(r.kind==='skill_evade_boost'){if(a.trigger!=='passive'||!nonneg(r.percent)||r.percent>100)fail(`${a.id}: skill evade boost requires passive and percent 0–100`);}else if(['iron_body','lifesteal','conditional_defense','initial_shield','until_first_turn_immunity','speed_boost'].includes(r.kind)){
 const expected=EXTRA_ABILITY_PRESETS.find(x=>x.rules[0]?.kind===r.kind)!;if(a.trigger!==expected.trigger)fail(`${a.id}: ${r.kind} requires ${expected.trigger}`);
 for(const [k,v] of Object.entries(expected.rules[0]!)){if(k==='kind')continue;const actual=(r as unknown as Record<string,unknown>)[k];if(typeof v==='number'&&(typeof actual!=='number'||!nonneg(actual)))fail(`${a.id}: invalid ${k}`);if(typeof v==='boolean'&&typeof actual!=='boolean')fail(`${a.id}: invalid ${k}`);}
 if(r.kind==='iron_body'&&r.thresholdPercent>100)fail(`${a.id}: threshold must be <= 100`);
 }}}
 return errors;
}

export type EffectVisualCategory = 'buff' | 'debuff' | 'control';

export const EFFECT_BG_ASSETS: Record<EffectVisualCategory, string> = {
    buff: '/res/effects/green-bg.png',
    debuff: '/res/effects/red-bg.png',
    control: '/res/effects/purple-bg.png',
};

export function resolveEffectCategory(kind: EffectKind): EffectVisualCategory {
    if (kind === 'control') return 'control';
    if (kind === 'debuff' || kind === 'shield_break' || kind === 'weakness') {
        return 'debuff';
    }
    return 'buff';
}

export function effectComposedIconAsset(effectId: string): string {
    return `/res/effects/icons/${effectId}.png`;
}
