import {describe,it,expect} from "vitest";
import * as C from "./campaign";
import * as E from "./engine";
import {configurationFromGame,newGameConfig} from "./configuration";
import * as B from "./boardState";
const cfg=()=>configurationFromGame();
function start(s:C.CampaignStore){
  const conf=C.campaignConfiguration(cfg(),C.activeCampaign(s)!);
  const g=E.init({...newGameConfig(conf),initialInfections:0,handSize:0,cubeSettings:undefined});C.linkGame(g,C.activeCampaign(s)!);E.finishSetup(g);return g;
}
function review(s:C.CampaignStore,g:E.Game,outcome:C.Outcome="win"):C.Review {
  const c=C.activeCampaign(s)!;return {outcome,...C.nextProgress(c.month,c.attempt,outcome),funding:4,panic:C.mergePanic(c,g),notes:"Physical board checked"};
}
describe("campaign persistence",()=>{
  it("uses campaign panic and funding independently from profile defaults, with stable city names",()=>{
    const profile=cfg(),s=C.createCampaign(C.freshCampaigns(),"Jordan and Pam",profile),c=C.activeCampaign(s)!;
    expect(c.funding).toBe(4);
    const miami=profile.cities.find(city=>city.name==="Miami")!;
    c.panic.find(p=>p.city==="Miami")!.level=3;c.funding=4;
    const applied=C.campaignConfiguration(profile,c);
    expect(applied.boardSettings!.initialPanic[miami.id]).toBe(3);
    expect(applied.funding).toBe(4);
    expect(profile.boardSettings!.initialPanic[miami.id]).toBeUndefined();
    expect(profile.funding).toBe(0);
    const renamed={...profile,cities:profile.cities.map(city=>city.name==="Miami"?{...city,id:"different"}:city)};
    expect(C.campaignConfiguration(renamed,c).boardSettings!.initialPanic.different).toBe(3);
  });
  it("defaults only new campaigns to four funded events, independent of practice funding",()=>{
    const profile=cfg();profile.funding=6;
    let s=C.createCampaign(C.freshCampaigns(),"First",profile);
    expect(C.activeCampaign(s)!.funding).toBe(4);
    C.activeCampaign(s)!.funding=2;
    s=C.createCampaign(s,"Second",profile);
    expect(C.activeCampaign(s)!.funding).toBe(4);
    expect(C.restoreCampaigns(JSON.stringify(s)).campaigns[0].funding).toBe(2);
    expect(profile.funding).toBe(6);
  });
  it("commits each game once, advances only at review, and restores retained panic",()=>{
    const s=C.createCampaign(C.freshCampaigns(),"Campaign A",cfg()),g=start(s);
    const miami=g.config.cities.find(c=>c.name==="Miami")!.id;
    B.setPanic(g,miami,2);
    expect(C.activeCampaign(s)!.panic.find(p=>p.city==="Miami")!.level).toBe(0);
    const next=C.finishCampaignGame(s,g,review(s,g));
    expect(C.activeCampaign(next)!.month).toBe(2);
    expect(C.activeCampaign(next)!.history).toHaveLength(1);
    expect(C.recordedGame(C.activeCampaign(next),g)?.outcome).toBe("win");
    expect(()=>C.finishCampaignGame(next,g,review(next,g))).toThrow(/already recorded/);
    const restored=C.restoreCampaigns(JSON.stringify(next)),newGame=start(restored);
    expect(newGame.boardState!.panic[miami]).toBe(2);
    expect(newGame.config.events).toHaveLength(4);
    expect(newGame.campaign!.sessionId).not.toBe(g.campaign!.sessionId);
    expect(E.restore(JSON.stringify({version:1,game:g,history:[]})).game.campaign).toEqual(g.campaign);
  });
  it("retains unknown observations, isolates other campaigns, and exports/imports as a copy",()=>{
    let s=C.createCampaign(C.freshCampaigns(),"First",cfg());
    const first=C.activeCampaign(s)!;first.alerts.acknowledged.push("revealed");
    first.panic.find(p=>p.city==="Miami")!.level=2;
    const g=start(s);B.setPanic(g,g.config.cities.find(c=>c.name==="Miami")!.id,null);
    s=C.finishCampaignGame(s,g,review(s,g,"loss"));
    expect(C.activeCampaign(s)!.attempt).toBe(2);
    expect(C.activeCampaign(s)!.panic.find(p=>p.city==="Miami")!.level).toBe(2);
    const backup=C.exportCampaign(C.activeCampaign(s)!);
    s=C.createCampaign(s,"Second",cfg());
    expect(C.activeCampaign(s)!.alerts.acknowledged).toEqual([]);
    expect(C.activeCampaign(s)!.history).toEqual([]);
    s=C.importCampaign(s,backup);
    expect(C.activeCampaign(s)!.name).toBe("First (2)");
    expect(C.activeCampaign(s)!.alerts.acknowledged).toEqual(["revealed"]);
    expect(C.activeCampaign(s)!.history).toHaveLength(1);
    expect(s.campaigns).toHaveLength(3);
  });
  it("calculates funding and progression with configurable bounds and keeps fixed event preferences",()=>{
    const s=C.createCampaign(C.freshCampaigns(),"Rules",cfg()),c=C.activeCampaign(s)!,g=start(s);
    c.funding=4;
    expect(C.suggestedReview(c,g,"win",8)).toMatchObject({funding:2,month:2,attempt:1});
    expect(C.suggestedReview(c,g,"loss",8)).toMatchObject({funding:6,month:1,attempt:2});
    c.rules={attemptsPerMonth:3,winFundingChange:-5,lossFundingChange:9,minFunding:1,maxFunding:7};
    c.attempt=2;
    expect(C.suggestedReview(c,g,"loss",5)).toMatchObject({funding:5,month:1,attempt:3});
    expect(C.suggestedReview(c,g,"win",8)).toMatchObject({funding:1,month:2,attempt:1});
    const profile=cfg();profile.setupRandomization!.events=false;
    profile.fixedEvents=[profile.eventCatalogue[2]];
    const fixed=C.campaignConfiguration(profile,c).fixedEvents!;
    expect(fixed).toHaveLength(4);
    expect(fixed[0]).toBe(profile.eventCatalogue[2]);
    expect(C.restoreCampaigns(JSON.stringify(s)).campaigns[0].rules).toEqual(c.rules);
    c.rules.attemptsPerMonth=0;
    expect(()=>C.validateCampaign(c)).toThrow(/progression rules/);
  });
  it("rejects invalid or incompatible data without silently changing permanent state",()=>{
    const s=C.createCampaign(C.freshCampaigns(),"First",cfg()),c=C.activeCampaign(s)!;
    c.panic[0].level=6;
    expect(()=>C.campaignConfiguration(cfg(),c)).toThrow(/maximum/);
    expect(()=>C.restoreCampaigns(JSON.stringify({...s,activeId:"missing"}))).toThrow();
    expect(()=>C.importCampaign(s,'{"version":1,"campaign":{}}')).toThrow();
    expect(C.nextProgress(1,2,"loss")).toEqual({month:2,attempt:1,completed:false});
    expect(C.nextProgress(12,2,"win").completed).toBe(true);
  });
});

describe("campaign deletion",()=>{
  it("removes only the selected campaign and clears the active selection when needed",()=>{
    const first=C.createCampaign(C.freshCampaigns(),"Keep",cfg()),keep=C.activeCampaign(first)!;
    const s=C.createCampaign(first,"Delete",cfg()),remove=C.activeCampaign(s)!;
    remove.alerts.acknowledged.push("old");
    const result=C.deleteCampaign(s,remove.id);
    expect(result.activeId).toBeNull();
    expect(result.campaigns).toEqual([keep]);
    expect(s.campaigns).toHaveLength(2);
    expect(C.restoreCampaigns(JSON.stringify(result))).toEqual(result);
    expect(C.deleteCampaign(s,keep.id).activeId).toBe(remove.id);
    expect(()=>C.deleteCampaign(s,"missing")).toThrow(/not found/);
  });
  it("refuses to delete a campaign with a linked game, including after recording its result",()=>{
    const s=C.createCampaign(C.freshCampaigns(),"Linked",cfg()),c=C.activeCampaign(s)!,g=start(s);
    expect(()=>C.deleteCampaign(s,c.id,g)).toThrow(/linked game/);
    const done=C.finishCampaignGame(s,g,review(s,g));
    expect(()=>C.deleteCampaign(done,c.id,g)).toThrow(/linked game/);
    expect(C.deleteCampaign(done,c.id).campaigns).toEqual([]);
  });
});
