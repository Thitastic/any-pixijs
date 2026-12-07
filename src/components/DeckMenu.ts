import { Assets, Container, Rectangle, Sprite, type Texture } from 'pixi.js';
import { loadGameFont } from '../core/gameFont';

import { AssetLabel } from './AssetLabel';

const ROOT = '/res/intro_myhome/';
const ITEMS = [
    { id: 'collect', label: 'Collect', labelImage: 'ml_intro_collect_en.png', icon: 'intro_myhome_img02.png' },
    { id: 'my_team', label: 'My team', labelImage: undefined, icon: 'intro_myhome_img00.png' },
    { id: 'upgrades', label: 'Upgrade', labelImage: 'ml_intro_upgrade_en.png', icon: 'intro_myhome_img01.png' },
    { id: 'gifts', label: 'Gift', labelImage: 'ml_intro_giftbox_en.png', icon: 'intro_myhome_img06.png' },
] as const;
export type DeckMenuId = typeof ITEMS[number]['id'];

export class DeckMenu extends Container {
    private readonly onSelect: (id: DeckMenuId) => void;

    constructor(onSelect: (id: DeckMenuId) => void = () => {}) {
        super();
        this.onSelect = onSelect;
    }

    async init(): Promise<void> {
        await loadGameFont();
        const base = await Assets.load<Texture>(ROOT + 'menu.png');
        const icons = await Promise.all(ITEMS.map(item => Assets.load<Texture>(ROOT + item.icon)));
        const labels = await Promise.all(ITEMS.map(item => AssetLabel.create({
            text: item.label,
            image: item.labelImage ? ROOT + item.labelImage : undefined,
        })));
        if (this.destroyed) {
            for (const label of labels) label.destroy({ children: true });
            return;
        }
        const buttonScale = 1.5;
        const spacing = 240 * buttonScale;
        ITEMS.forEach((item, index) => {
            const button = new Container();
            const plate = new Sprite(base);
            plate.anchor.set(0.5);
            plate.scale.set(Math.min(210 / base.width, 112 / base.height) * buttonScale);
            plate.y = -12;
            const icon = new Sprite(icons[index]!);
            icon.anchor.set(0.5);
            icon.scale.set(Math.min(96 / icon.texture.width, 82 / icon.texture.height));
            icon.y = -20;
            const label = labels[index]!;
            // Keep the icon size unchanged. Fit the caption inside the safe area.
            const gap = 9;
            const padding = 18;
            const maxLabelWidth = plate.width * 0.78;
            const maxLabelHeight = Math.max(1, plate.height - 2 * padding - icon.height - gap);
            label.scale.set(Math.min(1, maxLabelWidth / Math.max(1, label.width),
                Math.min(25, maxLabelHeight) / Math.max(1, label.height)));
            // Center the icon and caption together, rather than pinning text to the edge.
            const groupHeight = icon.height + gap + label.height;
            const top = plate.y - groupHeight / 2;
            icon.y = top + icon.height / 2;
            label.y = top + icon.height + gap + label.height / 2;
            button.addChild(plate, icon, label);
            button.position.set((index - (ITEMS.length - 1) / 2) * spacing, 0);
            button.hitArea = new Rectangle(-plate.width / 2, plate.y - plate.height / 2, plate.width, plate.height);
            button.eventMode = 'static';
            button.interactiveChildren = false;
            button.cursor = 'pointer';
            button.on('pointerover', () => { plate.tint = 0xffefda; });
            button.on('pointerout', () => { plate.tint = 0xffffff; });
            button.on('pointerdown', () => { plate.tint = 0xd9c3a8; });
            button.on('pointerup', () => { plate.tint = 0xffefda; });
            button.on('pointerupoutside', () => { plate.tint = 0xffffff; });
            button.on('pointertap', () => this.onSelect(item.id));
            this.addChild(button);
        });
    }
}
