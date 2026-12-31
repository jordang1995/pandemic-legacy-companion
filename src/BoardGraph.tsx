import React,{useEffect,useMemo,useRef,useState} from "react";
import * as E from "./engine";
import * as B from "./cubes";
import * as M from "./movement";
import * as T from "./actions";
import {JourneyPicker,LastActionReceipt} from "./MovementPanel";
import {boardGraphLayout,graphEdges,NODE_WIDTH,NODE_HEIGHT,MAP_WIDTH,MAP_HEIGHT} from "./boardGraphLayout";
import {neighbors} from "./connections";
import {WORLD_OUTLINE_PATHS,WORLD_OUTLINE_SOURCE} from "./worldOutline";

type Props={g:E.Game;selected?:string;visible:ReadonlySet<string>;onSelect:(id:string)=>void;onInspect:()=>void;act:(label:string,fn:(g:E.Game)=>void)=>void|boolean;interruptJourney?:(g:E.Game)=>boolean;travelDisabled?:boolean};
export function BoardGraph({g,selected,visible,onSelect,onInspect,act,interruptJourney,travelDisabled}:Props){
  const layout=useMemo(()=>boardGraphLayout(g.config.cities),[g.config.cities]);
  const edges=useMemo(()=>graphEdges(layout,g.config.connections),[layout,g.config.connections]);
  const viewport=useRef<HTMLDivElement>(null);
  const [width,setWidth]=useState(1200);
  const viewportHeight=()=>typeof window==="undefined"?650:window.innerHeight*(window.innerWidth<=650?.58:.7);
  const [heightLimit,setHeightLimit]=useState(viewportHeight);
  const [customZoom,setCustomZoom]=useState<number|null>(null);
  const fit=Math.min(1,width/layout.width,heightLimit/layout.height);
  const zoom=customZoom??fit;
  const [onlyNeighbors,setOnlyNeighbors]=useState(false);
  const [showMap,setShowMap]=useState(true);
  const [mode,setMode]=useState<"travel"|"inspect">("travel");
  const [chosenPawn,setChosenPawn]=useState<number|null>(null);
  const [travelCity,setTravelCity]=useState<string|null>(null);
  const [permission,setPermission]=useState(false);
  const actor=g.guide?.player??0;
  const movable=M.movablePlayers(g);
  const pawn=chosenPawn!==null&&movable.includes(chosenPawn)?chosenPawn:actor;
  const origin=g.boardState?.locations[pawn];
  const remaining=T.actionSummary(g)?.remaining??0;
  const actionPhase=!!(g.ready&&g.boardState&&g.guide?.phase==="actions"&&!g.guide.paused);
  const travelAvailable=actionPhase&&!travelDisabled&&T.canRecordActions(g)&&remaining>0;
  const travelActive=travelAvailable&&mode==="travel";
  const travelSearch=useMemo(()=>travelActive?M.mapTravelOptions(g,pawn):{destinations:new Map<string,M.Journey[]>(),limited:false},[g,pawn,travelActive]);
  const reachable=travelSearch.destinations;
  const picked=travelCity?reachable.get(travelCity):undefined;
  useEffect(()=>{setChosenPawn(null);setTravelCity(null);setPermission(false);},[g.guide?.number,g.guide?.player]);
  const selectCity=(id:string)=>{
    onSelect(id);
    if(travelActive&&reachable.has(id)){setPermission(false);setTravelCity(id);}
  };
  const closeTravel=()=>{setTravelCity(null);setPermission(false);};
  const confirmTravel=(route:M.Journey)=>{
    let arrived:string|undefined;
    const success=act("Travel toward "+(g.config.cities.find(c=>c.id===route.to)?.name??route.to)+": "+g.config.players[route.player],
      next=>{M.applyJourney(next,route.steps,permission,interruptJourney);arrived=next.boardState?.locations[route.player]??undefined;});
    if(success!==false){if(arrived)onSelect(arrived);closeTravel();}
  };
  const [dragging,setDragging]=useState(false);
  const drag=useRef<{id:number;x:number;y:number;left:number;top:number}|null>(null);
  const adjacent=new Set(selected?neighbors(g.config.connections,selected):[]);
  const selectedCity=g.config.cities.find(c=>c.id===selected);
  useEffect(()=>{
    const el=viewport.current;
    if(!el)return;
    const update=()=>{if(el.clientWidth>0)setWidth(el.clientWidth);setHeightLimit(viewportHeight());};
    update();
    window.addEventListener("resize",update);
    if(typeof ResizeObserver==="undefined")return()=>window.removeEventListener("resize",update);
    const observer=new ResizeObserver(update);observer.observe(el);return()=>{observer.disconnect();window.removeEventListener("resize",update);};
  },[]);
  const changeZoom=(next:number)=>{
    const el=viewport.current,newZoom=Math.min(1.6,Math.max(.25,next));
    if(el){const x=(el.scrollLeft+el.clientWidth/2)/zoom,y=(el.scrollTop+el.clientHeight/2)/zoom;
      setCustomZoom(newZoom);
      requestAnimationFrame(()=>{if(viewport.current){viewport.current.scrollLeft=x*newZoom-el.clientWidth/2;viewport.current.scrollTop=y*newZoom-el.clientHeight/2;}});
    }else setCustomZoom(newZoom);
  };
  function centerSelected(){
    const point=selected&&layout.points.get(selected),el=viewport.current;
    if(!point||!el)return;
    const next=Math.max(1,zoom);
    setCustomZoom(next);
    const center=point;
    requestAnimationFrame(()=>{el.scrollLeft=center.x*next-el.clientWidth/2;el.scrollTop=center.y*next-el.clientHeight/2;});
  }
  const visibleEdge=(from:string,to:string)=>visible.has(from)&&visible.has(to);
  const dimCity=(id:string)=>id!==selected&&(travelActive?(!reachable.has(id)&&id!==origin||!visible.has(id)):onlyNeighbors?!adjacent.has(id):!visible.has(id));
  return <section className="board-graph" aria-label="Interactive city graph">
    <div className="board-graph-toolbar">
      <div className="board-graph-info"><strong>City network</strong><span>{layout.points.size} cities · {edges.length} connections</span></div>
      <div className="board-graph-controls" role="group" aria-label="Graph controls">
        <button type="button" className="secondary small" aria-label="Zoom out graph" disabled={zoom<=.25} onClick={()=>changeZoom(zoom/1.25)}>−</button>
        <span className="graph-zoom-value">{Math.round(zoom*100)}%</span>
        <button type="button" className="secondary small" aria-label="Zoom in graph" disabled={zoom>=1.6} onClick={()=>changeZoom(zoom*1.25)}>+</button>
        <button type="button" className="secondary small" onClick={()=>{setCustomZoom(null);if(viewport.current){viewport.current.scrollLeft=0;viewport.current.scrollTop=0;}}}>Fit board</button>
        <button type="button" className="secondary small" disabled={!selectedCity} onClick={centerSelected}>Center city</button>
        {layout.hasGeography&&<button type="button" className="secondary small graph-focus" aria-pressed={showMap} onClick={()=>setShowMap(x=>!x)}>Map outline</button>}
        <button type="button" className="secondary small graph-focus" aria-pressed={!travelActive&&onlyNeighbors} disabled={!selectedCity||travelActive} onClick={()=>setOnlyNeighbors(x=>!x)}>Focus connections</button>
      </div>
    </div>
    {actionPhase&&<div className="graph-travel-toolbar">
      <div className="selectable" role="group" aria-label="Map interaction">
        <button type="button" aria-pressed={travelActive} disabled={!travelAvailable} onClick={()=>{setMode("travel");closeTravel();}}>Travel</button>
        <button type="button" aria-pressed={!travelActive} onClick={()=>{setMode("inspect");closeTravel();}}>Inspect</button>
      </div>
      {travelActive&&<><div className="graph-travel-info"><strong>{g.config.players[pawn]} · {remaining} {remaining===1?"action":"actions"} left</strong><span>{origin?reachable.size+" reachable cities"+(travelSearch.limited?" · search limited":""):"Record the pawn’s location first"}{origin&&reachable.size>0&&" · Select a highlighted city"}</span></div>
        {movable.length>1&&<div className="selectable" role="group" aria-label="Map pawn to move">{movable.map(i=><button type="button" key={i} aria-pressed={pawn===i} onClick={()=>{setChosenPawn(i);closeTravel();}}>{g.config.players[i]}</button>)}</div>}
      </>}
      {!travelAvailable&&<span className="muted">{remaining===0?"No recorded actions remaining.":"Travel unavailable during this phase."}</span>}
    </div>}
    {!g.config.connections?.length&&<p className="notice">No city connections are recorded. Cities remain visible without routes.</p>}
    <div ref={viewport} className={"board-graph-viewport"+(dragging?" dragging":"")} aria-label="Scrollable city network"
      onPointerDown={e=>{if(e.pointerType==="touch"||e.button!==0||(e.target as HTMLElement).closest?.("button,[data-city-anchor]"))return;const el=e.currentTarget;drag.current={id:e.pointerId,x:e.clientX,y:e.clientY,left:el.scrollLeft,top:el.scrollTop};el.setPointerCapture?.(e.pointerId);setDragging(true);}}
      onPointerMove={e=>{const d=drag.current;if(d&&d.id===e.pointerId){e.currentTarget.scrollLeft=d.left+d.x-e.clientX;e.currentTarget.scrollTop=d.top+d.y-e.clientY;}}}
      onPointerUp={()=>{drag.current=null;setDragging(false);}} onPointerCancel={()=>{drag.current=null;setDragging(false);}} onLostPointerCapture={()=>{drag.current=null;setDragging(false);}}>
      <div className="board-graph-scaled" style={{width:layout.width*zoom,height:layout.height*zoom}}>
        <div className="board-graph-plane" style={{width:layout.width,height:layout.height,transform:`scale(${zoom})`}}>
          {layout.hasGeography&&showMap&&<svg className="board-graph-world" width={MAP_WIDTH} height={MAP_HEIGHT} viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`} aria-hidden="true">
            <rect className="graph-ocean" width={MAP_WIDTH} height={MAP_HEIGHT}/>
            <g className="graph-land">{WORLD_OUTLINE_PATHS.map((path,i)=><path d={path} key={i}/>)}</g>
          </svg>}
          <svg className="board-graph-edges" aria-hidden="true" width={layout.width} height={layout.height}>
            {edges.map(edge=>{
              const focus=travelActive?origin:selected;
              const incident=edge.from===focus||edge.to===focus;
              const focusing=!travelActive&&onlyNeighbors;
              const dimmed=focusing&&!incident||!focusing&&!incident&&!visibleEdge(edge.from,edge.to);
              return <g key={edge.id} className={dimmed?"graph-route dimmed":"graph-route"}>
                <path data-from={edge.from} data-to={edge.to} d={edge.path} className={["graph-edge",incident?"incident":"",edge.long?"long":"",dimmed?"dimmed":""].join(" ")}/>
                {edge.wrap?.ends.map((end,i)=><g key={i} className={"graph-wrap-terminal"+(incident?" incident":"")} transform={`translate(${end.x} ${end.y})`}><circle r="16"/><text dy=".35em">{edge.wrap!.label}</text></g>)}
              </g>;
            })}
          </svg>
          {g.config.cities.map(city=>{
            const point=layout.points.get(city.id)!;
            const counts=E.COLORS.map(color=>({color,count:B.cubeCount(g,city.id,color)}));
            const players=g.config.players.flatMap((name,i)=>g.boardState?.locations[i]===city.id?[{name,i}]:[]);
            const buildings=g.buildings?.placements.filter(p=>p.city===city.id)??[];
            const buildingCount=buildings.reduce((sum,p)=>sum+p.count,0);
            const panic=g.boardState?.panic[city.id]??null;
            const active=city.id===selected,neighbor=adjacent.has(city.id);
            const dim=dimCity(city.id);
            const travelRoutes=reachable.get(city.id);
            const canReach=travelActive&&!!travelRoutes?.length;
            const travelLabel=travelActive?(city.id===origin?", current pawn location":canReach?", reachable in "+travelRoutes![0].cost+(travelRoutes![0].cost===1?" action":" actions"):", "+(travelSearch.limited?"no route found":"unreachable this turn")):"";
            const cubeText=g.cubes?counts.filter(c=>c.count).map(c=>c.count+" "+c.color.toLowerCase()+" cube"+(c.count===1?"":"s")).join(", ")||"0 cubes":"Cubes untracked";
            const aria=[city.name,cubeText,g.boardState?"Panic "+(panic??"unknown"):"Panic untracked",g.buildings?buildingCount+" building"+(buildingCount===1?"":"s"):"Buildings untracked",players.length?players.map(p=>p.name).join(", "):g.boardState?"No players":"Players untracked"].join(", ");
            return <button key={city.id} type="button" data-city-anchor={layout.longitudeById.has(city.id)?city.id:undefined} className={["graph-city",city.color.toLowerCase(),active?"selected":"",neighbor?"neighbor":"",dim?"dimmed":"",canReach?"travel-reachable":"",travelActive&&city.id===origin?"travel-origin":""].join(" ")} style={{left:point.x-NODE_WIDTH/2,top:point.y-NODE_HEIGHT/2,width:NODE_WIDTH,height:NODE_HEIGHT}} aria-label={"Map: "+aria+travelLabel} aria-pressed={active} aria-haspopup={canReach?"dialog":undefined} title={aria+travelLabel} onClick={()=>selectCity(city.id)}>
              <span className="graph-city-cubes">{g.cubes&&counts.filter(c=>c.count>0).map(c=><span className={"graph-cube "+c.color.toLowerCase()} key={c.color}><i/>{c.count}</span>)}</span>
              <span className={"graph-city-title"+(city.name.length>9?" long-name":"")+(city.name.length>14?" extra-long-name":"")+(city.name.split(/\s+/).some(word=>word.length>11)?" single-long-word":"")+(layout.longitudeById.has(city.id)?" geographic-name":"")}><i aria-hidden="true"/><span>{city.name}</span></span>
              <span className="graph-city-state">
                {g.boardState&&(panic===null||panic>0)&&<span className={"graph-panic"+(panic!==null&&panic>0?" alert":"")} title={"Panic "+(panic??"unknown")}>P{panic??"?"}</span>}
                {!!buildingCount&&<span className="graph-building" title={buildings.map(p=>(g.config.buildingSettings?.types.find(t=>t.id===p.type)?.name??p.type)+" × "+p.count).join(", ")}>▥{buildingCount}</span>}
                {players.map(p=><span key={p.i} className={"graph-pawn pawn-"+p.i+(g.ready&&g.guide?.player===p.i?" active":"")} title={p.name}>{p.i+1}</span>)}
              </span>
            </button>;
          })}
        </div>
      </div>
    </div>
    <div className="board-graph-footer">
      {travelActive&&<div className="board-graph-legend graph-travel-legend"><span><i className="graph-reachable-key"/> Reachable this turn</span><span><i className="graph-origin-key"/> Pawn location</span></div>}
      <div className="board-graph-legend"><span><i className="graph-legend-link"/> Connection</span><span><i className="graph-legend-link long"/> Matching letters connect opposite edges</span><span><i className="graph-legend-cube"/> Cube count</span><span>▥ Building</span><span>P = Panic</span>{g.config.players.map((name,i)=><span key={i}><i className={"graph-pawn pawn-"+i}>{i+1}</i>{name}</span>)}</div>
      <small className="muted">Empty cube counts and zero panic are hidden. {(!g.cubes||!g.boardState||!g.buildings)&&"Some board data is not tracked in this game; inspect a city for details."}</small>
      {selectedCity&&<div className="board-graph-neighbors"><strong>{selectedCity.name}</strong><button type="button" className="secondary small" onClick={onInspect}>Inspect city</button><span>{adjacent.size?adjacent.size+" connected cities:":"No recorded connections."}</span>{[...adjacent].map(id=>{const city=g.config.cities.find(c=>c.id===id);return city&&<button className="secondary small" type="button" key={id} onClick={()=>selectCity(id)}>{city.name}</button>;})}</div>}
      {actionPhase&&<LastActionReceipt g={g}/>}
      <small className="muted">City and connection reference: <a href="https://commons.wikimedia.org/wiki/File:Pandemic_game_graph.svg" target="_blank" rel="noreferrer">Cmglee, Wikimedia Commons</a> · <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noreferrer">CC BY-SA 4.0</a>. Independent geographic layout. {layout.hasGeography&&<>Map outline: <a href={WORLD_OUTLINE_SOURCE} target="_blank" rel="noreferrer">Natural Earth</a> (public domain), equirectangular projection. City positions are schematic, spaced for readability.</>}</small>
    </div>
    {travelActive&&picked?.length&&<JourneyPicker key={pawn+":"+travelCity} g={g} routes={picked} permission={permission} onPermissionChange={pawn!==actor?setPermission:undefined} onClose={closeTravel} onMove={confirmTravel}/>}
  </section>;
}
