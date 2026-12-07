import { ELEMENTS, type Element, type Stat } from './models';
export type TeamBuff =
 | {kind:'regen'|'shield'; percent:number; turns:number}
 | {kind:'stat'; stats: readonly Stat[]; percent:number; turns:number}
 | {kind:'control_immunity'; turns:number};
export type TeamTier = 2|3|5;
export interface TeamBonus { element:Element; tier:TeamTier; buffs:TeamBuff[]; }
const stat = (stats:readonly Stat[],percent:number,turns:number):TeamBuff=>({kind:'stat',stats,percent,turns});
const def = ['physical_def','magical_def'] as const;
const atk = ['atk','magical_atk'] as const;
export const TEAM_BUFFS:Record<Element,Record<TeamTier,TeamBuff[]>> = {
 wood:{2:[{kind:'regen',percent:15,turns:3}],3:[{kind:'regen',percent:20,turns:3}],5:[{kind:'regen',percent:25,turns:3},{kind:'shield',percent:20,turns:3}]},
 water:{2:[stat(['speed'],7,2)],3:[stat(['speed'],10,2)],5:[stat(['speed'],15,2),stat(def,10,2)]},
 fire:{2:[stat(atk,10,3)],3:[stat(atk,15,3)],5:[stat(atk,20,3),stat(['skill_hit_rate'],10,3)]},
 light:{2:[stat(def,10,3),stat(['speed'],10,3)],3:[stat(def,15,3),stat(['speed'],10,3)],5:[stat(def,20,3),stat(['speed'],10,3)]},
 dark:{2:[stat(def,10,3),{kind:'control_immunity',turns:1}],3:[stat(def,15,3),{kind:'control_immunity',turns:1}],5:[stat(def,20,3),{kind:'control_immunity',turns:1}]},
};
export function teamBonuses(team:readonly {element:Element}[]):TeamBonus[]{
 if(team.length>5)throw Error('Team maximum 5');
 return ELEMENTS.flatMap(element=>{const n=team.filter(c=>c.element===element).length;const tier=n>=5?5:n>=3?3:n>=2?2:0;return tier?[{element,tier,buffs:structuredClone(TEAM_BUFFS[element][tier])}]:[];});
}
export function buffsForMember(member:{element:Element},team:readonly {element:Element}[]):TeamBuff[]{return teamBonuses(team).find(b=>b.element===member.element)?.buffs??[];}
export function describeTeamBuff(b:TeamBuff):string {if(b.kind==='control_immunity')return `Miễn nhiễm khống chế · ${b.turns} lượt`;if(b.kind==='stat')return `+${b.percent}% ${b.stats.join(' + ')} · ${b.turns} lượt`;return `${b.kind==='regen'?'Hồi HP mỗi lượt':'Khiên HP'} ${b.percent}% HP tối đa · ${b.turns} lượt`;}
