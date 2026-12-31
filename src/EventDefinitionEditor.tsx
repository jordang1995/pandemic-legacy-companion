import React,{useState} from "react";
import {EFFECT_LABELS,amountLimit,defaultEffect,eventKey,replaceEventDefinition,resolveEventEffect,type EffectKind,type EventEffect,type EventDefinition} from "./eventDefinitions";

export function EventDefinitionEditor({catalogue,entries,onChange}:{catalogue:string[];entries:EventDefinition[];onChange:(entries:EventDefinition[])=>void}){
  const [selected,setSelected]=useState("");
  const names=[...new Map([...catalogue,...entries.map(e=>e.event)].map(n=>[eventKey(n),n])).values()];
  const event=names.find(n=>n===selected)??names[0];
  if(!event)return null;
  const effect=resolveEventEffect({eventDefinitions:entries},event);
  const explicit=entries.some(e=>eventKey(e.event)===eventKey(event));
  const edit=(next:EventEffect)=>onChange(replaceEventDefinition(entries,event,next));
  return <section className="panel character-modifier-editor">
    <h2>Event effects</h2>
    <p className="muted">Customize the supported effect and timing of any revealed event. Saved settings apply to future games in this profile.</p>
    <div className="configuration-rule-numbers">
      <label>Event to configure<select value={event} onChange={e=>setSelected(e.target.value)}>{names.map(name=><option key={name}>{name}</option>)}</select></label>
      <label>Tracked effect<select value={effect.kind} onChange={e=>edit(defaultEffect(e.target.value as EffectKind))}>{Object.entries(EFFECT_LABELS).map(([kind,label])=><option value={kind} key={kind}>{label}</option>)}</select></label>
      {!!amountLimit(effect.kind)&&<label>{effect.kind==="discardForBonus"?"Maximum city cards to spend":effect.kind==="bonus"?"Bonus actions":effect.kind==="reorder"?"Number of cards to reveal":"Number of cubes to remove"}<input type="number" min={1} max={amountLimit(effect.kind)} value={effect.amount??1} onChange={e=>edit({...effect,amount:Number(e.target.value)})}/></label>}
      {effect.kind==="build"&&<label>Block construction at panic (0 disables)<input type="number" min={0} max={99} value={effect.panicLimit??0} onChange={e=>edit({...effect,panicLimit:Number(e.target.value)})}/></label>}
    </div>
    <div className="character-modifier-grid">
      <label className="check"><input type="checkbox" checked={!!effect.actionsOnly} onChange={e=>edit({...effect,actionsOnly:e.target.checked})}/>Only during the action phase</label>
      <label className="check"><input type="checkbox" checked={!!effect.infectIntensify} onChange={e=>edit({...effect,infectIntensify:e.target.checked})}/>Allow between epidemic infection and intensify</label>
    </div>
    <button type="button" className="secondary" disabled={!explicit} onClick={()=>onChange(replaceEventDefinition(entries,event))}>Reset to inherited event effect</button>
  </section>;
}
