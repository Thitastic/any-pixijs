import { Assets, Container, Graphics, NineSliceSprite, Rectangle, Sprite, type Texture } from 'pixi.js';
import type { Player } from '../game/Player';

export interface ProfilePart {
    x: number;
    y: number;
    width: number;
    height: number;
    zIndex: number;
}
export interface ProfileLayout {
    body: ProfilePart;
    flag: ProfilePart;
    avatar: ProfilePart;
    levelLabel: ProfilePart;
    digits: ProfilePart & { gap: number };
    gaugeBg: ProfilePart & { cap: number };
    gaugeBar: ProfilePart & { cap: number };
}
export type ProfileLayoutOverrides = { [K in keyof ProfileLayout]?: Partial<ProfileLayout[K]> };
export interface ProfileOptions {
    avatar?: string;
    layout?: ProfileLayoutOverrides;
    onSelect?: (player: Player) => void;
}
const ROOT = '/res/profiles/';

// All coordinates are local pixels, measured from the profile's top-left.
// Edit these defaults or pass layout overrides from HomeScreen.
function defaultLayout(w: number, h: number, fw: number, fh: number): ProfileLayout {
    return {
        body:       { x: 0, y: 0, width: w, height: h, zIndex: 1 },
        flag:       { x: 0, y: 0, width: fw, height: fh, zIndex: 2 },
        avatar:     { x: w * .58, y: h * .12, width: w * .34, height: h * .76, zIndex: 0 },
        levelLabel: { x: fw * .19, y: fh * .24, width: fw * .62, height: fh * .16, zIndex: 3 },
        digits:     { x: fw * .12, y: fh * .44, width: fw * .76, height: fh * .31, gap: 1, zIndex: 3 },
        gaugeBg:    { x: fw * .12, y: fh * .08, width: fw * .76, height: fh * .10, cap: .35, zIndex: 3 },
        gaugeBar:   { x: fw * .16, y: fh * .10, width: fw * .68, height: fh * .06, cap: .35, zIndex: 4 },
    };
}

export class ProfileButton extends Container {
    private player: Player;
    private options: ProfileOptions;
    private parts = new Container();
    private digits = new Container();
    private digitTextures: Texture[] = [];
    private layoutData?: ProfileLayout;
    private baseLayout?: ProfileLayout;
    private textures?: { body: Texture; flag: Texture; avatar: Texture; label: Texture; bg: Texture; bar: Texture };
    private bar?: NineSliceSprite;
    private unsubscribe?: () => void;
    private loading?: Promise<void>;

    constructor(player: Player, options: ProfileOptions = {}) {
        super();
        this.player = player;
        this.options = options;
        this.parts.sortableChildren = true;
        this.addChild(this.parts);
        this.eventMode = 'static';
        this.interactiveChildren = false;
        this.cursor = 'pointer';
        this.on('pointertap', () => this.options.onSelect?.(this.player));
    }
    init(): Promise<void> {
        this.loading ??= this.build();
        return this.loading;
    }
    private async build(): Promise<void> {
        const [body, flag, avatar, label, bg, bar, ...digits] = await Promise.all([
            Assets.load<Texture>(ROOT + 'intro_myhome_profile.png'),
            Assets.load<Texture>(ROOT + 'intro_myhome_profile_flag_normal.png'),
            Assets.load<Texture>(this.options.avatar ?? ROOT + 'profile_img_001.png'),
            Assets.load<Texture>(ROOT + 'ml_intro_level01_en.png'),
            Assets.load<Texture>(ROOT + 'intro_myhome_gage_bg.png'),
            Assets.load<Texture>(ROOT + 'intro_myhome_gage_bar.png'),
            ...Array.from({ length: 10 }, (_, i) => Assets.load<Texture>(ROOT + `intro_myhome_profile_num_0${i}.png`)),
        ]);
        if (this.destroyed) return;
        this.textures = { body, flag, avatar, label, bg, bar };
        this.digitTextures = digits;
        this.baseLayout = defaultLayout(body.width, body.height, flag.width, flag.height);
        this.setLayout(this.options.layout ?? {});
        this.unsubscribe = this.player.subscribe(() => this.refresh());
    }
    get layout(): ProfileLayout | undefined {
        return this.layoutData ? structuredClone(this.layoutData) : undefined;
    }
    setLayout(overrides: ProfileLayoutOverrides): void {
        if (!this.baseLayout || !this.textures || this.destroyed) return;
        const b = this.layoutData ?? this.baseLayout;
        const l: ProfileLayout = {
            body: { ...b.body, ...overrides.body }, flag: { ...b.flag, ...overrides.flag },
            avatar: { ...b.avatar, ...overrides.avatar }, levelLabel: { ...b.levelLabel, ...overrides.levelLabel },
            digits: { ...b.digits, ...overrides.digits }, gaugeBg: { ...b.gaugeBg, ...overrides.gaugeBg },
            gaugeBar: { ...b.gaugeBar, ...overrides.gaugeBar },
        };
        for (const p of Object.values(l)) {
            if (![p.x, p.y, p.width, p.height, p.zIndex].every(Number.isFinite) || p.width <= 0 || p.height <= 0) throw new Error('Invalid profile layout');
        }
        this.layoutData = l;
        this.rebuild();
    }
    private sprite(texture: Texture, p: ProfilePart, fit = false): Sprite {
        const s = new Sprite(texture);
        if (fit) {
            s.scale.set(Math.min(p.width / texture.width, p.height / texture.height));
            s.position.set(p.x + (p.width - s.width) / 2, p.y + (p.height - s.height) / 2);
        } else {
            s.width = p.width; s.height = p.height; s.position.set(p.x, p.y);
        }
        s.zIndex = p.zIndex;
        return s;
    }
    private gauge(texture: Texture, p: ProfilePart & { cap: number }): NineSliceSprite {
        const cap = Math.max(0, Math.min(.49, p.cap));
        const edge = texture.width * cap;
        const s = new NineSliceSprite({ texture, leftWidth: edge, rightWidth: edge, topHeight: 0, bottomHeight: 0 });
        // Scale height uniformly, then stretch only the middle along X.
        const scale = p.height / texture.height;
        s.scale.set(scale);
        s.width = p.width / scale;
        s.height = texture.height;
        s.position.set(p.x, p.y);
        s.zIndex = p.zIndex;
        return s;
    }
    private rebuild(): void {
        const l = this.layoutData, t = this.textures;
        if (!l || !t) return;
        for (const child of this.parts.removeChildren()) child.destroy({ children: true });
        this.digits = new Container();
        const avatar = new Sprite(t.avatar);
        const a = l.avatar;
        avatar.anchor.set(.5);
        avatar.scale.set(Math.max(a.width / t.avatar.width, a.height / t.avatar.height));
        avatar.position.set(a.x + a.width / 2, a.y + a.height / 2);
        avatar.zIndex = a.zIndex;
        const mask = new Graphics().rect(a.x, a.y, a.width, a.height).fill(0xffffff);
        avatar.mask = mask;
        this.bar = this.gauge(t.bar, l.gaugeBar);
        this.digits.zIndex = l.digits.zIndex;
        this.parts.addChild(avatar, mask, this.sprite(t.body, l.body), this.sprite(t.flag, l.flag), this.sprite(t.label, l.levelLabel, true), this.gauge(t.bg, l.gaugeBg), this.bar, this.digits);
        this.refresh();
        const bounds = this.parts.getLocalBounds();
        this.hitArea = new Rectangle(bounds.x, bounds.y, bounds.width, bounds.height);
    }
    refresh(): void {
        const l = this.layoutData;
        if (!l || !this.bar || !this.textures) return;
        for (const child of this.digits.removeChildren()) child.destroy();
        const d = l.digits;
        let x = 0;
        for (const n of String(this.player.level)) {
            const t = this.digitTextures[Number(n)];
            if (!t) continue;
            const s = new Sprite(t);
            s.scale.set(d.height / t.height);
            s.x = x;
            this.digits.addChild(s);
            x += s.width + d.gap;
        }
        const width = Math.max(0, x - d.gap);
        const scale = Math.min(1, d.width / Math.max(1, width));
        this.digits.scale.set(scale);
        this.digits.position.set(d.x + (d.width - width * scale) / 2, d.y + (d.height - d.height * scale) / 2);
        const p = l.gaugeBar, t = this.textures.bar;
        const progress = Math.max(0, Math.min(1, this.player.progress));
        this.bar.visible = progress > 0;
        if (progress > 0) {
            const sy = p.height / t.height;
            const desired = p.width * progress;
            const minWidth = t.width * Math.max(0, Math.min(.49, p.cap)) * 2;
            const localWidth = Math.max(desired / sy, minWidth, .001);
            this.bar.width = localWidth;
            this.bar.scale.set(desired / localWidth, sy);
        }
    }
    override destroy(): void {
        if (this.destroyed) return;
        this.unsubscribe?.();
        super.destroy({ children: true });
    }
}
