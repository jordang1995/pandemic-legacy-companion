// An independent record of public physical infection-deck observations.
// No player cards, campaign state, hidden order, board or setup dependencies.
import * as E from "./engine";
import {DEFAULT_CITIES} from "./cityCatalogue";

export const BASIC_INFECTION_KEY="pamdemic-infection-only-v1";
export const BASIC_RATES=[2,2,2,3,3,4] as const;
export const basicCities=():E.City[]=>E.COLORS.flatMap((color,i)=>DEFAULT_CITIES[color].map((name,j)=>({id:"city-"+i+"-"+j,name,color})));
export type InfectionState={
  layers:E.Layer[];
  discard:string[];
  removed:string[];
  epidemics:number;
  step:"draw"|"bottom"|"intensify";
};
export type InfectionSave={version:1;state:InfectionState;history:{label:string;state:InfectionState}[]};
export function fresh():InfectionSave {
  return {version:1,state:{layers:[{cards:basicCities().map(c=>c.id),known:false}],discard:[],removed:[],epidemics:0,step:"draw"},history:[]};
}
export const infectionRate=(s:InfectionState)=>BASIC_RATES[Math.min(s.epidemics,BASIC_RATES.length-1)];
export function record(s:InfectionState,id:string){
  E.assert(s.step==="draw"||s.step==="bottom","Finish intensifying first.");
  const bottom=s.step==="bottom";
  E.takeInfectionLayerEdge(s,bottom?"bottom":"top",id);
  s.discard.push(id);
  if(bottom){s.epidemics++;s.step="intensify";}
}
export function epidemic(s:InfectionState){
  E.assert(s.step==="draw"&&E.infectionCount(s)>0,"Finish the current epidemic or check the empty deck.");
  s.step="bottom";
}
export function intensify(s:InfectionState){
  E.assert(s.step==="intensify","Record the epidemic bottom card first.");
  if(s.discard.length)s.layers.unshift({cards:[...s.discard],known:false});
  s.discard=[];s.step="draw";
}
export function remove(s:InfectionState,id:string){
  E.assert(s.discard.includes(id),"Choose a card in the discard.");
  s.discard=s.discard.filter(x=>x!==id);s.removed.push(id);
}
export function reveal(s:InfectionState,observed:string[],reordered:string[]){
  E.assert(s.step==="draw","Finish the epidemic first.");
  E.assert(observed.length>0&&observed.length===reordered.length&&new Set(observed).size===observed.length&&new Set(reordered).size===reordered.length&&observed.every(id=>reordered.includes(id)),"Reorder exactly the observed cards.");
  // Validate on a copy so an impossible observation cannot partially consume cards.
  const next={layers:structuredClone(s.layers)};
  for(const id of observed)E.takeInfectionLayerEdge(next,"top",id);
  s.layers=[{cards:[...reordered],known:true},...next.layers];
}
export function commit(save:InfectionSave,label:string,fn:(s:InfectionState)=>void):InfectionSave{
  const state=structuredClone(save.state);fn(state);validate(state);
  return {version:1,state,history:[...save.history,{label,state:save.state}]};
}
export function undo(save:InfectionSave):InfectionSave {
  const previous=save.history.at(-1);
  return previous?{version:1,state:previous.state,history:save.history.slice(0,-1)}:save;
}
function validate(s:InfectionState){
  E.assert(!!s&&Array.isArray(s.layers)&&s.layers.every(l=>l&&typeof l.known==="boolean"&&Array.isArray(l.cards)&&l.cards.length>0)&&Array.isArray(s.discard)&&Array.isArray(s.removed),"Invalid infection deck.");
  E.assert(["draw","bottom","intensify"].includes(s.step)&&Number.isSafeInteger(s.epidemics)&&s.epidemics>=0&&(s.step!=="intensify"||s.epidemics>0),"Invalid epidemic state.");
  const cards=[...s.layers.flatMap(l=>l.cards),...s.discard,...s.removed];
  const expected=basicCities().map(c=>c.id);
  E.assert(cards.length===expected.length&&new Set(cards).size===cards.length&&cards.every(id=>expected.includes(id)),"Missing, duplicate or unknown infection cards.");
}
export function restore(raw:string):InfectionSave {
  const save=JSON.parse(raw) as InfectionSave;
  E.assert(save?.version===1&&Array.isArray(save.history),"Unsupported infection tracker save.");
  validate(save.state);
  for(const entry of save.history){E.assert(typeof entry.label==="string","Invalid undo history.");validate(entry.state);}
  return save;
}
