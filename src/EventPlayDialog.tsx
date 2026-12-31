import React, { useState } from "react";
import * as E from "./engine";
import * as B from "./cubes";
import * as H from "./buildings";
import { BuildingCityPicker } from "./BuildingPanel";
import * as V from "./events";
import {medicArrivalPreview} from "./gameRules";
import { Modal } from "./Modal";

type Commit = (label: string, action: (next: E.Game) => void) => boolean;

function Reorder({g,order,setOrder}: {g:E.Game;order:string[];setOrder:(next:string[])=>void}) {
  const swap = (i:number,j:number) => {
    const next=[...order]; [next[i],next[j]]=[next[j],next[i]];setOrder(next);
  };
  const name=(id:string)=>g.config.cities.find(c=>c.id===id)?.name ?? id;
  return <ol className="ordered event-reorder" aria-label="Top cards in order">{order.map((id,i)=><li key={id}>
    <span>{name(id)}</span><div>
      <button className="secondary small" aria-label={"Move "+name(id)+" up"} disabled={i===0} onClick={()=>swap(i,i-1)}>↑</button>{" "}
      <button className="secondary small" aria-label={"Move "+name(id)+" down"} disabled={i===order.length-1} onClick={()=>swap(i,i+1)}>↓</button>
    </div>
  </li>)}</ol>;
}
function PendingForecast({g,commit,onClose,error}: {g:E.Game;commit:Commit;onClose:()=>void;error:string}) {
  const [order,setOrder]=useState([...g.pendingEvent!.observed]);
  return <Modal labelId="event-title" className="event-dialog">
    <h2 id="event-title">Forecast — arrange the revealed cards</h2>
    <p className="muted">The event is spent. Arrange the cards from top to bottom, then continue. You may keep the original order.</p>
    <Reorder g={g} order={order} setOrder={setOrder}/>
    {error && <p role="alert" className="error">{error}</p>}
    <button className="primary" onClick={()=>{if(commit("Complete Forecast",next=>V.finishForecast(next,order)))onClose();}}>Apply new order</button>
  </Modal>;
}
function EventForm({g,event,commit,onBack,onClose,error}: {g:E.Game;event:V.HeldEvent;commit:Commit;onBack:()=>void;onClose:()=>void;error:string}) {
  const {player,card}=event;
  const [infectionCard,setInfectionCard]=useState("");
  const [cityCards,setCityCards]=useState<string[]>([]);
  const [cubes,setCubes]=useState<V.CubeRemoval[]>([]);
  const [observed,setObserved]=useState<string[]>([]);
  const [order,setOrder]=useState<string[]>([]);
  const [query,setQuery]=useState("");
  const [movePlayer,setMovePlayer]=useState<number>();
  const [moveCity,setMoveCity]=useState("");
  const trackedAirlift=card.name==="Airlift"&&!!g.boardState;
  const arrival=trackedAirlift&&movePlayer!==undefined&&moveCity?medicArrivalPreview(g,movePlayer,moveCity):undefined;
  const [buildingCity,setBuildingCity]=useState("");
  const [buildingFrom,setBuildingFrom]=useState("");
  const [buildingEligibleConfirmed,setBuildingEligibleConfirmed]=useState(false);
  const trackedGrant=card.name==="Government Grant"&&!!g.buildings;
  const grantDestinations=trackedGrant?H.eligibleBuildingCities(g,H.RESEARCH_STATION):[];
  const grantType=g.config.buildingSettings?.types.find(t=>t.id===H.RESEARCH_STATION);
  const grantPool=trackedGrant&&grantType?H.availableCount(g,H.RESEARCH_STATION):0;
  const grantOrigins=trackedGrant?g.config.cities.filter(c=>H.buildingOrigins(g,H.RESEARCH_STATION,buildingCity).includes(c.id)):[];
  const physicalForecast=card.name==="Forecast"&&!E.isDigitalInfection(g);
  const forecastCount=Math.min(6,E.infectionCount(g));
  const cityCount=g.cubes ? B.CUBE_COLORS.reduce((n,color)=>n+B.usedCubes(g,color),0):0;
  const cubeTarget=Math.min(2,cityCount);
  const bonusTiming=g.guide&&!g.guide.paused
    ? g.guide.phase==="actions" ? "The current player's action budget increases automatically." : "The bonus is recorded for this turn, but does not reopen a finished action phase. Verify the physical timing."
    : "The active turn is not aligned; record the bonus manually when you align it.";
  const manualMessages: Record<string,string> = {
    "Airlift":trackedAirlift?"Choose the pawn and its new location. Match the movement on the physical board.":"Apply the pawn movement on your physical board; locations are not tracked in this save.",
    "Government Grant":trackedGrant?"Choose the permitted city for the research station. If the pool is empty, move an existing station. Match the placement on the physical board.":"Apply the permitted research station placement on the physical board. Building tracking is not enabled for this save.",
    "Borrowed Time":"Adds two bonus actions. "+bonusTiming,
    "Flexible Aid Package":"Choose the city cards spent from the event owner's hand. Each adds one bonus action. "+bonusTiming,
    "Remote Treatment":g.cubes ? "Choose the cubes to remove and apply the same removals on the physical board." : "Apply the treatment on the physical board. Cube tracking is turned off.",
    "One Quiet Night":"Mark the next regular infection phase skipped. Epidemic resolution is unaffected.",
    "Resilient Population":"Choose a card from the observed infection discard to remove.",
    "Forecast":physicalForecast ? "Record the top infection cards in their observed order, then arrange them." : "Spend this event to reveal the top cards, then arrange them in a second step.",
  };
  const unavailable=V.eventUnavailable(g,event);
  const valid=!unavailable &&
    (card.name!=="Resilient Population"||!!infectionCard) &&
    (card.name!=="Flexible Aid Package"||cityCards.length>=1) &&
    (card.name!=="Remote Treatment"||!g.cubes||cubes.length===cubeTarget) &&
    (!physicalForecast||observed.length===forecastCount&&order.length===forecastCount) &&
    (!trackedAirlift||(movePlayer!==undefined&&!!moveCity&&g.boardState!.locations[movePlayer]!==moveCity)) &&
    (!trackedGrant||(grantDestinations.some(c=>c.id===buildingCity)&&buildingEligibleConfirmed&&(grantPool>0||grantOrigins.some(c=>c.id===buildingFrom))));
  function play() {
    const label="Play event: "+g.config.players[player]+" · "+card.name;
    if(commit(label,next=>V.playEvent(next,player,card.id,{infectionCard,cityCards,cubes,observed,reordered:order,movePlayer,moveCity,buildingCity,buildingFrom:buildingFrom||undefined,buildingEligibleConfirmed}))) {
      if(card.name!=="Forecast"||!E.isDigitalInfection(g))onClose();
    }
  }
  return <Modal labelId="event-title" onClose={onClose} className="event-dialog">
    <div className="section-head"><h2 id="event-title">{card.name}</h2><span className="pill">{g.config.players[player]}</span></div>
    <p>{manualMessages[card.name] ?? "Follow the revealed physical card instructions. This action records the event card as spent; any untracked effects are resolved on the board."}</p>
    <p className="muted">Finish applying any current physical instructions before playing. Use the actual card to check timing and eligibility.</p>
    {unavailable && <p className="notice">{unavailable}</p>}
    {trackedAirlift&&<>
      <div className="selectable board-state-choices" role="group" aria-label="Pawn to move">{g.config.players.map((name,i)=><button key={i} type="button" aria-pressed={movePlayer===i} onClick={()=>{setMovePlayer(i);setMoveCity("");}}>{name}</button>)}</div>
      {movePlayer!==undefined&&<BuildingCityPicker label="Destination city" cities={g.config.cities.filter(c=>c.id!==g.boardState!.locations[movePlayer])} value={moveCity} onChange={setMoveCity}/>}
      {arrival&&arrival.removed.length>0&&<p className="notice">{E.getCharacterAssignments(g)[movePlayer!]??"Automatic"} arrival: remove {arrival.removed.map(r=>r.count+" "+r.color.toLowerCase()+" cube"+(r.count===1?"":"s")).join(", ")} from the destination.</p>}
      {arrival?.checkMedic&&<p className="notice">Check the character's physical arrival effect; some cube counts or disease states are untracked.</p>}
    </>}
    {trackedGrant&&grantType&&<>
      <div className="section-head"><h3>{grantType.name} pool</h3><span className="pill">{grantPool} / {grantType.supply} available</span></div>
      <BuildingCityPicker label="Destination city" cities={grantDestinations} value={buildingCity} onChange={id=>{setBuildingCity(id);setBuildingFrom("");setBuildingEligibleConfirmed(false);}}/>
      {grantPool===0&&buildingCity&&<BuildingCityPicker label="Relocate from city" cities={grantOrigins} value={buildingFrom} onChange={setBuildingFrom}/>}
      <label className="check"><input type="checkbox" checked={buildingEligibleConfirmed} disabled={!buildingCity} onChange={e=>setBuildingEligibleConfirmed(e.target.checked)}/>The physical card permits this city, including any city-condition restrictions.</label>
    </>}
    {card.name==="Resilient Population" && <div className="event-options selectable" role="group" aria-label="Infection discard cards">
      {g.infectionDiscard.map(id=>{const city=g.config.cities.find(c=>c.id===id)!;return <button key={id} aria-pressed={infectionCard===id} onClick={()=>setInfectionCard(id)}><span className={"dot "+city.color.toLowerCase()}/>{city.name}</button>;})}
    </div>}
    {card.name==="Flexible Aid Package"&&<>
      <div className="section-head"><h3>City cards to spend</h3><span className="pill">{cityCards.length}/3</span></div>
      <div className="event-options selectable" role="group" aria-label="City cards to spend">{g.config.cities.filter(c=>g.hands[player].includes(c.id)).map(city=><button key={city.id} aria-pressed={cityCards.includes(city.id)} disabled={!cityCards.includes(city.id)&&cityCards.length===3} onClick={()=>setCityCards(prev=>prev.includes(city.id)?prev.filter(id=>id!==city.id):[...prev,city.id])}>{city.name}</button>)}</div>
      <p className="muted">{cityCards.length} additional action{cityCards.length===1?"":"s"} for the current turn.</p>
    </>}
    {card.name==="Remote Treatment"&&g.cubes&&<>
      <div className="section-head"><h3>Remove cubes</h3><span className="pill">{cubes.length}/{cubeTarget}</span></div>
      <label>Find city<input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search occupied cities"/></label>
      <div className="event-cube-options">{g.config.cities.filter(city=>city.name.toLowerCase().includes(query.toLowerCase())).flatMap(city=>B.CUBE_COLORS.filter(color=>B.cubeCount(g,city.id,color)>0).map(color=>{
        const count=B.cubeCount(g,city.id,color);
        const selected=cubes.filter(c=>c.city===city.id&&c.color===color).length;
        return <div className="event-cube-row" key={city.id+color}><span><span className={"dot "+color.toLowerCase()}/>{city.name} · {color}</span>
          <button className="secondary small" aria-label={"Keep "+color+" cube in "+city.name} disabled={!selected} onClick={()=>setCubes(prev=>{const next=[...prev];next.splice(next.findIndex(c=>c.city===city.id&&c.color===color),1);return next;})}>−</button>
          <strong>{count} → {count-selected}</strong><button className="secondary small" aria-label={"Remove "+color+" cube from "+city.name} disabled={cubes.length===cubeTarget||selected>=count} onClick={()=>setCubes(prev=>[...prev,{city:city.id,color}])}>+</button>
        </div>;
      }))}</div>
    </>}
    {physicalForecast && <>
      {observed.length<forecastCount ? <>
        <div className="section-head"><h3>Observed order</h3><span className="pill">{observed.length}/{forecastCount}</span></div>
        <ol className="ordered">{observed.map(id=><li key={id}>{g.config.cities.find(c=>c.id===id)?.name}</li>)}</ol>
        <label>Find infection card<input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search city"/></label>
        <div className="event-options selectable event-city-options">{g.config.cities.filter(c=>g.layers.some(l=>l.cards.includes(c.id))&&!observed.includes(c.id)&&c.name.toLowerCase().includes(query.toLowerCase())).map(city=><button key={city.id} onClick={()=>{const next=[...observed,city.id];setObserved(next);setOrder(next);}}>{city.name}</button>)}</div>
      </>:<Reorder g={g} order={order} setOrder={setOrder}/>}
      {observed.length>0&&<button className="secondary small" onClick={()=>{setObserved([]);setOrder([]);}}>Clear observed order</button>}
    </>}
    {error && <p role="alert" className="error">{error}</p>}
    <div className="actions modal-actions">
      <button className="secondary" onClick={onBack}>Back</button>
      <button className="secondary" onClick={onClose}>Cancel</button>
      <button className="primary" disabled={!valid} onClick={play}>{card.name==="Forecast"&&E.isDigitalInfection(g)?"Play & reveal cards":"Play event"}</button>
    </div>
  </Modal>;
}
export function EventPlayDialog({g,commit,onClose,error}: {g:E.Game;commit:Commit;onClose:()=>void;error:string}) {
  const [selected,setSelected]=useState<string>();
  if(g.pendingEvent) return <PendingForecast g={g} commit={commit} onClose={onClose} error={error}/>;
  const held=V.heldEvents(g);
  const event=held.find(e=>e.card.id===selected);
  if(event) return <EventForm key={event.card.id} g={g} event={event} commit={commit} onBack={()=>setSelected(undefined)} onClose={onClose} error={error}/>;
  return <Modal labelId="event-title" onClose={onClose} className="event-dialog">
    <div className="section-head"><h2 id="event-title">Play an event</h2><span className="pill">{held.length} in hand</span></div>
    {!held.length&&<p className="muted">No event cards are currently held.</p>}
    {g.config.players.map((name,player)=>{
      const events=held.filter(e=>e.player===player);
      return events.length>0&&<section className="event-owner" key={player}><h3>{name}</h3>
        <div className="event-card-list">{events.map(e=>{
          const reason=V.eventUnavailable(g,e);
          return <div key={e.card.id}><button className="event-card-choice" disabled={!!reason} onClick={()=>setSelected(e.card.id)}>{e.card.name}</button>{reason&&<small className="muted">{reason}</small>}</div>;
        })}</div>
      </section>;
    })}
    {error && <p role="alert" className="error">{error}</p>}
    <button className="secondary" onClick={onClose}>Close</button>
  </Modal>;
}
