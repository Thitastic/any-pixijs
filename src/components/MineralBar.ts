import { Container, Graphics, Text, Ticker } from 'pixi.js';

const FONT = 'LineBold, sans-serif';

const COLOR_EMPTY_FILL = 0x0b1020;
const COLOR_EMPTY_STROKE = 0x2c3a5e;
const COLOR_FILL = 0x4fd8ff;
const COLOR_FILL_TOP = 0xbff3ff;
const COLOR_SPEND = 0xff9f1a;
const COLOR_DENY = 0xff4757;
const COLOR_GAIN = 0xffffff;

/** Số thanh mineral cơ bản. */
export const BASE_MINERAL_BARS = 8;

export interface MineralBarOptions {
    width: number;
    height: number;
    /** Tiêu đề góc trên trái (vd "MINERAL"). */
    label?: string;
    /** Bản gọn cho phe địch: bỏ dòng chân, thanh thấp hơn. */
    compact?: boolean;
    /** Màu thanh đầy; mặc định xanh lam. */
    accent?: number;
    ticker?: Ticker;
}

/**
 * Thanh mineral: một hàng `max` thanh dọc (mặc định 8), thanh nào còn mineral thì đầy.
 * - Nạp / trừ mineral có hoạt ảnh (thanh dâng lên / tụt xuống kèm chớp sáng).
 * - `setPreview(cost)`: các thanh sẽ bị trừ khi dùng skill nhấp nháy cam (đỏ nếu thiếu).
 * - `deny()`: rung + chớp đỏ khi người chơi bấm skill mà không đủ mineral.
 */
export class MineralBar extends Container {
    private readonly w: number;
    private readonly h: number;
    private readonly compact: boolean;
    private readonly accent: number;
    private readonly ticker: Ticker;

    private readonly bars = new Graphics();
    private readonly title: Text;
    private readonly amountText: Text;
    private readonly footer: Text;

    private amount = BASE_MINERAL_BARS;
    private max = BASE_MINERAL_BARS;
    private restore = 0;
    private previewCost = 0;

    /** Độ đầy hiển thị (0..1) của từng thanh, tiến dần về mục tiêu. */
    private shown: number[] = [];
    /** Chớp sáng của từng thanh (1 -> 0) và màu chớp. */
    private flash: number[] = [];
    private flashColor: number[] = [];
    private denyT = 0;
    private time = 0;
    private baseX = 0;

    private readonly tick = (t: Ticker): void => this.step(t.deltaMS);

    constructor(opts: MineralBarOptions) {
        super();
        this.w = opts.width;
        this.h = opts.height;
        this.compact = opts.compact ?? false;
        this.accent = opts.accent ?? COLOR_FILL;
        this.ticker = opts.ticker ?? Ticker.shared;

        this.title = new Text({
            text: opts.label ?? 'MINERAL',
            style: { fontFamily: FONT, fontSize: this.compact ? 16 : 22, fill: this.compact ? this.accent : 0x9fb3db },
        });
        this.title.position.set(this.compact ? 12 : 20, this.compact ? 8 : 12);

        this.amountText = new Text({
            text: '',
            style: { fontFamily: FONT, fontSize: this.compact ? 20 : 30, fill: 0xffffff },
        });
        this.amountText.anchor.set(1, 0);
        this.amountText.position.set(this.w - (this.compact ? 12 : 20), this.compact ? 4 : 6);

        this.footer = new Text({
            text: '',
            style: { fontFamily: FONT, fontSize: 17, fill: 0x7f93bd },
        });
        this.footer.position.set(20, this.h - 30);
        this.footer.visible = !this.compact;

        this.addChild(this.bars, this.title, this.amountText, this.footer);
        this.syncArrays();
        this.shown = this.shown.map((_, i) => (i < this.amount ? 1 : 0));
        this.refreshTexts();
        this.draw();

        this.ticker.add(this.tick);
    }

    /** Đặt trạng thái hiện tại. Thanh sẽ tự chạy hoạt ảnh nếu giá trị đổi. */
    setState(amount: number, max: number, restorePerTurn = 0): void {
        const prev = this.amount;
        const prevMax = this.max;
        this.amount = Math.max(0, Math.min(max, Math.round(amount)));
        this.max = Math.max(1, Math.round(max));
        this.restore = restorePerTurn;
        if (this.max !== prevMax) {
            this.syncArrays();
            this.shown = this.shown.map((_, i) => (i < this.amount ? 1 : 0));
        } else if (this.amount !== prev) {
            const gain = this.amount > prev;
            const from = Math.min(prev, this.amount);
            const to = Math.max(prev, this.amount);
            for (let i = from; i < to; i++) {
                this.flash[i] = 1;
                this.flashColor[i] = gain ? COLOR_GAIN : COLOR_SPEND;
            }
        }
        this.refreshTexts();
    }

    /** Xem trước chi phí của skill đang chọn (0 = bỏ xem trước). */
    setPreview(cost: number): void {
        this.previewCost = Math.max(0, Math.round(cost));
        this.refreshTexts();
    }

    /** Báo không đủ mineral: rung + chớp đỏ. */
    deny(): void {
        if (this.denyT === 0) this.baseX = this.x;
        this.denyT = 1;
    }

    private syncArrays(): void {
        this.shown = Array.from({ length: this.max }, (_, i) => this.shown[i] ?? 0);
        this.flash = Array.from({ length: this.max }, (_, i) => this.flash[i] ?? 0);
        this.flashColor = Array.from({ length: this.max }, (_, i) => this.flashColor[i] ?? COLOR_GAIN);
    }

    private refreshTexts(): void {
        this.amountText.text = `${this.amount}/${this.max}`;
        const lacking = this.previewCost > this.amount;
        this.amountText.style.fill = lacking ? COLOR_DENY : 0xffffff;
        if (this.previewCost > 0) {
            this.footer.text = lacking
                ? `Thiếu mineral: cần ${this.previewCost}`
                : `Dùng skill: −${this.previewCost}`;
            this.footer.style.fill = lacking ? COLOR_DENY : COLOR_SPEND;
        } else {
            this.footer.text = this.restore > 0 ? `Hồi +${this.restore} mỗi lượt` : '';
            this.footer.style.fill = 0x7f93bd;
        }
    }

    private step(deltaMS: number): void {
        if (this.destroyed) return;
        this.time += deltaMS;
        let animating = this.previewCost > 0 || this.denyT > 0;

        const k = Math.min(1, deltaMS / 110);
        for (let i = 0; i < this.max; i++) {
            const target = i < this.amount ? 1 : 0;
            const cur = this.shown[i] ?? 0;
            if (Math.abs(cur - target) > 0.003) {
                this.shown[i] = cur + (target - cur) * k;
                animating = true;
            } else if (cur !== target) {
                this.shown[i] = target;
            }
            const f = this.flash[i] ?? 0;
            if (f > 0) {
                this.flash[i] = Math.max(0, f - deltaMS / 420);
                animating = true;
            }
        }

        if (this.denyT > 0) {
            this.denyT = Math.max(0, this.denyT - deltaMS / 380);
            this.x = this.baseX + Math.sin(this.denyT * 38) * 7 * this.denyT;
            if (this.denyT === 0) this.x = this.baseX;
        }

        if (animating) this.draw();
    }

    private draw(): void {
        const g = this.bars;
        g.clear();

        const padX = this.compact ? 12 : 20;
        const top = this.compact ? 34 : 52;
        const barH = this.compact ? 16 : this.h - top - 38;
        const gap = this.compact ? 5 : 8;
        const barW = (this.w - padX * 2 - gap * (this.max - 1)) / this.max;
        const radius = Math.min(8, barW / 3);

        const spendFrom = Math.max(0, this.amount - this.previewCost);
        const pulse = 0.55 + 0.45 * Math.sin(this.time / 140);
        const lacking = this.previewCost > this.amount;

        for (let i = 0; i < this.max; i++) {
            const x = padX + i * (barW + gap);

            g.roundRect(x, top, barW, barH, radius)
                .fill(COLOR_EMPTY_FILL)
                .stroke({ width: 2, color: COLOR_EMPTY_STROKE });

            const fill = this.shown[i] ?? 0;
            if (fill > 0.01) {
                const inset = 3;
                const fh = Math.max(2, (barH - inset * 2) * fill);
                const fy = top + barH - inset - fh;
                g.roundRect(x + inset, fy, barW - inset * 2, fh, Math.max(2, radius - 2)).fill(this.accent);
                // vệt sáng phía trên cho cảm giác "tinh thể"
                g.roundRect(x + inset, fy, barW - inset * 2, Math.min(fh, this.compact ? 4 : 9), Math.max(2, radius - 2)).fill({
                    color: COLOR_FILL_TOP,
                    alpha: 0.55,
                });
            }

            // Xem trước: thanh sẽ bị trừ nhấp nháy cam (đỏ khi không đủ)
            const willSpend = this.previewCost > 0 && i >= spendFrom && i < this.amount;
            if (willSpend) {
                g.roundRect(x + 1, top + 1, barW - 2, barH - 2, radius).fill({
                    color: lacking ? COLOR_DENY : COLOR_SPEND,
                    alpha: 0.35 + 0.45 * pulse,
                });
            }
            // Thiếu: đánh dấu các thanh còn thiếu bằng viền đỏ nét đứt giả (viền đậm)
            if (lacking && i >= this.amount && i < this.previewCost) {
                g.roundRect(x, top, barW, barH, radius).stroke({ width: 2.5, color: COLOR_DENY, alpha: 0.4 + 0.5 * pulse });
            }

            const f = this.flash[i] ?? 0;
            if (f > 0) {
                g.roundRect(x - 1, top - 1, barW + 2, barH + 2, radius + 1).fill({
                    color: this.flashColor[i] ?? COLOR_GAIN,
                    alpha: f * 0.75,
                });
            }

            if (this.denyT > 0) {
                g.roundRect(x, top, barW, barH, radius).fill({ color: COLOR_DENY, alpha: this.denyT * 0.5 });
            }
        }
    }

    override destroy(options?: Parameters<Container['destroy']>[0]): void {
        if (this.destroyed) return;
        this.ticker.remove(this.tick);
        super.destroy(options ?? { children: true });
    }
}
