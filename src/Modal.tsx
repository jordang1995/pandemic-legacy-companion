import React, { useEffect, useRef, useContext, useState } from "react";

// Read-only diagnostic export must remain available even when a modal blocks
// every other action. Never dismiss a mandatory interruption to take a backup.
export const BackupExportContext = React.createContext<(() => void) | undefined>(undefined);

/** No click-through or Escape dismissal for required notifications. */
export function Modal({ children, labelId, descriptionId, role = "dialog", onClose, className = "" }: {
  children: React.ReactNode;
  labelId: string;
  descriptionId?: string;
  role?: "dialog" | "alertdialog";
  onClose?: () => void;
  className?: string;
}) {
  const panel = useRef<HTMLElement>(null);
  const exportBackup = useContext(BackupExportContext);
  const [backupError,setBackupError] = useState("");
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const oldOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    panel.current?.focus();
    return () => {
      document.body.style.overflow = oldOverflow;
      if (previous?.isConnected) previous.focus();
    };
  }, []);
  return (
    <div className="modal-backdrop">
      <section ref={panel} tabIndex={-1} className={"panel modal-surface " + className}
        role={role} aria-modal="true" aria-labelledby={labelId} aria-describedby={descriptionId}
        onKeyDown={e => {
          if (e.key === "Escape") {
            e.preventDefault();
            onClose?.();
          }
          if (e.key !== "Tab") return;
          const controls = Array.from(panel.current?.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [href], [tabindex="0"]') ?? []);
          const first = controls[0], last = controls.at(-1);
          if (!first || (e.shiftKey && (document.activeElement === first || document.activeElement === panel.current)) || (!e.shiftKey && document.activeElement === last)) {
            e.preventDefault();
            (e.shiftKey ? last : first)?.focus();
          }
        }}>
        {children}
        {exportBackup && labelId !== "backup-title" && <div className="modal-backup">
          <button className="secondary small" type="button" onClick={()=>{
            try {exportBackup();setBackupError("");} catch(e){setBackupError(String(e));}
          }}>Export game state</button>
          <small className="muted">Includes hidden deck order. Share privately.</small>
          {backupError && <p role="alert" className="error">{backupError}</p>}
        </div>}
      </section>
    </div>
  );
}
