// Character-specific rules are data, resolved for the player whose ability
// applies. Old profiles retain their existing behavior until explicitly edited.
import type {Config,Game} from "./engine";
import type {MovementSettings} from "./gameRules";

export const FLAG_MODIFIERS = {
  directOtherPawns:"Control other players' movement",
  rendezvous:"Move a pawn to another pawn's location",
  shareAnyCityCard:"Give any city card when sharing",
  removeCuredOnArrival:"Remove cured cubes on arrival",
  treatAll:"Remove all cubes of the chosen color when treating",
  removeOnCure:"Remove newly cured cubes at this pawn's location",
  buildWithoutCityCard:"Build without discarding the city card",
  cureWithoutStation:"Discover cures without a research station",
} as const;
export const NUMBER_MODIFIERS = {
  cureCardDiscount:"Fewer cards needed to cure",
  extraActions:"Additional actions per turn",
} as const;
export type CharacterModifiers = Partial<Record<keyof typeof FLAG_MODIFIERS,boolean> & Record<keyof typeof NUMBER_MODIFIERS,number>>;
export type CharacterModifierEntry = {character:string;modifiers:CharacterModifiers};
export const characterKey=(s:string)=>s.trim().toLowerCase();

// Compatibility adapter only. These are the existing tracker behaviors,
// not a catalogue of any additional or unrevealed character abilities.
function legacyModifiers(character:string,rules?:MovementSettings):CharacterModifiers {
  switch(characterKey(character)){
    case "dispatcher":return {directOtherPawns:rules?.dispatcher!==false,rendezvous:rules?.dispatcher!==false};
    case "medic":return {removeCuredOnArrival:rules?.medicArrival!==false,treatAll:rules?.treatMedicAll!==false,removeOnCure:rules?.medicCureRemoval!==false};
    case "researcher":return {shareAnyCityCard:rules?.researcherShareAny!==false};
    case "scientist":return {cureCardDiscount:rules?.scientistCureDiscount??1};
    default:return {};
  }
}
type ModifierConfig=Pick<Config,"characterModifiers"|"movementSettings">;
export function resolveCharacterModifiers(config:ModifierConfig,character:string|null|undefined):CharacterModifiers {
  if(!character)return {};
  return config.characterModifiers?.find(e=>characterKey(e.character)===characterKey(character))?.modifiers
    ??legacyModifiers(character,config.movementSettings);
}
export function modifiersFor(g:Game,player:number):CharacterModifiers {
  return resolveCharacterModifiers(g.config,g.characterAssignments?.[player]);
}
export function replaceCharacterModifiers(entries:CharacterModifierEntry[],character:string,modifiers?:CharacterModifiers):CharacterModifierEntry[]{
  const next=entries.filter(e=>characterKey(e.character)!==characterKey(character));
  return modifiers===undefined?next:[...next,{character,modifiers}];
}
export function validateCharacterModifiers(entries:unknown,baseActions=4):void {
  if(entries===undefined)return;
  const valid=(condition:unknown)=>{if(!condition)throw Error("Invalid character modifiers.");};
  valid(Array.isArray(entries));
  const seen=new Set<string>();
  for(const entry of entries as CharacterModifierEntry[]){
    valid(entry&&typeof entry.character==="string"&&!!characterKey(entry.character)&&!seen.has(characterKey(entry.character)));
    seen.add(characterKey(entry.character));
    valid(entry.modifiers&&typeof entry.modifiers==="object"&&!Array.isArray(entry.modifiers));
    for(const [key,value] of Object.entries(entry.modifiers)){
      if(Object.hasOwn(FLAG_MODIFIERS,key))valid(typeof value==="boolean");
      else if(Object.hasOwn(NUMBER_MODIFIERS,key)){
        valid(typeof value==="number"&&Number.isInteger(value)&&value>=0&&value<=(key==="extraActions"?999-baseActions:99));
      }else valid(false);
    }
  }
}
