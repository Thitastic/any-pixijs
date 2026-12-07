import { Assets, Container, Graphics, Rectangle, Sprite, Text, Ticker, type Texture } from 'pixi.js';
import { SamAsset, type SamCharacter } from '../lib/sam';
import { GAME_FONT, loadGameFont } from '../core/gameFont';

export type CurrencyType = 'feather' | 'coin' | 'ruby';
export interface PartLayout { x?: number; y?: number; width?: number; height?: number; scale?: number; }
export interface CurrencyBarOptions {
    type: CurrencyType;
    value?: number;
    width?: number;
    height?: number;
    radius?: number;
    background?: number;
    backgroundAlpha?: number;
    borderColor?: number;
    borderWidth?: number;
    fontSize?: number;
    textColor?: number;
    icon?: PartLayout;
    plus?: PartLayout;
    amount?: PartLayout;
    effect?: PartLayout & { clip?: string; speed?: number; enabled?: boolean };
    onPlus?: (type: CurrencyType) => void;
}

const SHOP = '/res/shop/';
const DEFAULT_HEIGHT = 64;
// Keep icon sizing independent of the background height.
const ASSET_REFERENCE_HEIGHT = 44;
const ASSETS: Record<CurrencyType, { icon?: string; fx?: string }> = {
    feather: { icon: SHOP + 'stage_feather_icon.png' },
    coin: { fx: SHOP + 'fx26-coin/fx26-coin' },
    ruby: { fx: SHOP + 'fx25-ruby/fx25-ruby' },
};

// All part positions are local center coordinates, measured from the bar's top-left.
export class CurrencyBar extends Container {
    private readonly config: CurrencyBarOptions;
    private readonly gameTicker: Ticker;
    private readonly plate = new Graphics();
    private readonly iconLayer = new Container();
    private readonly effectLayer = new Container();
    private readonly plusLayer = new Container();
    private readonly amountLabel: Text;
    private fx?: SamCharacter;
    private fxAsset?: SamAsset;
    private loading?: Promise<void>;
    private currentValue = 0;
    private readonly drive = (ticker: Ticker): void => {
        this.fx?.advanceAnimation(ticker.deltaMS);
    };

    constructor(options: CurrencyBarOptions, ticker: Ticker = Ticker.shared) {
        super();
        this.config = options;
        this.gameTicker = ticker;
        this.amountLabel = new Text({ text: '', style: {
            fontFamily: GAME_FONT, fontSize: options.fontSize ?? 28,
            fill: options.textColor ?? 0xffffff,
            stroke: { color: 0x24180f, width: 2 },
        } });
        this.amountLabel.anchor.set(0.5);
        this.addChild(this.plate, this.iconLayer, this.effectLayer, this.amountLabel, this.plusLayer);
        this.iconLayer.eventMode = 'none';
        this.effectLayer.eventMode = 'none';
        this.amountLabel.eventMode = 'none';
        this.plate.eventMode = 'none';
        this.plusLayer.eventMode = 'static';
        this.plusLayer.cursor = 'pointer';
        this.plusLayer.on('pointertap', () => this.config.onPlus?.(this.config.type));
        this.setValue(options.value ?? 0);
    }

    init(): Promise<void> {
        return this.loading ??= this.build();
    }

    private async build(): Promise<void> {
        const o = this.config;
        const data = ASSETS[o.type];
        const w = o.width ?? 220;
        const h = o.height ?? DEFAULT_HEIGHT;
        const centerY = h / 2;
        const [iconTexture, plusTexture] = await Promise.all([
            data.icon ? Assets.load<Texture>(data.icon) : Promise.resolve(undefined),
            Assets.load<Texture>(SHOP + 'stage_plus_icon.png'),
            loadGameFont(),
        ]);
        if (this.destroyed) return;
        this.plate.roundRect(0, 0, w, h, o.radius ?? 8)
            .fill({ color: o.background ?? 0x241b19, alpha: o.backgroundAlpha ?? 0.86 });
        if ((o.borderWidth ?? 0) > 0) {
            this.plate.stroke({ color: o.borderColor ?? o.background ?? 0x241b19, width: o.borderWidth ?? 0 });
        }
        const icon = iconTexture ? this.makeSprite(iconTexture, ASSET_REFERENCE_HEIGHT * 1.35, o.icon) : undefined;
        const plus = this.makeSprite(plusTexture, ASSET_REFERENCE_HEIGHT * 1.06, o.plus);
        this.iconLayer.position.set(o.icon?.x ?? 0, o.icon?.y ?? centerY);
        this.plusLayer.position.set(o.plus?.x ?? w, o.plus?.y ?? centerY);
        if (icon) this.iconLayer.addChild(icon);
        this.plusLayer.addChild(plus);
        this.plusLayer.hitArea = new Rectangle(-plus.width / 2, -plus.height / 2, plus.width, plus.height);
        this.amountLabel.position.set(o.amount?.x ?? w / 2, o.amount?.y ?? centerY);
        this.setValue(this.currentValue);
        if (!data.fx || o.effect?.enabled === false) return;
        try {
            const asset = await SamAsset.load({ sam: data.fx + '.sam', plist: data.fx + '.plist', atlas: data.fx + '.png' });
            if (this.destroyed) { asset.destroy(); return; }
            this.fxAsset = asset;
            const fx = asset.create({ type: 'custom', idle: false, autoPlay: false, speed: o.effect?.speed ?? 1 });
            this.fx = fx;
            this.effectLayer.addChild(fx);
            const labels = asset.data.labels;
            const clip = o.effect?.clip ?? labels.find(l => l.name === 'idle' && l.end > l.start)?.name
                ?? labels.find(l => l.end > l.start)?.name ?? labels[0]?.name;
            if (!clip || !fx.play(clip, { loop: true, returnToIdle: false })) throw new Error('Unknown currency FX clip: ' + clip);
            const b = fx.getLocalBounds();
            fx.pivot.set(b.x + b.width / 2, b.y + b.height / 2);
            const ew = o.effect?.width ?? o.icon?.width ?? (o.icon?.height === undefined ? ASSET_REFERENCE_HEIGHT * 1.35 : Infinity);
            const eh = o.effect?.height ?? o.icon?.height ?? (o.icon?.width === undefined ? ASSET_REFERENCE_HEIGHT * 1.35 : Infinity);
            const fit = b.width > 0 && b.height > 0 ? Math.min(ew / b.width, eh / b.height) : 1;
            fx.scale.set(fit * (o.effect?.scale ?? 2));
            // Ruby's visible artwork sits slightly below its SAM bounds center.
            const visualOffsetY = o.type === 'ruby' ? -8 : 0;
            this.effectLayer.position.set(o.effect?.x ?? this.iconLayer.x, o.effect?.y ?? (this.iconLayer.y + visualOffsetY));
            this.gameTicker.add(this.drive);
            this.gameTicker.start();
        } catch (error) {
            this.clearEffect();
            console.warn('Currency effect unavailable:', o.type, error);
        }
    }

    private makeSprite(texture: Texture, defaultSize: number, layout?: PartLayout): Sprite {
        const sprite = new Sprite(texture);
        sprite.anchor.set(0.5);
        const width = layout?.width ?? (layout?.height === undefined ? defaultSize : Infinity);
        const height = layout?.height ?? (layout?.width === undefined ? defaultSize : Infinity);
        sprite.scale.set(Math.min(width / texture.width, height / texture.height) * (layout?.scale ?? 1.5));
        return sprite;
    }

    get value(): number { return this.currentValue; }
    setValue(value: number): void {
        if (!Number.isFinite(value)) throw new RangeError('Currency value must be finite');
        this.currentValue = Math.max(0, Math.floor(value));
        this.amountLabel.text = this.currentValue.toLocaleString('en-US');
        this.amountLabel.scale.set(1);
        const maxWidth = this.config.amount?.width ?? Math.max(1, (this.config.width ?? 220) - ASSET_REFERENCE_HEIGHT * 2.15);
        const maxHeight = this.config.amount?.height ?? Infinity;
        const fit = Math.min(1, maxWidth / Math.max(1, this.amountLabel.width), maxHeight / Math.max(1, this.amountLabel.height));
        this.amountLabel.scale.set(fit * (this.config.amount?.scale ?? 1));
    }

    private clearEffect(): void {
        this.gameTicker.remove(this.drive);
        this.fx?.destroy();
        this.fx = undefined;
        this.fxAsset?.destroy();
        this.fxAsset = undefined;
    }

    override destroy(): void {
        if (this.destroyed) return;
        this.clearEffect();
        super.destroy({ children: true });
    }
}
