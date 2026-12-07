import { Container, Ticker } from 'pixi.js';
import { CurrencyBar, type CurrencyType } from '../components/CurrencyBar';
import { Player } from '../game/Player';
import { ProfileButton } from '../components/ProfileButton';
import { DeckMenu } from '../components/DeckMenu';
import { loadGameFont } from '../core/gameFont';
import { CharacterStanding } from '../components/CharacterStanding';
import { SamAsset } from '../lib/sam';
import { SamMenuButton, type SamMenuButtonOptions } from '../components/SamMenuButton';

const GAME_WIDTH = 1920;
const GAME_HEIGHT = 1080;

export class HomeScreen extends Container {
    private ticker: Ticker;
    private player: Player;
    private unsubscribePlayer: () => void;
    private currencyLayer = new Container();
    private currencyBars = new Map<CurrencyType, CurrencyBar>();
    private profileLayer = new Container();
    private backgroundLayer = new Container();
    private contentLayer = new Container();
    private standingLayer = new Container();
    private deckLayer = new Container();
    readonly standings: CharacterStanding[] = [];

    constructor(ticker: Ticker = Ticker.shared) {
        super();
        this.ticker = ticker;
        this.player = Player.open();
        this.unsubscribePlayer = this.player.subscribe(() => {
            for (const [type, bar] of this.currencyBars) {
                bar.setValue(this.player.getCurrency(type));
            }
        });
        this.addChild(this.backgroundLayer, this.contentLayer, this.standingLayer, this.deckLayer, this.profileLayer, this.currencyLayer);
    }

    async init(): Promise<void> {
        await loadGameFont();
        await Promise.all([this.loadBackground(), this.loadMenuButtons(), this.loadStandings(), this.loadDeckMenu(), this.loadProfile(), this.loadCurrencies()]);
    }

    private async loadProfile(): Promise<void> {
        const profile = new ProfileButton(this.player, {
            onSelect: player => console.log('Open Profile:', player.toJSON()),
        });
        await profile.init();
        if (this.destroyed) {
            profile.destroy();
            return;
        }
        profile.scale.set(1.75);
        profile.position.set(30, 30);
        this.profileLayer.addChild(profile);
    }

    private async loadCurrencies(): Promise<void> {
        const entries: { type: CurrencyType; value: number }[] = [
            { type: 'feather', value: this.player.getCurrency('feather') },
            { type: 'ruby', value: this.player.getCurrency('ruby') },
            { type: 'coin', value: this.player.getCurrency('coin') },
        ];
        const width = 220;
        const height = 64;
        const spacing = 340;
        const rightMargin = 65;
        const startX = GAME_WIDTH - rightMargin - width - (entries.length - 1) * spacing;
        await Promise.all(entries.map(async (entry, index) => {
            const bar = new CurrencyBar({
                type: entry.type,
                value: entry.value,
                width,
                height,
                radius: 8,
                onPlus: type => console.log('Open Shop:', type),
            }, this.ticker);
            bar.position.set(startX + index * spacing, 45);
            this.currencyBars.set(entry.type, bar);
            this.currencyLayer.addChild(bar);
            await bar.init();
        }));
    }

    setCurrencyValue(type: CurrencyType, value: number): void {
        this.player.setCurrency(type, value);
    }

    private async loadDeckMenu(): Promise<void> {
        const deck = new DeckMenu(id => console.log('Open deck:', id));
        await deck.init();
        deck.position.set(GAME_WIDTH / 2, GAME_HEIGHT - 100);
        this.deckLayer.addChild(deck);
    }

    private async loadStandings(): Promise<void> {
        // Pixi coordinates: y increases downwards, independent of SAM menu coordinates.
        const slots = Array.from({ length: 5 }, (_, i) => {
            const slot = new CharacterStanding({ level: null, width: 220 }, this.ticker);
            slot.position.set(GAME_WIDTH / 2 + (i - 2) * 260, 730);
            return slot;
        });
        this.standings.push(...slots);
        for (const slot of slots) this.standingLayer.addChild(slot);
        await Promise.all(slots.map(slot => slot.init()));
    }

    async setStandingLevel(index: number, level: number | null): Promise<void> {
        const slot = this.standings[index];
        if (!slot) throw new RangeError('Standing index must be 0–4');
        await slot.setLevel(level);
    }

    override destroy(): void {
        if (this.destroyed) return;
        this.unsubscribePlayer();
        for (const slot of this.standings) slot.destroy();
        this.standings.length = 0;
        // Explicitly call menu destroy to unregister their ticker callbacks.
        for (const menu of [...this.contentLayer.children]) menu.destroy();
        for (const profile of [...this.profileLayer.children]) profile.destroy();
        for (const bar of this.currencyBars.values()) bar.destroy();
        this.currencyBars.clear();
        super.destroy({ children: true });
    }

    private async loadBackground(): Promise<void> {
        const asset = await SamAsset.load({
            sam: null,
            plist: '/res/main_home_bg/main_home_bg.plist',
            atlas: '/res/main_home_bg/main_home_bg.png',
            staticLayout: {
                columns: 3, gap: 0,
                names: ['intro_myhome_bg01.png', 'intro_myhome_bg02.png', 'intro_myhome_bg03.png'],
            },
        });
        const background = asset.create();
        const b = background.getLocalBounds();
        const scale = Math.max(GAME_WIDTH / b.width, GAME_HEIGHT / b.height);
        background.scale.set(scale);
        background.pivot.set(b.x + b.width / 2, b.y + b.height / 2);
        background.position.set(GAME_WIDTH / 2, GAME_HEIGHT / 2);
        this.backgroundLayer.addChild(background);
    }

    private async loadMenuButton(options: SamMenuButtonOptions): Promise<SamMenuButton> {
        const menu = new SamMenuButton(options, this.ticker);
        await menu.init();
        return menu;
    }

    private async loadMenuButtons(): Promise<void> {
        const menus: SamMenuButtonOptions[] = [
            {
                path: '/res/h_menu_mainstage/h_menu_mainstage',
                x: GAME_WIDTH / 2,
                y: GAME_HEIGHT / 2 + 120,
                scale: 1,
                speed: 1,
                mode: 'basic',
                onSelect: () => console.log('Open Main Stage'),
            },
            {
                path: '/res/h_menu_gacha/h_menu_gacha',
                x: GAME_WIDTH / 2 + 500,
                y: GAME_HEIGHT / 2 + 300,
                overlay: { path: '/res/h_menu_gacha/gacha_sign.png', y: 24 },
                scale: 1,
                speed: 1,
                mode: 'normal',
                onSelect: () => console.log('Open Gacha'),
            },
        ];
        const buttons = await Promise.all(menus.map(options => this.loadMenuButton(options)));
        // Keep layer order consistent with configuration, regardless of load time.
        for (const button of buttons) this.contentLayer.addChild(button);
    }
}
