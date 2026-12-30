import React,{useState} from "react";
import type {Game} from "./engine";
import * as M from "./movement";
import * as T from "./actions";

type Action=(label:string,fn:(g:Game)=>void)=>void;
const name=(g:Game,id:string)=>g.config.cities.find(c=>c.id===id)?.name??id;
const sort=(g:Game,a:string,b:string)=>name(g,a).localeCompare(name(g,b));
export function MovementPanel({g,act}:{g:Game;act:Action}){
  const actor=g.guide!.player;
  const [pawn,setPawn]=useState(actor);
  const player=M.movablePlayers(g).includes(pawn)?pawn:actor;
  const [method,setMethod]=useState<M.MovementMethod>("road");
  const [query,setQuery]=useState("");
  const [permission,setPermission]=useState(false);
  const [selected,setSelected]=useState<M.MovementOption|null>(null);
  const [cards,setCards]=useState<string[]>([]);
  const from=g.boardState?.locations[player];
  const summary=T.actionSummary(g);
  const enabled=T.canRecordActions(g)&&(summary?.remaining??0)>0;
  const options=M.movementOptions(g,player);
  const methods=M.MOVEMENT_METHODS.filter(m=>m!=="rendezvous"||M.canDirectPawns(g));
  const activeMethod=methods.includes(method)?method:"road";
  const available=options.filter(o=>o.method===activeMethod).sort((a,b)=>sort(g,a.to,b.to));
  const visible=available.filter(o=>name(g,o.to).toLowerCase().includes(query.trim().toLowerCase()));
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
    <div className="section-head"><h3>Move pawn</h3><span className="pill">1 action</span></div>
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
        <div className="selectable movement-methods" role="group" aria-label="Movement method">{methods.map(m=><button type="button" key={m} aria-pressed={activeMethod===m} onClick={()=>{setMethod(m);setQuery("");reset();}}>{M.MOVEMENT_LABELS[m]} <small>{options.filter(o=>o.method===m).length}</small></button>)}</div>
        {!enabled&&<p className="muted">{summary?.remaining===0?"No actions remaining.":summary?.remaining===null?"Record the current action budget first.":"Movement is currently unavailable."}</p>}
        {available.length>8&&<label>Find destination<input value={query} placeholder="City name" onChange={e=>setQuery(e.target.value)}/></label>}
        {available.length===0?<p className="muted">No legal destinations for this method with the recorded routes, panic, buildings and cards.</p>:visible.length===0?<p className="muted">No matching destinations.</p>:<div className="movement-destinations">
          {visible.map(o=><button type="button" key={o.to} className="secondary movement-destination" aria-pressed={current?.to===o.to} disabled={!canMove} onClick={()=>{if(o.cardCount===o.eligibleCards.length)move(o,o.eligibleCards);else{setSelected(o);setCards([]);}}}>
            <strong>{name(g,o.to)}</strong><small>{o.cardCount===0?"No card":o.cardCount===o.eligibleCards.length?"Discard "+o.eligibleCards.map(id=>name(g,id)).join(", "):"Choose "+o.cardCount+" "+g.config.cities.find(c=>c.id===o.to)!.color.toLowerCase()+" card"+(o.cardCount===1?"":"s")}</small>
          </button>)}
        </div>}
        {current&&<div className="movement-payment">
          <h4>Discard {current.cardCount} {current.cardCount===1?"card":"cards"} to enter {name(g,current.to)}</h4>
          <div className="selectable movement-methods" role="group" aria-label="Movement payment">{current.eligibleCards.map(id=><button key={id} type="button" aria-pressed={currentCards.includes(id)} disabled={!currentCards.includes(id)&&currentCards.length===current.cardCount} onClick={()=>setCards(old=>old.includes(id)?old.filter(c=>c!==id):[...old,id])}>{name(g,id)}</button>)}</div>
          <div className="actions"><button type="button" className="primary" disabled={!canMove||currentCards.length!==current.cardCount} onClick={()=>move(current,currentCards)}>Move to {name(g,current.to)}</button><button type="button" className="secondary" onClick={reset}>Cancel</button></div>
        </div>}
      </>}
    </>}
  </section>;
}
