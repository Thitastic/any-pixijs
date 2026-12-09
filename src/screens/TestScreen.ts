import { Assets, Container, Graphics, Sprite, Text, Texture, Ticker } from 'pixi.js';
import { loadGameFont } from '../core/gameFont';
import { Player, type OwnedCharacter } from '../game/Player';
import {
    resolveCharacterAnimation,
    type CharacterAnimationAction,
} from '../game/characterAnimations';
import {
    characterAssets,
    Effect,
    effectTarget,
    ELEMENT_ASSETS,
    extraAnimationAssets,
    isInstantEffect,
    loadGameData,
    Skill,
    statsAtLevel,
    TARGET_LABELS,
    type AbilityData,
    type AbilityRule,
    type Stat,
    type Trigger,
    type CharacterData,
    type EffectDefinition,
    type EffectSpec,
    type EnemyData,
    type GameData,
    type SkillData,
    type Target,
} from '../game/models';
import { effectiveStats, elementMultiplier, finalizeDamage, mitigation, weaknessMultiplier, type ModifierEffect } from '../game/damage';
import { SimSettingsPanel, type AnimSpeed } from '../components/SimSettingsPanel';
import { TurnBar, TURN_BAR_HEIGHT, type TurnBarEntry } from '../components/TurnBar';
import { SamAsset, type SamCharacter } from '../lib/sam';
import { buildActiveEffect, type ActiveEffect } from '../components/EffectBadge.ts';
import { UnitSidebar } from '../components/UnitSidebar.ts';
import { SkillBar, type SkillBarSlot } from '../components/SkillBar.ts';
import { MineralBar } from '../components/MineralBar.ts';
import { BattleMinerals } from '../game/MineralPool';
import { DAMAGE_PREVIEW_COLOR, HEAL_COLOR, SHIELD_COLOR, UnitSlot } from '../components/UnitSlot.ts';

const GAME_WIDTH = 1920;
const GAME_HEIGHT = 1080;
const PVP_STANDING_PATH = '/res/standing/pvp.png';
const ENEMY_SELECT_PATH = '/res/standing/enemy-select.png';
const ALLY_SELECT_PATH = '/res/standing/allies-select.png';

// ── Bố cục màn hình (hệ toạ độ 1920×1080) ───────────────────────────────
// Vùng an toàn: mọi thành phần UI cách mép màn hình tối thiểu SAFE_MARGIN.
const SAFE_MARGIN = 40;
const BOTTOM_MARGIN = 20;
// Thanh trên cùng: [Back + tiêu đề + Simulator] | [thanh lượt] | [lưới nút 2×2]
const TOP_Y = 20;
const BTN_H = 52;
const BTN_GAP = 12;
const LEFT_BTN_W = 200;
const RIGHT_BTN_W = 250;
const ROW1_Y = TOP_Y;
const ROW2_Y = TOP_Y + BTN_H + BTN_GAP;
const RIGHT_COL1_X = GAME_WIDTH - SAFE_MARGIN - RIGHT_BTN_W * 2 - BTN_GAP;
const RIGHT_COL2_X = GAME_WIDTH - SAFE_MARGIN - RIGHT_BTN_W;
const TURN_BAR_CY = TOP_Y + TURN_BAR_HEIGHT / 2;
/** Banner hướng dẫn nằm ngay dưới thanh lượt, không đè lên nó. */
const BANNER_CY = TOP_Y + TURN_BAR_HEIGHT + 12 + 22;
// Nút đổi nhân vật (góc trái dưới) + ngăn kéo danh sách nhân vật
const ROSTER_BTN_W = 250;
const ROSTER_BTN_H = 56;
const ROSTER_DRAWER_H = 250;
/**
 * Đội hình mỗi phe: đường chéo thấp dần về giữa sân (phe địch lấy đối xứng qua trục dọc).
 * Ba ô nằm ở ba cột cách nhau 260px nên thanh máu / icon hiệu ứng của ô này
 * không bao giờ bị nhân vật ô khác che. `z` = thứ tự che lấp (y lớn hơn = gần camera hơn).
 */
const FORMATION: readonly { x: number; y: number; z: number }[] = [
    { x: 725, y: 690, z: 2 }, // slot 0 — tiền tuyến, sát giữa sân
    { x: 465, y: 580, z: 1 }, // slot 1 — giữa
    { x: 205, y: 470, z: 0 }, // slot 2 — hậu tuyến
];
/** Điểm đứng giữa sân khi tung chiêu toàn bộ kẻ địch (cận chiến). */
const ARENA_CENTER = { x: GAME_WIDTH / 2, y: FORMATION[0]!.y };

// Màu sắc số bay lên (Damage / Heal / Shield / Effect)
const DAMAGE_COLOR_PHYSICAL = 0xff4757; // Đỏ: sát thương vật lý
const DAMAGE_COLOR_MAGICAL = 0xb86bff;  // Tím: sát thương phép
const DAMAGE_COLOR_TRUE = 0xffa502;     // Cam vàng: sát thương theo DPS / HP
const DAMAGE_COLOR_SHIELD = 0x1e90ff;   // Xanh biển: phần sát thương bị khiên đỡ
const EFFECT_NAME_COLOR = 0xffd32a;     // Vàng: tên hiệu ứng được áp dụng
const CRITICAL_COLOR = 0xff9f1a;        // Cam: dòng "Critical!" khi chí mạng

const PLAYER_BASE_SCALE = 1.3; // phe ta
const PLAYER_SLOT_COUNT = 3;
const MAX_UNIT_LEVEL = 180;
const SIM_MAX_ROUNDS = 60;
const MAX_TURN_ICONS = 9;
const SIM_TURN_GAP_MS = 300;
/** Tổng hợp Shield Pierce của một đơn vị. */
interface PierceInfo {
    normalDefIgnore: number;
    skillDefIgnore: number;
    bypassShield: boolean;
}
/** Số lượt thêm liên tiếp tối đa (chống lặp vô hạn khi chain Extra Turn). */
const MAX_BONUS_CHAIN = 3;
const ENEMY_BASE_SCALE = 0.75; // phe địch nhỏ hơn
/** true = chế độ test: danh sách nhân vật lấy toàn bộ catalog (game-data.json), bỏ qua nhân vật sở hữu trong localStorage. */
const TEST_ALL_CHARACTERS = true;
/** Mineral hồi lại sau mỗi đòn đánh thường. */
const NORMAL_ATTACK_MINERAL = 1;
/** Mineral mỗi phe tự hồi khi hết lượt / hết vòng. 0 = tắt (chỉ hồi nhờ đánh thường). */
const MINERAL_REGEN_PER_TURN = 0;
/** Mineral phe ta nhận lại khi bấm Bỏ Lượt. */
const SKIP_TURN_MINERAL = 2;
/** Màu hào quang mục tiêu khi chọn skill: đỏ = phe địch, xanh = phe ta. */
const TARGET_GLOW_ENEMY = 0xff3b3b;
const TARGET_GLOW_ALLY = 0x2ecc71;

export interface TestScreenOptions {
    onBack?: () => void;
}

interface RosterEntry {
    key: string;
    owned?: OwnedCharacter;
    data: CharacterData;
    level: number;
}

interface PendingSkillSelection {
    slotKey: 'attack' | 'skill1' | 'skill2';
    action: CharacterAnimationAction;
    skill?: SkillData;
    primaryTarget: Target;
    canTargetEnemies: boolean;
    canTargetAlly: boolean;
    /** Cần chọn đồng minh không (none = tự thân/toàn đội, any = tự thân hoặc đồng minh, other = đồng minh khác). */
    allyPick: 'none' | 'any' | 'other';
}

interface ResolvedTargetGroup {
    primaryTarget: Target;
    enemyTargets: UnitSlot[];
    targetAlly: boolean;
    /**
     * Kẻ địch được chọn làm mục tiêu đơn. Có giá trị khi skill có effect nhắm 1 kẻ địch ('enemy');
     * khi đó các effect 'enemy' chỉ trúng kẻ địch này, còn effect 'all_enemies' trúng mọi kẻ địch.
     */
    singleEnemy?: UnitSlot;
}

interface FloatingPopupSpec {
    text: string;
    color: number;
}

type Side = 'player' | 'enemy';

/** Một đơn vị đang đứng trên sân (cả hai phe dùng chung logic hành động). */
interface Combatant {
    side: Side;
    idx: number;
    slot: UnitSlot;
    data: CharacterData;
    level: number;
}

interface ActionChoice {
    foe?: UnitSlot;
    ally?: UnitSlot;
    /** Bị Mê hoặc: đánh thường vào đồng minh của chính mình thay vì kẻ địch. */
    charmed?: boolean;
}

interface AiPick extends ActionChoice {
    action: CharacterAnimationAction;
    skill?: SkillData;
}

export class TestScreen extends Container {
    private ticker: Ticker;
    private onBack?: () => void;

    private backgroundLayer = new Container();
    private stageLayer = new Container();
    /** Thanh máu của mọi ô: nằm trên nhân vật nên không bị che. */
    private hudLayer = new Container();
    private fxLayer = new Container();
    private uiLayer = new Container();
    private rosterLayer = new Container();

    // Phe ta (bên trái): 3 ô, ô đang chọn (activeIdx) là ô điều khiển thủ công
    private playerSlots: UnitSlot[] = [];
    private slotEntries: (RosterEntry | undefined)[] = Array.from({ length: PLAYER_SLOT_COUNT }, () => undefined);
    private activeIdx = 0;
    /** Hồi chiêu riêng cho từng ô phe ta / phe địch. */
    private slotCooldowns: Map<string, number>[] = Array.from({ length: PLAYER_SLOT_COUNT }, () => new Map());
    private enemyCooldowns: Map<string, number>[] = [];
    private allyTargetIdx: number | null = null;

    private get playerSlot(): UnitSlot {
        return this.playerSlots[this.activeIdx]!;
    }

    private get currentPlayerEntry(): RosterEntry | undefined {
        return this.slotEntries[this.activeIdx];
    }

    // Thanh kỹ năng của nhân vật đang chọn
    private skillBar = new SkillBar();
    /** Mineral của hai phe (cơ bản 8 thanh). Skill tốn `cost` mineral, không đủ thì không dùng được. */
    private minerals = new BattleMinerals();
    private enemyMineralBar?: MineralBar;
    /** Các nút tùy biến trận: tự ẩn khi trận mô phỏng bắt đầu. */
    private customizeControls: Container[] = [];
    /** Số lượt hồi chiêu còn lại theo slot ('skill1' | 'skill2'). */
    private get skillCooldowns(): Map<string, number> {
        return this.slotCooldowns[this.activeIdx]!;
    }
    private skillPromptBanner = new Container();
    private skillPromptText!: Text;

    // Trạng thái chọn chiêu -> hover mục tiêu -> xác nhận mục tiêu
    private pendingAction: PendingSkillSelection | null = null;
    private hoveredTarget: { kind: 'enemy'; index: number } | { kind: 'ally'; index: number } | null = null;

    // 3 ô kẻ địch (bên phải)
    private enemySlots: UnitSlot[] = [];
    private selectedEnemyIndex = 0;

    // Sidebar thuộc tính + hiệu ứng (trượt ra khi click vào unit lúc chưa chọn chiêu)
    private sidebar!: UnitSidebar;

    // UI chọn nhân vật
    private rosterDrawer = new Container();
    private toggleRosterBtn = new Container();
    private toggleRosterLabel!: Text;
    private isRosterOpen = false;

    private player!: Player;
    private gameData!: GameData;
    private entries: RosterEntry[] = [];
    private cardContainers = new Map<string, Container>();
    private isFromFallback = false;

    private skillBarRevision = 0;
    private isActionBusy = false;

    // Level kẻ địch tuỳ chỉnh (null = dùng level gốc) và đội hình kẻ địch hiện tại
    private enemyLevelOverride: number | null = null;
    private enemyDeploy: ({ data: EnemyData; level: number } | undefined)[] = [];
    private allyLevelOverride: number | null = null;
    private settingsPanel!: SimSettingsPanel;
    private turnBar = new TurnBar();
    private animSpeed: AnimSpeed = 1;
    /** Phe ta cũng do AI điều khiển (mặc định tắt: người chơi tự đánh). */
    private autoPlayer = false;
    private awaitingPlayer = false;
    private turnSilenced = false;
    private turnBannerText = '';
    private playerTurnDone: (() => void) | null = null;
    /** Đơn vị được thêm lượt (Extra Turn), sẽ hành động ngay sau lượt hiện tại. */
    private extraTurns: Combatant[] = [];
    /** Số lượt thêm đã xếp liên tiếp kể từ lượt thường gần nhất. */
    private bonusChain = 0;
    /** Ô đang miễn sát thương từ đầu trận đến trước lượt đầu tiên (ability Covert Action). */
    private firstTurnImmune = new Set<UnitSlot>();
    /** Hồi chiêu ability (theo ô, theo ID ability), tính theo lượt của chính đơn vị. */
    private abilityCd = new Map<UnitSlot, Map<string, number>>();
    /** Số lần đã dùng của các ability giới hạn lượt dùng (revive, berserk, last attack). */
    private abilityUses = new Map<UnitSlot, Map<string, number>>();
    /** Trạng thái Berserk: số lượt còn lại, miễn sát thương, chết vĩnh viễn khi hết. */
    private berserkState = new Map<
        UnitSlot,
        { turnsLeft: number; immune: boolean; doomed: boolean; bypassByPierce: boolean }
    >();
    /** Thông tin Bảo hộ (damage_guard) gắn theo định nghĩa hiệu ứng; bản sao ActiveEffect vẫn dùng chung def này. */
    private guardInfo = new WeakMap<
        EffectDefinition,
        { reduction: number; debuffEvade: number; breakOnPierce: boolean }
    >();
    private simCurrent: Combatant | null = null;
    private simPending: Combatant[] = [];

    // AI mô phỏng đánh theo lượt
    private simOn = false;
    private simStop = false;
    private aiBtnLabel!: Text;

    constructor(ticker: Ticker = Ticker.shared, options: TestScreenOptions = {}) {
        super();
        this.ticker = ticker;
        this.onBack = options.onBack;

        this.stageLayer.sortableChildren = true;

        this.addChild(
            this.backgroundLayer,
            this.stageLayer,
            this.hudLayer,
            this.fxLayer,
            this.uiLayer,
            this.rosterLayer
        );
    }

    async init(): Promise<void> {
        await loadGameFont();
        this.buildBackground();
        this.buildTopBar();

        this.player = Player.open();
        this.gameData = await loadGameData('/data/game-data.json');
        if (this.destroyed) return;

        await this.buildArenaStandings();
        if (this.destroyed) return;
        this.bindPassives();

        this.resolveRoster();
        await this.buildRosterUI();
        if (this.destroyed) return;

        const initialTasks: Promise<void>[] = [this.spawnRandomEnemies()];
        if (this.entries.length > 0) {
            initialTasks.push(this.deployInitialTeam());
        }
        await Promise.all(initialTasks);
    }

    private buildBackground(): void {
        const bg = new Graphics()
            .rect(0, 0, GAME_WIDTH, GAME_HEIGHT)
            .fill(0x141824);

        // Bấm ra khoảng trống trên nền để hủy trạng thái đang chọn chiêu
        bg.eventMode = 'static';
        bg.on('pointertap', () => {
            if (this.pendingAction && !this.isActionBusy) {
                this.cancelPendingAction();
            }
            this.sidebar?.hide();
        });

        this.backgroundLayer.addChild(bg);
    }

    private buildTopBar(): void {
        const title = new Text({
            text: 'PHÒNG ĐẤU LUYỆN (TEST)',
            style: {
                fontFamily: 'LineBold, sans-serif',
                fontSize: 22,
                fill: 0xffffff,
            },
        });
        title.anchor.set(0, 0.5);
        title.alpha = 0.85;
        title.position.set(SAFE_MARGIN + LEFT_BTN_W + 20, ROW1_Y + BTN_H / 2);
        this.uiLayer.addChild(title);

        if (this.onBack) {
            const backBtn = this.createActionButton('← Back', LEFT_BTN_W, BTN_H, 0x2b3348, 0x5c6b94, () => {
                this.onBack?.();
            });
            backBtn.position.set(SAFE_MARGIN, ROW1_Y);
            this.uiLayer.addChild(backBtn);
        }

        const enemyAttackBtn = this.createActionButton(
            'Địch Đánh Thử ⚔',
            RIGHT_BTN_W,
            BTN_H,
            0x3b2d54,
            0x8c68d6,
            () => {
                if (this.isActionBusy || this.simOn) return;
                this.cancelPendingAction();
                void this.executeEnemyTestAttack();
            }
        );
        enemyAttackBtn.position.set(RIGHT_COL1_X, ROW1_Y);
        this.uiLayer.addChild(enemyAttackBtn);

        const rerollBtn = this.createActionButton('Đổi Kẻ Địch ↻', RIGHT_BTN_W, BTN_H, 0x4a2532, 0xa84863, () => {
            if (this.isActionBusy || this.simOn) return;
            this.cancelPendingAction();
            void this.spawnRandomEnemies();
        });
        rerollBtn.position.set(RIGHT_COL2_X, ROW2_Y);
        this.uiLayer.addChild(rerollBtn);

        // Lưới nút bên phải: hàng 1 = đánh thử + AI (AI luôn ở góc trên phải), hàng 2 = hồi phục + đổi địch
        const aiBtn = this.createActionButton('AI Địch: TẮT', RIGHT_BTN_W, BTN_H, 0x1f4b3a, 0x39b784, () => {
            void this.toggleSimulation();
        });
        aiBtn.position.set(RIGHT_COL2_X, ROW1_Y);
        this.aiBtnLabel = aiBtn.children.find(ch => ch instanceof Text) as Text;
        this.uiLayer.addChild(aiBtn);

        const restoreBtn = this.createActionButton('Hồi Phục Trận ↺', RIGHT_BTN_W, BTN_H, 0x2b3348, 0x5c6b94, () => {
            if (this.isActionBusy || this.simOn) return;
            this.cancelPendingAction();
            this.hideInfoPanel();
            void this.restoreAll();
        });
        restoreBtn.position.set(RIGHT_COL1_X, ROW2_Y);
        this.uiLayer.addChild(restoreBtn);

        // Bỏ lượt: nhóm riêng bên phải dock skill (chỉ bấm được khi đang chờ người chơi ra đòn trong trận AI)
        this.skillBar.onSkip = () => {
            if (!this.awaitingPlayer || this.isActionBusy) return;
            this.cancelPendingAction();
            this.minerals.pool('player').restore(SKIP_TURN_MINERAL); // bỏ lượt hồi mineral
            this.syncMinerals();
            this.playerTurnDone?.();
        };
        this.skillBar.setSkipEnabled(false);

        // Hàng 2 (bên trái): mở bảng Simulator Settings
        this.settingsPanel = new SimSettingsPanel({
            onEnemyLevel: d => void (d === null ? this.resetEnemyLevel() : this.adjustEnemyLevel(d)),
            onAllyLevel: d => void this.adjustAllyLevel(d),
            onSpeed: speed => {
                this.animSpeed = speed;
                this.applyAnimSpeed();
            },
            onAutoPlayer: enabled => {
                if (this.simOn) {
                    // Không đổi chế độ giữa trận
                    this.settingsPanel.setAutoPlayer(this.autoPlayer);
                    return;
                }
                this.autoPlayer = enabled;
                this.settingsPanel.setAutoPlayer(enabled);
            },
            onClose: () => {
                this.settingsPanel.visible = false;
            },
        });
        this.settingsPanel.position.set(SAFE_MARGIN, ROW2_Y + BTN_H + BTN_GAP);
        this.updateLevelLabels();

        const settingsBtn = this.createActionButton('⚙ Simulator', LEFT_BTN_W, BTN_H, 0x2b3348, 0x5c6b94, () => {
            this.settingsPanel.visible = !this.settingsPanel.visible;
            if (this.settingsPanel.visible) this.sidebar?.hide(); // hai panel cùng nằm bên trái, không mở chồng nhau
        });
        settingsBtn.position.set(SAFE_MARGIN, ROW2_Y);
        this.uiLayer.addChild(settingsBtn);
        this.customizeControls.push(enemyAttackBtn, rerollBtn, restoreBtn, settingsBtn);

        // Thanh thứ tự lượt (trên cùng, giữa)
        this.turnBar.position.set(GAME_WIDTH / 2, TURN_BAR_CY);
        this.uiLayer.addChild(this.turnBar);

        // Banner hướng dẫn chọn mục tiêu khi người chơi đã bấm chiêu
        const bannerBg = new Graphics()
            .roundRect(-270, -22, 540, 44, 22)
            .fill({ color: 0x1d263b, alpha: 0.94 })
            .stroke({ width: 2, color: DAMAGE_PREVIEW_COLOR });
        this.skillPromptText = new Text({
            text: '',
            style: {
                fontFamily: 'LineBold, sans-serif',
                fontSize: 20,
                fill: 0xffd166,
            },
        });
        this.skillPromptText.anchor.set(0.5);
        this.skillPromptBanner.addChild(bannerBg, this.skillPromptText);
        this.skillPromptBanner.position.set(GAME_WIDTH / 2, BANNER_CY);
        this.skillPromptBanner.visible = false;
        this.uiLayer.addChild(this.skillPromptBanner);
    }

    private createActionButton(
        text: string,
        width: number,
        height: number,
        fillColor: number,
        strokeColor: number,
        onClick: () => void
    ): Container {
        const btn = new Container();
        const bg = new Graphics()
            .roundRect(0, 0, width, height, 12)
            .fill(fillColor)
            .stroke({ width: 2, color: strokeColor });

        const label = new Text({
            text,
            style: {
                fontFamily: 'LineBold, sans-serif',
                fontSize: 22,
                fill: 0xffffff,
            },
        });
        label.anchor.set(0.5);
        label.position.set(width / 2, height / 2);

        btn.addChild(bg, label);
        btn.eventMode = 'static';
        btn.cursor = 'pointer';
        btn.on('pointertap', onClick);
        return btn;
    }

    private async buildArenaStandings(): Promise<void> {
        const loadOptional = (path: string): Promise<Texture | undefined> =>
            Assets.load<Texture>(path).catch(() => {
                console.warn('Không tải được ảnh đánh dấu ô:', path);
                return undefined;
            });
        const [standTexture, allySelect, enemySelect] = await Promise.all([
            Assets.load<Texture>(PVP_STANDING_PATH),
            loadOptional(ALLY_SELECT_PATH),
            loadOptional(ENEMY_SELECT_PATH),
        ]);
        if (this.destroyed) return;

        // 1. 3 ô của phe ta (bên trái, đối xứng với phe địch qua trục dọc giữa sân)

        for (let i = 0; i < PLAYER_SLOT_COUNT; i++) {
            const slot = new UnitSlot({
                ticker: this.ticker,
                standTexture,
                standCenter: { x: FORMATION[i]!.x, y: FORMATION[i]!.y },
                standWidth: 270,
                hudGap: 34,
                marker: { rx: 102, ry: 30, color: 0x2ecc71, alpha: 0.95 },
                ...(allySelect ? { selectTexture: allySelect } : {}),
                facing: 1,
                baseScale: PLAYER_BASE_SCALE,
                zIndex: 20 + FORMATION[i]!.z,
                index: i,
            });

            // Buff/debuff đổi thì số liệu trên dock đổi theo (chỉ khi là nhân vật đang chọn)
            slot.on('changed', () => {
                if (this.playerSlot === slot) this.refreshSkillTexts();
            });

            slot.anchor.on('pointerover', () => {
                if (!this.pendingAction || this.isActionBusy) return;
                if (this.isAllySelectable(i, this.pendingAction)) {
                    this.setHoveredTarget({ kind: 'ally', index: i });
                }
            });

            slot.anchor.on('pointerout', () => {
                if (this.hoveredTarget?.kind === 'ally' && this.hoveredTarget.index === i) {
                    this.setHoveredTarget(null);
                }
            });

            slot.anchor.on('pointertap', () => {
                if (this.isActionBusy) return;

                // Đang chọn chiêu hỗ trợ -> bấm vào đồng minh hợp lệ để xác nhận thi triển
                const pending = this.pendingAction;
                if (pending) {
                    if (!this.isAllySelectable(i, pending)) return;
                    this.allyTargetIdx = pending.allyPick === 'none' ? null : i;
                    this.clearPendingStateOnly();
                    void this.executeCombatAction(pending.action, pending.skill);
                    return;
                }

                // Trong trận AI: ô điều khiển do lượt quyết định, chỉ cho xem thông số
                if (this.simOn) {
                    const entry = this.slotEntries[i];
                    if (entry && slot.data) this.toggleInfoPanel(`player:${entry.key}`, slot, 'PHE TA');
                    return;
                }

                // Chưa chọn chiêu -> chọn ô này làm ô điều khiển và xem thông số
                void this.setActiveSlot(i).then(() => {
                    const entry = this.slotEntries[i];
                    if (entry && slot.data) {
                        this.toggleInfoPanel(`player:${entry.key}`, slot, 'PHE TA');
                    }
                });
            });

            this.playerSlots.push(slot);
            this.stageLayer.addChild(slot);
            slot.attachHudTo(this.hudLayer);
        }

        // 2. 3 ô kẻ địch (bên phải)
        for (let i = 0; i < FORMATION.length; i++) {
            const slot = new UnitSlot({
                ticker: this.ticker,
                standTexture,
                standCenter: { x: GAME_WIDTH - FORMATION[i]!.x, y: FORMATION[i]!.y },
                standWidth: 270,
                hudGap: 34,
                marker: { rx: 102, ry: 30, color: 0xff5e7e },
                ...(enemySelect ? { selectTexture: enemySelect } : {}),
                facing: -1,
                baseScale: ENEMY_BASE_SCALE,
                zIndex: 10 + FORMATION[i]!.z,
                index: i,
            });

            slot.anchor.on('pointerover', () => {
                if (!this.pendingAction || this.isActionBusy || !slot.data) return;
                if (this.pendingAction.canTargetEnemies) {
                    this.setHoveredTarget({ kind: 'enemy', index: i });
                }
            });

            slot.anchor.on('pointerout', () => {
                if (
                    this.hoveredTarget?.kind === 'enemy' &&
                    this.hoveredTarget.index === i
                ) {
                    this.setHoveredTarget(null);
                }
            });

            slot.anchor.on('pointertap', () => {
                if (this.isActionBusy || !slot.data) return;

                // Nếu đang ở bước chọn mục tiêu cho chiêu đã bấm -> chốt mục tiêu và thi triển
                if (this.pendingAction) {
                    if (this.pendingAction.canTargetEnemies) {
                        this.selectedEnemyIndex = i;
                        const chosen = this.pendingAction;
                        this.clearPendingStateOnly();
                        void this.executeCombatAction(chosen.action, chosen.skill);
                    }
                    return;
                }

                // Nếu chưa bấm chiêu -> chọn mục tiêu mặc định và xem thông số
                this.setSelectedEnemySlot(i);
                this.toggleInfoPanel(`enemy:${slot.index}:${slot.data.id}`, slot, 'KẺ ĐỊCH');
            });

            // Đổi địch / đổi level / hồi phục -> vẽ lại icon skill dưới chân
            slot.on('changed', () => this.refreshEnemyCooldownIcons());
            this.enemySlots.push(slot);
            this.enemyCooldowns.push(new Map());
            this.stageLayer.addChild(slot);
            slot.attachHudTo(this.hudLayer);
        }

        this.updateEnemyTargetMarkers();

        // Thanh chiêu thức nhân vật (có thanh mineral bên trái)
        // Chừa chỗ phía dưới ô mineral của ta cho mineral của địch
        const ENEMY_MINERAL_H = 56;
        const ENEMY_MINERAL_GAP = 6;
        this.skillBar.position.set(
            GAME_WIDTH - SkillBar.WIDTH - SAFE_MARGIN,
            GAME_HEIGHT - SkillBar.HEIGHT - BOTTOM_MARGIN - ENEMY_MINERAL_H - ENEMY_MINERAL_GAP
        );
        this.uiLayer.addChild(this.skillBar);

        // Mineral của phe địch (bản gọn, màu hồng, nằm ngay dưới mineral của ta)
        const enemyMineral = new Container();
        enemyMineral.position.set(
            this.skillBar.x,
            this.skillBar.y + SkillBar.HEIGHT + ENEMY_MINERAL_GAP
        );
        enemyMineral.addChild(
            new Graphics()
                .roundRect(0, 0, SkillBar.MINERAL_WIDTH, ENEMY_MINERAL_H, 14)
                .fill({ color: 0x2a1020, alpha: 0.92 })
                .stroke({ width: 2, color: 0xff6fa5 })
        );
        this.enemyMineralBar = new MineralBar({
            width: SkillBar.MINERAL_WIDTH,
            height: ENEMY_MINERAL_H,
            label: 'ĐỊCH',
            compact: true,
            accent: 0xff6fa5,
        });
        enemyMineral.addChild(this.enemyMineralBar);
        this.uiLayer.addChild(enemyMineral);
        this.syncMinerals();

        // Bảng thông số (mặc định ẩn)
        this.sidebar = new UnitSidebar(this.ticker);
        this.sidebar.setAbilityCatalog(this.gameData.abilities);
        this.uiLayer.addChild(this.sidebar);
        this.uiLayer.addChild(this.settingsPanel); // luôn nằm trên cùng
    }

    /**
     * Bước 1: Người chơi bấm chọn một chiêu thức hoặc Đánh Thường.
     * Bấm lại cùng thẻ chiêu sẽ hủy chọn.
     */
    private selectSkillForTargeting(
        slotKey: 'attack' | 'skill1' | 'skill2',
        action: CharacterAnimationAction,
        skill?: SkillData
    ): void {
        if (this.isActionBusy) return;
        if ((this.skillCooldowns.get(slotKey) ?? 0) > 0) return;
        if (this.turnSilenced && slotKey !== 'attack') return;
        if (skill && this.costOf(this.playerSlot, skill) > this.minerals.player.amount) return; // thiếu mineral

        if (this.pendingAction?.slotKey === slotKey) {
            this.cancelPendingAction();
            return;
        }

        this.hideInfoPanel();

        const targetGroup = skill
            ? this.resolveSkillTargets(skill)
            : {
                primaryTarget: 'enemy' as Target,
                enemyTargets: [],
                targetAlly: false,
            };

        const canTargetEnemies =
            targetGroup.primaryTarget === 'enemy' ||
            targetGroup.primaryTarget === 'all_enemies';
        const canTargetAlly = targetGroup.targetAlly;

        this.pendingAction = {
            slotKey,
            action,
            skill,
            primaryTarget: targetGroup.primaryTarget,
            canTargetEnemies,
            canTargetAlly,
            allyPick: this.allyPickMode(skill),
        };
        this.hoveredTarget = null;

        this.updateSkillCardSelectionVisuals();
        this.updateTargetingVisualsAndPreviews();
    }

    private cancelPendingAction(): void {
        if (!this.pendingAction) return;
        this.clearPendingStateOnly();
        this.updateTargetingVisualsAndPreviews();
    }

    private clearTargetGlows(): void {
        for (const slot of this.playerSlots) slot.setTargetGlow(null);
        for (const slot of this.enemySlots) slot.setTargetGlow(null);
    }

    private clearPendingStateOnly(): void {
        this.pendingAction = null;
        this.hoveredTarget = null;
        this.clearTargetGlows();
        this.skillPromptBanner.visible = false;
        this.updateSkillCardSelectionVisuals();
        this.resetUnitHoverScales();
    }

    private setHoveredTarget(
        target: { kind: 'enemy'; index: number } | { kind: 'ally'; index: number } | null
    ): void {
        this.hoveredTarget = target;
        this.updateTargetingVisualsAndPreviews();
    }

    /**
     * Cập nhật scale hover nhẹ lên cho mục tiêu đang trỏ chuột,
     * đồng thời hiển thị xem trước lượng HP bị trừ (màu cam) và ghi sẵn số damage trên thanh máu.
     */
    private updateTargetingVisualsAndPreviews(): void {
        const pending = this.pendingAction;

        // 1. Khi không có chiêu nào đang chờ chọn mục tiêu
        if (!pending) {
            if (this.awaitingPlayer) this.showBanner(this.turnBannerText);
            else this.skillPromptBanner.visible = false;
            this.clearTargetGlows();
            this.refreshActiveMarker();
            this.resetUnitHoverScales();
            this.updateEnemyTargetMarkers(false);
            void this.refreshAllHudsWithoutPreview();
            return;
        }

        // 2. Hiển thị banner hướng dẫn chọn mục tiêu
        const labelName = pending.skill ? pending.skill.name : 'Đánh Thường';
        const targetHint =
            pending.primaryTarget === 'all_enemies'
                ? 'chọn kẻ địch bất kỳ'
                : pending.canTargetEnemies
                    ? 'chọn 1 kẻ địch'
                    : 'chọn đồng minh';
        this.skillPromptText.text = `${labelName}: ${targetHint}`;
        this.skillPromptBanner.visible = true;

        // 3. Xác định các mục tiêu đang được hover để scale nhẹ lên + xem trước sát thương
        const isAllEnemies = pending.primaryTarget === 'all_enemies';
        const hoveredEnemyIndex =
            this.hoveredTarget?.kind === 'enemy' ? this.hoveredTarget.index : -1;
        const isAnyEnemyHovered = hoveredEnemyIndex >= 0;
        const isAllyHovered = this.hoveredTarget?.kind === 'ally';
        const hoveredAllyIndex = this.hoveredTarget?.kind === 'ally' ? this.hoveredTarget.index : -1;

        // Scale đồng minh khi hover (nếu là chiêu hỗ trợ) và đánh dấu những ô có thể chọn
        // Mục tiêu hợp lệ phát sáng (xanh = phe ta) thay cho vòng khoanh; đang rê chuột thì sáng hơn
        this.playerSlots.forEach((slot, i) => {
            const selectable = this.isAllySelectable(i, pending);
            slot.setHovered(selectable && i === hoveredAllyIndex);
            slot.setMarkerVisible(false);
            slot.setTargetGlow(
                selectable ? TARGET_GLOW_ALLY : null,
                i === hoveredAllyIndex ? 1 : 0.6
            );
        });

        // Scale từng kẻ địch khi hover (nếu chiêu toàn bộ thì hover 1 con sẽ scale nhẹ cả 3 con)
        for (const slot of this.enemySlots) {
            const hasEnemy = Boolean(slot.data);
            const isHighlighted =
                hasEnemy &&
                pending.canTargetEnemies &&
                (isAllEnemies ? isAnyEnemyHovered : slot.index === hoveredEnemyIndex);

            slot.setHovered(isHighlighted);

            // Mục tiêu hợp lệ phát sáng (đỏ = phe địch); chiêu toàn bộ thì cả đội cùng sáng rực khi rê chuột
            slot.setMarkerVisible(false);
            slot.setTargetGlow(
                hasEnemy && pending.canTargetEnemies ? TARGET_GLOW_ENEMY : null,
                isAllEnemies ? (isAnyEnemyHovered ? 1 : 0.6) : slot.index === hoveredEnemyIndex ? 1 : 0.6
            );
        }

        // 4. Cập nhật xem trước lượng HP bị trừ màu cam + số damage trên thanh máu
        void this.applyDamageAndSupportPreviews(
            pending,
            hoveredEnemyIndex,
            isAnyEnemyHovered,
            isAllyHovered
        );
    }

    private async applyDamageAndSupportPreviews(
        pending: PendingSkillSelection,
        hoveredEnemyIndex: number,
        isAnyEnemyHovered: boolean,
        isAllyHovered: boolean
    ): Promise<void> {
        if (!this.currentPlayerEntry) return;
        const charData = this.currentPlayerEntry.data;
        const charLevel = this.levelOf(this.currentPlayerEntry);
        const isAllEnemies = pending.primaryTarget === 'all_enemies';

        // Preview cho từng kẻ địch
        await Promise.all(
            this.enemySlots.map(async slot => {
                if (!slot.data) return;

                // Rê vào 1 kẻ địch: kẻ đó nhận cả effect đơn lẫn đa mục tiêu, các kẻ khác chỉ nhận effect đa mục tiêu
                const isPrimaryFoe = isAllEnemies || slot.index === hoveredEnemyIndex;
                const shouldPreviewEnemy =
                    pending.canTargetEnemies &&
                    isAnyEnemyHovered &&
                    (isPrimaryFoe || this.skillHasEnemyTarget(pending.skill, 'all_enemies'));

                let previewDamage = 0;
                if (shouldPreviewEnemy) {
                    const hits = this.computeDamageHits(
                        charData,
                        charLevel,
                        slot.data,
                        slot.level,
                        pending.skill,
                        false,
                        this.playerSlot.modifiers,
                        slot.modifiers,
                        isPrimaryFoe
                    );
                    previewDamage = hits.reduce((sum, h) => sum + h.amount, 0);
                }

                await slot.refreshHud({ previewDamage });
            })
        );

        // Preview hồi máu / tạo khiên cho phe ta khi hover vào nhân vật phe ta
        let previewHeal = 0;
        let previewShield = 0;
        if (pending.canTargetAlly && isAllyHovered && pending.skill) {
            const support = this.computeAllySupportEffects(
                charData,
                charLevel,
                pending.skill,
                this.playerSlot.modifiers
            );
            previewHeal = support.healAmount;
            previewShield = support.shieldAmount;
        }

        const hoveredAlly = this.hoveredTarget?.kind === 'ally' ? this.hoveredTarget.index : -1;
        await Promise.all(
            this.playerSlots.map((slot, i) =>
                slot.refreshHud(
                    i === hoveredAlly
                        ? { previewHeal, previewShield }
                        : { previewHeal: 0, previewShield: 0 }
                )
            )
        );
    }

    private async refreshAllHudsWithoutPreview(): Promise<void> {
        await Promise.all([
            ...this.playerSlots.map(slot => slot.refreshHud()),
            ...this.enemySlots.map(slot => slot.refreshHud()),
        ]);
    }

    private resetUnitHoverScales(): void {
        for (const slot of this.playerSlots) slot.setHovered(false);
        for (const slot of this.enemySlots) slot.setHovered(false);
    }

    private updateSkillCardSelectionVisuals(): void {
        this.skillBar.setSelected(this.pendingAction?.slotKey ?? null);
        const pendingSkill = this.pendingAction?.skill;
        this.skillBar.setPreviewCost(pendingSkill ? this.costOf(this.playerSlot, pendingSkill) : 0);
    }

    private setSelectedEnemySlot(index: number): void {
        if (!this.enemySlots[index]?.data) return;
        this.selectedEnemyIndex = index;
        this.updateEnemyTargetMarkers();
    }

    private updateEnemyTargetMarkers(highlightAll = false): void {
        for (const slot of this.enemySlots) {
            const hasEnemy = Boolean(slot.data);
            slot.setMarkerVisible(
                hasEnemy && (highlightAll || slot.index === this.selectedEnemyIndex)
            );
        }
    }

    /** Skill có effect nhắm đúng kiểu mục tiêu địch này không ('enemy' = 1 kẻ địch, 'all_enemies' = toàn bộ). */
    private skillHasEnemyTarget(skill: SkillData | undefined, target: 'enemy' | 'all_enemies'): boolean {
        if (!skill) return false;
        return skill.effects.some(spec => {
            const def = this.gameData.effects.find(e => e.id === spec.effect_id);
            return (def ? effectTarget(spec, def) : spec.target) === target;
        });
    }

    private resolveSkillTargets(
        skill: SkillData,
        foes?: UnitSlot[],
        selected?: UnitSlot
    ): ResolvedTargetGroup {
        const resolvedTargets: Target[] = [];
        for (const spec of skill.effects) {
            const def = this.gameData.effects.find(e => e.id === spec.effect_id);
            if (def) {
                resolvedTargets.push(effectTarget(spec, def));
            } else if (spec.target) {
                resolvedTargets.push(spec.target);
            }
        }

        const activeEnemies = foes ?? this.enemySlots.filter(s => Boolean(s.data));
        const selectedEnemy =
            selected ??
            (this.enemySlots[this.selectedEnemyIndex]?.data
                ? this.enemySlots[this.selectedEnemyIndex]!
                : activeEnemies[0]);

        const hasAllEnemies = resolvedTargets.includes('all_enemies');
        const hasSingleEnemy = resolvedTargets.includes('enemy');
        const targetsAlly = resolvedTargets.some(
            t => t === 'self' || t === 'one_ally' || t === 'self_or_ally' || t === 'all_allies'
        );

        // Có cả effect đơn mục tiêu lẫn đa mục tiêu: người dùng chọn 1 kẻ địch cho effect đơn,
        // effect 'all_enemies' vẫn trúng toàn bộ (từng effect trúng đúng mục tiêu của nó).
        if (hasSingleEnemy) {
            return {
                primaryTarget: 'enemy',
                enemyTargets: hasAllEnemies ? activeEnemies : selectedEnemy ? [selectedEnemy] : [],
                targetAlly: targetsAlly,
                singleEnemy: selectedEnemy,
            };
        }

        if (hasAllEnemies) {
            return {
                primaryTarget: 'all_enemies',
                enemyTargets: activeEnemies,
                targetAlly: targetsAlly,
            };
        }

        const allyPriority: Target[] = ['all_allies', 'self_or_ally', 'one_ally', 'self'];
        const primaryAlly = allyPriority.find(t => resolvedTargets.includes(t)) ?? 'self';
        return {
            primaryTarget: primaryAlly,
            enemyTargets: [],
            targetAlly: true,
        };
    }

    private computeDamageHits(
        attacker: CharacterData,
        attackerLevel: number,
        defender: CharacterData,
        defenderLevel: number,
        skill?: SkillData,
        /** true khi ra đòn thật (có tung crit); preview trên thanh máu để false. */
        rollCrit = false,
        /** Buff/debuff đang áp lên người tấn công (Tăng DPS, Crit DMG, Xuyên thấu...). */
        attackerEffects: readonly ModifierEffect[] = [],
        /** Buff/debuff đang áp lên người bị đánh (Giảm DEF, Weakness...). */
        defenderEffects: readonly ModifierEffect[] = [],
        /** false = kẻ bị đánh không phải mục tiêu đơn đã chọn: bỏ qua các effect nhắm 1 kẻ địch ('enemy'). */
        foeIsPrimary = true,
        /** Hệ số cho effect nhắm toàn bộ kẻ địch (all_enemies): Taunt dồn cả đòn AoE vào một người nên nhân thêm. */
        aoeMultiplier = 1
    ): { amount: number; kind: 'physical' | 'magical' | 'unspecified'; crit: boolean }[] {
        const baseAtk = statsAtLevel(attacker, attackerLevel);
        const baseDef = statsAtLevel(defender, defenderLevel);
        // Chỉ số thực chiến: đã cộng/trừ buff & debuff đang có
        const atkStats = effectiveStats(baseAtk, attacker.type, attackerEffects);
        const defStats = effectiveStats(baseDef, defender.type, defenderEffects);

        // Shield Pierce (ability): bỏ qua một phần giáp, riêng cho đánh thường / chiêu
        const pierce = this.pierceOf(attacker);
        const pierceIgnore = pierce ? (skill ? pierce.skillDefIgnore : pierce.normalDefIgnore) / 100 : 0;

        const finalize = (raw: number, defense: number) =>
            finalizeDamage(raw, {
                attacker: atkStats,
                attackerElement: attacker.element,
                defenderElement: defender.element,
                attackerEffects,
                defense: defense * (1 - Math.min(1, Math.max(0, pierceIgnore))),
                defenderEffects,
                // Chỉ đòn đánh thường mới có thể chí mạng; chiêu (skill) không bao giờ crit
                rollCrit: rollCrit && !skill,
            });

        if (!skill) {
            // Loại đòn đánh thường quyết định theo chỉ số gốc để buff không làm đổi vật lý ↔ phép
            const isMagicalNormal =
                attacker.type === 'intelligence' && baseAtk.magical_atk > baseAtk.atk;
            const defense = isMagicalNormal ? defStats.magical_def : defStats.physical_def;
            const { amount, crit } = finalize(atkStats.dps, defense);
            return [{ amount, kind: isMagicalNormal ? 'magical' : 'physical', crit }];
        }

        const hits: { amount: number; kind: 'physical' | 'magical' | 'unspecified'; crit: boolean }[] = [];
        for (const spec of skill.effects) {
            const def = this.gameData.effects.find(e => e.id === spec.effect_id);
            if (!def || def.kind !== 'damage') continue;

            const effTarget = effectTarget(spec, def);
            if (effTarget !== 'enemy' && effTarget !== 'all_enemies') continue;
            if (effTarget === 'enemy' && !foeIsPrimary) continue;

            // Sát thương theo lượt không đánh ngay mà tick ở đầu lượt của người mang hiệu ứng
            if (def.periodic && (spec.turns ?? def.turns) > 0) continue;

            const raw =
                new Effect(def).resolve(spec, atkStats) * (effTarget === 'all_enemies' ? aoeMultiplier : 1);
            const damageKind = def.damageType ?? 'unspecified';
            const defense =
                damageKind === 'physical'
                    ? defStats.physical_def
                    : damageKind === 'magical'
                        ? defStats.magical_def
                        : (defStats.physical_def + defStats.magical_def) * 0.25;

            // Mỗi hit tung crit riêng
            const { amount, crit } = finalize(raw, defense);
            hits.push({ amount, kind: damageKind, crit });
        }

        return hits;
    }

    private computeAllySupportEffects(
        caster: CharacterData,
        casterLevel: number,
        skill: SkillData,
        /** Buff/debuff đang áp lên người dùng skill. */
        casterEffects: readonly ModifierEffect[] = []
    ): { healAmount: number; shieldAmount: number } {
        const casterStats = effectiveStats(statsAtLevel(caster, casterLevel), caster.type, casterEffects);
        let healAmount = 0;
        let shieldAmount = 0;

        for (const spec of skill.effects) {
            const def = this.gameData.effects.find(e => e.id === spec.effect_id);
            if (!def) continue;

            const effTarget = effectTarget(spec, def);
            const isAllyTarget =
                effTarget === 'self' ||
                effTarget === 'one_ally' ||
                effTarget === 'self_or_ally' ||
                effTarget === 'all_allies';
            if (!isAllyTarget) continue;

            const resolvedValue = Math.max(1, Math.round(new Effect(def).resolve(spec, casterStats)));
            if (def.kind === 'heal') {
                const turns = Math.round(spec.turns ?? def.turns ?? 0);
                if (!(def.periodic && turns >= 1)) healAmount += resolvedValue;
            } else if (def.kind === 'shield') {
                shieldAmount += resolvedValue;
            }
        }

        return { healAmount, shieldAmount };
    }

    private collectAppliedEffectNames(
        skill: SkillData,
        scope: 'enemy' | 'ally',
        /** false = bỏ qua effect nhắm 1 kẻ địch (kẻ địch này không phải mục tiêu đơn đã chọn). */
        foeIsPrimary = true
    ): string[] {
        const names: string[] = [];
        for (const spec of skill.effects) {
            const def = this.gameData.effects.find(e => e.id === spec.effect_id);
            if (!def) continue;

            if (def.kind === 'damage' || def.kind === 'heal' || def.kind === 'shield') {
                continue;
            }

            const effTarget = effectTarget(spec, def);
            const isEnemyTarget = effTarget === 'enemy' || effTarget === 'all_enemies';
            if (scope === 'enemy' && effTarget === 'enemy' && !foeIsPrimary) continue;

            if (scope === 'enemy' && isEnemyTarget) {
                names.push(def.name);
            } else if (scope === 'ally' && !isEnemyTarget) {
                names.push(def.name);
            }
        }
        return names;
    }

    /**
     * Các hiệu ứng của skill kéo dài hơn 1 lượt, áp lên kẻ địch hoặc phe ta
     * (hiện thành icon khung xanh / đỏ / tím dưới thanh máu).
     */
    private collectActiveEffects(
        skill: SkillData,
        scope: 'enemy' | 'ally',
        caster?: Combatant,
        /** false = bỏ qua effect nhắm 1 kẻ địch (kẻ địch này không phải mục tiêu đơn đã chọn). */
        foeIsPrimary = true,
        /** Hệ số cho sát thương theo lượt của effect all_enemies khi Taunt dồn AoE vào một người. */
        aoeMultiplier = 1
    ): ActiveEffect[] {
        const result: ActiveEffect[] = [];
        const casterStats = caster
            ? effectiveStats(statsAtLevel(caster.data, caster.level), caster.data.type, caster.slot.modifiers)
            : undefined;
        for (const spec of skill.effects) {
            const def = this.gameData.effects.find(e => e.id === spec.effect_id);
            const active = buildActiveEffect(spec, def);
            if (!def || !active) continue;

            const target = effectTarget(spec, def);
            const onEnemy = target === 'enemy' || target === 'all_enemies';
            if (scope === 'enemy' && target === 'enemy' && !foeIsPrimary) continue;
            if ((scope === 'enemy') === onEnemy) {
                if (
                    caster &&
                    casterStats &&
                    def.periodic &&
                    (def.kind === 'damage' || def.kind === 'heal' || def.kind === 'mineral_restore')
                ) {
                    // Chốt giá trị theo lượt tại thời điểm áp, kích hoạt ở đầu lượt người mang hiệu ứng
                    active.periodic = {
                        raw:
                            new Effect(def).resolve(spec, casterStats) *
                            (def.kind === 'damage' && target === 'all_enemies' ? aoeMultiplier : 1),
                        element: caster.data.element,
                        damageKind: def.damageType ?? 'unspecified',
                    };
                }
                result.push(active);
            }
        }
        return result;
    }

    /**
     * Hiệu ứng chỉ giảm khi ĐẾN LƯỢT của chính đơn vị đang mang nó (hoặc đơn vị đó mất lượt).
     * Hiệu ứng 1 lượt hiện ngay khi được áp và biến mất khi đơn vị đó đến lượt.
     */

    /**
     * Đến lượt một kẻ địch: trừ lượt hiệu ứng trên chính nó.
     * Trả về true nếu nó đang bị choáng, tức là mất lượt này.
     */
    private startEnemyTurn(slot: UnitSlot): boolean {
        const stunned = slot.activeEffects.some(e => e.def.control === 'stun');
        slot.tickEffects();
        return stunned;
    }

    private spawnFloatingPopup(
        worldX: number,
        worldY: number,
        spec: FloatingPopupSpec,
        stackIndex = 0
    ): void {
        const label = new Text({
            text: spec.text,
            style: {
                fontFamily: 'LineBold, sans-serif',
                fontSize: 34,
                fill: spec.color,
                stroke: { color: 0x090b10, width: 6 },
                dropShadow: {
                    color: 0x000000,
                    blur: 4,
                    distance: 2,
                    alpha: 0.85,
                },
            },
        });
        label.anchor.set(0.5);
        label.position.set(
            worldX + (stackIndex % 2 === 0 ? -14 : 14),
            worldY - stackIndex * 36
        );
        label.scale.set(0.65);
        this.fxLayer.addChild(label);

        const startY = label.y;
        const durationMs = 1000;
        let elapsed = 0;

        const step = (ticker: Ticker): void => {
            if (this.destroyed) {
                this.ticker.remove(step);
                label.destroy();
                return;
            }
            elapsed += ticker.deltaMS;
            const t = Math.min(1, elapsed / durationMs);

            const popScale = t < 0.2 ? 0.65 + (t / 0.2) * 0.5 : 1.15 - (t - 0.2) * 0.15;
            label.scale.set(popScale);
            label.y = startY - t * 88;
            label.alpha = t < 0.65 ? 1 : 1 - (t - 0.65) / 0.35;

            if (t >= 1) {
                this.ticker.remove(step);
                label.destroy();
            }
        };
        this.ticker.add(step);
    }

    private async executeEnemyTestAttack(): Promise<void> {
        if (this.isActionBusy || !this.currentPlayerEntry) return;
        const attackerSlot =
            this.enemySlots[this.selectedEnemyIndex]?.data
                ? this.enemySlots[this.selectedEnemyIndex]!
                : this.enemySlots.find(s => Boolean(s.data));

        if (!attackerSlot || !attackerSlot.data || !attackerSlot.samChar) return;

        this.isActionBusy = true;
        // Đến lượt kẻ địch này: sát thương / hồi máu / hồi mineral theo lượt kích hoạt trước khi hành động
        const attackerCombatant = this.combatantOfSlot(attackerSlot);
        if (attackerCombatant) await this.applyPeriodicEffects(attackerCombatant);
        if (this.startEnemyTurn(attackerSlot)) {
            // Bị choáng: mất lượt, hiệu ứng đã được trừ lượt ở trên
            this.spawnFloatingPopup(
                attackerSlot.popupX,
                attackerSlot.popupY,
                { text: 'Mất lượt!', color: EFFECT_NAME_COLOR }
            );
            await this.delay(700);
            this.isActionBusy = false;
            return;
        }
        attackerSlot.raise();

        try {
            const enemyData = attackerSlot.data;
            const entry = this.currentPlayerEntry;
            // Taunt: đòn của địch dồn vào người đang mang Taunt thay vì nhân vật đang chọn
            const player = this.tauntHolder(this.playerSlots) ?? this.playerSlot;
            const hitSpecs = this.computeDamageHits(
                enemyData,
                attackerSlot.level,
                player.data ?? entry.data,
                player.level,
                undefined,
                true,
                attackerSlot.modifiers,
                player.modifiers
            );

            const hitTask = this.delay(
                attackerSlot.samChar ? this.actionHitDelayMs(attackerSlot.samChar, 'attack') : 180
            ).then(async () => {
                if (this.destroyed || !this.currentPlayerEntry) return;
                if (player.samChar) {
                    this.playCharacterAction(player.samChar, 'hit');
                }

                let totalDamage = 0;
                let enemyPopupIdx = 0;
                const playerShield = { left: player.shield };
                hitSpecs.forEach(dmg => {
                    totalDamage += dmg.amount;
                    const color =
                        dmg.kind === 'physical'
                            ? DAMAGE_COLOR_PHYSICAL
                            : dmg.kind === 'magical'
                                ? DAMAGE_COLOR_MAGICAL
                                : DAMAGE_COLOR_TRUE;
                    enemyPopupIdx = this.spawnDamagePopups(player, dmg.amount, color, playerShield, enemyPopupIdx);
                    if (dmg.crit) {
                        this.spawnFloatingPopup(
                            player.popupX,
                            player.popupY,
                            { text: 'Critical!', color: CRITICAL_COLOR },
                            enemyPopupIdx++
                        );
                    }
                });

                totalDamage -= player.absorbShield(totalDamage);
                if (totalDamage > 0) {
                    player.currentHp = Math.max(
                        Math.round(player.maxHp * 0.15),
                        player.currentHp - totalDamage
                    );
                }

                await player.refreshHud();
            });

            await new Promise<void>(resolve => {
                if (!attackerSlot.samChar) {
                    resolve();
                    return;
                }
                const played = this.playCharacterAction(attackerSlot.samChar, 'attack', resolve);
                if (!played) resolve();
            });

            await hitTask;
        } finally {
            attackerSlot.lower();
            this.isActionBusy = false;
        }
    }

    // ── Đội hình, lượt & hồi chiêu ────────────────────────────────────────

    private combatantAt(side: Side, idx: number): Combatant | undefined {
        const slot = (side === 'player' ? this.playerSlots : this.enemySlots)[idx];
        if (!slot?.data) return undefined;
        return { side, idx, slot, data: slot.data, level: slot.level };
    }

    private allCombatants(): Combatant[] {
        const list: Combatant[] = [];
        for (const side of ['player', 'enemy'] as const) {
            const slots = side === 'player' ? this.playerSlots : this.enemySlots;
            slots.forEach((_, idx) => {
                const c = this.combatantAt(side, idx);
                if (c && c.slot.currentHp > 0) list.push(c);
            });
        }
        return list;
    }

    /** Các ô còn người sống của một phe. */
    private liveSlots(side: Side): UnitSlot[] {
        return (side === 'player' ? this.playerSlots : this.enemySlots).filter(
            s => Boolean(s.data) && s.currentHp > 0
        );
    }

    private cdMap(c: Combatant): Map<string, number> {
        if (c.side === 'player') return this.slotCooldowns[c.idx]!;
        return (this.enemyCooldowns[c.idx] ??= new Map());
    }

    /** Bắt đầu lượt: trừ lượt hiệu ứng đang mang và hồi chiêu. Trả về trạng thái khống chế. */
    private beginTurn(c: Combatant, tick = true): { skip: boolean; silenced: boolean; charmed: boolean } {
        const fx = c.slot.activeEffects;
        const skip = fx.some(e => e.def.control === 'stun');
        const charmed = !skip && fx.some(e => e.def.control === 'charm'); // Mê hoặc: vẫn ra đòn nhưng đánh đồng minh
        const silenced = fx.some(e => e.def.control === 'silence');
        if (!tick) return { skip, silenced, charmed }; // lượt thêm: không trừ lượt hiệu ứng/hồi chiêu lần nữa
        c.slot.tickEffects();
        // Trong trận AI, hồi chiêu giảm ở cuối lượt (xem tickCooldownsEndOfTurn) để CD n = chờ đủ n lượt
        if (this.simOn) return { skip, silenced, charmed };

        const map = this.cdMap(c);
        const isActive = c.side === 'player' && c.idx === this.activeIdx;
        for (const [key, left] of map) {
            if (left <= 0) continue;
            map.set(key, left - 1);
            if (isActive) this.skillBar.setCooldown(key, left - 1);
        }
        this.refreshEnemyCooldownIcons();
        return { skip, silenced, charmed };
    }

    /** Đặt hồi chiêu cho skill vừa dùng. */
    private startCooldown(c: Combatant, slotKey: string, skill: SkillData): void {
        const turns = Math.max(0, Math.round(skill.cooldown ?? 0));
        this.cdMap(c).set(slotKey, turns);
        if (c.side === 'player' && c.idx === this.activeIdx) this.skillBar.setCooldown(slotKey, turns);
        if (c.side === 'enemy') this.refreshEnemyCooldownIcons();
    }

    /** Cập nhật icon skill đang hồi (góc phải dưới chân) cho từng kẻ địch. */
    private refreshEnemyCooldownIcons(): void {
        this.enemySlots.forEach((slot, idx) => {
            const c = this.combatantAt('enemy', idx);
            if (!c) {
                slot.setCooldownIcons([]);
                return;
            }
            const map = this.cdMap(c);
            // Hiện cả hai skill: sẵn sàng = sáng, đang hồi = mờ + số lượt còn lại
            const items = this.combatantSkills(c).map(({ key, skill }) => ({
                icon: skill.asset || undefined,
                label: skill.name,
                left: map.get(key) ?? 0,
                total: Math.max(0, Math.round(skill.cooldown ?? 0)),
            }));
            slot.setCooldownIcons(items);
        });
    }

    private combatantSkills(c: Combatant): { key: 'skill1' | 'skill2'; skill: SkillData }[] {
        return c.data.skill
            .map(id => this.gameData.skills.find(s => s.id === id))
            .filter((s): s is SkillData => s !== undefined)
            .map(s => new Skill(s).atLevel(c.level))
            .slice(0, 2)
            .map((skill, i) => ({ key: i === 0 ? ('skill1' as const) : ('skill2' as const), skill }));
    }

    /** Skill có cần chọn đồng minh không: none = tự thân/toàn đội, any = tự thân hoặc đồng minh, other = đồng minh khác. */
    private allyPickMode(skill?: SkillData): 'none' | 'any' | 'other' {
        let mode: 'none' | 'any' | 'other' = 'none';
        for (const spec of skill?.effects ?? []) {
            const def = this.gameData.effects.find(e => e.id === spec.effect_id);
            if (!def) continue;
            const t = effectTarget(spec, def);
            if (t === 'self_or_ally') return 'any';
            if (t === 'one_ally') mode = 'other';
        }
        return mode;
    }

    private isAllySelectable(i: number, pending: PendingSkillSelection): boolean {
        const slot = this.playerSlots[i];
        if (!pending.canTargetAlly || !slot?.data) return false;
        if (pending.allyPick === 'none') return i === this.activeIdx;
        return !(pending.allyPick === 'other' && i === this.activeIdx);
    }

    private resolveAllyTargets(c: Combatant, target: Target, chosen?: UnitSlot, charmed = false): UnitSlot[] {
        // Bị Mê hoặc: coi phe đối diện là đồng minh (buff / hồi máu của skill rơi vào họ)
        const allies = this.liveSlots(charmed ? (c.side === 'player' ? 'enemy' : 'player') : c.side);
        const pick = chosen && allies.includes(chosen) ? chosen : undefined;
        switch (target) {
            case 'all_allies':
                return allies;
            case 'one_ally':
                return [pick && pick !== c.slot ? pick : allies.find(s => s !== c.slot) ?? c.slot];
            case 'self_or_ally':
                return [pick ?? c.slot];
            default:
                return [c.slot];
        }
    }

    /** Các effect của skill đánh vào phe mình, kèm danh sách ô nhận. */
    private allySpecTargets(
        c: Combatant,
        skill: SkillData,
        chosen?: UnitSlot,
        charmed = false
    ): { spec: EffectSpec; def: EffectDefinition; targets: UnitSlot[] }[] {
        const out: { spec: EffectSpec; def: EffectDefinition; targets: UnitSlot[] }[] = [];
        for (const spec of skill.effects) {
            const def = this.gameData.effects.find(e => e.id === spec.effect_id);
            if (!def) continue;
            const t = effectTarget(spec, def);
            if (t === 'enemy' || t === 'all_enemies') continue;
            out.push({ spec, def, targets: this.resolveAllyTargets(c, t, chosen, charmed) });
        }
        return out;
    }

    private refreshActiveMarker(): void {
        this.playerSlots.forEach((slot, i) =>
            slot.setMarkerVisible(
                (!this.simOn || this.awaitingPlayer) &&
                    !this.pendingAction &&
                    i === this.activeIdx &&
                    Boolean(slot.data)
            )
        );
    }

    private refreshCardFrames(): void {
        for (const [key, card] of this.cardContainers) {
            const frame = card.getChildByLabel('frame') as Graphics | null;
            if (frame) this.drawCardFrame(frame, 170, 180, this.slotEntries.some(e => e?.key === key));
        }
    }

    private showBanner(text: string): void {
        this.skillPromptText.text = text;
        this.skillPromptBanner.visible = true;
    }

    /** Đẩy mineral hiện tại của hai phe lên thanh mineral (phe ta ở dock, phe địch ở góc trên phải). */
    private syncMinerals(): void {
        const p = this.minerals.player;
        const e = this.minerals.enemy;
        this.skillBar.setMinerals(p.amount, p.max, MINERAL_REGEN_PER_TURN);
        this.enemyMineralBar?.setState(e.amount, e.max, MINERAL_REGEN_PER_TURN);
    }

    /** Vào trận thì ẩn mọi nút tùy biến (đổi địch, hồi phục, simulator, đổi nhân vật...), hết trận hiện lại. */
    private refreshBattleChrome(): void {
        const hide = this.simOn;
        for (const control of this.customizeControls) control.visible = !hide;
        if (hide) {
            this.settingsPanel.visible = false;
            if (this.toggleRosterLabel) this.setRosterOpen(false);
        }
    }

    private updateSimLabel(): void {
        this.refreshBattleChrome();
        if (!this.aiBtnLabel) return;
        this.aiBtnLabel.text = this.simOn ? (this.simStop ? 'AI: đang dừng…' : 'AI Địch: BẬT ■') : 'AI Địch: TẮT';
    }

    private updateLevelLabels(): void {
        const text = (v: number | null): string => (v === null ? 'Gốc' : `Lv ${v}`);
        this.settingsPanel.setEnemyLevelText(text(this.enemyLevelOverride));
        this.settingsPanel.setAllyLevelText(text(this.allyLevelOverride));
    }

    /** Level thực dùng cho nhân vật phe ta (có thể bị tăng tạm thời). */
    private levelOf(entry: RosterEntry): number {
        return this.allyLevelOverride ?? entry.level;
    }

    // ── Level kẻ địch ─────────────────────────────────────────────────────

    private async adjustEnemyLevel(delta: number): Promise<void> {
        if (this.isActionBusy || this.simOn) return;
        const current = this.enemyLevelOverride ?? this.enemyDeploy.find(Boolean)?.level ?? 1;
        this.enemyLevelOverride = Math.min(MAX_UNIT_LEVEL, Math.max(1, current + delta));
        await this.applyEnemyLevel();
    }

    private async resetEnemyLevel(): Promise<void> {
        if (this.isActionBusy || this.simOn) return;
        this.enemyLevelOverride = null;
        await this.applyEnemyLevel();
    }

    private async applyEnemyLevel(): Promise<void> {
        this.cancelPendingAction();
        if (this.sidebar.isInspecting('enemy:')) this.hideInfoPanel();
        this.enemyDeploy = this.enemyDeploy.map(
            d => d && { data: d.data, level: this.enemyLevelOverride ?? d.data.level }
        );
        await Promise.all(
            this.enemySlots.map(async (slot, i) => {
                const d = this.enemyDeploy[i];
                if (d) await slot.setUnit(d.data, d.level);
            })
        );
        this.updateLevelLabels();
        this.refreshTurnBar();
    }

    private async adjustAllyLevel(delta: number | null): Promise<void> {
        if (this.isActionBusy || this.simOn) return;
        if (delta === null) {
            this.allyLevelOverride = null;
        } else {
            const current = this.allyLevelOverride ?? this.currentPlayerEntry?.level ?? 1;
            this.allyLevelOverride = Math.min(MAX_UNIT_LEVEL, Math.max(1, current + delta));
        }
        this.cancelPendingAction();
        if (this.sidebar.isInspecting('player:')) this.hideInfoPanel();
        this.updateLevelLabels();

        const tasks: Promise<void>[] = [];
        this.slotEntries.forEach((e, i) => {
            if (e) tasks.push(this.playerSlots[i]!.setUnit(e.data, this.levelOf(e)));
        });
        await Promise.all(tasks);
        const entry = this.currentPlayerEntry;
        if (entry) await this.renderCharacterSkills(entry.data, this.levelOf(entry));
        this.refreshTurnBar();
    }

    // ── Chọn ô phe ta ─────────────────────────────────────────────────────

    private async setActiveSlot(i: number): Promise<void> {
        this.activeIdx = i;
        this.clearPendingStateOnly();
        this.refreshCardFrames();
        this.refreshActiveMarker();
        const entry = this.slotEntries[i];
        if (entry) {
            await this.renderCharacterSkills(entry.data, this.levelOf(entry));
        } else {
            ++this.skillBarRevision;
            await this.skillBar.setSlots([]);
        }
    }

    private async deployInitialTeam(): Promise<void> {
        const team = this.entries.slice(0, PLAYER_SLOT_COUNT);
        team.forEach((e, i) => (this.slotEntries[i] = e));
        this.activeIdx = 0;
        this.refreshCardFrames();
        this.refreshActiveMarker();
        const first = team[0];
        await Promise.all([
            ...team.map((e, i) => this.playerSlots[i]!.setUnit(e.data, this.levelOf(e))),
            first ? this.renderCharacterSkills(first.data, this.levelOf(first)) : Promise.resolve(),
        ]);
        this.refreshTurnBar();
    }

    /** Đưa cả hai phe về đầy máu, xoá hiệu ứng và hồi chiêu. */
    private async restoreAll(): Promise<void> {
        this.minerals.player.reset();
        this.minerals.enemy.reset();
        this.syncMinerals();
        this.firstTurnImmune.clear();
        this.abilityCd.clear();
        this.abilityUses.clear();
        this.berserkState.clear();
        this.slotCooldowns.forEach(m => m.clear());
        this.enemyCooldowns.forEach(m => m.clear());
        const tasks: Promise<void>[] = [];
        this.slotEntries.forEach((e, i) => {
            if (e) tasks.push(this.playerSlots[i]!.setUnit(e.data, this.levelOf(e)));
        });
        this.enemyDeploy.forEach((d, i) => {
            if (d) tasks.push(this.enemySlots[i]!.setUnit(d.data, d.level));
        });
        await Promise.all(tasks);
        const entry = this.currentPlayerEntry;
        if (entry) await this.renderCharacterSkills(entry.data, this.levelOf(entry));
        this.refreshActiveMarker();
        this.updateEnemyTargetMarkers(false);
        this.refreshTurnBar();
        this.refreshEnemyCooldownIcons();
    }

    // ── Hành động chiến đấu (dùng chung cho cả hai phe) ───────────────────

    private async executeCombatAction(
        action: CharacterAnimationAction,
        skill?: SkillData
    ): Promise<void> {
        const c = this.combatantAt('player', this.activeIdx);
        if (this.isActionBusy || !c || !c.slot.samChar) return;
        if (this.simOn && !this.awaitingPlayer) return; // chưa đến lượt người chơi
        if (skill && this.costOf(c.slot, skill) > this.minerals.player.amount) {
            this.skillBar.minerals.deny(); // thiếu mineral: không tung chiêu
            return;
        }
        const foe = this.enemySlots[this.selectedEnemyIndex];
        const ally = this.allyTargetIdx !== null ? this.playerSlots[this.allyTargetIdx] : undefined;
        this.allyTargetIdx = null;

        this.isActionBusy = true;
        try {
            // Trong trận AI, đầu lượt (hiệu ứng, hồi chiêu) đã được xử lý khi vòng lặp chuyển lượt
            if (!this.simOn) {
                // Chế độ tập: mỗi hành động là một lượt của nhân vật nên hiệu ứng theo lượt kích hoạt ở đây
                await this.applyPeriodicEffects(c);
                this.beginTurn(c);
            }
            await this.performAction(c, action, skill, { foe: foe?.data ? foe : undefined, ally });
        } finally {
            if (this.simOn) {
                this.playerTurnDone?.();
            } else {
                // Chế độ tập: mỗi hành động tính như một lượt nên mineral hồi theo lượt
                this.minerals.pool('player').restore(MINERAL_REGEN_PER_TURN);
                this.syncMinerals();
                this.isActionBusy = false;
            }
        }
    }

    private async performAction(
        c: Combatant,
        action: CharacterAnimationAction,
        skill: SkillData | undefined,
        choice: ActionChoice,
        /** true = không tốn mineral (vd. Last Attack bỏ qua chi phí). */
        ignoreCost = false
    ): Promise<void> {
        const actor = c.slot;
        if (!actor.samChar) return;
        const charmed = Boolean(choice.charmed);
        // Bị Mê hoặc thì "kẻ địch" của đòn đánh chính là đồng đội của mình
        const foeSide: Side = charmed ? c.side : c.side === 'player' ? 'enemy' : 'player';
        const pool = this.minerals.pool(c.side);
        if (skill && (action === 'skill1' || action === 'skill2')) {
            if (!ignoreCost) {
                const cost = this.costOf(c.slot, skill);
                if (cost > pool.amount) return; // không đủ mineral thì không tung được
                pool.spend(cost);
            }
            this.startCooldown(c, action, skill);
        } else if (!skill && !charmed) {
            pool.restore(NORMAL_ATTACK_MINERAL); // đánh thường hồi mineral
        }
        this.syncMinerals();
        // Extra Turn: xếp lượt thêm ngay khi tung chiêu (trước mọi hoạt ảnh) để không bị mất
        if (skill) this.grantExtraTurns(c, skill, choice.ally, charmed);

        // Xóa preview trên thanh máu trước khi thực thi chiêu
        await this.refreshAllHudsWithoutPreview();

        // Đưa layer người tấn công lên trên cùng trong suốt quá trình ra chiêu
        actor.raise();

        try {
            if (!charmed) await this.fireTrigger(c, 'before_attack');
            if (this.destroyed || !actor.data) return;
            const foes = this.liveSlots(foeSide).filter(f => !charmed || f !== actor);
            // Taunt: mọi đòn (đơn mục tiêu lẫn AoE) và hiệu ứng đi kèm đều dồn vào người mang Taunt
            const taunter = this.tauntHolder(foes);
            const selectedFoe = taunter ?? (choice.foe && foes.includes(choice.foe) ? choice.foe : foes[0]);
            let targetInfo: ResolvedTargetGroup = skill
                ? this.resolveSkillTargets(skill, foes, selectedFoe)
                : {
                    primaryTarget: 'enemy',
                    enemyTargets: selectedFoe ? [selectedFoe] : [],
                    targetAlly: false,
                };
            if (taunter && targetInfo.enemyTargets.length > 0) {
                targetInfo = { ...targetInfo, enemyTargets: [taunter] };
                if (targetInfo.singleEnemy) targetInfo.singleEnemy = taunter;
            }
            const aoeMult = taunter && targetInfo.enemyTargets.length > 0 ? this.tauntAoeMultiplier(taunter) : 1;
            const allyTargets = skill && targetInfo.targetAlly
                ? [...new Set(this.allySpecTargets(c, skill, choice.ally, charmed).flatMap(t => t.targets))]
                : [];

            if (c.side === 'player' && !charmed && !(this.simOn && this.autoPlayer)) {
                actor.setMarkerVisible(targetInfo.targetAlly);
                if (targetInfo.primaryTarget === 'all_enemies' || targetInfo.enemyTargets.length > 1) {
                    this.updateEnemyTargetMarkers(true);
                } else if (targetInfo.enemyTargets.length > 0) {
                    this.updateEnemyTargetMarkers(false);
                }
            }

            const shouldMove = skill
                ? Boolean(skill.moveToTarget)
                : Boolean(c.data.attackMoveToTarget);

            const primaryFoe = targetInfo.singleEnemy ?? targetInfo.enemyTargets[0];
            let didMove = false;

            if (shouldMove && primaryFoe) {
                // Phe ta đứng bên trái mục tiêu, phe địch đứng bên phải
                const side = c.side === 'player' ? -165 : 165;
                const meleeX =
                    targetInfo.primaryTarget === 'all_enemies' ? ARENA_CENTER.x : primaryFoe.anchor.x + side;
                const meleeY =
                    targetInfo.primaryTarget === 'all_enemies' ? ARENA_CENTER.y : primaryFoe.anchor.y;

                this.playLoopingWalk(actor.samChar);
                await this.tweenPosition(actor.anchor, meleeX, meleeY, 260);
                if (this.destroyed || !actor.samChar) return;
                didMove = true;
            }

            // Đòn trúng (hoạt ảnh bị đánh, số damage, trừ máu) xảy ra khi hoạt ảnh tấn công chạy được một nửa
            const hitDelayMs = this.actionHitDelayMs(actor.samChar, action);

            const effectTasks: Promise<void>[] = [];
            if (skill) {
                effectTasks.push(this.playSkillExtraAnimations(skill, targetInfo, allyTargets));
            }

            // 1. Sát thương và hiệu ứng lên kẻ địch
            if (targetInfo.enemyTargets.length > 0) {
                effectTasks.push(
                    this.delay(hitDelayMs).then(async () => {
                        if (this.destroyed) return;
                        for (const foeSlot of targetInfo.enemyTargets) {
                            if (!foeSlot.data || foeSlot.currentHp <= 0) continue;

                            if (foeSlot.samChar) {
                                this.playCharacterAction(foeSlot.samChar, 'hit');
                            }

                            // Effect đơn mục tiêu chỉ trúng kẻ địch đã chọn; effect đa mục tiêu trúng tất cả
                            const isPrimary = !targetInfo.singleEnemy || foeSlot === targetInfo.singleEnemy;
                            const enemyEffectNames = skill
                                ? this.collectAppliedEffectNames(skill, 'enemy', isPrimary)
                                : [];
                            const enemyActiveEffects = skill
                                ? this.collectActiveEffects(skill, 'enemy', c, isPrimary, aoeMult)
                                : [];

                            const immune = this.simOn && this.isImmune(foeSlot, c);
                            const damageSpecs = immune
                                ? []
                                : this.computeDamageHits(
                                    c.data,
                                    c.level,
                                    foeSlot.data,
                                    foeSlot.level,
                                    skill,
                                    true,
                                    actor.modifiers,
                                    foeSlot.modifiers,
                                    isPrimary,
                                    aoeMult
                                );

                            let popupIdx = 0;
                            if (immune) {
                                this.spawnFloatingPopup(
                                    foeSlot.popupX,
                                    foeSlot.popupY,
                                    { text: 'Miễn sát thương', color: 0xffffff },
                                    popupIdx++
                                );
                            }
                            let totalDamage = 0;
                            // Số hiện ra đã trừ Bảo hộ; phần khiên đỡ hiện màu xanh biển, phần trừ vào HP hiện theo loại sát thương
                            const pierceInfo = this.pierceOf(c.data);
                            const dmgFactor = this.simOn ? this.guardFactor(foeSlot, Boolean(pierceInfo)) : 1;
                            const shieldTrack = {
                                left:
                                    (this.simOn || foeSide === 'player') && !pierceInfo?.bypassShield
                                        ? foeSlot.shield
                                        : 0,
                            };
                            for (const dmg of damageSpecs) {
                                totalDamage += dmg.amount;
                                const color =
                                    dmg.kind === 'physical'
                                        ? DAMAGE_COLOR_PHYSICAL
                                        : dmg.kind === 'magical'
                                            ? DAMAGE_COLOR_MAGICAL
                                            : DAMAGE_COLOR_TRUE;
                                popupIdx = this.spawnDamagePopups(
                                    foeSlot,
                                    Math.max(1, Math.round(dmg.amount * dmgFactor)),
                                    color,
                                    shieldTrack,
                                    popupIdx
                                );
                                if (dmg.crit) {
                                    this.spawnFloatingPopup(
                                        foeSlot.popupX,
                                        foeSlot.popupY,
                                        { text: 'Critical!', color: CRITICAL_COLOR },
                                        popupIdx++
                                    );
                                }
                            }

                            // Khắc hệ: báo khi đòn có lợi / bất lợi về hệ
                            const elemMult = elementMultiplier(c.data.element, foeSlot.data.element);
                            if (damageSpecs.length > 0 && elemMult !== 1) {
                                this.spawnFloatingPopup(
                                    foeSlot.popupX,
                                    foeSlot.popupY,
                                    elemMult > 1
                                        ? { text: 'Khắc hệ!', color: 0xffd94a }
                                        : { text: 'Bị kháng hệ', color: 0xb8c0cc },
                                    popupIdx++
                                );
                            }

                            for (const effectName of enemyEffectNames) {
                                this.spawnFloatingPopup(
                                    foeSlot.popupX,
                                    foeSlot.popupY,
                                    { text: effectName, color: EFFECT_NAME_COLOR },
                                    popupIdx++
                                );
                            }

                            this.addEffectsResisting(foeSlot, enemyActiveEffects);

                            if (totalDamage > 0) {
                                const { hpLost } = await this.dealDamage(foeSlot, totalDamage, foeSide, c);
                                if (hpLost > 0) await this.onDamageDealt(c, hpLost);
                            }
                        }
                    })
                );
            }

            // 2. Hồi máu, khiên và hiệu ứng lên phe mình (từng mục tiêu riêng)
            if (skill) {
                const casterStats = effectiveStats(
                    statsAtLevel(c.data, c.level),
                    c.data.type,
                    actor.modifiers
                );
                const perTarget = new Map<
                    UnitSlot,
                    { heal: number; shield: number; names: string[]; effects: ActiveEffect[] }
                >();
                let instantMineral = 0;
                const cleanseTargets = new Set<UnitSlot>();
                for (const { spec, def, targets } of this.allySpecTargets(c, skill, choice.ally, charmed)) {
                    // Hồi mineral ngay: cộng thẳng vào kho mineral của phe người dùng
                    if (def.kind === 'mineral_restore' && !def.periodic) {
                        instantMineral += Math.max(0, Math.round(new Effect(def).resolve(spec, casterStats)));
                        continue;
                    }
                    // Hóa giải khống chế: gỡ ngay mọi khống chế trên mục tiêu
                    if (def.kind === 'cleanse_control') {
                        for (const t of targets) cleanseTargets.add(t);
                        continue;
                    }
                    const active = buildActiveEffect(spec, def);
                    if (
                        active &&
                        def.periodic &&
                        (def.kind === 'damage' || def.kind === 'heal' || def.kind === 'mineral_restore')
                    ) {
                        active.periodic = {
                            raw: new Effect(def).resolve(spec, casterStats),
                            element: c.data.element,
                            damageKind: def.damageType ?? 'unspecified',
                        };
                    }
                    for (const t of targets) {
                        // Phá khiên: mục tiêu không thể nhận khiên mới
                        if (def.kind === 'shield' && this.isShieldBroken(t)) {
                            effectTasks.push(
                                this.delay(hitDelayMs).then(() => {
                                    if (t.data) this.popup(t, 'Bị phá khiên', 0xffffff, 1);
                                })
                            );
                            continue;
                        }
                        const acc = perTarget.get(t) ?? { heal: 0, shield: 0, names: [], effects: [] };
                        const value = Math.max(1, Math.round(new Effect(def).resolve(spec, casterStats)));
                        if (def.kind === 'heal') {
                            // Hồi theo lượt chỉ hồi khi đến lượt của người mang hiệu ứng
                            if (!active?.periodic) acc.heal += value;
                        } else if (def.kind === 'shield') {
                            acc.shield += value;
                        } else if (def.kind !== 'damage') {
                            acc.names.push(def.name);
                        }
                        if (active) {
                            const copy: ActiveEffect = { ...active };
                            if (def.kind === 'shield') copy.shieldLeft = value;
                            acc.effects.push(copy);
                        }
                        perTarget.set(t, acc);
                    }
                }

                if (instantMineral > 0) {
                    effectTasks.push(
                        this.delay(hitDelayMs).then(() => {
                            if (this.destroyed || !actor.data) return;
                            const got = this.minerals.pool(c.side).restore(instantMineral);
                            this.syncMinerals();
                            this.popup(actor, `+${got} Mineral`, EFFECT_NAME_COLOR, 1);
                        })
                    );
                }
                for (const t of cleanseTargets) {
                    effectTasks.push(
                        this.delay(hitDelayMs).then(() => {
                            if (this.destroyed || !t.data) return;
                            const removed = t.removeEffects(e => e.def.kind === 'control');
                            this.popup(t, removed > 0 ? 'Hóa giải khống chế' : 'Không có khống chế', EFFECT_NAME_COLOR, 1);
                        })
                    );
                }

                for (const [slot, acc] of perTarget) {
                    if (acc.heal <= 0 && acc.shield <= 0 && acc.names.length === 0 && acc.effects.length === 0) {
                        continue;
                    }
                    effectTasks.push(
                        this.delay(hitDelayMs).then(async () => {
                            if (this.destroyed || !slot.data) return;
                            let popupIdx = 0;

                            if (acc.heal > 0) {
                                slot.currentHp = Math.min(slot.maxHp, slot.currentHp + acc.heal);
                                this.spawnFloatingPopup(
                                    slot.popupX,
                                    slot.popupY,
                                    { text: `+${acc.heal.toLocaleString()} HP`, color: HEAL_COLOR },
                                    popupIdx++
                                );
                            }

                            if (acc.shield > 0) {
                                slot.shield += acc.shield;
                                this.spawnFloatingPopup(
                                    slot.popupX,
                                    slot.popupY,
                                    { text: `+${acc.shield.toLocaleString()} Khiên`, color: SHIELD_COLOR },
                                    popupIdx++
                                );
                            }

                            for (const effectName of acc.names) {
                                this.spawnFloatingPopup(
                                    slot.popupX,
                                    slot.popupY,
                                    { text: effectName, color: EFFECT_NAME_COLOR },
                                    popupIdx++
                                );
                            }

                            slot.addEffects(acc.effects);

                            if (acc.heal > 0 || acc.shield > 0) {
                                await slot.refreshHud();
                                if (acc.shield > 0) slot.flashHud(SHIELD_COLOR);
                                if (acc.heal > 0) slot.flashHud(HEAL_COLOR);
                            }
                        })
                    );
                }
            }

            await new Promise<void>(resolve => {
                const samChar = actor.samChar;
                if (!samChar) {
                    resolve();
                    return;
                }
                const played =
                    this.playCharacterAction(samChar, action, resolve) ||
                    (action === 'skill2' &&
                        this.playCharacterAction(samChar, 'skill1', resolve)) ||
                    this.playCharacterAction(samChar, 'attack', resolve);

                if (!played) resolve();
            });

            await Promise.all(effectTasks);
            if (this.destroyed || !actor.samChar) return;
            if (!skill && !charmed) await this.fireTrigger(c, 'after_normal_attack');

            if (didMove) {
                this.playLoopingWalk(actor.samChar);
                await this.tweenPosition(actor.anchor, actor.homePos.x, actor.homePos.y, 240);
                if (!this.destroyed) {
                    actor.samChar?.idle();
                }
            }
        } finally {
            actor.lower();
            if (c.side === 'player' && !(this.simOn && this.autoPlayer)) {
                this.refreshActiveMarker();
                this.updateEnemyTargetMarkers(false);
            }
        }
    }

    /**
     * Trừ máu một ô. Ngoài chế độ AI giữ hành vi sandbox cũ (địch hồi đầy máu khi hết máu,
     * phe ta không xuống dưới 15%). Trong chế độ AI đơn vị hết máu sẽ bị loại. Trả về true nếu chết.
     */
    private async applyDamage(slot: UnitSlot, total: number, side: Side): Promise<boolean> {
        return (await this.dealDamage(slot, total, side)).died;
    }

    /**
     * Trừ máu một ô (sandbox: địch hồi đầy khi hết máu, phe ta không xuống dưới 15%).
     * Trong chế độ AI: tôn trọng miễn sát thương, kích hoạt ability khi bị đánh / bị hạ gục.
     * Trả về việc đơn vị có chết không và lượng HP thực sự mất (không tính khiên).
     */
    private async dealDamage(
        slot: UnitSlot,
        total: number,
        side: Side,
        attacker?: Combatant,
        /** true = đây là sát thương phản lại: không bị phản tiếp (tránh lặp vô hạn). */
        isReflect = false
    ): Promise<{ died: boolean; hpLost: number }> {
        if (this.simOn && this.isImmune(slot, attacker)) return { died: false, hpLost: 0 };

        const pierce = attacker ? this.pierceOf(attacker.data) : null;
        if (this.simOn) total = this.applyGuard(slot, total, Boolean(pierce));

        let remaining = total;
        if ((this.simOn || side === 'player') && !pierce?.bypassShield) {
            remaining -= slot.absorbShield(remaining);
        }

        if (!this.simOn) {
            if (side === 'enemy') {
                slot.currentHp = slot.currentHp - remaining > 0 ? slot.currentHp - remaining : slot.maxHp;
            } else if (remaining > 0) {
                slot.currentHp = Math.max(Math.round(slot.maxHp * 0.15), slot.currentHp - remaining);
            }
            await slot.refreshHud();
            return { died: false, hpLost: 0 };
        }

        const before = slot.currentHp;
        slot.currentHp = Math.max(0, before - remaining);
        const hpLost = before - slot.currentHp;
        await slot.refreshHud();

        // Phản sát thương: người bị đánh trả lại một phần HP đã mất cho kẻ tấn công
        if (hpLost > 0 && attacker && !isReflect) await this.reflectDamage(slot, attacker, hpLost);

        if (slot.currentHp > 0) {
            if (hpLost > 0) await this.afterDamageTaken(slot);
            return { died: false, hpLost };
        }

        // Bị hạ gục: hồi sinh / Berserk có thể giữ lại đơn vị
        if (await this.tryOnDefeat(slot)) return { died: false, hpLost };

        this.spawnFloatingPopup(slot.popupX, slot.popupY, { text: 'KO', color: 0xffffff }, 2);
        await this.delay(450);
        const dying = this.combatantOfSlot(slot);
        if (dying) await this.runLastAttack(dying);
        this.killSlot(slot, side);
        return { died: true, hpLost };
    }

    /**
     * Hiện số sát thương: phần khiên đỡ màu xanh biển, phần trừ vào HP theo `color`.
     * `shield.left` là lượng khiên còn lại, được trừ dần qua các đòn liên tiếp. Trả về chỉ số popup kế tiếp.
     */
    private spawnDamagePopups(
        slot: UnitSlot,
        amount: number,
        color: number,
        shield: { left: number },
        idx: number
    ): number {
        const absorbed = Math.min(amount, Math.max(0, Math.floor(shield.left)));
        shield.left -= absorbed;
        const hpPart = amount - absorbed;
        if (absorbed > 0) {
            this.spawnFloatingPopup(
                slot.popupX,
                slot.popupY,
                { text: `-${absorbed.toLocaleString()}`, color: DAMAGE_COLOR_SHIELD },
                idx++
            );
        }
        if (hpPart > 0) {
            this.spawnFloatingPopup(
                slot.popupX,
                slot.popupY,
                { text: `-${hpPart.toLocaleString()}`, color },
                idx++
            );
        }
        return idx;
    }

    /** Đang dính hiệu ứng Phá khiên (shield_break): không thể tạo khiên mới. */
    private isShieldBroken(slot: UnitSlot): boolean {
        return slot.activeEffects.some(e => e.def.kind === 'shield_break');
    }

    /** Hệ số sát thương còn lại sau Bảo hộ (không làm thay đổi trạng thái). */
    private guardFactor(slot: UnitSlot, pierced: boolean): number {
        let mult = 1;
        for (const e of slot.activeEffects) {
            const info = this.guardInfo.get(e.def);
            if (!info || (pierced && info.breakOnPierce)) continue;
            mult *= 1 - Math.min(90, Math.max(0, info.reduction)) / 100;
        }
        return mult;
    }

    /**
     * Hiệu ứng Phản sát thương (damage_reflect): trả lại `percent`% HP đã mất cho kẻ tấn công.
     * Tính theo giáp của kẻ tấn công, không crit, không hút máu và không bị phản tiếp.
     */
    private async reflectDamage(holder: UnitSlot, attacker: Combatant, hpLost: number): Promise<void> {
        for (const e of holder.activeEffects) {
            if (e.def.kind !== 'damage_reflect') continue;
            const target = attacker.slot;
            if (!target.data || target.currentHp <= 0) return;

            const stats = effectiveStats(
                statsAtLevel(target.data, target.level),
                target.data.type,
                target.modifiers
            );
            const magical = e.def.damageType === 'magical';
            const defense = magical ? stats.magical_def : stats.physical_def;
            const amount = Math.max(1, Math.round(((hpLost * e.percent) / 100) * mitigation(defense)));

            this.popup(holder, 'Phản sát thương', EFFECT_NAME_COLOR, 3);
            this.spawnDamagePopups(
                target,
                amount,
                magical ? DAMAGE_COLOR_MAGICAL : DAMAGE_COLOR_PHYSICAL,
                { left: target.shield },
                3
            );
            await this.dealDamage(target, amount, attacker.side, undefined, true);
        }
    }

    private killSlot(slot: UnitSlot, side: Side): void {
        const idx = (side === 'player' ? this.playerSlots : this.enemySlots).indexOf(slot);
        if (idx >= 0) (side === 'player' ? this.slotCooldowns : this.enemyCooldowns)[idx]?.clear();
        this.firstTurnImmune.delete(slot);
        this.abilityCd.delete(slot);
        this.abilityUses.delete(slot);
        this.berserkState.delete(slot);
        slot.clearUnit();
        this.refreshTurnBar();
    }

    // ── Ability kích hoạt đầu trận ────────────────────────────────────────

    /** Các ability của đơn vị có trigger tương ứng (tra theo ID trong catalog). */
    private abilitiesOf(c: Combatant, trigger: string): AbilityData[] {
        return (c.data.ability ?? [])
            .map(id => this.gameData.abilities.find(a => a.id === id))
            .filter((a): a is AbilityData => Boolean(a) && a!.trigger === trigger);
    }

    /**
     * Kích hoạt mọi ability 'battle_start' của hai phe ngay khi vào trận (sau khi đã đầy máu,
     * trước lượt đầu tiên): khiên đầu trận, miễn sát thương đến lượt đầu, hiệu ứng khởi đầu.
     */
    private async applyBattleStartAbilities(): Promise<void> {
        let any = false;
        // Pha 0: Status Caster / effect (có thể Phá khiên) của cả hai phe; pha 1: khiên & Bảo hộ đầu trận.
        // Nhờ vậy Phá khiên luôn tới trước, bất kể phe nào đứng trước trong danh sách.
        const popupIdxOf = new Map<UnitSlot, number>();
        const isCasterRule = (kind: string): boolean => kind === 'status_caster' || kind === 'effect';
        for (const phase of [0, 1]) for (const c of this.allCombatants()) {
            const slot = c.slot;
            let popupIdx = popupIdxOf.get(slot) ?? 0;
            for (const ability of this.abilitiesOf(c, 'battle_start')) {
                for (const rule of ability.rules) {
                    if ((phase === 0) !== isCasterRule(rule.kind)) continue;
                    if (rule.kind === 'initial_shield') {
                        if (this.isShieldBroken(slot)) continue; // Phá khiên: không nhận được khiên
                        const amount = Math.max(1, Math.round((slot.maxHp * rule.maxHpPercent) / 100));
                        slot.shield += amount;
                        this.spawnFloatingPopup(
                            slot.popupX,
                            slot.popupY,
                            { text: `${ability.name}: +${amount.toLocaleString()} Khiên`, color: SHIELD_COLOR },
                            popupIdx++
                        );
                        any = true;
                    } else if (rule.kind === 'until_first_turn_immunity') {
                        if (rule.damageImmune) this.firstTurnImmune.add(slot);
                        this.spawnFloatingPopup(
                            slot.popupX,
                            slot.popupY,
                            { text: ability.name, color: EFFECT_NAME_COLOR },
                            popupIdx++
                        );
                        any = true;
                    } else if (rule.kind === 'effect') {
                        if (this.applyEffectRule(c, rule, popupIdx)) {
                            popupIdx++;
                            any = true;
                        }
                    } else if (rule.kind === 'status_caster') {
                        const names = this.applyStatusCaster(c);
                        if (names.length > 0) {
                            this.spawnFloatingPopup(
                                slot.popupX,
                                slot.popupY,
                                { text: `${ability.name}: ${names.join(', ')}`, color: EFFECT_NAME_COLOR },
                                popupIdx++
                            );
                            any = true;
                        }
                    } else if (this.applyExtraAbilityRule(c, ability, rule, popupIdx)) {
                        popupIdx++;
                        any = true;
                    }
                }
            }
            popupIdxOf.set(slot, popupIdx);
            if (phase === 1 && slot.shield > 0) {
                await slot.refreshHud();
                slot.flashHud(SHIELD_COLOR);
            }
        }
        if (any) {
            this.showBanner('Đầu trận');
            await this.delay(900);
        }
    }

    // ── Ability có điều kiện kích hoạt ───────────────────────────────────

    /** Miễn sát thương? Shield Pierce xuyên được miễn sát thương của Berserk (nếu rule cho phép). */
    private isImmune(slot: UnitSlot, attacker?: Combatant): boolean {
        if (this.firstTurnImmune.has(slot)) return true;
        const berserk = this.berserkState.get(slot);
        if (!berserk?.immune) return false;
        return !(berserk.bypassByPierce && attacker && this.pierceOf(attacker.data));
    }

    /** Người đang mang Taunt trong danh sách ô (ưu tiên ô đứng trước). */
    private tauntHolder(slots: readonly UnitSlot[]): UnitSlot | undefined {
        return slots.find(
            s => Boolean(s.data) && s.currentHp > 0 && s.activeEffects.some(e => e.def.kind === 'taunt')
        );
    }

    /** Hệ số sát thương AoE mà người mang Taunt gánh thay cả đội (mặc định 2.5 = 50% × 5). */
    private tauntAoeMultiplier(slot: UnitSlot): number {
        const e = slot.activeEffects.find(x => x.def.kind === 'taunt');
        return Math.max(1, e?.def.aoeMultiplier ?? 2.5);
    }

    private hasControlImmunity(slot: UnitSlot): boolean {
        return slot.activeEffects.some(e => e.def.kind === 'control_immunity');
    }

    private combatantOfSlot(slot: UnitSlot): Combatant | undefined {
        for (const side of ['player', 'enemy'] as const) {
            const idx = (side === 'player' ? this.playerSlots : this.enemySlots).indexOf(slot);
            if (idx >= 0) return this.combatantAt(side, idx);
        }
        return undefined;
    }

    private abilityReady(slot: UnitSlot, ability: AbilityData): boolean {
        return (this.abilityCd.get(slot)?.get(ability.id) ?? 0) <= 0;
    }

    private startAbilityCd(slot: UnitSlot, ability: AbilityData): void {
        if (ability.cooldown <= 0) return;
        const m = this.abilityCd.get(slot) ?? new Map<string, number>();
        m.set(ability.id, Math.round(ability.cooldown));
        this.abilityCd.set(slot, m);
    }

    private usesOf(slot: UnitSlot, key: string): number {
        return this.abilityUses.get(slot)?.get(key) ?? 0;
    }

    private addUse(slot: UnitSlot, key: string): void {
        const m = this.abilityUses.get(slot) ?? new Map<string, number>();
        m.set(key, (m.get(key) ?? 0) + 1);
        this.abilityUses.set(slot, m);
    }

    private popup(slot: UnitSlot, text: string, color: number, idx = 0): void {
        this.spawnFloatingPopup(slot.popupX, slot.popupY, { text, color }, idx);
    }

    /** Ability bị động: chỉ số cộng thêm từ rule (Haste, Sturdy, Skill Barrier, Eagle Eyes). */
    private bindPassives(): void {
        const provider = (slot: UnitSlot): readonly ModifierEffect[] => this.passiveModsOf(slot);
        for (const s of [...this.playerSlots, ...this.enemySlots]) s.passiveMods = provider;
    }

    private passiveModsOf(slot: UnitSlot): ModifierEffect[] {
        const data = slot.data;
        if (!data || !this.gameData) return [];
        const out: ModifierEffect[] = [];
        const add = (name: string, stat: Stat, percent: number): void => {
            if (!percent) return;
            out.push({
                percent,
                def: {
                    id: `passive:${name}:${stat}`,
                    name,
                    kind: 'buff',
                    target: 'self',
                    bases: [],
                    percent,
                    turns: 0,
                    stat,
                },
            });
        };
        for (const id of data.ability ?? []) {
            const ability = this.gameData.abilities.find(a => a.id === id);
            if (!ability) continue;
            for (const rule of ability.rules) {
                if (rule.kind === 'speed_boost') add(ability.name, 'speed', rule.percent);
                else if (rule.kind === 'skill_evade_boost') add(ability.name, 'skill_evade', rule.percent);
                else if (rule.kind === 'accuracy_boost') {
                    add(ability.name, 'hit_rate', rule.hitRate);
                    add(ability.name, 'skill_hit_rate', rule.skillHitRate);
                } else if (rule.kind === 'conditional_defense') {
                    const pct = slot.shield > 0 ? rule.shieldedPercent : rule.basePercent;
                    add(ability.name, 'physical_def', pct);
                    add(ability.name, 'magical_def', pct);
                }
            }
        }
        return out;
    }

    /** Áp một rule 'effect' của ability lên bản thân / cả đội / kẻ địch theo mục tiêu của hiệu ứng. */
    private applyEffectRule(
        c: Combatant,
        rule: Extract<AbilityRule, { kind: 'effect' }>,
        popupIdx = 0
    ): boolean {
        return this.applyEffectSpec(c, rule.effect, popupIdx);
    }

    /**
     * Status Caster: áp các hiệu ứng riêng của nhân vật (CharacterData.statusCaster).
     * Trả về tên các hiệu ứng đã áp (rỗng = không áp được gì); popup do bên gọi hiện một lần: "Status Caster: tên, tên".
     */
    private applyStatusCaster(c: Combatant): string[] {
        const names: string[] = [];
        for (const spec of c.data.statusCaster ?? []) {
            if (!this.applyEffectSpec(c, spec, 0, false)) continue;
            const name = this.gameData.effects.find(e => e.id === spec.effect_id)?.name;
            if (name && !names.includes(name)) names.push(name);
        }
        return names;
    }

    private applyEffectSpec(c: Combatant, spec: EffectSpec, popupIdx = 0, showPopup = true): boolean {
        const def = this.gameData.effects.find(e => e.id === spec.effect_id);
        const active = def ? buildActiveEffect(spec, def) : null;
        if (!def || !active) return false;
        const target = effectTarget(spec, def);
        const targets =
            target === 'all_allies'
                ? this.liveSlots(c.side)
                : target === 'all_enemies' || target === 'enemy'
                    ? this.liveSlots(c.side === 'player' ? 'enemy' : 'player')
                    : [c.slot];
        const foes = this.foeSlotsOf(c);
        for (const t of targets) {
            if (foes.includes(t)) this.addEffectsResisting(t, [{ ...active }]);
            else t.addEffects([{ ...active }]);
            if (showPopup) this.popup(t, def.name, EFFECT_NAME_COLOR, popupIdx);
        }
        return targets.length > 0;
    }

    // ── Ability bổ sung: cost, bảo hộ, xuyên giáp, giảm tốc, khoáng sản ──────

    private rulesOfData(data: CharacterData): AbilityRule[] {
        return (data.ability ?? []).flatMap(
            id => this.gameData.abilities.find(a => a.id === id)?.rules ?? []
        );
    }

    /** Shield Pierce gộp từ mọi ability của đơn vị (lấy mức cao nhất); null = không có. */
    private pierceOf(data: CharacterData): PierceInfo | null {
        let out = null as PierceInfo | null;
        for (const r of this.rulesOfData(data)) {
            if (r.kind !== 'shield_pierce') continue;
            const prev: PierceInfo = out ?? { normalDefIgnore: 0, skillDefIgnore: 0, bypassShield: false };
            out = {
                normalDefIgnore: Math.max(prev.normalDefIgnore, r.normalDefIgnore),
                skillDefIgnore: Math.max(prev.skillDefIgnore, r.skillDefIgnore),
                bypassShield: prev.bypassShield || r.bypassDamageShield,
            };
        }
        return out;
    }

    /** Chi phí mineral thực tế của skill: cộng thêm từ các hiệu ứng tăng cost (skill_cost_increase). */
    private costOf(slot: UnitSlot, skill: SkillData): number {
        let extra = 0;
        for (const e of slot.activeEffects) if (e.def.id.includes(':cost_up')) extra += e.percent;
        return skill.cost + Math.max(0, Math.round(extra));
    }

    /**
     * Bảo hộ (damage_guard): giảm sát thương nhận. Đòn của người có Shield Pierce
     * không bị giảm và phá Bảo hộ nếu rule cho phép (breakOnPierce).
     */
    private applyGuard(slot: UnitSlot, total: number, pierced: boolean): number {
        if (total <= 0) return total;
        let mult = 1;
        let broke = false;
        for (const e of slot.activeEffects) {
            const info = this.guardInfo.get(e.def);
            if (!info) continue;
            if (pierced && info.breakOnPierce) {
                broke = true;
                continue;
            }
            mult *= 1 - Math.min(90, Math.max(0, info.reduction)) / 100;
        }
        if (broke) {
            slot.removeEffects(e => Boolean(this.guardInfo.get(e.def)?.breakOnPierce));
            this.popup(slot, 'Phá Bảo hộ', 0xffffff, 2);
        }
        return Math.max(1, Math.round(total * mult));
    }

    /** Xác suất (%) kháng debuff/khống chế nhờ Bảo hộ. */
    private debuffEvadeOf(slot: UnitSlot): number {
        let chance = 0;
        for (const e of slot.activeEffects) chance += this.guardInfo.get(e.def)?.debuffEvade ?? 0;
        return Math.min(100, Math.max(0, chance));
    }

    /** Áp hiệu ứng lên kẻ địch: debuff / khống chế có thể bị kháng nhờ Bảo hộ. */
    private addEffectsResisting(slot: UnitSlot, incoming: readonly ActiveEffect[]): void {
        let effects = incoming;
        // Miễn nhiễm khống chế: bỏ mọi khống chế (Choáng / Câm lặng / Mê hoặc) khỏi đợt hiệu ứng
        if (this.hasControlImmunity(slot) && effects.some(e => e.def.kind === 'control')) {
            effects = effects.filter(e => e.def.kind !== 'control');
            this.popup(slot, 'Miễn nhiễm khống chế', 0xffffff, 2);
        }
        const chance = this.debuffEvadeOf(slot);
        const kept =
            chance > 0
                ? effects.filter(e => {
                    if (e.category === 'buff' || Math.random() * 100 >= chance) return true;
                    this.popup(slot, 'Kháng hiệu ứng', 0xffffff, 2);
                    return false;
                })
                : effects;
        if (kept.length > 0) slot.addEffects(kept);
        if (kept.some(e => e.def.kind === 'shield_break')) this.breakShields(slot);
    }

    /** Phá khiên: xoá khiên HP, khiên từ skill và Bảo hộ (khiên chắn sát thương) đang có trên mục tiêu. */
    private breakShields(slot: UnitSlot): void {
        if (!slot.data) return;
        const hadShield = slot.shield > 0;
        const removed = slot.removeEffects(
            e => e.shieldLeft !== undefined || e.def.kind === 'shield' || this.guardInfo.has(e.def)
        );
        slot.shield = 0;
        if (hadShield || removed > 0) {
            this.popup(slot, 'Phá khiên', 0xffffff, 3);
            void slot.refreshHud();
        }
    }

    private foeSlotsOf(c: Combatant): UnitSlot[] {
        return this.liveSlots(c.side === 'player' ? 'enemy' : 'player');
    }

    /**
     * Các rule ability còn lại: tăng cost skill, Bảo hộ, giảm tốc, cướp / hồi mineral, Deploy Stun.
     * Dùng chung cho mọi trigger. Trả về true nếu rule có tác dụng.
     */
    private applyExtraAbilityRule(
        c: Combatant,
        ability: AbilityData,
        rule: AbilityRule,
        popupIdx = 1
    ): boolean {
        switch (rule.kind) {
            case 'deploy_stun':
                return this.applyDeployStun(c, rule);

            case 'skill_cost_increase': {
                const pool = this.foeSlotsOf(c);
                for (let i = pool.length - 1; i > 0; i--) {
                    const j = Math.floor(Math.random() * (i + 1));
                    [pool[i], pool[j]] = [pool[j]!, pool[i]!];
                }
                const picked = pool.slice(0, Math.max(1, Math.round(rule.count)));
                if (picked.length === 0) return false;
                const turns = Math.max(1, Math.round(rule.duration)) + 1; // +1: hiệu ứng trừ ở đầu lượt mục tiêu
                const def: EffectDefinition = {
                    id: `ability:${ability.id}:cost_up`,
                    asset: '/res/effects/explosion.png',
                    name: `${ability.name}: Cost +${rule.amount}`,
                    kind: 'debuff',
                    target: 'enemy',
                    bases: [],
                    percent: rule.amount,
                    turns,
                    description: `Chi phí mineral của mọi skill +${rule.amount} trong ${rule.duration} lượt.`,
                };
                const active = buildActiveEffect(
                    { effect_id: def.id, percent: rule.amount, turns },
                    def
                );
                if (!active) return false;
                for (const f of picked) {
                    this.addEffectsResisting(f, [{ ...active }]);
                    this.popup(f, `Cost +${rule.amount}`, EFFECT_NAME_COLOR, popupIdx);
                }
                return true;
            }

            case 'damage_guard': {
                const targets = (
                    rule.target === 'all_allies'
                        ? this.liveSlots(c.side).filter(s => !(rule.excludeSelf && s === c.slot))
                        : [c.slot]
                ).filter(t => !this.isShieldBroken(t)); // Phá khiên: không nhận được Bảo hộ
                if (targets.length === 0) return false;
                const turns = Math.max(1, Math.round(rule.turns));
                const def: EffectDefinition = {
                    id: `ability:${ability.id}:guard`,
                    asset: '/res/effects/shield.png',
                    name: `${ability.name}: Bảo hộ`,
                    kind: 'buff',
                    target: rule.target === 'all_allies' ? 'all_allies' : 'self',
                    bases: [],
                    percent: rule.reduction,
                    turns,
                    description:
                        `Giảm ${rule.reduction}% sát thương nhận` +
                        (rule.debuffEvade > 0 ? `, ${rule.debuffEvade}% kháng hiệu ứng xấu` : '') +
                        (rule.breakOnPierce ? '. Bị phá bởi Shield Pierce.' : '.'),
                };
                this.guardInfo.set(def, {
                    reduction: rule.reduction,
                    debuffEvade: rule.debuffEvade,
                    breakOnPierce: rule.breakOnPierce,
                });
                const active = buildActiveEffect(
                    { effect_id: def.id, percent: rule.reduction, turns },
                    def
                );
                if (!active) return false;
                for (const t of targets) {
                    t.addEffects([{ ...active }]);
                    this.popup(t, 'Bảo hộ', EFFECT_NAME_COLOR, popupIdx);
                }
                return true;
            }

            case 'speed_reduce': {
                const foes = this.foeSlotsOf(c).filter(s => s.data);
                if (foes.length === 0) return false;
                const speedOf = (s: UnitSlot): number =>
                    effectiveStats(statsAtLevel(s.data!, s.level), s.data!.type, s.modifiers).speed;
                // reselect_fastest: mỗi lần chọn lại kẻ địch đang nhanh nhất hiện tại
                const fastest = foes.reduce((a, b) => (speedOf(b) > speedOf(a) ? b : a));
                const turns = rule.turns === null ? 99 : Math.max(1, Math.round(rule.turns)) + 1;
                const def: EffectDefinition = {
                    id: `ability:${ability.id}:speed_down`,
                    asset: '/res/effects/dazed.png',
                    name: `${ability.name}: Giảm Speed`,
                    kind: 'debuff',
                    target: 'enemy',
                    bases: [],
                    percent: rule.percent,
                    turns,
                    stat: 'speed',
                    description: `Speed -${rule.percent}%${rule.turns === null ? ' đến hết trận' : ` trong ${rule.turns} lượt`}.`,
                };
                const active = buildActiveEffect(
                    { effect_id: def.id, percent: rule.percent, turns },
                    def
                );
                if (!active) return false;
                this.addEffectsResisting(fastest, [{ ...active }]);
                this.popup(fastest, `Speed -${rule.percent}%`, EFFECT_NAME_COLOR, popupIdx);
                this.refreshTurnBar();
                return true;
            }

            case 'mineral_steal': {
                const victim: Side = c.side === 'player' ? 'enemy' : 'player';
                const moved = this.minerals.steal(victim, Math.max(0, Math.round(rule.amount)));
                if (moved <= 0) return false;
                this.syncMinerals();
                this.popup(c.slot, `+${moved} Mineral (cướp)`, EFFECT_NAME_COLOR, popupIdx);
                return true;
            }

            case 'mineral_restore': {
                const got = this.minerals.pool(c.side).restore(Math.max(0, Math.round(rule.amount)));
                if (got <= 0) return false;
                this.syncMinerals();
                this.popup(c.slot, `+${got} Mineral`, EFFECT_NAME_COLOR, popupIdx);
                return true;
            }

            default:
                return false;
        }
    }

    /** Deploy Stun: choáng mọi kẻ địch thuộc loại chỉ định. */
    private applyDeployStun(
        c: Combatant,
        rule: Extract<AbilityRule, { kind: 'deploy_stun' }>
    ): boolean {
        const def = this.gameData.effects.find(e => e.kind === 'control' && e.control === 'stun');
        if (!def) return false;
        const active = buildActiveEffect(
            { effect_id: def.id, percent: def.percent, turns: Math.max(1, rule.turns) },
            def
        );
        if (!active) return false;
        const foes = this.liveSlots(c.side === 'player' ? 'enemy' : 'player').filter(
            s => s.data?.type === rule.enemyType
        );
        for (const f of foes) {
            this.addEffectsResisting(f, [{ ...active }]);
            this.popup(f, def.name, EFFECT_NAME_COLOR, 1);
        }
        return foes.length > 0;
    }

    /** Kích hoạt ability theo trigger (đầu lượt, trước khi đánh, sau đánh thường). */
    private async fireTrigger(c: Combatant, trigger: Trigger): Promise<void> {
        if (!this.simOn || !c.slot.data || c.slot.currentHp <= 0) return;
        let fired = false;
        for (const ability of this.abilitiesOf(c, trigger)) {
            if (!this.abilityReady(c.slot, ability)) continue;
            let did = false;
            let label = ability.name;
            for (const rule of ability.rules) {
                if (rule.kind === 'effect') did = this.applyEffectRule(c, rule, 1) || did;
                else if (rule.kind === 'status_caster') {
                    const names = this.applyStatusCaster(c);
                    if (names.length > 0) {
                        did = true;
                        label = `${ability.name}: ${names.join(', ')}`;
                    }
                }
                else did = this.applyExtraAbilityRule(c, ability, rule, 1) || did;
            }
            if (!did) continue;
            this.startAbilityCd(c.slot, ability);
            this.popup(c.slot, label, EFFECT_NAME_COLOR);
            fired = true;
        }
        if (fired) await this.delay(500);
    }

    /** Sau khi chịu sát thương mà còn sống: Iron Body và các hiệu ứng 'after_damage_taken'. */
    private async afterDamageTaken(slot: UnitSlot): Promise<void> {
        const c = this.combatantOfSlot(slot);
        if (!c || slot.currentHp <= 0) return;
        for (const ability of this.abilitiesOf(c, 'after_damage_taken')) {
            if (!this.abilityReady(slot, ability)) continue;
            let did = false;
            for (const rule of ability.rules) {
                if (rule.kind === 'iron_body') {
                    if (slot.currentHp >= (slot.maxHp * rule.thresholdPercent) / 100) continue;
                    const heal = Math.min(
                        slot.maxHp - slot.currentHp,
                        Math.round(
                            (slot.maxHp * rule.maxHpHealPercent) / 100 +
                                ((slot.maxHp - slot.currentHp) * rule.missingHpHealPercent) / 100
                        )
                    );
                    if (heal <= 0) continue;
                    slot.currentHp += heal;
                    this.popup(slot, `+${heal.toLocaleString()} HP`, HEAL_COLOR, 1);
                    await slot.refreshHud();
                    slot.flashHud(HEAL_COLOR);
                    did = true;
                } else if (rule.kind === 'effect') {
                    did = this.applyEffectRule(c, rule, 1) || did;
                } else {
                    did = this.applyExtraAbilityRule(c, ability, rule, 1) || did;
                }
            }
            if (did) {
                this.startAbilityCd(slot, ability);
                this.popup(slot, ability.name, EFFECT_NAME_COLOR);
            }
        }
    }

    /** Sau khi gây sát thương: Vampire (hút máu) và các hiệu ứng 'after_damage_dealt'. */
    private async onDamageDealt(c: Combatant, hpLost: number): Promise<void> {
        const slot = c.slot;
        if (!slot.data || slot.currentHp <= 0) return;
        for (const ability of this.abilitiesOf(c, 'after_damage_dealt')) {
            if (!this.abilityReady(slot, ability)) continue;
            let did = false;
            for (const rule of ability.rules) {
                if (rule.kind === 'lifesteal') {
                    const heal = Math.min(
                        slot.maxHp - slot.currentHp,
                        Math.round((hpLost * rule.damagePercent) / 100)
                    );
                    if (heal <= 0) continue;
                    slot.currentHp += heal;
                    this.popup(slot, `+${heal.toLocaleString()} HP`, HEAL_COLOR, 1);
                    await slot.refreshHud();
                    slot.flashHud(HEAL_COLOR);
                    did = true;
                } else if (rule.kind === 'effect') {
                    did = this.applyEffectRule(c, rule, 1) || did;
                } else {
                    did = this.applyExtraAbilityRule(c, ability, rule, 1) || did;
                }
            }
            if (did) this.startAbilityCd(slot, ability);
        }
    }

    /** Hết máu: thử hồi sinh (revive) hoặc Berserk. Trả về true nếu đơn vị được giữ lại. */
    private async tryOnDefeat(slot: UnitSlot): Promise<boolean> {
        const c = this.combatantOfSlot(slot);
        if (!c) return false;
        for (const ability of this.abilitiesOf(c, 'on_defeat')) {
            for (const rule of ability.rules) {
                if (rule.kind === 'revive') {
                    const key = `${ability.id}:revive`;
                    if (this.usesOf(slot, key) >= rule.maxUses) continue;
                    if (Math.random() * 100 >= rule.chance) continue;
                    this.addUse(slot, key);
                    slot.currentHp = Math.max(1, Math.round((slot.maxHp * rule.hpPercent) / 100));
                    this.popup(slot, `${ability.name}: Hồi sinh`, HEAL_COLOR, 2);
                    await slot.refreshHud();
                    slot.flashHud(HEAL_COLOR);
                    await this.delay(500);
                    return true;
                }
                if (rule.kind === 'berserk') {
                    const key = `${ability.id}:berserk`;
                    if (this.usesOf(slot, key) >= rule.maxUses) continue;
                    this.addUse(slot, key);
                    slot.currentHp = Math.max(1, Math.round(rule.hp));
                    this.berserkState.set(slot, {
                        turnsLeft: rule.turns,
                        immune: rule.damageImmune,
                        doomed: rule.permanentDeath,
                        bypassByPierce: rule.bypassByShieldPierce,
                    });
                    const turns = rule.turns + 1; // hiệu ứng trừ ở đầu lượt nên +1 để icon tồn tại đủ lượt
                    const effects: ActiveEffect[] = [];
                    for (const stat of ['atk', 'magical_atk'] as const) {
                        const def: EffectDefinition = {
                            id: `ability:${ability.id}:${stat}`,
                            asset: '/res/effects/explosion.png',
                            name: ability.name,
                            kind: 'buff',
                            target: 'self',
                            bases: [],
                            percent: rule.attackIncreasePercent,
                            turns,
                            stat,
                            description: `ATK / MATK +${rule.attackIncreasePercent}%${rule.damageImmune ? ', miễn sát thương' : ''}${rule.permanentDeath ? ', chết vĩnh viễn khi hết hiệu lực' : ''}.`,
                        };
                        const active = buildActiveEffect(
                            { effect_id: def.id, percent: rule.attackIncreasePercent, turns },
                            def
                        );
                        if (active) effects.push(active);
                    }
                    slot.addEffects(effects);
                    this.popup(slot, `${ability.name}!`, 0xff4757, 2);
                    await slot.refreshHud();
                    await this.delay(500);
                    return true;
                }
            }
        }
        return false;
    }

    /** Last Attack: trước khi chết, tung một kỹ năng ngẫu nhiên (bỏ qua hồi chiêu). */
    private async runLastAttack(c: Combatant): Promise<void> {
        for (const ability of this.abilitiesOf(c, 'on_defeat')) {
            for (const rule of ability.rules) {
                if (rule.kind !== 'last_attack') continue;
                const key = `${ability.id}:last_attack`;
                if (this.usesOf(c.slot, key) >= rule.maxUses) continue;
                const skills = this.combatantSkills(c);
                const foes = this.liveSlots(c.side === 'player' ? 'enemy' : 'player');
                if (!skills.length || !foes.length || !c.slot.samChar) continue;
                this.addUse(c.slot, key);
                this.popup(c.slot, ability.name, EFFECT_NAME_COLOR, 3);
                const pick = skills[Math.floor(Math.random() * skills.length)]!;
                const foe = foes[Math.floor(Math.random() * foes.length)]!;
                await this.performAction(c, pick.key, pick.skill, { foe }, rule.ignoreCost);
            }
        }
    }

    /** Cuối lượt của chính đơn vị: đếm lượt Berserk, hết lượt thì chết vĩnh viễn. */
    private async endOfTurnAbilities(c: Combatant): Promise<void> {
        const st = this.berserkState.get(c.slot);
        if (!st || !c.slot.data) return;
        if (--st.turnsLeft > 0) return;
        this.berserkState.delete(c.slot);
        if (!st.doomed) return;
        this.popup(c.slot, 'KO', 0xffffff, 2);
        await this.delay(450);
        this.killSlot(c.slot, c.side);
    }

    // ── AI mô phỏng đánh theo lượt ────────────────────────────────────────

    private async toggleSimulation(): Promise<void> {
        if (this.simOn) {
            this.simStop = true;
            this.updateSimLabel();
            this.playerTurnDone?.(); // đang chờ người chơi thì nhả ra để vòng lặp dừng
            return;
        }
        if (this.isActionBusy) return;
        if (this.liveSlots('player').length === 0 || this.liveSlots('enemy').length === 0) return;

        this.cancelPendingAction();
        this.hideInfoPanel();
        this.isActionBusy = true;
        this.simOn = true;
        this.simStop = false;
        this.updateSimLabel();
        await this.restoreAll(); // vào trận với hai đội đầy máu
        await this.applyBattleStartAbilities(); // ability đầu trận (khiên, miễn sát thương...)
        void this.runSimulation();
    }

    /** Xếp lượt thêm cho các effect Extra Turn của skill (mục tiêu địch thì quy về người tung). */
    private grantExtraTurns(c: Combatant, skill: SkillData, ally?: UnitSlot, charmed = false): void {
        if (!this.simOn) return;
        for (const spec of skill.effects) {
            const def = this.gameData.effects.find(e => e.id === spec.effect_id);
            if (def?.kind !== 'extra_turn') continue;
            const t = effectTarget(spec, def);
            const targets =
                t === 'enemy' || t === 'all_enemies' ? [c.slot] : this.resolveAllyTargets(c, t, ally, charmed);
            for (const slot of targets) {
                this.queueExtraTurn(slot);
            }
        }
    }

    /** Xếp một đơn vị vào hàng thêm lượt. Cho phép chain Extra Turn, tối đa MAX_BONUS_CHAIN lượt liên tiếp. */
    private queueExtraTurn(slot: UnitSlot): void {
        if (this.bonusChain >= MAX_BONUS_CHAIN || this.extraTurns.some(e => e.slot === slot)) return;
        const side: Side = this.playerSlots.includes(slot) ? 'player' : 'enemy';
        const idx = (side === 'player' ? this.playerSlots : this.enemySlots).indexOf(slot);
        const c = this.combatantAt(side, idx);
        if (c) {
            this.extraTurns.push(c);
            this.bonusChain++;
        }
    }

    /** Thời gian (ở tốc độ 1x) từ lúc bắt đầu hoạt ảnh tấn công đến khi đòn trúng = 50% tổng hoạt ảnh. */
    private actionHitDelayMs(samChar: SamCharacter, action: CharacterAnimationAction): number {
        const resolve = (a: CharacterAnimationAction): string[] =>
            resolveCharacterAnimation(a, name => samChar.has(name));
        let sequence = resolve(action);
        if (sequence.length === 0 && action === 'skill2') sequence = resolve('skill1');
        if (sequence.length === 0) sequence = resolve('attack');

        const frames = sequence.reduce(
            (n, label) => n + (samChar.asset.clips.get(label)?.frames.length ?? 0),
            0
        );
        if (frames <= 0) return 180;
        return (frames / samChar.fps) * 1000 * 0.5;
    }

    /** Áp tốc độ hoạt ảnh cho mọi nhân vật đang đứng trên sân. */
    private applyAnimSpeed(): void {
        for (const slot of [...this.playerSlots, ...this.enemySlots]) {
            if (slot.samChar) slot.samChar.speed = this.animSpeed;
        }
    }

    /** Dựng lại thanh thứ tự lượt: đang chạy AI thì hiện lượt hiện tại + hàng chờ, ngoài ra hiện thứ tự dự kiến theo speed. */
    private refreshTurnBar(): void {
        if (!this.turnBar || this.destroyed) return;
        const toEntry = (c: Combatant, roundStart = false): TurnBarEntry => ({
            side: c.side,
            thumb: characterAssets(c.data.id).thumb,
            name: c.data.name,
            roundStart,
        });
        const byTurn = (a: Combatant, b: Combatant): number => this.simSpeed(b) - this.simSpeed(a);
        const nextRound = this.allCombatants().sort(byTurn);

        const entries: TurnBarEntry[] = [];
        let activeIndex = -1;
        if (this.simOn && this.simCurrent?.slot.data) {
            activeIndex = 0;
            entries.push(toEntry(this.simCurrent));
            for (const c of this.extraTurns) {
                if (c.slot.data && c.slot.currentHp > 0) entries.push(toEntry(c));
            }
            for (const c of this.simPending) {
                if (c.slot.data && c.slot.currentHp > 0) entries.push(toEntry(c));
            }
            nextRound.forEach((c, i) => entries.push(toEntry(c, i === 0)));
        } else {
            nextRound.forEach(c => entries.push(toEntry(c)));
        }
        void this.turnBar.setEntries(entries.slice(0, MAX_TURN_ICONS), activeIndex);
    }

    private simSpeed(c: Combatant): number {
        return effectiveStats(statsAtLevel(c.data, c.level), c.data.type, c.slot.modifiers).speed;
    }

    private async runSimulation(): Promise<void> {
        let winner: Side | 'draw' | null = null;
        try {
            for (let round = 1; round <= SIM_MAX_ROUNDS && !this.simStop && !this.destroyed; round++) {
                this.simPending = this.allCombatants().sort((a, b) => this.simSpeed(b) - this.simSpeed(a));
                while (this.simPending.length > 0 || this.extraTurns.length > 0) {
                    // Đơn vị được thêm lượt hành động ngay sau lượt hiện tại, trước hàng chờ
                    const bonus = this.extraTurns.length > 0;
                    const c = bonus ? this.extraTurns.shift()! : this.simPending.shift()!;
                    if (!bonus) this.bonusChain = 0; // lượt thường: bắt đầu chuỗi mới
                    this.simCurrent = c;
                    if (this.simStop || this.destroyed) break;
                    if (!c.slot.data || c.slot.currentHp <= 0) continue;
                    if (this.liveSlots('player').length === 0 || this.liveSlots('enemy').length === 0) break;
                    this.showBanner(`${c.data.name}${bonus ? ' · Thêm lượt' : ''}`);
                    this.refreshTurnBar();
                    await this.takeSimTurn(c, bonus);
                    await this.delay(SIM_TURN_GAP_MS);
                }
                // Hết lượt của cả hai phe (xong một vòng): mỗi phe hồi mineral một lần, không tính theo từng nhân vật
                if (!this.simStop && !this.destroyed) {
                    this.minerals.pool('player').restore(MINERAL_REGEN_PER_TURN);
                    this.minerals.pool('enemy').restore(MINERAL_REGEN_PER_TURN);
                    this.syncMinerals();
                }
                if (this.liveSlots('enemy').length === 0) { winner = 'player'; break; }
                if (this.liveSlots('player').length === 0) { winner = 'enemy'; break; }
            }
            if (!this.simStop && !this.destroyed) {
                winner ??= 'draw';
                this.showBanner(
                    winner === 'player'
                        ? 'PHE TA CHIẾN THẮNG!'
                        : winner === 'enemy'
                            ? 'PHE ĐỊCH CHIẾN THẮNG!'
                            : `HÒA — hết ${SIM_MAX_ROUNDS} vòng`
                );
                await this.delay(2400);
            }
        } finally {
            this.simCurrent = null;
            this.simPending = [];
            this.extraTurns = [];
            this.bonusChain = 0;
            this.awaitingPlayer = false;
            this.playerTurnDone = null;
            this.turnSilenced = false;
            this.skillBar.setSkipEnabled(false);
            if (!this.destroyed) {
                await this.restoreAll();
                this.simOn = false;
                this.simStop = false;
                this.isActionBusy = false;
                this.skillPromptBanner.visible = false;
                this.updateSimLabel();
                this.refreshActiveMarker();
                this.refreshTurnBar();
            }
        }
    }

    private async takeSimTurn(c: Combatant, bonus = false): Promise<void> {
        // Lượt thêm không làm giảm hồi chiêu
        const before = bonus ? null : this.snapshotCooldowns(c);
        await this.takeSimTurnInner(c, bonus);
        if (before) this.tickCooldownsEndOfTurn(c, before);
        await this.endOfTurnAbilities(c);
    }

    private snapshotCooldowns(c: Combatant): { skills: Map<string, number>; abilities: Map<string, number> } {
        return {
            skills: new Map(this.cdMap(c)),
            abilities: new Map(this.abilityCd.get(c.slot) ?? []),
        };
    }

    /**
     * Cuối lượt của chính đơn vị: giảm hồi chiêu của những thứ ĐÃ đang hồi từ trước lượt này.
     * Chiêu vừa dùng trong lượt này không bị trừ, nên CD 1 = phải chờ trọn 1 lượt rồi mới dùng lại.
     */
    private tickCooldownsEndOfTurn(
        c: Combatant,
        before: { skills: Map<string, number>; abilities: Map<string, number> }
    ): void {
        if (!c.slot.data) return;
        const map = this.cdMap(c);
        const isActive = c.side === 'player' && c.idx === this.activeIdx;
        for (const [key, was] of before.skills) {
            const now = map.get(key) ?? 0;
            if (was <= 0 || now <= 0) continue;
            map.set(key, now - 1);
            if (isActive) this.skillBar.setCooldown(key, now - 1);
        }
        this.refreshEnemyCooldownIcons();
        const abilityMap = this.abilityCd.get(c.slot);
        if (abilityMap) {
            for (const [id, was] of before.abilities) {
                const now = abilityMap.get(id) ?? 0;
                if (was > 0 && now > 0) abilityMap.set(id, now - 1);
            }
        }
    }

    private async takeSimTurnInner(c: Combatant, bonus = false): Promise<void> {
        const manual = c.side === 'player' && !this.autoPlayer;
        // Lượt của người chơi: chuyển ô điều khiển sang đúng đơn vị đang đến lượt
        if (manual) await this.setActiveSlot(c.idx);

        // Covert Action: hết miễn sát thương ngay trước lượt đầu tiên của bản thân
        this.firstTurnImmune.delete(c.slot);

        if (!bonus && (await this.applyPeriodicEffects(c))) return;
        if (!c.slot.data) return;

        const { skip, silenced, charmed } = this.beginTurn(c, !bonus);
        if (skip) {
            this.spawnFloatingPopup(
                c.slot.popupX,
                c.slot.popupY,
                { text: 'Mất lượt!', color: EFFECT_NAME_COLOR },
                0
            );
            await this.delay(700);
            return;
        }

        // Ability "đầu lượt" (Deploy Stun, hiệu ứng đầu lượt...)
        await this.fireTrigger(c, 'turn_start');
        if (!c.slot.data) return;

        // Mê hoặc: mất quyền điều khiển, tự đánh thường vào một đồng minh ngẫu nhiên của mình
        if (charmed) {
            await this.takeCharmedTurn(c, silenced);
            return;
        }

        if (manual) {
            await this.waitForPlayerAction(c, silenced);
            return;
        }

        const pick = this.chooseAiAction(c, silenced);
        if (!pick) return;
        await this.performAction(c, pick.action, pick.skill, { foe: pick.foe, ally: pick.ally });
    }

    /**
     * Lượt của đơn vị bị Mê hoặc: mất quyền điều khiển, tự chọn ngẫu nhiên giữa đánh thường và các skill dùng được
     * (đủ mineral, hết hồi chiêu; bị Câm lặng thì chỉ đánh thường). Phần sát thương / hiệu ứng "lên kẻ địch" của chiêu
     * rơi vào đồng đội của nó, còn phần hồi máu / buff "lên đồng minh" rơi vào phe đối diện.
     * Không có lựa chọn nào hợp lệ thì mất lượt.
     */
    private async takeCharmedTurn(c: Combatant, silenced: boolean): Promise<void> {
        const mates = this.liveSlots(c.side).filter(s => s !== c.slot);
        const realFoes = this.liveSlots(c.side === 'player' ? 'enemy' : 'player');
        this.spawnFloatingPopup(c.slot.popupX, c.slot.popupY, { text: 'Mê hoặc!', color: EFFECT_NAME_COLOR }, 0);
        await this.delay(500);

        const options: { action: CharacterAnimationAction; skill?: SkillData }[] = [];
        if (mates.length > 0) options.push({ action: 'attack' });
        if (!silenced) {
            const cd = this.cdMap(c);
            const pool = this.minerals.pool(c.side);
            for (const { key, skill } of this.combatantSkills(c)) {
                if ((cd.get(key) ?? 0) > 0) continue;
                if (this.costOf(c.slot, skill) > pool.amount) continue;
                const needsFoe = this.skillHasEnemyTarget(skill, 'enemy') || this.skillHasEnemyTarget(skill, 'all_enemies');
                if (needsFoe && mates.length === 0) continue; // chiêu cần mục tiêu mà không còn đồng đội để đánh
                options.push({ action: key, skill });
            }
        }
        if (options.length === 0) {
            await this.delay(300);
            return;
        }

        const pick = options[Math.floor(Math.random() * options.length)]!;
        const foe = mates.length ? mates[Math.floor(Math.random() * mates.length)] : undefined;
        const ally =
            pick.skill && this.allyPickMode(pick.skill) !== 'none' && realFoes.length
                ? realFoes[Math.floor(Math.random() * realFoes.length)]
                : undefined;
        await this.performAction(c, pick.action, pick.skill, { foe, ally, charmed: true });
    }

    /** Chờ người chơi tự chọn chiêu + mục tiêu (hoặc bấm Bỏ Lượt). */
    private async waitForPlayerAction(c: Combatant, silenced: boolean): Promise<void> {
        this.turnSilenced = silenced;
        this.turnBannerText = `Lượt của ${c.data.name}${silenced ? ' · Câm lặng' : ''}`;
        this.awaitingPlayer = true;
        this.showBanner(this.turnBannerText);
        this.skillBar.setSkipEnabled(true);
        this.refreshActiveMarker();
        this.isActionBusy = false; // mở khoá thao tác

        await new Promise<void>(resolve => {
            this.playerTurnDone = resolve;
        });

        this.isActionBusy = true;
        this.playerTurnDone = null;
        this.awaitingPlayer = false;
        this.turnSilenced = false;
        this.skillBar.setSkipEnabled(false);
        this.cancelPendingAction();
        this.refreshActiveMarker();
    }

    /** Sát thương / hồi máu / hồi mineral theo lượt, kích hoạt khi đến lượt của người mang hiệu ứng. Trả về true nếu đơn vị chết vì sát thương. */
    private async applyPeriodicEffects(c: Combatant): Promise<boolean> {
        const slot = c.slot;
        const stats = effectiveStats(statsAtLevel(c.data, c.level), c.data.type, slot.modifiers);
        for (const eff of [...slot.activeEffects]) {
            const p = eff.periodic;
            if (!p || !slot.data) continue;

            if (eff.def.kind === 'damage') {
                const defense =
                    p.damageKind === 'physical'
                        ? stats.physical_def
                        : p.damageKind === 'magical'
                            ? stats.magical_def
                            : (stats.physical_def + stats.magical_def) * 0.25;
                const amount = Math.max(
                    1,
                    Math.round(
                        p.raw *
                            elementMultiplier(p.element, slot.data?.element) *
                            weaknessMultiplier(p.element, slot.activeEffects) *
                            mitigation(defense)
                    )
                );
                this.spawnDamagePopups(slot, amount, DAMAGE_COLOR_TRUE, { left: slot.shield }, 0);
                if (await this.applyDamage(slot, amount, c.side)) return true;
            } else if (eff.def.kind === 'mineral_restore') {
                const got = this.minerals.pool(c.side).restore(Math.max(0, Math.round(p.raw)));
                this.syncMinerals();
                if (got > 0) this.popup(slot, `+${got} Mineral`, EFFECT_NAME_COLOR, 0);
            } else if (eff.def.kind === 'heal') {
                const healed = Math.min(Math.round(p.raw), slot.maxHp - slot.currentHp);
                if (healed > 0) {
                    slot.currentHp += healed;
                    this.spawnFloatingPopup(
                        slot.popupX,
                        slot.popupY,
                        { text: `+${healed.toLocaleString()} HP`, color: HEAL_COLOR },
                        0
                    );
                    await slot.refreshHud();
                }
            }
        }
        return false;
    }

    /** AI: so điểm đánh thường với từng skill khả dụng × từng mục tiêu, chọn cách có điểm cao nhất. */
    private chooseAiAction(c: Combatant, silenced: boolean): AiPick | null {
        const foeSide: Side = c.side === 'player' ? 'enemy' : 'player';
        const liveFoes = this.liveSlots(foeSide);
        // Taunt: chỉ còn đúng một mục tiêu hợp lệ
        const taunter = this.tauntHolder(liveFoes);
        const foes = taunter ? [taunter] : liveFoes;
        const allies = this.liveSlots(c.side);
        if (foes.length === 0) return null;

        const hits = (foe: UnitSlot, skill?: SkillData, primary = true): number =>
            this.computeDamageHits(
                c.data, c.level, foe.data!, foe.level, skill, false, c.slot.modifiers, foe.modifiers, primary
            ).reduce((n, h) => n + h.amount, 0);

        const weakest = foes.reduce((a, b) => (b.currentHp < a.currentHp ? b : a));
        let best: AiPick & { score: number } = {
            action: 'attack',
            foe: weakest,
            score: Math.max(1, hits(weakest)),
        };
        if (silenced) return best;

        const cd = this.cdMap(c);
        const hurtFirst = [...allies].sort((a, b) => a.currentHp / a.maxHp - b.currentHp / b.maxHp);
        for (const { key, skill } of this.combatantSkills(c)) {
            if ((cd.get(key) ?? 0) > 0) continue;
            if (this.costOf(c.slot, skill) > this.minerals.pool(c.side).amount) continue; // không đủ mineral
            const group = this.resolveSkillTargets(skill, foes, weakest);
            const foeChoices = group.primaryTarget === 'enemy' ? foes : [weakest];
            const mode = this.allyPickMode(skill);
            const allyChoices: (UnitSlot | undefined)[] =
                mode === 'none'
                    ? [undefined]
                    : mode === 'other'
                        ? hurtFirst.filter(s => s !== c.slot).slice(0, 1)
                        : hurtFirst.slice(0, 1);
            if (allyChoices.length === 0) continue;

            for (const foe of foeChoices) {
                for (const ally of allyChoices) {
                    const score = this.scoreSkill(c, skill, foe, ally, group, foes, hits);
                    if (score > best.score) best = { action: key, skill, foe, ally, score };
                }
            }
        }
        return best;
    }

    private scoreSkill(
        c: Combatant,
        skill: SkillData,
        foe: UnitSlot,
        ally: UnitSlot | undefined,
        group: ResolvedTargetGroup,
        foes: UnitSlot[],
        hits: (foe: UnitSlot, skill?: SkillData, primary?: boolean) => number
    ): number {
        const base = Math.max(1, hits(foe));
        const stats = effectiveStats(statsAtLevel(c.data, c.level), c.data.type, c.slot.modifiers);
        // Skill có cả effect đơn lẫn đa mục tiêu: mọi kẻ địch đều nhận sát thương đa mục tiêu, riêng `foe` nhận thêm phần đơn
        const dmgTargets =
            group.primaryTarget === 'all_enemies' || group.enemyTargets.length > 1 ? foes : [foe];
        let score = dmgTargets.reduce((n, f) => n + hits(f, skill, f === foe), 0);

        for (const spec of skill.effects) {
            const def = this.gameData.effects.find(e => e.id === spec.effect_id);
            if (!def) continue;
            if (def.kind === 'damage' && def.periodic) {
                // Sát thương theo lượt: ước lượng ~70% sau giáp, nhân số lượt
                const t = effectTarget(spec, def);
                const n = t === 'all_enemies' ? foes.length : 1;
                score += new Effect(def).resolve(spec, stats) * Math.max(1, spec.turns) * 0.7 * n;
                continue;
            }
            if (def.kind === 'extra_turn') {
                if (this.bonusChain < MAX_BONUS_CHAIN) score += base * 1.2;
                continue;
            }
            if (def.kind === 'mineral_restore') {
                const amount = new Effect(def).resolve(spec, stats) * (def.periodic ? Math.max(1, spec.turns) : 1);
                score += base * 0.1 * amount;
                continue;
            }
            if (def.kind === 'cleanse_control') {
                const cleanseTargets = this.resolveAllyTargets(c, effectTarget(spec, def), ally);
                if (cleanseTargets.some(s => s.activeEffects.some(e => e.def.kind === 'control'))) score += base * 0.9;
                continue;
            }
            if (def.kind === 'damage' || isInstantEffect(def.kind)) continue;
            const t = effectTarget(spec, def);
            const onEnemy = t === 'enemy' || t === 'all_enemies';
            const targets = onEnemy ? (t === 'all_enemies' ? foes : [foe]) : this.resolveAllyTargets(c, t, ally);
            for (const target of targets) {
                if (def.kind === 'heal') {
                    const per = new Effect(def).resolve(spec, stats) * (def.periodic ? Math.max(1, spec.turns) : 1);
                    score += Math.min(per, target.maxHp - target.currentHp);
                } else if (def.kind === 'shield') {
                    score += target.shield > 0 ? 0 : new Effect(def).resolve(spec, stats) * 0.6;
                } else if (def.kind === 'buff' || def.kind === 'debuff' || def.kind === 'weakness' || def.kind === 'control' || def.kind === 'penetration' || def.kind === 'taunt' || def.kind === 'control_immunity') {
                    score += target.activeEffects.some(e => e.def.id === def.id) ? 0 : base * 0.35;
                }
            }
        }
        return score;
    }

    private playLoopingWalk(samChar: SamCharacter): void {
        samChar.speed = this.animSpeed;
        const walkClips = resolveCharacterAnimation('walk', name => samChar.has(name));
        if (walkClips.length > 0) {
            samChar.play(walkClips[0]!, { loop: true, returnToIdle: false, restart: false });
        }
    }

    private tweenPosition(
        target: Container,
        toX: number,
        toY: number,
        durationMs: number
    ): Promise<void> {
        return new Promise<void>(resolve => {
            if (this.destroyed || durationMs <= 0) {
                target.position.set(toX, toY);
                resolve();
                return;
            }
            const fromX = target.x;
            const fromY = target.y;
            let elapsed = 0;

            const step = (ticker: Ticker): void => {
                if (this.destroyed) {
                    this.ticker.remove(step);
                    resolve();
                    return;
                }
                elapsed += ticker.deltaMS * this.animSpeed;
                const t = Math.min(1, elapsed / durationMs);
                const ease = 1 - Math.pow(1 - t, 3);
                target.position.set(
                    fromX + (toX - fromX) * ease,
                    fromY + (toY - fromY) * ease
                );
                if (t >= 1) {
                    this.ticker.remove(step);
                    resolve();
                }
            };
            this.ticker.add(step);
        });
    }

    private delay(ms: number): Promise<void> {
        return new Promise<void>(resolve => {
            if (this.destroyed || ms <= 0) {
                resolve();
                return;
            }
            let elapsed = 0;
            const step = (ticker: Ticker): void => {
                if (this.destroyed) {
                    this.ticker.remove(step);
                    resolve();
                    return;
                }
                elapsed += ticker.deltaMS * this.animSpeed;
                if (elapsed >= ms) {
                    this.ticker.remove(step);
                    resolve();
                }
            };
            this.ticker.add(step);
        });
    }

    private playCharacterAction(
        samChar: SamCharacter,
        action: CharacterAnimationAction,
        onComplete?: () => void
    ): boolean {
        const sequence = resolveCharacterAnimation(action, name => samChar.has(name));
        if (sequence.length === 0) {
            samChar.idle();
            onComplete?.();
            return false;
        }

        samChar.speed = this.animSpeed;
        const clipKey = `__action_${action}`;
        samChar.defineClip(clipKey, sequence);
        return samChar.play(clipKey, {
            loop: false,
            returnToIdle: true,
            restart: true,
            onComplete,
        });
    }

    private async playSkillExtraAnimations(
        skill: SkillData,
        targetInfo: ResolvedTargetGroup,
        allyTargets: UnitSlot[] = []
    ): Promise<void> {
        const extras = skill.extraAnimations;
        if (!extras || extras.length === 0) return;

        const targetPoints: { x: number; y: number }[] = [];
        if (targetInfo.enemyTargets.length > 0) {
            for (const slot of targetInfo.enemyTargets) {
                targetPoints.push({ x: slot.anchor.x, y: slot.anchor.y - 60 });
            }
        } else if (targetInfo.targetAlly) {
            for (const slot of allyTargets.length > 0 ? allyTargets : [this.playerSlot]) {
                targetPoints.push({ x: slot.anchor.x, y: slot.anchor.y - 60 });
            }
        }

        if (targetPoints.length === 0) return;

        await Promise.all(
            extras.flatMap(extra =>
                targetPoints.map(async pt => {
                    try {
                        const paths = extraAnimationAssets(extra.asset);
                        const fxAsset = await SamAsset.load({
                            sam: paths.sam,
                            plist: paths.plist,
                            atlas: paths.atlas,
                        });
                        if (this.destroyed) {
                            fxAsset.destroy();
                            return;
                        }

                        const fx = fxAsset.create({
                            type: 'custom',
                            idle: false,
                            autoPlay: false,
                            ticker: this.ticker,
                        });

                        const clipName =
                            extra.clip ??
                            fxAsset.data.labels.find(l => l.end > l.start)?.name ??
                            fxAsset.data.labels[0]?.name;

                        if (!clipName) {
                            fx.destroy();
                            fxAsset.destroy();
                            return;
                        }

                        const b = fx.getLocalBounds();
                        fx.pivot.set(b.x + b.width / 2, b.y + b.height / 2);
                        const s = extra.scale ?? 1;
                        fx.scale.set(s, s);
                        fx.speed = this.animSpeed;
                        fx.position.set(pt.x + (extra.x ?? 0), pt.y + (extra.y ?? 0));

                        this.fxLayer.addChild(fx);
                        await new Promise<void>(resolve => {
                            fx.play(clipName, {
                                loop: false,
                                returnToIdle: false,
                                onComplete: () => {
                                    fx.destroy();
                                    fxAsset.destroy();
                                    resolve();
                                },
                            });
                            this.ticker.start();
                        });
                    } catch (err) {
                        console.warn('Không tải được extraAnimation của skill:', extra.asset, err);
                    }
                })
            )
        );
    }

    private async spawnRandomEnemies(): Promise<void> {
        for (const slot of this.enemySlots) slot.clearUnit();
        this.enemyDeploy = [];
        this.enemyCooldowns.forEach(m => m.clear());

        if (this.sidebar.isInspecting('enemy:')) {
            this.hideInfoPanel();
        }

        const pool: EnemyData[] =
            this.gameData.enemies.length > 0
                ? this.gameData.enemies
                : this.gameData.characters;

        if (pool.length === 0) return;

        const picked = this.pickRandomItems(pool, this.enemySlots.length);

        this.enemyDeploy = picked
            .slice(0, this.enemySlots.length)
            .map(enemy => ({ data: enemy, level: this.enemyLevelOverride ?? enemy.level }));

        await Promise.all(
            this.enemySlots.map(async (slot, index) => {
                const d = this.enemyDeploy[index];
                if (d) await slot.setUnit(d.data, d.level);
            })
        );
        this.updateLevelLabels();

        this.refreshTurnBar();
        this.selectedEnemyIndex = 0;
        this.updateEnemyTargetMarkers(false);
        this.refreshEnemyCooldownIcons();
    }

    /** Chỉ số hiển thị trên dock: đã cộng buff/debuff đang có của nhân vật đang chọn (vd. Tăng DPS). */
    private dockStats(data: CharacterData, level: number): ReturnType<typeof statsAtLevel> {
        const slot = this.playerSlot;
        const mods = slot.data === data ? slot.modifiers : [];
        return effectiveStats(statsAtLevel(data, level), data.type, mods);
    }

    /** Mô tả ngắn / đầy đủ của từng ô skill (đánh thường, skill 1, skill 2). */
    private skillTexts(
        data: CharacterData,
        level: number,
        resolvedSkills: readonly SkillData[]
    ): Record<string, { desc: string; fullDesc: string }> {
        const stats = this.dockStats(data, level);
        const fmt = (n: number): string => Math.round(n).toLocaleString('en-US');
        const out: Record<string, { desc: string; fullDesc: string }> = {
            attack: {
                desc: `Gây ${fmt(stats.dps)} sát thương · Hồi ${NORMAL_ATTACK_MINERAL} mineral`,
                fullDesc:
                    `Mục tiêu: ${TARGET_LABELS.enemy}\n` +
                    `Gây ${fmt(stats.dps)} sát thương lên 1 kẻ địch.\n` +
                    `Hồi ${NORMAL_ATTACK_MINERAL} mineral. Không tốn mineral, không hồi chiêu.`,
            },
        };
        resolvedSkills.forEach((skill, idx) => {
            out[idx === 0 ? 'skill1' : 'skill2'] = {
                desc: this.describeSkillOutput(skill, stats, data, level),
                fullDesc: this.describeSkillFull(skill, stats, data, level),
            };
        });
        return out;
    }

    private resolveCharacterSkills(data: CharacterData, level: number): SkillData[] {
        return data.skill
            .map(id => this.gameData.skills.find(s => s.id === id))
            .filter((s): s is SkillData => s !== undefined)
            .map(s => new Skill(s).atLevel(level))
            .slice(0, 2);
    }

    /** Cập nhật số liệu trên dock khi buff/debuff của nhân vật đang chọn thay đổi (không dựng lại ô). */
    private refreshSkillTexts(): void {
        const slot = this.playerSlot;
        const data = slot.data;
        if (!data || !this.gameData) return;
        const level = slot.level;
        this.skillBar.updateTexts(this.skillTexts(data, level, this.resolveCharacterSkills(data, level)));
    }

    private async renderCharacterSkills(data: CharacterData, level: number): Promise<void> {
        const token = ++this.skillBarRevision;

        const resolvedSkills = this.resolveCharacterSkills(data, level);
        const texts = this.skillTexts(data, level, resolvedSkills);

        // Dock chỉ hiện tên, mineral tiêu thụ và hồi chiêu; chi tiết hiện khi bấm chọn
        const slots: SkillBarSlot[] = [
            {
                key: 'attack',
                title: 'Đánh Thường',
                meta: 'Cost 0 · CD 0',
                desc: texts.attack!.desc,
                fullDesc: texts.attack!.fullDesc,
                cooldown: 0,
                onTap: () => this.selectSkillForTargeting('attack', 'attack'),
            },
        ];

        resolvedSkills.forEach((skill, idx) => {
            const slotKey = idx === 0 ? 'skill1' : 'skill2';
            const action: CharacterAnimationAction = slotKey;
            slots.push({
                key: slotKey,
                title: skill.name,
                meta: `Cost ${skill.cost} · CD ${skill.cooldown}`,
                desc: texts[slotKey]!.desc,
                fullDesc: texts[slotKey]!.fullDesc,
                icon: skill.asset || undefined,
                cost: skill.cost,
                cooldown: this.skillCooldowns.get(slotKey) ?? 0,
                onTap: () => this.selectSkillForTargeting(slotKey, action, skill),
            });
        });

        if (this.destroyed || token !== this.skillBarRevision) return;
        await this.skillBar.setSlots(slots);
        if (this.destroyed || token !== this.skillBarRevision) return;
        this.skillBar.setSelected(this.pendingAction?.slotKey ?? null);
    }

    /**
     * Mô tả ngắn đã tính sẵn từ chỉ số người dùng skill (chưa trừ giáp của mục tiêu):
     * sát thương / sát thương theo lượt / hồi máu / khiên. Skill không có gì để tính thì dùng mô tả gốc.
     */
    private describeSkillOutput(
        skill: SkillData,
        stats: ReturnType<typeof statsAtLevel>,
        caster: CharacterData,
        level: number
    ): string {
        const fmt = (n: number): string => Math.round(n).toLocaleString('en-US');
        const parts: string[] = [];

        let instant = 0;
        for (const spec of skill.effects) {
            const def = this.gameData.effects.find(e => e.id === spec.effect_id);
            if (!def || def.kind !== 'damage') continue;
            const target = effectTarget(spec, def);
            if (target !== 'enemy' && target !== 'all_enemies') continue;

            const value = new Effect(def).resolve(spec, stats);
            if (def.periodic) {
                const turns = Math.round(spec.turns ?? def.turns ?? 0);
                parts.push(`${fmt(value)}/lượt (${turns} lượt)`);
            } else {
                instant += value;
            }
        }
        if (instant > 0) parts.unshift(`Gây ${fmt(instant)} sát thương`);

        for (const spec of skill.effects) {
            const def = this.gameData.effects.find(e => e.id === spec.effect_id);
            if (!def || def.kind !== 'mineral_restore') continue;
            const amount = Math.round(new Effect(def).resolve(spec, stats));
            parts.push(
                def.periodic
                    ? `Hồi ${amount} mineral/lượt (${Math.round(spec.turns ?? def.turns ?? 0)} lượt)`
                    : `Hồi ${amount} mineral`
            );
        }

        const casterMods = this.playerSlot.data === caster ? this.playerSlot.modifiers : [];
        const support = this.computeAllySupportEffects(caster, level, skill, casterMods);
        if (support.healAmount > 0) parts.push(`Hồi ${fmt(support.healAmount)} HP`);
        if (support.shieldAmount > 0) parts.push(`Khiên ${fmt(support.shieldAmount)}`);

        if (parts.length > 0) return parts.join(' · ');
        return skill.description || 'Bấm để chọn mục tiêu';
    }

    /** Mô tả đầy đủ của skill: số liệu đã tính, mô tả gốc và danh sách hiệu ứng (hiện khi chọn skill). */
    private describeSkillFull(
        skill: SkillData,
        stats: ReturnType<typeof statsAtLevel>,
        caster: CharacterData,
        level: number
    ): string {
        const mixedEnemy =
            this.skillHasEnemyTarget(skill, 'enemy') && this.skillHasEnemyTarget(skill, 'all_enemies');
        const targetLabel = mixedEnemy
            ? `${TARGET_LABELS.enemy} + ${TARGET_LABELS.all_enemies}`
            : TARGET_LABELS[this.resolveSkillTargets(skill).primaryTarget];
        const lines: string[] = [`Mục tiêu: ${targetLabel}`];
        const output = this.describeSkillOutput(skill, stats, caster, level);
        if (output) lines.push(output);
        const base = skill.description?.trim();
        if (base && base !== output) lines.push(base);
        for (const spec of skill.effects) {
            const def = this.gameData.effects.find(e => e.id === spec.effect_id);
            if (!def || def.kind === 'damage' || def.kind === 'heal' || def.kind === 'shield') continue;
            const turns = Math.round(spec.turns ?? def.turns ?? 0);
            const detail = def.description?.trim();
            lines.push(`• ${def.name}${turns > 0 ? ` (${turns} lượt)` : ''}${detail ? `: ${detail}` : ''}`);
        }
        return lines.join('\n');
    }

    private toggleInfoPanel(inspectKey: string, slot: UnitSlot, factionLabel: string): void {
        this.sidebar.toggle(inspectKey, slot, factionLabel);
    }

    private hideInfoPanel(): void {
        this.sidebar.hide();
    }

    private resolveRoster(): void {
        const catalogMap = new Map(this.gameData.characters.map(c => [c.id, c]));
        const ownedList = this.player.characters;

        if (TEST_ALL_CHARACTERS) {
            this.entries = this.gameData.characters.map(data => ({
                key: `catalog:${data.id}`,
                data,
                level: data.level,
            }));
            this.isFromFallback = true;
            return;
        }

        const mapped: RosterEntry[] = [];
        for (const owned of ownedList) {
            const data = catalogMap.get(owned.characterId);
            if (!data) continue;
            mapped.push({
                key: owned.instanceId,
                owned,
                data,
                level: owned.level,
            });
        }

        if (mapped.length > 0) {
            this.entries = mapped;
            this.isFromFallback = false;
        } else {
            this.entries = this.gameData.characters.map(data => ({
                key: `catalog:${data.id}`,
                data,
                level: data.level,
            }));
            this.isFromFallback = true;
        }
    }

    private async buildRosterUI(): Promise<void> {
        const btnWidth = ROSTER_BTN_W;
        const btnHeight = ROSTER_BTN_H;
        const toggleBg = new Graphics()
            .roundRect(0, 0, btnWidth, btnHeight, 14)
            .fill(0x234078)
            .stroke({ width: 2, color: 0x5c8df6 });

        this.toggleRosterLabel = new Text({
            text: 'Đổi Nhân Vật ▲',
            style: {
                fontFamily: 'LineBold, sans-serif',
                fontSize: 22,
                fill: 0xffffff,
            },
        });
        this.toggleRosterLabel.anchor.set(0.5);
        this.toggleRosterLabel.position.set(btnWidth / 2, btnHeight / 2);

        this.toggleRosterBtn.addChild(toggleBg, this.toggleRosterLabel);
        this.toggleRosterBtn.position.set(SAFE_MARGIN, GAME_HEIGHT - btnHeight - BOTTOM_MARGIN);
        this.toggleRosterBtn.eventMode = 'static';
        this.toggleRosterBtn.cursor = 'pointer';
        this.toggleRosterBtn.on('pointertap', () => this.setRosterOpen(!this.isRosterOpen));
        this.customizeControls.push(this.toggleRosterBtn);

        const barHeight = ROSTER_DRAWER_H;
        const barY = GAME_HEIGHT - barHeight;

        const panelBg = new Graphics()
            .rect(0, barY, GAME_WIDTH, barHeight)
            .fill({ color: 0x0d1018, alpha: 0.96 })
            .stroke({ width: 2, color: 0x3b486b });
        panelBg.eventMode = 'static';
        this.rosterDrawer.addChild(panelBg);

        const headerText = this.isFromFallback
            ? TEST_ALL_CHARACTERS
                ? `Chế độ test — toàn bộ nhân vật trong game-data (${this.entries.length}):`
                : 'localStorage (game.player) chưa có nhân vật — chọn từ danh sách mẫu:'
            : `Nhân vật của bạn trong localStorage (${this.entries.length}):`;

        const header = new Text({
            text: headerText,
            style: {
                fontFamily: 'LineBold, sans-serif',
                fontSize: 22,
                fill: this.isFromFallback ? 0xf6c453 : 0xa9b7d6,
            },
        });
        header.position.set(50, barY + 14);
        this.rosterDrawer.addChild(header);

        const cardWidth = 170;
        const cardHeight = 180;
        const gap = 22;
        const startX = 50;
        const startY = barY + 52;

        await Promise.all(
            this.entries.map(async (entry, idx) => {
                const card = await this.createCharacterCard(entry, cardWidth, cardHeight);
                if (this.destroyed) {
                    card.destroy({ children: true });
                    return;
                }
                card.position.set(startX + idx * (cardWidth + gap), startY);
                this.cardContainers.set(entry.key, card);
                this.rosterDrawer.addChild(card);
            })
        );

        this.rosterDrawer.visible = false;
        this.rosterLayer.addChild(this.rosterDrawer, this.toggleRosterBtn);
    }

    private setRosterOpen(open: boolean): void {
        this.isRosterOpen = open;
        this.rosterDrawer.visible = open;
        this.toggleRosterLabel.text = open ? 'Đóng Chọn NV ▼' : 'Đổi Nhân Vật ▲';
        this.toggleRosterBtn.y = open
            ? GAME_HEIGHT - ROSTER_DRAWER_H - ROSTER_BTN_H - 12
            : GAME_HEIGHT - ROSTER_BTN_H - BOTTOM_MARGIN;
    }

    private async createCharacterCard(
        entry: RosterEntry,
        width: number,
        height: number
    ): Promise<Container> {
        const card = new Container();
        card.eventMode = 'static';
        card.cursor = 'pointer';

        const frame = new Graphics();
        frame.label = 'frame';
        this.drawCardFrame(frame, width, height, false);
        card.addChild(frame);

        const assets = characterAssets(entry.data.id);
        try {
            const thumbTex = await Assets.load<Texture>(assets.thumb);
            if (!this.destroyed) {
                const thumb = new Sprite(thumbTex);
                thumb.anchor.set(0.5);
                const maxThumb = 104;
                const s = Math.min(maxThumb / thumbTex.width, maxThumb / thumbTex.height);
                thumb.scale.set(s);
                thumb.position.set(width / 2, 64);
                card.addChild(thumb);
            }
        } catch {
            // Bỏ qua nếu thiếu thumbnail
        }

        try {
            const elTex = await Assets.load<Texture>(ELEMENT_ASSETS[entry.data.element]);
            if (!this.destroyed) {
                const elIcon = new Sprite(elTex);
                elIcon.width = 28;
                elIcon.height = 28;
                elIcon.position.set(10, 10);
                card.addChild(elIcon);
            }
        } catch {
            // Bỏ qua nếu thiếu icon hệ
        }

        const lvLabel = new Text({
            text: `Lv.${entry.level}`,
            style: {
                fontFamily: 'LineBold, sans-serif',
                fontSize: 18,
                fill: 0xffd166,
            },
        });
        lvLabel.anchor.set(1, 0);
        lvLabel.position.set(width - 10, 10);
        card.addChild(lvLabel);

        const nameLabel = new Text({
            text: entry.data.name,
            style: {
                fontFamily: 'LineBold, sans-serif',
                fontSize: 18,
                fill: 0xffffff,
                wordWrap: true,
                wordWrapWidth: width - 16,
                align: 'center',
            },
        });
        nameLabel.anchor.set(0.5, 1);
        nameLabel.position.set(width / 2, height - 10);
        card.addChild(nameLabel);

        card.on('pointertap', () => {
            if (this.isActionBusy) return;
            this.cancelPendingAction();
            void this.selectEntry(entry);
            this.setRosterOpen(false);
        });

        return card;
    }

    private drawCardFrame(
        g: Graphics,
        width: number,
        height: number,
        selected: boolean
    ): void {
        g.clear()
            .roundRect(0, 0, width, height, 14)
            .fill(selected ? 0x263554 : 0x1a2030)
            .stroke({
                width: selected ? 4 : 2,
                color: selected ? 0xffd166 : 0x3b486b,
            });
    }

    /** Chọn nhân vật từ danh sách: đặt vào ô đang điều khiển (đã đứng ô khác thì chuyển sang ô đó). */
    private async selectEntry(entry: RosterEntry): Promise<void> {
        if (this.isActionBusy || this.simOn) return;
        const existing = this.slotEntries.findIndex(e => e?.key === entry.key);
        if (existing >= 0) {
            await this.setActiveSlot(existing);
            return;
        }

        this.clearPendingStateOnly();
        this.slotEntries[this.activeIdx] = entry;
        this.skillCooldowns.clear();

        if (this.sidebar.isInspecting('player:')) {
            this.hideInfoPanel();
        }
        this.refreshCardFrames();

        await Promise.all([
            this.playerSlot.setUnit(entry.data, this.levelOf(entry)),
            this.renderCharacterSkills(entry.data, this.levelOf(entry)),
        ]);
        this.refreshActiveMarker();
        this.refreshTurnBar();
    }

    private pickRandomItems<T>(source: readonly T[], count: number): T[] {
        const copy = [...source];
        const result: T[] = [];
        for (let i = 0; i < count; i++) {
            if (copy.length === 0) {
                result.push(source[Math.floor(Math.random() * source.length)]!);
            } else {
                const idx = Math.floor(Math.random() * copy.length);
                result.push(copy.splice(idx, 1)[0]!);
            }
        }
        return result;
    }

    override destroy(): void {
        if (this.destroyed) return;
        this.sidebar?.hide();
        ++this.skillBarRevision;
        for (const slot of this.playerSlots) slot.dispose();
        for (const slot of this.enemySlots) slot.dispose();
        this.cardContainers.clear();
        super.destroy({ children: true });
    }
}
