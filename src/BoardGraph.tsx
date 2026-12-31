import React,{useEffect,useMemo,useRef,useState} from "react";
import * as E from "./engine";
import * as B from "./cubes";
import {boardGraphLayout,graphEdges,graphLeaders,NODE_WIDTH,NODE_HEIGHT,MAP_WIDTH,MAP_HEIGHT} from "./boardGraphLayout";
import {polylinePath} from "./graphLabelGeometry";
import {neighbors} from "./connections";
import {WORLD_OUTLINE_PATHS,WORLD_OUTLINE_SOURCE} from "./worldOutline";

type Props={g:E.Game;selected?:string;visible:ReadonlySet<string>;onSelect:(id:string)=>void;onInspect:()=>void};
export function BoardGraph({g,selected,visible,onSelect,onInspect}:Props){
  const layout=useMemo(()=>boardGraphLayout(g.config.cities,g.config.connections),[g.config.cities,g.config.connections]);
  const edges=useMemo(()=>graphEdges(layout,g.config.connections),[layout,g.config.connections]);
  const leaders=useMemo(()=>graphLeaders(layout),[layout]);
  const viewport=useRef<HTMLDivElement>(null);
  const [width,setWidth]=useState(1200);
  const viewportHeight=()=>typeof window==="undefined"?650:window.innerHeight*(window.innerWidth<=650?.58:.7);
  const [heightLimit,setHeightLimit]=useState(viewportHeight);
  const [customZoom,setCustomZoom]=useState<number|null>(null);
  const fit=Math.min(1,width/layout.width,heightLimit/layout.height);
  const zoom=customZoom??fit;
  const [onlyNeighbors,setOnlyNeighbors]=useState(false);
  const [showMap,setShowMap]=useState(true);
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
    const anchor=selected?layout.anchors.get(selected):undefined;
    const center=anchor?{x:(point.x+anchor.x)/2,y:(point.y+anchor.y)/2}:point;
    requestAnimationFrame(()=>{el.scrollLeft=center.x*next-el.clientWidth/2;el.scrollTop=center.y*next-el.clientHeight/2;});
  }
  const visibleEdge=(from:string,to:string)=>visible.has(from)&&visible.has(to);
  const dimCity=(id:string)=>id!==selected&&(onlyNeighbors?!adjacent.has(id):!visible.has(id));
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
        <button type="button" className="secondary small graph-focus" aria-pressed={onlyNeighbors} disabled={!selectedCity} onClick={()=>setOnlyNeighbors(x=>!x)}>Focus connections</button>
      </div>
    </div>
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
              const incident=edge.from===selected||edge.to===selected;
              const dimmed=onlyNeighbors&&!incident||!onlyNeighbors&&!incident&&!visibleEdge(edge.from,edge.to);
              return <g key={edge.id} className={dimmed?"graph-route dimmed":"graph-route"}>
                <path data-from={edge.from} data-to={edge.to} d={edge.path} className={["graph-edge",incident?"incident":"",edge.long?"long":"",dimmed?"dimmed":""].join(" ")}/>
                {edge.wrap?.ends.map((end,i)=><g key={i} className={"graph-wrap-terminal"+(incident?" incident":"")} transform={`translate(${end.x} ${end.y})`}><circle r="16"/><text dy=".35em">{edge.wrap!.label}</text></g>)}
              </g>;
            })}
            {/* Callouts are annotations, not new route endpoints. Draw all
                leaders first, then the real city markers above the network. */}
            {g.config.cities.map(city=>{
              const leader=leaders.get(city.id);
              if(!leader)return null;
              return <path key={city.id} className={["graph-leader",city.id===selected?"incident":"",dimCity(city.id)?"dimmed":""].join(" ")} d={polylinePath(leader)}/>;
            })}
            {g.config.cities.map(city=>{
              const anchor=layout.anchors.get(city.id);
              if(!anchor)return null;
              return <circle key={city.id} data-city-anchor={city.id} className={["graph-anchor",city.color.toLowerCase(),city.id===selected?"selected":"",dimCity(city.id)?"dimmed":""].join(" ")} cx={anchor.x} cy={anchor.y} r={city.id===selected?9:7} onClick={()=>onSelect(city.id)}><title>{city.name}</title></circle>;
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
            const cubeText=g.cubes?counts.filter(c=>c.count).map(c=>c.count+" "+c.color.toLowerCase()+" cube"+(c.count===1?"":"s")).join(", ")||"0 cubes":"Cubes untracked";
            const aria=[city.name,cubeText,g.boardState?"Panic "+(panic??"unknown"):"Panic untracked",g.buildings?buildingCount+" building"+(buildingCount===1?"":"s"):"Buildings untracked",players.length?players.map(p=>p.name).join(", "):g.boardState?"No players":"Players untracked"].join(", ");
            return <button key={city.id} type="button" className={["graph-city",city.color.toLowerCase(),active?"selected":"",neighbor?"neighbor":"",dim?"dimmed":""].join(" ")} style={{left:point.x-NODE_WIDTH/2,top:point.y-NODE_HEIGHT/2,width:NODE_WIDTH,height:NODE_HEIGHT}} aria-label={"Map: "+aria} aria-pressed={active} title={aria} onClick={()=>onSelect(city.id)}>
              <span className="graph-city-cubes">{g.cubes&&counts.filter(c=>c.count>0).map(c=><span className={"graph-cube "+c.color.toLowerCase()} key={c.color}><i/>{c.count}</span>)}</span>
              <span className={"graph-city-title"+(city.name.length>9?" long-name":"")+(city.name.split(/\s+/).some(word=>word.length>11)?" single-long-word":"")+(layout.anchors.has(city.id)?" geographic-name":"")}>{city.name}</span>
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
      <div className="board-graph-legend"><span><i className="graph-legend-link"/> Connection</span><span><i className="graph-legend-link leader"/> City label</span><span><i className="graph-legend-link long"/> Matching letters connect opposite edges</span><span><i className="graph-legend-cube"/> Cube count</span><span>▥ Building</span><span>P = Panic</span>{g.config.players.map((name,i)=><span key={i}><i className={"graph-pawn pawn-"+i}>{i+1}</i>{name}</span>)}</div>
      <small className="muted">Empty cube counts and zero panic are hidden. {(!g.cubes||!g.boardState||!g.buildings)&&"Some board data is not tracked in this game; inspect a city for details."}</small>
      {selectedCity&&<div className="board-graph-neighbors"><strong>{selectedCity.name}</strong><button type="button" className="secondary small" onClick={onInspect}>Inspect city</button><span>{adjacent.size?adjacent.size+" connected cities:":"No recorded connections."}</span>{[...adjacent].map(id=>{const city=g.config.cities.find(c=>c.id===id);return city&&<button className="secondary small" type="button" key={id} onClick={()=>onSelect(id)}>{city.name}</button>;})}</div>}
      <small className="muted">City and connection reference: <a href="https://commons.wikimedia.org/wiki/File:Pandemic_game_graph.svg" target="_blank" rel="noreferrer">Cmglee, Wikimedia Commons</a> · <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noreferrer">CC BY-SA 4.0</a>. Independent geographic layout. {layout.hasGeography&&<>Map outline: <a href={WORLD_OUTLINE_SOURCE} target="_blank" rel="noreferrer">Natural Earth</a> (public domain), equirectangular projection. City labels are offset from their geographic markers.</>}</small>
    </div>
  </section>;
}
