import { Assets, Container, Graphics, Sprite, Text, type Texture } from 'pixi.js';
import {
    EFFECT_BG_ASSETS,
    isInstantDef,
    resolveEffectCategory,
    type EffectDefinition,
    type EffectSpec,
    type EffectVisualCategory,
    type Element,
} from '../game/models';

/** Một hiệu ứng đang áp lên một đơn vị (kéo dài nhiều lượt). */
export interface ActiveEffect {
    def: EffectDefinition;
    category: EffectVisualCategory;
    /** Số lượt còn lại (hiển thị trên icon). */
    turnsLeft: number;
    /** Tổng số lượt khi mới áp. */
    totalTurns: number;
    percent: number;
    /** Sát thương/hồi máu theo lượt, giá trị chốt lúc áp (chỉ dùng khi AI mô phỏng). */
    /** Lượng khiên còn lại do hiệu ứng này tạo ra; hết lượt hoặc bị phá thì khiên tương ứng biến mất. */
    shieldLeft?: number;
    periodic?: { raw: number; element: Element; damageKind: 'physical' | 'magical' | 'unspecified' };
}

// Thông số căn chỉnh icon lõi đã lưu bởi Dev Studio (Ghép Icon Hiệu Ứng) trong effect.iconCompose
interface IconCompose {
    category?: EffectVisualCategory;
    scale?: number;
    offsetX?: number;
    offsetY?: number;
    rotation?: number;
    opacity?: number;
}
type EffectWithCompose = EffectDefinition & { iconCompose?: IconCompose };

export const CATEGORY_COLORS: Record<EffectVisualCategory, number> = {
    buff: 0x2ecc71, // xanh
    debuff: 0xe74c3c, // đỏ
    control: 0x9b59b6, // tím
};

export const CATEGORY_LABELS: Record<EffectVisualCategory, string> = {
    buff: 'Tăng cường',
    debuff: 'Suy yếu',
    control: 'Khống chế',
};

const STAT_LABELS: Record<string, string> = {
    atk: 'ATK',
    magical_atk: 'MATK',
    physical_def: 'P.DEF',
    magical_def: 'M.DEF',
    speed: 'Speed',
    evade: 'Evade',
    skill_evade: 'Skill Evade',
    hit_rate: 'Hit',
    critical_rate: 'Crit',
    critical_damage: 'Crit DMG',
    hp: 'HP',
    healing_received: 'Hồi máu nhận',
};
const CONTROL_LABELS: Record<string, string> = {
    stun: 'Choáng',
    silence: 'Câm lặng',
    charm: 'Mê hoặc',
};

/**
 * Chọn màu khung: ưu tiên loại nền đã chọn trong Dev Studio; nếu chưa chọn thì suy ra từ kind.
 * Sát thương theo lượt (cháy, độc...) tính là debuff (khung đỏ).
 */
export function effectCategory(def: EffectDefinition): EffectVisualCategory {
    const saved = (def as EffectWithCompose).iconCompose?.category;
    if (saved) return saved;
    if (def.kind === 'damage') return 'debuff';
    return resolveEffectCategory(def.kind);
}

/**
 * Tạo ActiveEffect từ một effect của skill.
 * Hiệu ứng 1 lượt cũng hiện ngay; nó chỉ mất khi đơn vị bị ảnh hưởng đến lượt (hoặc mất lượt).
 * Trả về null nếu hiệu ứng không có lượt nào hoặc là hiệu ứng tức thời.
 */
export function buildActiveEffect(
    spec: EffectSpec,
    def: EffectDefinition | undefined
): ActiveEffect | null {
    if (!def || isInstantDef(def)) return null;
    const rawTurns = Math.round(spec.turns ?? def.turns ?? 0);
    // Khiên luôn tồn tại ít nhất 1 lượt (giống BattleEngine)
    const turns = def.kind === 'shield' ? Math.max(1, rawTurns) : rawTurns;
    if (turns < 1) return null;

    return {
        def,
        category: effectCategory(def),
        turnsLeft: turns,
        totalTurns: turns,
        percent: spec.percent ?? def.percent ?? 0,
    };
}

/** Mô tả ngắn của hiệu ứng (dùng ở sidebar). */
export function describeEffect(effect: ActiveEffect): string {
    const { def, percent } = effect;
    if (def.description) return def.description;

    const sign = percent > 0 ? '+' : '';
    const stat = def.stat ? (STAT_LABELS[def.stat] ?? def.stat) : '';
    switch (def.kind) {
        case 'control':
            return CONTROL_LABELS[def.control ?? ''] ?? 'Bị khống chế, không thể hành động.';
        case 'buff':
            return stat ? `${stat} ${sign}${percent}%` : `Tăng cường ${percent}%`;
        case 'debuff':
            return stat ? `${stat} -${Math.abs(percent)}%` : `Suy yếu ${Math.abs(percent)}%`;
        case 'damage':
            return `Gây sát thương ${percent}% mỗi lượt`;
        case 'heal':
            return `Hồi ${percent}% mỗi lượt`;
        case 'shield':
            return `Khiên ${percent}%`;
        case 'weakness':
            return 'Chịu thêm sát thương từ hệ khắc.';
        case 'immunity':
            return 'Miễn nhiễm sát thương / khống chế.';
        case 'taunt':
            return 'Thu hút mọi sát thương và hiệu ứng của phe địch.';
        case 'control_immunity':
            return 'Miễn nhiễm mọi khống chế.';
        case 'mineral_restore':
            return `Hồi ${percent} mineral mỗi lượt`;
        default:
            return '';
    }
}

/**
 * Icon hiệu ứng: khung nền theo loại (xanh / đỏ / tím) + icon lõi + số lượt còn lại.
 * Trả về ngay; ảnh được tải bất đồng bộ và gắn vào sau.
 */
export function createEffectBadge(effect: ActiveEffect, size: number, showTurns = true): Container {
    const badge = new Container();
    const color = CATEGORY_COLORS[effect.category];
    const radius = Math.max(4, size * 0.16);

    const base = new Graphics().roundRect(0, 0, size, size, radius).fill({ color, alpha: 0.35 });
    badge.addChild(base);

    const art = new Container();
    badge.addChild(art);

    const frame = new Graphics()
        .roundRect(0, 0, size, size, radius)
        .stroke({ width: Math.max(1.5, size * 0.06), color, alpha: 0.95 });
    badge.addChild(frame);

    void fillBadgeArt(art, effect, size, radius);

    if (showTurns) {
        const turns = new Text({
            text: String(effect.turnsLeft),
            style: {
                fontFamily: 'LineBold, sans-serif',
                fontSize: Math.max(11, Math.round(size * 0.46)),
                fill: 0xffffff,
                stroke: { color: 0x090b10, width: 4 },
            },
        });
        turns.anchor.set(1, 1);
        turns.position.set(size - 1, size + 1);
        badge.addChild(turns);
    }

    return badge;
}

const warnedPaths = new Set<string>();

/** Báo lỗi (một lần cho mỗi đường dẫn) kèm HTTP status và content-type để biết file thật sự có tồn tại không. */
async function diagnoseLoadFailure(path: string, err: unknown): Promise<void> {
    if (warnedPaths.has(path)) return;
    warnedPaths.add(path);
    try {
        const res = await fetch(path);
        console.warn(
            `[EffectBadge] Không tải được "${path}" -> HTTP ${res.status}, content-type: ${res.headers.get('content-type')}`,
            err
        );
    } catch (fetchErr) {
        console.warn(`[EffectBadge] Không tải được "${path}" (fetch lỗi)`, fetchErr);
    }
}

async function loadTexture(path: string | undefined): Promise<Texture | null> {
    if (!path) return null;
    try {
        return await Assets.load<Texture>(path);
    } catch (err) {
        void diagnoseLoadFailure(path, err);
        return null;
    }
}

async function fillBadgeArt(
    art: Container,
    effect: ActiveEffect,
    size: number,
    radius: number
): Promise<void> {
    const cfg = (effect.def as EffectWithCompose).iconCompose;
    if (!effect.def.asset && !warnedPaths.has(`no-asset:${effect.def.id}`)) {
        warnedPaths.add(`no-asset:${effect.def.id}`);
        console.warn(`[EffectBadge] Effect ${effect.def.id} (${effect.def.name}) không có "asset" trong game-data.json`);
    }
    const [bgTex, iconTex] = await Promise.all([
        loadTexture(EFFECT_BG_ASSETS[effect.category]),
        loadTexture(effect.def.asset),
    ]);
    if (art.destroyed) return;

    if (bgTex) {
        const bg = new Sprite(bgTex);
        bg.width = size;
        bg.height = size;
        art.addChild(bg);
    }

    if (iconTex) {
        const icon = new Sprite(iconTex);
        icon.anchor.set(0.5);
        const fit = Math.min(size / iconTex.width, size / iconTex.height) * (cfg?.scale ?? 0.72);
        icon.scale.set(fit);
        // Offset của Dev Studio tính trên nền 128px
        const ratio = size / 128;
        icon.position.set(
            size / 2 + (cfg?.offsetX ?? 0) * ratio,
            size / 2 + (cfg?.offsetY ?? 0) * ratio
        );
        icon.rotation = ((cfg?.rotation ?? 0) * Math.PI) / 180;
        icon.alpha = cfg?.opacity ?? 1;
        art.addChild(icon);
    } else {
        // Không có icon lõi -> hiện chữ cái đầu của tên hiệu ứng
        const letter = new Text({
            text: effect.def.name.charAt(0).toUpperCase(),
            style: {
                fontFamily: 'LineBold, sans-serif',
                fontSize: Math.round(size * 0.5),
                fill: 0xffffff,
                stroke: { color: 0x090b10, width: 3 },
            },
        });
        letter.anchor.set(0.5);
        letter.position.set(size / 2, size / 2);
        art.addChild(letter);
    }

    // Bo góc theo khung
    const mask = new Graphics().roundRect(0, 0, size, size, radius).fill(0xffffff);
    art.addChild(mask);
    art.mask = mask;
}
