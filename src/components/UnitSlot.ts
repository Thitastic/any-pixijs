import type { ModifierEffect } from '../game/damage';
import {
    Assets,
    Container,
    Graphics,
    Sprite,
    Text,
    type Texture,
    type Ticker,
} from 'pixi.js';
import {
    characterAssets,
    ELEMENT_ASSETS,
    statsAtLevel,
    TYPE_ASSETS,
    type CharacterData,
} from '../game/models';
import { SamAsset, type SamCharacter } from '../lib/sam';
import { createEffectBadge, type ActiveEffect } from './EffectBadge';

// ── Màu dùng chung cho thanh máu và số bay ở màn hình ngoài ────────────────
export const DAMAGE_PREVIEW_COLOR = 0xff8c00; // Cam đậm: xem trước lượng HP bị trừ trên thanh máu
export const HEAL_COLOR = 0x2ed573; // Xanh lá: hồi máu
export const SHIELD_COLOR = 0x38d9ff; // Xanh ngọc sáng: tạo khiên

// Tâm mặt trên của bục (phần màu kem) nằm cao hơn tâm ảnh một đoạn = STAND_SURFACE_OFFSET * chiều cao ảnh.
// Nếu chân nhân vật còn cao/thấp so với mặt bục thì chỉnh số này (tăng = nhân vật lên cao hơn).
const STAND_SURFACE_OFFSET = 0.27;
// Đẩy chân nhân vật xuống nhẹ so với tâm mặt bục để đứng "trong" mặt bục thay vì ở mép sau.
const STAND_FOOT_DROP = 4;
const HOVER_SCALE_MULTIPLIER = 1.08;
const FRONT_Z = 50;

const HUD_BAR_WIDTH = 176;
const HUD_BAR_HEIGHT = 16;
// Đẩy thanh máu lên so với mép đáy bục (px). Tăng = thanh máu cao hơn.
const HUD_LIFT = 30;

// Hàng icon hiệu ứng nằm ngay dưới thanh máu
const EFFECT_BADGE_SIZE = 28;
const EFFECT_BADGE_GAP = 4;
const EFFECT_MAX_VISIBLE = 7;

// Icon skill đang hồi chiêu: góc phải dưới chân nhân vật
const CD_ICON_SIZE = 34;
const CD_ICON_GAP = 4;
const CD_OFFSET_X = 96; // mép phải của hàng icon so với tâm chân
const CD_OFFSET_Y = 4; // mép trên của hàng icon so với chân

export interface UnitSlotOptions {
    ticker: Ticker;
    /** Texture của bục đứng (pvp.png). */
    standTexture: Texture;
    /** Tâm của bục, theo toạ độ của container cha (stage). */
    standCenter: { x: number; y: number };
    standWidth: number;
    /** Khoảng cách từ mép đáy bục tới thanh máu. */
    hudGap: number;
    /** Vòng elip chọn mục tiêu trên mặt bục (chỉ dùng khi không có `selectTexture`). */
    marker: { rx: number; ry: number; color: number; alpha?: number };
    /**
     * Ảnh đánh dấu ô đang chọn, ghép đè lên bục (cùng tâm, cùng tỉ lệ với ảnh bục nên
     * nên vẽ cùng khung hình với pvp.png). Có ảnh này thì thay cho vòng elip.
     */
    selectTexture?: Texture;
    /** Phe ta quay mặt sang phải (+1), kẻ địch bị lật ngang (-1). */
    facing: 1 | -1;
    /** Scale gốc của nhân vật. */
    baseScale: number;
    /** zIndex của cả ô trong stage. */
    zIndex: number;
    /** Thứ tự ô (dùng cho kẻ địch: 0, 1, 2). */
    index?: number;
}

/** Phần xem trước hiển thị tạm thời trên thanh máu (khi đang rê chuột chọn mục tiêu). */
export interface HudPreview {
    previewDamage?: number;
    previewHeal?: number;
    previewShield?: number;
}

/**
 * Một ô đứng trên sàn đấu, gồm 3 phần:
 *  - Bục đứng (stand) + vòng chọn mục tiêu (targetMarker)
 *  - Nhân vật / ranger (anchor chứa sprite .sam, chân đặt ở tâm mặt bục)
 *  - Thanh máu (hud): icon hệ + vai trò, Lv, HP, khiên và phần xem trước
 *
 * Toạ độ của các phần con là toạ độ stage (component đặt tại gốc (0, 0) của stage),
 * nên `anchor.x / anchor.y` có thể dùng trực tiếp để tween hoặc đặt hiệu ứng.
 */
export class UnitSlot extends Container {
    readonly index: number;
    readonly stand: Sprite;
    readonly targetMarker: Container;
    /** Hào quang báo mục tiêu hợp lệ khi đang chọn skill (đỏ = địch, xanh = ta). */
    private readonly targetGlow = new Graphics();
    private glowColor: number | null = null;
    private glowStrength = 1;
    private glowTime = 0;
    private readonly glowStep = (t: Ticker): void => this.stepGlow(t.deltaMS);
    /** Container chứa ranger; di chuyển nó để nhân vật chạy tới mục tiêu. */
    readonly anchor: Container;
    readonly hud: Container;
    /** Hàng icon hiệu ứng (khung xanh / đỏ / tím) dưới thanh máu. */
    readonly effectRow: Container;
    /** Hàng icon skill đang hồi chiêu, ở góc phải dưới chân. */
    readonly cooldownRow: Container;
    private cooldownKey = '';
    private cooldownRevision = 0;
    /** Vị trí hiển thị số damage/hồi máu bay lên (trên thanh máu). */
    private readonly popupOffsetY = -165;
    /** Vị trí chân nhân vật khi đứng yên (tâm mặt bục). */
    readonly homePos: { x: number; y: number };

    data?: CharacterData;
    level = 1;
    currentHp = 1;
    maxHp = 1;
    shield = 0;
    private statusEffects: ActiveEffect[] = [];

    samChar?: SamCharacter;
    samAsset?: SamAsset;

    private readonly ticker: Ticker;
    private readonly baseScale: number;
    private readonly facing: 1 | -1;
    private readonly baseZ: number;
    private loadRevision = 0;
    private hudVersion = 0;

    constructor(opts: UnitSlotOptions) {
        super();
        this.ticker = opts.ticker;
        this.baseScale = opts.baseScale;
        this.facing = opts.facing;
        this.baseZ = opts.zIndex;
        this.index = opts.index ?? 0;
        this.zIndex = opts.zIndex;
        this.sortableChildren = true;

        // 1. Bục đứng
        this.stand = new Sprite(opts.standTexture);
        this.stand.anchor.set(0.5);
        this.stand.scale.set(opts.standWidth / opts.standTexture.width);
        this.stand.position.set(opts.standCenter.x, opts.standCenter.y);
        this.stand.zIndex = 1;

        this.homePos = {
            x: this.stand.x,
            y: this.stand.y - this.stand.height * STAND_SURFACE_OFFSET + STAND_FOOT_DROP,
        };

        // 2. Vòng chọn mục tiêu
        if (opts.selectTexture) {
            // Ảnh ghép đè lên bục: đặt đúng tâm + scale của bục
            const overlay = new Sprite(opts.selectTexture);
            overlay.anchor.set(0.5);
            overlay.scale.copyFrom(this.stand.scale);
            overlay.position.set(this.stand.x, this.stand.y);
            overlay.eventMode = 'none';
            this.targetMarker = overlay;
        } else {
            this.targetMarker = new Graphics()
                .ellipse(0, 0, opts.marker.rx, opts.marker.ry)
                .stroke({ width: 4, color: opts.marker.color, alpha: opts.marker.alpha ?? 0.9 });
            this.targetMarker.position.set(this.homePos.x, this.homePos.y);
        }
        this.targetMarker.visible = false;
        this.targetMarker.zIndex = 2;

        // Hào quang: nằm trên bục, sau nhân vật (anchor zIndex 10), cộng sáng
        this.targetGlow.position.set(this.homePos.x, this.homePos.y);
        this.targetGlow.visible = false;
        this.targetGlow.eventMode = 'none';
        this.targetGlow.blendMode = 'add';
        this.targetGlow.zIndex = 3;

        // 3. Thanh máu nằm ngay dưới mép đáy của bục
        this.hud = new Container();
        this.hud.position.set(
            this.stand.x,
            this.stand.y + this.stand.height * 0.5 + opts.hudGap - HUD_LIFT
        );
        this.hud.zIndex = 5;

        // 3b. Hàng icon hiệu ứng dưới thanh máu
        this.effectRow = new Container();
        this.effectRow.position.set(this.hud.x, this.hud.y + HUD_BAR_HEIGHT + 10);
        this.effectRow.zIndex = 5;

        // 3c. Hàng icon skill đang hồi chiêu (góc phải dưới chân)
        this.cooldownRow = new Container();
        this.cooldownRow.position.set(this.homePos.x + CD_OFFSET_X, this.homePos.y + CD_OFFSET_Y);
        this.cooldownRow.zIndex = 5;
        this.cooldownRow.eventMode = 'none';

        // 4. Ranger
        this.anchor = new Container();
        this.anchor.position.set(this.homePos.x, this.homePos.y);
        this.anchor.zIndex = 10;
        this.anchor.eventMode = 'static';
        this.anchor.cursor = 'pointer';

        this.addChild(this.stand, this.targetMarker, this.targetGlow, this.hud, this.effectRow, this.anchor);
    }

    /** Toạ độ để spawn popup số damage/hồi máu: luôn nằm phía trên thanh máu. */
    get popupX(): number {
        return this.homePos.x;
    }

    get popupY(): number {
        return this.homePos.y + this.popupOffsetY;
    }

    /**
     * Đưa thanh máu + hàng icon hiệu ứng sang một layer chung nằm trên mọi nhân vật,
     * để không bị nhân vật ở ô khác che. Toạ độ ô là toạ độ sân nên giữ nguyên vị trí.
     */
    attachHudTo(layer: Container): void {
        layer.addChild(this.hud, this.effectRow, this.cooldownRow);
    }

    get hasUnit(): boolean {
        return Boolean(this.data);
    }

    /** Các hiệu ứng đang áp lên đơn vị này (chỉ gồm hiệu ứng kéo dài hơn 1 lượt). */
    get activeEffects(): readonly ActiveEffect[] {
        return this.statusEffects;
    }

    /** Cung cấp modifier bị động từ ability (Haste, Sturdy, Skill Barrier...). Do màn chơi gán. */
    passiveMods?: (slot: UnitSlot) => readonly ModifierEffect[];

    /** Mọi modifier chỉ số đang có: hiệu ứng kéo dài + bị động từ ability. */
    get modifiers(): readonly ModifierEffect[] {
        const passive = this.passiveMods?.(this) ?? [];
        return passive.length ? [...this.statusEffects, ...passive] : this.statusEffects;
    }

    // ── Gán / gỡ đơn vị ───────────────────────────────────────────────────

    /** Đặt một đơn vị lên bục: tính lại máu (đầy), dựng thanh máu và tải ranger. */
    async setUnit(data: CharacterData, level: number): Promise<void> {
        const token = ++this.loadRevision;
        this.clearRanger();

        this.data = data;
        this.level = level;
        this.maxHp = Math.max(1, Math.round(statsAtLevel(data, level).hp));
        this.currentHp = this.maxHp;
        this.shield = 0;
        this.clearEffects();

        await Promise.all([this.refreshHud(), this.loadRanger(data, token)]);
    }

    /** Gỡ đơn vị khỏi bục (xoá ranger + thanh máu). */
    clearUnit(): void {
        ++this.loadRevision;
        ++this.hudVersion;
        this.clearRanger();
        this.data = undefined;
        this.clearEffects();
        this.destroyChildren(this.hud);
        this.setCooldownIcons([]);
        this.setMarkerVisible(false);
        this.setTargetGlow(null);
    }

    private async loadRanger(data: CharacterData, token: number): Promise<void> {
        try {
            const paths = characterAssets(data.id);
            const asset = await SamAsset.load({
                sam: paths.sam,
                plist: paths.plist,
                atlas: paths.atlas,
            });

            if (this.destroyed || token !== this.loadRevision) {
                asset.destroy();
                return;
            }

            this.samAsset = asset;
            const samChar = asset.create({
                type: 'character',
                idle: 'idle',
                autoPlay: true,
                ticker: this.ticker,
            });
            this.samChar = samChar;

            samChar.scale.set(this.facing * this.baseScale, this.baseScale);
            this.alignFeetToAnchor(samChar);

            this.anchor.position.set(this.homePos.x, this.homePos.y);
            this.anchor.addChild(samChar);
            this.ticker.start();
        } catch (err) {
            if (token === this.loadRevision && !this.destroyed) {
                console.warn(`Không tải được sprite .sam cho ${data.id}:`, err);
            }
        }
    }

    private clearRanger(): void {
        this.samChar?.destroy();
        this.samChar = undefined;
        this.samAsset?.destroy();
        this.samAsset = undefined;
        this.anchor.removeChildren();
    }

    /**
     * Gốc (0, 0) của file .sam không nằm ở chân nhân vật nên nhân vật dễ lệch khỏi bục.
     * Đo bounds ở pose idle, đặt pivot = giữa-đáy (chân) rồi position = (0, 0) của anchor (tâm mặt bục).
     * Pivot cố định một lần, không đo lại theo từng frame nên không trôi khi đổi pose.
     */
    private alignFeetToAnchor(samChar: SamCharacter): void {
        const apply = (): boolean => {
            if (samChar.destroyed) return true;
            const b = samChar.getLocalBounds();
            if (b.width <= 0 || b.height <= 0) return false;
            samChar.pivot.set(b.x + b.width / 2, b.y + b.height);
            samChar.position.set(0, 0);
            return true;
        };

        samChar.position.set(0, 0);
        if (apply()) return;

        // Frame đầu chưa có nội dung -> đo lại ở các tick kế tiếp
        let tries = 0;
        const retry = (): void => {
            if (apply() || ++tries >= 30) this.ticker.remove(retry);
        };
        this.ticker.add(retry);
    }

    // ── Hiển thị ──────────────────────────────────────────────────────────

    setMarkerVisible(visible: boolean): void {
        this.targetMarker.visible = visible;
    }

    /**
     * Bật / tắt hào quang mục tiêu. `color` null = tắt.
     * `strength` (0..1) là độ sáng: mục tiêu đang rê chuột sáng hơn các mục tiêu còn lại.
     */
    setTargetGlow(color: number | null, strength = 1): void {
        const changed = color !== this.glowColor || strength !== this.glowStrength;
        const wasOn = this.glowColor !== null;
        this.glowColor = color;
        this.glowStrength = strength;
        if (color === null) {
            if (wasOn) this.ticker.remove(this.glowStep);
            this.targetGlow.clear();
            this.targetGlow.visible = false;
            return;
        }
        if (!wasOn) {
            this.glowTime = 0;
            this.ticker.add(this.glowStep);
        }
        this.targetGlow.visible = true;
        if (changed) this.drawGlow(color);
    }

    private drawGlow(color: number): void {
        const k = this.glowStrength;
        const g = this.targetGlow.clear();
        // Hào quang phía sau nhân vật: các elip lớn dần, mờ dần
        for (let i = 0; i < 7; i++) {
            const t = i / 6;
            g.ellipse(0, -96, 70 + t * 62, 118 + t * 70).fill({ color, alpha: (0.11 - t * 0.08) * k });
        }
        // Quầng sáng dưới chân, trên mặt bục
        for (let i = 0; i < 5; i++) {
            const t = i / 4;
            g.ellipse(0, 0, 96 + t * 38, 28 + t * 14).fill({ color, alpha: (0.2 - t * 0.14) * k });
        }
        g.ellipse(0, 0, 102, 30).stroke({ width: 5, color, alpha: 0.95 * k });
    }

    private stepGlow(deltaMS: number): void {
        if (this.destroyed || this.glowColor === null) return;
        this.glowTime += deltaMS;
        this.targetGlow.alpha = 0.72 + 0.28 * Math.sin(this.glowTime / 210);
    }

    /** Phóng nhẹ nhân vật khi rê chuột chọn mục tiêu. */
    setHovered(hovered: boolean): void {
        if (!this.samChar || this.samChar.destroyed) return;
        const s = this.baseScale * (hovered ? HOVER_SCALE_MULTIPLIER : 1);
        this.samChar.scale.set(this.facing * s, s);
    }

    /** Đưa ô lên trên cùng (khi đang ra chiêu). */
    raise(): void {
        this.zIndex = FRONT_Z;
        this.parent?.sortChildren();
    }

    lower(): void {
        this.zIndex = this.baseZ;
        this.parent?.sortChildren();
    }

    // ── Thanh máu ─────────────────────────────────────────────────────────

    /** Vẽ lại thanh máu theo currentHp / shield hiện tại (kèm phần xem trước nếu có). */
    async refreshHud(preview?: HudPreview): Promise<void> {
        if (!this.data) return;
        await this.renderHud(this.data, this.level, this.facing === 1, preview ?? {});
        // Vẽ xem trước thì không báo thay đổi (chỉ báo khi trạng thái thật đổi)
        if (!preview && !this.destroyed) this.emit('changed');
    }

    // ── Hiệu ứng kéo dài (hàng icon dưới thanh máu) ───────────────────────

    /** Áp hiệu ứng mới; cùng một effect đang có thì làm mới số lượt. */
    addEffects(incoming: readonly ActiveEffect[]): void {
        // Đang miễn nhiễm khống chế thì không nhận thêm khống chế nào
        const list = this.statusEffects.some(e => e.def.kind === 'control_immunity')
            ? incoming.filter(e => e.def.kind !== 'control')
            : incoming;
        if (list.length === 0) return;
        for (const eff of list) {
            const existing = this.statusEffects.find(e => e.def.id === eff.def.id);
            if (existing) {
                existing.turnsLeft = Math.max(existing.turnsLeft, eff.turnsLeft);
                existing.totalTurns = Math.max(existing.totalTurns, eff.totalTurns);
                existing.percent = eff.percent;
                existing.periodic = eff.periodic;
                if (eff.shieldLeft !== undefined) {
                    existing.shieldLeft = (existing.shieldLeft ?? 0) + eff.shieldLeft;
                }
            } else {
                this.statusEffects.push({ ...eff });
            }
        }
        this.renderEffects();
        this.emit('changed');
    }

    /** Gỡ các hiệu ứng thoả điều kiện (vd. phá Bảo hộ). Trả về số hiệu ứng đã gỡ. */
    removeEffects(predicate: (effect: ActiveEffect) => boolean): number {
        const before = this.statusEffects.length;
        this.statusEffects = this.statusEffects.filter(e => !predicate(e));
        const removed = before - this.statusEffects.length;
        if (removed > 0) {
            this.renderEffects();
            this.emit('changed');
        }
        return removed;
    }

    /** Qua một lượt: trừ số lượt còn lại, hiệu ứng hết hạn thì gỡ bỏ. */
    tickEffects(): void {
        if (this.statusEffects.length === 0) return;
        for (const eff of this.statusEffects) eff.turnsLeft -= 1;

        // Khiên hết lượt thì phần khiên còn lại của hiệu ứng đó cũng biến mất
        let expiredShield = 0;
        for (const e of this.statusEffects) {
            if (e.turnsLeft <= 0) expiredShield += e.shieldLeft ?? 0;
        }
        this.statusEffects = this.statusEffects.filter(e => e.turnsLeft > 0);
        if (expiredShield > 0) {
            this.shield = Math.max(0, this.shield - expiredShield);
            void this.refreshHud();
        }
        this.renderEffects();
        this.emit('changed');
    }

    /**
     * Khiên đỡ sát thương: trừ vào tổng khiên và vào từng hiệu ứng khiên (cũ nhất trước).
     * Hiệu ứng khiên cạn thì gỡ khỏi hàng icon. Trả về lượng sát thương đã được khiên hấp thụ.
     */
    absorbShield(amount: number): number {
        const absorbed = Math.min(Math.max(0, this.shield), Math.max(0, amount));
        if (absorbed <= 0) return 0;
        this.shield -= absorbed;

        let left = absorbed;
        for (const e of this.statusEffects) {
            if (left <= 0) break;
            if (!e.shieldLeft) continue;
            const used = Math.min(left, e.shieldLeft);
            e.shieldLeft -= used;
            left -= used;
        }
        const before = this.statusEffects.length;
        this.statusEffects = this.statusEffects.filter(e => e.shieldLeft === undefined || e.shieldLeft > 0);
        if (this.statusEffects.length !== before) {
            this.renderEffects();
            this.emit('changed');
        }
        return absorbed;
    }

    clearEffects(): void {
        if (this.statusEffects.length === 0 && this.effectRow.children.length === 0) return;
        this.statusEffects = [];
        this.renderEffects();
        this.emit('changed');
    }

    private renderEffects(): void {
        this.destroyChildren(this.effectRow);
        if (this.destroyed) return;

        const visible = this.statusEffects.slice(0, EFFECT_MAX_VISIBLE);
        const step = EFFECT_BADGE_SIZE + EFFECT_BADGE_GAP;
        const extra = this.statusEffects.length - visible.length;
        const slots = visible.length + (extra > 0 ? 1 : 0);
        const startX = -((slots * step - EFFECT_BADGE_GAP) / 2);

        visible.forEach((eff, i) => {
            const badge = createEffectBadge(eff, EFFECT_BADGE_SIZE, false); // số lượt chỉ hiện ở panel chi tiết
            badge.position.set(startX + i * step, 0);
            this.effectRow.addChild(badge);
        });

        if (extra > 0) {
            const more = new Text({
                text: `+${extra}`,
                style: {
                    fontFamily: 'LineBold, sans-serif',
                    fontSize: 16,
                    fill: 0xffffff,
                    stroke: { color: 0x090b10, width: 4 },
                },
            });
            more.anchor.set(0, 0.5);
            more.position.set(startX + visible.length * step + 2, EFFECT_BADGE_SIZE / 2);
            this.effectRow.addChild(more);
        }
    }

    /**
     * Hiện icon các skill ở góc phải dưới chân: sẵn sàng = sáng viền xanh, đang hồi = mờ kèm số lượt còn lại.
     * Truyền mảng rỗng để ẩn. Không đổi gì thì không vẽ lại.
     */
    setCooldownIcons(items: readonly { icon?: string | undefined; label: string; left: number; total?: number }[]): void {
        if (this.destroyed) return;
        const list = this.data ? items : [];
        const key = list.map(i => `${i.icon ?? i.label}:${i.left}:${i.total ?? 0}`).join('|');
        if (key === this.cooldownKey) return;
        this.cooldownKey = key;
        const token = ++this.cooldownRevision;
        this.destroyChildren(this.cooldownRow);

        const step = CD_ICON_SIZE + CD_ICON_GAP;
        list.forEach((it, i) => {
            const box = new Container();
            // Hàng căn mép phải: icon đầu tiên sát phải nhất
            box.position.set(-(i + 1) * step + CD_ICON_GAP, 0);
            const cooling = it.left > 0;
            const bg = new Graphics()
                .roundRect(0, 0, CD_ICON_SIZE, CD_ICON_SIZE, 7)
                .fill({ color: 0x14171f, alpha: 0.92 })
                .stroke({ width: 2, color: cooling ? 0xffb347 : 0x5be37d, alpha: 0.95 });
            const holder = new Container();
            holder.label = 'cdIcon';
            const letter = new Text({
                text: (it.label.trim()[0] ?? '?').toUpperCase(),
                style: { fontFamily: 'LineBold, sans-serif', fontSize: 18, fill: 0xd9dde6 },
            });
            letter.anchor.set(0.5);
            letter.position.set(CD_ICON_SIZE / 2, CD_ICON_SIZE / 2);
            letter.label = 'cdLetter';
            holder.addChild(letter);
            // Lớp tối + số lượt còn lại
            const dim = new Graphics()
                .roundRect(0, 0, CD_ICON_SIZE, CD_ICON_SIZE, 7)
                .fill({ color: 0x000000, alpha: 0.55 });
            const num = new Text({
                text: String(it.left),
                style: {
                    fontFamily: 'LineBold, sans-serif',
                    fontSize: 20,
                    fill: 0xffffff,
                    stroke: { color: 0x090b10, width: 5 },
                },
            });
            num.anchor.set(0.5);
            num.position.set(CD_ICON_SIZE / 2, CD_ICON_SIZE / 2);
            if (cooling) {
                box.addChild(bg, holder, dim, num);
            } else {
                box.addChild(bg, holder);
                // Sẵn sàng: góc dưới phải ghi số lượt hồi chiêu của skill
                if ((it.total ?? 0) > 0) {
                    const cd = new Text({
                        text: `CD${it.total}`,
                        style: {
                            fontFamily: 'LineBold, sans-serif',
                            fontSize: 12,
                            fill: 0x9dffb4,
                            stroke: { color: 0x090b10, width: 4 },
                        },
                    });
                    cd.anchor.set(1, 1);
                    cd.position.set(CD_ICON_SIZE - 1, CD_ICON_SIZE + 1);
                    box.addChild(cd);
                }
            }
            this.cooldownRow.addChild(box);

            if (it.icon) {
                const path = it.icon;
                void Assets.load<Texture>(path)
                    .then(tex => {
                        if (this.destroyed || token !== this.cooldownRevision || holder.destroyed) return;
                        const sprite = new Sprite(tex);
                        sprite.anchor.set(0.5);
                        sprite.scale.set(Math.min((CD_ICON_SIZE - 6) / tex.width, (CD_ICON_SIZE - 6) / tex.height));
                        sprite.position.set(CD_ICON_SIZE / 2, CD_ICON_SIZE / 2);
                        holder.getChildByLabel('cdLetter')?.destroy();
                        holder.addChild(sprite);
                    })
                    .catch(err => console.warn('[UnitSlot] không tải được icon skill:', path, err));
            }
        });
    }

    /** Nháy sáng trên thanh máu khi nhận khiên hoặc hồi máu. */
    flashHud(color: number): void {
        const flash = new Graphics()
            .roundRect(-92, -4, 184, 24, 8)
            .fill({ color, alpha: 0.65 });
        this.hud.addChild(flash);

        let elapsed = 0;
        const durationMs = 520;
        const step = (ticker: Ticker): void => {
            // HUD có thể bị vẽ lại (và huỷ flash) trong lúc đang nháy
            if (this.destroyed || flash.destroyed) {
                this.ticker.remove(step);
                return;
            }
            elapsed += ticker.deltaMS;
            const t = Math.min(1, elapsed / durationMs);
            flash.alpha = 0.65 * (1 - t);
            flash.scale.set(1 + t * 0.08, 1 + t * 0.25);

            if (t >= 1) {
                this.ticker.remove(step);
                flash.destroy();
            }
        };
        this.ticker.add(step);
    }

    /**
     * Dựng thanh HUD kèm:
     * - Lớp phủ Khiên màu xanh ngọc (`SHIELD_COLOR`)
     * - Xem trước lượng HP bị trừ màu cam (`DAMAGE_PREVIEW_COLOR`) và số damage dự kiến
     * Nội dung mới được dựng xong rồi mới thay vào `hud` (đồng bộ), và lần vẽ cũ hoàn thành
     * muộn sẽ bị bỏ, nên rê chuột nhanh không làm HUD bị nhân đôi.
     */
    private async renderHud(
        data: CharacterData,
        level: number,
        isAlly: boolean,
        preview: HudPreview
    ): Promise<void> {
        const version = ++this.hudVersion;

        const maxHp = this.maxHp;
        const currentHp = Math.max(0, Math.min(maxHp, this.currentHp));
        const shield = Math.max(0, Math.round(this.shield));
        const previewDamage = Math.max(0, Math.round(preview.previewDamage ?? 0));
        const previewHeal = Math.max(0, Math.round(preview.previewHeal ?? 0));
        const previewShield = Math.max(0, Math.round(preview.previewShield ?? 0));

        const barWidth = HUD_BAR_WIDTH;
        const barHeight = HUD_BAR_HEIGHT;

        const topRow = new Container();
        topRow.position.set(-barWidth / 2, -28);

        const iconSize = 24;
        let offsetX = 0;

        const addIcon = async (path: string, gap: number): Promise<void> => {
            try {
                const tex = await Assets.load<Texture>(path);
                const icon = new Sprite(tex);
                icon.width = iconSize;
                icon.height = iconSize;
                icon.position.set(offsetX, 0);
                topRow.addChild(icon);
                offsetX += iconSize + gap;
            } catch {
                // Bỏ qua nếu thiếu icon
            }
        };

        await addIcon(ELEMENT_ASSETS[data.element], 4);
        await addIcon(TYPE_ASSETS[data.type], 8);

        // Bị huỷ hoặc đã có lần vẽ mới hơn -> bỏ kết quả này
        if (this.destroyed || version !== this.hudVersion) {
            topRow.destroy({ children: true });
            return;
        }

        const lvText = new Text({
            text: `Lv.${level}`,
            style: {
                fontFamily: 'LineBold, sans-serif',
                fontSize: 19,
                fill: isAlly ? 0x7ce38b : 0xff9b9b,
                stroke: { color: 0x0b0e17, width: 4 },
            },
        });
        lvText.position.set(offsetX, 1);
        topRow.addChild(lvText);

        // Ghi trước lượng damage / hồi máu / khiên ngay trên thanh máu
        if (previewDamage > 0) {
            const dmgPreviewText = new Text({
                text: `-${previewDamage.toLocaleString()}`,
                style: {
                    fontFamily: 'LineBold, sans-serif',
                    fontSize: 20,
                    fill: DAMAGE_PREVIEW_COLOR,
                    stroke: { color: 0x090b10, width: 5 },
                },
            });
            dmgPreviewText.anchor.set(1, 0);
            dmgPreviewText.position.set(barWidth, -2);
            topRow.addChild(dmgPreviewText);
        } else if (previewHeal > 0 || previewShield > 0) {
            const parts: string[] = [];
            if (previewHeal > 0) parts.push(`+${previewHeal.toLocaleString()} HP`);
            if (previewShield > 0) parts.push(`+${previewShield.toLocaleString()} Khiên`);
            const supportPreviewText = new Text({
                text: parts.join(' '),
                style: {
                    fontFamily: 'LineBold, sans-serif',
                    fontSize: 17,
                    fill: previewHeal > 0 ? HEAL_COLOR : SHIELD_COLOR,
                    stroke: { color: 0x090b10, width: 4 },
                },
            });
            supportPreviewText.anchor.set(1, 0);
            supportPreviewText.position.set(barWidth, 0);
            topRow.addChild(supportPreviewText);
        }

        const totalShield = shield + previewShield;
        const hpBg = new Graphics()
            .roundRect(-barWidth / 2 - 2, -2, barWidth + 4, barHeight + 4, 6)
            .fill(0x0b0e17)
            .stroke({
                width: previewDamage > 0 || totalShield > 0 ? 2.5 : 2,
                color:
                    previewDamage > 0
                        ? DAMAGE_PREVIEW_COLOR
                        : totalShield > 0
                            ? SHIELD_COLOR
                            : 0x3f4c6e,
            });

        // Phần HP bị trừ bởi previewDamage (trừ vào khiên trước, phần dư mới trừ vào HP)
        const damageAfterShield = Math.max(0, previewDamage - shield);
        const hpLostPreview = Math.min(currentHp, damageAfterShield);
        const hpRemainingAfterPreview = Math.max(0, currentHp - hpLostPreview);
        const hpAfterHealPreview = Math.min(maxHp, currentHp + previewHeal);

        const totalPool = Math.max(maxHp, hpAfterHealPreview + totalShield);
        const remainingRatio = totalPool > 0 ? hpRemainingAfterPreview / totalPool : 0;
        const lostRatio = totalPool > 0 ? hpLostPreview / totalPool : 0;
        const healGainRatio =
            totalPool > 0 ? Math.max(0, hpAfterHealPreview - currentHp) / totalPool : 0;
        const shieldRatio = totalPool > 0 ? totalShield / totalPool : 0;

        // 1. Phần HP còn lại
        const hpFill = new Graphics();
        const remainingWidth =
            hpRemainingAfterPreview > 0 ? Math.max(4, barWidth * remainingRatio) : 0;
        if (remainingWidth > 0) {
            hpFill
                .roundRect(-barWidth / 2, 0, remainingWidth, barHeight, 4)
                .fill(isAlly ? 0x2ecc71 : 0xe74c3c);
        }

        // 2. Phần HP dự kiến mất (cam)
        const previewFill = new Graphics();
        let rightEdgeOfHp = -barWidth / 2 + remainingWidth;
        if (hpLostPreview > 0) {
            const lostWidth = Math.max(
                8,
                Math.min(barWidth - remainingWidth, barWidth * lostRatio)
            );
            previewFill
                .roundRect(rightEdgeOfHp, 0, lostWidth, barHeight, 3)
                .fill(DAMAGE_PREVIEW_COLOR);
            rightEdgeOfHp += lostWidth;
        }

        // 3. Phần HP dự kiến hồi thêm (xanh sáng)
        if (healGainRatio > 0) {
            const healWidth = Math.max(
                6,
                Math.min(barWidth - remainingWidth, barWidth * healGainRatio)
            );
            previewFill
                .roundRect(rightEdgeOfHp, 0, healWidth, barHeight, 3)
                .fill({ color: 0x7bed9f, alpha: 0.9 });
            rightEdgeOfHp += healWidth;
        }

        // 4. Lớp thanh khiên màu xanh ngọc sáng
        const shieldFill = new Graphics();
        if (totalShield > 0) {
            const shieldWidth = Math.max(10, Math.min(barWidth, barWidth * shieldRatio));
            const shieldStartX = Math.min(barWidth / 2 - shieldWidth, rightEdgeOfHp);
            shieldFill
                .roundRect(shieldStartX, 0, shieldWidth, barHeight, 4)
                .fill({ color: SHIELD_COLOR, alpha: 0.92 })
                .stroke({ width: 1.5, color: 0xffffff, alpha: 0.85 });
        }

        // Chữ số trong thanh máu
        const displayHp = previewDamage > 0 ? hpRemainingAfterPreview : currentHp;
        const hpTextStr =
            totalShield > 0
                ? `${displayHp.toLocaleString()} (+${totalShield.toLocaleString()}) / ${maxHp.toLocaleString()}`
                : `${displayHp.toLocaleString()} / ${maxHp.toLocaleString()}`;

        const hpLabel = new Text({
            text: hpTextStr,
            style: {
                fontFamily: 'LineBold, sans-serif',
                fontSize: totalShield > 0 ? 12 : 13,
                fill: 0xffffff,
                stroke: { color: 0x0b0e17, width: 3 },
            },
        });
        hpLabel.anchor.set(0.5);
        hpLabel.position.set(0, barHeight / 2);

        this.destroyChildren(this.hud);
        this.hud.addChild(topRow, hpBg, hpFill, previewFill, shieldFill, hpLabel);
    }

    private destroyChildren(container: Container): void {
        for (const child of container.removeChildren()) {
            child.destroy({ children: true });
        }
    }

    // ── Dọn dẹp ───────────────────────────────────────────────────────────

    /** Huỷ các lần tải đang chờ và giải phóng sprite; gọi trước khi destroy màn hình. */
    dispose(): void {
        this.ticker.remove(this.glowStep);
        ++this.loadRevision;
        ++this.hudVersion;
        this.clearRanger();
        this.removeAllListeners('changed');
    }
}
