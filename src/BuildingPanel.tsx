import React, {useState} from "react";
import type { City, Game } from "./engine";
import * as H from "./buildings";

type Action = (label:string, action:(g:Game)=>void)=>void;
const nameKey = (name:string) => name.normalize("NFD").replace(/\p{Diacritic}/gu,"").toLowerCase();
const cityName = (cities:readonly City[], id:string) => cities.find(c=>c.id===id)?.name ?? "Removed city";
const sorted = (cities:readonly City[]) => [...cities].sort((a,b)=>a.name.localeCompare(b.name));

function StartingPlacementEditor({type,placements,cities,onChange,observed}:{
  type:H.BuildingType; placements:H.BuildingPlacement[]; cities:readonly City[];
  onChange:(placements:H.BuildingPlacement[])=>void; observed?:boolean;
}) {
  const [city,setCity]=useState("");
  const total=placements.reduce((n,p)=>n+p.count,0);
  const choices=sorted(cities).filter(c=>!placements.some(p=>p.city===c.id));
  const valid=choices.some(c=>c.id===city) && total<type.supply && type.cityLimit>0;
  return <>
    <div className="section-head">
      <h3>{observed?"Current placements":"Starting placements"}</h3>
      <span className="pill">{total} / {type.supply}</span>
    </div>
    {placements.length===0&&<p className="muted">No {observed?"current":"starting"} placements.</p>}
    {placements.map(p=><div className="building-setting-placement" key={p.city}>
      <strong>{cityName(cities,p.city)}</strong>
      <label className="building-quantity">Count
        <input aria-label={type.name+" count in "+cityName(cities,p.city)} type="number" min={1} max={type.cityLimit} value={p.count} onChange={e=>onChange(placements.map(item=>item.city===p.city?{...item,count:Number(e.target.value)}:item))}/>
      </label>
      <button type="button" className="secondary small" aria-label={"Remove "+type.name+" placement in "+cityName(cities,p.city)} onClick={()=>onChange(placements.filter(item=>item.city!==p.city))}>Remove</button>
    </div>)}
    <div className="building-add-placement">
      <label>{observed?"Select observed city":"Select starting city"}
        <select aria-label={type.name+" "+(observed?"observed":"starting")+" city"} value={city} onChange={e=>setCity(e.target.value)}>
          <option value="">Choose city</option>
          {choices.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </label>
      <button type="button" className="secondary" disabled={!valid} onClick={()=>{onChange([...placements,{type:type.id,city,count:1}]);setCity("");}}>Add placement</button>
    </div>
    {(total>type.supply||placements.some(p=>p.count<1||p.count>type.cityLimit||!Number.isInteger(p.count)))&&<p className="danger-text">Adjust the placements to fit the pool and per-city limit.</p>}
  </>;
}

export function BuildingSettingsEditor({settings,cities,onChange,observed=false}:{
  settings:H.BuildingSettings; cities:readonly City[]; onChange:(settings:H.BuildingSettings)=>void; observed?:boolean;
}) {
  const [newName,setNewName]=useState("");
  const updateType=(id:string,change:Partial<H.BuildingType>)=>onChange({...settings,types:settings.types.map(t=>t.id===id?{...t,...change}:t)});
  const newTypeName=newName.trim();
  return <div className="building-settings">
    {settings.types.map(type=><section className="building-type-setting" key={type.id}>
      <div className="section-head"><h3>{type.name||"Building type"}</h3>
        <button type="button" className="secondary small" aria-label={"Remove building type "+type.name} onClick={()=>onChange({types:settings.types.filter(t=>t.id!==type.id),initial:settings.initial.filter(p=>p.type!==type.id)})}>Remove type</button>
      </div>
      <div className="building-type-fields">
        <label>Building type name<input value={type.name} aria-label={type.name+" type name"} required onChange={e=>updateType(type.id,{name:e.target.value})}/></label>
        <label>Total supply<input type="number" min={0} max={999} aria-label={type.name+" supply"} value={type.supply} onChange={e=>updateType(type.id,{supply:Number(e.target.value)})}/></label>
        <label>Max per city<input type="number" min={1} max={999} aria-label={type.name+" city limit"} value={type.cityLimit} onChange={e=>updateType(type.id,{cityLimit:Number(e.target.value)})}/></label>
      </div>
      <StartingPlacementEditor type={type} placements={settings.initial.filter(p=>p.type===type.id)} cities={cities} observed={observed} onChange={initial=>onChange({...settings,initial:[...settings.initial.filter(p=>p.type!==type.id),...initial]})}/>
    </section>)}
    {settings.types.length===0&&<p className="muted">No building types configured.</p>}
    <div className="building-add-placement">
      <label>New building type<input value={newName} onChange={e=>setNewName(e.target.value)} placeholder="Name from your revealed instructions"/></label>
      <button type="button" className="secondary" disabled={!newTypeName||settings.types.some(t=>nameKey(t.name.trim())===nameKey(newTypeName))} onClick={()=>{
        const id=nameKey(newTypeName)==="research station"&&!settings.types.some(t=>t.id===H.RESEARCH_STATION)?H.RESEARCH_STATION:"building-"+crypto.randomUUID();
        onChange({...settings,types:[...settings.types,{id,name:newTypeName,supply:1,cityLimit:1}]});setNewName("");
      }}>Add building type</button>
    </div>
  </div>;
}

export function BuildingPool({g}:{g:Game}) {
  if(!g.buildings||!g.config.buildingSettings)return null;
  return <div className="building-pool" aria-label="Building inventory">
    {g.config.buildingSettings.types.map(type=>{
      const built=H.builtCount(g,type.id),available=H.availableCount(g,type.id);
      return <div className="building-pool-item" key={type.id}>
        <span className="building-mark" aria-hidden="true">▥</span>
        <div className="building-pool-name"><strong>{type.name}</strong><small>{built} constructed · {type.supply} total</small></div>
        <div className="building-pool-remaining"><strong>{available} / {type.supply}</strong><small>available</small></div>
        <div className="building-meter" aria-hidden="true"><span style={{width:(type.supply?100*built/type.supply:0)+"%"}}/></div>
      </div>;
    })}
    {!g.config.buildingSettings.types.length&&<p className="muted">No building types configured for this game.</p>}
  </div>;
}
export function CityBuildings({g,city}:{g:Game;city:string}) {
  const atCity=g.buildings?.placements.filter(p=>p.city===city)??[];
  if(!g.buildings)return null;
  return <div className="city-buildings-line" aria-label="Buildings in selected city">
    {atCity.length?atCity.map(p=><span className="building-tag" key={p.type}>{g.config.buildingSettings?.types.find(t=>t.id===p.type)?.name} × {p.count}</span>):<span className="muted">No buildings recorded</span>}
  </div>;
}
function PlacementList({g}:{g:Game}) {
  const rows=sorted(g.config.cities).filter(c=>g.buildings?.placements.some(p=>p.city===c.id));
  return <div className="building-placements">
    {rows.length?rows.map(city=><div className="building-city-row" key={city.id}>
      <strong><span className={"dot "+city.color.toLowerCase()}/>{city.name}</strong>
      <CityBuildings g={g} city={city.id}/>
    </div>):<p className="muted">No constructed buildings recorded.</p>}
  </div>;
}
export function StartingBuildings({g}:{g:Game}) {
  if(!g.buildings)return <div className="notice">Building tracking was not initialized for this save. Record actual placements in Board → Cities if desired.</div>;
  return <div className="starting-buildings">
    <h3>Starting buildings</h3>
    <PlacementList g={g}/>
    <BuildingPool g={g}/>
    <p className="muted">Match these placements on the physical board. Use Board → Cities to adjust the starting locations for this game if necessary.</p>
  </div>;
}
/** Searchable, visible city choices rather than a long action dropdown. */
export function BuildingCityPicker({label,cities,value,onChange}:{label:string;cities:readonly City[];value:string;onChange:(id:string)=>void}) {
  const [query,setQuery]=useState("");
  const visible=sorted(cities).filter(c=>nameKey(c.name).includes(nameKey(query.trim())));
  return <div className="building-city-picker">
    <label>{label}<input type="search" aria-label={"Search "+label.toLowerCase()} value={query} placeholder="Search city names" onChange={e=>setQuery(e.target.value)}/></label>
    {value&&<p className="muted building-selection">Selected: <strong>{cityName(cities,value)}</strong></p>}
    <div className="inline-city-options building-city-options" role="group" aria-label={label}>
      {visible.map(c=><button key={c.id} type="button" aria-pressed={c.id===value} onClick={()=>onChange(c.id)}><span className={"dot "+c.color.toLowerCase()}/>{c.name}</button>)}
      {!visible.length&&<p className="muted">No eligible cities match.</p>}
    </div>
  </div>;
}
export function LegacyBuildingEditor({g,act,reference}:{g:Game;act:Action;reference?:{cities:City[];buildingSettings?:H.BuildingSettings}}) {
  const configured=reference?.buildingSettings;
  const [settings,setSettings]=useState<H.BuildingSettings>(()=>({types:structuredClone(configured?.types??H.defaultBuildingSettings(g.config.cities).types),initial:[]}));
  const [error,setError]=useState("");
  const [confirmed,setConfirmed]=useState(false);
  const useStarting=()=>{
    const source=configured??H.defaultBuildingSettings(g.config.cities);
    const initial=source.initial.flatMap(p=>{
      const ref=reference?.cities.find(c=>c.id===p.city)??g.config.cities.find(c=>c.id===p.city);
      const city=g.config.cities.find(c=>ref&&nameKey(c.name)===nameKey(ref.name));
      return city?[{...p,city:city.id}]:[];
    });
    setSettings({types:structuredClone(source.types),initial});setConfirmed(false);
  };
  return <section className="panel">
    <h2>Enable building tracking</h2>
    <p className="muted">This saved game predates building tracking. Record the complete current physical inventory before enabling it. No locations are assumed.</p>
    {!g.ready&&<button type="button" className="secondary" onClick={useStarting}>Use configured starting placements</button>}
    <BuildingSettingsEditor settings={settings} cities={g.config.cities} onChange={s=>{setSettings(s);setConfirmed(false);}} observed/>
    <label className="check"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>The recorded locations match the physical board.</label>
    {error&&<p className="error" role="alert">{error}</p>}
    <button type="button" className="primary" disabled={!confirmed} onClick={()=>{
      try {
        H.validateBuildingSettings(settings,g.config.cities);
        act("Initialize building inventory from physical observations",next=>H.enableBuildingTracking(next,{types:settings.types,initial:g.ready?[]:settings.initial},settings.initial));
        setError("");
      } catch(e){setError((e as Error).message);}
    }}>Enable building tracking</button>
  </section>;
}

function CityBuildingRow({g,act,city,type}:{g:Game;act:Action;city:City;type:H.BuildingType}) {
  const [relocating,setRelocating]=useState(false);
  const [source,setSource]=useState("");
  const count=H.buildingCount(g,type.id,city.id);
  const available=H.availableCount(g,type.id);
  const canReceive=H.canReceiveBuilding(g,type.id,city.id);
  const origins=g.config.cities.filter(c=>H.buildingOrigins(g,type.id,city.id).includes(c.id));
  const canRelocate=canReceive&&origins.length>0;
  const showRelocate=canRelocate&&(relocating||available===0);
  const sourceValid=origins.some(c=>c.id===source);
  return <div className="city-building-row">
    <div className="section-head"><strong>{type.name}</strong><span className="pill">{count} here</span></div>
    <div className="city-building-actions">
      <button className="secondary small" disabled={!count} onClick={()=>act("Remove "+type.name+" in "+city.name,next=>H.removeBuilding(next,type.id,city.id))}>Remove building</button>
      {available>0&&<button className="secondary small" disabled={!canReceive} onClick={()=>act("Construct "+type.name+" in "+city.name,next=>H.constructBuilding(next,type.id,city.id))}>Construct building</button>}
      {available>0&&canRelocate&&<button className="secondary small" aria-expanded={relocating} onClick={()=>{setRelocating(!relocating);setSource("");}}>{relocating?"Cancel relocation":"Move from another city"}</button>}
    </div>
    {available===0&&canReceive&&<p className="muted">{origins.length?"The pool is empty. Relocate an existing building.":"No building available to place."}</p>}
    {showRelocate&&<>
      <BuildingCityPicker label="Relocate from city" cities={origins} value={source} onChange={setSource}/>
      <button className="primary small" disabled={!sourceValid} onClick={()=>{
        act("Relocate "+type.name+" from "+cityName(g.config.cities,source)+" to "+city.name,next=>H.relocateBuilding(next,type.id,source,city.id));
        setRelocating(false);setSource("");
      }}>Relocate building</button>
    </>}
  </div>;
}
export function CityBuildingControls({g,city,act}:{g:Game;city:City;act:Action}) {
  if(!g.buildings)return <p className="muted">Building tracking is not initialized.</p>;
  const types=g.config.buildingSettings?.types??[];
  return <div className="city-building-controls">{types.map(type=><CityBuildingRow key={city.id+":"+type.id} g={g} city={city} type={type} act={act}/>)}{!types.length&&<p className="muted">No building types configured.</p>}</div>;
}
