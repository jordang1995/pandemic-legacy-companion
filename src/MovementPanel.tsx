import React,{useState} from "react";
import type {Game} from "./engine";
import * as M from "./movement";
import * as T from "./actions";

type Action=(label:string,fn:(g:Game)=>void)=>void;
const name=(g:Game,id:string)=>g.config.cities.find(c=>c.id===id)?.name??id;
const sort=(g:Game,a:string,b:string)=>name(g,a).localeCompare(name(g,b));
const searchKey=(s:string)=>s.normalize("NFD").replace(/\p{Diacritic}/gu,"").toLowerCase();
const costs=(o:M.MovementOption)=>o.cost+" action"+(o.cost===1?"":"s")+" · "+o.cardCount+" card"+(o.cardCount===1?"":"s");
function paymentLabel(g:Game,o:M.MovementOption){
  if(o.cardCount===0)return "";
  if(o.cardCount===o.eligibleCards.length)return "Discard "+o.eligibleCards.map(id=>name(g,id)).join(", ");
  return "Choose "+o.cardCount+" "+g.config.cities.find(c=>c.id===o.to)!.color.toLowerCase()+" card"+(o.cardCount===1?"":"s");
}
export function MovementPanel({g,act}:{g:Game;act:Action}){
  const actor=g.guide!.player;
  const [pawn,setPawn]=useState(actor);
  const player=M.movablePlayers(g).includes(pawn)?pawn:actor;
  const [query,setQuery]=useState("");
  const [permission,setPermission]=useState(false);
  const [selected,setSelected]=useState<M.MovementOption|null>(null);
  const [cards,setCards]=useState<string[]>([]);
  const from=g.boardState?.locations[player];
  const summary=T.actionSummary(g);
  const enabled=T.canRecordActions(g)&&(summary?.remaining??0)>0;
  const options=M.movementOptions(g,player);
  const destinations=new Map<string,M.MovementOption[]>();
  for(const option of options){
    const routes=destinations.get(option.to)??[];
    routes.push(option);destinations.set(option.to,routes);
  }
  const available=[...destinations.keys()].sort((a,b)=>sort(g,a,b));
  const visible=available.filter(id=>searchKey(name(g,id)).includes(searchKey(query.trim())));
  const current=selected&&options.find(o=>o.method===selected.method&&o.to===selected.to&&o.from===selected.from&&o.player===selected.player);
  const currentCards=current?cards.filter(c=>current.eligibleCards.includes(c)):[];
  const canMove=enabled&&(player===actor||permission);
  const reset=()=>{setSelected(null);setCards([]);};
  const move=(o:M.MovementOption,payment:string[])=>{
    act(M.MOVEMENT_LABELS[o.method]+": "+g.config.players[o.player]+" · "+name(g,o.from)+" → "+name(g,o.to),n=>M.applyMovement(n,o,payment,permission));
    reset();setQuery("");setPermission(false);
  };
  const last=g.guide?.lastMovement;
  return <section className="movement-section" aria-label="Legal movement">
    <h3>Move pawn</h3>
    {last&&<div className="movement-receipt" role="status">
      <strong>Last move · {g.config.players[last.player]}: {name(g,last.from)} → {name(g,last.to)}</strong>
      <span>{M.MOVEMENT_LABELS[last.method]}{last.cards.length?" · Discard "+last.cards.map(c=>name(g,c)).join(", "):""}</span>
      {last.removed.map(r=><span key={r.color}>Remove {r.count} {r.color.toLowerCase()} cube{r.count===1?"":"s"} at {name(g,last.to)} ({r.count} → 0).</span>)}
      {last.checkMedic&&<span>Check the physical board for any additional cured-disease cube removals.</span>}
    </div>}
    {!g.boardState?<p className="muted">Enable board state tracking in Board to use legal movement.</p>:<>
      {M.canDirectPawns(g)&&<div className="selectable movement-methods" role="group" aria-label="Pawn to move">{g.config.players.map((n,i)=><button type="button" aria-pressed={player===i} key={i} onClick={()=>{setPawn(i);setPermission(false);reset();setQuery("");}}>{n}</button>)}</div>}
      <div className="movement-origin"><span>Current location</span><strong>{from?name(g,from):"Unknown"}</strong></div>
      {!from?<p className="notice">Record this pawn’s current city in Player locations before moving.</p>:<>
        {player!==actor&&<label className="check"><input type="checkbox" checked={permission} onChange={e=>setPermission(e.target.checked)}/> {g.config.players[player]} agrees to move their pawn</label>}
        {!enabled&&<p className="muted">{summary?.remaining===0?"No actions remaining.":summary?.remaining===null?"Record the current action budget first.":"Movement is currently unavailable."}</p>}
        <label className="movement-search">Search destinations<input type="search" value={query} placeholder="Search city name" onChange={e=>{setQuery(e.target.value);reset();}}/></label>
        {available.length===0?<p className="muted">No legal destinations with the recorded routes, panic, buildings and cards.</p>:visible.length===0?<p className="muted">No matching destinations.</p>:<div className="movement-destinations" role="list" aria-label="Possible destination cities">
          {visible.map(id=>{
            const routes=destinations.get(id)!.sort((a,b)=>a.cost-b.cost||a.cardCount-b.cardCount||M.MOVEMENT_METHODS.indexOf(a.method)-M.MOVEMENT_METHODS.indexOf(b.method));
            return <div className="movement-city" key={id} role="listitem">
              <div className="movement-city-name"><strong><span className={"dot "+g.config.cities.find(c=>c.id===id)!.color.toLowerCase()}/>{name(g,id)}</strong></div>
              <div className="movement-city-routes" role="group" aria-label={"Routes to "+name(g,id)}>
                {routes.map(o=><button type="button" key={o.method} className="secondary movement-destination" aria-label={name(g,id)+" · "+M.MOVEMENT_LABELS[o.method]+" · "+costs(o)+(paymentLabel(g,o)?" · "+paymentLabel(g,o):"")} aria-pressed={current?.to===id&&current.method===o.method} disabled={!canMove||(summary?.remaining??0)<o.cost} onClick={()=>{if(o.cardCount===o.eligibleCards.length)move(o,o.eligibleCards);else{setSelected(o);setCards([]);}}}>
                  <span className="movement-route-info"><strong>{M.MOVEMENT_LABELS[o.method]}</strong>{paymentLabel(g,o)&&<small>{paymentLabel(g,o)}</small>}</span>
                  <span className={"movement-route-cost"+(o.cardCount===0?" no-card-cost":"")}>{costs(o)}</span>
                </button>)}
              </div>
              {current?.to===id&&<div className="movement-payment">
                <h4>Discard {current.cardCount} {current.cardCount===1?"card":"cards"} to enter {name(g,current.to)}</h4>
                <div className="selectable movement-methods" role="group" aria-label="Movement payment">{current.eligibleCards.map(card=><button key={card} type="button" aria-pressed={currentCards.includes(card)} disabled={!currentCards.includes(card)&&currentCards.length===current.cardCount} onClick={()=>setCards(old=>old.includes(card)?old.filter(c=>c!==card):[...old,card])}>{name(g,card)}</button>)}</div>
                <div className="actions"><button type="button" className="primary" disabled={!canMove||currentCards.length!==current.cardCount} onClick={()=>move(current,currentCards)}>Move to {name(g,current.to)}</button><button type="button" className="secondary" onClick={reset}>Cancel</button></div>
              </div>}
            </div>;
          })}
        </div>}
      </>}
    </>}
  </section>;
}
