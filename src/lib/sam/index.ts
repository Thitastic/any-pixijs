import { Assets, Container, Matrix, Rectangle, Sprite, Texture, type Ticker } from 'pixi.js';
import { parseSam, parsePlist, matMul, type SamData, type PlistData, type Affine } from './parser.js';
export { parseSam, parsePlist } from './parser.js';
export const ACTIONS = ['idle','walk','attack_ready','attack','target','knockback','s_attack_ready','s_attack','s2_attack_ready','s2_attack'] as const;
export type Action = typeof ACTIONS[number];
export const MENU_ACTIONS = ['basic_ready','ready','basic_start','start'] as const;
export type MenuAction = typeof MENU_ACTIONS[number];
export type AnimationType = 'character' | 'menu' | 'static' | 'custom';
export type AnimationAction = Action | MenuAction;
export type MenuMode = 'basic' | 'normal' | 'sequence';

export interface StaticPart { name:string; x:number; y:number }
export interface StaticLayout { parts?:StaticPart[]; columns?:number; gap?:number; names?:string[] }
export interface SamPaths { sam?:string|null; plist:string; atlas:string; staticLayout?:StaticLayout }
const identity=():Affine=>({a:1,b:0,c:0,d:1,tx:0,ty:0});
/** Build a single static pose, with coordinates referring to untrimmed image top-left. */
export function staticSam(plist:PlistData, layout:StaticLayout={}):SamData {
  const names=layout.names??Object.keys(plist).filter(k=>Number.isFinite(plist[k]?.w));
  const columns=layout.columns??Math.max(1,names.length), gap=layout.gap??0;
  if(!Number.isInteger(columns)||columns<1||!Number.isFinite(gap)||gap<0)throw new Error('Invalid static layout');
  const size=(name:string)=>{const r=plist[name]??plist[name.endsWith('.png')?name.slice(0,-4):name+'.png'];if(!r||!Number.isFinite(r.w))throw new Error(`Unknown atlas sprite: ${name}`);return {width:r.sourceW||(r.rotated?r.h:r.w),height:r.sourceH||(r.rotated?r.w:r.h)};};
  const parts:StaticPart[]=layout.parts??[];
  if(!layout.parts){let x=0,y=0,rowH=0;names.forEach((name,i)=>{if(i%columns===0&&i>0){x=0;y+=rowH+gap;rowH=0;}const d=size(name);parts.push({name,x,y});x+=d.width+gap;rowH=Math.max(rowH,d.height);});}
  if(!parts.length)throw new Error('No static sprites');
  const images=parts.map(p=>({name:p.name,...size(p.name),matrix:identity()}));
  const frames=[parts.map((p,i)=>{if(!Number.isFinite(p.x)||!Number.isFinite(p.y))throw new Error('Invalid static position');return {objectNum:i,resNum:i,matrix:{...identity(),tx:p.x,ty:p.y},color:[255,255,255,255]};})];
  return {animRate:1,mX:0,mY:0,mWidth:Math.max(...parts.map((p,i)=>p.x+images[i].width)),mHeight:Math.max(...parts.map((p,i)=>p.y+images[i].height)),images,frames,numFrames:1,labels:[{name:'static',start:0,end:0}]};
}
export interface PlayOptions { loop?:boolean; returnToIdle?:boolean; restart?:boolean; onComplete?:()=>void }
export interface CharacterOptions { menuMode?:MenuMode; type?:AnimationType; idle?:boolean|string; autoPlay?:boolean; ticker?:Ticker; speed?:number; fps?:number; animations?:Partial<Record<AnimationAction,string|string[]>> }
interface Resource { texture:Texture; local:Affine }
interface Clip { name:string; frames:number[] }
async function get(url:string) { const r=await fetch(url); if(!r.ok) throw new Error(`${url}: HTTP ${r.status}`); return r; }
export class SamAsset {
  readonly resources: (Resource|undefined)[];
  readonly clips = new Map<string,Clip>();
  readonly warnings:string[]=[];
  private instances=0;
  private disposed=false;
  private constructor(readonly data:SamData, plist:PlistData, readonly atlas:Texture) {
    for(const l of data.labels) this.clips.set(l.name,{name:l.name,frames:Array.from({length:l.end-l.start+1},(_,i)=>l.start+i)});
    const meta=plist._metadata;
    if(meta.width && meta.height && (meta.width!==atlas.width || meta.height!==atlas.height)) this.warnings.push('Atlas size differs from PLIST metadata');
    this.resources=data.images.map(img=>{
      const rect=plist[img.name] ?? plist[img.name.endsWith('.png')?img.name.slice(0,-4):img.name+'.png'];
      if(!rect || !Number.isFinite(rect.w)) { this.warnings.push(`Missing sprite: ${img.name}`); return undefined; }
      if(rect.w<=0||rect.h<=0||rect.x<0||rect.y<0||rect.x+rect.w>atlas.width||rect.y+rect.h>atlas.height){this.warnings.push(`Invalid atlas rectangle: ${img.name}`);return undefined;}
      const sw=rect.rotated?rect.h:rect.w, sh=rect.rotated?rect.w:rect.h;
      const dx=((img.width||rect.sourceW||sw)-sw)/2+rect.offsetX;
      const dy=((img.height||rect.sourceH||sh)-sh)/2+rect.offsetY;
      // Raw atlas crop, then undo clockwise packing with a local -90° transform.
      const crop=new Texture({source:atlas.source,frame:new Rectangle(rect.x,rect.y,rect.w,rect.h)});
      const untrim:Affine=rect.rotated?{a:0,b:1,c:-1,d:0,tx:dx,ty:dy+rect.w}:{a:1,b:0,c:0,d:1,tx:dx,ty:dy};
      return {texture:crop,local:matMul(img.matrix,untrim)};
    });
  }
  static async load(paths:SamPaths):Promise<SamAsset> {
    const [sam,plist,atlas]=await Promise.all([paths.sam?.trim()?get(paths.sam).then(r=>r.arrayBuffer()):Promise.resolve(null),get(paths.plist).then(r=>r.text()),Assets.load<Texture>(paths.atlas)]);
    const parsed=parsePlist(plist);
    return new SamAsset(sam?.byteLength?parseSam(sam):staticSam(parsed,paths.staticLayout),parsed,atlas);
  }
  create(options:CharacterOptions={}):SamCharacter {
    if(options.type==='static'&&!this.isStatic) throw new Error('Static type requires an empty or omitted SAM');
    if(options.type==='menu'&&!this.isStatic) return new SamMenu(this,options);
    return new SamCharacter(this,this.isStatic?{...options,idle:false,autoPlay:false}:options);
  }
  createMenu(options:CharacterOptions={}):SamMenu { return new SamMenu(this,options); }
  get isStatic(){return this.data.labels.length===1&&this.data.labels[0].name==='static'&&this.data.numFrames===1;}
  retain(){if(this.disposed) throw new Error('SAM asset disposed');this.instances++;}
  release(){this.instances--;}
  destroy(){if(this.instances) throw new Error('Destroy characters before their asset');if(this.disposed)return;this.disposed=true;for(const r of this.resources)r?.texture.destroy(false);}
}
export class SamCharacter extends Container {
  private readonly sprites=new Map<number,Sprite>();
  private readonly clips=new Map<string,Clip>();
  private clip?:Clip;
  private frame=0;
  private elapsed=0;
  private playing=false;
  private loop=false;
  private returnToIdle=false;
  private done?:()=>void;
  private ticker?:Ticker;
  private readonly idleName:string|false;
  private readonly samTick=(ticker:Ticker)=>this.advanceAnimation(ticker.deltaMS);
  private readonly matrix=new Matrix();
  private rate:number;
  private playbackSpeed=1;
  get speed(){return this.playbackSpeed;}
  set speed(value:number){if(!Number.isFinite(value)||value<0)throw new Error('Invalid speed');this.playbackSpeed=value;}
  get fps(){return this.rate;}
  get animation(){return this.clip?.name;}
  get currentFrame(){return this.frame;}
  get sourceFrame(){return this.clip?.frames[this.frame]??-1;}
  get isPlaying(){return this.playing;}
  get animations(){return [...this.clips.keys()];}
  constructor(readonly asset:SamAsset, options:CharacterOptions={}){
    super();
    this.rate=options.fps??(asset.data.animRate||24);
    if(!Number.isFinite(this.rate)||this.rate<=0)throw new Error('Invalid FPS');
    this.speed=options.speed??1;
    this.idleName=options.idle===false?false:typeof options.idle==='string'?options.idle:'idle';
    for(const [name,clip] of asset.clips)this.clips.set(name,clip);
    for(const [name,labels] of Object.entries(options.animations??{})){
      if(labels)this.defineClip(name,typeof labels==='string'?[labels]:labels);
    }
    asset.retain();
    this.ticker=options.ticker;
    this.ticker?.add(this.samTick);
    const first=(this.idleName&&this.clips.has(this.idleName)?this.idleName:undefined)??this.clips.keys().next().value;
    if(first){this.play(first,{loop:first===this.idleName});if(options.autoPlay===false||this.idleName===false)this.pause();}
  }
  has(name:string){return this.clips.has(name);}
  defineClip(name:string,labels:string[]){
    if(!labels.length)throw new Error('Empty animation sequence');
    const frames=labels.flatMap(label=>{const clip=this.asset.clips.get(label);if(!clip)throw new Error(`Unknown SAM label: ${label}`);return clip.frames;});
    this.clips.set(name,{name,frames});
  }
  play(name:string,options:PlayOptions={}):boolean {
    const clip=this.clips.get(name);if(!clip)return false;
    if(options.restart===false&&this.clip===clip&&this.playing)return true;
    this.clip=clip;this.frame=0;this.elapsed=0;this.playing=true;
    this.loop=options.loop??(name===this.idleName||name==='walk');
    this.returnToIdle=options.returnToIdle??!this.loop;this.done=options.onComplete;
    this.renderPose();return true;
  }
  idle(){return this.idleName?this.play(this.idleName,{loop:true,restart:false}):false;}
  pause(){this.playing=false;}
  resume(){if(this.clip)this.playing=true;}
  stop(){this.pause();this.elapsed=0;this.done=undefined;this.returnToIdle=false;}
  seek(frame:number){if(!this.clip||!Number.isFinite(frame))return;this.frame=Math.max(0,Math.min(this.clip.frames.length-1,Math.floor(frame)));this.elapsed=0;this.renderPose();}
  setFacing(direction:'left'|'right'){this.scale.x=Math.abs(this.scale.x)*(direction==='left'?-1:1);}
  update(deltaMS:number){this.advanceAnimation(deltaMS);}
  advanceAnimation(deltaMS:number){
    if(!this.playing||!this.clip||!Number.isFinite(deltaMS)||deltaMS<=0)return;
    const duration=1000/this.rate;
    this.elapsed+=deltaMS*this.speed;
    const steps=Math.floor(this.elapsed/duration);if(!steps)return;
    this.elapsed-=steps*duration;
    const next=this.frame+steps, count=this.clip.frames.length;
    if(this.loop){this.frame=next%count;this.renderPose();return;}
    if(next<count){this.frame=next;this.renderPose();return;}
    this.frame=count-1;this.renderPose();this.playing=false;
    const callback=this.done;this.done=undefined;
    if(this.returnToIdle&&this.idleName&&this.clip.name!==this.idleName)this.idle();
    callback?.();
  }
  private renderPose(){
    if(!this.clip)return;
    for(const sprite of this.sprites.values())sprite.visible=false;
    let index=0;
    for(const obj of this.asset.data.frames[this.clip.frames[this.frame]]??[]){
      const resource=this.asset.resources[obj.resNum];if(!resource)continue;
      let sprite=this.sprites.get(obj.objectNum);
      if(!sprite){sprite=new Sprite(resource.texture);this.sprites.set(obj.objectNum,sprite);this.addChild(sprite);}
      sprite.texture=resource.texture;sprite.visible=true;
      const m=matMul(obj.matrix,resource.local);
      this.matrix.set(m.a,m.c,m.b,m.d,m.tx,m.ty);
      sprite.setFromMatrix(this.matrix);
      sprite.tint=(obj.color[0]<<16)|(obj.color[1]<<8)|obj.color[2];sprite.alpha=obj.color[3]/255;
      this.setChildIndex(sprite,index++);
    }
  }
  override destroy(){if(this.destroyed)return;this.ticker?.remove(this.samTick);this.stop();this.asset.release();super.destroy({children:true});this.sprites.clear();}
}

/** Menu sequences preserve the original SAM coordinate system. */
export class SamMenu extends SamCharacter {
  private busy=false;
  readonly menuMode:MenuMode;
  constructor(asset:SamAsset, options:CharacterOptions={}) {
    super(asset,{...options,idle:false,autoPlay:false});
    this.menuMode=options.menuMode??'sequence';
    if(options.autoPlay!==false)this.ready();
  }
  get isBusy(){return this.busy;}
  ready(){
    this.busy=false;
    this.stop();
    const names=this.menuMode==='basic'?['basic_ready','ready']:['ready','basic_ready'];
    const chosen=names.find(name=>this.has(name));
    const wait=()=>{if(chosen)this.play(chosen,{loop:true,returnToIdle:false});};
    if(this.menuMode==='sequence'&&this.has('basic_ready')&&this.has('ready'))this.play('basic_ready',{loop:false,returnToIdle:false,onComplete:wait});
    else wait();
  }
  activate(onComplete?:()=>void):boolean {
    if(this.busy)return false;
    this.busy=true;
    this.stop();
    const available=(this.menuMode==='normal'?['start','basic_start']:['basic_start','start']).filter(name=>this.has(name));
    const clips=this.menuMode==='sequence'?available:available.slice(0,1);
    const next=()=>{
      const name=clips.shift();
      if(name)this.play(name,{loop:false,returnToIdle:false,onComplete:next});
      else {this.busy=false;onComplete?.();}
    };
    next();return true;
  }
}
