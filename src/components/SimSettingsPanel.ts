import { Container, Graphics, Text } from 'pixi.js';

export type AnimSpeed = 0.5 | 1 | 2;

export interface SimSettingsPanelOptions {
    /** delta cộng thêm vào level (nút MAX gửi MAX_LEVEL nên luôn chạm trần 180), hoặc null = về level gốc. */
    onEnemyLevel: (delta: number | null) => void;
    onAllyLevel: (delta: number | null) => void;
    onSpeed: (speed: AnimSpeed) => void;
    onAutoPlayer: (enabled: boolean) => void;
    onClose: () => void;
}

const WIDTH = 640;
/** Level tối đa của nhân vật / kẻ địch; nút MAX nâng thẳng lên mức này. */
const MAX_LEVEL = 180;
const FONT = 'LineBold, sans-serif';

type Btn = { view: Container; label: Text; redraw: (fill: number, stroke: number) => void };

function makeButton(
    text: string,
    w: number,
    h: number,
    fill: number,
    stroke: number,
    onTap: () => void,
    fontSize = 22
): Btn {
    const view = new Container();
    const bg = new Graphics();
    const redraw = (f: number, s: number): void => {
        bg.clear().roundRect(0, 0, w, h, 10).fill(f).stroke({ width: 2, color: s });
    };
    redraw(fill, stroke);
    const label = new Text({ text, style: { fontFamily: FONT, fontSize, fill: 0xffffff } });
    label.anchor.set(0.5);
    label.position.set(w / 2, h / 2);
    view.addChild(bg, label);
    view.eventMode = 'static';
    view.cursor = 'pointer';
    view.on('pointertap', onTap);
    return { view, label, redraw };
}

/** Bảng "Simulator Settings": level tạm thời của hai phe, tốc độ hoạt ảnh, phe ta do AI điều khiển. */
export class SimSettingsPanel extends Container {
    private enemyLabel!: Text;
    private allyLabel!: Text;
    private speedButtons = new Map<AnimSpeed, Btn>();
    private autoButton!: Btn;
    private autoPlayer = false;

    constructor(private readonly opts: SimSettingsPanelOptions) {
        super();
        this.visible = false;
        this.eventMode = 'static';

        const height = 508;
        const bg = new Graphics()
            .roundRect(0, 0, WIDTH, height, 18)
            .fill({ color: 0x141a2c, alpha: 0.96 })
            .stroke({ width: 3, color: 0x5c6b94 });
        bg.eventMode = 'static';
        this.addChild(bg);

        const title = new Text({
            text: 'SIMULATOR SETTINGS',
            style: { fontFamily: FONT, fontSize: 26, fill: 0xffd166 },
        });
        title.position.set(24, 18);
        this.addChild(title);

        const close = makeButton('✕', 48, 40, 0x4a2532, 0xa84863, () => this.opts.onClose(), 22);
        close.view.position.set(WIDTH - 24 - 48, 14);
        this.addChild(close.view);

        this.enemyLabel = this.buildLevelRow('Level kẻ địch', 78, d => this.opts.onEnemyLevel(d));
        this.allyLabel = this.buildLevelRow('Level phe ta', 178, d => this.opts.onAllyLevel(d));
        this.buildSpeedRow(278);
        this.buildAutoRow(378);

        const hint = new Text({
            text: 'Level chỉ áp tạm thời cho trận mô phỏng, không lưu vào nhân vật.\nTắt "Phe ta do AI" để tự đánh, chỉ kẻ địch do AI điều khiển.',
            style: { fontFamily: FONT, fontSize: 16, fill: 0x9aa6c8, lineHeight: 23, wordWrap: true, wordWrapWidth: WIDTH - 48 },
        });
        hint.position.set(24, 444);
        this.addChild(hint);
    }

    setEnemyLevelText(text: string): void {
        this.enemyLabel.text = text;
    }

    setAllyLevelText(text: string): void {
        this.allyLabel.text = text;
    }

    setSpeed(speed: AnimSpeed): void {
        for (const [key, btn] of this.speedButtons) {
            btn.redraw(key === speed ? 0x1f4b3a : 0x232c46, key === speed ? 0x39b784 : 0x4b5a86);
        }
    }

    setAutoPlayer(enabled: boolean): void {
        this.autoPlayer = enabled;
        this.autoButton.label.text = enabled ? 'Phe ta do AI điều khiển: BẬT' : 'Phe ta do AI điều khiển: TẮT';
        this.autoButton.redraw(enabled ? 0x1f4b3a : 0x232c46, enabled ? 0x39b784 : 0x4b5a86);
    }

    private buildLevelRow(title: string, y: number, onChange: (delta: number | null) => void): Text {
        const caption = new Text({ text: title, style: { fontFamily: FONT, fontSize: 21, fill: 0xffffff } });
        caption.position.set(24, y);
        this.addChild(caption);

        const defs: { text: string; x: number; w: number; run: () => void; max?: boolean }[] = [
            { text: '−10', x: 0, w: 64, run: () => onChange(-10) },
            { text: '−1', x: 72, w: 64, run: () => onChange(-1) },
            { text: 'Gốc', x: 144, w: 136, run: () => onChange(null) },
            { text: '+1', x: 288, w: 64, run: () => onChange(1) },
            { text: '+10', x: 360, w: 64, run: () => onChange(10) },
            { text: 'MAX', x: 432, w: 112, run: () => onChange(MAX_LEVEL), max: true },
        ];
        let valueLabel!: Text;
        for (const d of defs) {
            const isValue = d.w === 136;
            const btn = makeButton(
                d.text,
                d.w,
                48,
                isValue ? 0x2b3348 : d.max ? 0x1f4b3a : 0x4a2532,
                isValue ? 0x5c6b94 : d.max ? 0x39b784 : 0xa84863,
                d.run
            );
            btn.view.position.set(24 + d.x, y + 36);
            this.addChild(btn.view);
            if (isValue) valueLabel = btn.label;
        }
        return valueLabel;
    }

    private buildSpeedRow(y: number): void {
        const caption = new Text({
            text: 'Tốc độ hoạt ảnh',
            style: { fontFamily: FONT, fontSize: 21, fill: 0xffffff },
        });
        caption.position.set(24, y);
        this.addChild(caption);

        ([0.5, 1, 2] as const).forEach((speed, i) => {
            const btn = makeButton(`${speed}x`, 136, 48, 0x232c46, 0x4b5a86, () => {
                this.setSpeed(speed);
                this.opts.onSpeed(speed);
            });
            btn.view.position.set(24 + i * 144, y + 36);
            this.speedButtons.set(speed, btn);
            this.addChild(btn.view);
        });
        this.setSpeed(1);
    }

    private buildAutoRow(y: number): void {
        this.autoButton = makeButton('', WIDTH - 48, 48, 0x232c46, 0x4b5a86, () => {
            this.opts.onAutoPlayer(!this.autoPlayer);
        }, 21);
        this.autoButton.view.position.set(24, y);
        this.addChild(this.autoButton.view);
        this.setAutoPlayer(false);
    }
}
