import { Assets, Container, Sprite, Text, type Texture } from 'pixi.js';
import { GAME_FONT } from '../core/gameFont';

export interface AssetLabelOptions {
    text: string;
    image?: string | undefined;
}

/** Centered image caption with text fallback. Does not own shared textures. */
export class AssetLabel extends Container {
    static async create(options: AssetLabelOptions): Promise<AssetLabel> {
        const label = new AssetLabel();
        if (options.image) {
            try {
                const texture = await Assets.load<Texture>(options.image);
                if (texture && texture.width > 0 && texture.height > 0) {
                    const sprite = new Sprite(texture);
                    sprite.anchor.set(0.5);
                    label.addChild(sprite);
                    return label;
                }
            } catch (error) {
                console.warn('Label image unavailable:', options.image, error);
            }
        }
        const text = new Text({
            text: options.text.toUpperCase(),
            style: {
                fontFamily: GAME_FONT,
                fontSize: 21,
                fill: 0xffd875,
                stroke: { color: 0x211710, width: 2 },
            },
        });
        text.anchor.set(0.5);
        label.addChild(text);
        return label;
    }
}
