import type { GameData } from '../game/models';

const OLD_ID = 'u1276e-cony';
const NEW_ID = 'u1627e-cony';
export function fixConyAssetPath(path: string): string {
    return path.replace(/u1276e-cony(?=\/|\\|$|-body|-thum|-thumb)/g, NEW_ID);
}

export function repairConyCatalog(data: GameData): GameData {
    const old = data.characters.find(c => c.id === OLD_ID);
    const current = data.characters.find(c => c.id === NEW_ID);
    // Do not silently merge two independently edited character records.
    if (old && current) throw new Error('Catalog có cả hai ID Cony. Export bản nháp và bỏ bản trùng trước khi tiếp tục.');
    const cony = current ?? old;
    if (!cony) return data;
    cony.id = NEW_ID;
    cony.asset = `/res/units/${NEW_ID}/${NEW_ID}`;
    for (const skill of data.skills) {
        if (skill.character_id === OLD_ID) skill.character_id = NEW_ID;
        if (skill.character_id === NEW_ID) skill.asset = fixConyAssetPath(skill.asset ?? '');
    }
    return data;
}
