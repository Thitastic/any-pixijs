import {Application} from 'pixi.js';
import {RPGBattleScreen} from './screens/RPGBattleScreen';
async function main(){const app=new Application();await app.init({width:1920,height:1080,background:0x111b2d,antialias:true});document.body.appendChild(app.canvas);const screen=new RPGBattleScreen(app.ticker);app.stage.addChild(screen);await screen.init();}
void main().catch(e=>{console.error(e);const message=document.createElement('p');message.textContent=String(e);document.body.appendChild(message)});
