// Shared, read-only progress for both the list planner and the map.
// Counts describe observed hands; only the legal route search can establish
// whether a cure is actually executable this turn.
import React from "react";
import * as E from "./engine";
import * as H from "./buildings";
import * as M from "./movement";
import * as T from "./actions";

const plural=(n:number,word:string)=>n+" "+word+(n===1?"":"s");
export function CureProgress({g,actor,search,disabled=false}:{g:E.Game;actor:number;search:M.JourneySearch;disabled?:boolean}){
  const origin=g.boardState?.locations[actor];
  const stationRequired=M.requiresCureStation(g,actor);
  const atStation=!!origin&&H.buildingCount(g,H.RESEARCH_STATION,origin)>0;
  const remaining=T.actionSummary(g)?.remaining;
  const available=!disabled&&T.canRecordActions(g)&&(remaining??0)>0;
  const cityColors=new Map(g.config.cities.map(c=>[c.id,c.color]));
  const handCounts=E.COLORS.map(color=>({
    color,
    held:g.hands[actor].filter(id=>cityColors.get(id)===color).length,
    others:g.hands.flatMap((hand,p)=>p===actor?[]:hand).filter(id=>cityColors.get(id)===color).length,
    required:M.cureCardsRequired(g,actor,color),
    status:g.boardState?.diseases[color],
  }));
  const plans=available?[...search.destinations.values()].flat():[];
  const blocker=disabled?"Actions are currently blocked.":E.excessHands(g).length?"Resolve excess cards first.":g.cubes?.needsReview?"Reconcile the physical board first.":!origin?"Record the player's location.":remaining==null?"Record the action count first.":remaining===0?"No actions remaining.":!available?"Curing is unavailable in the current phase.":null;
  return <section className="cure-progress" aria-label="Cure progress">
    <div className="cure-progress-heading">
      <strong>Cure progress · {g.config.players[actor]}</strong>
      <small>{!stationRequired?"Research station not required":atStation?"At a research station":!g.buildings?"Research station locations untracked":"Not at a research station"}</small>
    </div>
    {blocker&&<p className="cure-progress-blocker">{blocker}</p>}
    <div className="cure-progress-grid">
      {handCounts.map(({color,held,others,required,status})=>{
        const done=status==="cured"||status==="eradicated";
        const routes=plans.filter(p=>p.steps.at(-1)?.cureColor===color);
        const cost=routes.length?routes.reduce((best,p)=>Math.min(best,p.cost),Infinity):undefined;
        const cities=new Set(routes.map(p=>p.to)).size;
        const missing=Math.max(0,required-held),teamMissing=Math.max(0,required-held-others);
        const possible=status==="uncured"&&cost!==undefined;
        const noPlan=search.limited?"No plan found within search limit.":"No legal cure plan this turn.";
        let message:string;
        if(done)message=status==="eradicated"?"Disease eradicated.":"Cure discovered.";
        else if(status!=="uncured")message="Record disease state first.";
        else if(possible)message=(cost===1?"Cure here · ":"Cure possible · ")+plural(cost!,"action")+(cities>1?" minimum · "+cities+" cities":"");
        else if(teamMissing>0)message="Short "+plural(teamMissing,"card")+" across all hands.";
        else if(blocker)message=blocker;
        else if(missing>0)message="No share-and-cure plan found"+(search.limited?" within search limit.":" this turn.");
        else if(stationRequired&&!atStation)message="Need a station. "+noPlan;
        else message=noPlan;
        return <div key={color} className={"cure-progress-card"+(possible?" cure-ready":"")+(done?" cure-complete":"")} role="group" aria-label={color+" cure progress"}>
          <div className="cure-progress-card-head"><span><span className={"dot "+color.toLowerCase()}/> {color}</span><strong>{done?status==="cured"?"Cured":"Eradicated":held+" / "+required}</strong></div>
          {!done&&<>
            <div className={"board-supply-meter "+color.toLowerCase()} role="meter" aria-label={color+" cure cards held"} aria-valuemin={0} aria-valuemax={required} aria-valuenow={Math.min(held,required)} aria-valuetext={held+" of "+required+" required cards held"}><span style={{width:Math.min(100,100*held/required)+"%"}}/></div>
            <small>{missing?plural(missing,"card")+" needed in hand":"Enough cards in hand"} · {others} held by others</small>
          </>}
          <span className={"cure-progress-message"+(possible?" possible":"")}>{message}</span>
        </div>;
      })}
    </div>
    {search.limited&&<small className="muted">Route search limit reached. Additional cure plans may exist.</small>}
  </section>;
}
