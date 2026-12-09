import { Assets, Container, Graphics, Rectangle, Sprite, Text, Ticker, type Texture } from 'pixi.js';
import { DAMAGE_PREVIEW_COLOR } from './UnitSlot';
import { MineralBar } from './MineralBar';

const FONT = 'LineBold, sans-serif';

const ICON_SIZE = 88;
const COLOR_LACK = 0xff4757;

/** Dữ liệu một ô trên thanh skill. */
export interface SkillBarSlot {
    /** 'attack' | 'skill1' | 'skill2' */
    key: string;
    title: string;
    /** Dòng phụ hiện ở dock: cost / CD */
    meta: string;
    /** Mô tả ngắn đã tính sẵn (vd. "Gây 1,234 sát thương"); chỉ hiện khi ô được chọn. */
    desc: string;
    /** Mô tả đầy đủ (nhiều dòng) hiện ở vùng trống khi skill được chọn; bỏ trống thì dùng `desc`. */
    fullDesc?: string | undefined;
    /** Đường dẫn icon; bỏ trống thì hiện chữ cái đầu của tên */
    icon?: string | undefined;
    /** Số mineral skill tiêu tốn (hiện ở góc icon). Bỏ trống = không tốn (đánh thường). */
    cost?: number | undefined;
    /** Số lượt hồi chiêu còn lại (>0 thì ô tối lại và không bấm được) */
    cooldown: number;
    onTap: () => void;
}

interface SlotView {
    data: SkillBarSlot;
    /** Vị trí ô khi chưa chọn gì (0..2). */
    index: number;
    box: Container;
    bg: Graphics;
    glow: Graphics;
    ring: Graphics;
    overlay: Container;
    cdText: Text;
    lackShade: Graphics;
    lackText: Text;
    badge: Container;
    badgeBg: Graphics;
    badgeText: Text;
    nameText: Text;
    metaText: Text;
    descText: Text;
    hintText: Text;
    shade: Graphics;
    /** Đang ở chế độ full (ô chiếm cả dock skill, hiện mô tả đầy đủ). */
    wide: boolean;
    w: number;
    baseX: number;
    baseY: number;
    /** Độ "đang chọn" hiển thị (0..1), tiến dần về đích. */
    sel: number;
    /** Tiến trình hoạt ảnh nảy khi vừa chọn (0..1, 1 = xong). */
    pop: number;
    /** Vòng sóng lan ra khi vừa chọn (1 -> 0). */
    burst: number;
    /** Rung khi bấm skill thiếu mineral (1 -> 0). */
    shake: number;
    glowOn: boolean;
}

/**
 * Thanh skill dạng 1 hàng gồm 3 nhóm riêng biệt:
 *  - trái: thanh mineral
 *  - giữa: 3 ô (Đánh thường, Skill 1, Skill 2)
 *  - phải: nút Bỏ Lượt
 * Skill tốn mineral: không đủ thì ô tối đi và không chọn được.
 * Chọn skill: 2 ô còn lại ẩn đi, ô được chọn giãn ra chiếm trọn dock skill và hiển thị đầy đủ mô tả;
 * bấm lại ô đang chọn để hủy chiêu.
 */
export class SkillBar extends Container {
    static readonly WIDTH = 1540;
    static readonly HEIGHT = 150;
    static readonly MINERAL_WIDTH = 410;
    static readonly SKIP_WIDTH = 150;
    static readonly GROUP_GAP = 10;
    static readonly SLOT_COUNT = 3;
    /** Bề rộng nhóm 3 ô skill (ở giữa). */
    static readonly SKILLS_WIDTH =
        SkillBar.WIDTH - SkillBar.MINERAL_WIDTH - SkillBar.SKIP_WIDTH - 2 * SkillBar.GROUP_GAP;

    /** Vùng mineral rộng MINERAL_WIDTH x HEIGHT, gốc ở (0,0). */
    readonly mineralArea = new Container();
    /** Thanh mineral của phe ta, nằm trong `mineralArea`. */
    readonly minerals: MineralBar;

    /** Gọi khi bấm nút Bỏ Lượt (chỉ chạy khi nút đang bật). */
    onSkip: (() => void) | null = null;

    private readonly slotLayer = new Container();
    private readonly skipGroup = new Container();
    private skipBg!: Graphics;
    private skipContent!: Container;
    private skipEnabled = false;
    private skipHover = false;
    private views = new Map<string, SlotView>();
    private selectedKey: string | null = null;
    private revision = 0;
    private mineralAmount = Number.POSITIVE_INFINITY;
    private time = 0;

    private readonly animTick = (t: Ticker): void => this.animate(t.deltaMS);

    constructor() {
        super();

        const H = SkillBar.HEIGHT;
        const skillsX = SkillBar.MINERAL_WIDTH + SkillBar.GROUP_GAP;
        const skipX = SkillBar.WIDTH - SkillBar.SKIP_WIDTH;
        const drawPanel = (x: number, w: number): void => {
            this.addChild(
                new Graphics()
                    .roundRect(x, 0, w, H, 20)
                    .fill({ color: 0x0f1420, alpha: 0.92 })
                    .stroke({ width: 2, color: 0x3b486b })
            );
        };
        // 3 nhóm riêng: mineral | skill | bỏ lượt
        drawPanel(0, SkillBar.MINERAL_WIDTH);
        drawPanel(skillsX, SkillBar.SKILLS_WIDTH);

        this.minerals = new MineralBar({
            width: SkillBar.MINERAL_WIDTH,
            height: H,
            label: 'MINERAL',
        });
        this.mineralArea.position.set(0, 0);
        this.mineralArea.addChild(this.minerals);
        this.addChild(this.mineralArea);

        this.slotLayer.position.set(skillsX, 0);
        this.addChild(this.slotLayer);

        this.buildSkipGroup(skipX);

        Ticker.shared.add(this.animTick);
    }

    /** Dựng lại toàn bộ các ô (tối đa 3). Chờ tải xong icon. */
    async setSlots(slots: SkillBarSlot[]): Promise<void> {
        const token = ++this.revision;
        for (const child of this.slotLayer.removeChildren()) child.destroy({ children: true });
        this.views.clear();

        const slotW = SkillBar.SKILLS_WIDTH / SkillBar.SLOT_COUNT;

        const loads: Promise<void>[] = [];
        slots.slice(0, SkillBar.SLOT_COUNT).forEach((data, i) => {
            const view = this.buildSlot(data, slotW);
            view.index = i;
            view.baseX = i * slotW + slotW / 2;
            view.baseY = SkillBar.HEIGHT / 2;
            view.box.position.set(view.baseX, view.baseY);
            if (data.key === this.selectedKey) view.sel = 1;
            this.slotLayer.addChild(view.box);
            this.views.set(data.key, view);
            this.refresh(view);

            const holder = view.box.getChildByLabel('iconHolder') as Container | null;
            if (data.icon && holder) loads.push(this.loadIcon(holder, data.icon, token));
        });
        this.layoutSlots();

        await Promise.all(loads);
    }

    setSelected(key: string | null): void {
        const prev = this.selectedKey;
        this.selectedKey = key;
        for (const view of this.views.values()) {
            const was = view.data.key === prev;
            const now = view.data.key === key;
            if (now && !was) {
                view.pop = 0;
                view.burst = 1;
            } else if (!now) {
                view.pop = 1;
            }
            this.refresh(view);
        }
        this.layoutSlots();
    }

    /** Bật / tắt nút Bỏ Lượt (tắt thì mờ đi và không bấm được). */
    setSkipEnabled(enabled: boolean): void {
        if (this.skipEnabled === enabled) return;
        this.skipEnabled = enabled;
        if (!enabled) this.skipHover = false;
        this.redrawSkip();
    }

    /** Cập nhật chữ mô tả của các ô khi chỉ số đổi (vd. có buff Tăng DPS), không dựng lại ô. */
    updateTexts(texts: Record<string, { desc: string; fullDesc?: string }>): void {
        for (const view of this.views.values()) {
            const t = texts[view.data.key];
            if (!t || view.box.destroyed) continue;
            if (view.data.desc === t.desc && view.data.fullDesc === t.fullDesc) continue;
            view.data.desc = t.desc;
            view.data.fullDesc = t.fullDesc;
            this.layoutSlot(view, view.wide);
        }
    }

    /** Cập nhật số lượt hồi chiêu của một ô (0 = sẵn sàng). */
    setCooldown(key: string, turns: number): void {
        const view = this.views.get(key);
        if (!view) return;
        view.data.cooldown = Math.max(0, Math.round(turns));
        this.refresh(view);
    }

    /** Cập nhật mineral hiện có của phe ta: vẽ lại thanh mineral và trạng thái đủ / thiếu của từng skill. */
    setMinerals(amount: number, max: number, restorePerTurn = 0): void {
        this.mineralAmount = amount;
        this.minerals.setState(amount, max, restorePerTurn);
        for (const view of this.views.values()) this.refresh(view);
    }

    /** Xem trước chi phí của skill đang chọn trên thanh mineral (0 = bỏ). */
    setPreviewCost(cost: number): void {
        this.minerals.setPreview(cost);
    }

    /** Skill ở ô `key` có đủ mineral để dùng không. */
    canAfford(key: string): boolean {
        const cost = this.views.get(key)?.data.cost ?? 0;
        return cost <= this.mineralAmount;
    }

    /**
     * Khi có skill được chọn: ẩn các ô còn lại, ô được chọn giãn ra chiếm trọn dock skill
     * (icon, tên, mô tả đầy đủ). Không chọn gì thì trả về 3 ô như cũ.
     */
    private layoutSlots(): void {
        const slotW = SkillBar.SKILLS_WIDTH / SkillBar.SLOT_COUNT;
        const focus = this.selectedKey !== null && this.views.has(this.selectedKey) ? this.selectedKey : null;
        for (const view of this.views.values()) {
            const isFocus = focus !== null && view.data.key === focus;
            view.box.visible = focus === null || isFocus;
            if (view.wide !== isFocus) {
                this.layoutSlot(view, isFocus);
                this.refresh(view);
            }
            view.baseX = isFocus ? SkillBar.SKILLS_WIDTH / 2 : view.index * slotW + slotW / 2;
        }
    }

    /** Bố trí nội dung một ô theo bề rộng: ô thường (1/3 dock) hoặc ô full (cả dock skill). */
    private layoutSlot(view: SlotView, wide: boolean): void {
        const slotW = SkillBar.SKILLS_WIDTH / SkillBar.SLOT_COUNT;
        const w = wide ? SkillBar.SKILLS_WIDTH : slotW;
        const h = SkillBar.HEIGHT;
        const innerW = w - 8;
        const innerH = h - 12;
        view.wide = wide;
        view.w = w;

        view.box.pivot.set(w / 2, h / 2);
        view.box.hitArea = new Rectangle(4, 6, innerW, innerH);
        view.ring
            .clear()
            .roundRect(-innerW / 2, -innerH / 2, innerW, innerH, 12)
            .stroke({ width: 4, color: DAMAGE_PREVIEW_COLOR });
        view.ring.position.set(w / 2, h / 2);

        const holder = view.box.getChildByLabel('iconHolder') as Container | null;
        holder?.position.set(4 + 12, 6 + (innerH - ICON_SIZE) / 2);
        view.badge.position.set(4 + 12 + ICON_SIZE - 8, 6 + (innerH - ICON_SIZE) / 2 + ICON_SIZE - 8);

        const textX = 4 + 12 + ICON_SIZE + 14;
        const textW = w - textX - 12;

        view.nameText.scale.set(1);
        fitWidth(view.nameText, wide ? textW * 0.5 : textW);
        view.metaText.scale.set(1);
        if (wide) {
            // Tên và dòng phụ cùng một hàng để nhường chỗ cho mô tả đầy đủ
            view.nameText.position.set(textX, 12);
            view.metaText.position.set(textX + view.nameText.width + 18, 20);
            fitWidth(view.metaText, textW - view.nameText.width - 18);
        } else {
            // Ô thường chỉ có tên + cost/CD, canh giữa theo icon
            view.nameText.position.set(textX, 34);
            view.metaText.position.set(textX, 76);
            fitWidth(view.metaText, textW);
        }

        view.descText.visible = wide;
        const descY = 48;
        view.descText.position.set(textX, descY);
        view.descText.text = view.data.fullDesc ?? view.data.desc;
        view.descText.style.wordWrapWidth = textW;
        view.descText.scale.set(1);
        // Ô full chừa dòng gợi ý ở đáy
        fitHeight(view.descText, innerH - (descY - 6) - 6 - 22, 0.6);

        view.hintText.visible = wide;
        view.hintText.position.set(w - 22, h - 14);

        view.shade.clear().roundRect(4, 6, innerW, innerH, 12).fill({ color: 0x000000, alpha: 0.62 });
        view.cdText.position.set(4 + innerW / 2, 6 + innerH / 2);
        view.lackShade.clear().roundRect(4, 6, innerW, innerH, 12).fill({ color: 0x1a0509, alpha: 0.55 });
        view.lackText.position.set(4 + innerW / 2, 6 + innerH - 24);
    }

    private buildSkipGroup(x: number): void {
        const w = SkillBar.SKIP_WIDTH;
        const h = SkillBar.HEIGHT;
        this.skipGroup.position.set(x, 0);

        const panel = new Graphics()
            .roundRect(0, 0, w, h, 20)
            .fill({ color: 0x0f1420, alpha: 0.92 })
            .stroke({ width: 2, color: 0x3b486b });

        this.skipBg = new Graphics();
        this.skipContent = new Container();
        const icon = new Text({
            text: '⏭',
            style: { fontFamily: FONT, fontSize: 46, fill: 0xffd166 },
        });
        icon.anchor.set(0.5);
        icon.position.set(w / 2, h / 2 - 16);
        const label = new Text({
            text: 'BỎ LƯỢT',
            style: { fontFamily: FONT, fontSize: 22, fill: 0xffd166 },
        });
        label.anchor.set(0.5);
        label.position.set(w / 2, h / 2 + 32);
        this.skipContent.addChild(icon, label);

        this.skipGroup.addChild(panel, this.skipBg, this.skipContent);
        this.skipGroup.eventMode = 'static';
        this.skipGroup.hitArea = new Rectangle(0, 0, w, h);
        this.skipGroup.on('pointerover', () => {
            if (!this.skipEnabled) return;
            this.skipHover = true;
            this.redrawSkip();
        });
        this.skipGroup.on('pointerout', () => {
            this.skipHover = false;
            this.redrawSkip();
        });
        this.skipGroup.on('pointertap', () => {
            if (this.skipEnabled) this.onSkip?.();
        });
        this.addChild(this.skipGroup);
        this.redrawSkip();
    }

    private redrawSkip(): void {
        const w = SkillBar.SKIP_WIDTH;
        const h = SkillBar.HEIGHT;
        this.skipBg
            .clear()
            .roundRect(8, 8, w - 16, h - 16, 14)
            .fill({ color: this.skipHover ? 0x5e4a28 : 0x4a3a1f, alpha: 0.96 })
            .stroke({ width: this.skipHover ? 4 : 2, color: 0xd6a24a });
        const a = this.skipEnabled ? 1 : 0.35;
        this.skipBg.alpha = a;
        this.skipContent.alpha = a;
        this.skipGroup.cursor = this.skipEnabled ? 'pointer' : 'default';
    }

    private buildSlot(data: SkillBarSlot, w: number): SlotView {
        const h = SkillBar.HEIGHT;
        const innerW = w - 8;
        const innerH = h - 12;

        const box = new Container();
        box.eventMode = 'static';
        box.pivot.set(w / 2, h / 2);
        box.hitArea = new Rectangle(4, 6, innerW, innerH);

        const glow = new Graphics();
        glow.eventMode = 'none';
        box.addChild(glow);

        const bg = new Graphics();
        box.addChild(bg);

        // Vòng sóng lan ra khi chọn (vẽ trong layoutSlot)
        const ring = new Graphics();
        ring.eventMode = 'none';
        ring.visible = false;
        box.addChild(ring);

        // Icon
        const holder = new Container();
        holder.label = 'iconHolder';
        const iconBox = new Graphics()
            .roundRect(0, 0, ICON_SIZE, ICON_SIZE, 12)
            .fill(0x0f1420)
            .stroke({ width: 2, color: 0x3b486b });
        holder.addChild(iconBox);
        const letter = new Text({
            text: data.title.charAt(0).toUpperCase(),
            style: { fontFamily: FONT, fontSize: 42, fill: 0x9fb3db },
        });
        letter.label = 'iconLetter';
        letter.anchor.set(0.5);
        letter.position.set(ICON_SIZE / 2, ICON_SIZE / 2);
        holder.addChild(letter);
        box.addChild(holder);

        // Chữ (vị trí đặt trong layoutSlot)
        const nameText = new Text({
            text: data.title,
            style: { fontFamily: FONT, fontSize: 25, fill: 0xffd166 },
        });
        box.addChild(nameText);

        const metaText = new Text({
            text: data.meta,
            style: { fontFamily: FONT, fontSize: 16, fill: 0x9fb3db },
        });
        box.addChild(metaText);

        const descText = new Text({
            text: data.desc,
            style: {
                fontFamily: FONT,
                fontSize: 18,
                fill: 0xe6edff,
                wordWrap: true,
                wordWrapWidth: 100,
                lineHeight: 22,
            },
        });
        box.addChild(descText);

        const hintText = new Text({
            text: 'Chọn mục tiêu trên sân · Bấm lại ô skill để hủy chiêu',
            style: { fontFamily: FONT, fontSize: 15, fill: 0x7f93bd },
        });
        hintText.anchor.set(1, 1);
        hintText.visible = false;
        hintText.eventMode = 'none';
        box.addChild(hintText);

        // Huy hiệu chi phí mineral ở góc dưới phải của icon
        const badge = new Container();
        const badgeBg = new Graphics();
        const badgeText = new Text({
            text: data.cost !== undefined ? String(data.cost) : '',
            style: { fontFamily: FONT, fontSize: 20, fill: 0xffffff, stroke: { color: 0x07202b, width: 4 } },
        });
        badgeText.anchor.set(0.5);
        badge.addChild(badgeBg, badgeText);
        badge.visible = data.cost !== undefined;
        box.addChild(badge);

        // Lớp tối + số lượt khi đang hồi chiêu
        const overlay = new Container();
        const shade = new Graphics();
        const cdText = new Text({
            text: '',
            style: {
                fontFamily: FONT,
                fontSize: 44,
                fill: 0xffffff,
                stroke: { color: 0x090b10, width: 6 },
            },
        });
        cdText.anchor.set(0.5);
        overlay.addChild(shade, cdText);
        box.addChild(overlay);

        // Lớp tối khi thiếu mineral
        const lackShade = new Graphics();
        const lackText = new Text({
            text: 'THIẾU MINERAL',
            style: {
                fontFamily: FONT,
                fontSize: 22,
                fill: COLOR_LACK,
                stroke: { color: 0x090b10, width: 5 },
            },
        });
        lackText.anchor.set(0.5);
        lackShade.eventMode = 'none';
        lackText.eventMode = 'none';
        box.addChild(lackShade, lackText);

        const view: SlotView = {
            data,
            index: 0,
            box,
            bg,
            glow,
            ring,
            overlay,
            cdText,
            lackShade,
            lackText,
            badge,
            badgeBg,
            badgeText,
            nameText,
            metaText,
            descText,
            hintText,
            shade,
            wide: false,
            w,
            baseX: 0,
            baseY: 0,
            sel: 0,
            pop: 1,
            burst: 0,
            shake: 0,
            glowOn: false,
        };
        this.layoutSlot(view, false);

        box.on('pointertap', () => {
            // Đang chọn skill này: bấm lần nữa để hủy chiêu
            if (view.data.key === this.selectedKey) {
                view.data.onTap();
                return;
            }
            if (view.data.cooldown > 0) return;
            if (!this.affordable(view)) {
                // Thiếu mineral: rung ô skill và thanh mineral
                view.shake = 1;
                this.minerals.deny();
                return;
            }
            view.data.onTap();
        });
        return view;
    }

    private affordable(view: SlotView): boolean {
        return (view.data.cost ?? 0) <= this.mineralAmount;
    }

    private refresh(view: SlotView): void {
        const selected = view.data.key === this.selectedKey;
        const cooling = view.data.cooldown > 0;
        const lacking = !cooling && !this.affordable(view);
        const innerW = view.w - 8;
        const innerH = SkillBar.HEIGHT - 12;

        view.bg
            .clear()
            .roundRect(4, 6, innerW, innerH, 12)
            .fill({ color: selected ? 0x2c3654 : 0x1a2236, alpha: 0.96 })
            .stroke({
                width: selected ? 4 : 2,
                color: selected ? DAMAGE_PREVIEW_COLOR : 0x4c68a8,
            });

        view.overlay.visible = cooling;
        view.cdText.text = cooling ? String(view.data.cooldown) : '';
        view.lackShade.visible = lacking;
        view.lackText.visible = lacking;

        if (view.data.cost !== undefined) {
            const bad = !this.affordable(view);
            view.badgeBg
                .clear()
                .poly([0, -20, 20, 0, 0, 20, -20, 0])
                .fill(bad ? 0x7a1f2b : 0x1b6b8c)
                .stroke({ width: 2.5, color: bad ? COLOR_LACK : 0x8be9ff });
        }

        view.box.cursor = cooling ? 'not-allowed' : 'pointer';
    }

    /** Hoạt ảnh chọn skill: nảy + nhấc lên, viền sáng nhấp nháy, vòng sóng lan ra, rung khi thiếu mineral. */
    private animate(deltaMS: number): void {
        if (this.destroyed) return;
        this.time += deltaMS;

        for (const view of this.views.values()) {
            if (view.box.destroyed) continue;
            const target = view.data.key === this.selectedKey ? 1 : 0;
            view.sel += (target - view.sel) * Math.min(1, deltaMS / 80);
            if (Math.abs(view.sel - target) < 0.002) view.sel = target;
            if (view.pop < 1) view.pop = Math.min(1, view.pop + deltaMS / 340);
            if (view.burst > 0) view.burst = Math.max(0, view.burst - deltaMS / 480);
            if (view.shake > 0) view.shake = Math.max(0, view.shake - deltaMS / 320);

            const overshoot = Math.sin(view.pop * Math.PI) * (1 - view.pop);
            // Ô full đã chiếm trọn dock nên chỉ nảy nhẹ để không tràn ra ngoài
            const amp = view.wide ? 0.2 : 1;
            const scale = 1 + (0.05 * view.sel + 0.12 * overshoot) * amp;
            view.box.scale.set(scale);
            view.box.position.set(
                view.baseX + (view.shake > 0 ? Math.sin(view.shake * 40) * 7 * view.shake : 0),
                view.baseY - 10 * view.sel
            );

            // Viền phát sáng nhấp nháy quanh ô đang chọn
            if (view.sel > 0.01) {
                const innerW = view.w - 8;
                const innerH = SkillBar.HEIGHT - 12;
                const a = view.sel * (0.4 + 0.25 * Math.sin(this.time / 170));
                view.glow
                    .clear()
                    .roundRect(-4, -2, innerW + 16, innerH + 16, 20)
                    .stroke({ width: 10, color: DAMAGE_PREVIEW_COLOR, alpha: a * 0.45 })
                    .roundRect(0, 2, innerW + 8, innerH + 8, 15)
                    .stroke({ width: 5, color: DAMAGE_PREVIEW_COLOR, alpha: a });
                view.glowOn = true;
            } else if (view.glowOn) {
                view.glow.clear();
                view.glowOn = false;
            }

            if (view.burst > 0) {
                view.ring.visible = true;
                view.ring.alpha = view.burst;
                view.ring.scale.set(1 + (1 - view.burst) * 0.25);
            } else if (view.ring.visible) {
                view.ring.visible = false;
            }
        }
    }

    private async loadIcon(holder: Container, path: string, token: number): Promise<void> {
        try {
            const tex = await Assets.load<Texture>(path);
            if (this.destroyed || token !== this.revision || holder.destroyed) return;
            const icon = new Sprite(tex);
            icon.anchor.set(0.5);
            icon.scale.set(Math.min((ICON_SIZE - 6) / tex.width, (ICON_SIZE - 6) / tex.height));
            icon.position.set(ICON_SIZE / 2, ICON_SIZE / 2);
            holder.getChildByLabel('iconLetter')?.destroy();
            holder.addChild(icon);
        } catch (err) {
            console.warn('[SkillBar] không tải được icon skill:', path, err);
        }
    }

    override destroy(): void {
        if (this.destroyed) return;
        ++this.revision;
        Ticker.shared.remove(this.animTick);
        super.destroy({ children: true });
    }
}

/** Thu nhỏ chữ một dòng cho vừa chiều rộng (không nhỏ hơn 65%). */
function fitWidth(text: Text, maxWidth: number): void {
    if (text.width <= maxWidth) return;
    text.scale.set(Math.max(0.65, maxWidth / text.width));
}

/** Thu nhỏ đoạn chữ nhiều dòng cho vừa chiều cao (không nhỏ hơn 70%). */
function fitHeight(text: Text, maxHeight: number, minScale = 0.7): void {
    if (text.height <= maxHeight) return;
    text.scale.set(Math.max(minScale, maxHeight / text.height));
}
