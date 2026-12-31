// Campaign data is separate from profiles and live game snapshots.
import * as O from "./objectives";
import type { Configuration } from "./configuration";
import type { Game } from "./engine";
import type { AlertStore } from "./alerts";
import { defaultBoardSettings } from "./boardState";

export const DEFAULT_CAMPAIGN_FUNDING = 4;
export const CAMPAIGN_KEY = "pamdemic-campaigns-v1";
export const MONTHS = ["January","February","March","April","May","June","July","August","September","October","November","December"];
export type CampaignLink = {campaignId:string; sessionId:string; month:number; attempt:number};
export type PanicEntry = {city:string; level:number};
export type Outcome = "win"|"loss";
export type CampaignRules = {attemptsPerMonth:number;winFundingChange:number;lossFundingChange:number;minFunding:number;maxFunding:number};
export const defaultCampaignRules=():CampaignRules=>({attemptsPerMonth:2,winFundingChange:-2,lossFundingChange:2,minFunding:0,maxFunding:10});
export const campaignRules=(c:Campaign):CampaignRules=>c.rules??defaultCampaignRules();
function validRules(r:CampaignRules) {
  return r&&validNumber(r.attemptsPerMonth,1,99)&&validNumber(r.winFundingChange,-999,999)&&validNumber(r.lossFundingChange,-999,999)&&validNumber(r.minFunding,0,999)&&validNumber(r.maxFunding,r.minFunding,999);
}
export type CampaignGame = {
  sessionId:string; month:number; attempt:number; outcome:Outcome; finishedAt:string;
  players:string[]; notes:string; panic:PanicEntry[]; funding:number;
  objectives?:{title:string;complete:boolean;required:boolean}[];
};
export type Campaign = {
  id:string; name:string; month:number; attempt:number; completed:boolean; funding:number;
  rules?:CampaignRules; objectiveSettings?:O.ObjectiveSettings; panic:PanicEntry[]; history:CampaignGame[]; alerts:AlertStore["campaign"];
};
export type CampaignStore = {version:1; activeId:string|null; campaigns:Campaign[]};
const validNumber=(n:unknown,min:number,max:number)=>typeof n==="number"&&Number.isSafeInteger(n)&&n>=min&&n<=max;
const nonempty=(s:unknown):s is string=>typeof s==="string"&&!!s.trim();
const cityKey=(s:string)=>s.trim().toLowerCase();
function requireValid(ok:unknown,message="Invalid campaign data."):asserts ok {if(!ok)throw Error(message);}
function validPanic(p:PanicEntry[]) {
  return Array.isArray(p)&&p.every(x=>x&&nonempty(x.city)&&validNumber(x.level,0,99))&&new Set(p.map(x=>cityKey(x.city))).size===p.length;
}
function validProgress(p:AlertStore["campaign"]) {
  return p&&[p.manual,p.acknowledged].every(a=>Array.isArray(a)&&a.every(nonempty)&&new Set(a).size===a.length);
}
export function validateLink(l:CampaignLink) {
  requireValid(l&&nonempty(l.campaignId)&&nonempty(l.sessionId)&&validNumber(l.month,1,12)&&validNumber(l.attempt,1,99),"Invalid campaign game link.");
}
export function validateCampaign(c:Campaign) {
  requireValid(c&&nonempty(c.id)&&nonempty(c.name)&&validNumber(c.month,1,12)&&validNumber(c.attempt,1,99)&&typeof c.completed==="boolean"&&validNumber(c.funding,0,999)&&validPanic(c.panic)&&validProgress(c.alerts)&&Array.isArray(c.history));
  requireValid(c.rules===undefined||validRules(c.rules),"Invalid campaign progression rules.");
  requireValid(c.objectiveSettings===undefined||O.validObjectives(c.objectiveSettings),"Invalid campaign objective definitions.");
  for(const h of c.history) {
    requireValid(h&&nonempty(h.sessionId)&&validNumber(h.month,1,12)&&validNumber(h.attempt,1,99)&&["win","loss"].includes(h.outcome)&&typeof h.finishedAt==="string"&&Number.isFinite(Date.parse(h.finishedAt))&&Array.isArray(h.players)&&h.players.every(nonempty)&&typeof h.notes==="string"&&validPanic(h.panic)&&validNumber(h.funding,0,999));
    requireValid(h.objectives===undefined||Array.isArray(h.objectives)&&h.objectives.every(o=>o&&nonempty(o.title)&&typeof o.complete==="boolean"&&typeof o.required==="boolean"),"Invalid recorded objectives.");
  }
  requireValid(new Set(c.history.map(h=>h.sessionId)).size===c.history.length);
}
export const freshCampaigns=():CampaignStore=>({version:1,activeId:null,campaigns:[]});
export function restoreCampaigns(raw:string):CampaignStore {
  const s=JSON.parse(raw) as CampaignStore;
  requireValid(s&&s.version===1&&Array.isArray(s.campaigns));
  for(const c of s.campaigns)validateCampaign(c);
  requireValid(new Set(s.campaigns.map(c=>c.id)).size===s.campaigns.length&&(s.activeId===null||s.campaigns.some(c=>c.id===s.activeId)));
  return s;
}
export const activeCampaign=(s:CampaignStore)=>s.campaigns.find(c=>c.id===s.activeId);
export function putCampaign(s:CampaignStore,c:Campaign):CampaignStore {
  validateCampaign(c);
  requireValid(s.campaigns.some(x=>x.id===c.id),"Campaign not found.");
  return {...s,campaigns:s.campaigns.map(x=>x.id===c.id?structuredClone(c):x)};
}
/** Delete only the selected campaign's permanent data. A linked save must
 * be closed or reset first, even if its result has already been recorded. */
export function deleteCampaign(s:CampaignStore,id:string,game?:Game):CampaignStore {
  requireValid(s.campaigns.some(c=>c.id===id),"Campaign not found.");
  requireValid(game?.campaign?.campaignId!==id,"Close or reset the linked game before deleting this campaign.");
  return {...s,activeId:s.activeId===id?null:s.activeId,campaigns:s.campaigns.filter(c=>c.id!==id)};
}
export function createCampaign(s:CampaignStore,name:string,config:Configuration):CampaignStore {
  requireValid(nonempty(name),"Enter a campaign name.");
  requireValid(!s.campaigns.some(c=>cityKey(c.name)===cityKey(name)),"A campaign with that name already exists.");
  const c:Campaign={id:crypto.randomUUID(),name:name.trim(),month:1,attempt:1,completed:false,funding:DEFAULT_CAMPAIGN_FUNDING,
    rules:defaultCampaignRules(),panic:config.cities.map(city=>({city:city.name,level:config.boardSettings?.initialPanic[city.id]??0})),history:[],alerts:{manual:[],acknowledged:[]}};
  validateCampaign(c);
  return {...s,activeId:c.id,campaigns:[...s.campaigns,c]};
}
// Name matching prevents a regenerated city ID from misapplying permanent data.
// An incompatible profile must be corrected explicitly instead of silently dropping a city.
export function campaignConfiguration(profile:Configuration,c:Campaign):Configuration {
  requireValid(!c.completed,"This campaign is marked complete. Reopen it in Campaign first.");
  const config=structuredClone(profile),settings=config.boardSettings??defaultBoardSettings(config.cities);
  const byName=new Map(c.panic.map(p=>[cityKey(p.city),p.level]));
  requireValid(c.panic.every(p=>p.level===0||config.cities.some(city=>cityKey(city.name)===cityKey(p.city))),"The selected profile is missing a city with saved campaign panic.");
  // Retain defaults for newly configured cities not present in the campaign.
  const initialPanic=Object.fromEntries(config.cities.map(city=>[city.id,byName.get(cityKey(city.name))??settings.initialPanic[city.id]??0]));
  requireValid(Object.values(initialPanic).every(n=>n<=settings.maxPanic),"Campaign panic exceeds the selected profile's maximum. Adjust the profile or campaign.");
  requireValid(c.funding<=config.eventCatalogue.length,"Campaign funding exceeds the selected profile's available event catalogue.");
  // Campaign funding changes between games. Keep configured fixed preferences
  // first, then fill any additional slots from the available catalogue.
  const fixedEvents=config.setupRandomization?.events===false
    ? [...new Set([...(config.fixedEvents??[]).filter(name=>config.eventCatalogue.includes(name)),...config.eventCatalogue])].slice(0,c.funding)
    : config.fixedEvents;
  return {...config,objectiveSettings:structuredClone(c.objectiveSettings??config.objectiveSettings??O.defaultObjectiveSettings()),funding:c.funding,fixedEvents,boardSettings:{...settings,initialPanic}};
}
export function linkGame(g:Game,c:Campaign) {
  g.campaign={campaignId:c.id,sessionId:crypto.randomUUID(),month:c.month,attempt:c.attempt};
}
export function recordedGame(c:Campaign|undefined,g:Game|undefined) {
  return c&&g?.campaign?.campaignId===c.id?c.history.find(h=>h.sessionId===g.campaign!.sessionId):undefined;
}
export function mergePanic(c:Campaign,g:Game):PanicEntry[] {
  const result=structuredClone(c.panic);
  for(const city of g.config.cities) {
    const level=g.boardState?.panic[city.id];
    if(level===null||level===undefined)continue;
    const i=result.findIndex(p=>cityKey(p.city)===cityKey(city.name));
    if(i===-1)result.push({city:city.name,level});else result[i]={city:city.name,level};
  }
  return result;
}
export function nextProgress(month:number,attempt:number,outcome:Outcome,rules=defaultCampaignRules()) {
  const advance=outcome==="win"||attempt>=rules.attemptsPerMonth;
  return {month:advance&&month<12?month+1:month,attempt:advance?1:attempt+1,completed:advance&&month===12};
}
export type Review = {outcome:Outcome; month:number; attempt:number; completed:boolean; funding:number; panic:PanicEntry[]; notes:string};
export function suggestedReview(c:Campaign,g:Game,outcome:Outcome,availableEvents:number):Review {
  const rules=campaignRules(c);
  const upper=Math.min(rules.maxFunding,availableEvents),lower=Math.min(rules.minFunding,upper);
  const funding=Math.max(lower,Math.min(upper,c.funding+(outcome==="win"?rules.winFundingChange:rules.lossFundingChange)));
  return {outcome,...nextProgress(c.month,c.attempt,outcome,rules),funding,panic:mergePanic(c,g),notes:""};
}
export function finishCampaignGame(s:CampaignStore,g:Game,review:Review):CampaignStore {
  const l=g.campaign;
  requireValid(g.ready&&l,"Only a started campaign game can be recorded.");
  const c=s.campaigns.find(x=>x.id===l.campaignId);
  requireValid(c&&!recordedGame(c,g),"This game is already recorded or the campaign is missing.");
  requireValid(!g.pendingEvent,"Finish the pending event first.");
  requireValid(c.month===l.month&&c.attempt===l.attempt,"Campaign progression changed during this game.");
  const h:CampaignGame={sessionId:l.sessionId,month:l.month,attempt:l.attempt,outcome:review.outcome,finishedAt:new Date().toISOString(),players:[...g.config.players],notes:review.notes.trim(),panic:structuredClone(review.panic),funding:review.funding,objectives:O.settings(g).objectives.map(o=>({title:o.title,required:o.required,complete:O.objectiveComplete(g,o)}))};
  return putCampaign(s,{...c,month:review.month,attempt:review.attempt,completed:review.completed,funding:review.funding,panic:review.panic,history:[...c.history,h]});
}
export function exportCampaign(c:Campaign) {return JSON.stringify({version:1,campaign:c},null,2);}
export function importCampaign(s:CampaignStore,raw:string):CampaignStore {
  const data=JSON.parse(raw);
  requireValid(data&&data.version===1,"Unsupported campaign backup.");
  validateCampaign(data.campaign);
  const c:Campaign=structuredClone(data.campaign);
  c.id=crypto.randomUUID();
  const base=c.name;let i=2;
  while(s.campaigns.some(x=>cityKey(x.name)===cityKey(c.name)))c.name=base+" ("+(i++)+")";
  return {...s,activeId:c.id,campaigns:[...s.campaigns,c]};
}
