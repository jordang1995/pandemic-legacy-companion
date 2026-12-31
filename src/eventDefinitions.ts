// Configurable event effects. The compatibility defaults describe only the
// effects already implemented in the companion, not future campaign cards.
import type {Config} from "./engine";

export const EFFECT_LABELS = {
  manual:"Record use only",
  move:"Move a pawn",
  build:"Place a research station",
  removeCubes:"Remove cubes",
  bonus:"Grant bonus actions",
  discardForBonus:"Spend city cards for bonus actions",
  skip:"Skip the next regular infection phase",
  removeInfection:"Remove an infection discard card",
  reorder:"Reveal and reorder infection cards",
} as const;
export type EffectKind=keyof typeof EFFECT_LABELS;
export type EventEffect = {kind:EffectKind;amount?:number;actionsOnly?:boolean;infectIntensify?:boolean;panicLimit?:number};
export type EventDefinition={event:string;effect:EventEffect};
export const eventKey=(s:string)=>s.trim().toLowerCase();
const legacy:Record<string,EventEffect>={
  airlift:{kind:"move"},
  "government grant":{kind:"build",panicLimit:2},
  "remote treatment":{kind:"removeCubes",amount:2},
  "borrowed time":{kind:"bonus",amount:2,actionsOnly:true},
  "flexible aid package":{kind:"discardForBonus",amount:3,actionsOnly:true},
  "one quiet night":{kind:"skip"},
  "resilient population":{kind:"removeInfection",infectIntensify:true},
  forecast:{kind:"reorder",amount:6},
};
export const amountLimit=(kind:EffectKind)=>kind==="bonus"?999:kind==="reorder"?48:kind==="removeCubes"||kind==="discardForBonus"?99:0;
export function defaultEffect(kind:EffectKind):EventEffect {
  return {kind,...(amountLimit(kind)?{amount:1}:{}),...(kind==="bonus"||kind==="discardForBonus"?{actionsOnly:true}:{})};
}
export function resolveEventEffect(config:Pick<Config,"eventDefinitions">,name:string):EventEffect {
  const key=eventKey(name);
  const custom=config.eventDefinitions?.find(d=>eventKey(d.event)===key);
  return custom?.effect??(Object.hasOwn(legacy,key)?legacy[key]:{kind:"manual"});
}
export function replaceEventDefinition(entries:EventDefinition[],event:string,effect?:EventEffect):EventDefinition[]{
  const next=entries.filter(e=>eventKey(e.event)!==eventKey(event));
  return effect?[...next,{event,effect}]:next;
}
export function validateEventDefinitions(entries:unknown):void {
  if(entries===undefined)return;
  const require=(ok:unknown)=>{if(!ok)throw Error("Invalid event effect configuration.");};
  require(Array.isArray(entries));
  const seen=new Set<string>();
  for(const entry of entries as EventDefinition[]){
    require(entry&&typeof entry.event==="string"&&!!eventKey(entry.event)&&!seen.has(eventKey(entry.event)));
    seen.add(eventKey(entry.event));
    const e=entry.effect;
    require(e&&typeof e==="object"&&!Array.isArray(e)&&Object.hasOwn(EFFECT_LABELS,e.kind));
    require(Object.keys(e).every(key=>["kind","amount","actionsOnly","infectIntensify","panicLimit"].includes(key)));
    const limit=amountLimit(e.kind);
    require(limit?Number.isInteger(e.amount)&&e.amount!>=1&&e.amount!<=limit:e.amount===undefined);
    require(e.actionsOnly===undefined||typeof e.actionsOnly==="boolean");
    require(e.infectIntensify===undefined||typeof e.infectIntensify==="boolean");
    require(e.panicLimit===undefined||e.kind==="build"&&Number.isInteger(e.panicLimit)&&e.panicLimit>=0&&e.panicLimit<=99);
  }
}
