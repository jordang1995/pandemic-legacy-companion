import React, {useState} from "react";
import * as E from "./engine";
import * as B from "./cubes";
import * as R from "./boardState";
import {BuildingCityPicker} from "./BuildingPanel";

type Action=(label:string,fn:(g:E.Game)=>void)=>void;
const cityName=(cities:E.City[], id:string|null)=>cities.find(c=>c.id===id)?.name??"Not recorded";
const stateLabel=(state:R.DiseaseStatus|null)=>state?state[0].toUpperCase()+state.slice(1):"Not recorded";
function DiseaseChoices({color,value,onChange,unknown=false,eradicationDisabled=false}:{color:E.Color;value:R.DiseaseStatus|null;onChange:(s:R.DiseaseStatus|null)=>void;unknown?:boolean;eradicationDisabled?:boolean}) {
  return <div className="board-state-row">
    <strong><span className={"dot "+color.toLowerCase()}/>{color}</strong>
    <div className="selectable board-state-choices" role="group" aria-label={color+" disease state"}>
      {R.DISEASE_STATES.map(s=><button type="button" key={s} aria-pressed={s===value} disabled={s==="eradicated"&&eradicationDisabled} onClick={()=>onChange(s)}>{stateLabel(s)}</button>)}
      {unknown&&<button type="button" aria-pressed={value===null} onClick={()=>onChange(null)}>Unknown</button>}
    </div>
  </div>;
}
export function BoardSettingsEditor({cities,settings,onChange}:{cities:E.City[];settings:R.BoardSettings;onChange:(s:R.BoardSettings)=>void}) {
  const [city,setCity]=useState("");
  const selected=cities.find(c=>c.id===city);
  return <div className="board-state-editor">
    <h3>Starting pawn location</h3>
    <label>Starting city<select value={settings.startCity??""} onChange={e=>onChange({...settings,startCity:e.target.value||null})}>
      <option value="">Choose during setup</option>
      {[...cities].sort((a,b)=>a.name.localeCompare(b.name)).map(c=><option key={c.id} value={c.id}>{c.name}</option>)}
    </select></label>
    <h3>Starting disease markers</h3>
    {E.COLORS.map(color=><DiseaseChoices key={color} color={color} value={settings.initialDiseases[color]} onChange={state=>{if(state)onChange({...settings,initialDiseases:{...settings.initialDiseases,[color]:state}});}}/>)}
    <label className="check"><input type="checkbox" checked={settings.autoEradication} onChange={e=>onChange({...settings,autoEradication:e.target.checked})}/>Automatically mark cured diseases eradicated when no cubes remain</label>
    <div className="section-head"><h3>Starting city panic</h3><span className="pill">{Object.values(settings.initialPanic).filter(n=>n>0).length} nonzero</span></div>
    <label>Maximum panic level<input type="number" min={1} max={99} value={settings.maxPanic} onChange={e=>onChange({...settings,maxPanic:Number(e.target.value)})}/></label>
    <label className="check"><input type="checkbox" checked={settings.autoPanic} onChange={e=>onChange({...settings,autoPanic:e.target.checked})}/>Increase city panic for automatically resolved outbreaks</label>
    <p className="muted">Cities start at zero unless you specify a campaign change below.</p>
    {Object.entries(settings.initialPanic).filter(([,n])=>n>0).map(([id,n])=><div className="board-state-row" key={id}><strong>{cityName(cities,id)} · {n}</strong><button type="button" className="secondary small" onClick={()=>{const initialPanic={...settings.initialPanic};delete initialPanic[id];onChange({...settings,initialPanic});}}>Reset to zero</button></div>)}
    <label>City with starting panic<select value={selected?.id??""} onChange={e=>setCity(e.target.value)}><option value="">Choose city</option>{[...cities].sort((a,b)=>a.name.localeCompare(b.name)).map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
    {selected&&<label>Starting panic in {selected.name}<input type="number" min={0} max={settings.maxPanic} value={settings.initialPanic[selected.id]??0} onChange={e=>{const initialPanic={...settings.initialPanic};const n=Number(e.target.value);if(n===0)delete initialPanic[selected.id];else initialPanic[selected.id]=n;onChange({...settings,initialPanic});}}/></label>}
  </div>;
}
export function PlayerLocations({g,act,compact=false}:{g:E.Game;act:Action;compact?:boolean}) {
  const [player,setPlayer]=useState<number|null>(null);
  const [destination,setDestination]=useState("");
  if(!g.boardState)return null;
  return <div className="board-state-editor">
    <h3>Player locations</h3>
    <div className="board-pawn-list">
      {g.config.players.map((name,i)=><button key={i} type="button" className="secondary board-pawn" aria-pressed={player===i} onClick={()=>{setPlayer(player===i?null:i);setDestination(g.boardState!.locations[i]??"");}}>
        <strong>{name}</strong><span>{cityName(g.config.cities,g.boardState!.locations[i])}</span>
        {!compact&&E.getCharacterAssignments(g)[i]&&<small>{E.getCharacterAssignments(g)[i]}</small>}
      </button>)}
    </div>
    {player!==null&&<>
      <BuildingCityPicker label={"Location for "+g.config.players[player]} cities={g.config.cities} value={destination} onChange={setDestination}/>
      <div className="actions">
        <button type="button" className="primary" disabled={!destination||destination===g.boardState.locations[player]} onClick={()=>{act((g.ready?"Record movement: ":"Set starting location: ")+g.config.players[player]+" → "+cityName(g.config.cities,destination),next=>R.setPlayerLocation(next,player,destination));setPlayer(null);}}>{g.ready?"Record movement":"Set starting location"}</button>
        <button type="button" className="secondary" onClick={()=>setPlayer(null)}>Cancel</button>
        <button type="button" className="secondary" disabled={g.boardState.locations[player]===null} onClick={()=>{act("Clear recorded location: "+g.config.players[player],next=>R.setPlayerLocation(next,player,null));setPlayer(null);}}>Mark unknown</button>
      </div>
      {g.ready&&<p className="muted">Records the physical movement only; resolve movement costs and character restrictions separately.</p>}
    </>}
  </div>;
}
export function DiseaseSummary({g}:{g:E.Game}) {
  if(!g.boardState)return null;
  return <div className="chips" aria-label="Disease markers">{E.COLORS.map(color=><span key={color}><span className={"dot "+color.toLowerCase()}/>{color}: {stateLabel(g.boardState!.diseases[color])}</span>)}</div>;
}
export function StartingBoardState({g}:{g:E.Game}) {
  if(!g.boardState)return null;
  const overrides=g.config.cities.filter(c=>(g.boardState!.panic[c.id]??0)>0);
  const unknown=Object.values(g.boardState.panic).filter(n=>n===null).length;
  return <div className="board-state-editor">
    <h3>Disease markers</h3>
    <DiseaseSummary g={g}/>
    <h3>City panic</h3>
    <p>{overrides.length?overrides.map(c=>c.name+" · "+g.boardState!.panic[c.id]).join(", "):"No recorded nonzero panic levels."}{unknown? " "+unknown+" cities not recorded.":" All other cities are at zero."}</p>
    <p className="muted">Match the physical disease markers and city panic levels. Adjust in Board &amp; players if necessary.</p>
  </div>;
}
export function CityStateSummary({g,city}:{g:E.Game;city:string}) {
  if(!g.boardState)return null;
  const pawns=g.config.players.filter((_,i)=>g.boardState!.locations[i]===city);
  const panic=g.boardState.panic[city];
  return <div className="chips"><span>Panic: {panic===null?"Unknown":panic+" / "+g.config.boardSettings!.maxPanic}</span><span>{pawns.length?pawns.join(", "):"No recorded pawns"}</span></div>;
}
export function CityPanicEditor({g,city,act}:{g:E.Game;city:E.City;act:Action}) {
  if(!g.boardState)return null;
  const level=g.boardState.panic[city.id],max=g.config.boardSettings!.maxPanic;
  return <div className="selectable board-state-choices" role="group" aria-label={"Panic level in "+city.name}>
    {Array.from({length:max+1},(_,n)=>n).map(n=><button key={n} type="button" aria-pressed={level===n} onClick={()=>act(city.name+" panic: "+n,next=>R.setPanic(next,city.id,n))}>{n}</button>)}
    <button type="button" aria-pressed={level===null} onClick={()=>act(city.name+" panic unknown",next=>R.setPanic(next,city.id,null))}>Unknown</button>
  </div>;
}
export function BoardStatePanel({g,act}:{g:E.Game;act:Action}) {
  const [query,setQuery]=useState("");
  const [cityId,setCityId]=useState("");
  const [nonzero,setNonzero]=useState(false);
  if(!g.boardState)return <section className="panel"><h2>Board state</h2><p>This save predates board state tracking. Record the current locations, disease markers and panic from the physical board; no starting values will be assumed.</p><button className="primary" onClick={()=>act("Enable observed board state",R.enableBoardTracking)}>Enable board state tracking</button></section>;
  const b=g.boardState,s=g.config.boardSettings!;
  const cities=[...g.config.cities].sort((a,b)=>a.name.localeCompare(b.name)).filter(c=>c.name.toLowerCase().includes(query.toLowerCase())&&(!nonzero||(b.panic[c.id]??0)>0));
  const city=g.config.cities.find(c=>c.id===cityId);
  const unknown=Object.values(b.panic).filter(n=>n===null).length;
  return <div className="board-state-grid">
    <section className="panel">
      <PlayerLocations g={g} act={act}/>
      <div className="board-state-editor">
        <h2>Disease state</h2>
        {E.COLORS.map(color=><div key={color}><DiseaseChoices color={color} value={b.diseases[color]} unknown eradicationDisabled={B.usedCubes(g,color)>0} onChange={state=>act(color+" disease: "+stateLabel(state),next=>R.setDiseaseState(next,color,state))}/>{g.cubes&&<p className="muted board-cube-total">{B.usedCubes(g,color)} cubes on board · {B.remainingCubes(g,color)} in supply</p>}</div>)}
        <p className="muted">{s.autoEradication?"Cured diseases are automatically eradicated when the tracked board is reconciled and no cubes remain. ":""}Eradicated diseases receive no new automatic cube placements.</p>
      </div>
    </section>
    <section className="panel">
      <div className="section-head"><h2>City panic</h2><span className="pill">{Object.values(b.panic).filter(n=>(n??0)>0).length} affected</span></div>
      <p className="muted">Maximum {s.maxPanic}. {s.autoPanic?"Automatically resolved outbreaks increase panic in each outbreak city.":"Record panic changes manually."} Match physical stickers and resolve any additional city effects separately.</p>
      {unknown>0&&<div className="notice">{unknown} cities have unknown panic. <button className="secondary small" onClick={()=>{if(confirm("Confirm all unrecorded cities have zero panic on your physical board?"))act("Record zero panic for unknown cities",R.fillUnknownPanic);}}>Set unrecorded cities to zero</button></div>}
      <label>Find city<input type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search city"/></label>
      <label className="check"><input type="checkbox" checked={nonzero} onChange={e=>setNonzero(e.target.checked)}/>Only cities with panic</label>
      {city&&<div className="board-panic-controls">
        <strong>{city.name}</strong><CityStateSummary g={g} city={city.id}/>
        <CityPanicEditor g={g} city={city} act={act}/>
      </div>}
      <div className="board-panic-list" role="group" aria-label="Cities and panic levels">
        {cities.map(c=><button className="secondary" key={c.id} type="button" aria-pressed={c.id===cityId} onClick={()=>setCityId(c.id)}><span><span className={"dot "+c.color.toLowerCase()}/>{c.name}</span><strong className={(b.panic[c.id]??0)>0?"danger-text":""}>{b.panic[c.id]??"?"}</strong></button>)}
        {!cities.length&&<p className="muted">No matching cities.</p>}
      </div>
    </section>
  </div>;
}
