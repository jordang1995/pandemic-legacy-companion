import React,{useState} from "react";
import type {Configuration} from "./configuration";
import type {Game} from "./engine";
import * as C from "./campaign";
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
    <PanicEditor config={config} panic={draft.panic} onChange={panic=>setDraft({...draft,panic})}/>
    {error&&<p className="error" role="alert">{error}</p>}
    <button className="primary" disabled={!dirty} onClick={()=>{try{C.validateCampaign(draft);if(onSave(draft))setError("");}catch(e){setError((e as Error).message);}}}>Save campaign changes</button>
  </section>;
}
function FinishReview({campaign,game,config,onFinish}:{campaign:C.Campaign;game:Game;config:Configuration;onFinish:(r:C.Review)=>boolean}) {
  const [outcome,setOutcome]=useState<C.Outcome|"">(lossReasons(game).length?"loss":"");
  const [draft,setDraft]=useState<C.Review>(()=>({outcome:"loss",...(lossReasons(game).length?C.nextProgress(campaign.month,campaign.attempt,"loss"):{month:campaign.month,attempt:campaign.attempt,completed:false}),funding:campaign.funding,panic:C.mergePanic(campaign,game),notes:""}));
  const [confirmed,setConfirmed]=useState(false);
  const [error,setError]=useState("");
  const affected=draft.panic.filter(p=>p.level!==(campaign.panic.find(x=>x.city===p.city)?.level??0));
  return <section className="panel campaign-review">
    <h2>End-of-game review</h2>
    <p>{label(game.campaign!.month,game.campaign!.attempt)} · {game.config.players.join(" & ")}</p>
    <p className="muted">Choose the actual physical outcome. Review and confirm the permanent changes before recording this game.</p>
    <div className="selectable board-state-choices" role="group" aria-label="Game outcome">{(["win","loss"] as const).map(o=><button type="button" key={o} aria-pressed={outcome===o} onClick={()=>{setOutcome(o);setDraft({...draft,outcome:o,...C.nextProgress(campaign.month,campaign.attempt,o)});setConfirmed(false);}}>{o==="win"?"Win":"Loss"}</button>)}</div>
    {game.cubes?.needsReview&&<p className="notice">Cube reconciliation is pending. Verify the physical panic stickers before saving campaign progress.</p>}
    {(!game.boardState||Object.values(game.boardState.panic).some(n=>n===null))&&<p className="notice">Some live panic values are unknown. Existing campaign values were retained for those cities; correct them from the physical board below.</p>}
    <h3>Next game</h3>
    <ProgressFields {...draft} onChange={fields=>{setDraft({...draft,...fields});setConfirmed(false);}}/>
    <p className="muted">The next month and attempt are suggestions. Match the physical campaign record, including funding.</p>
    {!!affected.length&&<div className="campaign-changes"><strong>Panic changes</strong>{affected.map(p=><div key={p.city}>{p.city}: {campaign.panic.find(x=>x.city===p.city)?.level??0} → {p.level}</div>)}</div>}
    <PanicEditor config={config} panic={draft.panic} onChange={panic=>{setDraft({...draft,panic});setConfirmed(false);}}/>
    <label>Game notes (optional)<textarea value={draft.notes} onChange={e=>setDraft({...draft,notes:e.target.value})}/></label>
    <label className="check"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>Outcome, progression, funding and permanent panic match the physical campaign.</label>
    {error&&<p className="error" role="alert">{error}</p>}
    <button type="button" className="primary" disabled={!outcome||!confirmed||!!game.pendingEvent} onClick={()=>{try{if(onFinish({...draft,outcome:outcome as C.Outcome}))setError("");}catch(e){setError((e as Error).message);}}}>Record game &amp; save campaign</button>
  </section>;
}
export function CampaignPanel({store,config,game,error,onSave,onNext}:{store:C.CampaignStore;config:Configuration;game?:Game;error:string;onSave:Update;onNext:()=>void}) {
  const [name,setName]=useState("");
  const [localError,setLocalError]=useState("");
  const [backup,setBackup]=useState("");
  const [importText,setImportText]=useState("");
  const [review,setReview]=useState(false);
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
        <label>Active campaign<select value={store.activeId??""} disabled={!!error} onChange={e=>{setBackup("");setReview(false);save(()=>({...store,activeId:e.target.value||null}));}}><option value="">Practice game (no campaign)</option>{store.campaigns.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <div className="campaign-create"><label>New campaign name<input value={name} onChange={e=>setName(e.target.value)} placeholder="Our campaign"/></label><button className="secondary" disabled={!!error||!name.trim()} onClick={()=>{if(save(()=>C.createCampaign(store,name,config))){setName("");setBackup("");}}}>Create campaign</button></div>
        <p className="muted">A new campaign starts in January, attempt 1, with funding and city panic copied once from the selected profile.</p>
      </>}
      {c&&<div className="campaign-summary"><span>Funding <strong>{c.funding}</strong></span><span>Games <strong>{c.history.length}</strong></span><span>Wins <strong>{c.history.filter(h=>h.outcome==="win").length}</strong></span><span>Losses <strong>{c.history.filter(h=>h.outcome==="loss").length}</strong></span></div>}
      {game?.campaign&&c&&!recorded&&<><p className="muted">Linked game: {label(game.campaign.month,game.campaign.attempt)}. Campaign selection is locked until the game is recorded or reset.</p>{game.ready&&!review&&<button className="primary" disabled={!!error||!!game.pendingEvent} onClick={()=>setReview(true)}>Finish campaign game</button>}</>}
      {recorded&&<div className="notice"><strong>Game saved · {recorded.outcome==="win"?"Win":"Loss"}</strong><p>The permanent changes were recorded once. This game is closed.</p><button className="primary" onClick={onNext}>{c?.completed?"Return to setup":"Start next game"}</button></div>}
      {localError&&<p role="alert" className="error">{localError}</p>}
    </section>
    {c&&!game&&!error&&<CampaignEdit key={c.id+JSON.stringify([c.month,c.attempt,c.completed,c.funding,c.panic,c.name])} campaign={c} config={config} onSave={draft=>save(()=>C.putCampaign(store,{...draft,history:c.history,alerts:c.alerts}))}/>}
    {c&&game?.campaign&&game.ready&&!recorded&&review&&!error&&<FinishReview campaign={c} game={game} config={{...config,cities:game.config.cities,boardSettings:game.config.boardSettings}} onFinish={r=>save(()=>C.finishCampaignGame(store,game,r))}/>}
    {c&&<section className="panel"><h2>Game history</h2>{!c.history.length?<p className="muted">No finished games yet.</p>:<ol className="campaign-history">{[...c.history].reverse().map(h=><li key={h.sessionId}><div className="section-head"><strong>{label(h.month,h.attempt)}</strong><span className={"pill "+(h.outcome==="loss"?"danger-text":"")}>{h.outcome==="win"?"Win":"Loss"}</span></div><small>{h.players.join(" & ")} · {new Date(h.finishedAt).toLocaleDateString()}</small>{h.notes&&<p>{h.notes}</p>}<details><summary>Permanent state after game</summary><p>Funding: {h.funding}</p><p>{h.panic.filter(p=>p.level>0).map(p=>p.city+" "+p.level).join(" · ")||"No nonzero panic"}</p></details></li>)}</ol>}</section>}
    <section className="panel"><h2>Campaign backup</h2>
      {c&&<><button className="secondary" onClick={()=>setBackup(C.exportCampaign(c))}>Export campaign</button>{backup&&<label>Campaign backup JSON<textarea rows={6} readOnly value={backup} onFocus={e=>e.target.select()}/></label>}</>}
      {!game&&!error&&<details><summary>Import campaign backup</summary><p className="muted">Imports as a separate campaign; existing campaigns are not overwritten.</p><label>Paste backup JSON<textarea value={importText} onChange={e=>setImportText(e.target.value)}/></label><button className="secondary" disabled={!importText.trim()} onClick={()=>{if(save(()=>C.importCampaign(store,importText))){setImportText("");setBackup("");}}}>Import campaign</button></details>}
      <p className="muted">Copy exported JSON somewhere safe. Backups include permanent progress and campaign alert acknowledgements, not the live game.</p>
    </section>
  </div>;
}
