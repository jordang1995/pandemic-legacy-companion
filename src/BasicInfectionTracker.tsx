import React,{useState,useRef} from "react";
import * as E from "./engine";
import * as I from "./basicInfection";
import {CardPicker,CardProbabilityTable,Dot} from "./DeckWidgets";
import {downloadBackup} from "./backup";
import {readFile} from "./BackupDialog";
import {Modal} from "./Modal";

export const BASIC_MODE_KEY="pamdemic-workspace-mode-v1";
const cities=I.basicCities();
const byId=new Map(cities.map(c=>[c.id,c]));
const cards=(ids:string[])=>ids.map(id=>byId.get(id)!);
const name=(id:string)=>byId.get(id)!.name;

export function BasicInfectionTracker({onExit}:{onExit:()=>void}){
  const [initial]=useState(()=>{
    try{const raw=localStorage.getItem(I.BASIC_INFECTION_KEY);return {save:raw?I.restore(raw):I.fresh(),error:""};}
    catch(e){return {save:I.fresh(),error:(e as Error).message};}
  });
  const [save,setSave]=useState(initial.save);
  const [blocked,setBlocked]=useState(initial.error);
  const [error,setError]=useState("");
  const [persisted,setPersisted]=useState(true);
  const [backupOpen,setBackupOpen]=useState(false);
  const [candidate,setCandidate]=useState<I.InfectionSave>();
  const [backupError,setBackupError]=useState("");
  const backupSelection=useRef(0);
  const [horizon,setHorizon]=useState<number|null>(null);
  const [effect,setEffect]=useState<"none"|"remove"|"reveal">("none");
  const [observed,setObserved]=useState<string[]>([]);
  const [reordered,setReordered]=useState<string[]|null>(null);
  const s=save.state;
  const draws=horizon??I.infectionRate(s);
  const clearEffect=()=>{setEffect("none");setObserved([]);setReordered(null);};
  const persist=(next:I.InfectionSave)=>{
    try{localStorage.setItem(I.BASIC_INFECTION_KEY,JSON.stringify(next));setPersisted(true);}
    catch{setPersisted(false);}
    setSave(next);setError("");
  };
  const act=(label:string,fn:(state:I.InfectionState)=>void)=>{
    try{persist(I.commit(save,label,fn));clearEffect();}
    catch(e){setError((e as Error).message);}
  };
  const reset=()=>{
    if(!confirm("Reset only this infection tracker? Its observations and undo history will be cleared."))return;
    try{localStorage.setItem(I.BASIC_INFECTION_KEY,JSON.stringify(I.fresh()));setBlocked("");setPersisted(true);setSave(I.fresh());setError("");setHorizon(null);clearEffect();}
    catch{setError("Could not reset the saved infection tracker.");}
  };
  const closeBackup=()=>{backupSelection.current++;setCandidate(undefined);setBackupError("");setBackupOpen(false);};
  async function chooseBackup(file?:File){
    const id=++backupSelection.current;setCandidate(undefined);setBackupError("");
    if(!file)return;
    try{
      E.assert(file.size<=50*1024*1024,"Backup exceeds 50 MB.");
      const next=I.restore(await readFile(file));
      if(id===backupSelection.current)setCandidate(next);
    }catch(e){if(id===backupSelection.current)setBackupError((e as Error).message);}
  }
  const restoreBackup=()=>{
    if(!candidate||!confirm("Replace only the infection tracker with this backup?"))return;
    try{
      localStorage.setItem(I.BASIC_INFECTION_KEY,JSON.stringify(candidate));
      setSave(candidate);setBlocked("");setError("");setPersisted(true);setHorizon(null);clearEffect();closeBackup();
    }catch{setBackupError("Could not save the restored tracker. Existing data is unchanged.");}
  };
  const deckCount=E.infectionCount(s);
  const probabilities=cities.map(c=>({c,next:E.infectionProbability(s,c.id,1),phase:E.infectionProbability(s,c.id,draws)}));
  const revealState={layers:structuredClone(s.layers)};
  let eligible:string[]=[];
  if(effect==="reveal"){
    try{for(const id of observed)E.takeInfectionLayerEdge(revealState,"top",id);eligible=E.edgeCards(revealState,"top");}catch{/* Stale selection is cleared on action. */}
  }
  const showPile=(title:string,ids:string[],detail?:string,open=false)=><details className="layer" key={title} open={open}>
    <summary><strong>{title}</strong><span>{ids.length} cards</span>{detail&&<span className="muted">{detail}</span>}</summary>
    <div className="chips">{cards(ids).map(c=><span key={c.id}><Dot card={c}/>{c.name}</span>)}</div>
  </details>;
  return <>
    <div inert={backupOpen} aria-hidden={backupOpen||undefined}>
    <header className="header"><div className="header-inner">
      <div className="brand"><span className="brand-mark" aria-hidden="true">▱</span><div><div className="brand-title">Pamdemic</div><small>LOCAL · INFECTION TRACKER</small></div></div>
      <div className="header-actions">
        <button className="header-button" onClick={onExit}>Full game</button>
        <button className="header-button" onClick={()=>setBackupOpen(true)}>Tracker backup</button>
        {!blocked&&<><span className="save-status">{persisted?"● Saved locally":"⚠ Not saved"}</span><button className="header-button" disabled={!save.history.length} onClick={()=>{persist(I.undo(save));clearEffect();}}>↶ Undo</button></>}
        <button className="header-button" onClick={reset}>Reset</button>
      </div>
    </div></header>
    <main className="basic-infection-main">
      <div className="game-heading"><h1>Infection tracker</h1></div>
      {error&&<p role="alert" className="error">{error}</p>}
      {blocked?<section className="panel"><h2>Saved tracker could not be loaded</h2><p role="alert">{blocked}</p><p>Reset only if you want to replace this tracker save. Your full game is unaffected.</p></section>:<>
        {!persisted&&<p role="alert" className="error">Local storage is unavailable or full. Changes may be lost on reload.</p>}
        <div className="stats basic-infection-stats">
          <div><span>Infection deck</span><strong>{deckCount}</strong><small>{s.layers.length} layers</small></div>
          <div><span>Discard</span><strong>{s.discard.length}</strong></div>
          <div><span>Epidemics</span><strong>{s.epidemics}</strong></div>
          <div><span>Infection rate</span><strong>{I.infectionRate(s)}</strong></div>
        </div>
        <div className="two-col">
          <div className="column">
            <section className="panel action-panel">
              <div className="section-head"><h2>{s.step==="bottom"?"Record epidemic bottom card":s.step==="intensify"?"Intensify":"Record infection draw"}</h2>
                {s.step==="draw"&&<button className="secondary" disabled={!deckCount} onClick={()=>act("Begin epidemic",I.epidemic)}>Epidemic</button>}</div>
              {s.step==="intensify"?<>
                <p className="notice">Shuffle the physical discard onto the top of the infection deck, then confirm.</p>
                <button className="primary" onClick={()=>act("Intensify discard",I.intensify)}>Record intensify</button>
              </>:<CardPicker key={s.step} infectionOnly label={s.step==="bottom"?"Bottom card":"Top card"} cards={cards(E.edgeCards(s,s.step==="bottom"?"bottom":"top"))} onPick={id=>act((s.step==="bottom"?"Epidemic bottom: ":"Infection: ")+name(id),next=>I.record(next,id))}/>}
              {save.history.length>0&&<p className="muted" role="status">Last recorded: {save.history.at(-1)!.label}</p>}
            </section>
            <section className="panel">
              <h2>Deck effects</h2>
              <div className="actions">
                <button className="secondary" disabled={!s.discard.length} onClick={()=>{clearEffect();setEffect(effect==="remove"?"none":"remove");}}>Remove from discard</button>
                <button className="secondary" disabled={s.step!=="draw"||!deckCount} onClick={()=>{clearEffect();setEffect(effect==="reveal"?"none":"reveal");}}>Reveal / reorder top</button>
              </div>
              {effect==="remove"&&<CardPicker infectionOnly label="Discard" cards={cards(s.discard)} onPick={id=>act("Remove "+name(id),next=>I.remove(next,id))}/>}
              {effect==="reveal"&&<div className="effect">
                <h3>{reordered?"New top-to-bottom order":"Record revealed cards in order"}</h3>
                <ol className="ordered">{(reordered??observed).map((id,i)=><li key={id}><span>{name(id)}</span>{reordered&&<div>
                  <button className="secondary small" aria-label={"Move "+name(id)+" up"} disabled={i===0} onClick={()=>setReordered(a=>a!.map((v,j)=>j===i?a![i-1]:j===i-1?a![i]:v))}>↑</button>
                  <button className="secondary small" aria-label={"Move "+name(id)+" down"} disabled={i===reordered.length-1} onClick={()=>setReordered(a=>a!.map((v,j)=>j===i?a![i+1]:j===i+1?a![i]:v))}>↓</button>
                </div>}</li>)}</ol>
                {reordered?<button className="primary" onClick={()=>act("Record revealed order",next=>I.reveal(next,observed,reordered))}>Apply observed order</button>:<>
                  <CardPicker infectionOnly label="Revealed card" cards={cards(eligible)} onPick={id=>setObserved(a=>[...a,id])}/>
                  <button className="primary" disabled={!observed.length} onClick={()=>setReordered([...observed])}>Continue to reorder</button>
                </>}
                <button className="secondary" onClick={clearEffect}>Cancel</button>
              </div>}
            </section>
            <section className="panel">
              <div className="section-head"><h2>Infection layers</h2><span className="muted">Top → bottom</span></div>
              {!s.layers.length&&<p className="muted">Empty deck</p>}
              {s.layers.map((l,i)=>showPile(i===0?"Top":i===s.layers.length-1?"Bottom":"Layer "+(i+1),l.cards,l.known?"Known order":"Shuffled",i===0))}
              {showPile("Discard",s.discard)}
              {showPile("Removed",s.removed)}
            </section>
          </div>
          <div className="column">
            <section className="panel basic-probability-horizon">
              <label>Probability horizon
                <select value={horizon===null?"rate":horizon} onChange={e=>setHorizon(e.target.value==="rate"?null:Number(e.target.value))}>
                  <option value="rate">Current infection rate ({I.infectionRate(s)})</option>
                  {Array.from({length:48},(_,i)=><option key={i+1} value={i+1}>{i+1} {i===0?"draw":"draws"}</option>)}
                </select>
              </label>
            </section>
            <CardProbabilityTable cards={probabilities} hint="Chance of drawing each card next, or at least once in the selected number of draws. Assumes no intervening epidemic." phaseLabel={draws===1?"1 draw":draws+" draws"} pending={s.step!=="draw"}/>
          </div>
        </div>
      </>}
    </main>
    </div>
    {backupOpen&&<Modal labelId="infection-backup-title" onClose={closeBackup} className="backup-dialog">
      <div className="section-head"><h2 id="infection-backup-title">Infection tracker backup</h2><button className="secondary small" onClick={closeBackup}>Close</button></div>
      <p>Only infection observations and undo history are included. Full-game backups are separate.</p>
      <button className="primary" disabled={!!blocked} onClick={()=>{try{downloadBackup(JSON.stringify(save,null,2),"pamdemic-infection-tracker.json");setBackupError("");}catch(e){setBackupError((e as Error).message);}}}>Download tracker JSON</button>
      <section className="backup-section">
        <label>Tracker JSON file<input type="file" accept=".json,application/json" onChange={e=>void chooseBackup(e.target.files?.[0])}/></label>
        {candidate&&<><p role="status">Backup validated · {E.infectionCount(candidate.state)} cards in deck · {candidate.history.length} undo entries</p><button className="primary" onClick={restoreBackup}>Restore tracker backup</button></>}
        {backupError&&<p role="alert" className="error">{backupError}</p>}
      </section>
    </Modal>}
  </>;
}
