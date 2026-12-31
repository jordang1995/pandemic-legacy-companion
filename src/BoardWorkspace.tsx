import React,{useState,useRef} from "react";
import * as E from "./engine";
import * as B from "./cubes";
import * as R from "./boardState";
import * as H from "./buildings";
import {DiseaseChoices,EnableBoardState,PlayerLocations,CityPanicEditor} from "./BoardStatePanel";
import {CityCubeControls,CubePlacementList,OutbreakPanel} from "./CubePanel";
import {BuildingPool,LegacyBuildingEditor,CityBuildingControls} from "./BuildingPanel";
import {BoardGraph} from "./BoardGraph";
import type {Configuration} from "./configuration";
type Action=(label:string,fn:(g:E.Game)=>void)=>void|boolean;
const normalize=(s:string)=>s.normalize("NFD").replace(/\p{Diacritic}/gu,"").toLowerCase();
const filters=["All cities","With cubes","With panic","With buildings","With players"] as const;
type CityFilter=typeof filters[number];

function Diseases({g,act}:{g:E.Game;act:Action}) {
  const track=!!g.cubes&&!!g.config.cubeSettings;
  const board=g.boardState;
  return <section className="panel board-diseases" aria-label="Disease state and cube supply">
    <h2>{track?"Diseases & cube supply":"Disease state"}</h2>
    {!track&&<p className="muted">Cube tracking is off. Enable it in Configuration for the next game.</p>}
    <div className="board-disease-grid">
      {E.COLORS.map(color=>{
        const supply=g.config.cubeSettings?.supply[color]??0, used=B.usedCubes(g,color);
        return <div className="board-disease-card" key={color}>
          {board?<DiseaseChoices color={color} value={board.diseases[color]} unknown eradicationDisabled={used>0} onChange={state=>act(color+" disease: "+(state??"unknown"),next=>R.setDiseaseState(next,color,state))}/>:<strong><span className={"dot "+color.toLowerCase()}/>{color}</strong>}
          {track&&<><div className="board-disease-count"><strong>{supply-used}<small> / {supply}</small></strong><span>{used} on board</span></div><div className={"board-supply-meter "+color.toLowerCase()} role="meter" aria-label={color+" cube supply"} aria-valuemin={0} aria-valuemax={supply||1} aria-valuenow={supply-used}><span style={{width:(supply?100*(supply-used)/supply:0)+"%"}}/></div></>}
        </div>;
      })}
    </div>
    {board&&g.config.boardSettings?.autoEradication&&<p className="muted board-disease-note">Cured diseases are marked eradicated automatically when the reconciled board has no cubes of that color.</p>}
  </section>;
}

function CityExplorer({g,act,interruptJourney,actionsDisabled,turnFlow}:{g:E.Game;act:Action;interruptJourney?:(g:E.Game)=>boolean;actionsDisabled?:boolean;turnFlow?:React.ReactNode}) {
  const [query,setQuery]=useState("");
  const [showGraph,setShowGraph]=useState(true);
  const inspector=useRef<HTMLElement>(null);
  const [filter,setFilter]=useState<CityFilter>("All cities");
  const [selected,setSelected]=useState(g.boardState?.locations.find(Boolean)??"");
  const rows=[...g.config.cities].sort((a,b)=>a.name.localeCompare(b.name)).map(city=>({
    city,counts:E.COLORS.map(color=>({color,count:B.cubeCount(g,city.id,color)})).filter(c=>c.count>0),
    panic:g.boardState?.panic[city.id]??null,
    buildings:g.buildings?.placements.filter(p=>p.city===city.id)??[],
    players:g.config.players.filter((_,i)=>g.boardState?.locations[i]===city.id)
  }));
  const visible=rows.filter(r=>normalize(r.city.name).includes(normalize(query.trim()))&&(
    filter==="All cities" || filter==="With cubes"&&r.counts.length>0 || filter==="With panic"&&(r.panic??0)>0 ||
    filter==="With buildings"&&r.buildings.length>0 || filter==="With players"&&r.players.length>0));
  const active=rows.find(r=>r.city.id===selected)??visible[0];
  const unknown=g.boardState?Object.values(g.boardState.panic).filter(n=>n===null).length:0;
  const visibleIds=new Set(visible.map(r=>r.city.id));
  const selectGraphCity=(id:string)=>{
    if(!visibleIds.has(id)){setFilter("All cities");setQuery("");}
    setSelected(id);
  };
  return <section className="panel board-cities" aria-label="Cities">
    <div className="section-head"><h2>Cities</h2><div className="board-view-controls"><span className="muted">{visible.length} of {rows.length}</span><div className="selectable board-view-switch" role="group" aria-label="City view"><button type="button" aria-pressed={showGraph} onClick={()=>setShowGraph(true)}>Graph & list</button><button type="button" aria-pressed={!showGraph} onClick={()=>setShowGraph(false)}>List only</button></div></div></div>
    {unknown>0&&<div className="notice">{unknown} cities have unknown panic. <button className="secondary small" onClick={()=>{if(confirm("Confirm all unrecorded cities have zero panic on your physical board?"))act("Record zero panic for unknown cities",R.fillUnknownPanic);}}>Set unrecorded cities to zero</button></div>}
    <div className="board-city-toolbar">
      <label>Find city<input type="search" placeholder="Search city names" value={query} onChange={e=>{setQuery(e.target.value);setSelected("");}}/></label>
      <div className="selectable board-city-filters" role="group" aria-label="Filter cities">{filters.map(f=><button type="button" key={f} aria-pressed={f===filter} disabled={f==="With cubes"&&!g.cubes||f==="With buildings"&&!g.buildings|| (f==="With panic"||f==="With players")&&!g.boardState} onClick={()=>{setFilter(f);setSelected("");}}>{f}</button>)}</div>
    </div>
    {turnFlow&&<section className="board-turn-flow" aria-label="Board turn flow">{turnFlow}</section>}
    {showGraph&&<BoardGraph g={g} act={act} interruptJourney={interruptJourney} actionsDisabled={actionsDisabled} selected={active?.city.id} visible={visibleIds} onSelect={selectGraphCity} onInspect={()=>inspector.current?.scrollIntoView?.({block:"nearest",behavior:"smooth"})}/>}
    <div className="board-city-grid">
      <div className="board-city-directory" role="group" aria-label="City list">
        {visible.map(r=><button type="button" key={r.city.id} className="board-city-entry" aria-pressed={active?.city.id===r.city.id} onClick={()=>setSelected(r.city.id)}>
          <span className="board-city-name"><span className={"dot "+r.city.color.toLowerCase()}/><strong>{r.city.name}</strong></span>
          <span className="board-city-metadata">
            {r.counts.map(({color,count})=><span className="cube-mini" key={color} aria-label={count+" "+color.toLowerCase()+" cubes"}><span className={"dot "+color.toLowerCase()}/>{count}</span>)}
            {g.boardState&&(r.panic===null||r.panic>0)&&<span className={"city-meta-tag "+(r.panic?"city-meta-danger":"")}>Panic {r.panic??"?"}</span>}
            {r.buildings.map(p=><span key={p.type} className="city-meta-tag">▥ {g.config.buildingSettings?.types.find(t=>t.id===p.type)?.name} {p.count>1?"× "+p.count:""}</span>)}
            {r.players.map(name=><span key={name} className="city-meta-tag city-meta-player">{name}</span>)}
            {!r.counts.length&&!r.buildings.length&&!r.players.length&&r.panic===0&&g.cubes&&g.buildings&&<span className="muted">—</span>}
          </span>
        </button>)}
        {!visible.length&&<p className="muted">No matching cities.</p>}
      </div>
      {active?<section ref={inspector} className="board-city-detail" aria-label={"City details: "+active.city.name}>
        <div className="board-city-detail-head"><h3><span className={"dot "+active.city.color.toLowerCase()}/>{active.city.name}</h3>{g.boardState&&<span className={"pill "+((active.panic??0)>0?"danger-text":"")}>Panic {active.panic??"Unknown"}</span>}</div>
        <div className="board-city-detail-section"><h4>Players here</h4><p>{g.boardState?(active.players.join(", ")||"No players"):"Not tracked"}</p></div>
        {g.cubes&&<div className="board-city-detail-section"><h4>Cubes</h4><CityCubeControls g={g} city={active.city} act={act} embedded/></div>}
        {g.boardState&&<div className="board-city-detail-section"><h4>Panic level</h4><CityPanicEditor g={g} city={active.city} act={act}/></div>}
        {g.buildings&&<div className="board-city-detail-section"><h4>Buildings</h4><CityBuildingControls g={g} city={active.city} act={act}/></div>}
      </section>:<div className="board-city-detail"><p className="muted">Select a city to inspect or edit its board state.</p></div>}
    </div>
  </section>;
}

export function BoardWorkspace({g,act,savedReference,children,interruptJourney,actionsDisabled,turnFlow}:{
  g:E.Game;act:Action;savedReference:Configuration;children?:React.ReactNode;interruptJourney?:(g:E.Game)=>boolean;actionsDisabled?:boolean;turnFlow?:React.ReactNode;
}) {
  return <div className="board-workspace">
    {!g.boardState&&<EnableBoardState g={g} act={act}/>}
    <CityExplorer g={g} act={act} interruptJourney={interruptJourney} actionsDisabled={actionsDisabled} turnFlow={turnFlow}/>
    {g.boardState&&<section className="panel board-players" aria-label="Players"><PlayerLocations g={g} act={act}/></section>}
    <div className="board-overview">
      <Diseases g={g} act={act}/>
      <div className="board-global-resources">
        <OutbreakPanel g={g} act={act} savedReference={savedReference}/>
        {g.buildings?<section className="panel board-building-pool" aria-label="Building inventory"><h2>Building pool</h2><BuildingPool g={g}/></section>:<LegacyBuildingEditor g={g} act={act} reference={savedReference}/>}
      </div>
    </div>
    {!!g.cubes?.placements.length&&!(turnFlow&&g.guide&&!g.guide.paused&&(g.guide.phase==="complete"||g.guide.phase==="infection"||g.pending||g.guide.phase==="actions"&&g.cubes.needsReview))&&<section className="panel board-placement-history"><details open={g.cubes.needsReview||undefined}><summary>{g.ready?"Latest physical cube placements":"Initial physical cube placements"}</summary><CubePlacementList g={g} initial={!g.ready}/></details></section>}
    {children&&<section aria-label="Setup tasks"><h2 className="board-section-heading">Setup tasks</h2>{children}</section>}
  </div>;
}
