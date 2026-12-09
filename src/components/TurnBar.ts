import { Assets, Container, Graphics, Sprite, Text, type Texture } from 'pixi.js';

export interface TurnBarEntry {
    side: 'player' | 'enemy';
    /** Đường dẫn ảnh thumbnail dùng làm avatar. */
    thumb: string;
    name: string;
    /** true nếu đây là đơn vị đầu tiên của vòng kế tiếp (vẽ vạch ngăn cách phía trước). */
    roundStart?: boolean;
}

const SIZE = 56;
const ACTIVE_SIZE = 76;
const GAP = 8;
const SEPARATOR = 16;
/** Đệm quanh dãy avatar trong khung nền. */
const PAD_X = 20;
const PAD_Y = 8;
/** Chiều cao tổng của khung (để TestScreen căn các thành phần xung quanh). */
export const TURN_BAR_HEIGHT = ACTIVE_SIZE + PAD_Y * 2;
const PLAYER_COLOR = 0x2ecc71;
const ENEMY_COLOR = 0xff5e7e;
const ACTIVE_COLOR = 0xffd166;

/**
 * Thanh thứ tự lượt: mỗi đơn vị là một avatar (thumbnail) bo góc,
 * viền xanh = phe ta, viền hồng = phe địch, đơn vị đang đến lượt to hơn và viền vàng.
 * Gốc toạ độ ở giữa thanh, tự căn giữa theo số lượng avatar.
 */
export class TurnBar extends Container {
    private revision = 0;

    async setEntries(entries: readonly TurnBarEntry[], activeIndex: number): Promise<void> {
        const token = ++this.revision;
        const textures = await Promise.all(
            entries.map(e => Assets.load<Texture>(e.thumb).catch(() => null))
        );
        if (this.destroyed || token !== this.revision) return;

        for (const child of this.removeChildren()) child.destroy({ children: true });
        if (entries.length === 0) return;

        const sizes = entries.map((_, i) => (i === activeIndex ? ACTIVE_SIZE : SIZE));
        const gaps = entries.map((e, i) => (i === 0 ? 0 : e.roundStart ? SEPARATOR + GAP : GAP));
        const total = sizes.reduce((a, b) => a + b, 0) + gaps.reduce((a, b) => a + b, 0);

        const panel = new Graphics()
            .roundRect(-total / 2 - PAD_X, -TURN_BAR_HEIGHT / 2, total + PAD_X * 2, TURN_BAR_HEIGHT, 20)
            .fill({ color: 0x0f1424, alpha: 0.82 })
            .stroke({ width: 2, color: 0x39456a });
        this.addChild(panel);

        let x = -total / 2;
        entries.forEach((entry, i) => {
            x += gaps[i]!;
            const size = sizes[i]!;
            const item = new Container();
            item.position.set(x + size / 2, 0);

            if (entry.roundStart && i > 0) {
                const line = new Graphics()
                    .roundRect(-2, -ACTIVE_SIZE / 2, 4, ACTIVE_SIZE, 2)
                    .fill({ color: 0x8ea0d6, alpha: 0.7 });
                line.position.set(-(size / 2) - (GAP + SEPARATOR) / 2, 0);
                item.addChild(line);
            }

            const half = size / 2;
            const radius = 12;
            const sideColor = entry.side === 'player' ? PLAYER_COLOR : ENEMY_COLOR;
            const isActive = i === activeIndex;

            const bg = new Graphics().roundRect(-half, -half, size, size, radius).fill(0x1a2033);
            item.addChild(bg);

            const tex = textures[i];
            if (tex) {
                const sprite = new Sprite(tex);
                sprite.anchor.set(0.5);
                sprite.scale.set(Math.max(size / tex.width, size / tex.height));
                const mask = new Graphics().roundRect(-half, -half, size, size, radius).fill(0xffffff);
                sprite.mask = mask;
                item.addChild(sprite, mask);
            } else {
                const letter = new Text({
                    text: entry.name.slice(0, 2),
                    style: { fontFamily: 'LineBold, sans-serif', fontSize: size * 0.4, fill: 0xffffff },
                });
                letter.anchor.set(0.5);
                item.addChild(letter);
            }

            const border = new Graphics()
                .roundRect(-half, -half, size, size, radius)
                .stroke({ width: isActive ? 4 : 3, color: isActive ? ACTIVE_COLOR : sideColor });
            item.addChild(border);

            // Chấm màu phe ở góc dưới, giúp phân biệt khi avatar viền vàng
            if (isActive) {
                const dot = new Graphics().circle(0, 0, 7).fill(sideColor).stroke({ width: 2, color: 0x0f1424 });
                dot.position.set(half - 6, half - 6);
                item.addChild(dot);
            }

            this.addChild(item);
            x += size;
        });
    }
}
