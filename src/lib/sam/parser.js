class BufferReader {
  constructor(arrayBuffer) {
    this.dv = new DataView(arrayBuffer);
    this.pos = 0;
    this.len = arrayBuffer.byteLength;
  }
  readByte() {
    if (this.pos >= this.len) throw new Error("Unexpected end of SAM file");
    const v = this.dv.getUint8(this.pos);
    this.pos += 1;
    return v;
  }
  readShort() { // signed 16-bit
    const v = this.dv.getInt16(this.pos, true);
    this.pos += 2;
    return v;
  }
  readUShort() { // unsigned 16-bit (dùng cho flagsAndObjectNum)
    const v = this.dv.getUint16(this.pos, true);
    this.pos += 2;
    return v;
  }
  readLong() { // signed 32-bit
    const v = this.dv.getInt32(this.pos, true);
    this.pos += 4;
    return v;
  }
  readString() {
    const len = this.readShort();
    if (len < 0 || this.pos + len > this.len) throw new Error("Invalid SAM string length");
    let s = '';
    for (let i = 0; i < len; i++) s += String.fromCharCode(this.readByte());
    return s;
  }
}

const MAGIC = 0x2E53414D;
const SAM_VERSION = 1;
const TWIPS_PER_PIXEL = 20.0;
const LONG_TO_FLOAT = 65536.0;

const FRAMEFLAGS_REMOVES    = 0x01;
const FRAMEFLAGS_ADDS       = 0x02;
const FRAMEFLAGS_MOVES      = 0x04;
const FRAMEFLAGS_FRAME_NAME = 0x08;

const MOVEFLAGS_ROTATE      = 0x4000;
const MOVEFLAGS_COLOR       = 0x2000;
const MOVEFLAGS_MATRIX      = 0x1000;
const MOVEFLAGS_LONGCOORDS  = 0x0800;

/* 2x3 affine helpers: {a,b,c,d,tx,ty}  =>  x' = a*x + b*y + tx ; y' = c*x + d*y + ty */
function identityM() { return { a:1, b:0, c:0, d:1, tx:0, ty:0 }; }
function matMul(m1, m2) { // m1 applied AFTER m2 (m1 ∘ m2)
  return {
    a:  m1.a*m2.a + m1.b*m2.c,
    b:  m1.a*m2.b + m1.b*m2.d,
    tx: m1.a*m2.tx + m1.b*m2.ty + m1.tx,
    c:  m1.c*m2.a + m1.d*m2.c,
    d:  m1.c*m2.b + m1.d*m2.d,
    ty: m1.c*m2.tx + m1.d*m2.ty + m1.ty,
  };
}

function parseSam(arrayBuffer) {
  const r = new BufferReader(arrayBuffer);

  const magic = r.readLong();
  if ((magic >>> 0) !== MAGIC) {
    throw new Error('File .sam không hợp lệ (sai magic number). Có chắc đây là file Super Animation?');
  }
  const version = r.readLong();
  if (version !== SAM_VERSION) {
    throw new Error(`File .sam có version ${version}, tool này chỉ hỗ trợ version ${SAM_VERSION}.`);
  }

  const animRate = r.readByte();
  const mX = r.readLong() / TWIPS_PER_PIXEL;
  const mY = r.readLong() / TWIPS_PER_PIXEL;
  const mWidth = r.readLong() / TWIPS_PER_PIXEL;
  const mHeight = r.readLong() / TWIPS_PER_PIXEL;

  // ---- bảng ảnh ----
  const numImages = r.readUShort();
  const images = [];
  const M_SCALE = LONG_TO_FLOAT * TWIPS_PER_PIXEL;
  for (let i = 0; i < numImages; i++) {
    const name = r.readString();
    const width = r.readShort();
    const height = r.readShort();
    const m00 =  r.readLong() / M_SCALE;
    const m01 = -r.readLong() / M_SCALE;
    const m10 = -r.readLong() / M_SCALE;
    const m11 =  r.readLong() / M_SCALE;
    const m02 =  r.readShort() / TWIPS_PER_PIXEL;
    const m12 =  r.readShort() / TWIPS_PER_PIXEL;
    images.push({ name, width, height, matrix: { a:m00, b:m01, c:m10, d:m11, tx:m02, ty:m12 } });
  }

  // ---- bảng frame (delta keyframe: ADD / MOVE / REMOVE tích lũy vào map) ----
  const numFrames = r.readUShort();
  if (numFrames <= 0) throw new Error('File .sam không có frame nào hợp lệ.');

  const curObjects = new Map(); // objectNum -> {objectNum,resNum,matrix,color}
  const frames = [];
  const labelsRaw = [];

  for (let f = 0; f < numFrames; f++) {
    const frameFlags = r.readByte();

    if (frameFlags & FRAMEFLAGS_REMOVES) {
      const n = r.readByte();
      for (let i = 0; i < n; i++) {
        const id = r.readShort();
        curObjects.delete(id);
      }
    }

    if (frameFlags & FRAMEFLAGS_ADDS) {
      const n = r.readByte();
      for (let i = 0; i < n; i++) {
        const objNum = r.readShort() & 0x07FF;
        const resNum = r.readByte();
        // ADD có thể xuất hiện lại với cùng object number (resource swap).
        // Đối chiếu SuperAnimCore.cpp gốc (LoadSuperAnimMainDef, nhánh
        // FRAMEFLAGS_ADDS): engine giữ nguyên transform hiện tại của object
        // (không LoadIdentity()) nhưng LUÔN gán lại mColor = (255,255,255,255)
        // — tức reset màu/tint về trắng mỗi lần ADD, kể cả khi object đã tồn
        // tại từ trước. Trước đây code này giữ nguyên color cũ khi resource
        // swap — sai lệch so với gốc, khiến tint áp sai cho resource mới.
        const prev = curObjects.get(objNum);
        if (prev) {
          prev.resNum = resNum;
          prev.color = [255, 255, 255, 255];
        } else {
          curObjects.set(objNum, {
            objectNum: objNum,
            resNum: resNum,
            matrix: identityM(),
            color: [255, 255, 255, 255],
          });
        }
      }
    }

    if (frameFlags & FRAMEFLAGS_MOVES) {
      const n = r.readByte();
      for (let i = 0; i < n; i++) {
        const flagsAndObjNum = r.readUShort();
        const objectNum = flagsAndObjNum & 0x03FF;
        const obj = curObjects.get(objectNum);
        // Consume the entire MOVE record even if its object is missing.

        let rot2x2 = { a:1, b:0, c:0, d:1 };
        if (flagsAndObjNum & MOVEFLAGS_MATRIX) {
          const raw00 = r.readLong() / LONG_TO_FLOAT;
          const raw01 = r.readLong() / LONG_TO_FLOAT;
          const raw10 = r.readLong() / LONG_TO_FLOAT;
          const raw11 = r.readLong() / LONG_TO_FLOAT;
          // FIX: cùng loại lỗi đảo dấu như nhánh MOVEFLAGS_ROTATE (đã sửa ở
          // trên) — convention cũ (b=-raw01, c=-raw10, sao chép y hệt cách
          // đọc image matrix) làm mọi object dùng ma trận tường minh có
          // rotation/skew bị lật ngược. Đã xác nhận bằng test A/B trực tiếp
          // trên canvas: bỏ phép đảo dấu này khớp đúng hình thật.
          rot2x2 = { a: raw00, b: raw01, c: raw10, d: raw11 };
        } else if (flagsAndObjNum & MOVEFLAGS_ROTATE) {
          const rot = r.readShort() / 1000.0;
          const s = Math.sin(rot), c = Math.cos(rot);
          // FIX: bản cũ dùng {a:c, b:s, c:-s, d:c}. Theo đúng quy ước
          // transformPoint()/setTransform() của CHÍNH file này
          // (x' = a*x + b*y + tx ; y' = c*x + d*y + ty), công thức đó cho
          // rot dương xoay NGƯỢC chiều kim đồng hồ trên canvas — ngược với
          // quy ước "rotation dương = xoay THUẬN chiều kim đồng hồ" mà mọi
          // định dạng animation kiểu Flash/SWF (twips, MATRIX record) dùng,
          // và cũng ngược chiều so với nhánh MOVEFLAGS_MATRIX/ma trận ảnh
          // tĩnh ở trên (khi chúng mã hoá một phép xoay thuần tuý). Đổi
          // dấu b/c cho khớp: b:-s, c:s.
          rot2x2 = { a:c, b:-s, c:s, d:c };
        }

        let tx, ty;
        if (flagsAndObjNum & MOVEFLAGS_LONGCOORDS) {
          tx = r.readLong() / TWIPS_PER_PIXEL;
          ty = r.readLong() / TWIPS_PER_PIXEL;
        } else {
          tx = r.readShort() / TWIPS_PER_PIXEL;
          ty = r.readShort() / TWIPS_PER_PIXEL;
        }

        const translateM = { a:1, b:0, c:0, d:1, tx, ty };
        const newLocal = { a:rot2x2.a, b:rot2x2.b, c:rot2x2.c, d:rot2x2.d, tx:0, ty:0 };
        if (obj) obj.matrix = matMul(translateM, newLocal);

        if (flagsAndObjNum & MOVEFLAGS_COLOR) {
          const color = [r.readByte(), r.readByte(), r.readByte(), r.readByte()];
          if (obj) obj.color = color;
        }
      }
    }

    if (frameFlags & FRAMEFLAGS_FRAME_NAME) {
      const name = r.readString();
      labelsRaw.push({ name, start: f });
    }

    // snapshot — deep copy, SẮP XẾP theo objectNum tăng dần để đúng z-order (std::map<int,...> tự sort theo key)
    const snap = Array.from(curObjects.values())
      .sort((x, y) => x.objectNum - y.objectNum)
      .map(o => ({ objectNum:o.objectNum, resNum:o.resNum, matrix:{...o.matrix}, color:o.color.slice() }));
    frames.push(snap);
  }

  labelsRaw.sort((a, b) => a.start - b.start);
  const labels = [];
  for (let i = 0; i < labelsRaw.length; i++) {
    const end = i < labelsRaw.length - 1 ? labelsRaw[i + 1].start - 1 : numFrames - 1;
    labels.push({ name: labelsRaw[i].name, start: labelsRaw[i].start, end });
  }
  if (labels.length === 0) labels.push({ name: 'default', start: 0, end: numFrames - 1 });

  return { animRate, mX, mY, mWidth, mHeight, images, frames, numFrames, labels };
}

/* =========================================================================
 * 2. PARSE .plist (TexturePacker / cocos2d v3 — XML chuẩn)
 * ========================================================================= */
function parsePlist(text) {
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  if (doc.querySelector('parsererror')) {
    throw new Error('File .plist không parse được (không phải XML hợp lệ).');
  }
  const root = doc.querySelector('plist > dict');
  if (!root) throw new Error('File .plist không đúng cấu trúc (thiếu <plist><dict>).');

  function dictToPairs(dictEl) {
    const kids = Array.from(dictEl.children);
    const pairs = [];
    for (let i = 0; i + 1 < kids.length; i += 2) {
      pairs.push([kids[i].textContent, kids[i + 1]]);
    }
    return pairs;
  }

  function parseNumbers(el) {
    if (!el) return null;
    const m = (el.textContent || '').match(/-?\d+(?:\.\d+)?/g);
    return m ? m.map(Number) : null;
  }

  function plistBool(el) {
    if (!el) return false;
    const tag = (el.tagName || '').toLowerCase();
    if (tag === 'true') return true;
    if (tag === 'false') return false;
    // fallback cho các plist "lệch chuẩn" ghi bằng <string>true</string>
    return /true/i.test((el.textContent || '').trim());
  }

  const rootPairs = dictToPairs(root);
  const framesEntry = rootPairs.find(([k]) => k === 'frames');
  const metadataEntry = rootPairs.find(([k]) => k === 'metadata');
  if (!framesEntry) throw new Error('File .plist không có key "frames".');

  const metadata = {};
  if (metadataEntry) {
    for (const [k, el] of dictToPairs(metadataEntry[1])) {
      metadata[k] = el.textContent.trim();
    }
    const sizeEl = dictToPairs(metadataEntry[1]).find(([k]) => k === 'size')?.[1];
    const size = parseNumbers(sizeEl);
    if (size && size.length >= 2) metadata.width = size[0], metadata.height = size[1];
  }

  const frames = Object.create(null);
  let totalSpriteEntries = 0;
  let skippedNoTextureRect = 0;
  for (const [spriteName, spriteDictEl] of dictToPairs(framesEntry[1])) {
    totalSpriteEntries++;
    const pairs = dictToPairs(spriteDictEl);
    const get = key => pairs.find(([k]) => k === key)?.[1];

    const rect = parseNumbers(get('textureRect'));
    if (!rect || rect.length < 4) { skippedNoTextureRect++; continue; }

    const rotatedEl = get('textureRotated');
    // Plist chuẩn Apple lưu boolean bằng thẻ tự đóng <true/> / <false/>,
    // KHÔNG phải <string>true</string> — nên phải kiểm tra tagName,
    // không thể dựa vào textContent (luôn rỗng với <true/>/<false/>).
    const rotated = plistBool(rotatedEl);

    const sourceSize = parseNumbers(get('spriteSourceSize')) || parseNumbers(get('sourceSize'));
    const spriteSize = parseNumbers(get('spriteSize'));
    const spriteOffset = parseNumbers(get('spriteOffset'));

    // TexturePacker/cocos2d v3 stores trimmed sprites together with the
    // original sprite size and the offset of the trimmed image.
    frames[spriteName] = {
      x: rect[0], y: rect[1], w: rect[2], h: rect[3],
      rotated,
      sourceW: sourceSize && sourceSize.length >= 2 ? sourceSize[0] : rect[2],
      sourceH: sourceSize && sourceSize.length >= 2 ? sourceSize[1] : rect[3],
      spriteW: spriteSize && spriteSize.length >= 2 ? spriteSize[0] : (rotated ? rect[3] : rect[2]),
      spriteH: spriteSize && spriteSize.length >= 2 ? spriteSize[1] : (rotated ? rect[2] : rect[3]),
      offsetX: spriteOffset && spriteOffset.length >= 2 ? spriteOffset[0] : 0,
      offsetY: spriteOffset && spriteOffset.length >= 2 ? spriteOffset[1] : 0,
    };
  }
  if (totalSpriteEntries > 0 && skippedNoTextureRect === totalSpriteEntries) {
    throw new Error(
      'File .plist không đúng format TexturePacker/cocos2d v3 (thiếu key "textureRect" ở mọi sprite). ' +
      'Có thể đây là plist định dạng cũ (dùng "frame"/"rotated"/"offset") — parser hiện chỉ hỗ trợ format v3.'
    );
  }

  frames._metadata = metadata;
  frames._spriteCount = totalSpriteEntries - skippedNoTextureRect;
  return frames;
}


export { parseSam, parsePlist, matMul };
