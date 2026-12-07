import { Container, Rectangle, Ticker } from 'pixi.js';
import { SamAsset, type SamMenu, type MenuMode } from '../lib/sam';

export class MainStageMenu extends Container {
    private gameTicker: Ticker;
    private onSelect: () => void;
    private mode: MenuMode;
    private menu?: SamMenu;
    private menuAsset?: SamAsset;
    private readonly driveAnimation = (ticker: Ticker) => {
        this.menu?.advanceAnimation(ticker.deltaMS);
    };
    constructor(gameTicker: Ticker = Ticker.shared, onSelect: () => void = () => {}, mode: MenuMode = 'basic') {
        super();
        this.gameTicker = gameTicker;
        this.onSelect = onSelect;
        this.mode = mode;
    }
    async init(): Promise<void> {
        if (this.menu) return;
        const path = '/res/h_menu_mainstage/h_menu_mainstage';
        const asset = await SamAsset.load({ sam: `${path}.sam`, plist: `${path}.plist`, atlas: `${path}.png` });
        if (asset.isStatic) throw new Error('MainStage SAM is empty');
        // Manual driver: do not also supply ticker to createMenu.
        const menu = asset.createMenu({ autoPlay: false, menuMode: this.mode });
        this.menu = menu;
        this.menuAsset = asset;
        this.addChild(menu);
        menu.ready();
        const b = menu.getLocalBounds();
        menu.position.set(-b.x-b.width/2, -b.y-b.height/2);
        this.hitArea = new Rectangle(-b.width/2,-b.height/2,b.width,b.height);
        this.eventMode = 'static';
        this.cursor = 'pointer';
        this.interactiveChildren = false;
        this.on('pointertap', () => { menu.activate(this.onSelect); });
        this.gameTicker.add(this.driveAnimation);
        this.gameTicker.start();
        console.table(asset.data.labels);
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
