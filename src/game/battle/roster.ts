import {Player} from '../Player';
import type {GameData} from '../models';
export function battleRoster(data:GameData,player=Player.open()){
 const ids=data.characters.slice(0,5).map(c=>c.id);if(ids.length!==5)throw Error('Need five characters');
 return ids.map(id=>player.characters.find(c=>c.characterId===id)??player.addCharacter(id,15+Math.floor(Math.random()*6)));
}
