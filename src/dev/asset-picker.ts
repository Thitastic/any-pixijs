// Browser-safe path picker: indexes names only, never reads file bytes.
export function publicPath(value: string): string | null {
    const s = value.trim().replace(/\\/g, '/');
    if (!s) return '';
    const parts = s.split('/');
    const index = parts.findIndex(p => p.toLowerCase() === 'public');
    const relative = index >= 0 ? parts.slice(index + 1) : s.startsWith('/') && !s.startsWith('//') ? parts.slice(1) : null;
    if (!relative?.length || relative.some(p => !p || p === '.' || p === '..' || /[:?#]/.test(p))) return null;
    return 'public/' + relative.join('/');
}
export function assetURL(path: string): string {
    return path ? '/' + path.slice('public/'.length) : '';
}
let indexed: string[] = [];
export interface AssetPickerOptions { imageOnly?: boolean; defaultDirectory?: string; }
const isImage = (path: string) => /\.(png|jpe?g|webp|gif|svg|avif|bmp)$/i.test(path);
export function selectedImagePath(name: string, directory: string): string | null {
    if (!name || /[\\/]/.test(name) || !isImage(name)) return null;
    return publicPath(directory.replace(/\/$/, '') + '/' + name);
}
export function mountAssetPicker(parent: HTMLElement, value: string, onChange: (url: string) => void, options: AssetPickerOptions = {}): void {
    const box = document.createElement('div');
    box.style.cssText = 'display:grid;gap:8px;grid-column:1/-1;min-width:0';
    const label = document.createElement('label'); label.textContent = options.imageOnly ? 'Icon (file ảnh)' : 'Asset path';
    const input = document.createElement('input');
    input.value = publicPath(value) ?? (options.imageOnly && options.defaultDirectory ? selectedImagePath(value, options.defaultDirectory) : null) ?? value;
    input.placeholder = 'public/res/...';
    label.append(input); box.append(label);
    const note = document.createElement('small');
    note.textContent = 'Chọn thư mục public một lần, sau đó chọn asset theo tên. Không upload file.';
    const apply = (raw: string) => {
        const path = publicPath(raw) ?? (options.imageOnly && options.defaultDirectory ? selectedImagePath(raw, options.defaultDirectory) : null);
        if (path === null) { note.textContent = 'Đường dẫn phải nằm trong public hoặc là URL /res/...'; return; }
        if (options.imageOnly && path && !isImage(path)) { note.textContent = 'Chọn file ảnh có đuôi .png, .jpg, .webp...'; return; }
        input.value = path; note.textContent = 'Đường dẫn lưu trong JSON: ' + assetURL(path); onChange(assetURL(path));
    };
    input.onchange = () => apply(input.value);
    const folder = document.createElement('input'); folder.type = 'file'; folder.multiple = true;
    folder.setAttribute('webkitdirectory', ''); folder.hidden = true;
    const button = document.createElement('button'); button.type = 'button'; button.textContent = options.imageOnly ? 'Chọn thư mục public (icon ở thư mục khác)' : 'Chọn file asset / thư mục public'; button.onclick = () => folder.click();
    const search = document.createElement('input'); search.type = 'search'; search.placeholder = 'Tìm tên hoặc đường dẫn asset...';
    const select = document.createElement('select'); select.size = 6; select.setAttribute('aria-label', 'Danh sách asset');
    const choose = document.createElement('button'); choose.type = 'button'; choose.textContent = 'Dùng asset đã chọn';
    const refresh = () => {
        const query = search.value.toLowerCase();
        const matches = indexed.filter(p => (!options.imageOnly || isImage(p)) && p.toLowerCase().includes(query));
        select.replaceChildren();
        for (const p of matches.slice(0, 300)) { const opt = document.createElement('option'); opt.value = p; opt.textContent = p; select.append(opt); }
        choose.disabled = !matches.length;
        search.disabled = !indexed.length;
        if (matches.length) select.selectedIndex = 0;
        note.textContent = indexed.length ? `${matches.length} kết quả (hiển thị tối đa 300); nhập từ khóa để lọc.` : 'Chọn thư mục public để lập danh sách đường dẫn.';
    };
    folder.onchange = () => {
        const paths = Array.from(folder.files ?? []).map(f => f.webkitRelativePath).filter(p => /(^|\/)public\//i.test(p)).map(publicPath).filter((p): p is string => !!p);
        if (!paths.length) { note.textContent = 'Không tìm thấy file trong public. Hãy chọn đúng thư mục public.'; folder.value = ''; return; }
        indexed = [...new Set(paths)].sort(); search.value = ''; refresh(); folder.value = '';
    };
    search.oninput = refresh;
    choose.onclick = () => { if (select.value) apply(select.value); };
    select.ondblclick = () => { if (select.value) apply(select.value); };
    if (options.imageOnly) {
        const file = document.createElement('input'); file.type = 'file'; file.accept = 'image/*'; file.hidden = true;
        const pick = document.createElement('button'); pick.type = 'button'; pick.textContent = 'Chọn file ảnh'; pick.onclick = () => file.click();
        file.onchange = () => {
            const name = file.files?.[0]?.name; file.value = ''; if (!name) return;
            const path = options.defaultDirectory ? selectedImagePath(name, options.defaultDirectory) : null;
            const matches = indexed.filter(p => p.split('/').pop() === name);
            if (path && (!matches.length || matches.includes(path))) apply(path);
            else if (matches.length === 1) apply(matches[0]!);
            else { search.value = name; refresh(); note.textContent = 'Chọn đúng đường dẫn trong danh sách (hoặc chọn thư mục public).'; }
        };
        box.append(pick, file);
    }
    box.append(button, folder, search, select, choose, note); parent.append(box); refresh();
}
