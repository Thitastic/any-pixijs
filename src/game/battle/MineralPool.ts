/** Mineral cơ bản: 8 thanh. */
export const BASE_MINERAL = 8;
export const MINERAL_LEVELS = [
    { level: 0, capacity: BASE_MINERAL, restore: 2, cost: 0 },
    { level: 1, capacity: 10, restore: 3, cost: 3 },
    { level: 2, capacity: 10, restore: 4, cost: 5 },
    { level: 3, capacity: 12, restore: 4, cost: 5 },
    { level: 4, capacity: 12, restore: 5, cost: 7 },
    { level: 5, capacity: 15, restore: 5, cost: 9 },
] as const;
export type MineralSide = 'player' | 'enemy';
export class MineralPool {
    private current: number = BASE_MINERAL;
    private tier = 0;
    private finalCost: number;
    constructor(finalCost = 9) {
        this.assertAmount(finalCost);
        this.finalCost = finalCost;
    }
    get level() { return this.tier; }
    get amount() { return this.current; }
    get max() { return MINERAL_LEVELS[this.tier]!.capacity; }
    get restorePerTurn() { return MINERAL_LEVELS[this.tier]!.restore; }
    get upgradeCost(): number | null {
        const next = MINERAL_LEVELS[this.tier + 1];
        return next ? (next.level === 5 ? this.finalCost : next.cost) : null;
    }
    private assertAmount(n: number) {
        if (!Number.isSafeInteger(n) || n < 0) throw new RangeError('Invalid mineral amount');
    }
    restore(n: number): number {
        this.assertAmount(n);
        const before = this.current;
        this.current = Math.min(this.max, this.current + n);
        return this.current - before;
    }
    spend(n: number): boolean {
        this.assertAmount(n);
        if (this.current < n) return false;
        this.current -= n;
        return true;
    }
    upgrade(): boolean {
        const cost = this.upgradeCost;
        if (cost === null || !this.spend(cost)) return false;
        this.tier++;
        return true;
    }
    endTurn(): number { return this.restore(this.restorePerTurn); }
    reset(): void { this.tier = 0; this.current = BASE_MINERAL; }
    snapshot() { return { level: this.level, amount: this.amount, max: this.max, restorePerTurn: this.restorePerTurn, upgradeCost: this.upgradeCost }; }
}
export class BattleMinerals {
    readonly player: MineralPool;
    readonly enemy: MineralPool;
    constructor(finalCost = 9) { this.player = new MineralPool(finalCost); this.enemy = new MineralPool(finalCost); }
    pool(side: MineralSide): MineralPool { return this[side]; }
    endTurn(side: MineralSide): number { return this.pool(side).endTurn(); }
    steal(from: MineralSide, amount: number): number {
        if (!Number.isSafeInteger(amount) || amount < 0) throw new RangeError('Invalid mineral amount');
        const source = this.pool(from), target = this.pool(from === 'player' ? 'enemy' : 'player');
        const transfer = Math.min(amount, source.amount, target.max - target.amount);
        source.spend(transfer); target.restore(transfer); return transfer;
    }
}
