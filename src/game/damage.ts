import { calculateDPS, STAT_KEYS, type CharacterType, type EffectDefinition, type Element, type Stat, type Stats } from './models';

/**
 * Hiệu ứng đang áp lên một đơn vị. ActiveEffect (UI) và Status (BattleEngine)
 * đều thỏa cấu trúc này nên dùng chung được.
 */
export interface ModifierEffect {
    def?: EffectDefinition;
    percent: number;
}

/** Các chỉ số tính theo "điểm %" (cộng thẳng), còn lại nhân theo %. */
const POINT_STATS = new Set<string>([
    'hit_rate', 'skill_hit_rate', 'evade', 'skill_evade', 'critical_rate', 'critical_damage',
]);

/** Công thức giảm sát thương theo giáp (giữ nguyên công thức đang dùng ở TestScreen). */
export function mitigation(defense: number): number {
    return 100 / (100 + Math.max(0, defense) * 0.5);
}

function modify(stat: Stat, value: number, effects: readonly ModifierEffect[]): number {
    let mult = 0;
    let add = 0;
    for (const e of effects) {
        const d = e.def;
        if (!d || d.stat !== stat) continue;
        if (d.kind !== 'buff' && d.kind !== 'debuff' && d.kind !== 'max_hp') continue;
        const p = e.percent * (d.kind === 'debuff' ? -1 : 1);
        if (POINT_STATS.has(stat)) add += p;
        else mult += p / 100;
    }
    return Math.max(0, value * (1 + mult) + add);
}

/**
 * Chỉ số sau khi áp buff/debuff.
 * - ATK / M.ATK / DEF... được sửa trước, DPS tính lại từ ATK đã sửa rồi mới áp buff "Tăng DPS".
 * - Crit rate / Crit damage / hit / evade cộng theo điểm %. Ví dụ crit damage 150 + 10 = 160.
 */
export function effectiveStats(base: Stats, type: CharacterType, effects: readonly ModifierEffect[]): Stats {
    const out = { ...base } as Stats;
    for (const k of STAT_KEYS) {
        if (k === 'dps') continue;
        out[k] = modify(k, base[k], effects);
    }
    out.dps = modify('dps', calculateDPS(type, out.atk, out.magical_atk), effects);
    return out;
}

/** Hệ số sát thương nhận thêm do Weakness: chỉ áp khi đòn đánh cùng hệ với weakness. */
export function weaknessMultiplier(attackerElement: Element, defenderEffects: readonly ModifierEffect[]): number {
    let m = 1;
    for (const e of defenderEffects) {
        const d = e.def;
        if (d?.kind === 'weakness' && d.weaknessElement === attackerElement) m *= d.damageTakenMultiplier ?? 2;
    }
    return m;
}

/** Khắc hệ: key khắc value. Wood > Water > Fire > Wood; Light và Dark khắc lẫn nhau. */
const ELEMENT_BEATS: Record<Element, readonly Element[]> = {
    wood: ['water'],
    water: ['fire'],
    fire: ['wood'],
    light: ['dark'],
    dark: ['light'],
};

/** Hệ số sát thương theo khắc hệ: khắc = x2, bị khắc = x0.5, còn lại (trung lập / cùng hệ) = x1. */
export function elementMultiplier(attacker: Element | undefined, defender: Element | undefined): number {
    if (!attacker || !defender || attacker === defender) return 1;
    if (ELEMENT_BEATS[attacker]?.includes(defender)) return 2;
    if (ELEMENT_BEATS[defender]?.includes(attacker)) return 0.5;
    return 1;
}

/** Tỉ lệ giáp bị bỏ qua (0..1) từ hiệu ứng Xuyên thấu của người tấn công. */
export function defIgnoreFraction(attackerEffects: readonly ModifierEffect[]): number {
    let pct = 0;
    for (const e of attackerEffects) {
        if (e.def?.kind === 'penetration') pct = Math.max(pct, e.def.defIgnorePercent ?? 50);
    }
    return Math.min(100, pct) / 100;
}

export interface DamageContext {
    /** Chỉ số người tấn công SAU khi áp buff/debuff (xem effectiveStats). */
    attacker: Stats;
    attackerElement: Element;
    /** Hệ của người bị đánh (để tính khắc hệ); bỏ trống = không tính. */
    defenderElement?: Element;
    attackerEffects: readonly ModifierEffect[];
    /** Giáp đã áp debuff của người bị đánh (vật lý, phép hoặc trung bình tuỳ loại sát thương). */
    defense: number;
    defenderEffects: readonly ModifierEffect[];
    /** true khi ra đòn thật; false khi chỉ xem trước (không tung crit). */
    rollCrit: boolean;
}

/** raw (đã gồm hệ số skill/DPS) → sát thương cuối: khắc hệ → weakness → crit → giáp. */
export function finalizeDamage(raw: number, ctx: DamageContext): { amount: number; crit: boolean } {
    const crit = ctx.rollCrit && Math.random() * 100 < ctx.attacker.critical_rate;
    const critMult = crit ? ctx.attacker.critical_damage / 100 : 1;
    const defense = ctx.defense * (1 - defIgnoreFraction(ctx.attackerEffects));
    const dmg =
        raw *
        elementMultiplier(ctx.attackerElement, ctx.defenderElement) *
        weaknessMultiplier(ctx.attackerElement, ctx.defenderEffects) *
        critMult *
        mitigation(defense);
    return { amount: Math.max(1, Math.round(dmg)), crit };
}
