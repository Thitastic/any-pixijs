import { Assets, Container, Graphics, Rectangle, Sprite, Text, type Texture, type Ticker } from 'pixi.js';
import { statsAtLevel, type AbilityData, type Stats } from '../game/models';
import { effectiveStats } from '../game/damage';
import { createEffectBadge, describeEffect, CATEGORY_LABELS } from './EffectBadge';
import type { EffectVisualCategory } from '../game/models';
import type { UnitSlot } from './UnitSlot';

const PANEL_W = 360;
// Panel nằm dưới thanh trên cùng và dừng trên dock skill, không che nút / dock
const PANEL_Y = 150;
const PANEL_MAX_H = 690;
const SLIDE_MS = 240;
const PAD = 20;
const CONTENT_W = PANEL_W - PAD * 2;
const EFFECT_ROW_H = 68;
const ABILITY_ICON = 44; // ô icon asset của nội tại

// Bảng màu
const COLOR_PANEL = 0xffff00; // nền panel
const COLOR_BORDER = 0xf56f00; // viền panel
const COLOR_TAG = 0xf8b511; // tag chỉ số
const COLOR_TEXT = 0x3b2300; // chữ chính (nâu đậm, dễ đọc trên nền vàng)
const COLOR_TEXT_SOFT = 0x6b4a00;
const COLOR_UP = 0x0a8f3c; // chỉ số tăng (xanh)
const COLOR_DOWN = 0xd62828; // chỉ số giảm (đỏ)
const CARD_FILL = 0xffffff;

const CATEGORY_TEXT: Record<EffectVisualCategory, number> = {
    buff: COLOR_UP,
    debuff: COLOR_DOWN,
    control: 0x6a2fb5,
};

const TRIGGER_LABELS: Record<string, string> = {
    turn_start: 'Đầu lượt',
    on_defeat: 'Khi bị hạ',
    battle_start: 'Đầu trận',
    before_attack: 'Trước khi đánh',
    after_normal_attack: 'Sau đánh thường',
    after_damage_taken: 'Khi bị đánh',
    after_damage_dealt: 'Khi gây sát thương',
    passive: 'Bị động',
};

interface StatRow {
    label: string;
    key: keyof Stats;
    suffix?: string;
}

const STAT_ROWS: StatRow[] = [
    { label: 'ATK', key: 'atk' },
    { label: 'MATK', key: 'magical_atk' },
    { label: 'DPS', key: 'dps' },
    { label: 'Speed', key: 'speed' },
    { label: 'P.DEF', key: 'physical_def' },
    { label: 'M.DEF', key: 'magical_def' },
    { label: 'Hit', key: 'hit_rate', suffix: '%' },
    { label: 'Evade', key: 'evade', suffix: '%' },
    { label: 'Skill Hit', key: 'skill_hit_rate', suffix: '%' },
    { label: 'Skill Evade', key: 'skill_evade', suffix: '%' },
    { label: 'Crit', key: 'critical_rate', suffix: '%' },
    { label: 'Crit DMG', key: 'critical_damage', suffix: '%' },
];

const FONT = 'LineBold, sans-serif';

function fmt(value: number, suffix = ''): string {
    const v = Math.round(value * 10) / 10;
    return `${v.toLocaleString()}${suffix}`;
}

/**
 * Sidebar trượt ra từ mép trái khi bấm vào một nhân vật:
 * hiện thuộc tính (đã tính buff/debuff), nội tại (ability) và danh sách hiệu ứng đang chịu.
 * Tự cập nhật khi máu / khiên / hiệu ứng của nhân vật đó thay đổi.
 */
export class UnitSidebar extends Container {
    private readonly panel = new Container();
    private slot?: UnitSlot;
    private factionLabel = '';
    private key: string | null = null;
    private open = false;
    private slideToken = 0;
    private abilityCatalog: readonly AbilityData[] = [];
    /** Tăng mỗi lần dựng lại panel để bỏ kết quả tải icon của lần dựng cũ. */
    private buildToken = 0;
    /** Vị trí cuộn của danh sách hiệu ứng; giữ lại khi panel dựng lại vì máu / hiệu ứng đổi. */
    private effectScroll = 0;

    private readonly onSlotChanged = (): void => this.rebuild();

    constructor(private readonly ticker: Ticker) {
        super();
        this.position.set(0, PANEL_Y);
        this.visible = false;
        this.addChild(this.panel);
    }

    get isOpen(): boolean {
        return this.open;
    }

    /** Danh sách ability của catalog, để tra tên / mô tả theo ID của nhân vật. */
    setAbilityCatalog(list: readonly AbilityData[]): void {
        this.abilityCatalog = list;
        if (this.open) this.rebuild();
    }

    /** Đang xem một đơn vị có key bắt đầu bằng `prefix` (vd 'player:' / 'enemy:')? */
    isInspecting(prefix: string): boolean {
        return this.open && Boolean(this.key?.startsWith(prefix));
    }

    /** Bấm lại đúng đơn vị đang xem thì đóng sidebar. */
    toggle(inspectKey: string, slot: UnitSlot, factionLabel: string): void {
        if (this.open && this.key === inspectKey) {
            this.hide();
            return;
        }
        this.show(inspectKey, slot, factionLabel);
    }

    show(inspectKey: string, slot: UnitSlot, factionLabel: string): void {
        this.slot?.off('changed', this.onSlotChanged);
        if (this.key !== inspectKey) this.effectScroll = 0;
        this.slot = slot;
        this.key = inspectKey;
        this.factionLabel = factionLabel;
        slot.on('changed', this.onSlotChanged);

        this.rebuild();
        if (this.open) return; // đang mở cho đơn vị khác -> chỉ đổi nội dung

        this.open = true;
        this.visible = true;
        this.slide(-PANEL_W, 0, 0, 1);
    }

    hide(): void {
        this.slot?.off('changed', this.onSlotChanged);
        this.slot = undefined;
        this.key = null;
        if (!this.open) return;
        this.open = false;
        this.slide(this.panel.x, -PANEL_W, this.panel.alpha, 0, () => {
            if (!this.open) this.visible = false;
        });
    }

    private slide(
        fromX: number,
        toX: number,
        fromAlpha: number,
        toAlpha: number,
        onDone?: () => void
    ): void {
        const token = ++this.slideToken;
        let elapsed = 0;
        this.panel.x = fromX;
        this.panel.alpha = fromAlpha;

        const step = (ticker: Ticker): void => {
            if (this.destroyed || token !== this.slideToken) {
                this.ticker.remove(step);
                return;
            }
            elapsed += ticker.deltaMS;
            const t = Math.min(1, elapsed / SLIDE_MS);
            const ease = 1 - Math.pow(1 - t, 3);
            this.panel.x = fromX + (toX - fromX) * ease;
            this.panel.alpha = fromAlpha + (toAlpha - fromAlpha) * ease;
            if (t >= 1) {
                this.ticker.remove(step);
                onDone?.();
            }
        };
        this.ticker.add(step);
    }

    private text(
        content: string,
        size: number,
        fill: number,
        wrapWidth?: number,
        lineHeight?: number
    ): Text {
        return new Text({
            text: content,
            style: {
                fontFamily: FONT,
                fontSize: size,
                fill,
                ...(lineHeight ? { lineHeight } : {}),
                ...(wrapWidth ? { wordWrap: true, wordWrapWidth: wrapWidth } : {}),
            },
        });
    }

    /** Viên thuốc nhỏ (pill) chứa chữ; trả về container để tự xếp vị trí. */
    private pill(content: string, fill: number, textColor: number, size = 14): Container {
        const label = this.text(content, size, textColor);
        const w = Math.ceil(label.width) + 18;
        const h = Math.ceil(label.height) + 6;
        const bg = new Graphics().roundRect(0, 0, w, h, h / 2).fill(fill);
        label.position.set(9, 3);
        const c = new Container();
        c.addChild(bg, label);
        return c;
    }

    /** Ô icon vuông bo góc; có asset thì tải ảnh vào, không thì hiện chữ cái đầu của tên. */
    private iconBox(path: string | undefined, fallback: string, size: number, token: number): Container {
        const box = new Container();
        box.addChild(
            new Graphics()
                .roundRect(0, 0, size, size, 10)
                .fill(COLOR_TAG)
                .stroke({ width: 2, color: COLOR_BORDER })
        );
        const letter = this.text((fallback.trim()[0] ?? '?').toUpperCase(), Math.round(size * 0.5), COLOR_TEXT);
        letter.anchor.set(0.5);
        letter.position.set(size / 2, size / 2);
        box.addChild(letter);

        const src = path?.trim();
        if (src) {
            void Assets.load<Texture>(src)
                .then(tex => {
                    if (token !== this.buildToken || box.destroyed) return;
                    const icon = new Sprite(tex);
                    icon.anchor.set(0.5);
                    icon.scale.set(Math.min((size - 6) / tex.width, (size - 6) / tex.height));
                    icon.position.set(size / 2, size / 2);
                    letter.destroy();
                    box.addChild(icon);
                })
                .catch(err => console.warn('[UnitSidebar] không tải được icon:', src, err));
        }
        return box;
    }

    /** Tiêu đề mục + đường kẻ. Trả về y tiếp theo. */
    private section(title: string, y: number): number {
        const label = this.text(title, 18, COLOR_TEXT);
        label.position.set(PAD, y);
        const line = new Graphics()
            .roundRect(PAD, y + label.height + 4, CONTENT_W, 3, 1.5)
            .fill(COLOR_BORDER);
        this.panel.addChild(label, line);
        return y + label.height + 14;
    }

    /** Dựng lại nội dung theo trạng thái hiện tại của đơn vị đang xem. */
    private rebuild(): void {
        const slot = this.slot;
        const data = slot?.data;
        const token = ++this.buildToken;
        for (const child of this.panel.removeChildren()) child.destroy({ children: true });
        if (!slot || !data) return;

        const base = statsAtLevel(data, slot.level);
        const eff = effectiveStats(base, data.type, slot.modifiers);

        // Nền được dựng cuối cùng khi đã biết chiều cao, nhưng nằm dưới mọi thành phần.
        const backdrop = new Container();
        this.panel.addChildAt(backdrop, 0);

        let y = 16;

        // ── Tiêu đề ─────────────────────────────────────────────────
        const name = this.text(data.name, 26, COLOR_TEXT, CONTENT_W - 50);
        name.position.set(PAD, y);
        this.panel.addChild(name);

        const closeBtn = new Container();
        const closeBg = new Graphics().roundRect(0, 0, 34, 34, 10).fill(COLOR_BORDER);
        const closeText = this.text('✕', 18, 0xffffff);
        closeText.anchor.set(0.5);
        closeText.position.set(17, 17);
        closeBtn.addChild(closeBg, closeText);
        closeBtn.position.set(PANEL_W - PAD - 34, y);
        closeBtn.eventMode = 'static';
        closeBtn.cursor = 'pointer';
        closeBtn.on('pointertap', () => this.hide());
        this.panel.addChild(closeBtn);

        y += Math.max(name.height, 34) + 8;

        const pills = [
            this.pill(this.factionLabel, COLOR_BORDER, 0xffffff),
            this.pill(`Lv.${slot.level}`, COLOR_TAG, COLOR_TEXT),
            this.pill(data.element.toUpperCase(), COLOR_TAG, COLOR_TEXT),
            this.pill(data.type.toUpperCase(), COLOR_TAG, COLOR_TEXT),
            this.pill(String(data.rarity), COLOR_TAG, COLOR_TEXT),
        ];
        let px = PAD;
        let py = y;
        let rowH = 0;
        for (const p of pills) {
            if (px + p.width > PANEL_W - PAD && px > PAD) {
                px = PAD;
                py += rowH + 6;
                rowH = 0;
            }
            p.position.set(px, py);
            this.panel.addChild(p);
            px += p.width + 6;
            rowH = Math.max(rowH, p.height);
        }
        y = py + rowH + 14;

        // ── Chỉ số ──────────────────────────────────────────────────
        y = this.section('CHỈ SỐ', y);

        const colGap = 10;
        const colW = (CONTENT_W - colGap) / 2;
        const tagH = 36;
        const tagGap = 8;

        const addTag = (
            col: number,
            row: number,
            label: string,
            value: string,
            color: number,
            wide = false
        ): void => {
            const w = wide ? CONTENT_W : colW;
            const tx = PAD + (wide ? 0 : col * (colW + colGap));
            const ty = y + row * (tagH + tagGap);
            const tag = new Container();
            tag.addChild(new Graphics().roundRect(0, 0, w, tagH, 12).fill(COLOR_TAG));
            const l = this.text(label, 14, COLOR_TEXT_SOFT);
            l.position.set(10, (tagH - l.height) / 2);
            const v = this.text(value, 17, color);
            v.anchor.set(1, 0.5);
            v.position.set(w - 10, tagH / 2);
            tag.addChild(l, v);
            tag.position.set(tx, ty);
            this.panel.addChild(tag);
        };

        // HP (gồm khiên) chiếm cả hàng
        const shieldPart = slot.shield > 0 ? ` (+${Math.round(slot.shield).toLocaleString()})` : '';
        addTag(
            0,
            0,
            'HP',
            `${Math.round(slot.currentHp).toLocaleString()}${shieldPart} / ${slot.maxHp.toLocaleString()}`,
            COLOR_TEXT,
            true
        );

        STAT_ROWS.forEach((row, i) => {
            const b = Math.round(base[row.key] * 100);
            const e = Math.round(eff[row.key] * 100);
            const color = e > b ? COLOR_UP : e < b ? COLOR_DOWN : COLOR_TEXT;
            addTag(i % 2, 1 + Math.floor(i / 2), row.label, fmt(eff[row.key], row.suffix), color);
        });
        const statRows = 1 + Math.ceil(STAT_ROWS.length / 2);
        y += statRows * (tagH + tagGap) + 6;

        // ── Nội tại (ability) ───────────────────────────────────────
        const abilities = (data.ability ?? [])
            .map(id => this.abilityCatalog.find(a => a.id === id))
            .filter((a): a is AbilityData => Boolean(a));
        y = this.section(`NỘI TẠI (${abilities.length})`, y);

        if (abilities.length === 0) {
            const none = this.text('Không có nội tại.', 15, COLOR_TEXT_SOFT);
            none.position.set(PAD, y);
            this.panel.addChild(none);
            y += none.height + 14;
        }
        for (const ability of abilities) {
            const card = new Container();
            const icon = this.iconBox(ability.asset, ability.name, ABILITY_ICON, token);
            icon.position.set(10, 8);
            const textX = 10 + ABILITY_ICON + 8;
            const title = this.pill(ability.name, COLOR_TAG, COLOR_TEXT, 15);
            title.position.set(textX, 8);
            const trig = this.pill(
                ability.cooldown > 0
                    ? `${TRIGGER_LABELS[ability.trigger] ?? ability.trigger} · CD ${ability.cooldown}`
                    : (TRIGGER_LABELS[ability.trigger] ?? ability.trigger),
                COLOR_BORDER,
                0xffffff,
                12
            );
            // Đủ chỗ thì để tag kích hoạt cùng hàng với tên; không thì xuống hàng dưới
            const sameRow = textX + title.width + 6 + trig.width <= CONTENT_W - 10;
            if (sameRow) {
                trig.position.set(CONTENT_W - 10 - trig.width, 8 + (title.height - trig.height) / 2);
            } else {
                trig.position.set(textX, 8 + title.height + 4);
            }
            const headerH = Math.max(
                ABILITY_ICON,
                sameRow ? title.height : title.height + 4 + trig.height
            );
            const desc = this.text(ability.description, 13, COLOR_TEXT, CONTENT_W - 20, 17);
            desc.position.set(10, 8 + headerH + 6);
            const h = Math.ceil(desc.y + desc.height + 10);
            card.addChild(
                new Graphics()
                    .roundRect(0, 0, CONTENT_W, h, 12)
                    .fill({ color: CARD_FILL, alpha: 0.55 })
                    .stroke({ width: 2, color: COLOR_TAG }),
                icon,
                title,
                trig,
                desc
            );
            card.position.set(PAD, y);
            this.panel.addChild(card);
            y += h + 8;
        }
        y += 6;

        // ── Hiệu ứng đang chịu ──────────────────────────────────────
        const effects = slot.activeEffects;
        y = this.section(`HIỆU ỨNG (${effects.length})`, y);

        if (effects.length === 0) {
            const none = this.text('Không có hiệu ứng nào.', 15, COLOR_TEXT_SOFT);
            none.position.set(PAD, y);
            this.panel.addChild(none);
            y += none.height + 14;
        } else {
            // Danh sách cuộn được: chỉ hiện vừa số hàng còn chỗ, còn lại cuộn bằng lăn chuột / kéo
            const room = Math.max(1, Math.floor((PANEL_MAX_H - y - 40) / EFFECT_ROW_H));
            const totalH = effects.length * EFFECT_ROW_H;
            const viewH = Math.min(effects.length, room) * EFFECT_ROW_H;
            const maxScroll = Math.max(0, totalH - viewH);
            this.effectScroll = Math.max(0, Math.min(maxScroll, this.effectScroll));

            const viewport = new Container();
            viewport.position.set(0, y);
            const content = new Container();
            const mask = new Graphics().rect(0, 0, PANEL_W, viewH).fill(0xffffff);
            viewport.addChild(content, mask);
            viewport.mask = mask;

            effects.forEach((effect, i) => {
                const ry = i * EFFECT_ROW_H;
                const color = CATEGORY_TEXT[effect.category];

                content.addChild(
                    new Graphics()
                        .roundRect(PAD, ry, CONTENT_W, EFFECT_ROW_H - 6, 12)
                        .fill({ color: CARD_FILL, alpha: 0.55 })
                        .stroke({ width: 2, color: COLOR_TAG })
                );

                const badge = createEffectBadge(effect, 46, false);
                badge.position.set(PAD + 8, ry + 6);
                content.addChild(badge);

                const nm = this.text(effect.def.name, 16, color, CONTENT_W - 150);
                nm.position.set(PAD + 62, ry + 5);
                const turns = this.text(`${effect.turnsLeft}/${effect.totalTurns} lượt`, 14, COLOR_TEXT);
                turns.anchor.set(1, 0);
                turns.position.set(PAD + CONTENT_W - 10, ry + 6);
                const desc = this.text(
                    `${CATEGORY_LABELS[effect.category]} · ${describeEffect(effect)}`,
                    12,
                    COLOR_TEXT_SOFT,
                    CONTENT_W - 76,
                    15
                );
                desc.position.set(PAD + 62, ry + 26);
                content.addChild(nm, turns, desc);
            });
            this.panel.addChild(viewport);

            if (maxScroll > 0) {
                // Thanh cuộn nhỏ ở mép phải + vùng bắt sự kiện cuộn
                const track = new Graphics()
                    .roundRect(PANEL_W - 11, 0, 5, viewH - 6, 2.5)
                    .fill({ color: 0x000000, alpha: 0.15 });
                const thumb = new Graphics();
                const thumbH = Math.max(24, ((viewH - 6) * viewH) / totalH);
                thumb.roundRect(PANEL_W - 11, 0, 5, thumbH, 2.5).fill({ color: COLOR_BORDER, alpha: 0.9 });
                viewport.addChild(track, thumb);

                const apply = (): void => {
                    content.y = -this.effectScroll;
                    thumb.y = (this.effectScroll / maxScroll) * (viewH - 6 - thumbH);
                };
                apply();

                viewport.eventMode = 'static';
                viewport.hitArea = new Rectangle(0, 0, PANEL_W, viewH);
                viewport.on('wheel', e => {
                    e.preventDefault();
                    this.effectScroll = Math.max(0, Math.min(maxScroll, this.effectScroll + e.deltaY * 0.6));
                    apply();
                });
                // Kéo bằng chuột / chạm
                let dragY: number | null = null;
                viewport.on('pointerdown', e => {
                    dragY = e.global.y;
                });
                const endDrag = (): void => {
                    dragY = null;
                };
                viewport.on('pointerup', endDrag);
                viewport.on('pointerupoutside', endDrag);
                viewport.on('globalpointermove', e => {
                    if (dragY === null) return;
                    this.effectScroll = Math.max(0, Math.min(maxScroll, this.effectScroll - (e.global.y - dragY)));
                    dragY = e.global.y;
                    apply();
                });
            }
            y += viewH + 6;
        }

        // ── Nền panel (dựng cuối vì chiều cao phụ thuộc nội dung) ──
        const height = Math.min(PANEL_MAX_H, Math.ceil(y + 18));
        const box = new Graphics()
            .roundRect(-24, 0, PANEL_W + 24, height, 22)
            .fill(COLOR_PANEL)
            .stroke({ width: 5, color: COLOR_BORDER });
        box.eventMode = 'static'; // chặn bấm xuyên xuống nền
        backdrop.addChild(box);
    }

    override destroy(): void {
        this.slot?.off('changed', this.onSlotChanged);
        ++this.slideToken;
        super.destroy({ children: true });
    }
}
