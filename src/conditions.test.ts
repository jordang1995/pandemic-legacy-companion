import { describe, it, expect } from "vitest";
import * as Q from "./conditions";
import * as A from "./alerts";
import * as E from "./engine";
import * as B from "./cubes";
import { configurationFromGame, newGameConfig } from "./configuration";
import { defaultNotifications } from "./notificationSettings";
import { draftFromTrigger, triggerFromDraft } from "./TriggerEditor";

const game = () => E.init({
  ...newGameConfig(configurationFromGame()), initialInfections:0, handSize:0,
  infectionMode:"physical", playerMode:"physical", cubeSettings:B.defaultCubeSettings(0),
});
const metric = (metric: keyof typeof Q.METRICS, value:number, comparison:"atLeast"|"atMost"|"equals"="atLeast"):Q.Condition => ({kind:"metric",metric,value,comparison});
const all = (...conditions:Q.Condition[]):Q.Trigger => ({kind:"all",conditions});

describe("shared condition evaluator",()=>{
  it("validates rules without treating manual, empty or unknown triggers as matches",()=>{
    const g=game();
    expect(Q.validTrigger({kind:"manual"})).toBe(true);
    expect(Q.matchesTrigger({kind:"manual"},g)).toBe(false);
    for(const kind of ["all","any"] as const) {
      expect(Q.validTrigger({kind,conditions:[]})).toBe(false);
      expect(Q.matchesTrigger({kind,conditions:[]},g)).toBe(false);
    }
    expect(Q.matchesTrigger(all(metric("epidemics",0,"equals")),g)).toBe(false);
    expect(Q.compareObservation(undefined,"atMost",0)).toBe(false);
    expect(Q.compareObservation(NaN,"equals",0)).toBe(false);
    expect(Q.matchesTrigger(all(metric("epidemics",0,"equals")))).toBe(false);
    expect(Q.validTrigger(all({...metric("epidemics",0),metric:"missing"} as unknown as Q.Condition))).toBe(false);
    E.finishSetup(g);
    expect(Q.matchesTrigger(all(metric("epidemics",0,"equals")),g)).toBe(true);
  });
  it("can evaluate a reusable objective-shaped rule and the identical alert trigger",()=>{
    const g=game(); E.finishSetup(g);
    const trigger=all({kind:"stage",value:"playing"},metric("curedDiseases",2));
    const objective={id:"objective",trigger,points:2};
    const definition={id:"custom",title:"Check",message:"Two statuses recorded.",trigger,lifetime:"game" as const};
    const store=A.saveCustomAlert(A.freshAlerts(),definition);
    g.boardState!.diseases={Blue:"cured",Yellow:"eradicated",Black:"uncured",Red:null};
    expect(Q.matchingRules([objective],g)).toEqual([]);
    expect(A.pendingAlerts(store,[],g).find(a=>a.definition.id==="custom")).toBeUndefined();
    g.boardState!.diseases.Red="uncured";
    expect(Q.matchingRules([objective],g)).toEqual([objective]);
    expect(A.pendingAlerts(store,[],g).find(a=>a.definition.id==="custom")?.definition.trigger).toEqual(trigger);
    expect(Q.matchesTrigger({kind:"any",conditions:[metric("curedDiseases",3),metric("eradicatedDiseases",1)]},g)).toBe(true);
  });
  it("shares raw outbreak limits across loss, board and notification checks without trusting unverified counts",()=>{
    const g=game(); E.finishSetup(g);
    B.setOutbreakCount(g,8); g.cubes!.needsReview=true;
    expect(Q.matchesTrigger(all(metric("outbreaks",8)),g)).toBe(false);
    expect(Q.matchesTrigger(all(metric("recordedOutbreaks",8)),g)).toBe(true);
    expect(Q.matchingRules(Q.configuredLossRules(g),g).map(r=>r.id)).toEqual(["outbreak-limit"]);
    expect(Q.boardLoss(g)).toBe(true);
    expect(B.cubeLoss(g)).toBe(true);
    expect(Q.lossReasons(g)).toEqual(["Outbreak limit reached (8 / 8)."]);
    expect(Q.systemFact("loss",g)).toBe(true);
    const preferences=defaultNotifications(); preferences.loss.enabled=false;
    g.config.notifications=preferences;
    expect(A.pendingAlerts(A.freshAlerts(),[],g).some(a=>a.definition.id==="loss")).toBe(false);
    expect(Q.boardLoss(g)).toBe(true);
    g.config.lossSettings={cubeSupply:true,outbreakLimit:null,playerDeck:true};
    expect(Q.lossReasons(g)).toEqual([]);
    expect(B.cubeLoss(g)).toBe(false);
  });
  it("uses draw shortage only for a required draw, never for a board stop",()=>{
    const g=game(); E.finishSetup(g);
    g.piles=[{remaining:1,epidemic:false}];
    expect(Q.matchesTrigger(all(metric("playerDrawShortage",0,"equals")),g)).toBe(false);
    E.beginPlayerDraw(g);
    expect(Q.matchingRules(Q.configuredLossRules(g),g).map(r=>r.id)).toEqual(["player-deck"]);
    expect(Q.boardLoss(g)).toBe(false);
    expect(Q.systemFact("loss",g)).toBe(true);
    g.guide!.drawn=1;
    expect(Q.lossReasons(g)).toEqual([]);
    g.piles[0].remaining=0;
    expect(Q.lossReasons(g)).toHaveLength(1);
    g.config.lossSettings={cubeSupply:true,outbreakLimit:8,playerDeck:false};
    expect(Q.lossReasons(g)).toEqual([]);
  });
  it("keeps trigger editor drafts independent of stored definitions",()=>{
    const original=all(metric("outbreaks",2));
    const draft=draftFromTrigger(original);
    expect(triggerFromDraft(draft)).toEqual(original);
    const manual={...draft,mode:"manual" as const};
    expect(triggerFromDraft(manual)).toEqual({kind:"manual"});
    expect(triggerFromDraft({...manual,mode:"all"})).toEqual(original);
    draft.conditions[0]=metric("outbreaks",3);
    expect(original).toEqual(all(metric("outbreaks",2)));
  });
});
