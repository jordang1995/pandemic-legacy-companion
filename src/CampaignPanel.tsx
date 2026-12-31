import React,{useState} from "react";
import type {Configuration} from "./configuration";
import type {Game} from "./engine";
import * as C from "./campaign";
import * as O from "./objectives";
import {ObjectiveEditor,ObjectiveProgress} from "./ObjectivePanel";
import {lossReasons} from "./loss";

const label=(month:number,attempt:number)=>C.MONTHS[month-1]+" · Attempt "+attempt;
type Update=(store:C.CampaignStore)=>boolean;

function ProgressFields({month,attempt,completed,funding,onChange}:{month:number;attempt:number;completed:boolean;funding:number;onChange:(fields:Partial<C.Review>)=>void}) {
  return <div className="campaign-fields">
    <label>Month<select value={month} onChange={e=>onChange({month:Number(e.target.value)})}>{C.MONTHS.map((name,i)=><option key={name} value={i+1}>{name}</option>)}</select></label>
    <label>Attempt<input type="number" min={1} max={99} value={attempt} onChange={e=>onChange({attempt:e.target.valueAsNumber})}/></label>
    <label>Funding<input type="number" min={0} max={999} value={funding} onChange={e=>onChange({funding:e.target.valueAsNumber})}/></label>
    <label className="check"><input type="checkbox" checked={completed} onChange={e=>onChange({completed:e.target.checked})}/>Campaign complete</label>
  </div>;
}
function PanicEditor({panic,config,onChange}:{panic:C.PanicEntry[];config:Configuration;onChange:(p:C.PanicEntry[])=>void}) {
  const [city,setCity]=useState("");
  const names=[...new Set([...config.cities.map(c=>c.name),...panic.map(p=>p.city)])].sort((a,b)=>a.localeCompare(b));
  const level=panic.find(p=>p.city===city)?.level??0;
  const max=Math.max(config.boardSettings?.maxPanic??5,...panic.map(p=>p.level));
  const set=(n:number)=>onChange([...panic.filter(p=>p.city!==city),{city,level:n}]);
  return <div className="campaign-panic">
    <div className="section-head"><h3>Permanent city panic</h3><span className="pill">{panic.filter(p=>p.level>0).length} affected</span></div>
    <div className="chips">{panic.filter(p=>p.level>0).sort((a,b)=>a.city.localeCompare(b.city)).map(p=><span key={p.city}>{p.city} · {p.level}</span>)}</div>
    {!panic.some(p=>p.level>0)&&<p className="muted">No recorded nonzero panic.</p>}
    <label>City<select value={city} onChange={e=>setCity(e.target.value)}><option value="">Choose city</option>{names.map(n=><option key={n}>{n}</option>)}</select></label>
    {city&&<div className="selectable board-state-choices" role="group" aria-label={"Permanent panic in "+city}>{Array.from({length:max+1},(_,n)=>n).map(n=><button type="button" key={n} aria-pressed={level===n} onClick={()=>set(n)}>{n}</button>)}</div>}
  </div>;
}
function CampaignEdit({campaign,config,onSave}:{campaign:C.Campaign;config:Configuration;onSave:(c:C.Campaign)=>boolean}) {
  const [draft,setDraft]=useState(()=>structuredClone(campaign));
  const [error,setError]=useState("");
  const dirty=JSON.stringify(campaign)!==JSON.stringify(draft);
  return <section className="panel">
    <h2>Campaign progress</h2>
    <label>Campaign name<input value={draft.name} onChange={e=>setDraft({...draft,name:e.target.value})}/></label>
    <ProgressFields {...draft} onChange={fields=>setDraft({...draft,...fields})}/>
    <details><summary>Campaign progression rules</summary>
      <div className="campaign-fields">{([
        ["attemptsPerMonth","Attempts per month",1,99],
        ["winFundingChange","Funding change on win",-999,999],
        ["lossFundingChange","Funding change on loss",-999,999],
        ["minFunding","Minimum funding",0,999],
        ["maxFunding","Maximum funding",0,999],
      ] as const).map(([key,caption,min,max])=><label key={key}>{caption}<input type="number" min={min} max={max} value={C.campaignRules(draft)[key]} onChange={e=>setDraft({...draft,rules:{...C.campaignRules(draft),[key]:e.target.valueAsNumber}})}/></label>)}</div>
      <p className="muted">Funding is also capped by available events. Fixed event preferences are kept first when the funding amount changes.</p>
    </details>
    <PanicEditor config={config} panic={draft.panic} onChange={panic=>setDraft({...draft,panic})}/>
    {error&&<p className="error" role="alert">{error}</p>}
    <button className="primary" disabled={!dirty} onClick={()=>{try{C.validateCampaign(draft);if(onSave(draft))setError("");}catch(e){setError((e as Error).message);}}}>Save campaign changes</button>
  </section>;
}
export function FinishReview({campaign,game,config,onFinish,onCancel,onCorrect}:{campaign:C.Campaign;game:Game;config:Configuration;onFinish:(r:C.Review)=>boolean;onCancel:()=>void;onCorrect:()=>void}) {
  const reasons=lossReasons(game),detectedLoss=reasons.length>0,detectedWin=O.victory(game);
  const suggest=(outcome:C.Outcome)=>C.suggestedReview(campaign,game,outcome,config.eventCatalogue.length);
  const [draft,setDraft]=useState<C.Review|null>(()=>detectedLoss?suggest("loss"):detectedWin?suggest("win"):null);
  const [error,setError]=useState("");
  const choose=(outcome:C.Outcome)=>{setDraft(suggest(outcome));setError("");};
  const affected=draft?.panic.filter(p=>p.level!==(campaign.panic.find(x=>x.city===p.city)?.level??0))??[];
  const unknownPanic=!game.boardState||Object.values(game.boardState.panic).some(n=>n===null)||game.config.boardSettings?.autoPanic===false;
  const unresolvedCities=[...new Set(game.cubes?.needsReview?game.cubes.placements.slice(game.cubes.lastBatchStart).filter(p=>["supply","limit","deferred"].includes(p.result)).map(p=>game.config.cities.find(c=>c.id===p.city)?.name??p.city):[])];
  const outcomeButtons=<div className="selectable board-state-choices" role="group" aria-label="Game outcome">{(["win","loss"] as const).map(o=><button type="button" key={o} aria-pressed={draft?.outcome===o} onClick={()=>choose(o)}>{o==="win"?"Win":"Loss"}</button>)}</div>;
  return <section className="panel campaign-review">
    <div className="section-head"><h2>End-of-game review</h2><span className="pill">{campaign.name}</span></div>
    <p className="muted">{label(game.campaign!.month,game.campaign!.attempt)} · {game.config.players.join(" & ")}</p>
    {detectedLoss&&<div className="notice"><strong>Loss detected</strong><ul>{reasons.map(reason=><li key={reason}>{reason}</li>)}</ul><button className="secondary small" onClick={onCorrect}>Review board state</button></div>}
    {detectedWin&&<div className="notice"><strong>Victory detected</strong><p>The configured objectives are complete.</p><button className="secondary small" onClick={onCorrect}>Review board state</button></div>}
    {O.settings(game).objectives.length>0&&<ObjectiveProgress game={game}/>}
    {!draft?<><p>How did the physical game end?</p>{outcomeButtons}<button className="secondary" onClick={onCancel}>Return to game</button></>:<>
      <div className="campaign-summary">
        <span>Result<strong>{draft.outcome==="win"?"Win":"Loss"}</strong></span>
        <span>Funding<strong>{campaign.funding} → {draft.funding}</strong></span>
        <span>Next game<strong>{draft.completed?"Campaign complete":label(draft.month,draft.attempt)}</strong></span>
        <span>Cities with panic changes<strong>{affected.length}</strong></span>
      </div>
      {game.cubes?.needsReview&&<p className="notice">Some placements were not resolved automatically{unresolvedCities.length?": "+unresolvedCities.join(", "):""}. Verify permanent panic against the physical board{detectedLoss?"; do not continue infections after a loss":""}.</p>}
      {unknownPanic&&<p className="notice">Panic tracking is incomplete or manual. Verify permanent city panic before recording.</p>}
      <div className="campaign-changes"><strong>Panic changes</strong>{affected.length?affected.map(p=><div key={p.city}>{p.city}: {campaign.panic.find(x=>x.city===p.city)?.level??0} → {p.level}</div>):<div>No recorded changes</div>}</div>
      <details className="campaign-corrections"><summary>Edit result or permanent changes</summary>
        {(detectedLoss||detectedWin)&&<p className="muted">Only override the detected outcome if the physical result differs.</p>}
        {outcomeButtons}
        <ProgressFields {...draft} onChange={fields=>setDraft({...draft,...fields})}/>
        <PanicEditor config={config} panic={draft.panic} onChange={panic=>setDraft({...draft,panic})}/>
        <label>Game notes (optional)<textarea value={draft.notes} onChange={e=>setDraft({...draft,notes:e.target.value})}/></label>
        <button className="secondary small" onClick={()=>choose(draft.outcome)}>Restore calculated changes</button>
      </details>
      {error&&<p className="error" role="alert">{error}</p>}
      <p className="muted">Confirm that the result and permanent changes match your physical campaign.</p>
      <div className="button-row"><button type="button" className="primary" disabled={!!game.pendingEvent} onClick={()=>{try{if(onFinish(draft))setError("");}catch(e){setError((e as Error).message);}}}>Record game &amp; save campaign</button>{!detectedLoss&&!detectedWin&&<button className="secondary" onClick={onCancel}>Return to game</button>}</div>
    </>}
  </section>;
}
function CampaignObjectives({campaign,config,onSave}:{campaign:C.Campaign;config:Configuration;onSave:(c:C.Campaign)=>boolean}) {
  const [draft,setDraft]=useState<O.ObjectiveSettings|undefined>(()=>structuredClone(campaign.objectiveSettings));
  const value=draft??config.objectiveSettings??O.defaultObjectiveSettings();
  const dirty=JSON.stringify(draft)!==JSON.stringify(campaign.objectiveSettings);
  return <section className="panel"><h2>Campaign objectives</h2><p className="muted">Keep revealed objectives for future games in this campaign. Manual completion starts fresh for each game. These definitions override the selected profile when saved.</p>
    <label className="check"><input type="checkbox" checked={draft!==undefined} onChange={e=>setDraft(e.target.checked?structuredClone(value):undefined)}/>Use campaign-specific objectives</label>
    {draft!==undefined&&<ObjectiveEditor value={value} config={config} onChange={setDraft}/>}
    {draft===undefined&&<p className="muted">Inheriting {value.objectives.length} profile objectives.</p>}
    <button type="button" className="primary" disabled={!dirty} onClick={()=>onSave({...campaign,objectiveSettings:draft})}>Save campaign objectives</button>
  </section>;
}
export function CampaignPanel({store,config,game,error,onSave,onNext,onReview}:{store:C.CampaignStore;config:Configuration;game?:Game;error:string;onSave:Update;onNext:()=>void;onReview:()=>void}) {
  const [name,setName]=useState("");
  const [localError,setLocalError]=useState("");
  const [backup,setBackup]=useState("");
  const [importText,setImportText]=useState("");
  const c=game?.campaign?store.campaigns.find(c=>c.id===game.campaign!.campaignId):C.activeCampaign(store);
  const recorded=C.recordedGame(c,game);
  const save=(fn:()=>C.CampaignStore)=>{try{const ok=onSave(fn());if(ok)setLocalError("");return ok;}catch(e){setLocalError((e as Error).message);return false;}};
  return <div className="campaign-layout">
    <section className="panel">
      <div className="section-head"><h2>{c?.name??"Practice mode"}</h2>{c&&<span className="pill">{c.completed?"Complete":label(c.month,c.attempt)}</span>}</div>
      {error&&<p role="alert" className="error">{error}</p>}
      {game?.campaign&&!c&&<p className="notice">The linked campaign is missing. Do not overwrite its records. Reset only if you intend to abandon this tracked game.</p>}
      {game&&!game.campaign&&<p className="muted">This game is not linked to a campaign and will not change campaign progress.</p>}
      {!game&&<>
        <label>Active campaign<select value={store.activeId??""} disabled={!!error} onChange={e=>{setBackup("");save(()=>({...store,activeId:e.target.value||null}));}}><option value="">Practice game (no campaign)</option>{store.campaigns.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <div className="campaign-create"><label>New campaign name<input value={name} onChange={e=>setName(e.target.value)} placeholder="Our campaign"/></label><button className="secondary" disabled={!!error||!name.trim()} onClick={()=>{if(save(()=>C.createCampaign(store,name,config))){setName("");setBackup("");}}}>Create campaign</button></div>
        <p className="muted">A new campaign starts in January, attempt 1, with funding {C.DEFAULT_CAMPAIGN_FUNDING} and city panic copied once from the selected profile.</p>
      </>}
      {c&&<div className="campaign-summary"><span>Funding <strong>{c.funding}</strong></span><span>Games <strong>{c.history.length}</strong></span><span>Wins <strong>{c.history.filter(h=>h.outcome==="win").length}</strong></span><span>Losses <strong>{c.history.filter(h=>h.outcome==="loss").length}</strong></span></div>}
      {game?.campaign&&c&&!recorded&&<><p className="muted">Linked game: {label(game.campaign.month,game.campaign.attempt)}. Campaign selection is locked until the game is recorded or reset.</p>{game.ready&&<button className="primary" disabled={!!error||!!game.pendingEvent} onClick={onReview}>Finish campaign game</button>}</>}
      {recorded&&<div className="notice"><strong>Game saved · {recorded.outcome==="win"?"Win":"Loss"}</strong><p>The permanent changes were recorded once. This game is closed.</p><button className="primary" onClick={onNext}>{c?.completed?"Return to setup":"Start next game"}</button></div>}
      {localError&&<p role="alert" className="error">{localError}</p>}
    </section>
    {c&&!game&&!error&&<CampaignEdit key={c.id+JSON.stringify([c.month,c.attempt,c.completed,c.funding,c.panic,c.name,c.rules])} campaign={c} config={config} onSave={draft=>save(()=>C.putCampaign(store,{...draft,history:c.history,alerts:c.alerts}))}/>}
    {c&&!game&&!error&&<CampaignObjectives key={c.id+JSON.stringify(c.objectiveSettings)} campaign={c} config={config} onSave={draft=>save(()=>C.putCampaign(store,draft))}/>}
    {c&&<section className="panel"><h2>Game history</h2>{!c.history.length?<p className="muted">No finished games yet.</p>:<ol className="campaign-history">{[...c.history].reverse().map(h=><li key={h.sessionId}><div className="section-head"><strong>{label(h.month,h.attempt)}</strong><span className={"pill "+(h.outcome==="loss"?"danger-text":"")}>{h.outcome==="win"?"Win":"Loss"}</span></div><small>{h.players.join(" & ")} · {new Date(h.finishedAt).toLocaleDateString()}</small>{h.notes&&<p>{h.notes}</p>}{!!h.objectives?.length&&<details><summary>Objectives · {h.objectives.filter(o=>o.complete).length} / {h.objectives.length} complete</summary><ul>{h.objectives.map((o,i)=><li key={i}>{o.complete?"✓":"○"} {o.title}{o.required?" (mandatory)":""}</li>)}</ul></details>}<details><summary>Permanent state after game</summary><p>Funding: {h.funding}</p><p>{h.panic.filter(p=>p.level>0).map(p=>p.city+" "+p.level).join(" · ")||"No nonzero panic"}</p></details></li>)}</ol>}</section>}
    <section className="panel"><h2>Campaign backup</h2>
      {c&&<><button className="secondary" onClick={()=>setBackup(C.exportCampaign(c))}>Export campaign</button>{backup&&<label>Campaign backup JSON<textarea rows={6} readOnly value={backup} onFocus={e=>e.target.select()}/></label>}</>}
      {!game&&!error&&<details><summary>Import campaign backup</summary><p className="muted">Imports as a separate campaign; existing campaigns are not overwritten.</p><label>Paste backup JSON<textarea value={importText} onChange={e=>setImportText(e.target.value)}/></label><button className="secondary" disabled={!importText.trim()} onClick={()=>{if(save(()=>C.importCampaign(store,importText))){setImportText("");setBackup("");}}}>Import campaign</button></details>}
      <p className="muted">Copy exported JSON somewhere safe. Backups include permanent progress and campaign alert acknowledgements, not the live game.</p>
    </section>
    {c&&<section className="panel campaign-delete" aria-label="Delete campaign">
      <div><h2>Delete campaign</h2><p className="muted">{game?.campaign?.campaignId===c.id?"Close or reset the linked game before deleting this campaign.":"Permanently removes this campaign's history, progress and campaign alert acknowledgements. Other campaigns and profiles are unaffected."}</p></div>
      <button type="button" className="secondary danger-text" disabled={!!error||game?.campaign?.campaignId===c.id} onClick={()=>{
        if(confirm('Permanently delete "'+c.name+'"? Its game history, permanent changes and campaign alert acknowledgements will be lost. Export a backup first if you want to keep them. This cannot be undone.')){
          if(save(()=>C.deleteCampaign(store,c.id,game)))setBackup("");
        }
      }}>Delete campaign</button>
    </section>}
  </div>;
}
