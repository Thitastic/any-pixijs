import { TextStyle } from 'pixi.js';

export const GAME_FONT = 'LineBold';
let pending: Promise<void> | undefined;

export function loadGameFont(): Promise<void> {
    return pending ??= (async () => {
        const face = new FontFace(GAME_FONT, 'url(/fonts/linebold.ttf)');
        await face.load();
        document.fonts.add(face);
        TextStyle.defaultTextStyle.fontFamily = GAME_FONT;
        document.body.style.fontFamily = `${GAME_FONT}, sans-serif`;
    })().catch(error => { pending = undefined; throw error; });
}
