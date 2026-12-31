import React,{useState} from "react";
import * as O from "./objectives";
import {describeCondition,numericObservation} from "./conditions";
import {TriggerEditor,draftFromTrigger,triggerFromDraft} from "./TriggerEditor";
import type {Game,Config} from "./engine";
import type {Configuration} from "./configuration";

type Catalogue=Pick<Configuration,"cities"|"buildingSettings"> & {eventCatalogue?:string[];events?:Config["events"]};
function names(config:Catalogue) {
  const cityNames=config.cities.map(c=>c.name).sort((a,b)=>a.localeCompare(b));
  return {cityNames,cardNames:[...new Set([...cityNames,...(config.eventCatalogue??[]),...(config.events??[]).map(e=>e.name)])],buildingNames:(config.buildingSettings?.types??[]).map(b=>b.name)};
}
function ObjectiveForm({initial,config,onSave,onCancel}:{initial?:O.Objective;config:Catalogue;onSave:(o:O.Objective)=>void;onCancel:()=>void}) {
  const [title,setTitle]=useState(initial?.title??""),[required,setRequired]=useState(initial?.required??true),[notify,setNotify]=useState(initial?.notify??true);
  const [trigger,setTrigger]=useState(()=>draftFromTrigger(initial?.trigger));
  const [error,setError]=useState("");
  const save=()=>{
    const item:O.Objective={id:initial?.id??crypto.randomUUID(),title:title.trim(),required,notify,trigger:triggerFromDraft(trigger)};
    if(!O.validObjectives({objectives:[item],requiredCount:null})){setError("Enter a title and valid conditions. An objective cannot depend on objective completion or victory.");return;}
    onSave(item);
  };
  return <div className="objective-editor">
    <h3>{initial?"Edit objective":"New objective"}</h3>
    <label>Objective title<input value={title} onChange={e=>setTitle(e.target.value)}/></label>
    <label className="check"><input type="checkbox" checked={required} onChange={e=>setRequired(e.target.checked)}/>Mandatory for victory</label>
    <label className="check"><input type="checkbox" checked={notify} onChange={e=>setNotify(e.target.checked)}/>Notify when completed</label>
    <TriggerEditor draft={trigger} onChange={setTrigger} {...names(config)} objectiveMode/>
    {error&&<p role="alert" className="error">{error}</p>}
    <div className="button-row"><button type="button" className="primary" onClick={save}>Save objective</button><button type="button" className="secondary" onClick={onCancel}>Cancel</button></div>
  </div>;
}
export function ObjectiveEditor({value,config,onChange}:{value:O.ObjectiveSettings;config:Catalogue;onChange:(s:O.ObjectiveSettings)=>void}) {
  const [editing,setEditing]=useState<string|null>(null);
  const replace=(objectives:O.Objective[])=>{
    const requiredCount=value.requiredCount===null||!objectives.length?null:Math.min(value.requiredCount,objectives.length);
    onChange({objectives,requiredCount});setEditing(null);
  };
  return <div className="objective-settings">
    <label>Objectives required for automatic victory<select value={value.requiredCount??0} onChange={e=>onChange({...value,requiredCount:Number(e.target.value)||null})}>
      <option value={0}>Off — record result manually</option>{value.objectives.map((_,i)=><option key={i+1} value={i+1}>{i+1} of {value.objectives.length}</option>)}
    </select></label>
    <p className="muted">Automatic victory also requires every mandatory objective. All objectives count toward the total, including mandatory ones.</p>
    {value.objectives.map(o=><div className="objective-definition" key={o.id}>
      <div><strong>{o.title}</strong><div className="muted">{o.required?"Mandatory":"Optional"} · {o.trigger.kind==="manual"?"Manual":o.trigger.kind==="all"?"All conditions":"Any condition"}</div></div>
      <div className="button-row"><button type="button" className="secondary small" onClick={()=>setEditing(o.id)}>Edit</button><button type="button" className="secondary small danger-text" onClick={()=>replace(value.objectives.filter(x=>x.id!==o.id))}>Remove</button></div>
    </div>)}
    {editing!==null?<ObjectiveForm key={editing} initial={value.objectives.find(o=>o.id===editing)} config={config}
      onSave={o=>replace(value.objectives.some(x=>x.id===o.id)?value.objectives.map(x=>x.id===o.id?o:x):[...value.objectives,o])} onCancel={()=>setEditing(null)}/>
      :<button type="button" className="secondary" onClick={()=>setEditing("new")}>+ Add objective</button>}
  </div>;
}
export function ObjectiveProgress({game,onOpen,act}:{game:Game;onOpen?:()=>void;act?:(label:string,change:(g:Game)=>void)=>void}) {
  const s=O.settings(game),p=O.summary(game);
  return <section className="panel objectives-panel">
    <div className="section-head"><h2>Objectives</h2><span className="pill">{p.completed} / {p.total} complete</span></div>
    {s.requiredCount!==null&&<><div className="objective-meter" role="progressbar" aria-label="Objective progress toward victory" aria-valuemin={0} aria-valuemax={s.requiredCount} aria-valuenow={Math.min(p.completed,s.requiredCount)}><span style={{width:(Math.min(p.completed/s.requiredCount,1)*100)+"%"}}/></div><p className="muted">{p.completed} of {s.requiredCount} required for victory · {p.mandatoryRemaining} mandatory remaining</p></>}
    {!p.total&&<p className="muted">No objectives configured. Add the objectives you have revealed.</p>}
    {s.objectives.map(o=>{
      const progress=O.objectiveProgress(game,o);
      return <div className={"objective-row"+(progress.complete?" objective-done":"")} key={o.id}>
        <div className="section-head"><strong>{o.title}</strong><span className="pill">{progress.complete?"Complete":o.required?"Mandatory":"Optional"}</span></div>
        {o.trigger.kind==="manual"?<div className="button-row"><span className="muted">Manual completion</span>{act&&game.ready&&<button type="button" className="secondary small" onClick={()=>act((progress.complete?"Reopen":"Complete")+" objective: "+o.title,g=>O.setManualObjective(g,o.id,!progress.complete))}>{progress.complete?"Mark incomplete":"Mark complete"}</button>}</div>:
          <><small>{o.trigger.kind==="all"?"All conditions":"Any condition"} · {progress.conditions.filter(Boolean).length} / {progress.conditions.length} matched</small><ul className="objective-conditions">{o.trigger.conditions.map((c,i)=><li key={i}>{progress.conditions[i]?"✓":"○"} {describeCondition(c)}{"comparison" in c&&game.ready&&<small> · Current: {numericObservation(c,game)??"unknown"}</small>}</li>)}</ul></>}
      </div>;
    })}
    {onOpen&&<button type="button" className="secondary small" onClick={onOpen}>Manage objectives</button>}
  </section>;
}
export function CurrentObjectives({game,act}:{game:Game;act:(label:string,change:(g:Game)=>void)=>void}) {
  return <div className="column"><ObjectiveProgress game={game} act={act}/><section className="panel"><h2>This game’s objectives</h2><p className="muted">Changes here are for this game only and are undoable. Save reusable definitions in Configuration or Campaign.</p><ObjectiveEditor value={O.settings(game)} config={game.config} onChange={s=>act("Update game objectives",g=>O.replaceObjectives(g,s))}/></section></div>;
}
