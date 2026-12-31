import {describe,it,expect} from "vitest";
import * as BK from "./backup";
import * as E from "./engine";
import * as P from "./profiles";
import * as C from "./campaign";
import * as A from "./alerts";
import * as R from "./boardState";
import {CONFIGURATION_KEY,configurationFromGame,newGameConfig} from "./configuration";

const date="2026-12-30T19:00:00.000Z";
function fixture(): BK.BackupState {
  const config=configurationFromGame();
  const profiles=P.saveProfile(P.restoreProfiles(null,config),{...config,actionsPerTurn:6},"Longer turns");
  let campaigns=C.createCampaign(C.freshCampaigns(),"Campaign A",config);
  campaigns=C.createCampaign(campaigns,"Campaign B",config);
  const campaign=C.activeCampaign(campaigns)!;
  campaign.alerts.acknowledged.push("campaign-note");
  campaign.panic[0].level=2;
  let save=E.fresh(newGameConfig(C.campaignConfiguration(config,campaign),["Jordan","Pam"]));
  C.linkGame(save.game,campaign);
  save=E.commit(save,"Initial infections",E.drawDigitalInitialInfections);
  save=E.commit(save,"Starting hands",E.dealDigitalStartingHands);
  save=E.commit(save,"Start game",E.finishSetup);
  save=E.commit(save,"Panic correction",g=>R.setPanic(g,g.config.cities[1].id,3));
  const alert:A.CustomAlert={id:"manual-warning",title:"Remember",message:"Check physical board",trigger:{kind:"manual"},lifetime:"reusable"};
  let alerts=A.saveCustomAlert(A.freshAlerts(),alert);
  alerts=A.triggerAlert(alerts,{source:"custom",definition:alert});
  return {save,profiles,campaigns,alerts,automaticSetupPaused:true};
}
function storage(initial: Record<string,string>={},failKey?:string){
  const values=new Map(Object.entries(initial));
  return {values,
    getItem:(key:string)=>values.get(key)??null,
    setItem:(key:string,value:string)=>{if(key===failKey)throw Error("Storage quota"); values.set(key,value);},
    removeItem:(key:string)=>{values.delete(key);}};
}

describe("whole workspace backup",()=>{
  it("round-trips game state, hidden decks, every undo snapshot, profiles, campaigns and alert progress",()=>{
    const state=fixture(),raw=BK.exportBackup(state,[],date);
    expect(JSON.parse(raw).save.version).toBe(2);
    const restored=BK.parseBackup(raw);
    expect(restored).toEqual({...state,save:E.restore(E.serializeSave(state.save!)),exportedAt:date});
    for(let i=0;i<state.save!.history.length;i++)
      expect(E.rewind(restored.save!,i)).toEqual(E.rewind(E.restore(E.serializeSave(state.save!)),i));
    expect(A.pendingAlerts(restored.alerts,[],restored.save!.game).map(x=>x.definition.id)).toContain("manual-warning");
    expect(BK.backupFilename(new Date(date))).toBe("pamdemic-backup-2026-12-30T19-00-00-000Z.json");
  });
  it("replaces all stored sections after validation, and supports a workspace without an active game",()=>{
    const state=fixture(),s=storage({[E.STORAGE_KEY]:"old-game",unrelated:"keep"});
    const result=BK.restoreBackup(s,BK.exportBackup(state,[],date));
    expect(E.restore(s.getItem(E.STORAGE_KEY)!)).toEqual(result.save);
    expect(C.restoreCampaigns(s.getItem(C.CAMPAIGN_KEY)!)).toEqual(result.campaigns);
    expect(A.restoreAlerts(s.getItem(A.ALERT_STORAGE_KEY)!)).toEqual(result.alerts);
    expect(JSON.parse(s.getItem(P.PROFILES_KEY)!)).toEqual(result.profiles);
    expect(JSON.parse(s.getItem(CONFIGURATION_KEY)!)).toEqual(P.activeProfile(result.profiles).configuration);
    BK.restoreBackup(s,BK.exportBackup({...state,save:null}));
    expect(s.getItem(E.STORAGE_KEY)).toBeNull();
    expect(s.getItem("unrelated")).toBe("keep");
  });
  it("rejects malformed or unsupported files and invalid sections without touching any stored value",()=>{
    const state=fixture(),raw=BK.exportBackup(state,[],date);
    const invalid=[
      "broken json",JSON.stringify({version:2}),JSON.stringify({...JSON.parse(raw),version:99}),
      JSON.stringify({...JSON.parse(raw),save:{version:1,game:{},history:[]}}),
      JSON.stringify({...JSON.parse(raw),profiles:{activeId:"missing",custom:[]}}),
      JSON.stringify({...JSON.parse(raw),campaigns:C.freshCampaigns()}),
      JSON.stringify({...JSON.parse(raw),alerts:{version:1}}),
      BK.exportBackup(state,[{section:"Game",error:"Bad save",raw:"broken"}],date),
    ];
    const badHistory=JSON.parse(raw);
    badHistory.save.history[0].delta=["unknown"];
    invalid.push(JSON.stringify(badHistory));
    const s=storage({[E.STORAGE_KEY]:"original",[C.CAMPAIGN_KEY]:"campaign"});
    const before=[...s.values];
    for(const text of invalid){
      expect(()=>BK.restoreBackup(s,text)).toThrow();
      expect([...s.values]).toEqual(before);
    }
  });
  it("rolls back the original strings if a write fails partway through restoration",()=>{
    const original={[E.STORAGE_KEY]:"original",[C.CAMPAIGN_KEY]:"campaign",[P.PROFILES_KEY]:"profiles"};
    const s=storage(original,C.CAMPAIGN_KEY);
    expect(()=>BK.restoreBackup(s,BK.exportBackup(fixture()))).toThrow(/previous saved data is unchanged/);
    expect(Object.fromEntries(s.values)).toEqual(original);
  });
});
