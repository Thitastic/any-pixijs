import { resolveCharacterAnimation, type CharacterAnimationAction } from '../game/characterAnimations';
import { fixConyAssetPath } from './cony-path-migration';
import { Application, Container } from 'pixi.js';
import { SamAsset, type SamCharacter } from '../lib/sam';
import { characterAssets, extraAnimationAssets, type SkillExtraAnimation } from '../game/models';

export class UnitPreview {
  private app?: Application;
  private actor?: SamCharacter;
  private asset?: SamAsset;
  private host: HTMLElement;
  private stage: HTMLElement;
  private info: HTMLElement;
  private clips: HTMLSelectElement;
  private generation = 0;
  private id = '';
  private idle = '';
  private setup?: Promise<Application>;
  private zoom = 1;
  private fitScale = 1;
  private flipX = false;
  private applyOrientation(){
    const scale=this.fitScale*this.zoom;
    this.frame.scale.set(this.flipX?-scale:scale,scale);
    const thumbnail=this.stage.querySelector('img');
    if(thumbnail)thumbnail.style.transform=this.flipX?'scaleX(-1)':'';
  }
  private frame = new Container();
  private actionToken=0;
  private extraActor?: SamCharacter;
  private extraAsset?: SamAsset;
  private skill2Button: HTMLButtonElement;
  private hasSkill2 = false;
  setSkillAvailability(hasSkill2: boolean) {
    this.hasSkill2 = hasSkill2;
    this.skill2Button.hidden = !hasSkill2;
    this.skill2Button.style.display = hasSkill2 ? "" : "none";
  }
  private skillExtras: SkillExtraAnimation[][]=[[],[]];
  setSkillExtras(extras:SkillExtraAnimation[][]){this.skillExtras=extras;}
  private clearExtra(){this.extraActor?.destroy();this.extraActor=undefined;this.extraAsset?.destroy();this.extraAsset=undefined;}
  private cancelAction(){this.actionToken++;this.extraDone?.();this.extraDone=undefined;this.clearExtra();}

  constructor(host: HTMLElement) {
    this.host = host;
    this.stage = document.createElement('div'); this.stage.className = 'unit-stage';
    this.info = document.createElement('p'); this.info.className = 'muted';
    this.clips = document.createElement('select'); this.clips.setAttribute('aria-label','SAM clip');
    const controls = document.createElement('div'); controls.className='row';
    const button = (text:string, fn:()=>void) => {const b=document.createElement('button');b.textContent=text;b.onclick=fn;controls.append(b);return b;};
    button('Idle',()=>this.play('idle')); button('Walk / Run',()=>this.play('walk')); button('Attack',()=>this.play('attack'));
    button('Skill 1',()=>this.play('s_attack')); this.skill2Button=button('Skill 2',()=>this.play('s2_attack')); this.setSkillAvailability(false);
    button('Chịu sát thương',()=>this.play('target'));
    button('Mất lượt',()=>this.play('knockback'));
    button('Chết',()=>this.play('death'));
    button('Pause / Play',()=>{const current=this.extraActor??this.actor;if(current?.isPlaying)current.pause();else current?.resume();});
    button('Phát clip',()=>this.playClip(this.clips.value));
    const zoom=document.createElement('input');zoom.type='range';zoom.min='0.4';zoom.max='2';zoom.step='0.05';zoom.value='1';zoom.setAttribute('aria-label','Zoom animation');zoom.oninput=()=>{this.zoom=Number(zoom.value);this.applyOrientation();};
    const label=document.createElement('label');label.textContent='Zoom nhân vật';label.append(zoom);
    host.replaceChildren(this.stage,controls,this.clips,label,this.info);
  }
  private getApp():Promise<Application> {
    if(!this.setup) this.setup=(async()=>{const app=new Application();await app.init({width:480,height:310,background:0x151e2a,antialias:true,autoStart:true});app.stage.addChild(this.frame);this.app=app;return app;})().catch(e=>{this.setup=undefined;throw e;});
    return this.setup;
  }
  private clearActor(){this.cancelAction();this.actor?.destroy();this.actor=undefined;this.asset?.destroy();this.asset=undefined;this.clips.replaceChildren();this.frame.position.set(0);this.frame.scale.set(1);}
  clear(){this.setSkillAvailability(false);this.generation++;this.id='';this.clearActor();this.host.hidden=true;this.app?.stop();}
  async show(id:string, override = "", flipX = false){
    this.flipX=flipX;this.applyOrientation();
    id = fixConyAssetPath(id);
    const raw = fixConyAssetPath(override).trim().replace(/\\/g, "/");
    const publicIndex = raw.lastIndexOf("/public/");
    const normalized = publicIndex >= 0 ? raw.slice(publicIndex + 7) : raw.replace(/^public\//, "/");
    const base = normalized.replace(/-(?:body|thum|thumb)\.(?:png|plist|sam)$/i, "").replace(/-body$/i, "");
    const paths = base.startsWith("/res/units/") && base.split("/").length === 5 ? { sam: `${base}-body.sam`, plist: `${base}-body.plist`, atlas: `${base}-body.png`, thumb: `${base}-thum.png` } : characterAssets(id);
    const key = JSON.stringify(paths);
    this.host.hidden=false;if(key===this.id)return;
    this.id=key;const token=++this.generation;this.clearActor();this.stage.replaceChildren();this.info.textContent='Đang tải SAM…';
    try {
      const app=await this.getApp();if(token!==this.generation)return;
      const asset=await SamAsset.load(paths);if(token!==this.generation){asset.destroy();return;}
      this.asset=asset;
      const names=[...asset.clips.keys()];this.idle=names.includes('idle')?'idle':names[0]??'';
      if(!this.idle)throw Error('SAM không có clip');
      const actor=asset.create({idle:this.idle,ticker:app.ticker});this.actor=actor;this.frame.addChild(actor);
      actor.play(this.idle,{loop:true});
      const b=actor.getLocalBounds();this.fitScale=Math.min(400/Math.max(1,b.width),245/Math.max(1,b.height));
      actor.position.set(-b.x-b.width/2,-b.y-b.height);this.frame.position.set(240,275);this.applyOrientation();
      for(const name of names){const o=document.createElement('option');o.value=name;o.textContent=name;this.clips.append(o);}
      this.stage.replaceChildren(app.canvas);app.start();this.info.textContent=`${names.length} clip · ${id} | PNG: ${paths.atlas}`;
    } catch(e){if(token!==this.generation)return;this.clearActor();this.app?.stop();const img=document.createElement('img');img.src=paths.thumb;img.alt=id;img.onerror=()=>{img.remove();};this.stage.replaceChildren(img);this.applyOrientation();this.info.textContent='Không tải được SAM; dùng thumbnail nếu có. '+String(e)+' | SAM: '+paths.sam+' | PLIST: '+paths.plist+' | PNG: '+paths.atlas+' | Thumbnail: '+paths.thumb;this.id='';}
  }
  play(action:string, extras?:SkillExtraAnimation[]){
    const actor=this.actor;if(!actor)return;
    if((action==='skill2'||action==='s2_attack')&&!this.hasSkill2)return;
    this.cancelAction();const token=this.actionToken;
    const list=structuredClone(extras??((action==='s_attack'||action==='skill1')?this.skillExtras[0]:(action==='s2_attack'||action==='skill2')?this.skillExtras[1]:[])??[]);
    const valid=()=>this.actor===actor&&this.actionToken===token;
    const idle=()=>{if(valid()&&this.idle)actor.play(this.idle,{loop:true});};
    const mapping: Record<string, CharacterAnimationAction> = {
      idle:'idle', walk:'walk', run:'walk', attack:'attack', target:'hit', hit:'hit',
      knockback:'skip_turn', skip_turn:'skip_turn', death:'death',
      s_attack:'skill1', skill1:'skill1', s2_attack:'skill2', skill2:'skill2',
    };
    const kind=mapping[action];
    const sequence=kind ? resolveCharacterAnimation(kind,name=>actor.has(name)) : (actor.has(action)?[action]:[]);
    if(kind==='idle'&&!sequence.length&&this.idle)sequence.push(this.idle);
    if(!sequence.length){this.info.textContent=`Không có clip chính cho ${action}. Hãy chọn clip thủ công.`;return;}
    const run=(index:number)=>{
      if(!valid())return;
      const name=sequence[index];
      if(name===undefined){
        // Death holds the last frame; all other one-shot actions return to idle.
        if(kind!=='death'){idle();void this.playExtras(list,token);}
        return;
      }
      this.clips.value=name;this.info.textContent='Đang phát: '+name;
      actor.play(name,{loop:kind==='idle'||kind==='walk'||name===this.idle,returnToIdle:false,onComplete:()=>run(index+1)});
    };
    run(0);
  }
  private async playExtras(list:SkillExtraAnimation[],token:number){
    for(const config of list){
      if(token!==this.actionToken||!this.actor||!this.app)return;
      try{
        const paths=extraAnimationAssets(config.asset);
        const asset=await SamAsset.load(paths);
        if(token!==this.actionToken||!this.actor||!this.app){asset.destroy();return;}
        this.extraAsset=asset;
        const names=[...asset.clips.keys()];const clip=config.clip?.trim()||names[0];
        if(!clip||!asset.clips.has(clip))throw Error('Không có clip '+(clip??'(trống)')+'; clips: '+names.join(', '));
        const fx=asset.create({ticker:this.app.ticker,autoPlay:false,idle:false});this.extraActor=fx;
        fx.position.set(this.actor.x+(config.x??0),this.actor.y+(config.y??0));fx.scale.set(config.scale??1);this.frame.addChild(fx);
        this.info.textContent='Extra animation: '+clip+' | '+paths.atlas;
        await new Promise<void>(resolve=>{this.extraDone=resolve;fx.play(clip,{loop:false,returnToIdle:false,onComplete:resolve});});
        if(token!==this.actionToken)return;
        this.extraDone=undefined;this.clearExtra();
      }catch(e){if(token!==this.actionToken)return;this.clearExtra();this.info.textContent='Không tải được extra animation: '+String(e);return;}
    }
  }
  private extraDone?:()=>void;
  playClip(name:string){const actor=this.actor;if(!actor||!actor.has(name))return;this.cancelAction();const token=this.actionToken;this.clips.value=name;actor.play(name,{loop:name===this.idle,returnToIdle:false,onComplete:()=>{if(this.actor===actor&&this.actionToken===token&&this.idle)actor.play(this.idle,{loop:true});}});this.info.textContent='Đang phát: '+name;}
}
