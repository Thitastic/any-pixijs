export type Currency = 'feather' | 'ruby' | 'coin';
export type Wallet = Record<Currency, number>;
export interface OwnedCharacter {
    instanceId: string;
    characterId: string;
    level: number;
    exp: number;
}
export interface PlayerData {
    id: string;
    username: string;
    level: number;
    exp: number;
    currencies?: Wallet;
    characters?: OwnedCharacter[];
}
export interface SaveData extends PlayerData {
    version: 1;
    currencies: Wallet;
    characters: OwnedCharacter[];
    savedAt: string;
}
export type ExpRequirement = (level: number) => number;
export const defaultExpRequirement: ExpRequirement = level => 100 * level;
export const characterExpRequirement: ExpRequirement = level => 100 * level;
export const CHARACTER_MAX_LEVEL = 180;
export const SAVE_KEY = 'game.player';
const CURRENCIES: Currency[] = ['feather', 'ruby', 'coin'];
// Preserve the starting balances previously displayed by HomeScreen.
export const STARTING_WALLET: Readonly<Wallet> = Object.freeze({ feather: 120, ruby: 2500, coin: 125800 });
function amount(n: number): number {
    if (!Number.isSafeInteger(n) || n < 0) throw new RangeError('Expected a non-negative safe integer');
    return n;
}
function advance(level: number, exp: number, requirement: ExpRequirement, max = Number.MAX_SAFE_INTEGER) {
    amount(exp);
    if (!Number.isSafeInteger(level) || level < 1 || level > max) throw new RangeError('Invalid level');
    while (level < max) {
        const required = requirement(level);
        if (!Number.isSafeInteger(required) || required <= 0) throw new RangeError('Invalid EXP requirement');
        if (exp < required) break;
        exp -= required;
        level++;
    }
    return { level, exp: level === max ? 0 : exp };
}
function clone(data: SaveData): SaveData {
    return { ...data, currencies: { ...data.currencies }, characters: data.characters.map(c => ({ ...c })) };
}
export class Player {
    private data: SaveData;
    private requirement: ExpRequirement;
    private listeners = new Set<() => void>();
    private storageKey: string | null = null;
    private static sessions = new Map<string, Player>();
    constructor(data: PlayerData, requirement: ExpRequirement = defaultExpRequirement) {
        if (typeof data.id !== 'string' || !data.id || typeof data.username !== 'string') throw new Error('Invalid player identity');
        this.requirement = requirement;
        const progress = advance(data.level, data.exp, requirement);
        const currencies = { ...STARTING_WALLET, ...data.currencies };
        for (const key of CURRENCIES) amount(currencies[key]);
        const ids = new Set<string>();
        const characters = (data.characters ?? []).map(c => {
            if (typeof c.instanceId !== 'string' || !c.instanceId || ids.has(c.instanceId) || typeof c.characterId !== 'string' || !c.characterId) throw new Error('Invalid owned character');
            ids.add(c.instanceId);
            return { instanceId: c.instanceId, characterId: c.characterId, ...advance(c.level, c.exp, characterExpRequirement, CHARACTER_MAX_LEVEL) };
        });
        this.data = { version: 1, id: data.id, username: data.username, ...progress, currencies, characters, savedAt: new Date().toISOString() };
    }
    get id() { return this.data.id; }
    get username() { return this.data.username; }
    get level() { return this.data.level; }
    get exp() { return this.data.exp; }
    get expRequired() { return this.requirement(this.level); }
    get progress() { return Math.min(1, this.exp / this.expRequired); }
    get currencies(): Wallet { return { ...this.data.currencies }; }
    get characters(): OwnedCharacter[] { return this.data.characters.map(c => ({ ...c })); }
    getCurrency(type: Currency): number { return this.data.currencies[type]; }
    private commit(next: SaveData): void {
        next.savedAt = new Date().toISOString();
        // Persist before publishing changes. A failed write leaves current state intact.
        if (this.storageKey !== null) localStorage.setItem(this.storageKey, JSON.stringify(next));
        this.data = next;
        for (const listener of [...this.listeners]) listener();
    }
    setUsername(username: string): void { this.commit({ ...this.data, username }); }
    addExp(value: number): void {
        this.commit({ ...this.data, ...advance(this.level, amount(this.exp + amount(value)), this.requirement) });
    }
    setCurrency(type: Currency, value: number): void {
        if (!CURRENCIES.includes(type)) throw new Error('Unknown currency');
        this.commit({ ...this.data, currencies: { ...this.data.currencies, [type]: amount(value) } });
    }
    addCurrency(type: Currency, value: number): void { this.setCurrency(type, this.getCurrency(type) + amount(value)); }
    spendCurrency(type: Currency, value: number): boolean {
        amount(value);
        if (this.getCurrency(type) < value) return false;
        this.setCurrency(type, this.getCurrency(type) - value);
        return true;
    }
    addCharacter(characterId: string, level = 1, exp = 0): OwnedCharacter {
        if (!characterId.trim()) throw new Error('Missing character ID');
        const instanceId = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
            ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
        const character = { instanceId, characterId, ...advance(level, exp, characterExpRequirement, CHARACTER_MAX_LEVEL) };
        this.commit({ ...this.data, characters: [...this.data.characters, character] });
        return { ...character };
    }
    addCharacterExp(instanceId: string, value: number): OwnedCharacter {
        amount(value);
        const character = this.data.characters.find(c => c.instanceId === instanceId);
        if (!character) throw new Error('Unknown character instance');
        const updated = { ...character, ...advance(character.level, amount(character.exp + value), characterExpRequirement, CHARACTER_MAX_LEVEL) };
        this.commit({ ...this.data, characters: this.data.characters.map(c => c.instanceId === instanceId ? updated : c) });
        return { ...updated };
    }
    subscribe(listener: () => void): () => void {
        this.listeners.add(listener);
        return () => { this.listeners.delete(listener); };
    }
    toJSON(): SaveData { return clone(this.data); }
    save(key = this.storageKey ?? SAVE_KEY): void {
        const next = { ...this.data, savedAt: new Date().toISOString() };
        localStorage.setItem(key, JSON.stringify(next));
        this.data = next;
        this.storageKey = key;
    }
    static load(key = SAVE_KEY, requirement: ExpRequirement = defaultExpRequirement): Player | null {
        const raw = localStorage.getItem(key);
        if (raw === null) return null;
        const data = JSON.parse(raw) as PlayerData & { version?: number };
        if (!data || (data.version !== undefined && data.version !== 1)) throw new Error('Unsupported or invalid save version');
        const player = new Player(data, requirement);
        player.storageKey = key;
        return player;
    }
    static open(key = SAVE_KEY): Player {
        const existing = this.sessions.get(key);
        if (existing) return existing;
        // Do not silently overwrite a damaged save: load errors are propagated.
        const player = this.load(key) ?? new Player({ id: 'player_001', username: 'Player', level: 1, exp: 0 });
        player.save(key);
        this.sessions.set(key, player);
        return player;
    }
}
