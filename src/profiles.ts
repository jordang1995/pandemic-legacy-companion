import { configurationFromGame, restoreConfiguration, type Configuration } from "./configuration";
export const PROFILES_KEY = "pamdemic-configuration-profiles-v1";
export type Profile = { id: string; name: string; configuration: Configuration; builtin?: boolean };
export type ProfileStore = { activeId: string; custom: Profile[] };
export function builtins(): Profile[] {
  const base = configurationFromGame();
  return [
    { id: "default", name: "Default", configuration: base, builtin: true },
    { id: "funded", name: "Four funded events", configuration: {...base, funding: 4}, builtin: true },
    { id: "physical", name: "Physical decks", configuration: {...base, infectionMode: "physical", playerMode: "physical"}, builtin: true },
  ];
}
export function allProfiles(store: ProfileStore) { return [...builtins(), ...store.custom]; }
export function activeProfile(store: ProfileStore) { return allProfiles(store).find(p => p.id === store.activeId) ?? builtins()[0]; }
export function restoreProfiles(raw: string | null, legacy: Configuration): ProfileStore {
  if (raw) {
    const data = JSON.parse(raw) as ProfileStore;
    if (!Array.isArray(data.custom)) throw Error("Invalid profiles.");
    const custom = data.custom.map(p => ({ id: p.id, name: p.name, configuration: restoreConfiguration(JSON.stringify(p.configuration)) }));
    if (custom.some(p => typeof p.id !== "string" || typeof p.name !== "string" || !p.name.trim()) || new Set([...builtins(), ...custom].map(p => p.id)).size !== custom.length + builtins().length) throw Error("Invalid profiles.");
    return {activeId: data.activeId, custom};
  }
  if (JSON.stringify(legacy) === JSON.stringify(builtins()[0].configuration)) return {activeId:"default",custom:[]};
  return {activeId:"custom-legacy",custom:[{id:"custom-legacy",name:"My configuration",configuration:legacy}]};
}
export function saveProfile(store: ProfileStore, configuration: Configuration, name?: string): ProfileStore {
  const current = activeProfile(store);
  if (!name && !current.builtin) return {...store, custom:store.custom.map(p => p.id === current.id ? {...p, configuration} : p)};
  const used = (name: string) => allProfiles(store).some(p => p.name.toLowerCase() === name.toLowerCase());
  let chosen = name?.trim() || (current.name + " (custom)");
  if (name && used(chosen)) throw Error("A profile with that name already exists.");
  if (!name) {
    const base = chosen;
    for (let i = 2; used(chosen); i++) chosen = base + " " + i;
  }
  const id = "custom-" + crypto.randomUUID();
  return {activeId:id, custom:[...store.custom, {id,name:chosen,configuration}]};
}
