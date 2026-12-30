// Building inventory and observed city placements. No pawn movement or action
// costs are inferred: the players still apply the physical game rules.
import type { City, Game } from "./engine";

export const RESEARCH_STATION = "research-station";
export type BuildingType = { id: string; name: string; supply: number; cityLimit: number };
export type BuildingPlacement = { type: string; city: string; count: number };
export type BuildingSettings = { types: BuildingType[]; initial: BuildingPlacement[] };
export type BuildingTracker = { placements: BuildingPlacement[] };

const key = (s: string) => s.trim().normalize("NFC").toLowerCase();
function requireValid(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}
const quantity = (n: unknown, min: number) => Number.isSafeInteger(n) && Number(n) >= min && Number(n) <= 999;

export function defaultBuildingSettings(cities: readonly City[]): BuildingSettings {
  const atlanta = cities.find(c => key(c.name) === "atlanta");
  return {
    types: [{id:RESEARCH_STATION, name:"Research station", supply:6, cityLimit:1}],
    initial: atlanta ? [{type:RESEARCH_STATION,city:atlanta.id,count:1}] : [],
  };
}
export function validatePlacements(cities: readonly City[], types: readonly BuildingType[], placements: unknown): asserts placements is BuildingPlacement[] {
  requireValid(Array.isArray(placements), "Invalid building placements.");
  const seen = new Set<string>();
  const totals = new Map<string,number>();
  for (const p of placements as BuildingPlacement[]) {
    requireValid(p && typeof p === "object", "Invalid building placement.");
    const type = types.find(t => t.id === p.type);
    requireValid(type && cities.some(c=>c.id===p.city), "Each building placement must reference a known type and city.");
    requireValid(quantity(p.count,1) && p.count <= type.cityLimit, type.name + ": per-city building limit exceeded.");
    const pair = JSON.stringify([p.type,p.city]);
    requireValid(!seen.has(pair), "Duplicate building placement.");
    seen.add(pair);
    const total = (totals.get(p.type) ?? 0) + p.count;
    requireValid(total <= type.supply, type.name + ": building supply exceeded.");
    totals.set(p.type,total);
  }
}
export function validateBuildingSettings(settings: BuildingSettings, cities: readonly City[]) {
  requireValid(settings && Array.isArray(settings.types), "Invalid building settings.");
  const ids = new Set<string>(), names = new Set<string>();
  for (const type of settings.types) {
    requireValid(type && typeof type.id === "string" && !!type.id.trim() && typeof type.name === "string" && !!type.name.trim(), "Enter a nonempty building type name.");
    requireValid(!ids.has(type.id) && !names.has(key(type.name)), "Building types must have unique IDs and names.");
    requireValid(quantity(type.supply,0) && quantity(type.cityLimit,1), type.name + ": enter a valid supply (0–999) and positive per-city limit.");
    ids.add(type.id); names.add(key(type.name));
  }
  validatePlacements(cities,settings.types,settings.initial);
}
export function newBuildingTracker(settings: BuildingSettings): BuildingTracker {
  return {placements: structuredClone(settings.initial)};
}
export function validateBuildingTracker(g: Game) {
  const settings = g.config.buildingSettings;
  if (settings === undefined) {
    requireValid(g.buildings === undefined,"Building tracking has no configured types.");
    return;
  }
  validateBuildingSettings(settings,g.config.cities);
  requireValid(g.buildings && typeof g.buildings === "object","Building tracking state is missing.");
  validatePlacements(g.config.cities,settings.types,g.buildings.placements);
}
/** Legacy games don't guess their current board. Record a complete observed
 * inventory explicitly, keeping the profile and earlier undo snapshots intact. */
export function enableBuildingTracking(g: Game, settings: BuildingSettings, observed: BuildingPlacement[]) {
  requireValid(!g.buildings && !g.config.buildingSettings,"Building tracking is already enabled.");
  validateBuildingSettings(settings,g.config.cities);
  validatePlacements(g.config.cities,settings.types,observed);
  g.config.buildingSettings = structuredClone(settings);
  g.buildings = {placements:structuredClone(observed)};
}
export function buildingCount(g: Game, type: string, city: string): number {
  return g.buildings?.placements.find(p=>p.type===type&&p.city===city)?.count ?? 0;
}
export function builtCount(g: Game, type: string): number {
  return g.buildings?.placements.filter(p=>p.type===type).reduce((sum,p)=>sum+p.count,0) ?? 0;
}
export function availableCount(g: Game,type: string): number {
  const definition = g.config.buildingSettings?.types.find(t=>t.id===type);
  requireValid(g.buildings && definition,"Building type is not tracked.");
  return definition.supply-builtCount(g,type);
}
export function canReceiveBuilding(g: Game,type: string,city: string): boolean {
  const definition = g.config.buildingSettings?.types.find(t=>t.id===type);
  return !!g.buildings && !!definition && g.config.cities.some(c=>c.id===city) && buildingCount(g,type,city)<definition.cityLimit;
}
export function buildingOrigins(g: Game,type: string,destination: string): string[] {
  return g.buildings?.placements.filter(p=>p.type===type&&p.city!==destination&&p.count>0).map(p=>p.city) ?? [];
}
export function eligibleBuildingCities(g: Game,type: string): City[] {
  if (!g.buildings || !g.config.buildingSettings?.types.some(t=>t.id===type)) return [];
  const pool=availableCount(g,type);
  return g.config.cities.filter(c=>canReceiveBuilding(g,type,c.id)&&(pool>0||buildingOrigins(g,type,c.id).length>0));
}
function checkedType(g: Game,type: string,city: string): BuildingType {
  const definition = g.config.buildingSettings?.types.find(t=>t.id===type);
  requireValid(g.buildings && definition,"Building type is not tracked.");
  requireValid(g.config.cities.some(c=>c.id===city),"Choose a known city.");
  return definition;
}
function setPlacement(g: Game,type: string,city: string,count: number) {
  const next=g.buildings!.placements.filter(p=>p.type!==type||p.city!==city);
  if(count>0) next.push({type,city,count});
  g.buildings!.placements=next;
}
export function constructBuilding(g: Game,type: string,city: string) {
  const definition=checkedType(g,type,city);
  requireValid(canReceiveBuilding(g,type,city),definition.name + ": per-city limit reached.");
  requireValid(availableCount(g,type)>0,"No buildings remain in the pool. Relocate an existing building.");
  setPlacement(g,type,city,buildingCount(g,type,city)+1);
}
export function removeBuilding(g: Game,type: string,city: string) {
  checkedType(g,type,city);
  const count=buildingCount(g,type,city);
  requireValid(count>0,"No building of this type is present in that city.");
  setPlacement(g,type,city,count-1);
}
export function relocateBuilding(g: Game,type: string,from: string,to: string) {
  const definition=checkedType(g,type,from);
  checkedType(g,type,to);
  requireValid(from!==to,"Choose a different destination.");
  requireValid(buildingCount(g,type,from)>0,"No building of this type is present at the source.");
  requireValid(canReceiveBuilding(g,type,to),definition.name + ": per-city limit reached.");
  // Validate both endpoints before modifying either.
  setPlacement(g,type,from,buildingCount(g,type,from)-1);
  setPlacement(g,type,to,buildingCount(g,type,to)+1);
}
/** Ordinary observed construction: use a pool piece when possible; if none
 * remain, move one selected existing piece as a single atomic action. */
export function placeBuilding(g: Game,type: string,city: string,from?: string) {
  checkedType(g,type,city);
  if (availableCount(g,type)>0) {
    requireValid(!from,"Use a building from the available pool.");
    constructBuilding(g,type,city);
  } else {
    requireValid(from,"Choose an existing building to relocate.");
    relocateBuilding(g,type,from,city);
  }
}
