// Portable snapshot of the full local Pamdemic workspace, not just the
// current game's observations. No storage or network access during validation.
import * as E from "./engine";
import * as P from "./profiles";
import * as C from "./campaign";
import * as A from "./alerts";
import {CONFIGURATION_KEY, configurationFromGame} from "./configuration";

export const BACKUP_FORMAT = "pamdemic-backup";
export type BackupState = {
  save: E.Save | null;
  profiles: P.ProfileStore;
  campaigns: C.CampaignStore;
  alerts: A.AlertStore;
  automaticSetupPaused: boolean;
};
export type BackupDiagnostic = {section: string; error: string; raw: string | null};
export type BackupPreview = BackupState & {exportedAt: string};

export function exportBackup(state: BackupState, diagnostics: BackupDiagnostic[] = [], exportedAt = new Date().toISOString()): string {
  return JSON.stringify({
    format: BACKUP_FORMAT, version: 1, exportedAt,
    // Reuse the compact undo codec; the file still contains every snapshot.
    save: state.save ? JSON.parse(E.serializeSave(state.save)) : null,
    profiles: state.profiles, campaigns: state.campaigns, alerts: state.alerts,
    automaticSetupPaused: state.automaticSetupPaused,
    ...(diagnostics.length ? {diagnostics} : {}),
  }, null, 2);
}

function parseSection<T>(name: string, fn: () => T): T {
  try { return fn(); }
  catch (e) { throw new Error(name + ": " + (e instanceof Error ? e.message : String(e))); }
}

export function parseBackup(raw: string): BackupPreview {
  const data = parseSection("Backup JSON", () => JSON.parse(raw));
  if (!data || data.format !== BACKUP_FORMAT || data.version !== 1)
    throw new Error("Not a supported Pamdemic backup file.");
  if (data.diagnostics !== undefined)
    throw new Error("This file contains unreadable local data. Keep it for diagnosis; it cannot safely replace your saved workspace.");
  if (typeof data.exportedAt !== "string" || !Number.isFinite(Date.parse(data.exportedAt)) ||
      typeof data.automaticSetupPaused !== "boolean" ||
      !Object.hasOwn(data, "save") || !data.profiles || !data.campaigns || !data.alerts)
    throw new Error("Incomplete or invalid Pamdemic backup.");
  const save = parseSection("Game and undo history", () => {
    if (data.save === null) return null;
    const restored = E.restore(JSON.stringify(data.save));
    for (const entry of restored.history) E.validateConfig(entry.game.config);
    return restored;
  });
  const profiles = parseSection("Configuration profiles", () => {
    const restored = P.restoreProfiles(JSON.stringify(data.profiles), configurationFromGame(save?.game.config));
    if (!P.allProfiles(restored).some(p => p.id === restored.activeId))
      throw new Error("The active profile is missing.");
    return restored;
  });
  const campaigns = parseSection("Campaigns", () => C.restoreCampaigns(JSON.stringify(data.campaigns)));
  const alerts = parseSection("Alerts", () => A.restoreAlerts(JSON.stringify(data.alerts)));
  if (save?.game.campaign && !campaigns.campaigns.some(c => c.id === save.game.campaign!.campaignId))
    throw new Error("The game references a campaign missing from the backup.");
  return {save, profiles, campaigns, alerts, automaticSetupPaused: data.automaticSetupPaused, exportedAt: data.exportedAt};
}

type BackupStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;
const write = (storage: BackupStorage, key: string, value: string | null) =>
  value === null ? storage.removeItem(key) : storage.setItem(key, value);

// All sections are validated before any write. LocalStorage has no multi-key
// transaction; restore the exact original strings if any synchronous write
// fails. Do not change the running React state until all writes succeed.
export function restoreBackup(storage: BackupStorage, raw: string): BackupPreview {
  const next = parseBackup(raw);
  const values: [string, string | null][] = [
    [E.STORAGE_KEY, next.save ? E.serializeSave(next.save) : null],
    [P.PROFILES_KEY, JSON.stringify(next.profiles)],
    [CONFIGURATION_KEY, JSON.stringify(P.activeProfile(next.profiles).configuration)],
    [C.CAMPAIGN_KEY, JSON.stringify(next.campaigns)],
    [A.ALERT_STORAGE_KEY, JSON.stringify(next.alerts)],
  ];
  const originals = new Map(values.map(([key]) => [key, storage.getItem(key)]));
  const changed: string[] = [];
  try {
    for (const [key, value] of values) {
      if (originals.get(key) === value) continue;
      write(storage, key, value);
      changed.push(key);
    }
  } catch (error) {
    // Remove successfully written replacements first to free space even if
    // a new backup was larger than the original workspace.
    let rollbackFailed = false;
    for (const key of changed) {
      try { storage.removeItem(key); } catch { rollbackFailed = true; }
    }
    for (const key of changed) {
      try { write(storage, key, originals.get(key)!); } catch { rollbackFailed = true; }
    }
    throw new Error(rollbackFailed
      ? "Restore failed and browser storage could not be fully rolled back. Keep this page open and export your current workspace before reloading."
      : "Restore failed; your previous saved data is unchanged. " + (error instanceof Error ? error.message : String(error)));
  }
  return next;
}

export function backupFilename(date = new Date()): string {
  return "pamdemic-backup-" + date.toISOString().replace(/[:.]/g, "-") + ".json";
}

export function downloadBackup(raw: string, filename = backupFilename()) {
  const url = URL.createObjectURL(new Blob([raw], {type: "application/json"}));
  try {
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.append(a);
    try { a.click(); } finally { a.remove(); }
  } finally {
    // Let the browser initiate the download before releasing the blob URL.
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
