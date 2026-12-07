import { Assets, Container, Rectangle, Sprite, Texture, Ticker } from 'pixi.js';
import { SamAsset, type SamMenu, type MenuMode } from '../lib/sam';

export interface SamMenuButtonOptions {
    path: string;
    x?: number;
    y?: number;
    scale?: number;
    speed?: number;
    mode?: MenuMode;
    overlay?: { path: string; x?: number; y?: number; scale?: number };
    onSelect?: () => void;
}

export class SamMenuButton extends Container {
    private menu?: SamMenu;
    private menuAsset?: SamAsset;
    private readonly driveAnimation = (ticker: Ticker) => {
        this.menu?.advanceAnimation(ticker.deltaMS);
    };
    constructor(private options: SamMenuButtonOptions, private gameTicker: Ticker = Ticker.shared) { super(); }
    async init(): Promise<void> {
        if (this.menu) return;
        const { path } = this.options;
        const asset = await SamAsset.load({ sam: `${path}.sam`, plist: `${path}.plist`, atlas: `${path}.png` });
        if (asset.isStatic) throw new Error(`Menu SAM is empty: ${path}`);
        // Manual driver: do not also supply ticker to createMenu.
        const menu = asset.createMenu({ autoPlay: false, menuMode: this.options.mode ?? 'basic', speed: this.options.speed ?? 1 });
        this.menu = menu;
        this.menuAsset = asset;
        this.addChild(menu);
        menu.ready();
        const b = menu.getLocalBounds();
        menu.position.set(-b.x-b.width/2, -b.y-b.height/2);
        // Menu layout uses bottom-left Y coordinates; local overlay uses Pixi Y.
        this.position.set(this.options.x ?? 0, 1080 - (this.options.y ?? 0));
        if (this.options.overlay) {
            const config = this.options.overlay;
            const texture = await Assets.load<Texture>(config.path);
            const sign = new Sprite(texture);
            sign.anchor.set(0.5);
            sign.position.set(config.x ?? 0, config.y ?? 24);
            sign.scale.set(config.scale ?? 1);
            sign.eventMode = 'none';
            this.addChild(sign);
        }
        this.scale.set(this.options.scale ?? 1);
        this.hitArea = new Rectangle(-b.width/2,-b.height/2,b.width,b.height);
        this.eventMode = 'static';
        this.cursor = 'pointer';
        this.interactiveChildren = false;
        this.on('pointertap', () => {
            // Some menus (e.g. Gacha) only have waiting clips.
            if (!menu.has('start') && !menu.has('basic_start')) {
                this.options.onSelect?.();
                return;
            }
            menu.activate(() => this.options.onSelect?.());
        });
        this.gameTicker.add(this.driveAnimation);
        this.gameTicker.start();
        if (asset.warnings.length) console.warn(asset.warnings);
    }
    get animationState() {
        return { clip: this.menu?.animation, frame: this.menu?.sourceFrame, playing: this.menu?.isPlaying, ticker: this.gameTicker.started };
    }
    override destroy(): void {
        if (this.destroyed) return;
        this.gameTicker.remove(this.driveAnimation);
        this.menu?.destroy();
        this.menuAsset?.destroy();
        super.destroy({ children: true });
    }
}
