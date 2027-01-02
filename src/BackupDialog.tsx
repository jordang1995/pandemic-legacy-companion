import React, {useRef, useState} from "react";
import {Modal} from "./Modal";
import {parseBackup, type BackupPreview} from "./backup";
import {activeProfile} from "./profiles";

const MAX_FILE_SIZE = 50 * 1024 * 1024;
export function readFile(file: File): Promise<string> {
  return new Promise((resolve,reject)=>{
    const reader = new FileReader();
    reader.onload=()=>resolve(String(reader.result));
    reader.onerror=()=>reject(reader.error ?? new Error("Could not read the selected file."));
    reader.onabort=()=>reject(new Error("File reading was cancelled."));
    reader.readAsText(file);
  });
}
export function BackupDialog({onClose, onExport, onRestore}: {
  onClose: () => void;
  onExport: () => void;
  onRestore: (raw: string) => void;
}) {
  const [candidate, setCandidate] = useState<{raw: string; preview: BackupPreview}>();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const selection = useRef(0);
  async function choose(file?: File) {
    const id = ++selection.current;
    setCandidate(undefined); setError(""); setLoading(false);
    if (!file) return;
    setLoading(true);
    try {
      if (file.size > MAX_FILE_SIZE) throw new Error("This backup exceeds the 50 MB import limit.");
      const raw = await readFile(file);
      const preview = parseBackup(raw);
      if (id === selection.current) setCandidate({raw, preview});
    } catch (e) {
      if (id === selection.current) setError(e instanceof Error ? e.message : String(e));
    } finally {
      if (id === selection.current) setLoading(false);
    }
  }
  return <Modal labelId="backup-title" onClose={onClose} className="backup-dialog">
    <div className="section-head">
      <h2 id="backup-title">Game state backup</h2>
      <button className="secondary small" onClick={onClose}>Close</button>
    </div>
    <section className="backup-section">
      <h3>Export</h3>
      <p>Save a JSON file for recovery or debugging. Includes the current game, undo history, all configuration profiles, campaigns and alerts.</p>
      <p className="notice">The file contains unrevealed digital deck order and player names. Share it privately to avoid spoilers.</p>
      <button className="primary" onClick={()=>{try {onExport();setError("");} catch(e){setError(String(e));}}}>Download backup JSON</button>
    </section>
    <section className="backup-section">
      <h3>Restore</h3>
      <p>Choose a backup file to validate it. Restoring replaces the entire local workspace, including other saved campaigns and profiles. Export your current data first if you want to keep it.</p>
      <label>Backup JSON file<input type="file" accept=".json,application/json" onChange={e=>void choose(e.target.files?.[0])}/></label>
      {loading && <p role="status">Validating backup…</p>}
      {candidate && <div className="backup-preview">
        <strong>Backup validated</strong>
        <dl>
          <dt>Exported</dt><dd>{new Date(candidate.preview.exportedAt).toLocaleString()}</dd>
          <dt>Game</dt><dd>{candidate.preview.save ? candidate.preview.save.game.config.players.join(", ") : "No active game"}</dd>
          <dt>Undo history</dt><dd>{candidate.preview.save?.history.length ?? 0} entries</dd>
          <dt>Active profile</dt><dd>{activeProfile(candidate.preview.profiles).name}</dd>
          <dt>Custom profiles</dt><dd>{candidate.preview.profiles.custom.length}</dd>
          <dt>Campaigns</dt><dd>{candidate.preview.campaigns.campaigns.length}</dd>
          <dt>Custom alerts</dt><dd>{candidate.preview.alerts.custom.length}</dd>
        </dl>
        <button className="primary" onClick={()=>{
          if (!confirm("Replace the entire current Pamdemic workspace with this backup? The current game, undo history, profiles, campaigns and alerts will be replaced.")) return;
          try {onRestore(candidate.raw);} catch(e){setError(e instanceof Error ? e.message : String(e));}
        }}>Restore backup</button>
      </div>}
    </section>
    {error && <p className="error" role="alert">{error}</p>}
  </Modal>;
}
