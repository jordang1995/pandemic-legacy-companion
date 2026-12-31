// Alerts are evaluated from public observations only, never concealed deck order.
// Definitions and acknowledgement progress are separate from deck undo snapshots.
import * as O from "./objectives";
import type { Game } from "./engine";
import {lossReasons,systemFact,validTrigger,matchesTrigger,type Trigger} from "./conditions";
// Compatibility for existing alert definitions, UI and callers.
export * from "./conditions";
import { systemKeys, notificationSettings, type SystemNotificationKey, type NotificationSettings } from "./notificationSettings";

export const ALERT_STORAGE_KEY = "deck-companion-alerts-v1";

export type AlertDefinition = {
  id: string;
  title: string;
  message: string;
  trigger: Trigger;
};
export type CustomAlert = AlertDefinition & { lifetime: "game" | "reusable" };
type Progress = { manual: string[]; acknowledged: string[] };
export type AlertStore = {
  version: 1;
  campaign: Progress;
  custom: CustomAlert[];
  personal: Progress;
  system?: Progress;
};
export type ActiveAlert = {
  source: "campaign" | "custom" | "system";
  definition: AlertDefinition;
};

const emptyProgress = (): Progress => ({ manual: [], acknowledged: [] });
export const freshAlerts = (): AlertStore => ({
  version: 1,
  campaign: emptyProgress(),
  custom: [],
  personal: emptyProgress(),
  system: emptyProgress(),
});

function requireValid(ok: unknown): asserts ok {
  if (!ok) throw new Error("Invalid alert data.");
}
export function validateDefinition(d: AlertDefinition) {
  requireValid(
    d &&
      typeof d.id === "string" &&
      d.id.trim() &&
      typeof d.title === "string" &&
      d.title.trim() &&
      typeof d.message === "string" &&
      d.message.trim() &&
      d.trigger,
  );
  requireValid(validTrigger(d.trigger));
}
function validProgress(p: Progress): boolean {
  return (
    !!p &&
    [p.manual, p.acknowledged].every(
      (list) =>
        Array.isArray(list) &&
        list.every((id) => typeof id === "string") &&
        new Set(list).size === list.length,
    )
  );
}
export function restoreAlerts(raw: string): AlertStore {
  const store = JSON.parse(raw) as AlertStore;
  requireValid(
    store &&
      store.version === 1 &&
      validProgress(store.campaign) &&
      validProgress(store.personal) &&
      (store.system === undefined || validProgress(store.system)) &&
      Array.isArray(store.custom),
  );
  for (const d of store.custom) {
    validateDefinition(d);
    requireValid(d.lifetime === "game" || d.lifetime === "reusable");
  }
  requireValid(
    new Set(store.custom.map((d) => d.id)).size === store.custom.length,
  );
  requireValid(
    [...store.personal.manual, ...store.personal.acknowledged].every((id) =>
      store.custom.some((d) => d.id === id),
    ),
  );
  store.system ??= emptyProgress();
  return store;
}
function progressFor(
  store: AlertStore,
  source: ActiveAlert["source"],
): Progress {
  return source === "campaign" ? store.campaign : source === "system" ? (store.system ?? emptyProgress()) : store.personal;
}
export function acknowledged(store: AlertStore, alert: ActiveAlert): boolean {
  return progressFor(store, alert.source).acknowledged.includes(
    alert.definition.id,
  );
}
export function systemDefinitions(settings?: NotificationSettings, g?: Game): ActiveAlert[] {
  const preferences = notificationSettings(settings);
  return systemKeys.map(key => {
    const pref = preferences[key];
    const details = key === "loss" && g ? lossReasons(g).join("\n") : key==="win"&&g? O.settings(g).objectives.filter(o=>O.objectiveComplete(g,o)).map(o=>o.title).join("\n"):"";
    return {
      source: "system",
      definition: {
        id: key,
        title: pref.title,
        message: [details, pref.message].filter(Boolean).join("\n\n"),
        trigger: { kind: "all", conditions: [{kind:"fact",value:key}] },
      },
    };
  });
}
export function objectiveDefinitions(g:Game):ActiveAlert[] {
  const pref=notificationSettings(g.config.notifications).objective;
  return O.settings(g).objectives.filter(o=>o.notify).map(o=>({source:"system",definition:{
    id:"objective:"+o.id,title:pref.title,message:o.title+"\n\n"+pref.message,
    trigger:{kind:"all",conditions:[{kind:"objective-complete",id:o.id}]},
  }}));
}
function enabledSystemAlerts(g?: Game): ActiveAlert[] {
  if (!g) return [];
  const settings = notificationSettings(g.config.notifications);
  const base=systemDefinitions(settings, g).filter(a => {
    const key = a.definition.id as SystemNotificationKey;
    // A loss notification already explains why play must stop. Avoid a second
    // acknowledgement for reconciliation caused by the same loss.
    return key!=="objective" && settings[key].enabled && !(key === "reconciliation" && settings.loss.enabled && systemFact("loss",g));
  });
  return [...base,...(settings.objective.enabled?objectiveDefinitions(g):[])];
}
/** System acknowledgements last for one uninterrupted occurrence. The
 * campaign and custom progress are deliberately not rewound with the game. */
export function syncSystemAlerts(store: AlertStore, g?: Game): AlertStore {
  const active = new Set(enabledSystemAlerts(g).filter(a => matchesTrigger(a.definition.trigger,g)).map(a => a.definition.id));
  const old = store.system ?? emptyProgress();
  const acknowledged = old.acknowledged.filter(id => active.has(id));
  if (acknowledged.length === old.acknowledged.length && !old.manual.length) return store;
  return {...store,system:{manual:[],acknowledged}};
}
export function pendingAlerts(
  store: AlertStore,
  campaign: readonly AlertDefinition[],
  g?: Game,
): ActiveAlert[] {
  const all: ActiveAlert[] = [
    ...campaign.map((definition) => ({
      source: "campaign" as const,
      definition,
    })),
    ...store.custom.map((definition) => ({
      source: "custom" as const,
      definition,
    })),
    ...enabledSystemAlerts(g),
  ];
  return all.filter((alert) => {
    if (acknowledged(store, alert)) return false;
    const { trigger, id } = alert.definition;
    if(g&&alert.source==="system"&&id.startsWith("objective:")){
      const outcome=O.outcome(g),pref=notificationSettings(g.config.notifications);
      if(outcome==="win"&&pref.win.enabled||outcome==="loss")return false;
    }
    if (progressFor(store, alert.source).manual.includes(id)) return true;
    return matchesTrigger(trigger,g);
  });
}
export function acknowledgeAlert(
  store: AlertStore,
  alert: ActiveAlert,
): AlertStore {
  const next = structuredClone(store);
  if (alert.source === "system") next.system ??= emptyProgress();
  const p = progressFor(next, alert.source);
  if (!p.acknowledged.includes(alert.definition.id))
    p.acknowledged.push(alert.definition.id);
  return next;
}
export function triggerAlert(
  store: AlertStore,
  alert: ActiveAlert,
): AlertStore {
  const next = structuredClone(store);
  if (alert.source === "system") next.system ??= emptyProgress();
  const p = progressFor(next, alert.source);
  if (
    !p.acknowledged.includes(alert.definition.id) &&
    !p.manual.includes(alert.definition.id)
  )
    p.manual.push(alert.definition.id);
  return next;
}
export function rearmAlert(store: AlertStore, alert: ActiveAlert): AlertStore {
  const next = structuredClone(store);
  if (alert.source === "system") next.system ??= emptyProgress();
  const p = progressFor(next, alert.source);
  p.acknowledged = p.acknowledged.filter((id) => id !== alert.definition.id);
  p.manual = p.manual.filter((id) => id !== alert.definition.id);
  return next;
}
export function saveCustomAlert(
  store: AlertStore,
  alert: CustomAlert,
): AlertStore {
  validateDefinition(alert);
  requireValid(alert.lifetime === "game" || alert.lifetime === "reusable");
  const next = structuredClone(store);
  const i = next.custom.findIndex((d) => d.id === alert.id);
  if (i === -1) next.custom.push(alert);
  else next.custom[i] = alert;
  return next;
}
export function deleteCustomAlert(store: AlertStore, id: string): AlertStore {
  const next = structuredClone(store);
  next.personal.acknowledged = next.personal.acknowledged.filter(
    (value) => value !== id,
  );
  next.personal.manual = next.personal.manual.filter((value) => value !== id);
  next.custom = next.custom.filter((d) => d.id !== id);
  return next;
}
// Reset affects only personal game-specific state; campaign progress is durable.
export function resetGameAlerts(store: AlertStore): AlertStore {
  return {
    ...structuredClone(store),
    custom: store.custom.filter((d) => d.lifetime === "reusable"),
    personal: emptyProgress(),
    system: emptyProgress(),
  };
}
