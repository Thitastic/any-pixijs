import { repairConyCatalog } from './cony-path-migration';
import { mountAssetPicker } from './asset-picker';
import { TEAM_BUFFS, describeTeamBuff, teamBonuses } from '../game/teamBuffs';
import { UnitPreview } from './unit-preview';
import { mountEffectIconComposer, createComposedEffectIcon } from './effectIconComposer';
import { ABILITY_TRIGGERS, addExtraCombatPresets, isInstantEffect, isInstantDef, RARITIES, RARITY_ASSETS, ELEMENT_ASSETS, TYPE_ASSETS, effectGroup, STAT_KEYS, CHARACTER_TYPES, ELEMENTS, GROWTH_KEYS, defaultGrowth, statsAtLevel, calculateDPS, DPS_WEIGHTS, TARGETS, TARGET_LABELS, effectTarget, migrateGameData, validate, Skill, Effect, type Target, type GameData, type CharacterData, type SkillData, type AbilityData, type EffectDefinition, type EffectSpec, type Basis , type Stats } from '../game/models';
const unitPreview = new UnitPreview(document.getElementById("unit-preview")!);
type Tab='characters'|'enemies'|'skills'|'abilities'|'effects';
const $=(id:string)=>document.getElementById(id)!;
const el=<K extends keyof HTMLElementTagNameMap>(tag:K, text?:string)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;return e;};
const btn=(text:string,fn:()=>void)=>{const b=el('button',text);b.onclick=fn;return b;};
const targetOptions: [string,string][] = TARGETS.map(t=>[t, TARGET_LABELS[t]+' ('+t+')']);
const labels:Record<Tab,string>={characters:'Nhân vật',enemies:'PvE Enemies',skills:'Kỹ năng',abilities:'Ability',effects:'Hiệu ứng'};
let data:GameData;let tab:Tab='characters';let selected='';let level=1;let dirty=false;let assetPath='';
const DRAFT_KEY='game-data-studio-v1';
let baseline:GameData;
let draftStored=false;
function canonical(value:unknown):string { return JSON.stringify(value,(_key,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v); }
type DraftDiff={path:string;before:unknown;after:unknown};
function diffValues(before:unknown,after:unknown,path=''):DraftDiff[]{
 if(canonical(before)===canonical(after))return [];
 if(before!==null&&after!==null&&typeof before==='object'&&typeof after==='object'&&Array.isArray(before)===Array.isArray(after)){
  const a=before as Record<string,unknown>,b=after as Record<string,unknown>;
  return [...new Set([...Object.keys(a),...Object.keys(b)])].sort().flatMap(k=>diffValues(a[k],b[k],Array.isArray(before)?`${path}[${k}]`:path?`${path}.${k}`:k));
 }
 return [{path:path||'Dữ liệu',before,after}];
}
function itemDiff(kind:Tab,item:{id:string}){const old=baseline[kind].find(x=>x.id===item.id);return old?diffValues(old,item):[];}
function displayValue(v:unknown){return v===undefined?'(không có)':JSON.stringify(v,null,2);}
function showDiff(item:{id:string;name:string}){
 const box=$('draft-diff');box.replaceChildren();const old=baseline[tab].find(x=>x.id===item.id);const changes=itemDiff(tab,item);
 if(old&&!changes.length){box.hidden=true;return;}box.hidden=false;
 box.append(el('h3',old?`Changes · ${changes.length} trường`:'! Mục mới — chưa có trong JSON'));
 for(const d of changes){const row=el('div');row.className='draft-diff-row';const values=el('div');values.className='draft-diff-values';for(const [label,value,cls] of [['Giá trị đã lưu',d.before,'before'],['Bản nháp',d.after,'after']] as const){const cell=el('div');cell.className=cls;cell.append(el('small',label),el('pre',displayValue(value)));values.append(cell);}row.append(el('strong',d.path),values);box.append(row);}
}
async function resetChanges(button:HTMLButtonElement,dialog:HTMLDialogElement,message:HTMLElement){
 button.disabled=true;message.textContent='Đang đọc dữ liệu chính thức...';
 try{const r=await fetch('/data/game-data.json',{cache:'no-store'});if(!r.ok)throw Error('HTTP '+r.status);const clean=repairConyCatalog(migrateGameData(await r.json()));const copy=structuredClone(clean);localStorage.removeItem(DRAFT_KEY);baseline=clean;data=copy;draftStored=true;if(!data[tab].some(x=>x.id===selected))selected=data[tab][0]?.id??'';dialog.close();render();syncDraftStatus();}
 catch(e){message.textContent='Không thể reset: '+String(e)+'. Bản nháp chưa bị xóa nếu chưa đọc được JSON.';}finally{button.disabled=false;}
}
function installReset(){
 const trigger=btn('Reset Changes',()=>{message.textContent='Toàn bộ mục mới và chỉnh sửa chưa lưu sẽ bị mất. Dữ liệu game-data.json và Save Game không bị xóa.';dialog.showModal();});trigger.id='reset-changes';trigger.className='reset-changes';$('save').after(trigger);
 const dialog=el('dialog');dialog.className='reset-dialog';const message=el('p');message.setAttribute('role','alert');const row=el('div');row.className='row';const cancel=btn('Hủy',()=>dialog.close());const confirm=btn('! Xóa toàn bộ bản nháp',()=>{void resetChanges(confirm,dialog,message);});confirm.className='reset-changes';row.append(cancel,confirm);dialog.append(el('h2','Reset Changes?'),message,row);document.body.append(dialog);
}
function isDirty(kind:Tab,item:{id:string}):boolean { const old=baseline[kind].find(x=>x.id===item.id);return !old||canonical(old)!==canonical(item); }
function syncDraftStatus(){dirty=canonical(data)!==canonical(baseline);const count=(Object.keys(labels) as Tab[]).reduce((n,k)=>n+data[k].filter(x=>isDirty(k,x)).length+baseline[k].filter(x=>!data[k].some(y=>y.id===x.id)).length,0);status(dirty?`${count} mục chưa lưu vào game-data.json · ${draftStored?'Đã lưu nháp LocalStorage':'Chưa lưu nháp'}`:'Dữ liệu đã đồng bộ với game-data.json.');}
function saveDraft(){try{if(canonical(data)===canonical(baseline))localStorage.removeItem(DRAFT_KEY);else localStorage.setItem(DRAFT_KEY,JSON.stringify(data));draftStored=true;}catch(e){draftStored=false;console.warn('Không lưu được bản nháp',e);}syncDraftStatus();}

function status(s:string){$('status').textContent=s;}
function changed(){for(const c of [...data.characters,...data.enemies])c.dps=calculateDPS(c.type,c.atk,c.magical_atk);const c=current();const input=$('detail').querySelector<HTMLInputElement>('[data-auto-dps]');if((tab==='characters'||tab==='enemies')&&c&&input)input.value=String((c as CharacterData).dps);saveDraft();renderList();if(c&&$('detail').querySelector('#draft-diff'))showDiff(c);refreshPreview();}
function field(parent:HTMLElement,name:string,value:string|number,change:(v:string)=>void,type='text'){const l=el('label',name),i=el('input');i.type=type;i.value=String(value);if(type==='number')i.step='any';i.oninput=()=>{change(i.value);changed();};l.append(i);parent.append(l);return i;}
function num(p:HTMLElement,n:string,v:number,fn:(v:number)=>void){return field(p,n,v,s=>fn(s===''?NaN:Number(s)),'number');}
function textArea(p:HTMLElement,n:string,v:string,fn:(v:string)=>void){const l=el('label',n),i=el('textarea');i.value=v;i.oninput=()=>{fn(i.value);changed();};l.append(i);p.append(l);}
function select(p:HTMLElement,n:string,v:string,opts:[string,string][],fn:(v:string)=>void){const l=el('label',n),s=el('select');for(const [key,title] of opts){const o=el('option',title);o.value=key;s.append(o);}s.value=v;s.onchange=()=>{fn(s.value);changed();};l.append(s);p.append(l);}
function group(p:HTMLElement,n:string,cls='grid'){const f=el('fieldset'),g=el('div');g.className=cls;f.append(el('legend',n),g);p.append(f);return g;}
function check(p:HTMLElement,n:string,v:boolean,fn:(v:boolean)=>void){const l=el('label',n),i=el('input');l.className='check';i.type='checkbox';i.checked=v;i.onchange=()=>{fn(i.checked);changed();};l.prepend(i);p.append(l);}
// Snapshot only base stats and growth; never copy identity or skill links.
let statsClipboard: {source:string; stats:Stats; growth:CharacterData['growth']} | undefined;
function mountStatsClipboard(parent:HTMLElement,c:CharacterData){
 const panel=group(parent,'Copy / Paste Stats','');
 const row=el('div');row.className='row';row.style.flexWrap='wrap';
 const note=el('p');note.setAttribute('aria-live','polite');
 const update=()=>{paste.disabled=!statsClipboard;note.textContent=statsClipboard?`Đã copy từ ${statsClipboard.source} · chỉ số gốc + Growth`:'Chưa copy chỉ số.';};
 const copy=btn('Copy Stats',()=>{
  if(STAT_KEYS.some(k=>k!=='dps'&&!Number.isFinite(c[k]))||GROWTH_KEYS.some(k=>!Number.isFinite(c.growth[k]))){note.textContent='Không thể copy: có chỉ số không hợp lệ.';return;}
  statsClipboard={source:c.name+' ('+c.id+')',stats:Object.fromEntries(STAT_KEYS.map(k=>[k,c[k]])) as Stats,growth:structuredClone(c.growth)};update();
 });
 const paste=btn('Paste Stats',()=>{
  const snapshot=statsClipboard;if(!snapshot)return;
  const dialog=el('dialog');dialog.style.maxWidth='480px';
  dialog.append(el('h3','Paste Stats?'),el('p',`Thay thế chỉ số gốc và Growth của ${c.name} bằng dữ liệu từ ${snapshot.source}. ID, Type, Skill, Ability và asset không thay đổi.`));
  const actions=el('div');actions.className='row';
  actions.append(btn('Hủy',()=>dialog.close()),btn('Paste Stats',()=>{
   if(current()!==c){dialog.close();return;}
   for(const k of STAT_KEYS)if(k!=='dps')c[k]=snapshot.stats[k];
   c.growth=structuredClone(snapshot.growth);c.dps=calculateDPS(c.type,c.atk,c.magical_atk);
   dialog.close();const scroll=$('detail').scrollTop;changed();render();$('detail').scrollTop=scroll;
  }));dialog.append(actions);dialog.addEventListener('close',()=>dialog.remove(),{once:true});document.body.append(dialog);dialog.showModal();
 });
 row.append(copy,paste);panel.append(row,note);update();
}
function current(){return data[tab].find(x=>x.id===selected);}
function unitIcons(c:CharacterData){const row=el('span');row.style.cssText='display:inline-flex;gap:6px;align-items:center;vertical-align:middle;margin-right:8px';for(const [name,url] of [[c.rarity,RARITY_ASSETS[c.rarity]],[c.element,ELEMENT_ASSETS[c.element]],[c.type,TYPE_ASSETS[c.type]]]){const img=el('img');img.src=url;img.alt=name;img.title=name;img.style.cssText='width:26px;height:26px;object-fit:contain';img.onerror=()=>img.replaceWith(el('small',name));row.append(img);}return row;}
const listPreferences = new Map<Tab,{query:string;scroll:number;selected:string}>();
let pendingOnly=false;
let sortMode='catalog';
let ownerFilter='';
let returnToUnit:{tab:'characters'|'enemies';id:string;scroll:number}|undefined;
function navigate(kind:Tab,id?:string){
 const search=$('search') as HTMLInputElement;
 listPreferences.set(tab,{query:search.value,scroll:$('list').scrollTop,selected});
 tab=kind;const previous=listPreferences.get(kind);
 search.value=id!==undefined?'':previous?.query??'';
 selected=id??(data[kind].some(x=>x.id===previous?.selected)?previous!.selected:data[kind][0]?.id??'');
 if(id!==undefined){pendingOnly=false;ownerFilter='';($('record-state') as HTMLSelectElement).value='all';($('record-owner') as HTMLSelectElement).value='';}
 render();$('detail').scrollTop=0;$('list').scrollTop=id!==undefined?0:previous?.scroll??0;
 if(id!==undefined)$('list').querySelector('.active')?.scrollIntoView({block:'nearest'});
}
function openSkill(id:string){if(!data.skills.some(s=>s.id===id))return;if(tab==='characters'||tab==='enemies')returnToUnit={tab,id:selected,scroll:$('detail').scrollTop};navigate('skills',id);}
function installListTools(){
 const tools=el('div');tools.className='record-tools';
 const state=el('select');state.id='record-state';state.setAttribute('aria-label','Trạng thái bản ghi');
 for(const [v,t] of [['all','Tất cả trạng thái'],['pending','Chưa lưu']]){const o=el('option',t);o.value=v;state.append(o);}state.onchange=()=>{pendingOnly=state.value==='pending';renderList();};
 const sort=el('select');sort.setAttribute('aria-label','Sắp xếp');for(const [v,t] of [['catalog','Thứ tự gốc'],['name','Tên A–Z'],['id','ID A–Z']]){const o=el('option',t);o.value=v;sort.append(o);}sort.onchange=()=>{sortMode=sort.value;renderList();};
 const owner=el('select');owner.id='record-owner';owner.setAttribute('aria-label','Lọc chủ sở hữu Skill');owner.onchange=()=>{ownerFilter=owner.value;renderList();};
 const count=el('div');count.id='record-count';count.setAttribute('aria-live','polite');tools.append(state,sort,owner,count);$('list').before(tools);
 document.addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();$('search').focus();}});
 $('search').setAttribute('placeholder','Tìm tên / ID (Ctrl+K)');
}
function renderList(){const list=$('list');const scroll=list.scrollTop;list.replaceChildren();const q=($('search') as HTMLInputElement).value.toLowerCase();let last='';const owner=$('record-owner') as HTMLSelectElement|null;if(owner){owner.hidden=tab!=='skills';owner.replaceChildren();const all=el('option','Tất cả chủ sở hữu');all.value='';owner.append(all);for(const c of [...data.characters,...data.enemies]){const o=el('option',c.name+' · '+c.id);o.value=c.id;owner.append(o);}if(!Array.from(owner.options).some(o=>o.value===ownerFilter))ownerFilter='';owner.value=ownerFilter;}const items=data[tab].filter(item=>(item.id+' '+item.name).toLowerCase().includes(q)&&(!pendingOnly||isDirty(tab,item))&&(tab!=='skills'||!ownerFilter||(item as SkillData).character_id===ownerFilter));if(sortMode!=='catalog')items.sort((a,b)=>(sortMode==='name'?a.name:a.id).localeCompare(sortMode==='name'?b.name:b.id,'vi',{numeric:true}));const count=$('record-count');if(count)count.textContent=`${items.length} / ${data[tab].length} bản ghi`;for(const b of $('tabs').querySelectorAll('button[data-tab]'))b.classList.toggle('active',(b as HTMLButtonElement).dataset.tab===tab);if(!items.length)list.append(el('p','Không có bản ghi phù hợp.'));for(const item of items){if(tab==='effects'){const g=effectGroup(item.id);if(g!==last){const h=el('h3',g);h.style.cssText='font-size:16px;opacity:.8;margin:16px 4px 6px';list.append(h);last=g;}}const b=btn(`${item.id} · ${item.name}`,()=>{selected=item.id;render();$('detail').scrollTop=0;});if((tab==='characters'||tab==='enemies'))b.prepend(unitIcons(item as CharacterData));if(tab==='effects'){const icon=createComposedEffectIcon(item as EffectDefinition,28);icon.style.marginRight='8px';b.prepend(icon);}if(item.id===selected)b.classList.add('active');const isNew=!baseline[tab].some(x=>x.id===item.id);const pending=isDirty(tab,item);b.classList.add(pending?'draft-dirty':'draft-clean');if(isNew)b.classList.add('draft-new');b.title=isNew?'Mục mới — chưa lưu vào game-data.json':pending?'Chưa lưu vào game-data.json':'Đã lưu trong game-data.json';const tag=el('small',isNew?'Mới · Chưa lưu':pending?`${itemDiff(tab,item).length} thay đổi · Changes`:'Đã lưu');tag.className='draft-label';b.append(tag);if(isNew){const warning=el('span','!');warning.className='draft-warning';warning.setAttribute('aria-label','Mục mới chưa lưu');warning.title='Mục mới chưa lưu';b.append(warning);}list.append(b);}list.scrollTop=scroll;}
function effectSelect(p:HTMLElement,value:string,fn:(v:string)=>void){const l=el('label','Loại hiệu ứng'),s=el('select');const groups=new Map<string,HTMLOptGroupElement>();for(const d of data.effects){const name=effectGroup(d.id);let g=groups.get(name);if(!g){g=el('optgroup');g.label=name;groups.set(name,g);s.append(g);}const o=el('option',d.id+' · '+d.name);o.value=d.id;g.append(o);}s.value=value;s.onchange=()=>{fn(s.value);changed();};l.append(s);p.append(l);}
function specs(p:HTMLElement,arr:EffectSpec[],title:string){const g=group(p,title,'');for(const [idx,e] of arr.entries()){const box=el('div');box.className='effect';g.append(box);effectSelect(box,e.effect_id,id=>{const d=data.effects.find(x=>x.id===id)!;Object.assign(e,{effect_id:id,percent:d.percent,turns:d.turns,basis:d.bases[0],target:d.target});render();});const def=data.effects.find(d=>d.id===e.effect_id);const fields=el('div');fields.className='grid';box.append(fields);select(fields,'Target',e.target??def?.target??'enemy',targetOptions,v=>e.target=v as Target);if(def?.description)box.append(el('p',def.description));if(!def?.description||def.kind==='damage_reflect'||def.kind==='mineral_restore')num(fields,def?.kind==='damage_reflect'?'Phản sát thương (%)':def?.kind==='mineral_restore'?'Số mineral (x)':'Hệ số (%)',e.percent,v=>e.percent=v);if(def?.kind==='damage_reflect')box.append(el('small','Phản sát thương vật lý về nguồn gây sát thương; tỷ lệ tính trên HP thực mất.'));if(def?.kind!=='cleanse'&&(!def||!isInstantDef(def)))num(fields,'Số lượt',e.turns,v=>e.turns=v);if(def?.bases.length)select(fields,'Chỉ số gốc',e.basis??'',def.bases.map(b=>[b,b]),v=>e.basis=v as Basis);box.append(btn('Xóa effect',()=>{arr.splice(idx,1);changed();render();}));}g.append(btn('+ Hiệu ứng',()=>{const d=data.effects[0];if(!d)return;arr.push({effect_id:d.id,percent:d.percent,turns:d.turns,basis:d.bases[0],target:d.target});changed();render();}));}
function editExtras(p:HTMLElement,s:SkillData){const g=group(p,'Extra animation sau khi thi triển','');const list=s.extraAnimations??[];for(const [i,e] of list.entries()){const b=group(g,'Extra '+(i+1));mountAssetPicker(b,e.asset,v=>{e.asset=v;changed();});field(b,'Clip (trống = clip đầu tiên)',e.clip??'',v=>e.clip=v);num(b,'Offset X',e.x??0,v=>e.x=v);num(b,'Offset Y',e.y??0,v=>e.y=v);num(b,'Scale',e.scale??1,v=>e.scale=v);b.append(btn('Xóa extra',()=>{list.splice(i,1);changed();render();}));}g.append(btn('+ Extra animation',()=>{list.push({asset:'',x:0,y:0,scale:1});s.extraAnimations=list;changed();render();}));}
function render(){renderList();const p=$('detail');p.replaceChildren();const item=current();if(!item){p.append(el('h2','Chọn hoặc tạo '+labels[tab]));refreshPreview();return;}p.append(el('h2',labels[tab]+' / '+item.id));const diff=el('div');diff.id='draft-diff';p.append(diff);showDiff(item);const general=group(p,'Thông tin');field(general,'ID (khóa)',item.id,()=>{}).readOnly=true;field(general,'Tên',item.name,v=>{item.name=v;renderList();});if('asset'in item)mountAssetPicker(general,item.asset,v=>{item.asset=v;changed();},tab==='skills'?{imageOnly:true,defaultDirectory:'/res/units/'+(item as SkillData).character_id}:tab==='abilities'?{imageOnly:true,defaultDirectory:'/res/abilities'}:{});if('description'in item)textArea(p,'Mô tả',item.description??'',v=>item.description=v);
 if((tab==='characters'||tab==='enemies')){const c=item as CharacterData;num(general,'Level',c.level,v=>c.level=v);check(general,'Flip X — Lật ngang asset',c.flipX===true,v=>{if(v)c.flipX=true;else delete c.flipX;});const movement=group(p,'Animation đánh thường');check(movement,'Move to target — di chuyển tới mục tiêu trước khi đánh',c.attackMoveToTarget===true,v=>{if(v)c.attackMoveToTarget=true;else delete c.attackMoveToTarget;});select(general,'Rarity',c.rarity,RARITIES.map(t=>[t,t]),v=>{c.rarity=v as CharacterData['rarity'];renderList();});select(general,'Type',c.type,CHARACTER_TYPES.map(t=>[t,t]),v=>{c.type=v as CharacterData['type'];renderList();});select(general,'Element',c.element,ELEMENTS.map(t=>[t,t]),v=>{c.element=v as CharacterData['element'];renderList();});mountStatsClipboard(p,c);const s=group(p,'Chỉ số gốc (level 1)','grid stats');for(const k of STAT_KEYS){const input=num(s,k,k==='dps'?calculateDPS(c.type,c.atk,c.magical_atk):c[k],v=>c[k]=v);if(k==='dps'){input.readOnly=true;input.dataset.autoDps='true';}}const growth=group(p,'Tăng trưởng mỗi level (+ điểm)','grid stats');for(const k of GROWTH_KEYS)num(growth,k,c.growth[k],v=>c.growth[k]=v);const enemy=tab==='enemies';const sk=group(p,enemy?'Kỹ năng (1–2)':'Hai kỹ năng','skill-links');for(let i=0;i<2;i++){const link=el('div');link.className='skill-link';sk.append(link);select(link,'Skill '+(i+1),c.skill[i]??'', [...(enemy&&i===1?[['','Không có Skill 2'] as [string,string]]:[]),...data.skills.filter(s=>s.character_id===c.id&&!c.skill.some((id,j)=>j!==i&&id===s.id)).map(s=>[s.id,s.name] as [string,string])],v=>{if(!v&&enemy&&i===1)c.skill.splice(1);else if(v)c.skill[i]=v;render();});const edit=btn('Chỉnh sửa Skill '+(i+1)+' →',()=>openSkill(c.skill[i]));edit.disabled=!data.skills.some(s=>s.id===c.skill[i]);link.append(edit);}const a=group(p,`Ability (${c.ability.length}/2)`);for(const ability of data.abilities){check(a,ability.name,c.ability.includes(ability.id),v=>{if(v&&c.ability.length>=2&&!c.ability.includes(ability.id)){render();return;}c.ability=v?[...new Set([...c.ability,ability.id])]:c.ability.filter(id=>id!==ability.id);render();});const input=a.lastElementChild?.querySelector('input');if(input)input.disabled=c.ability.length>=2&&!c.ability.includes(ability.id);}if(c.ability.some(id=>data.abilities.find(x=>x.id===id)?.rules.some(r=>r.kind==='status_caster'))){c.statusCaster??=[];specs(p,c.statusCaster,'Status Caster · hiệu ứng nhận khi bắt đầu trận (riêng nhân vật này)');}}
 if(tab==='skills'){const s=item as SkillData;const ownerKind=data.characters.some(c=>c.id===s.character_id)?'characters':'enemies';const owner=data[ownerKind].find(c=>c.id===s.character_id);if(owner){const back=btn('← '+owner.name,()=>{const previous=returnToUnit;returnToUnit=undefined;navigate(ownerKind,owner.id);if(previous?.id===owner.id&&previous.tab===ownerKind)$('detail').scrollTop=previous.scroll;});back.className='skill-back';p.prepend(back);}field(general,'Character / Enemy ID',s.character_id,()=>{}).disabled=true;num(general,'Cost (khoáng sản)',s.cost,v=>s.cost=v);num(general,'Cooldown',s.cooldown,v=>s.cooldown=v);const movement=group(p,'Animation kỹ năng');check(movement,'Move to target — di chuyển tới mục tiêu trước khi thi triển',s.moveToTarget===true,v=>{if(v)s.moveToTarget=true;else delete s.moveToTarget;});specs(p,s.effects,'Hiệu ứng gốc');editExtras(p,s);const u=group(p,'Nâng cấp level 160');check(u,'Có nâng cấp',!!s.upgrade,v=>{if(v)s.upgrade={level:160,cost:s.cost,cooldown:s.cooldown,description:s.description,effects:structuredClone(s.effects)};else delete s.upgrade;render();});if(s.upgrade){const up=s.upgrade;select(u,'Move to target (Lv.160)',up.moveToTarget===undefined?'inherit':String(up.moveToTarget),[['inherit','Theo skill gốc'],['true','Di chuyển tới mục tiêu'],['false','Thi triển tại chỗ']],v=>{if(v==='inherit')delete up.moveToTarget;else up.moveToTarget=v==='true';});num(u,'Cost nâng cấp',up.cost??s.cost,v=>up.cost=v);num(u,'Cooldown nâng cấp',up.cooldown??s.cooldown,v=>up.cooldown=v);textArea(u,'Mô tả nâng cấp',up.description??s.description,v=>up.description=v);if(up.effects)specs(p,up.effects,'Hiệu ứng level 160');else p.append(btn('Tùy chỉnh hiệu ứng nâng cấp',()=>{up.effects=structuredClone(s.effects);changed();render();}));}}
 if(tab==='effects'){const d=item as EffectDefinition;const composeRow=el('div');composeRow.className='row';composeRow.append(btn('Ghép Icon (Background + Icon) →',()=>showEffectIconComposer(d.id)));p.append(composeRow);field(general,'Kind',d.kind,()=>{}).disabled=true;select(general,'Target mặc định',d.target,targetOptions,v=>d.target=v as Target);field(general,'Bases',d.bases.join(', '),()=>{}).disabled=true;if(d.description)p.append(el('p',d.description));if(!d.description||d.kind==='damage_reflect'||d.kind==='mineral_restore')num(general,d.kind==='mineral_restore'?'Số mineral mặc định (x)':'Hệ số mặc định (%)',d.percent,v=>d.percent=v);if(d.kind==='damage_reflect')p.append(el('p','Phản sát thương vật lý về nguồn gây sát thương; không phản lại sát thương phản.'));if(d.kind!=='cleanse'&&!isInstantDef(d))num(general,'Số lượt mặc định',d.turns,v=>d.turns=v);p.append(el('p','Thay đổi giá trị mặc định chỉ áp dụng cho effect mới. Effect đã gắn vào skill có hệ số riêng.'));}
 if(tab==='abilities'){const a=item as AbilityData;num(general,'Cooldown',a.cooldown,v=>a.cooldown=v);select(general,'Trigger',a.trigger,ABILITY_TRIGGERS.map(x=>[x,x]),v=>a.trigger=v as AbilityData['trigger']);const g=group(p,'Quy tắc ability','');
 {const pick=el('div');pick.className='effect';pick.append(el('h3','Thêm hiệu ứng chung cho MỌI nhân vật có ability này (hiệu ứng riêng từng nhân vật chỉnh ở trang nhân vật)'));let chosen=data.effects[0]?.id??'';select(pick,'Hiệu ứng',chosen,data.effects.map(e=>[e.id,e.id+' · '+e.name] as [string,string]),v=>{chosen=v;});pick.append(btn('Thêm hiệu ứng vào ability',()=>{const d=data.effects.find(x=>x.id===chosen);if(!d)return;const instant=isInstantDef(d);const spec:EffectSpec={effect_id:d.id,percent:instant&&d.kind!=='mineral_restore'?0:d.percent,turns:instant?0:Math.max(1,d.turns||1),target:d.target};if(d.bases.length)spec.basis=d.bases[0]!;a.rules.push({kind:'effect',effect:spec});changed();render();}));g.append(pick);}
 for(const rule of a.rules){const b=el('div');b.className='effect';b.append(el('h3',rule.kind));if(rule.kind==='effect')b.append(btn('Xóa hiệu ứng này',()=>{a.rules=a.rules.filter(x=>x!==rule);changed();render();}));g.append(b);if(rule.kind==='effect'){const d=data.effects.find(x=>x.id===rule.effect.effect_id); b.append(el('p',d?.name??rule.effect.effect_id));select(b,'Target',rule.effect.target??d?.target??'enemy',targetOptions,v=>rule.effect.target=v as Target);if(!d||!isInstantEffect(d.kind)){num(b,d?.kind==='mineral_restore'?'Số mineral (x)':'Hệ số (%)',rule.effect.percent,v=>rule.effect.percent=v);if(!isInstantDef(d))num(b,'Số lượt',rule.effect.turns,v=>rule.effect.turns=v);}continue;}for(const [k,v] of Object.entries(rule)){if(k==='kind')continue;if(typeof v==='number')num(b,k,v,n=>{(rule as unknown as Record<string,unknown>)[k]=n;});else if(typeof v==='boolean')check(b,k,v,n=>{(rule as unknown as Record<string,unknown>)[k]=n;});else if(k==='turns'&&v===null)field(b,'turns (trống = chưa quy định)','',n=>{(rule as unknown as Record<string,unknown>)[k]=n===''?null:Number(n);},'number');else field(b,k,String(v),()=>{}).disabled=true;}}const raw=el('textarea');raw.value=JSON.stringify(a.rules,null,2);g.append(el('h3','Chỉnh quy tắc nâng cao (JSON)'),raw,btn('Áp dụng rules JSON',()=>{try{const r=JSON.parse(raw.value);if(!Array.isArray(r)||r.some(x=>!x||typeof x.kind!=='string'))throw Error('Rules phải là mảng object có kind');a.rules=r;changed();render();}catch(e){status(String(e));}}));}
 p.append(btn('Xóa mục',()=>{if(!confirm('Xóa '+item.name+'?'))return;if((tab==='characters'||tab==='enemies')){data[tab]=data[tab].filter(c=>c.id!==item.id);data.skills=data.skills.filter(s=>s.character_id!==item.id);}else if(tab==='skills'){status('Hai skill của nhân vật không thể xóa riêng; hãy chỉnh sửa skill.');return;}else if(tab==='abilities'){data.abilities=data.abilities.filter(a=>a.id!==item.id);for(const c of [...data.characters,...data.enemies])c.ability=c.ability.filter(id=>id!==item.id);}else{status('Effect chuẩn không thể xóa trong editor.');return;}selected='';changed();render();}));refreshPreview();}
function showTeamBuffs(){const p=$('detail');p.replaceChildren(el('h2','Buff đội hình'));$('list').replaceChildren();$('preview').replaceChildren();unitPreview.clear();$('asset').replaceChildren();assetPath='';const g=group(p,'Thử đội hình 5 slot','grid');const roster:Array<CharacterData['element']|''>=['','','','',''];const result=el('div');for(let i=0;i<5;i++){const l=el('label',`Slot ${i+1}`),s=el('select');for(const e of ['',...ELEMENTS]){const o=el('option',e||'Trống');o.value=e;s.append(o);}s.onchange=()=>{roster[i]=s.value as CharacterData['element']|'';draw();};l.append(s);g.append(l);}p.append(result);function draw(){result.replaceChildren(el('h3','Buff kích hoạt'));const bonuses=teamBonuses(roster.filter((e):e is CharacterData['element']=>e!=='').map(element=>({element})));if(!bonuses.length)result.append(el('p','Chưa đủ 2 nhân vật cùng hệ.'));for(const b of bonuses){const card=group(result,`${b.element.toUpperCase()} · ${b.tier}/5`,'');for(const x of b.buffs)card.append(el('p',describeTeamBuff(x)));}}draw();for(const e of ELEMENTS){const card=group(p,e.toUpperCase(),'');const img=el('img');img.src=ELEMENT_ASSETS[e];img.alt=e;img.style.width='32px';card.append(img);for(const tier of [2,3,5] as const){card.append(el('h3',`${tier}/5`));for(const b of TEAM_BUFFS[e][tier])card.append(el('p',describeTeamBuff(b)));}}}
function showEffectIconComposer(initialEffectId?: string){
 const p=$('detail');
 p.replaceChildren();
 $('list').replaceChildren();
 $('preview').replaceChildren();
 unitPreview.clear();
 $('asset').replaceChildren();
 assetPath='';
 mountEffectIconComposer(p,{
  effects:data.effects,
  initialEffectId,
  onChangeEffect:eff=>{
   selected=eff.id;
   changed();
  },
  onStatus:msg=>status(msg),
 });
}
function refreshPreview(){
 const item=current(),p=$('preview'),asset=$('asset');p.replaceChildren();
 const c=(tab==='characters'||tab==='enemies')?item as CharacterData|undefined:tab==='skills'&&item?[...data.characters,...data.enemies].find(c=>c.id===(item as SkillData).character_id):undefined;
 if(c){unitPreview.setSkillAvailability(!!c.skill[1]&&data.skills.some(s=>s.id===c.skill[1]));void unitPreview.show(c.id,c.asset,c.flipX===true);const next=tab==='skills'?(item as SkillData).asset:'';asset.replaceChildren();assetPath=next;if(next){const img=el('img');img.src=next;img.alt='Skill icon';img.onerror=()=>asset.replaceChildren(el('p','Không load được icon: '+next));asset.append(img);}}else{unitPreview.clear();if((tab==='effects'||$('detail').querySelector('.effect-composer'))&&item){assetPath='';asset.replaceChildren(createComposedEffectIcon(item as EffectDefinition,96));}else{const next=item&&'asset'in item?(item.asset??''):'';if(next!==assetPath){assetPath=next;asset.replaceChildren();if(next){const img=el('img');img.src=next;img.alt='Asset';img.onerror=()=>asset.replaceChildren(el('p','Không load được ảnh'));asset.append(img);}}}}
 if(!c){p.append(el('p','Chọn nhân vật hoặc kỹ năng để xem mô phỏng.'));return;}
 const bar=el('div');bar.className='level-control';const title=el('h3');const range=el('input');range.type='range';range.min='1';range.max='180';range.step='1';range.value=String(level);const number=el('input');number.type='number';number.min='1';number.max='180';number.value=String(level);number.setAttribute('aria-label','Level preview');bar.append(title,range,number);const jumps=el('div');jumps.className='row';for(const n of [1,80,159,160,180])jumps.append(btn(String(n),()=>setLevel(n)));bar.append(jumps);p.append(bar);
 const content=el('div');p.append(content);
 function setLevel(v:number){if(!Number.isFinite(v))return;level=Math.max(1,Math.min(180,Math.round(v)));range.value=String(level);number.value=String(level);draw();}
 range.oninput=()=>setLevel(Number(range.value));number.onchange=()=>setLevel(Number(number.value));
 function draw(){if(!c)return;unitPreview.setSkillExtras(c.skill.map(id=>{const s=data.skills.find(s=>s.id===id);return s?new Skill(s).atLevel(level).extraAnimations??[]:[];}));title.textContent=`Level ${level} / 180`;content.replaceChildren();content.append(unitIcons(c));const stats=statsAtLevel(c,level);const grid=el('div');grid.className='preview-stats';for(const k of STAT_KEYS){const card=el('div');card.className='stat-tile';card.append(el('small',k.replaceAll('_',' ').toUpperCase()),el('strong',fmt(stats[k])+(['hit_rate','skill_hit_rate','evade','skill_evade','critical_rate','critical_damage'].includes(k)?'%':'')));grid.append(card);}content.append(grid);const normal=el('p',`Đòn đánh thường: ${fmt(stats.dps)} (ATK × ${DPS_WEIGHTS[c.type].atk} + Magical ATK × ${DPS_WEIGHTS[c.type].magical_atk})`);content.append(normal,el('small',c.attackMoveToTarget?'Animation: Di chuyển tới mục tiêu':'Animation: Đánh tại chỗ'),btn('Thử đòn đánh thường',()=>unitPreview.play('attack')));
  const skills=tab==='skills'&&item?[item as SkillData]:c.skill.map(id=>data.skills.find(s=>s.id===id)).filter((s):s is SkillData=>!!s);
  for(const s of skills){const active=new Skill(s).atLevel(level),card=el('article');card.className='skill-preview';const head=el('div');head.className='skill-heading';if(s.asset){const img=el('img');img.src=s.asset;img.alt='';img.onerror=()=>img.remove();head.append(img);}const titles=el('div');titles.append(el('h3',active.name),el('small',`CD ${active.cooldown} lượt · ${active.cost} khoáng sản`));head.append(titles);card.append(head);if(level>=160&&s.upgrade)card.append(el('p','Đã nâng cấp Lv.160'));card.append(el('p',active.description),el('small',active.moveToTarget?'Animation: Di chuyển tới mục tiêu':'Animation: Thi triển tại chỗ'));for(const e of active.effects){const d=data.effects.find(d=>d.id===e.effect_id);if(!d)continue;const value=new Effect(d).resolve(e,stats);const row=el('div');row.className='effect-result';row.append(el('span',d.name+' · '+TARGET_LABELS[effectTarget(e,d)]),el('strong',d.description?'':fmt(value)+(d.bases.length?'':'%')));card.append(row);if(d.description)card.append(el('p',d.description));if(d.kind==='damage_reflect')card.append(el('small',`Phản ${e.percent}% sát thương HP thực nhận thành sát thương vật lý trong ${e.turns} lượt.`));if(d.periodic)card.append(el('small',`Mỗi lượt × ${e.turns} = ${fmt(value*e.turns)}`));else if(e.turns)card.append(el('small',`${e.turns} lượt`));}const index=c.skill.indexOf(s.id);for(const e of active.extraAnimations??[])card.append(el('small','Extra animation: '+e.asset));if(tab!=='skills')card.append(btn('Chỉnh sửa Skill →',()=>openSkill(s.id)));if(index>=0)card.append(btn('▶ Thi triển',()=>unitPreview.play(index===1?'s2_attack':'s_attack',active.extraAnimations??[])));content.append(card);}
  for(const id of c.ability){const a=data.abilities.find(x=>x.id===id);if(!a)continue;const row=el('div');row.className='skill-preview skill-heading';if(a.asset){const img=el('img');img.src=a.asset;img.alt='';img.onerror=()=>img.remove();row.append(img);}const desc=el('div');desc.append(el('h3',a.name),el('small',a.description));for(const r of a.rules)if(r.kind==='revive')desc.append(el('p',`HP hồi sinh: ${fmt(stats.hp*r.hpPercent/100)} · ${r.chance}%`));row.append(desc);content.append(row);}
  content.append(el('p','Giá trị lý thuyết trước phòng thủ, chí mạng và né tránh. Preview animation không phải mô phỏng trận đấu.'));
 }
 draw();
}
function fmt(n:number){return Number.isFinite(n)?n.toLocaleString('vi-VN',{maximumFractionDigits:2}):'—';}
function newSkill(id:string,characterId:string,name:string):SkillData {
 return {id,name,asset:'',character_id:characterId,cost:1,cooldown:0,description:'',effects:[]};
}
function add(){
 if(tab==='effects'){status('Danh mục effect chuẩn đã có sẵn.');return;}
 if(tab==='skills'&&!(data.characters.length+data.enemies.length)){status('Hãy tạo nhân vật trước.');return;}
 const creating=tab;
 const p=$('detail');p.replaceChildren();
 p.append(el('h2','Tạo mới / '+labels[creating]));
 const form=el('form');form.className='create-id-form';form.noValidate=true;p.append(form);
 const fields=group(form,'Thông tin tạo mới','create-id-fields');
 const ids=new Map<HTMLInputElement,HTMLElement>();
 function idField(name:string,placeholder:string){
  const l=el('label',name),i=el('input'),error=el('small');i.type='text';i.placeholder=placeholder;i.autocomplete='off';i.spellcheck=false;i.required=true;error.className='danger';error.setAttribute('aria-live','polite');l.append(i,error);fields.append(l);ids.set(i,error);return i;
 }
 const idInput=idField((creating==='characters'||creating==='enemies')?(creating==='enemies'?'Enemy ID':'Character ID'):creating==='skills'?'Skill ID':'Ability ID',(creating==='characters'||creating==='enemies')?(creating==='enemies'?'enemy_001':'u1627e-cony'):creating==='skills'?'sk1626_cony':'ability_new');
 const s1=(creating==='characters'||creating==='enemies')?idField('Skill 1 ID','sk1626_cony'):null;
 const s2=(creating==='characters'||creating==='enemies')?idField(creating==='enemies'?'Skill 2 ID (tùy chọn)':'Skill 2 ID','hsk1626_cony'):null;
 if(s2&&creating==='enemies')s2.required=false;
 let owner:HTMLSelectElement|null=null,slot:HTMLSelectElement|null=null;
 if(creating==='skills'){
  const l=el('label','Nhân vật / Enemy');owner=el('select');for(const c of [...data.characters,...data.enemies]){const o=el('option',(data.enemies.includes(c)?'[Enemy] ':'[Character] ')+c.name+' · '+c.id);o.value=c.id;owner.append(o);}const currentSkill=current() as SkillData|undefined;if(currentSkill)owner.value=currentSkill.character_id;l.append(owner);fields.prepend(l);
  const sl=el('label','Trang bị vào slot');slot=el('select');for(const [value,label] of [['','Chưa trang bị'],['0','Skill 1'],['1','Skill 2']]){const o=el('option',label);o.value=value;slot.append(o);}sl.append(slot);fields.append(sl);fields.append(el('small','Nếu chọn slot đã có Skill, kỹ năng cũ vẫn được giữ trong catalog.'));
 }
 function validateIds(){
  const existing=new Set([...data.characters,...data.enemies,...data.skills,...data.abilities,...data.effects].map(x=>x.id));
  const values=Array.from(ids.keys(),i=>i.value.trim());let valid=true;
  for(const [i,error] of ids){const v=i.value.trim();const msg=!v?(i.required?'Vui lòng nhập ID.':''):!/^[A-Za-z0-9_-]+$/.test(v)?'Chỉ dùng chữ, số, dấu - hoặc _.':existing.has(v)?'ID đã tồn tại.':values.filter(x=>x===v).length>1?'ID bị trùng trong form.':'';error.textContent=msg;i.setAttribute('aria-invalid',String(!!msg));if(msg)valid=false;}
  return valid;
 }
 for(const i of ids.keys())i.addEventListener('input',validateIds);
 const message=el('p');message.className='danger';message.setAttribute('aria-live','polite');form.append(message);
 const actions=el('div');actions.className='row';const cancel=btn('Hủy',()=>render());cancel.type='button';const submit=el('button','Tạo '+labels[creating]);submit.type='submit';submit.className='primary';actions.append(cancel,submit);form.append(actions);
 form.onsubmit=e=>{
  e.preventDefault();if(tab!==creating||!validateIds())return;
  const id=idInput.value.trim();
  if((creating==='characters'||creating==='enemies')&&s1&&s2){
   const a=s1.value.trim(),b=s2.value.trim();
   const c={id,name:creating==='enemies'?'Enemy mới':'Nhân vật mới',level:1,rarity:'R',type:'strength',element:'wood',growth:defaultGrowth(),asset:'',skill:b?[a,b]:[a],ability:[],...Object.fromEntries(STAT_KEYS.map(k=>[k,k==='hp'?1000:k==='atk'?100:k==='critical_damage'?150:0])) as Stats} as CharacterData;
   data[creating].push(c);data.skills.push(newSkill(a,id,'Skill 1'));if(b)data.skills.push(newSkill(b,id,'Skill 2'));
  }else if(creating==='skills'&&owner&&slot){
   const c=[...data.characters,...data.enemies].find(x=>x.id===owner!.value);if(!c){message.textContent='Nhân vật không tồn tại.';return;}
   const index=slot.value===''?-1:Number(slot.value);data.skills.push(newSkill(id,c.id,index>=0?'Skill '+(index+1):'Skill mới'));if(index>=0)c.skill[index]=id;
  }else if(creating==='abilities')data.abilities.push({id,name:'Ability mới',asset:'',description:'',cooldown:0,trigger:'turn_start',rules:[]});
  else return;
  selected=id;changed();render();
 };
 idInput.focus();
}
function checkData(){try{const errors=validate(data);if(errors.length){status(errors.join('\n'));return false;}return true;}catch(e){status('JSON không hợp lệ: '+String(e));return false;}}
function download(){if(!checkData())return;const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));const a=el('a');a.href=url;a.download='game-data.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);saveDraft();status('Đã yêu cầu tải JSON. Ghi đè public/data/game-data.json rồi reload Dev Studio để xác nhận lưu.');}
async function main(){const r=await fetch('/data/game-data.json', { cache: 'no-store' });if(!r.ok)throw Error('Không load được catalog');data=repairConyCatalog(migrateGameData(await r.json()));baseline=structuredClone(data);try{const draft=localStorage.getItem(DRAFT_KEY);if(draft){const parsed=JSON.parse(draft);if(!parsed||!(Object.keys(labels) as Tab[]).every(k=>k==='enemies'&&parsed[k]===undefined||Array.isArray(parsed[k])))throw Error('Cấu trúc bản nháp không hợp lệ');data=repairConyCatalog(migrateGameData(parsed));draftStored=true;}}catch(e){console.warn('Không đọc được bản nháp',e);status('Không đọc được bản nháp: '+String(e));}for(const k of Object.keys(labels) as Tab[]){const b=btn(labels[k],()=>navigate(k));b.dataset.tab=k;$('tabs').append(b);}$('tabs').append(btn('Buff đội hình',showTeamBuffs),btn('Ghép Icon Hiệu Ứng',()=>showEffectIconComposer(tab==='effects'?selected:undefined)));const presets=btn('+ 6 Ability / 2 Effect',()=>{const result=addExtraCombatPresets(data);if(result.added){tab='abilities';selected=data.abilities.find(x=>x.name==='Iron Body')?.id??data.abilities[0]?.id??'';changed();render();}status((result.added?`Đã thêm ${result.added} mục vào bản nháp.`:'Không có mục mới để thêm.')+(result.conflicts.length?' Trùng ID effect: '+result.conflicts.join(', '):''));});presets.title='Nạp các Ability và Effect mới vào bản nháp, không ghi đè mục đã có';$('tabs').append(presets);installListTools();$('search').oninput=renderList;$('add').onclick=add;$('export').onclick=download;$('save').onclick=saveDraft;installReset();$('import').onclick=()=> $('file').click();($('file') as HTMLInputElement).onchange=async e=>{const f=(e.target as HTMLInputElement).files?.[0];if(!f)return;try{const d=repairConyCatalog(migrateGameData(JSON.parse(await f.text())));const errors=validate(d);if(errors.length)throw Error(errors.join('\n'));data=d;selected='';changed();render();}catch(err){status(String(err));}finally{(e.target as HTMLInputElement).value='';}};window.addEventListener('beforeunload',e=>{if(dirty&&!draftStored){e.preventDefault();e.returnValue='';}});selected=data.characters[0]?.id??'';render();syncDraftStatus();}main().catch(e=>status(String(e)));