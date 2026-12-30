// Observed board counts and placement instructions, independent of deck order.
import { secureRandomIndex, type Color, type Game, type City } from "./engine";
import { defaultLossSettings } from "./loss";
import * as R from "./boardState";
import {
  neighbors,
  validateConnections,
  cityNameKey,
  connectionPair,
  type CityConnection,
} from "./connections";

export const CUBE_COLORS = ["Blue", "Yellow", "Black", "Red"] as const;
export type CubeSettings = {
  supply: Record<Color, number>;
  cityLimit: number;
  regular: number;
  epidemic: number;
  initial: number[];
  autoOutbreaks?: boolean;
  randomizeOutbreakChoice?: boolean;
};
export type CubeResolutionStep =
  | { kind: "place"; city: string; amount: number; before?: number; after?: number }
  | { kind: "outbreak"; city: string; panicBefore?: number; panicAfter?: number; panicUnknown?: true };
export type CubePlacement = {
  city: string;
  color: Color;
  kind: "initial" | "regular" | "epidemic";
  requested: number;
  placed: number;
  result: "placed" | "outbreak" | "limit" | "supply" | "deferred" | "prevented" | "cancelled";
  steps?: CubeResolutionStep[];
  shortageCity?: string;
  before?: number;
  after?: number;
  supplyFailure?: true;
};
export type CubeTracker = {
  cities: Record<string, Partial<Record<Color, number>>>;
  placements: CubePlacement[];
  lastBatchStart: number;
  needsReview: boolean;
  // Older active saves have no recorded physical outbreak marker.
  outbreaks?: number;
  pendingOutbreak?: {placementIndex:number; queue:string[]; resolved:string[]};
};
function requireValid(ok: unknown, message: string): asserts ok {
  if (!ok) throw Error(message);
}
const whole = (n: number, max = 999) =>
  Number.isInteger(n) && n >= 0 && n <= max;
export function defaultCubeSettings(initialCount: number): CubeSettings {
  requireValid(
    whole(initialCount, 48),
    "Enter a valid initial infection count first.",
  );
  return {
    supply: { Blue: 24, Yellow: 24, Black: 24, Red: 24 },
    cityLimit: 3,
    regular: 1,
    epidemic: 3,
    autoOutbreaks: true,
    initial: Array.from({ length: initialCount }, (_, i) =>
      initialCount === 9 ? 3 - Math.floor(i / 3) : 1,
    ),
  };
}
export function resizeCubeSettings(
  settings: CubeSettings | undefined,
  count: number,
): CubeSettings | undefined {
  if (!settings || !whole(count, 48) || settings.initial.length === count)
    return settings;
  // Setup may change the number of draws, not the configured amounts. Keep
  // the saved prefix, and use the default amount for additional positions.
  const defaults = defaultCubeSettings(count).initial;
  return {
    ...settings,
    initial: defaults.map((amount, i) => settings.initial[i] ?? amount),
  };
}
export function validateCubeSettings(settings: CubeSettings, count: number) {
  requireValid(
    settings &&
      settings.supply &&
      CUBE_COLORS.every((c) => whole(settings.supply[c])),
    "Enter a nonnegative cube supply for every color.",
  );
  requireValid(
    whole(settings.cityLimit) &&
      settings.cityLimit > 0 &&
      whole(settings.regular) &&
      whole(settings.epidemic),
    "Enter valid cube placement amounts and city limit.",
  );
  requireValid(
    settings.autoOutbreaks === undefined ||
      typeof settings.autoOutbreaks === "boolean",
    "Invalid automatic outbreak setting.",
  );
  requireValid(settings.randomizeOutbreakChoice===undefined||typeof settings.randomizeOutbreakChoice==="boolean","Invalid outbreak choice setting.");
  requireValid(
    Array.isArray(settings.initial) &&
      settings.initial.length === count &&
      settings.initial.every((n) => whole(n)),
    "Enter a placement amount for every initial infection card.",
  );
}
export function newCubeTracker(): CubeTracker {
  return {
    cities: {},
    placements: [],
    lastBatchStart: 0,
    needsReview: false,
    outbreaks: 0,
  };
}
export function cubeCount(g: Game, city: string, color: Color): number {
  return g.cubes?.cities[city]?.[color] ?? 0;
}
export function usedCubes(g: Game, color: Color): number {
  return Object.values(g.cubes?.cities ?? {}).reduce(
    (sum, counts) => sum + (counts[color] ?? 0),
    0,
  );
}
export function remainingCubes(g: Game, color: Color): number | undefined {
  return g.config.cubeSettings && g.cubes
    ? g.config.cubeSettings.supply[color] - usedCubes(g, color)
    : undefined;
}
export function reliableCubes(g: Game): boolean {
  return !!g.cubes && !g.cubes.needsReview && !g.cubes.pendingOutbreak;
}
export function cubeLoss(g:Game):boolean {
  const limit=g.config.lossSettings??defaultLossSettings();
  const board=g.cubes;
  return !!board && ((limit.outbreakLimit!==null && board.outbreaks!==undefined && board.outbreaks>=limit.outbreakLimit) ||
    (limit.cubeSupply && board.placements.some((p,i)=>p.supplyFailure||(board.needsReview&&p.result==="supply"&&i>=board.lastBatchStart))));
}
export function assertCubeReady(g: Game) {
  requireValid(!g.cubes?.pendingOutbreak,"Choose the next chained outbreak before continuing.");
  requireValid(!cubeLoss(g),"Game over: the configured cube supply or outbreak limit was reached. Undo an incorrect observation.");
  requireValid(
    !g.cubes?.needsReview,
    "Reconcile the physical board in Board before continuing infection draws or advancing the turn.",
  );
}
export function setCubeCount(
  g: Game,
  city: string,
  color: Color,
  value: number,
) {
  const board = g.cubes,
    settings = g.config.cubeSettings;
  requireValid(board && settings, "Cube tracking is disabled.");
  requireValid(!board.pendingOutbreak,"Choose the next chained outbreak before correcting cubes.");
  requireValid(
    g.config.cities.some((c) => c.id === city) && CUBE_COLORS.includes(color),
    "Choose a valid city and cube color.",
  );
  requireValid(
    whole(value) && value <= settings.cityLimit,
    "Cube count exceeds the configured city limit.",
  );
  requireValid(
    value - cubeCount(g, city, color) <= (remainingCubes(g, color) ?? 0),
    "Not enough cubes of that color in the configured supply.",
  );
  requireValid(!value || g.boardState?.diseases[color]!=="eradicated","Correct the disease marker before adding cubes of an eradicated color.");
  const counts = { ...(board.cities[city] ?? {}) };
  if (value) counts[color] = value;
  else delete counts[color];
  if (Object.keys(counts).length) board.cities[city] = counts;
  else delete board.cities[city];
  R.updateEradication(g);
}
export function changeCubeCount(
  g: Game,
  city: string,
  color: Color,
  delta: number,
) {
  setCubeCount(g, city, color, cubeCount(g, city, color) + delta);
}

/** An incomplete graph must not silently omit spread. Every city needs a
 * recorded neighbor. This does not prove the reference matches the physical board. */
export function completeConnectionReference(
  cities: readonly City[],
  connections?: readonly CityConnection[],
): boolean {
  return (
    !!connections?.length &&
    cities.every((city) => neighbors(connections, city.id).length > 0)
  );
}
export function automaticOutbreaks(g: Game): boolean {
  return (
    !!g.cubes &&
    !!g.config.cubeSettings &&
    g.config.cubeSettings.autoOutbreaks !== false &&
    completeConnectionReference(g.config.cities, g.config.connections)
  );
}

/** Convert saved configuration links by name, not positional ID. Only adopt
 * if the active board has the same named city catalogue. */
export function connectionsForGame(
  g: Game,
  cities: readonly City[],
  connections?: readonly CityConnection[],
): CityConnection[] | undefined {
  if (!connections || cities.length !== g.config.cities.length) return;
  const target = new Map(
    g.config.cities.map((c) => [cityNameKey(c.name), c.id]),
  );
  const remap = new Map(
    cities.map((c) => [c.id, target.get(cityNameKey(c.name))]),
  );
  if (
    [...remap.values()].some((id) => id === undefined) ||
    new Set(remap.values()).size !== target.size
  )
    return;
  const converted = connections.map(([a, b]) =>
    connectionPair(remap.get(a)!, remap.get(b)!),
  );
  validateConnections(g.config.cities, converted);
  return completeConnectionReference(g.config.cities, converted)
    ? converted
    : undefined;
}
export function adoptConnections(g: Game, connections: CityConnection[]) {
  requireValid(g.cubes && g.config.cubeSettings, "Cube tracking is disabled.");
  requireValid(
    !g.cubes.needsReview && !g.cubes.pendingOutbreak,
    "Finish reconciliation or the pending outbreak before changing the connection reference.",
  );
  validateConnections(g.config.cities, connections);
  requireValid(
    completeConnectionReference(g.config.cities, connections),
    "A complete connection reference is needed.",
  );
  g.config.connections = structuredClone(connections);
  g.config.cubeSettings.autoOutbreaks = true;
}
export function setOutbreakCount(g: Game, count: number) {
  requireValid(
    g.cubes && !g.cubes.pendingOutbreak && Number.isSafeInteger(count) && count >= 0,
    "Enter a nonnegative outbreak marker count.",
  );
  g.cubes.outbreaks = count;
}
export function outbreakCount(g: Game): number | undefined {
  return reliableCubes(g) ? g.cubes?.outbreaks : undefined;
}

/** Simulate the remaining queue without limits to decide whether ordering
 * could change the recorded outcome. No hidden deck information is used. */
function choiceMatters(g:Game,color:Color,queue:string[],resolved:string[]):boolean {
  const board=g.cubes!, settings=g.config.cubeSettings!;
  const loss=g.config.lossSettings??defaultLossSettings();
  const counts=new Map(g.config.cities.map(c=>[c.id,cubeCount(g,c.id,color)]));
  const pending=[...queue], seen=new Set([...resolved,...queue]);
  let outbreaks=0, needed=0;
  for(let i=0;i<pending.length;i++){
    outbreaks++;
    for(const city of neighbors(g.config.connections,pending[i])){
      if(seen.has(city))continue;
      const count=counts.get(city)??0;
      if(count>=settings.cityLimit){seen.add(city);pending.push(city);}
      else {counts.set(city,count+1);needed++;}
    }
  }
  return (loss.outbreakLimit!==null&&board.outbreaks!==undefined&&outbreaks>loss.outbreakLimit-board.outbreaks)
    || needed>(remainingCubes(g,color)??0);
}
function shortage(g:Game,p:CubePlacement,city:string){
  p.result="supply";p.shortageCity=city;p.supplyFailure=true;
  if(!(g.config.lossSettings??defaultLossSettings()).cubeSupply)g.cubes!.needsReview=true;
}
/** Apply only actual placements, keeping every completed instruction even
 * when the next required cube is unavailable. Queue overflow instead of
 * recursively skipping unfinished neighbors of the current city. */
function applyPlacement(g:Game,p:CubePlacement,city:string,amount:number,queue:string[],resolved:string[]){
  if(resolved.includes(city)||queue.includes(city))return;
  const before=cubeCount(g,city,p.color);
  const requested=Math.min(g.config.cubeSettings!.cityLimit-before,amount);
  const placed=Math.min(requested,remainingCubes(g,p.color)??0);
  if(placed){
    changeCubeCount(g,city,p.color,placed);
    p.steps!.push({kind:"place",city,amount:placed,before,after:before+placed});
    if(city===p.city)p.placed+=placed;
  }
  if(placed<requested){shortage(g,p,city);return;}
  if(amount>requested)queue.push(city);
}
function resolveQueue(g:Game,index:number,queue:string[],resolved:string[],chosen?:string){
  const board=g.cubes!,p=board.placements[index];
  while(queue.length && !cubeLoss(g) && !board.needsReview){
    let city:string;
    if(chosen!==undefined){city=chosen;chosen=undefined;}
    else if(queue.length>1&&choiceMatters(g,p.color,queue,resolved)){
      if(g.config.cubeSettings!.randomizeOutbreakChoice===true)city=queue[secureRandomIndex(queue.length)];
      else {
        board.pendingOutbreak={placementIndex:index,queue:[...queue],resolved:[...resolved]};
        return;
      }
    }else city=queue[0];
    queue.splice(queue.indexOf(city),1);
    resolved.push(city);
    p.steps!.push({kind:"outbreak",city,...(p.kind!=="initial"?R.recordOutbreakPanic(g,city):{})});
    if(board.outbreaks!==undefined)board.outbreaks++;
    // The last permitted outbreak is recorded, including panic. No further
    // propagation or queued outbreak happens after the configured loss.
    if(cubeLoss(g))break;
    for(const next of neighbors(g.config.connections,city).sort((a,b)=>a.localeCompare(b))){
      applyPlacement(g,p,next,1,queue,resolved);
      if(p.result==="supply")break;
    }
    if(p.result==="supply")break;
  }
}
function resolvePlacement(g:Game,index:number){
  const board=g.cubes!,p=board.placements[index],settings=g.config.cubeSettings!;
  if(cubeLoss(g)){p.result="cancelled";return;}
  if(board.needsReview||board.pendingOutbreak){p.result="deferred";return;}
  if(g.boardState?.diseases[p.color]==="eradicated"){p.result="prevented";return;}
  const before=cubeCount(g,p.city,p.color);
  const overflow=before+p.requested>settings.cityLimit;
  if(overflow&&!automaticOutbreaks(g)){p.result="limit";board.needsReview=true;return;}
  p.result=overflow?"outbreak":"placed";
  p.before=before;
  p.steps=[];
  const queue:string[]=[],resolved:string[]=[];
  applyPlacement(g,p,p.city,p.requested,queue,resolved);
  p.after=cubeCount(g,p.city,p.color);
  if(!p.supplyFailure&&queue.length)resolveQueue(g,index,queue,resolved);
  if(p.result==="placed")delete p.steps;
}
export function chooseOutbreak(g:Game,city:string){
  const board=g.cubes,pending=board?.pendingOutbreak;
  requireValid(board&&pending&&pending.queue.includes(city),"Choose one of the pending outbreak cities.");
  delete board.pendingOutbreak;
  resolveQueue(g,pending.placementIndex,[...pending.queue],[...pending.resolved],city);
  if(board.pendingOutbreak)return;
  // Later cards in the same observed batch were revealed but not applied.
  for(let i=pending.placementIndex+1;i<board.placements.length;i++){
    if(board.placements[i].result==="deferred")resolvePlacement(g,i);
    if(board.pendingOutbreak)break;
  }
  R.updateEradication(g);
}
export function recordCubePlacement(g:Game,id:string,kind:CubePlacement["kind"]){
  const board=g.cubes,settings=g.config.cubeSettings;
  if(!board||!settings)return;
  const city=g.config.cities.find(c=>c.id===id);
  requireValid(city,"Unknown infection city.");
  const requested=kind==="initial"?settings.initial[g.initialDrawn]:kind==="regular"?settings.regular:settings.epidemic;
  requireValid(whole(requested),"Invalid cube placement amount.");
  board.placements.push({city:id,color:city.color,kind,requested,placed:0,result:"placed"});
  resolvePlacement(g,board.placements.length-1);
}
export function confirmCubeReconciliation(g: Game) {
  requireValid(g.cubes?.needsReview, "No board reconciliation is pending.");
  g.cubes.needsReview = false;
  R.updateEradication(g);
}
export function validateCubeTracker(g: Game) {
  const board = g.cubes,
    settings = g.config.cubeSettings;
  requireValid(
    !!board === !!settings,
    "Cube tracking settings and board state disagree.",
  );
  if (!board || !settings) return;
  validateCubeSettings(settings, g.config.initialInfections);
  requireValid(
    board.cities &&
      typeof board.cities === "object" &&
      !Array.isArray(board.cities) &&
      typeof board.needsReview === "boolean" &&
      Array.isArray(board.placements),
    "Invalid saved cube tracker.",
  );
  for (const [id, counts] of Object.entries(board.cities)) {
    requireValid(
      g.config.cities.some((c) => c.id === id) &&
        counts &&
        typeof counts === "object" &&
        !Array.isArray(counts),
      "Invalid saved cube city.",
    );
    for (const [color, count] of Object.entries(counts))
      requireValid(
        CUBE_COLORS.includes(color as Color) &&
          whole(count) &&
          count <= settings.cityLimit,
        "Invalid saved cube count.",
      );
  }
  requireValid(
    CUBE_COLORS.every((c) => usedCubes(g, c) <= settings.supply[c]),
    "Saved board exceeds the cube supply.",
  );
  requireValid(
    whole(board.lastBatchStart, board.placements.length),
    "Invalid placement batch.",
  );
  for (const p of board.placements) {
    requireValid(
      p &&
        g.config.cities.some((c) => c.id === p.city && c.color === p.color) &&
        ["initial", "regular", "epidemic"].includes(p.kind) &&
        whole(p.requested) &&
        whole(p.placed) &&
        ["placed", "outbreak", "limit", "supply", "deferred", "prevented", "cancelled"].includes(
          p.result,
        ) &&
        (p.result === "outbreak" || p.result === "supply"
          ? p.placed <= p.requested && p.placed <= settings.cityLimit
          : p.placed === (p.result === "placed" ? p.requested : 0)) &&
        (p.shortageCity === undefined ||
          (p.result === "supply" &&
            g.config.cities.some((city) => city.id === p.shortageCity))),
      "Invalid saved cube placement.",
    );
  }
  if(board.pendingOutbreak){
    const p=board.pendingOutbreak;
    const validCity=(id:string)=>g.config.cities.some(c=>c.id===id);
    requireValid(!board.needsReview&&!cubeLoss(g)&&Number.isInteger(p.placementIndex)&&p.placementIndex>=0&&p.placementIndex<board.placements.length&&
      board.placements[p.placementIndex].result==="outbreak"&&Array.isArray(p.queue)&&p.queue.length>=2&&Array.isArray(p.resolved)&&p.resolved.length>0&&
      [...p.queue,...p.resolved].every(validCity)&&new Set([...p.queue,...p.resolved]).size===p.queue.length+p.resolved.length,
      "Invalid saved pending outbreak choice.");
  }

}
