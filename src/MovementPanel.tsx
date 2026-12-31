import React,{useMemo,useState} from "react";
import {COLORS,getCharacterAssignments,type Game,type Color} from "./engine";
import * as B from "./cubes";
import * as H from "./buildings";
import * as M from "./movement";
import * as T from "./actions";
import {Modal} from "./Modal";

type Action=(label:string,fn:(g:Game)=>void)=>void;
const name=(g:Game,id:string)=>g.config.cities.find(c=>c.id===id)?.name??id;
const routeOrder=(a:M.MovementOption,b:M.MovementOption)=>a.cost-b.cost||a.cardCount-b.cardCount||M.MOVEMENT_METHODS.indexOf(a.method)-M.MOVEMENT_METHODS.indexOf(b.method);
const searchKey=(s:string)=>s.normalize("NFD").replace(/\p{Diacritic}/gu,"").toLowerCase();
type RouteCost={cost:number;cardCount:number};
const costs=(o:RouteCost)=>o.cost+" action"+(o.cost===1?"":"s")+" · "+o.cardCount+" card"+(o.cardCount===1?"":"s");
function paymentLabel(g:Game,o:M.MovementOption){
  if(o.cardCount===0)return "";
  if(o.cardCount===o.eligibleCards.length)return "Discard "+o.eligibleCards.map(id=>name(g,id)).join(", ");
  return "Choose "+o.cardCount+" "+g.config.cities.find(c=>c.id===o.to)!.color.toLowerCase()+" card"+(o.cardCount===1?"":"s")+" from "+o.eligibleCards.map(id=>name(g,id)).join(", ");
}
function PaymentCost({g,option}:{g:Game;option:M.MovementOption}){
  if(option.cardCount===0)return null;
  return <span className="movement-card-cost">
    <small>{option.cardCount===option.eligibleCards.length?"Discard":"Choose "+option.cardCount+" of"}</small>
    {option.eligibleCards.map(id=><span className="movement-card-chip" key={id}><span className={"dot "+g.config.cities.find(c=>c.id===id)!.color.toLowerCase()}/>{name(g,id)}</span>)}
  </span>;
}
function cityCubeCounts(g:Game,id:string){
  if(!B.reliableCubes(g))return null;
  return COLORS.map(color=>({color,count:B.cubeCount(g,id,color)})).filter(c=>c.count>0);
}
function cubeDescription(g:Game,id:string){
  const counts=cityCubeCounts(g,id);
  if(counts===null)return g.cubes?"Cube counts unverified":"";
  return counts.length?counts.map(({color,count})=>count+" "+color.toLowerCase()+" cube"+(count===1?"":"s")).join(", "):"0 cubes";
}
function CityCubeCounts({g,id}:{g:Game;id:string}){
  if(!g.cubes)return null;
  const counts=cityCubeCounts(g,id);
  return <span className="movement-city-cubes" aria-label={"Cubes: "+cubeDescription(g,id)}>
    {counts===null?<span className="movement-cube-empty">Cubes unverified</span>:counts.length===0?<span className="movement-cube-empty">0 cubes</span>:counts.map(({color,count})=><span className="movement-cube-count" key={color} aria-label={count+" "+color.toLowerCase()+" cube"+(count===1?"":"s")}><span className={"dot movement-cube-icon "+color.toLowerCase()}/><span>{count}</span></span>)}
  </span>;
}
function destinationOrder(g:Game,destinations:Map<string,RouteCost[]>){
  const cityOrder=new Map(g.config.cities.map((c,i)=>[c.id,i]));
  const tracked=B.reliableCubes(g);
  const scores=new Map([...destinations].map(([id,routes])=>{
    routes.sort((a,b)=>a.cost-b.cost||a.cardCount-b.cardCount);
    const amounts=tracked?COLORS.map(color=>B.cubeCount(g,id,color)):[0];
    return [id,{actions:routes[0].cost,cards:routes[0].cardCount,peak:Math.max(...amounts),total:amounts.reduce((a,b)=>a+b,0)}] as const;
  }));
  return [...destinations.keys()].sort((a,b)=>{
    const x=scores.get(a)!,y=scores.get(b)!;
    return x.actions-y.actions||x.cards-y.cards||y.peak-x.peak||y.total-x.total||cityOrder.get(a)!-cityOrder.get(b)!;
  });
}
// Charter remains a single shortcut, but other legal ways to reach the same
// city are visible and selectable without leaving the picker.
function CharterPicker({g,charter,destinations,journeys,initialQuery,canMove,remaining,showUnreachable,onShowUnreachable,onClose,onMove,onJourney}:{g:Game;charter:M.MovementOption[];destinations:Map<string,M.MovementOption[]>;journeys:M.JourneySearch;initialQuery:string;canMove:boolean;remaining:number;showUnreachable:boolean;onShowUnreachable:(show:boolean)=>void;onClose:()=>void;onMove:(o:M.MovementOption,payment:string[])=>void;onJourney:(r:M.Journey)=>void}){
  const [query,setQuery]=useState(initialQuery);
  const choices=new Map<string,M.MovementOption[]>();
  for(const flight of charter){
    const cheaper=(destinations.get(flight.to)??[]).find(o=>o.cost<flight.cost||(o.cost===flight.cost&&o.cardCount<flight.cardCount));
    choices.set(flight.to,[cheaper??flight]);
  }
  const origin=charter[0].from;
  const matches=(id:string)=>searchKey(name(g,id)).includes(searchKey(query.trim()));
  const visible=destinationOrder(g,choices).filter(matches);
  const nonCharter=[...new Set([...destinations.keys(),...journeys.destinations.keys()])].filter(id=>!choices.has(id)&&id!==origin&&matches(id));
  const unreachable=g.config.cities.filter(c=>c.id!==origin&&!choices.has(c.id)&&!destinations.has(c.id)&&!journeys.destinations.has(c.id));
  return <Modal labelId="charter-picker-title" onClose={onClose} className="charter-picker">
    <div className="section-head"><h2 id="charter-picker-title">Choose destination</h2><button type="button" className="secondary small" onClick={onClose}>Cancel</button></div>
    <div className="charter-picker-payment"><strong>Charter flight</strong><PaymentCost g={g} option={charter[0]}/><span className="movement-route-cost">{costs(charter[0])}</span></div>
    <label>Search cities<input type="search" value={query} placeholder="Search city name" onChange={e=>setQuery(e.target.value)}/></label>
    {unreachable.length>0&&<label className="check"><input type="checkbox" checked={showUnreachable} onChange={e=>onShowUnreachable(e.target.checked)}/> Show {journeys.limited?"cities without a route found":"unreachable cities"} ({unreachable.length})</label>}
    <div className="charter-picker-list" role="group" aria-label="Eligible charter destinations">
      {visible.map(id=>{
        const option=choices.get(id)![0],alternate=option.method!=="charter";
        const others=(destinations.get(id)??[]).filter(o=>o.method!==option.method);
        const multi=journeyGroups(journeys.destinations.get(id)??[]);
        return <div className="charter-city-card" key={id}>
          <button type="button" className={"secondary charter-picker-city"+(alternate?" cheaper-movement":"")} disabled={!canMove||remaining<option.cost}
            aria-label={name(g,id)+" · "+(alternate?M.MOVEMENT_LABELS[option.method]+" · "+costs(option)+(paymentLabel(g,option)?" · "+paymentLabel(g,option):""):"Charter flight")+(cubeDescription(g,id)?" · "+cubeDescription(g,id):"")}
            onClick={()=>onMove(option,option.eligibleCards)}>
            <span className="charter-picker-city-info"><span className="charter-picker-name"><span className={"dot "+g.config.cities.find(c=>c.id===id)!.color.toLowerCase()}/><strong>{name(g,id)}</strong></span><CityCubeCounts g={g} id={id}/></span>
            {alternate&&<span className="charter-picker-alternate"><strong>{M.MOVEMENT_LABELS[option.method]}</strong><span className="movement-route-cost no-card-cost">{costs(option)}</span><PaymentCost g={g} option={option}/></span>}
          </button>
          {(others.length>0||multi.length>0)&&<div className="charter-alternative-routes">
            <small className="muted">Other ways to get there</small>
            {others.map(o=><button key={o.method} type="button" className="secondary small charter-route-choice" disabled={!canMove||remaining<o.cost} aria-label={name(g,id)+" · Alternative "+M.MOVEMENT_LABELS[o.method]+" · "+costs(o)} onClick={()=>onMove(o,o.eligibleCards)}><span>{M.MOVEMENT_LABELS[o.method]}<PaymentCost g={g} option={o}/></span><strong>{costs(o)}</strong></button>)}
            {multi.map(group=><CharterJourneyChoice key={group[0].cost+":"+group[0].cards.length} g={g} group={group} enabled={canMove} onChoose={onJourney}/>)}
          </div>}
        </div>;
      })}
      {nonCharter.map(id=><div className="charter-city-card charter-no-flight" key={id}><div className="charter-city-heading"><strong>{name(g,id)}</strong><CityCubeCounts g={g} id={id}/><small className="muted">Charter unavailable</small></div><div className="charter-alternative-routes">
        {(destinations.get(id)??[]).map(o=><button key={o.method} type="button" className="secondary small charter-route-choice" disabled={!canMove||remaining<o.cost} aria-label={name(g,id)+" · Alternative "+M.MOVEMENT_LABELS[o.method]+" · "+costs(o)} onClick={()=>onMove(o,o.eligibleCards)}><span>{M.MOVEMENT_LABELS[o.method]}<PaymentCost g={g} option={o}/></span><strong>{costs(o)}</strong></button>)}
        {journeyGroups(journeys.destinations.get(id)??[]).map(group=><CharterJourneyChoice key={group[0].cost+":"+group[0].cards.length} g={g} group={group} enabled={canMove} onChoose={onJourney}/>)}
      </div></div>)}
      {showUnreachable&&unreachable.filter(c=>matches(c.id)).map(c=><UnreachableCity key={c.id} g={g} id={c.id} limited={journeys.limited}/>)}
      {!visible.length&&!nonCharter.length&&(!showUnreachable||!unreachable.some(c=>matches(c.id)))&&<p className="muted">No matching destinations.</p>}
    </div>
  </Modal>;
}
const journeyCost=(r:M.Journey):RouteCost=>({cost:r.cost,cardCount:r.cards.length});
const journeyPath=(g:Game,r:M.Journey)=>[r.from,...r.steps.filter(s=>s.method!=="build"&&s.method!=="treat"&&s.method!=="share"&&s.method!=="cure").map(s=>s.to)].map(id=>name(g,id)).join(" → ");
type ShareSourceStep=Pick<M.MovementStep,"share">;
const originalCardOwner=(g:Game,id:string,steps:readonly ShareSourceStep[])=>{
  const giver=steps.find(s=>s.share?.card===id)?.share?.giver;
  return giver===undefined?undefined:g.config.players[giver];
};
const discardCardLabel=(g:Game,id:string,steps:readonly ShareSourceStep[])=>{
  const owner=originalCardOwner(g,id,steps);
  return name(g,id)+(owner?" (from "+owner+")":"");
};
function DiscardCards({g,cards,steps=[]}:{g:Game;cards:string[];steps?:readonly ShareSourceStep[]}){
  if(!cards.length)return null;
  return <span className="movement-card-cost"><small>Discard</small>{cards.map(id=>{
    const owner=originalCardOwner(g,id,steps);
    return <span key={id} className={"movement-card-chip"+(owner?" shared-card-cost":"")}><span className={"dot "+g.config.cities.find(c=>c.id===id)!.color.toLowerCase()}/>{name(g,id)}{owner&&<span className="movement-card-owner">from {owner}</span>}</span>;
  })}</span>;
}
function journeyGroups(routes:M.Journey[]){
  const groups=new Map<string,M.Journey[]>();
  for(const route of routes){
    const key=route.cost+":"+route.cards.length;
    groups.set(key,[...(groups.get(key)??[]),route]);
  }
  return [...groups.values()];
}
const journeyKey=(r:M.Journey)=>JSON.stringify([r.steps,(r as Partial<M.TreatmentJourney>).color,(r as Partial<M.TreatmentJourney>).after]);
function ShareSummary({g,route}:{g:Game;route:M.Journey}){
  const shares=route.steps.flatMap(s=>s.share?[s.share]:[]);
  return shares.length?<span className="movement-share-summary">{shares.map((s,i)=><small key={i}>{g.config.players[s.giver]} → {g.config.players[s.receiver]}: <strong>{name(g,s.card)}</strong> · {name(g,s.city)}</small>)}</span>:null;
}
function JourneyChoicesSummary({g,routes}:{g:Game;routes:M.Journey[]}){
  const labels=[...new Set(routes.map(r=>r.cards.map(c=>discardCardLabel(g,c,r.steps)).sort().join(" + ")))];
  return <><small>{routes.length} route{routes.length===1?"":"s"}{labels[0]?" · Discard "+labels.slice(0,3).join(" or ")+(labels.length>3?" +"+(labels.length-3)+" more":""):" · no cards discarded"}{routes.some(r=>r.steps.some(s=>s.share))?" · includes card sharing":""}</small></>;
}
function UnreachableCity({g,id,limited}:{g:Game;id:string;limited:boolean}){
  return <div className="movement-city movement-unreachable" role="listitem"><div className="movement-city-name"><strong><span className={"dot "+g.config.cities.find(c=>c.id===id)!.color.toLowerCase()}/>{name(g,id)}</strong><CityCubeCounts g={g} id={id}/></div><span className="muted">{limited?"No route found (search limit)":"Unreachable this turn"}</span></div>;
}
const includesBuild=(r:M.Journey)=>r.steps.some(s=>s.method==="build");
function CharterJourneyChoice({g,group,enabled,onChoose}:{g:Game;group:M.Journey[];enabled:boolean;onChoose:(r:M.Journey)=>void}){
  const r=group[0];
  return <button type="button" className="secondary small charter-route-choice" disabled={!enabled} aria-label={name(g,r.to)+" · Alternative "+(includesBuild(r)?"Build and travel":"Multi-action travel")+" · "+costs(journeyCost(r))+(group.length===1&&r.cards.length?" · Discard "+r.cards.map(c=>discardCardLabel(g,c,r.steps)).join(", "):"")} onClick={()=>onChoose(r)}><span>{group.some(includesBuild)?"Travel (build option)":"Travel"}{group.length===1?<small>{journeyPath(g,r)}<DiscardCards g={g} cards={r.cards} steps={r.steps}/><ShareSummary g={g} route={r}/></small>:<JourneyChoicesSummary g={g} routes={group}/>}</span><strong>{costs(journeyCost(r))}</strong></button>;
}
function StepDetails({g,step,preview=false,steps=[]}:{g:Game;step:M.MovementResult;preview?:boolean;steps?:readonly ShareSourceStep[]}){
  return <><strong>{step.method==="cure"?"Cure "+step.cureColor!.toLowerCase()+" disease in "+name(g,step.to):step.method==="share"?"Share "+name(g,step.share!.card)+" in "+name(g,step.share!.city):step.method==="treat"?"Treat "+step.treatment!.color.toLowerCase()+" disease in "+name(g,step.to):step.method==="build"?("Build research station in "+name(g,step.to)):name(g,step.from)+" → "+name(g,step.to)}</strong>
    {step.method==="cure"?<span>Set {step.cureColor!.toLowerCase()} disease marker to cured{preview?" · 1 action":""}.</span>:step.method==="share"?<span>{g.config.players[step.share!.giver]} → {g.config.players[step.share!.receiver]}{preview?" · 1 action":""}</span>:step.method==="treat"?<span>Remove {step.treatment!.before-step.treatment!.after} {step.treatment!.color.toLowerCase()} cube{step.treatment!.before-step.treatment!.after===1?"":"s"} ({step.treatment!.before} → {step.treatment!.after}){preview?" · 1 action":""}</span>:step.method==="build"?<span>{step.relocateFrom?"Move station from "+name(g,step.relocateFrom):"Place station from pool"}{preview?" · 1 action":""}</span>:<span>{M.MOVEMENT_LABELS[step.method]}{preview?" · 1 action":""}</span>}
    <DiscardCards g={g} cards={step.cards} steps={steps}/>{step.cureRemovals?.map(r=><span key={r.city} className="journey-removal">Character ability: remove {r.count} {step.cureColor!.toLowerCase()} cube{r.count===1?"":"s"} at {name(g,r.city)} ({r.count} → 0).</span>)}{step.cureManualMedicCities?.map(city=><span key={city}>Character ability: check and remove {step.cureColor!.toLowerCase()} cubes at {name(g,city)} on the physical board.</span>)}{step.method!=="treat"&&step.removed.map(r=><span key={r.color} className="journey-removal">Remove {r.count} {r.color.toLowerCase()} cube{r.count===1?"":"s"} at {name(g,step.to)} ({r.count} → 0).</span>)}{step.eradicated?.map(color=><span key={color} className="journey-removal">{color} disease eradicated — update the marker.</span>)}{step.checkMedic&&<span>Check physical cured-disease cubes at {name(g,step.to)}.</span>}</>;
}
export function JourneyPicker({g,routes,permission,onClose,onMove,goal="travel",onPermissionChange}:{g:Game;routes:M.Journey[];permission:boolean;onClose:()=>void;onMove:(r:M.Journey)=>void;goal?:"travel"|"build"|"treat"|"share"|"cure";onPermissionChange?:(value:boolean)=>void}){
  const [chosen,setChosen]=useState(journeyKey(routes[0]));
  const route=routes.find(r=>journeyKey(r)===chosen);
  const needsPermission=!!onPermissionChange&&!permission;
  const cureColors=new Set(routes.map(r=>r.steps.at(-1)?.cureColor));
  const preview=useMemo(()=>{
    if(!route||needsPermission)return null;
    try{return M.simulateJourney(g,route.steps,permission);}
    catch{return null;}
  },[g,route,permission,needsPermission]);
  return <Modal labelId="journey-picker-title" onClose={onClose} className="journey-picker">
    <div className="section-head"><h2 id="journey-picker-title">{goal==="cure"?(cureColors.size===1?"Cure "+routes[0].steps.at(-1)!.cureColor!.toLowerCase()+" disease in ":"Cure in "):goal==="build"?"Build in ":goal==="treat"?"Treat in ":goal==="share"?"Share in ":"Travel to "}{name(g,routes[0].to)}</h2><button type="button" className="secondary small" onClick={onClose}>Cancel</button></div>
    <div className="journey-picker-city"><CityCubeCounts g={g} id={routes[0].to}/><strong>{costs(journeyCost(route??routes[0]))}</strong></div>
    {onPermissionChange&&<label className="check"><input type="checkbox" checked={permission} onChange={e=>onPermissionChange(e.target.checked)}/> {g.config.players[routes[0].player]} agrees to move their pawn</label>}
    {routes.length>1&&<div className="journey-choices" role="group" aria-label={goal==="cure"?"Choose cure route":goal==="build"?"Choose construction route":goal==="treat"?"Choose treatment route":goal==="share"?"Choose sharing route":"Choose travel route"}>{routes.map(r=><button key={journeyKey(r)} type="button" className="secondary journey-choice" aria-pressed={chosen===journeyKey(r)} onClick={()=>setChosen(journeyKey(r))}><strong>{r.steps.length===1&&M.MOVEMENT_METHODS.includes(r.steps[0].method as M.MovementMethod)?M.MOVEMENT_LABELS[r.steps[0].method as M.MovementMethod]:journeyPath(g,r)}</strong>{goal==="treat"&&"color" in r&&<strong><span className={"dot "+(r as M.TreatmentJourney).color.toLowerCase()}/> {(r as M.TreatmentJourney).color} · {(r as M.TreatmentJourney).before} → {(r as M.TreatmentJourney).after}</strong>}
      {goal==="cure"&&<strong><span className={"dot "+r.steps.at(-1)!.cureColor!.toLowerCase()}/> Cure {r.steps.at(-1)!.cureColor!.toLowerCase()} disease</strong>}
      <small>{costs(journeyCost(r))}</small>{includesBuild(r)&&<small>{r.steps.filter(s=>s.method==="build").map(s=>"Build in "+name(g,s.to)+(s.relocateFrom?" · relocate from "+name(g,s.relocateFrom):"")).join("; ")}</small>}<ShareSummary g={g} route={r}/>{r.cards.length?<DiscardCards g={g} cards={r.cards} steps={r.steps}/>:<small>No cards discarded</small>}</button>)}</div>}
    {needsPermission?<p className="muted">Confirm pawn permission to preview and execute the route.</p>:!preview||!route?<p className="notice">This route is no longer available. Close and choose another destination.</p>:<>
      <div className="journey-preview">
        <strong>Route · {journeyPath(g,route)}</strong>
        <ol className="journey-steps">{preview.results.map((step,i)=><li key={i}><StepDetails g={g} step={step} steps={preview.results.slice(0,i+1)} preview/></li>)}</ol>
      </div>
      {route.steps.some(s=>s.share)&&<div className="treatment-result"><strong>Hands after plan</strong>{g.config.players.map((player,i)=><div key={i}><span>{player}</span><strong>{g.hands[i].length} → {preview.game.hands[i].length} / {g.guide?.handLimit??7}</strong></div>)}{preview.game.hands.some(h=>h.length>(g.guide?.handLimit??7))&&<p className="notice">Resolve the excess cards immediately after sharing before taking another action.</p>}</div>}
      {goal==="treat"&&<div className="treatment-result">
        {COLORS.filter(c=>B.cubeCount(g,route.to,c)!==B.cubeCount(preview.game,route.to,c)).map(c=><div key={c}><strong><span className={"dot "+c.toLowerCase()}/> {c} · {B.cubeCount(g,route.to,c)} → {B.cubeCount(preview.game,route.to,c)}</strong><small>Supply: {B.remainingCubes(g,c)} → {B.remainingCubes(preview.game,c)}</small></div>)}
      </div>}
      {goal==="cure"&&<div className="treatment-result"><strong>Disease status after plan</strong>{COLORS.filter(c=>g.boardState?.diseases[c]!==preview.game.boardState?.diseases[c]).map(c=><div key={c}><strong><span className={"dot "+c.toLowerCase()}/> {c}</strong><span>{g.boardState!.diseases[c]} → {preview.game.boardState!.diseases[c]}</span></div>)}</div>}
      {goal==="build"&&<div className="build-preview-stations"><strong>Station locations after construction</strong><StationPool g={preview.game}/><StationDistances g={preview.game} city={route.to} all/></div>}
      <div className="journey-total"><strong>{costs(journeyCost(route))}</strong><DiscardCards g={g} cards={route.cards} steps={route.steps}/></div>
      <p className="muted movement-sort-hint">{goal==="cure"?"Cure plan":goal==="build"?"Construction plan":goal==="treat"?"Treatment plan":goal==="share"?"Sharing plan":"Travel"} pauses if a notification requires acknowledgement.</p>
      <button type="button" className="primary" onClick={()=>onMove(route)}>Confirm {goal==="cure"?"cure":goal==="build"?"build":goal==="treat"?"treatment":goal==="share"?"share":"travel"} · {route.cost} {route.cost===1?"action":"actions"}</button>
    </>}
  </Modal>;
}
function StationPool({g}:{g:Game}){
  const type=g.config.buildingSettings?.types.find(t=>t.id===H.RESEARCH_STATION);
  if(!type||!g.buildings)return <p className="muted">Research station inventory is not tracked.</p>;
  const remaining=H.availableCount(g,H.RESEARCH_STATION);
  const stations=g.buildings.placements.filter(p=>p.type===H.RESEARCH_STATION);
  return <div className="build-station-pool" aria-label="Research station pool">
    <div className="build-pool-top"><div><strong>Research station pool</strong><small>{H.builtCount(g,H.RESEARCH_STATION)} on board · {type.supply} total</small></div><strong>{remaining} / {type.supply}<small>available</small></strong></div>
    <div className="building-meter" aria-hidden="true"><span style={{width:(type.supply?100*(type.supply-remaining)/type.supply:0)+"%"}}/></div>
    <div className="build-station-locations">{stations.length?stations.map(p=><span className="building-tag" key={p.city}>{name(g,p.city)}{p.count>1?" × "+p.count:""}</span>):<small className="muted">No stations placed</small>}</div>
    {remaining===0&&<small className="muted">Pool empty — choose a station to relocate.</small>}
  </div>;
}
function StationDistances({g,city,all=false}:{g:Game;city:string;all?:boolean}){
  const distances=M.stationDistances(g,city);
  const label=(d:typeof distances[number])=>d.links===null?"No recorded road path":d.links+" road link"+(d.links===1?"":"s");
  if(!distances.length)return <small className="muted">No other stations</small>;
  if(all)return <div className="build-distances"><small className="muted">Distance to other stations (road links)</small>{distances.map(d=><div key={d.city}><span>{name(g,d.city)}</span><strong>{label(d)}</strong></div>)}</div>;
  const nearest=distances[0],others=nearest.links===null?distances:distances.slice(1);
  return <div className="build-distance-summary"><small>{nearest.links===null?"No connected station":<>Nearest: <strong>{name(g,nearest.city)}</strong> · {label(nearest)}</>}</small>{others.length>0&&<div className="build-distances">{others.map(d=><div key={d.city}><span>{name(g,d.city)}</span><strong>{label(d)}</strong></div>)}</div>}</div>;
}
function BuildPlanner({g,act,interruptJourney}:{g:Game;act:Action;interruptJourney?:(g:Game)=>boolean}){
  const actor=g.guide!.player,origin=g.boardState?.locations[actor];
  const [query,setQuery]=useState("");
  const [showUnavailable,setShowUnavailable]=useState(false);
  const [chosen,setChosen]=useState<{city:string;cost:number;cardCount:number}|null>(null);
  const search=useMemo(()=>M.buildJourneyOptions(g,actor),[g,actor]);
  const stationType=g.config.buildingSettings?.types.find(t=>t.id===H.RESEARCH_STATION);
  const enabled=T.canRecordActions(g)&&(T.actionSummary(g)?.remaining??0)>0;
  const distanceByCity=useMemo(()=>new Map(g.config.cities.map(c=>[c.id,M.stationDistances(g,c.id)[0]?.links??null])),[g]);
  const ordered=[...search.destinations.keys()].sort((a,b)=>{
    const x=search.destinations.get(a)![0],y=search.destinations.get(b)![0];
    return x.cost-y.cost||x.cards.length-y.cards.length||(distanceByCity.get(b)??-1)-(distanceByCity.get(a)??-1)||g.config.cities.findIndex(c=>c.id===a)-g.config.cities.findIndex(c=>c.id===b);
  });
  const unavailable=g.config.cities.filter(c=>!search.destinations.has(c.id));
  const matches=(id:string)=>searchKey(name(g,id)).includes(searchKey(query.trim()));
  const visible=ordered.filter(matches);
  const visibleUnavailable=showUnavailable?unavailable.filter(c=>matches(c.id)):[];
  const selected=chosen?search.destinations.get(chosen.city)?.filter(r=>r.cost===chosen.cost&&r.cards.length===chosen.cardCount)??[]:[];
  const rules=M.movementSettings(g);
  const unavailableReason=(id:string)=>{
    if(!enabled)return "No recorded actions available";
    if(!H.canReceiveBuilding(g,H.RESEARCH_STATION,id))return "Station limit reached";
    const panic=g.boardState?.panic[id];
    if((rules.buildBlockAt??2)>0&&(panic==null||panic>=(rules.buildBlockAt??2)))return panic==null?"Panic level unknown":"Construction blocked by panic";
    if(M.requiresBuildCityCard(g,actor)&&!g.hands[actor].includes(id))return "Requires "+name(g,id)+" card";
    if(stationType?.supply===0)return "No stations in supply";
    return search.limited?"No plan found (search limit)":"No legal build plan within remaining actions";
  };
  const execute=(route:M.Journey)=>{
    act("Build toward "+name(g,route.to)+": "+g.config.players[route.player],n=>M.applyJourney(n,route.steps,false,interruptJourney));
    setChosen(null);setQuery("");
  };
  if(!g.buildings||!stationType)return <section className="build-planner" aria-label="Build research station"><h3>Build research station</h3><p className="notice">Enable the research station inventory in Board or Configuration before building.</p></section>;
  return <section className="build-planner" aria-label="Build research station">
    <h3>Build research station</h3>
    <StationPool g={g}/>
    <div className="movement-origin"><span>Current location</span><strong>{origin?name(g,origin):"Unknown"}</strong></div>
    {!origin?<p className="notice">Record your current city in Board before building.</p>:<>
      <label className="movement-search">Search construction cities<input type="search" placeholder="Search city name" value={query} onChange={e=>{setQuery(e.target.value);setChosen(null);}}/></label>
      {unavailable.length>0&&<label className="check"><input type="checkbox" checked={showUnavailable} onChange={e=>setShowUnavailable(e.target.checked)}/> Show unavailable cities ({unavailable.length})</label>}
      <p className="muted movement-sort-hint">Costs include travel and construction. Station distances use the current board’s road links, not legal movement costs.</p>
      {search.limited&&<p className="notice">Route search limit reached. Some construction plans may be missing.</p>}
      {!visible.length&&!visibleUnavailable.length&&<p className="muted">{query.trim()?"No matching construction cities.":"No station can be built with the recorded cards, inventory and remaining actions."}</p>}
      <div className="movement-destinations build-destinations" role="list" aria-label="Possible construction cities">
        {visible.map(id=><div key={id} className="movement-city build-city" role="listitem">
          <div className="movement-city-name"><strong><span className={"dot "+g.config.cities.find(c=>c.id===id)!.color.toLowerCase()}/>{name(g,id)}{id===origin?" (here)":""}</strong><CityCubeCounts g={g} id={id}/><StationDistances g={g} city={id}/></div>
          <div className="movement-city-routes" role="group" aria-label={"Build routes to "+name(g,id)}>{journeyGroups(search.destinations.get(id)!).map(group=>{
            const route=group[0],last=route.steps.at(-1)!,cost=journeyCost(route),direct=group.length===1&&route.steps.length===1;
            const label=direct?"Build research station in "+name(g,id):"Build in "+name(g,id);
            return <button key={cost.cost+":"+cost.cardCount} type="button" className="secondary movement-destination build-route" disabled={!enabled}
              aria-label={label+(direct&&last.relocateFrom?" · relocate from "+name(g,last.relocateFrom):"")+" · "+costs(cost)+(group.length===1&&route.cards.length?" · Discard "+route.cards.map(c=>discardCardLabel(g,c,route.steps)).join(", "):"")}
              aria-haspopup={direct?undefined:"dialog"} onClick={()=>direct?execute(route):setChosen({city:id,...cost})}>
              <span className="movement-route-info"><strong>{direct?(last.relocateFrom?"Relocate from "+name(g,last.relocateFrom):"Build here"):"Travel & build"}</strong>
                {group.length===1?<>{!direct&&<small>{journeyPath(g,route)}{route.steps.slice(0,-1).some(s=>s.method==="build")?" · Also build in "+route.steps.slice(0,-1).filter(s=>s.method==="build").map(s=>name(g,s.to)).join(", "):""}{last.relocateFrom?" · Relocate from "+name(g,last.relocateFrom):""}</small>}<DiscardCards g={g} cards={route.cards} steps={route.steps}/><ShareSummary g={g} route={route}/></>:<JourneyChoicesSummary g={g} routes={group}/>}
              </span><span className={"movement-route-cost"+(cost.cardCount===0?" no-card-cost":"")}>{costs(cost)}</span>
            </button>;
          })}</div>
        </div>)}
        {visibleUnavailable.map(c=><div key={c.id} className="movement-city movement-unreachable" role="listitem"><div className="movement-city-name"><strong><span className={"dot "+c.color.toLowerCase()}/>{c.name}</strong><CityCubeCounts g={g} id={c.id}/><StationDistances g={g} city={c.id}/></div><span className="muted">{unavailableReason(c.id)}</span></div>)}
      </div>
      {selected.length>0&&<JourneyPicker key={chosen!.city+":"+chosen!.cost+":"+chosen!.cardCount} g={g} routes={selected} permission={false} goal="build" onClose={()=>setChosen(null)} onMove={execute}/>}
    </>}
  </section>;
}
function TreatPlanner({g,act,interruptJourney}:{g:Game;act:Action;interruptJourney?:(g:Game)=>boolean}){
  const actor=g.guide!.player,origin=g.boardState?.locations[actor];
  const [query,setQuery]=useState(""),[filter,setFilter]=useState<Color|"all">("all"),[showUnavailable,setShowUnavailable]=useState(false);
  const [chosen,setChosen]=useState<{city:string;key:string}|null>(null);
  const search=useMemo(()=>M.treatmentJourneyOptions(g,actor),[g,actor]);
  const matches=(id:string)=>searchKey(name(g,id)).includes(searchKey(query.trim()));
  const plans=(id:string)=>(search.destinations.get(id)??[]).filter(p=>filter==="all"||p.color===filter);
  const groupKey=(p:M.TreatmentJourney)=>[p.color,p.after,p.cost,p.cards.length].join(":");
  const groups=(id:string)=>{
    const map=new Map<string,M.TreatmentJourney[]>();
    for(const p of plans(id)){const key=groupKey(p);map.set(key,[...(map.get(key)??[]),p]);}
    return [...map.values()];
  };
  const infected=g.config.cities.filter(c=>COLORS.some(color=>(filter==="all"||color===filter)&&B.cubeCount(g,c.id,color)>0));
  const ordered=infected.filter(c=>plans(c.id).length>0).sort((a,b)=>a.id===origin?-1:b.id===origin?1:plans(a.id)[0].cost-plans(b.id)[0].cost||plans(a.id)[0].cards.length-plans(b.id)[0].cards.length||Math.max(...plans(b.id).map(p=>p.before))-Math.max(...plans(a.id).map(p=>p.before)));
  const unavailable=infected.filter(c=>!plans(c.id).length),visible=ordered.filter(c=>matches(c.id));
  const selected=chosen?plans(chosen.city).filter(p=>groupKey(p)===chosen.key):[];
  const execute=(route:M.Journey)=>{
    act("Treat in "+name(g,route.to)+": "+g.config.players[route.player],n=>M.applyJourney(n,route.steps,false,interruptJourney));
    setChosen(null);setQuery("");
  };
  return <section className="build-planner" aria-label="Treat disease">
    <h3>Treat disease</h3>
    {!g.boardState||!origin?<p className="notice">Record the active player's location in Board before treating.</p>:!B.reliableCubes(g)?<p className="notice">Enable or reconcile cube tracking in Board before treating.</p>:<>
      <div className="movement-origin"><span>Current location</span><strong>{name(g,origin)}</strong></div>
      <div className="treatment-supply" aria-label="Available disease cubes">{COLORS.map(c=><div key={c}><span><span className={"dot "+c.toLowerCase()}/> {c}</span><strong>{B.remainingCubes(g,c)} / {g.config.cubeSettings!.supply[c]}</strong><small>{g.boardState!.diseases[c]??"Unknown disease state"}</small></div>)}</div>
      <label className="movement-search">Search treatment cities<input type="search" placeholder="Search city name" value={query} onChange={e=>{setQuery(e.target.value);setChosen(null);}}/></label>
      <div className="selectable treatment-colors" role="group" aria-label="Disease color">{(["all",...COLORS] as const).map(c=><button type="button" key={c} aria-pressed={filter===c} onClick={()=>{setFilter(c);setChosen(null);}}>{c==="all"?"All colors":<><span className={"dot "+c.toLowerCase()}/> {c}</>}</button>)}</div>
      {unavailable.length>0&&<label className="check"><input type="checkbox" checked={showUnavailable} onChange={e=>setShowUnavailable(e.target.checked)}/> Show unavailable infected cities ({unavailable.length})</label>}
      {!T.canRecordActions(g)||!(T.actionSummary(g)?.remaining??0)?<p className="muted">No recorded actions available for treatment.</p>:null}
      {search.limited&&<p className="notice">Route search limit reached. Some treatment plans may be missing.</p>}
      {visible.length===0&&!(showUnavailable&&unavailable.some(c=>matches(c.id)))&&<p className="muted">{query.trim()?"No matching treatment cities.":infected.length?"No legal treatment plans within remaining actions and recorded disease states.":"No matching cubes on the board."}</p>}
      <div className="movement-destinations build-destinations" role="list" aria-label="Possible treatment cities">
        {visible.map(c=><div key={c.id} className="movement-city build-city" role="listitem">
          <div className="movement-city-name"><strong><span className={"dot "+c.color.toLowerCase()}/>{c.name}{c.id===origin?" (here)":""}</strong><CityCubeCounts g={g} id={c.id}/>{COLORS.filter(color=>B.cubeCount(g,c.id,color)>0&&g.boardState!.diseases[color]==null).map(color=><small key={color}>Record {color.toLowerCase()} disease state in Board.</small>)}</div>
          <div className="movement-city-routes" role="group" aria-label={"Treat routes to "+c.name}>{groups(c.id).map(group=>{
            const p=group[0],direct=group.length===1&&p.steps.length===1&&p.steps[0].method==="treat",treatActions=p.steps.filter(s=>s.method==="treat").length;
            return <button key={groupKey(p)} type="button" className="secondary movement-destination build-route" aria-label={"Treat "+p.color.toLowerCase()+" in "+c.name+" · "+p.before+" → "+p.after+" · "+costs(journeyCost(p))+(group.length===1&&p.cards.length?" · Discard "+p.cards.map(id=>discardCardLabel(g,id,p.steps)).join(", "):"")} aria-haspopup={direct?undefined:"dialog"} onClick={()=>direct?execute(p):setChosen({city:c.id,key:groupKey(p)})}>
              <span className="movement-route-info"><strong><span className={"dot "+p.color.toLowerCase()}/> {p.color} · {p.before} → {p.after}</strong><small>{treatActions===0?"Automatic arrival · no treatment action":p.steps.every(s=>s.method==="treat")?"Treat here":"Travel & treat · "+treatActions+" treatment "+(treatActions===1?"action":"actions")}</small>{group.length===1?<>{p.steps.some(s=>s.method!=="treat")&&<small>{journeyPath(g,p)}{includesBuild(p)?" · Build in "+p.steps.filter(s=>s.method==="build").map(s=>name(g,s.to)).join(", "):""}</small>}<DiscardCards g={g} cards={p.cards} steps={p.steps}/><ShareSummary g={g} route={p}/></>:<JourneyChoicesSummary g={g} routes={group}/>}</span>
              <span className={"movement-route-cost"+(p.cards.length===0?" no-card-cost":"")}>{costs(journeyCost(p))}</span>
            </button>;
          })}</div>
        </div>)}
        {showUnavailable&&unavailable.filter(c=>matches(c.id)).map(c=><div key={c.id} className="movement-city movement-unreachable" role="listitem"><div className="movement-city-name"><strong>{c.name}</strong><CityCubeCounts g={g} id={c.id}/></div><span className="muted">{COLORS.some(color=>(filter==="all"||color===filter)&&B.cubeCount(g,c.id,color)>0&&g.boardState!.diseases[color]==null)?"Check disease state in Board":search.limited?"No plan found (search limit)":"No legal treatment this turn"}</span></div>)}
      </div>
      {selected.length>0&&<JourneyPicker key={chosen!.city+":"+chosen!.key} g={g} routes={selected} permission={false} goal="treat" onClose={()=>setChosen(null)} onMove={execute}/>}
    </>}
  </section>;
}
function SharePlanner({g,act,interruptJourney}:{g:Game;act:Action;interruptJourney?:(g:Game)=>boolean}){
  const actor=g.guide!.player,origin=g.boardState?.locations[actor],limit=g.guide!.handLimit;
  const [query,setQuery]=useState(""),[direction,setDirection]=useState<"all"|"give"|"receive">("all");
  const [selected,setSelected]=useState<string|null>(null);
  const search=useMemo(()=>M.sharingJourneyOptions(g,actor),[g,actor]);
  const all=[...search.destinations.values()].flat();
  const key=(p:M.SharingJourney)=>[p.share.giver,p.share.receiver,p.share.card,p.share.city,p.cost,p.cards.length].join(":");
  const plans=new Map<string,M.SharingJourney[]>();
  for(const p of all){
    const {giver,receiver,card,city}=p.share;
    if(direction==="give"&&giver!==actor||direction==="receive"&&receiver!==actor)continue;
    if(!searchKey([name(g,card),name(g,city),g.config.players[giver],g.config.players[receiver]].join(" ")).includes(searchKey(query.trim())))continue;
    plans.set(key(p),[...(plans.get(key(p))??[]),p]);
  }
  const groups=[...plans.values()].sort((a,b)=>a[0].cost-b[0].cost||a[0].cards.length-b[0].cards.length);
  const summary=T.actionSummary(g),remaining=summary?.remaining;
  const settings=M.movementSettings(g),characters=getCharacterAssignments(g);
  const colocated=g.config.players.map((_,i)=>i).filter(i=>i!==actor&&!!origin&&g.boardState?.locations[i]===origin);
  const local=M.shareOptions(g),localDirection=local.filter(s=>direction==="all"||(direction==="give"?s.giver===actor:s.receiver===actor));
  const cityCardOwner=origin?g.hands.findIndex(h=>h.includes(origin)):-1;
  const matchingCard=cityCardOwner===actor||colocated.includes(cityCardOwner);
  const canGiveAny=(i:number)=>M.canShareAnyCityCard(g,i);
  let emptyReason="No legal card shares within the remaining actions.";
  if(!origin)emptyReason="Record the active player's location in Board before sharing.";
  else if(g.hands.some(h=>h.length>limit))emptyReason="Resolve the hand limit before sharing.";
  else if(remaining==null)emptyReason="Record the current action count before sharing.";
  else if(remaining===0)emptyReason="No actions remaining. Sharing costs 1 action.";
  else if(!T.canRecordActions(g))emptyReason="Resolve the pending game step before sharing.";
  else if(query.trim()||all.length>0)emptyReason="No card shares match the selected filters.";
  else if(colocated.length>0)emptyReason=localDirection.length?"No other sharing plan was found.":settings.shareRequiresCityCard!==false&&!matchingCard&&!local.length?
    "You are already together in "+name(g,origin)+", but none of the players here holds the "+name(g,origin)+" card."+" Only a character with unrestricted sharing can give another city card.":
    "You are already together in "+name(g,origin)+", but no eligible "+(direction==="all"?"city card can be shared":direction==="give"?"card can be given":"card can be received")+".";
  else if(g.boardState?.locations.some((c,i)=>i!==actor&&!c))emptyReason="Record the other players’ locations in Board to find sharing plans.";
  else if(remaining===1)emptyReason="No other player is here. Travel and sharing require at least 2 actions.";
  const execute=(route:M.Journey)=>{
    const share=route.steps.at(-1)!.share!;
    act("Share "+name(g,share.card)+": "+g.config.players[share.giver]+" → "+g.config.players[share.receiver],n=>M.applyJourney(n,route.steps,false,interruptJourney));
    setSelected(null);
  };
  return <section className="build-planner" aria-label="Share cards">
    <h3>Share cards</h3>
    <div className="movement-origin"><span>Current location · {remaining==null?"Action count unknown":remaining+" action"+(remaining===1?"":"s")+" remaining"}</span><strong>{origin?name(g,origin):"Unknown"}</strong></div>
    <div className="share-player-list">{g.config.players.map((p,i)=>{
      const here=!!origin&&g.boardState?.locations[i]===origin;
      const eligible=[...new Set(local.filter(s=>s.giver===i).map(s=>s.card))];
      return <div key={i}><strong>{p}{i===actor?" (active)":""}</strong><small>{characters[i]||"Character not recorded"}</small><span>{g.boardState?.locations[i]?name(g,g.boardState.locations[i]!):"Location unknown"}</span><small>{g.hands[i].length} / {limit} cards</small>
        {here&&colocated.length>0&&<small>{eligible.length?eligible.length+" eligible city card"+(eligible.length===1?"":"s")+" to give":canGiveAny(i)?"No city cards to give":"Does not hold "+name(g,origin!)}</small>}
      </div>;
    })}</div>
    {origin&&colocated.length>0&&<div className="share-current-rule"><strong>Sharing in {name(g,origin)}</strong><small>{settings.shareRequiresCityCard===false?"Any city card may be shared.":"Normally only the "+name(g,origin)+" card can be shared."}{settings.shareRequiresCityCard!==false&&[actor,...colocated].some(canGiveAny)?" "+[actor,...colocated].filter(canGiveAny).map(i=>g.config.players[i]).join(", ")+" can give any city card.":""}</small>{settings.shareRequiresCityCard!==false&&<small>{cityCardOwner<0?"No player holds the "+name(g,origin)+" card.":g.config.players[cityCardOwner]+" holds the "+name(g,origin)+" card"+(matchingCard?".":" but is not here.")}</small>}</div>}
    <label className="movement-search">Search cards, players or cities<input type="search" value={query} placeholder="Search" onChange={e=>{setQuery(e.target.value);setSelected(null);}}/></label>
    <div className="selectable treatment-colors" role="group" aria-label="Share direction">{(["all","give","receive"] as const).map(d=><button type="button" key={d} aria-pressed={direction===d} onClick={()=>{setDirection(d);setSelected(null);}}>{d==="all"?"All":d==="give"?"Give":"Receive"}</button>)}</div>
    {search.limited&&<p className="notice">Route search limit reached. Some sharing plans may be missing.</p>}
    {!groups.length&&<p className="muted" role="status">{emptyReason}</p>}
    <div className="movement-destinations" role="list" aria-label="Possible card shares">
      {groups.map(group=>{
        const p=group[0],s=p.share,city=g.config.cities.find(c=>c.id===s.card)!;
        const direct=group.length===1&&p.cost===1,over=direct&&g.hands[s.receiver].length>=limit;
        const label=(s.giver===actor?"Give ":"Receive ")+name(g,s.card)+" "+(s.giver===actor?"to "+g.config.players[s.receiver]:"from "+g.config.players[s.giver]);
        return <div key={key(p)} role="listitem"><button type="button" className="secondary movement-destination share-route" aria-label={label+" · "+name(g,s.city)+" · "+costs(journeyCost(p))+(group.length===1&&p.cards.length?" · Discard "+p.cards.map(c=>discardCardLabel(g,c,p.steps)).join(", "):"")} aria-haspopup={direct&&!over?undefined:"dialog"} onClick={()=>direct&&!over?execute(p):setSelected(key(p))}>
          <span className="movement-route-info"><strong><span className={"dot "+city.color.toLowerCase()}/> {label}</strong><small>{name(g,s.city)}{p.cost>1?" · "+journeyPath(g,p):""}</small>{group.length===1?<><DiscardCards g={g} cards={p.cards} steps={p.steps}/>{p.steps.length>1&&<ShareSummary g={g} route={p}/>}</>:<JourneyChoicesSummary g={g} routes={group}/>}</span><span className="movement-route-cost">{costs(journeyCost(p))}{over&&<small>Hand limit review</small>}</span>
        </button></div>;
      })}
    </div>
    {selected&&plans.get(selected)?.length&&<JourneyPicker key={selected} g={g} routes={plans.get(selected)!} permission={false} goal="share" onClose={()=>setSelected(null)} onMove={execute}/>}
  </section>;
}
function CurePlanner({g,act,interruptJourney}:{g:Game;act:Action;interruptJourney?:(g:Game)=>boolean}){
  const actor=g.guide!.player,origin=g.boardState?.locations[actor];
  const [query,setQuery]=useState(""),[filter,setFilter]=useState<Color|"all">("all"),[chosen,setChosen]=useState<{city:string;color:Color;cost:number;cards:number}|null>(null);
  const search=useMemo(()=>M.cureJourneyOptions(g,actor),[g,actor]);
  const allPlans=[...search.destinations.values()].flat();
  const filtered=allPlans.filter(p=>(filter==="all"||p.color===filter)&&searchKey(name(g,p.to)).includes(searchKey(query.trim())));
  const ordered=filtered.sort((a,b)=>a.cost-b.cost||a.cards.length-b.cards.length||COLORS.indexOf(a.color)-COLORS.indexOf(b.color)||g.config.cities.findIndex(c=>c.id===a.to)-g.config.cities.findIndex(c=>c.id===b.to));
  const grouped=new Map<string,M.CureJourney[]>();
  for(const p of ordered){const key=[p.color,p.to,p.cost,p.cards.length].join(":");grouped.set(key,[...(grouped.get(key)??[]),p]);}
  const selected=chosen?allPlans.filter(p=>p.to===chosen.city&&p.color===chosen.color&&p.cost===chosen.cost&&p.cards.length===chosen.cards):[];
  const execute=(route:M.Journey)=>{
    const color=route.steps.at(-1)!.cureColor!;
    act("Cure "+color.toLowerCase()+" disease in "+name(g,route.to)+": "+g.config.players[actor],n=>M.applyJourney(n,route.steps,false,interruptJourney));
    setChosen(null);setQuery("");
  };
  return <section className="build-planner" aria-label="Cure disease">
    <h3>Discover a cure</h3>
    {!g.boardState||!origin?<p className="notice">Record the active player's location and disease states in Board before curing.</p>:<>
      <div className="movement-origin"><span>Current location</span><strong>{name(g,origin)}{H.buildingCount(g,H.RESEARCH_STATION,origin)>0?" · Research station":""}</strong></div>
      <div className="treatment-supply cure-progress" aria-label="Cure progress">{COLORS.map(c=>{
        const held=g.hands[actor].filter(id=>g.config.cities.some(city=>city.id===id&&city.color===c)).length,required=M.cureCardsRequired(g,actor,c),status=g.boardState!.diseases[c],others=g.hands.flatMap((hand,p)=>p===actor?[]:hand).filter(id=>g.config.cities.some(city=>city.id===id&&city.color===c)).length;
        return <div key={c}><span><span className={"dot "+c.toLowerCase()}/> {c}</span><strong>{status==="cured"||status==="eradicated"?status:held+" / "+required}</strong><small>{status==null?"Disease state unknown":status==="uncured"?others?others+" held by other players":"Cards in your hand":"Complete"}</small></div>;
      })}</div>
      <p className="muted">{M.requiresCureStation(g,actor)?"Curing costs one action at a research station.":"Curing costs one action in any city."} Matching-color cards must still be in your hand when you cure.</p>
      <label className="movement-search">Search cure cities<input type="search" placeholder="Search city name" value={query} onChange={e=>{setQuery(e.target.value);setChosen(null);}}/></label>
      <div className="selectable treatment-colors" role="group" aria-label="Cure disease color">{(["all",...COLORS] as const).map(c=><button type="button" key={c} aria-pressed={filter===c} onClick={()=>{setFilter(c);setChosen(null);}}>{c==="all"?"All colors":<><span className={"dot "+c.toLowerCase()}/> {c}</>}</button>)}</div>
      {!T.canRecordActions(g)||!(T.actionSummary(g)?.remaining??0)?<p className="muted">No recorded actions available for curing.</p>:search.limited?<p className="notice">Route search limit reached. Some cure plans may be missing.</p>:null}
      {ordered.length===0&&<p className="muted">{query.trim()?"No matching cure cities.":allPlans.length?"No available cure for this color.":"No legal cure within the remaining actions, available cards and recorded stations."}</p>}
      <div className="movement-destinations build-destinations" role="list" aria-label="Possible cure plans">
        {[...grouped.values()].map(group=>{
          const p=group[0],shared=p.steps.some(s=>s.share),built=includesBuild(p),traveled=p.steps.some(s=>M.MOVEMENT_METHODS.includes(s.method as M.MovementMethod));
          const title=[traveled?"Travel":null,shared?"Share":null,built?"Build":null,"Cure"].filter(Boolean).join(" & ");
          return <div key={[p.color,p.to,p.cost,p.cards.length].join(":")} className="movement-city build-city" role="listitem">
            <div className="movement-city-name"><strong><span className={"dot "+p.color.toLowerCase()}/> {p.color} cure</strong><small>{name(g,p.to)}{p.to===origin?" (here)":""}</small></div>
            <div className="movement-city-routes"><button type="button" className="secondary movement-destination build-route" aria-haspopup="dialog" aria-label={"Cure "+p.color.toLowerCase()+" in "+name(g,p.to)+" · "+costs(journeyCost(p))+(group.length===1?" · Discard "+p.cards.map(c=>discardCardLabel(g,c,p.steps)).join(", "):"")} onClick={()=>setChosen({city:p.to,color:p.color,cost:p.cost,cards:p.cards.length})}>
              <span className="movement-route-info"><strong>{group.length===1?title:"Cure options"}</strong>{group.length===1?<>{traveled&&<small>{journeyPath(g,p)}</small>}{built&&<small>{p.steps.filter(s=>s.method==="build").map(s=>"Build in "+name(g,s.to)+(s.relocateFrom?" · relocate from "+name(g,s.relocateFrom):"")).join("; ")}</small>}<DiscardCards g={g} cards={p.cards} steps={p.steps}/><ShareSummary g={g} route={p}/></>:<JourneyChoicesSummary g={g} routes={group}/>}</span><span className="movement-route-cost">{costs(journeyCost(p))}</span>
            </button></div>
          </div>;
        })}
      </div>
      {selected.length>0&&<JourneyPicker key={JSON.stringify(chosen)} g={g} routes={selected} permission={false} goal="cure" onClose={()=>setChosen(null)} onMove={execute}/>}
    </>}
  </section>;
}
export function LastActionReceipt({g}:{g:Game}){
  const last=g.guide?.lastMovement,lastJourney=g.guide?.lastJourney;
  return <>
    {lastJourney?<div className="movement-receipt" role="status">
      <strong>{lastJourney.at(-1)!.method==="cure"?"Last cure plan":lastJourney.at(-1)!.method==="build"?"Last build plan":lastJourney.at(-1)!.method==="treat"?"Last treatment plan":lastJourney.at(-1)!.method==="share"?"Last sharing plan":"Last journey"} · {g.config.players[lastJourney[0].player]}: {name(g,lastJourney[0].from)} → {name(g,lastJourney.at(-1)!.to)}</strong>
      <span>{costs({cost:lastJourney.length,cardCount:lastJourney.reduce((n,s)=>n+s.cards.length,0)})}</span>
      {g.guide?.journeyInterrupted&&<span>Action plan paused for a notification. Choose your next action after acknowledging it.</span>}
      <ol className="journey-steps">{lastJourney.map((step,i)=><li key={i}><StepDetails g={g} step={step} steps={lastJourney.slice(0,i+1)}/></li>)}</ol>
    </div>:(last?.method==="build"||last?.method==="treat"||last?.method==="share"||last?.method==="cure")?<div className="movement-receipt" role="status"><StepDetails g={g} step={last}/></div>:last&&<div className="movement-receipt" role="status">
      <strong>Last move · {g.config.players[last.player]}: {name(g,last.from)} → {name(g,last.to)}</strong>
      <span>{M.MOVEMENT_LABELS[last.method]}{last.cards.length?" · Discard "+last.cards.map(c=>name(g,c)).join(", "):""}</span>
      {last.removed.map(r=><span key={r.color}>Remove {r.count} {r.color.toLowerCase()} cube{r.count===1?"":"s"} at {name(g,last.to)} ({r.count} → 0).</span>)}
      {last.eradicated?.map(c=><span key={c}>{c} disease eradicated — update the marker.</span>)}
      {last.checkMedic&&<span>Check the physical board for any additional cured-disease cube removals.</span>}
    </div>}
  </>;
}

export function MovementPanel({g,act,interruptJourney}:{g:Game;act:Action;interruptJourney?:(g:Game)=>boolean}){
  const actor=g.guide!.player;
  const [mode,setMode]=useState<"travel"|"build"|"treat"|"share"|"cure">("travel");
  const [pawn,setPawn]=useState(actor);
  const player=M.movablePlayers(g).includes(pawn)?pawn:actor;
  const [query,setQuery]=useState("");
  const [showUnreachable,setShowUnreachable]=useState(false);
  const [charterOpen,setCharterOpen]=useState(false);
  const [journeySelection,setJourneySelection]=useState<{city:string;cost:number;cardCount:number}|null>(null);
  const [permission,setPermission]=useState(false);
  const [selected,setSelected]=useState<M.MovementOption|null>(null);
  const [cards,setCards]=useState<string[]>([]);
  const from=g.boardState?.locations[player];
  const summary=T.actionSummary(g);
  const enabled=T.canRecordActions(g)&&(summary?.remaining??0)>0;
  const options=M.movementOptions(g,player);
  const destinations=new Map<string,M.MovementOption[]>();
  for(const option of options){
    if(option.method==="charter")continue;
    const routes=destinations.get(option.to)??[];
    routes.push(option);destinations.set(option.to,routes);
  }
  for(const routes of destinations.values())routes.sort(routeOrder);
  const journeys=useMemo(()=>mode==="travel"?M.journeyOptions(g,player):{destinations:new Map<string,M.Journey[]>(),limited:false},[g,player,mode]);
  const ranked=new Map<string,RouteCost[]>([...destinations].map(([id,routes])=>[id,[...routes]]));
  for(const [id,routes] of journeys.destinations)ranked.set(id,[...(ranked.get(id)??[]),...routes.map(journeyCost)]);
  const available=destinationOrder(g,ranked);
  const chosenJourneys=journeySelection?journeys.destinations.get(journeySelection.city)?.filter(r=>r.cost===journeySelection.cost&&r.cards.length===journeySelection.cardCount)??[]:[];
  const charter=options.filter(o=>o.method==="charter");
  const noActions=summary?.remaining===0;
  const unreachable=summary?.remaining==null?[]:g.config.cities.filter(c=>c.id!==from&&(noActions||(!ranked.has(c.id)&&!charter.some(o=>o.to===c.id))));
  const visibleUnreachable=showUnreachable?unreachable.filter(c=>(!noActions||!ranked.has(c.id))&&searchKey(c.name).includes(searchKey(query.trim()))):[];
  const searching=!!query.trim();
  const charterMatches=charter.filter(o=>searchKey(name(g,o.to)).includes(searchKey(query.trim())));
  const visible=available.filter(id=>searchKey(name(g,id)).includes(searchKey(query.trim())));
  const current=selected&&options.find(o=>o.method===selected.method&&o.to===selected.to&&o.from===selected.from&&o.player===selected.player);
  const currentCards=current?cards.filter(c=>current.eligibleCards.includes(c)):[];
  const canMove=enabled&&(player===actor||permission);
  const reset=()=>{setSelected(null);setCards([]);setJourneySelection(null);};
  const move=(o:M.MovementOption,payment:string[])=>{
    act(M.MOVEMENT_LABELS[o.method]+": "+g.config.players[o.player]+" · "+name(g,o.from)+" → "+name(g,o.to),n=>M.applyMovement(n,o,payment,permission));
    reset();setQuery("");setCharterOpen(false);setPermission(false);
  };
  const chooseJourney=(r:M.Journey)=>{reset();setCharterOpen(false);setJourneySelection({city:r.to,...journeyCost(r)});};
  const travel=(r:M.Journey)=>{
    act("Travel toward "+name(g,r.to)+": "+g.config.players[r.player],n=>M.applyJourney(n,r.steps,permission,interruptJourney));
    reset();setQuery("");setCharterOpen(false);setPermission(false);
  };
  return <section className="movement-section" aria-label="Legal movement">
    <div className="action-view-tabs" role="group" aria-label="Action type">
      <button type="button" aria-pressed={mode==="travel"} onClick={()=>{reset();setCharterOpen(false);setPermission(false);setMode("travel");}}>Travel</button>
      <button type="button" aria-pressed={mode==="build"} onClick={()=>{reset();setCharterOpen(false);setPermission(false);setMode("build");}}>Build</button>
      <button type="button" aria-pressed={mode==="treat"} onClick={()=>{reset();setCharterOpen(false);setPermission(false);setMode("treat");}}>Treat</button>
      <button type="button" aria-pressed={mode==="share"} onClick={()=>{reset();setCharterOpen(false);setPermission(false);setMode("share");}}>Share</button>
      <button type="button" aria-pressed={mode==="cure"} onClick={()=>{reset();setCharterOpen(false);setPermission(false);setMode("cure");}}>Cure</button>
    </div>
    <LastActionReceipt g={g}/>
    {mode==="cure"?<CurePlanner g={g} act={act} interruptJourney={interruptJourney}/>:mode==="share"?<SharePlanner g={g} act={act} interruptJourney={interruptJourney}/>:mode==="treat"?<TreatPlanner g={g} act={act} interruptJourney={interruptJourney}/>:mode==="build"?<BuildPlanner g={g} act={act} interruptJourney={interruptJourney}/>:!g.boardState?<p className="muted">Enable board state tracking in Board to use legal movement.</p>:<>
      {M.canDirectPawns(g)&&<div className="selectable movement-methods" role="group" aria-label="Pawn to move">{g.config.players.map((n,i)=><button type="button" aria-pressed={player===i} key={i} onClick={()=>{setPawn(i);setPermission(false);reset();setQuery("");setCharterOpen(false);}}>{n}</button>)}</div>}
      <div className="movement-origin"><span>Current location</span><strong>{from?name(g,from):"Unknown"}</strong></div>
      {!from?<p className="notice">Record this pawn’s current city in Player locations before moving.</p>:<>
        {player!==actor&&<label className="check"><input type="checkbox" checked={permission} onChange={e=>setPermission(e.target.checked)}/> {g.config.players[player]} agrees to move their pawn</label>}
        {!enabled&&<p className="muted">{summary?.remaining===0?"No actions remaining.":summary?.remaining===null?"Record the current action budget first.":"Movement is currently unavailable."}</p>}
        <label className="movement-search">Search destinations<input type="search" value={query} placeholder="Search city name" onChange={e=>{setQuery(e.target.value);reset();}}/></label>
        {unreachable.length>0&&<label className="check"><input type="checkbox" checked={showUnreachable} onChange={e=>setShowUnreachable(e.target.checked)}/> Show {journeys.limited?"cities without a route found":"unreachable cities"} ({unreachable.length})</label>}
        {(visible.length>0||charter.length>0)&&<p className="muted movement-sort-hint">Lowest action and card cost first{B.reliableCubes(g)?", then highest cube load":""}.</p>}
        {journeys.limited&&<p className="notice">Route search limit reached. Some alternatives may be missing; individual moves remain available.</p>}
        {options.length===0&&visibleUnreachable.length===0?<p className="muted">No legal destinations with the recorded routes, panic, buildings and cards.</p>:<>
        {visible.length===0&&visibleUnreachable.length===0&&(!charter.length||searching&&!charterMatches.length)&&<p className="muted">No matching destinations.</p>}
        <div className="movement-destinations" role="list" aria-label="Possible destination cities">
          {charter.length>0&&<div role="listitem">
            <button type="button" className="movement-charter" aria-haspopup="dialog" disabled={!canMove} onClick={()=>{reset();setCharterOpen(true);}}>
              <span className="movement-charter-detail"><strong>Charter flight · {searching?charterMatches.length+" matching "+(charterMatches.length===1?"city":"cities"):charter.length+" eligible "+(charter.length===1?"city":"cities")}</strong><PaymentCost g={g} option={charter[0]}/></span>
              <span className="movement-charter-controls"><span className="movement-route-cost">{costs(charter[0])}</span><span className="charter-choose-label">Choose destination →</span></span>
            </button>
          </div>}
          {visible.map(id=>{
            const routes=destinations.get(id)??[],multi=journeyGroups(journeys.destinations.get(id)??[]);
            return <div className="movement-city" key={id} role="listitem">
              <div className="movement-city-name"><strong><span className={"dot "+g.config.cities.find(c=>c.id===id)!.color.toLowerCase()}/>{name(g,id)}</strong><CityCubeCounts g={g} id={id}/>{noActions&&showUnreachable&&<small className="muted">Unreachable this turn</small>}</div>
              <div className="movement-city-routes" role="group" aria-label={"Routes to "+name(g,id)}>
                {routes.map(o=><button type="button" key={o.method} className="secondary movement-destination" aria-label={name(g,id)+" · "+M.MOVEMENT_LABELS[o.method]+" · "+costs(o)+(paymentLabel(g,o)?" · "+paymentLabel(g,o):"")} aria-pressed={current?.to===id&&current.method===o.method} disabled={!canMove||(summary?.remaining??0)<o.cost} onClick={()=>{if(o.cardCount===o.eligibleCards.length)move(o,o.eligibleCards);else{setSelected(o);setCards([]);}}}>
                  <span className="movement-route-info"><strong>{M.MOVEMENT_LABELS[o.method]}</strong><PaymentCost g={g} option={o}/></span>
                  <span className={"movement-route-cost"+(o.cardCount===0?" no-card-cost":"")}>{costs(o)}</span>
                </button>)}
                {multi.map(group=>{
                  const r=group[0],cost=journeyCost(r);
                  return <button type="button" key={cost.cost+":"+cost.cardCount} className="secondary movement-destination movement-journey" aria-haspopup="dialog" disabled={!canMove||(summary?.remaining??0)<r.cost}
                    aria-label={name(g,id)+" · "+(group.some(includesBuild)?"Build and travel":"Multi-action travel")+" · "+costs(cost)+(group.length===1?(r.cards.length?" · Discard "+r.cards.map(c=>discardCardLabel(g,c,r.steps)).join(", "):"")+" · "+journeyPath(g,r):" · "+group.length+" routes")}
                    onClick={()=>chooseJourney(r)}>
                    <span className="movement-route-info"><strong>{group.some(includesBuild)?"Travel (build option)":"Multi-action travel"}</strong>{group.length===1?<><small>{journeyPath(g,r)}{includesBuild(r)?" · Build in "+r.steps.filter(s=>s.method==="build").map(s=>name(g,s.to)).join(", "):""}</small><DiscardCards g={g} cards={r.cards} steps={r.steps}/><ShareSummary g={g} route={r}/></>:<JourneyChoicesSummary g={g} routes={group}/>}</span>
                    <span className={"movement-route-cost"+(cost.cardCount===0?" no-card-cost":"")}>{costs(cost)}</span>
                  </button>;
                })}
              </div>
              {current?.to===id&&<div className="movement-payment">
                <h4>Discard {current.cardCount} {current.cardCount===1?"card":"cards"} to enter {name(g,current.to)}</h4>
                <div className="selectable movement-methods" role="group" aria-label="Movement payment">{current.eligibleCards.map(card=><button key={card} type="button" aria-pressed={currentCards.includes(card)} disabled={!currentCards.includes(card)&&currentCards.length===current.cardCount} onClick={()=>setCards(old=>old.includes(card)?old.filter(c=>c!==card):[...old,card])}><span className={"dot "+g.config.cities.find(c=>c.id===card)!.color.toLowerCase()}/>{name(g,card)}</button>)}</div>
                <div className="actions"><button type="button" className="primary" disabled={!canMove||currentCards.length!==current.cardCount} onClick={()=>move(current,currentCards)}>Move to {name(g,current.to)}</button><button type="button" className="secondary" onClick={reset}>Cancel</button></div>
              </div>}
            </div>;
          })}
          {visibleUnreachable.map(c=><UnreachableCity key={c.id} g={g} id={c.id} limited={journeys.limited}/>)}
        </div></>}
        {chosenJourneys.length>0&&<JourneyPicker key={journeySelection!.city+":"+journeySelection!.cost+":"+journeySelection!.cardCount} g={g} routes={chosenJourneys} permission={permission} onClose={()=>setJourneySelection(null)} onMove={travel}/>}
        {charterOpen&&charter.length>0&&<CharterPicker g={g} charter={charter} destinations={destinations} journeys={journeys} initialQuery={query} canMove={canMove} remaining={summary?.remaining??0} showUnreachable={showUnreachable} onShowUnreachable={setShowUnreachable} onClose={()=>setCharterOpen(false)} onMove={(o,payment)=>{if(o.cardCount===payment.length)move(o,payment);else{setCharterOpen(false);setQuery(name(g,o.to));setSelected(o);setCards([]);}}} onJourney={chooseJourney}/>}
      </>}
    </>}
  </section>;
}
