import {describe,it,expect} from "vitest";
import * as O from "./objectives";
import * as E from "./engine";
import * as B from "./cubes";
import * as A from "./alerts";
import * as C from "./campaign";
import * as T from "./actions";
import * as BK from "./backup";
import * as P from "./profiles";
import {configurationFromGame,newGameConfig} from "./configuration";
import {defaultNotifications} from "./notificationSettings";

const manual=(id:string,required=true):O.Objective=>({id,title:id,required,notify:true,trigger:{kind:"manual"}});
const automatic:O.Objective={id:"auto",title:"Observed progress",required:false,notify:true,trigger:{kind:"all",conditions:[{kind:"metric",metric:"curedDiseases",comparison:"atLeast",value:1}]}};
const config=()=>({...newGameConfig(configurationFromGame()),initialInfections:0,handSize:0,playerMode:"physical" as const,cubeSettings:B.defaultCubeSettings(0)});
function setup(s:O.ObjectiveSettings){const save=E.fresh({...config(),objectiveSettings:s});return E.commit(save,"Start",E.finishSetup);}
describe("configurable objectives and victory",()=>{
  it("requires both a configured total and every mandatory objective; no implicit win",()=>{
    let save=setup({objectives:[manual("required"),manual("optional",false),automatic],requiredCount:2});
    save=E.commit(save,"Optional",g=>O.setManualObjective(g,"optional",true));
    save=E.commit(save,"Observed",g=>{g.boardState!.diseases.Blue="cured";});
    expect(O.summary(save.game)).toMatchObject({completed:2,mandatoryRemaining:1});
    expect(O.victory(save.game)).toBe(false);
    save=E.commit(save,"Mandatory",g=>O.setManualObjective(g,"required",true));
    expect(O.outcome(save.game)).toBe("win");
    expect(T.canRecordActions(save.game)).toBe(false);
    expect(()=>E.beginPlayerDraw(save.game)).toThrow(/victory/);
    expect(O.outcome(E.rewind(save,save.history.length-1).game)).toBeUndefined();
    expect(O.outcome(E.restore(E.serializeSave(save)).game)).toBe("win");
    save.game.config.objectiveSettings!.requiredCount=null;
    expect(O.victory(save.game)).toBe(false);
  });
  it("treats unknown observations as unknown and prioritizes loss over simultaneous victory",()=>{
    const g=setup({objectives:[automatic],requiredCount:1}).game;
    g.boardState!.diseases.Blue=null;
    expect(O.objectiveProgress(g,automatic)).toEqual({complete:false,conditions:[false]});
    g.boardState!.diseases.Blue="cured";
    g.cubes!.needsReview=true;expect(O.victory(g)).toBe(false);
    g.cubes!.needsReview=false;
    expect(O.victory(g)).toBe(true);
    B.setOutbreakCount(g,8);expect(O.outcome(g)).toBe("loss");
    expect(A.pendingAlerts(A.freshAlerts(),[],g).map(a=>a.definition.id)).toContain("loss");
    expect(A.pendingAlerts(A.freshAlerts(),[],g).map(a=>a.definition.id)).not.toContain("win");
  });
  it("uses independent recurring completion notifications and configurable victory messaging",()=>{
    const g=setup({objectives:[manual("a"),manual("b")],requiredCount:2}).game;
    O.setManualObjective(g,"a",true);
    let store=A.freshAlerts();
    let pending=A.pendingAlerts(store,[],g);expect(pending.map(a=>a.definition.id)).toEqual(["objective:a"]);
    store=A.acknowledgeAlert(store,pending[0]);expect(A.pendingAlerts(store,[],g)).toEqual([]);
    O.setManualObjective(g,"a",false);store=A.syncSystemAlerts(store,g);
    O.setManualObjective(g,"a",true);expect(A.pendingAlerts(store,[],g)[0].definition.id).toBe("objective:a");
    store=A.acknowledgeAlert(store,A.pendingAlerts(store,[],g)[0]);
    O.setManualObjective(g,"b",true);
    expect(A.pendingAlerts(store,[],g).map(a=>a.definition.id)).toEqual(["win"]);
    g.config.notifications=defaultNotifications();g.config.notifications.win.enabled=false;
    expect(O.victory(g)).toBe(true);
    expect(A.pendingAlerts(store,[],g).map(a=>a.definition.id)).toEqual(["objective:b"]);
  });
  it("does not cut off a paired digital draw mid-transaction and never wins before setup",()=>{
    const c={...config(),playerMode:"digital" as const,objectiveSettings:{objectives:[{...automatic,trigger:{kind:"all" as const,conditions:[{kind:"metric" as const,metric:"playerDrawn" as const,comparison:"atLeast" as const,value:1}]}}],requiredCount:1}};
    const g=E.init(c);expect(O.victory(g)).toBe(false);E.finishSetup(g);
    E.beginPlayerDraw(g);const cards=E.drawDigitalPlayerCards(g,g.guide!.player);
    expect(cards).toHaveLength(2);expect(g.playerDrawn).toBe(2);
    if(g.pending===0) expect(O.victory(g)).toBe(true);
    else expect(O.victory(g)).toBe(false);
  });
  it("rejects malformed, duplicate, and self-referential objectives and invalid saved completion IDs",()=>{
    expect(O.validObjectives({objectives:[],requiredCount:1})).toBe(false);
    expect(O.validObjectives({objectives:[manual("x"),manual("x")],requiredCount:1})).toBe(false);
    for(const trigger of [{kind:"all",conditions:[{kind:"fact",value:"win"}]},{kind:"all",conditions:[{kind:"metric",metric:"completedObjectives",comparison:"atLeast",value:1}]},{kind:"all",conditions:[{kind:"objective-complete",id:"x"}]}] as O.Objective["trigger"][])
      expect(O.validObjectives({objectives:[{...automatic,trigger}],requiredCount:1})).toBe(false);
    const save=setup({objectives:[manual("x")],requiredCount:1});save.game.manualObjectives=["bad"];
    expect(()=>E.restore(JSON.stringify(save))).toThrow(/objective/i);
  });
  it("persists campaign-specific definitions and recorded results, not game-only edits or completion",()=>{
    const profile={...configurationFromGame(),objectiveSettings:{objectives:[manual("profile")],requiredCount:1}};
    let campaigns=C.createCampaign(C.freshCampaigns(),"Our campaign",profile);
    let campaign=C.activeCampaign(campaigns)!;
    campaign={...campaign,objectiveSettings:{objectives:[manual("campaign")],requiredCount:1}};
    campaigns=C.putCampaign(campaigns,campaign);
    const c=C.campaignConfiguration(profile,campaign);
    let save=E.fresh({...newGameConfig(c),initialInfections:0,handSize:0,cubeSettings:B.defaultCubeSettings(0)});
    C.linkGame(save.game,campaign);save=E.commit(save,"Start",E.finishSetup);
    save=E.commit(save,"Local",g=>O.replaceObjectives(g,{objectives:[...O.settings(g).objectives,manual("local",false)],requiredCount:1}));
    save=E.commit(save,"Complete",g=>O.setManualObjective(g,"campaign",true));
    const profiles=P.saveProfile(P.restoreProfiles(null,configurationFromGame()),profile,"Objective profile");
    const backup=BK.parseBackup(BK.exportBackup({save,profiles,campaigns,alerts:A.freshAlerts(),automaticSetupPaused:false}));
    expect(backup.save!.game.manualObjectives).toEqual(["campaign"]);
    campaigns=C.finishCampaignGame(backup.campaigns,backup.save!.game,C.suggestedReview(campaign,save.game,"win",profile.eventCatalogue.length));
    const next=C.activeCampaign(campaigns)!;
    expect(next.history[0].objectives).toEqual([{title:"campaign",required:true,complete:true},{title:"local",required:false,complete:false}]);
    const newGame=E.init(newGameConfig(C.campaignConfiguration(profile,next)));
    expect(O.settings(newGame).objectives.map(o=>o.id)).toEqual(["campaign"]);
    expect(newGame.manualObjectives).toBeUndefined();
  });
});
