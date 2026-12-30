// Observed pawn positions, disease markers and city panic. Never infer old board state.
import type { City, Color, Config, Game } from "./engine";

const colors: Color[] = ["Blue", "Yellow", "Black", "Red"];
export const DISEASE_STATES = ["uncured", "cured", "eradicated"] as const;
export type DiseaseStatus = typeof DISEASE_STATES[number];
export type BoardSettings = {
  startCity: string | null;
  initialDiseases: Record<Color, DiseaseStatus>;
  initialPanic: Record<string, number>;
  maxPanic: number;
  autoPanic: boolean;
  autoEradication: boolean;
};
export type BoardState = {
  locations: (string | null)[];
  diseases: Record<Color, DiseaseStatus | null>;
  panic: Record<string, number | null>;
};

function requireValid(ok: unknown, message: string): asserts ok {
  if (!ok) throw Error(message);
}
const validStatus = (value: unknown): value is DiseaseStatus => DISEASE_STATES.includes(value as DiseaseStatus);
const whole = (value: unknown, max: number) => typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= max;
const validCity = (cities: City[], id: string) => cities.some(c => c.id === id);
function diseaseMap<T>(value: T): Record<Color,T> {
  return Object.fromEntries(colors.map(color => [color,value])) as Record<Color,T>;
}
const cubeTotal = (g:Game,color:Color) =>
  Object.values(g.cubes?.cities ?? {}).reduce((n,c)=>n+(c[color]??0),0);
export function defaultBoardSettings(cities: City[]): BoardSettings {
  return {
    startCity: cities.find(c=>c.name.trim().toLowerCase()==="atlanta")?.id ?? null,
    initialDiseases: diseaseMap<DiseaseStatus>("uncured"),
    initialPanic: {}, maxPanic: 5, autoPanic: true, autoEradication: true,
  };
}
export function validateBoardSettings(s: BoardSettings,cities: City[]) {
  requireValid(s && (s.startCity===null || validCity(cities,s.startCity)) &&
    whole(s.maxPanic,99) && s.maxPanic>0 &&
    typeof s.autoPanic==="boolean" && typeof s.autoEradication==="boolean" &&
    s.initialDiseases && Object.keys(s.initialDiseases).length===colors.length &&
    colors.every(c=>validStatus(s.initialDiseases[c])) &&
    s.initialPanic && typeof s.initialPanic==="object" && !Array.isArray(s.initialPanic) &&
    Object.entries(s.initialPanic).every(([id,n])=>validCity(cities,id)&&whole(n,s.maxPanic)),
    "Invalid starting board settings.");
}
export function newBoardState(c: Config): BoardState {
  const s=c.boardSettings!;
  return {
    locations: c.players.map(()=>s.startCity),
    diseases: {...s.initialDiseases},
    panic: Object.fromEntries(c.cities.map(city=>[city.id,s.initialPanic[city.id]??0])),
  };
}
export function enableBoardTracking(g:Game) {
  requireValid(!g.boardState,"Board state is already tracked.");
  g.config.boardSettings=defaultBoardSettings(g.config.cities);
  g.boardState={
    locations:g.config.players.map(()=>null),
    diseases:diseaseMap< DiseaseStatus | null >(null),
    panic:Object.fromEntries(g.config.cities.map(c=>[c.id,null])),
  };
}
export function setPlayerLocation(g:Game,player:number,city:string|null) {
  requireValid(g.boardState && Number.isInteger(player) && player>=0 && player<g.config.players.length &&
    (city===null||validCity(g.config.cities,city)),"Choose a valid player and city.");
  g.boardState.locations[player]=city;
}
export function setDiseaseState(g:Game,color:Color,state:DiseaseStatus|null) {
  requireValid(g.boardState&&colors.includes(color)&&(state===null||validStatus(state)),"Choose a disease state.");
  requireValid(state!=="eradicated"||cubeTotal(g,color)===0,"Remove the remaining recorded cubes of this color before marking it eradicated.");
  g.boardState.diseases[color]=state;
  updateEradication(g);
}
export function updateEradication(g:Game) {
  if (!g.ready || !g.boardState || !g.config.boardSettings?.autoEradication || !g.cubes || g.cubes.needsReview || g.cubes.pendingOutbreak) return;
  for (const color of colors) if (g.boardState.diseases[color]==="cured" && cubeTotal(g,color)===0)
    g.boardState.diseases[color]="eradicated";
}
export function setPanic(g:Game,city:string,level:number|null) {
  requireValid(g.boardState&&g.config.boardSettings&&validCity(g.config.cities,city)&&
    (level===null||whole(level,g.config.boardSettings.maxPanic)),"Choose a valid city and panic level.");
  g.boardState.panic[city]=level;
}
export function fillUnknownPanic(g:Game) {
  requireValid(g.boardState,"Board tracking is disabled.");
  for(const city of g.config.cities) if(g.boardState.panic[city.id]===null)g.boardState.panic[city.id]=0;
}
export function recordOutbreakPanic(g:Game,city:string): {panicBefore?:number;panicAfter?:number;panicUnknown?:true} {
  const s=g.config.boardSettings;
  if(!g.boardState||!s?.autoPanic)return {};
  const before=g.boardState.panic[city];
  if(before===null)return {panicUnknown:true};
  const after=Math.min(s.maxPanic,before+1);
  setPanic(g,city,after);
  return {panicBefore:before,panicAfter:after};
}
export function validateBoardState(g:Game) {
  const b=g.boardState,s=g.config.boardSettings;
  requireValid(!!b===!!s,"Board settings and state disagree.");
  if(!b||!s)return;
  validateBoardSettings(s,g.config.cities);
  requireValid(Array.isArray(b.locations)&&b.locations.length===g.config.players.length&&b.locations.every(id=>id===null||validCity(g.config.cities,id))&&
    b.diseases&&Object.keys(b.diseases).length===colors.length&&colors.every(c=>(b.diseases[c]===null||validStatus(b.diseases[c]))&&(b.diseases[c]!=="eradicated"||cubeTotal(g,c)===0))&&
    b.panic&&Object.keys(b.panic).length===g.config.cities.length&&g.config.cities.every(c=>b.panic[c.id]===null||whole(b.panic[c.id],s.maxPanic)),
    "Invalid saved board state.");
}
