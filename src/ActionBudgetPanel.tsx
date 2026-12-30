import React,{useState} from "react";
import type {Game} from "./engine";
import * as T from "./actions";
type Action=(label:string,fn:(g:Game)=>void)=>void;

function UnknownBudget({g,act}:{g:Game;act:Action}) {
  const summary=T.actionSummary(g)!;
  const [spent,setSpent]=useState(0);
  const [bonus,setBonus]=useState(summary.bonus);
  const valid=Number.isInteger(spent)&&spent>=0&&Number.isInteger(bonus)&&bonus>=0&&summary.base+bonus<=T.MAX_ACTION_COUNT&&spent<=summary.base+bonus;
  return <div className="action-budget-unknown">
    <p className="muted">This turn's earlier actions weren't tracked. Match the physical turn to enable the counter, or finish without entering a count.</p>
    <div className="action-budget-fields">
      <label>Actions already spent<input type="number" min={0} max={summary.base+bonus} value={spent} onChange={e=>setSpent(Number(e.target.value))}/></label>
      <label>Bonus actions this turn<input type="number" min={0} max={T.MAX_ACTION_COUNT-summary.base} value={bonus} onChange={e=>setBonus(Number(e.target.value))}/></label>
    </div>
    <button type="button" className="secondary" disabled={!valid||!T.canRecordActions(g)} onClick={()=>act("Record observed action budget",n=>T.correctActionBudget(n,spent,bonus))}>Set action count</button>
  </div>;
}

export function ActionBudgetPanel({g,act}:{g:Game;act:Action}) {
  const summary=T.actionSummary(g);
  if(!summary)return null;
  const enabled=T.canRecordActions(g);
  const {base,bonus,spent,total,remaining}=summary;
  return <div className="turn-action-budget" aria-label="Action budget" role="region">
    <div className="action-budget-overview">
      <div><span className="action-budget-caption">Actions remaining</span><strong className="action-budget-number" role="status" aria-label="Actions remaining">{remaining??"—"}<small> / {total}</small></strong></div>
      <div className="action-budget-totals"><span>Base <strong>{base}</strong></span><span>Bonus <strong>{bonus}</strong></span><span>Spent <strong>{spent??"—"}</strong></span></div>
    </div>
    {remaining!==null&&<div className="action-budget-meter" aria-hidden="true"><span style={{width:(total?100*remaining/total:0)+"%"}}/></div>}
    {spent===null?<UnknownBudget g={g} act={act}/>:<>
      <div className="action-budget-buttons">
        <button type="button" className="secondary" disabled={!enabled||spent===0} onClick={()=>act("Restore one spent action",T.restoreAction)}>+ Restore action</button>
        <button type="button" className="primary" disabled={!enabled||remaining===0} onClick={()=>act("Spend one observed action",n=>T.performAction(n,1))}>− Spend action</button>
      </div>
      <details className="action-budget-adjust">
        <summary>Adjust bonus actions</summary>
        <div className="action-budget-bonus"><span>Bonus this turn <strong>{bonus}</strong></span>
          <button type="button" className="secondary small" aria-label="Remove bonus action" disabled={!enabled||bonus===0||remaining===0} onClick={()=>act("Remove one bonus action",n=>T.changeBonusActions(n,-1))}>−</button>
          <button type="button" className="secondary small" aria-label="Add bonus action" disabled={!enabled||total>=T.MAX_ACTION_COUNT} onClick={()=>act("Add one bonus action",n=>T.changeBonusActions(n,1))}>+</button>
        </div>
      </details>
    </>}
  </div>;
}
