import fs from 'node:fs';
import path from 'node:path';
const file = path.resolve(process.argv[2] ?? 'public/data/game-data.json');
const original = fs.readFileSync(file, 'utf8');
const data = JSON.parse(original);
const oldId = 'u1276e-cony';
const newId = 'u1627e-cony';
const base = `/res/units/${newId}/${newId}`;
if (!Array.isArray(data.characters) || !Array.isArray(data.skills)) throw Error('Invalid catalog');
const matches = data.characters.filter(c => c.id === oldId || c.id === newId);
if (matches.length !== 1) throw Error(`Expected exactly one Cony entry, found ${matches.length}. No changes written.`);
const c = matches[0];
const before = JSON.stringify(data);
c.id = newId;
c.asset = base;
for (const [id, icon] of [['sk1626_cony','skill_icon_sk1626_cony.png'], ['hsk1626_cony','skill_icon_hsk1626_cony.png']]) {
  const rows = data.skills.filter(s=>s.id===id);
  if (rows.length !== 1) throw Error(`Expected one skill ${id}, found ${rows.length}. No changes written.`);
  const s = rows[0];
  if (s.character_id && ![oldId,newId].includes(s.character_id)) throw Error(`Skill ${id} belongs to another character.`);
  s.character_id = newId;
  s.asset = `/res/units/${newId}/${icon}`;
}
if (JSON.stringify(data) === before) { console.log('Cony assets already correct; no changes.'); process.exit(0); }
const backup = `${file}.bak-${Date.now()}`;
fs.copyFileSync(file, backup, fs.constants.COPYFILE_EXCL);
const tmp = `${file}.tmp-${process.pid}`;
fs.writeFileSync(tmp, JSON.stringify(data,null,2)+'\n',{flag:'wx'});
fs.renameSync(tmp,file);
console.log('Updated existing Cony; no character or skill added. Backup: '+backup);
