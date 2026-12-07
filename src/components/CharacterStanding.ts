import { Assets, Container, Sprite, Texture, Ticker } from 'pixi.js';
import { SamAsset, type SamCharacter } from '../lib/sam';

export interface StandingOptions {
    level?: number | null;
    width?: number;
    effectClip?: string;
    effectScale?: number;
    effectX?: number;
    effectY?: number;
    characterY?: number;
}

const ROOT = '/res/standing/';
const FX = ROOT + 'fx78-intro-myhome-eff03';

export class CharacterStanding extends Container {
    private readonly base = new Sprite(Texture.EMPTY);
    private readonly effectLayer = new Container();
    readonly characterLayer = new Container();
    private effect?: SamCharacter;
    private effectAsset?: SamAsset;
    private revision = 0;
    private currentLevel: number | null = null;

    constructor(private config: StandingOptions = {}, private gameTicker: Ticker = Ticker.shared) {
        super();
        this.base.anchor.set(0.5, 0.5);
        this.addChild(this.base, this.effectLayer, this.characterLayer);
        this.characterLayer.y = config.characterY ?? -20;
        this.eventMode = 'none';
    }

    get level(): number | null { return this.currentLevel; }

    async init(): Promise<void> { await this.setLevel(this.config.level ?? null); }

    async setLevel(level: number | null): Promise<void> {
        if (this.destroyed) return;
        if (level !== null && (!Number.isInteger(level) || level < 1 || level > 180)) {
            throw new RangeError('Standing level must be 1–180 or null');
        }
        const token = ++this.revision;
        const filename = level === null ? 'empty.png' : level === 180 ? '9_max.png' : '9.png';
        const texture = await Assets.load<Texture>(ROOT + filename);
        if (this.destroyed || token !== this.revision) return;
        this.clearEffect();
        this.currentLevel = level;
        this.base.texture = texture;
        this.base.scale.set((this.config.width ?? 220) / texture.width);
        this.characterLayer.visible = level !== null;
        if (level !== 180) return;

        // Keep the base usable even if its optional effect cannot load.
        try {
            const asset = await SamAsset.load({ sam: FX + '.sam', plist: FX + '.plist', atlas: FX + '.png' });
            if (this.destroyed || token !== this.revision) { asset.destroy(); return; }
            this.effectAsset = asset;
            const fx = asset.create({ type: 'custom', idle: false, autoPlay: false, ticker: this.gameTicker });
            this.effect = fx;
            this.effectLayer.addChild(fx);
            const labels = asset.data.labels;
            const clip = this.config.effectClip ?? labels.find(l => l.name === 'idle' && l.end > l.start)?.name
                ?? labels.find(l => l.end > l.start)?.name ?? labels[0]?.name;
            if (clip && !fx.play(clip, { loop: true, returnToIdle: false })) console.warn('Unknown standing effect clip:', clip);
            // Stable pivot: center the initial pose, not every animation frame.
            const b = fx.getLocalBounds();
            fx.pivot.set(b.x + b.width / 2, b.y + b.height / 2);
            fx.scale.set(this.config.effectScale ?? this.base.scale.x);
            fx.position.set(this.config.effectX ?? 0, this.config.effectY ?? 0);
            this.gameTicker.start();
        } catch (error) {
            if (token === this.revision && !this.destroyed) {
                this.clearEffect();
                console.warn('Standing effect unavailable:', error);
            }
        }
    }

    // Caller owns the character and may remove it before destroying this slot.
    setCharacter(character: Container | null): void {
        this.characterLayer.removeChildren();
        if (character) this.characterLayer.addChild(character);
    }

    private clearEffect(): void {
        this.effect?.destroy();
        this.effect = undefined;
        this.effectAsset?.destroy();
        this.effectAsset = undefined;
    }

    override destroy(): void {
        if (this.destroyed) return;
        ++this.revision;
        this.clearEffect();
        this.characterLayer.removeChildren();
        super.destroy({ children: true });
    }
}
