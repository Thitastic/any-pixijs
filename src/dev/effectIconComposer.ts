import {
    EFFECT_BG_ASSETS,
    resolveEffectCategory,
    type EffectDefinition,
    type EffectVisualCategory,
} from '../game/models';
import { assetURL, publicPath } from './asset-picker';

export interface EffectIconComposeConfig {
    category: EffectVisualCategory;
    scale: number;
    offsetX: number;
    offsetY: number;
    rotation: number;
    opacity: number;
    iconUrl: string;
}

export type EffectWithCompose = EffectDefinition & {
    iconCompose?: Omit<EffectIconComposeConfig, 'iconUrl'>;
};

const DEFAULT_TRANSFORM: Omit<EffectIconComposeConfig, 'category' | 'iconUrl'> = {
    scale: 0.72,
    offsetX: 0,
    offsetY: 0,
    rotation: 0,
    opacity: 1,
};

// ── Lưu icon đã chọn vào localStorage ─────────────────────────────────────
export const ICON_STORE_KEY = 'effect-icon-composer-v1';
/** Chỉ lưu kèm ảnh xem trước (data URL) nếu file nhỏ hơn mức này để không đầy localStorage. */
const MAX_PREVIEW_BYTES = 256 * 1024;

export interface SavedEffectIcon {
    /** Đường dẫn đã xử lý, vd /res/effects/fire.png */
    path: string;
    /** Ảnh xem trước (data URL) để vẫn hiện được khi file chưa nằm trong public/. */
    preview?: string;
    savedAt: number;
}
type IconStore = Record<string, SavedEffectIcon>;

function readIconStore(): IconStore {
    try {
        const raw = localStorage.getItem(ICON_STORE_KEY);
        const parsed: unknown = raw ? JSON.parse(raw) : {};
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
        const store: IconStore = {};
        for (const [id, v] of Object.entries(parsed as Record<string, unknown>)) {
            const item = v as Partial<SavedEffectIcon> | null;
            if (item && typeof item.path === 'string' && item.path) {
                store[id] = {
                    path: item.path,
                    preview: typeof item.preview === 'string' ? item.preview : undefined,
                    savedAt: typeof item.savedAt === 'number' ? item.savedAt : 0,
                };
            }
        }
        return store;
    } catch {
        return {};
    }
}

function writeIconStore(store: IconStore): boolean {
    try {
        localStorage.setItem(ICON_STORE_KEY, JSON.stringify(store));
        return true;
    } catch (err) {
        console.warn('Không lưu được icon vào localStorage', err);
        return false;
    }
}

/** Đọc icon đã lưu của một effect (nếu có). */
export function getSavedEffectIcon(effectId: string): SavedEffectIcon | undefined {
    return readIconStore()[effectId];
}

/** Chuẩn hoá đường dẫn: "D:\\proj\\public\\res\\a.png" hoặc "public/res/a.png" -> "/res/a.png". */
function normalizeIconPath(value: string): string {
    const v = value.trim();
    if (!v || /^(data:|https?:|blob:)/i.test(v)) return v;
    const pub = publicPath(v);
    return pub ? assetURL(pub) : v;
}

function readFileAsDataUrl(file: File): Promise<string | undefined> {
    return new Promise(resolve => {
        if (file.size > MAX_PREVIEW_BYTES) {
            resolve(undefined);
            return;
        }
        const reader = new FileReader();
        reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : undefined);
        reader.onerror = () => resolve(undefined);
        reader.readAsDataURL(file);
    });
}

function loadHtmlImage(src: string): Promise<HTMLImageElement | null> {
    return new Promise(resolve => {
        if (!src) {
            resolve(null);
            return;
        }
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => resolve(img);
        img.onerror = () => resolve(null);
        img.src = src;
    });
}

export function getEffectComposeConfig(eff: EffectDefinition): EffectIconComposeConfig {
    const ext = eff as EffectWithCompose;
    return {
        category: ext.iconCompose?.category ?? resolveEffectCategory(eff.kind),
        scale: ext.iconCompose?.scale ?? DEFAULT_TRANSFORM.scale,
        offsetX: ext.iconCompose?.offsetX ?? DEFAULT_TRANSFORM.offsetX,
        offsetY: ext.iconCompose?.offsetY ?? DEFAULT_TRANSFORM.offsetY,
        rotation: ext.iconCompose?.rotation ?? DEFAULT_TRANSFORM.rotation,
        opacity: ext.iconCompose?.opacity ?? DEFAULT_TRANSFORM.opacity,
        iconUrl: eff.asset || `/res/effects/${eff.id}.png`,
    };
}

/**
 * Tạo DOM element ghép chồng Background + Icon lõi bằng CSS để hiển thị trực tiếp ở UI / Preview / Game
 */
export function createComposedEffectIcon(eff: EffectDefinition, size = 48): HTMLElement {
    const cfg = getEffectComposeConfig(eff);
    const wrap = document.createElement('span');
    wrap.className = 'composed-effect-icon';
    wrap.style.cssText = `position:relative;display:inline-block;width:${size}px;height:${size}px;flex:0 0 ${size}px;overflow:hidden;border-radius:6px;vertical-align:middle;`;

    const bg = document.createElement('img');
    bg.src = EFFECT_BG_ASSETS[cfg.category];
    bg.alt = cfg.category;
    bg.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;object-fit:contain;pointer-events:none;';
    wrap.append(bg);

    if (eff.asset) {
        const fg = document.createElement('img');
        const ratio = size / 128;
        fg.src = eff.asset;
        fg.alt = eff.name;
        fg.onerror = () => fg.remove();
        fg.style.cssText = [
            'position:absolute',
            'left:50%',
            'top:50%',
            `width:${Math.round(cfg.scale * 100)}%`,
            `height:${Math.round(cfg.scale * 100)}%`,
            'object-fit:contain',
            `opacity:${cfg.opacity}`,
            `transform:translate(calc(-50% + ${(cfg.offsetX * ratio).toFixed(2)}px), calc(-50% + ${(cfg.offsetY * ratio).toFixed(2)}px)) rotate(${cfg.rotation}deg)`,
            'pointer-events:none',
        ].join(';');
        wrap.append(fg);
    }

    return wrap;
}

export interface EffectIconComposerOptions {
    effects: EffectDefinition[];
    initialEffectId?: string;
    onChangeEffect?: (effect: EffectDefinition) => void;
    onStatus?: (message: string) => void;
}

export function mountEffectIconComposer(
    root: HTMLElement,
    options: EffectIconComposerOptions
): { selectEffect: (effectId: string) => void } {
    const { effects, onChangeEffect, onStatus } = options;

    let selectedId =
        options.initialEffectId && effects.some(e => e.id === options.initialEffectId)
            ? options.initialEffectId
            : (effects[0]?.id ?? '');

    root.replaceChildren();
    const wrapper = document.createElement('div');
    wrapper.className = 'effect-composer';
    wrapper.innerHTML = `
        <div class="effect-composer-header">
            <div>
                <h2>Ghép Icon Hiệu Ứng (Background + Icon lõi)</h2>
                <small class="muted">Lưu trực tiếp thông số nền & tọa độ icon vào Effect (đường dẫn icon đã chọn được lưu vào LocalStorage và tự nạp lại vào khung Background)</small>
            </div>
            <div class="row" style="margin:0;">
                <label style="flex-direction:row;align-items:center;gap:8px;">
                    <span>Hiệu ứng:</span>
                    <select data-role="effect-select" style="min-width:240px;"></select>
                </label>
            </div>
        </div>

        <div class="effect-composer-stage">
            <div class="effect-composer-main-preview">
                <canvas data-role="main-canvas" width="128" height="128"></canvas>
                <small data-role="size-label" class="muted">128×128px</small>
            </div>
            <div class="effect-composer-mini-list">
                <div>
                    <canvas data-role="preview-48" width="48" height="48"></canvas>
                    <small class="muted">48px</small>
                </div>
                <div>
                    <canvas data-role="preview-32" width="32" height="32"></canvas>
                    <small class="muted">32px</small>
                </div>
                <div>
                    <canvas data-role="preview-24" width="24" height="24"></canvas>
                    <small class="muted">24px</small>
                </div>
            </div>
        </div>

        <fieldset>
            <legend>1. Chọn Background theo loại hiệu ứng</legend>
            <div class="row" data-role="bg-buttons">
                <button type="button" data-cat="buff" class="effect-bg-btn">
                    <img src="${EFFECT_BG_ASSETS.buff}" alt="buff" />
                    <span>Buff (green-bg.png)</span>
                </button>
                <button type="button" data-cat="debuff" class="effect-bg-btn">
                    <img src="${EFFECT_BG_ASSETS.debuff}" alt="debuff" />
                    <span>Debuff (red-bg.png)</span>
                </button>
                <button type="button" data-cat="control" class="effect-bg-btn">
                    <img src="${EFFECT_BG_ASSETS.control}" alt="control" />
                    <span>Control (purple-bg.png)</span>
                </button>
            </div>
        </fieldset>

        <fieldset>
            <legend>2. Đường dẫn Icon lõi (PNG / SVG nền trong suốt trong public/)</legend>
            <div class="grid">
                <label>
                    <span>Chọn file trong thư mục dự án (lấy tên file)</span>
                    <input data-role="file-input" type="file" accept="image/*" />
                </label>
                <label>
                    <span>Đường dẫn asset icon lõi</span>
                    <input data-role="url-input" type="text" placeholder="/res/effects/..." />
                </label>
            </div>
        </fieldset>

        <fieldset>
            <legend>3. Căn chỉnh Icon trên Background</legend>
            <div class="grid">
                <label>
                    <span data-label="scale">Scale: 72%</span>
                    <input data-slider="scale" type="range" min="0.2" max="1.4" step="0.02" value="0.72" />
                </label>
                <label>
                    <span data-label="rotation">Xoay (Rotate): 0°</span>
                    <input data-slider="rotation" type="range" min="-180" max="180" step="5" value="0" />
                </label>
                <label>
                    <span data-label="offsetX">Vị trí X: 0px</span>
                    <input data-slider="offsetX" type="range" min="-40" max="40" step="1" value="0" />
                </label>
                <label>
                    <span data-label="offsetY">Vị trí Y: 0px</span>
                    <input data-slider="offsetY" type="range" min="-40" max="40" step="1" value="0" />
                </label>
                <label>
                    <span data-label="opacity">Độ mờ (Opacity): 100%</span>
                    <input data-slider="opacity" type="range" min="0.1" max="1" step="0.05" value="1" />
                </label>
            </div>
        </fieldset>

        <div class="row">
            <button type="button" data-action="reset">Reset căn chỉnh</button>
        </div>
        <p data-role="status" class="muted" aria-live="polite" style="margin:6px 0 0;"></p>
    `;
    root.append(wrapper);

    const effectSelect = wrapper.querySelector('[data-role="effect-select"]') as HTMLSelectElement;
    const mainCanvas = wrapper.querySelector('[data-role="main-canvas"]') as HTMLCanvasElement;
    const sizeLabel = wrapper.querySelector('[data-role="size-label"]') as HTMLElement;
    const previewCanvases = [48, 32, 24].map(
        s => wrapper.querySelector(`[data-role="preview-${s}"]`) as HTMLCanvasElement
    );
    const bgButtons = Array.from(
        wrapper.querySelectorAll('[data-role="bg-buttons"] button')
    ) as HTMLButtonElement[];
    const fileInput = wrapper.querySelector('[data-role="file-input"]') as HTMLInputElement;
    const urlInput = wrapper.querySelector('[data-role="url-input"]') as HTMLInputElement;
    const statusEl = wrapper.querySelector('[data-role="status"]') as HTMLElement;

    for (const eff of effects) {
        const opt = document.createElement('option');
        opt.value = eff.id;
        opt.textContent = `${eff.id} · ${eff.name} (${eff.kind})`;
        effectSelect.append(opt);
    }

    const notify = (msg: string) => {
        statusEl.textContent = msg;
        onStatus?.(msg);
    };

    const getCurrentEffect = () => effects.find(e => e.id === selectedId);

    // Icon đã chọn được lưu theo từng effect trong localStorage
    const iconStore = readIconStore();

    const saveIcon = (effectId: string, path: string, preview?: string) => {
        if (!path) {
            delete iconStore[effectId];
        } else {
            const prev = iconStore[effectId];
            iconStore[effectId] = {
                path,
                preview: preview ?? (prev?.path === path ? prev.preview : undefined),
                savedAt: Date.now(),
            };
        }
        if (!writeIconStore(iconStore) && iconStore[effectId]?.preview) {
            // Có thể do đầy dung lượng: thử lại chỉ với đường dẫn
            iconStore[effectId]!.preview = undefined;
            writeIconStore(iconStore);
        }
    };

    /** Effect chưa có icon mà từng lưu icon -> nạp lại vào effect (và hiện lên khung background). */
    const restoreSavedIcon = (eff: EffectDefinition): boolean => {
        const saved = iconStore[eff.id];
        if (!saved || eff.asset) return false;
        eff.asset = saved.path;
        onChangeEffect?.(eff);
        notify(`Đã tải icon đã lưu: ${saved.path}`);
        return true;
    };

    const syncControlsFromEffect = () => {
        const eff = getCurrentEffect();
        if (!eff) return;
        effectSelect.value = eff.id;
        const cfg = getEffectComposeConfig(eff);
        urlInput.value = eff.asset ?? '';

        for (const btn of bgButtons) {
            btn.classList.toggle('active', btn.dataset.cat === cfg.category);
        }

        const keys = ['scale', 'rotation', 'offsetX', 'offsetY', 'opacity'] as const;
        for (const k of keys) {
            const slider = wrapper.querySelector(`[data-slider="${k}"]`) as HTMLInputElement;
            slider.value = String(cfg[k]);
        }
        (wrapper.querySelector('[data-label="scale"]') as HTMLElement).textContent =
            `Scale: ${Math.round(cfg.scale * 100)}%`;
        (wrapper.querySelector('[data-label="rotation"]') as HTMLElement).textContent =
            `Xoay (Rotate): ${cfg.rotation}°`;
        (wrapper.querySelector('[data-label="offsetX"]') as HTMLElement).textContent =
            `Vị trí X: ${cfg.offsetX}px`;
        (wrapper.querySelector('[data-label="offsetY"]') as HTMLElement).textContent =
            `Vị trí Y: ${cfg.offsetY}px`;
        (wrapper.querySelector('[data-label="opacity"]') as HTMLElement).textContent =
            `Độ mờ (Opacity): ${Math.round(cfg.opacity * 100)}%`;
    };

    let renderToken = 0;
    const renderCanvas = async () => {
        const eff = getCurrentEffect();
        if (!eff) return;
        const token = ++renderToken;
        const cfg = getEffectComposeConfig(eff);
        const [bgImg, loadedFg] = await Promise.all([
            loadHtmlImage(EFFECT_BG_ASSETS[cfg.category]),
            loadHtmlImage(eff.asset ?? ''),
        ]);
        // File chưa có ở đường dẫn public -> dùng ảnh xem trước đã lưu cùng đường dẫn
        let fgImg = loadedFg;
        const saved = iconStore[eff.id];
        if (!fgImg && saved?.preview && saved.path === eff.asset) {
            fgImg = await loadHtmlImage(saved.preview);
        }
        if (token !== renderToken) return;

        const size = bgImg ? Math.max(bgImg.naturalWidth, bgImg.naturalHeight, 64) : 128;
        mainCanvas.width = size;
        mainCanvas.height = size;
        sizeLabel.textContent = `${size}×${size}px`;

        const ctx = mainCanvas.getContext('2d');
        if (!ctx) return;
        ctx.clearRect(0, 0, size, size);

        if (bgImg) {
            ctx.drawImage(bgImg, 0, 0, size, size);
        }

        if (fgImg) {
            ctx.save();
            ctx.globalAlpha = cfg.opacity;
            ctx.translate(size / 2 + cfg.offsetX, size / 2 + cfg.offsetY);
            ctx.rotate((cfg.rotation * Math.PI) / 180);

            const ratio = Math.min(size / fgImg.naturalWidth, size / fgImg.naturalHeight);
            const drawW = fgImg.naturalWidth * ratio * cfg.scale;
            const drawH = fgImg.naturalHeight * ratio * cfg.scale;
            ctx.drawImage(fgImg, -drawW / 2, -drawH / 2, drawW, drawH);
            ctx.restore();
        }

        for (const mini of previewCanvases) {
            const mCtx = mini.getContext('2d');
            if (!mCtx) continue;
            mCtx.clearRect(0, 0, mini.width, mini.height);
            mCtx.drawImage(mainCanvas, 0, 0, mini.width, mini.height);
        }
    };

    const updateEffect = (patch: Partial<EffectIconComposeConfig>, preview?: string) => {
        const eff = getCurrentEffect() as EffectWithCompose | undefined;
        if (!eff) return;
        const current = getEffectComposeConfig(eff);

        if (patch.iconUrl !== undefined) {
            eff.asset = patch.iconUrl;
            saveIcon(eff.id, patch.iconUrl, preview);
        }

        eff.iconCompose = {
            category: patch.category ?? current.category,
            scale: patch.scale ?? current.scale,
            offsetX: patch.offsetX ?? current.offsetX,
            offsetY: patch.offsetY ?? current.offsetY,
            rotation: patch.rotation ?? current.rotation,
            opacity: patch.opacity ?? current.opacity,
        };

        onChangeEffect?.(eff);
        syncControlsFromEffect();
        void renderCanvas();
    };

    effectSelect.addEventListener('change', () => {
        selectedId = effectSelect.value;
        statusEl.textContent = '';
        const eff = getCurrentEffect();
        if (eff && !restoreSavedIcon(eff)) onChangeEffect?.(eff);
        syncControlsFromEffect();
        void renderCanvas();
    });

    for (const btn of bgButtons) {
        btn.addEventListener('click', () => {
            updateEffect({ category: btn.dataset.cat as EffectVisualCategory });
        });
    }

    fileInput.addEventListener('change', async () => {
        const file = fileInput.files?.[0];
        fileInput.value = '';
        if (!file) return;
        const path = `/res/effects/${file.name}`;
        const preview = await readFileAsDataUrl(file);
        updateEffect({ iconUrl: path }, preview);
        notify(`Đã chọn & lưu đường dẫn icon lõi: ${path}`);
    });

    urlInput.addEventListener('input', () => {
        updateEffect({ iconUrl: urlInput.value.trim() });
    });

    // Gõ/dán xong thì chuẩn hoá (vd đường dẫn Windows có "public\\") rồi lưu lại
    urlInput.addEventListener('change', () => {
        const normalized = normalizeIconPath(urlInput.value);
        if (normalized !== urlInput.value.trim()) updateEffect({ iconUrl: normalized });
        if (normalized) notify(`Đã lưu đường dẫn icon lõi: ${normalized}`);
    });

    for (const key of ['scale', 'rotation', 'offsetX', 'offsetY', 'opacity'] as const) {
        const slider = wrapper.querySelector(`[data-slider="${key}"]`) as HTMLInputElement;
        slider.addEventListener('input', () => {
            updateEffect({ [key]: parseFloat(slider.value) });
        });
    }

    wrapper.querySelector('[data-action="reset"]')?.addEventListener('click', () => {
        updateEffect({ ...DEFAULT_TRANSFORM });
        notify('Đã đặt lại thông số căn chỉnh.');
    });

    const initial = getCurrentEffect();
    if (initial) restoreSavedIcon(initial);
    syncControlsFromEffect();
    void renderCanvas();

    return {
        selectEffect(effectId: string) {
            if (!effects.some(e => e.id === effectId)) return;
            selectedId = effectId;
            statusEl.textContent = '';
            const eff = getCurrentEffect();
            if (eff) restoreSavedIcon(eff);
            syncControlsFromEffect();
            void renderCanvas();
        },
    };
}