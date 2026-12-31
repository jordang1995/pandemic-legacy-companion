import React, { useState } from "react";
import * as A from "./alerts";
import {Choices,TriggerEditor,draftFromTrigger,triggerFromDraft} from "./TriggerEditor";
import { Modal } from "./Modal";
import { SYSTEM_NOTIFICATIONS, notificationSettings, type NotificationSettings, type SystemNotificationKey } from "./notificationSettings";
import type { Game } from "./engine";

type SaveAlerts = (next: A.AlertStore) => boolean;

function CustomAlertForm({
  initial,
  onSave,
  onCancel,
  cardNames,
  cityNames,
  buildingNames,
}: {
  initial?: A.CustomAlert;
  cardNames: readonly string[];
  cityNames: readonly string[];
  buildingNames?: readonly string[];
  onSave: (alert: A.CustomAlert) => boolean;
  onCancel: () => void;
}) {
  const [title, setTitle] = useState(initial?.title ?? "");
  const [message, setMessage] = useState(initial?.message ?? "");
  const [lifetime, setLifetime] = useState<A.CustomAlert["lifetime"]>(
    initial?.lifetime ?? "game",
  );
  const [triggerDraft,setTriggerDraft]=useState(()=>draftFromTrigger(initial?.trigger));
  const [error, setError] = useState("");
  return (
    <form
      className="panel alert-form"
      onSubmit={(e) => {
        e.preventDefault();
        try {
          const alert: A.CustomAlert = {
            id: initial?.id ?? crypto.randomUUID(),
            title: title.trim(),
            message: message.trim(),
            lifetime,
            trigger:triggerFromDraft(triggerDraft),
          };
          A.validateDefinition(alert);
          if (onSave(alert)) onCancel();
        } catch {
          setError("Enter a title, a message and valid trigger conditions.");
        }
      }}
    >
      <h2>{initial ? "Edit custom alert" : "New custom alert"}</h2>
      <label>
        Alert title
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          required
        />
      </label>
      <label>
        Message
        <textarea
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          rows={3}
          required
        />
      </label>
      <h3>Keep this alert</h3>
      <Choices
        label="Alert lifetime"
        options={
          [
            ["game", "This game only"],
            ["reusable", "Every game"],
          ] as const
        }
        value={lifetime}
        onChange={setLifetime}
      />
      <TriggerEditor draft={triggerDraft} onChange={setTriggerDraft} cardNames={cardNames} cityNames={cityNames} buildingNames={buildingNames}/>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="alert-choices">
        <button type="submit" className="primary">
          Save alert
        </button>
        <button type="button" className="secondary" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

export function AlertPanel({
  store,
  campaign,
  onSave,
  cardNames,
  cityNames, buildingNames,
  game, settings, onConfigure,
}: {
  store: A.AlertStore;
  game?: Game;
  settings?: NotificationSettings;
  onConfigure?: () => void;
  campaign: readonly A.AlertDefinition[];
  onSave: SaveAlerts;
  cardNames: readonly string[];
  cityNames: readonly string[];
  buildingNames?: readonly string[];
}) {
  const [editing, setEditing] = useState<"new" | A.CustomAlert | null>(null);
  function item(alert: A.ActiveAlert, custom?: A.CustomAlert) {
    const d = alert.definition;
    const done = A.acknowledged(store, alert);
    return (
      <article className="alert-entry" key={d.id}>
        <div className="section-head">
          <h3>{d.title}</h3>
          <span className="status">{done ? "Acknowledged" : "Armed"}</span>
        </div>
        {(custom || done) && (
          <>
            <p className="alert-message">{d.message}</p>
            <p className="muted">
              {A.describeTrigger(d.trigger)}
              {custom &&
                " · " +
                  (custom.lifetime === "game"
                    ? "This game only"
                    : "Every game")}
            </p>
          </>
        )}
        {!custom && !done && (
          <p className="muted">
            {d.trigger.kind === "manual"
              ? "Manual trigger"
              : "Waiting for its condition"}
          </p>
        )}
        <div className="alert-choices">
          {!done && (
            <button
              className="secondary small"
              onClick={() => onSave(A.triggerAlert(store, alert))}
            >
              Trigger now
            </button>
          )}
          {done && (
            <button
              className="secondary small"
              onClick={() => {
                if (
                  confirm(
                    "Re-arm this alert? It will immediately appear if its condition already matches.",
                  )
                )
                  onSave(A.rearmAlert(store, alert));
              }}
            >
              Re-arm
            </button>
          )}
          {custom && (
            <>
              <button
                className="secondary small"
                onClick={() => setEditing(custom)}
              >
                Edit
              </button>
              <button
                className="secondary small"
                onClick={() => {
                  if (confirm("Delete this custom alert?"))
                    onSave(A.deleteCustomAlert(store, d.id));
                }}
              >
                Delete
              </button>
            </>
          )}
        </div>
      </article>
    );
  }
  const preferences = notificationSettings(settings);
  return (
    <div className="alert-panels">
      <section className="panel system-notification-panel">
        <div className="section-head"><h2>Built-in notifications</h2><button className="secondary small" onClick={onConfigure}>Configure notifications</button></div>
        <p className="muted">These use the same acknowledgement queue as campaign and custom alerts. Built-in preferences belong to the game configuration; a condition re-arms after it clears.</p>
        {A.systemDefinitions(preferences,game).filter(a=>a.definition.id!=="objective").map(alert => {
          const key = alert.definition.id as SystemNotificationKey;
          const enabled = preferences[key].enabled;
          const matching = game && A.systemFact(key,game);
          const done = A.acknowledged(store,alert);
          return <article className="alert-entry" key={key}>
            <div className="section-head"><h3>{alert.definition.title}</h3><span className="status">{!enabled ? "Off" : matching ? done ? "Acknowledged" : "Active" : "Armed"}</span></div>
            <p className="muted">{SYSTEM_NOTIFICATIONS[key].label}</p>
            {enabled && matching && done && <button className="secondary small" onClick={() => onSave(A.rearmAlert(store,alert))}>Re-arm notification</button>}
          </article>;
        })}
        {game&&A.objectiveDefinitions(game).map(alert=>{const enabled=preferences.objective.enabled,matching=A.matchesTrigger(alert.definition.trigger,game),done=A.acknowledged(store,alert);return <article className="alert-entry" key={alert.definition.id}><div className="section-head"><h3>{alert.definition.title}</h3><span className="status">{!enabled?"Off":matching?done?"Acknowledged":"Complete":"Armed"}</span></div><p className="muted">{alert.definition.message}</p></article>;})}
      </section>
      <section className="panel">
        <div className="section-head">
          <h2>Campaign alerts</h2>
          <span className="status">
            {
              campaign.filter((definition) =>
                A.acknowledged(store, { source: "campaign", definition }),
              ).length
            }{" "}
            / {campaign.length} acknowledged
          </span>
        </div>
        <p className="muted">
          Permanent campaign catalogue. Only revealed conditions are added;
          acknowledgement is retained between games.
        </p>
        {campaign.length ? (
          campaign.map((definition) => item({ source: "campaign", definition }))
        ) : (
          <p>No campaign alerts have been added yet.</p>
        )}
      </section>
      <section className="panel">
        <div className="section-head">
          <h2>Custom alerts</h2>
          <button className="primary small" onClick={() => setEditing("new")}>
            + New alert
          </button>
        </div>
        <p className="muted">
          Personal alerts are stored separately and never added to the campaign
          catalogue.
        </p>
        {store.custom.length ? (
          store.custom.map((definition) =>
            item({ source: "custom", definition }, definition),
          )
        ) : (
          <p>No custom alerts.</p>
        )}
      </section>
      {editing && (
        <CustomAlertForm
          key={editing === "new" ? "new" : editing.id}
          initial={editing === "new" ? undefined : editing}
          cardNames={cardNames}
          cityNames={cityNames}
          buildingNames={buildingNames}
          onSave={(alert) => onSave(A.saveCustomAlert(store, alert))}
          onCancel={() => setEditing(null)}
        />
      )}
    </div>
  );
}

export function AlertInterruption({
  alert,
  count,
  onAcknowledge,
  error,
}: {
  alert: A.ActiveAlert;
  count: number;
  onAcknowledge: () => void;
  error: string;
}) {
  return (
    <Modal labelId="alert-title" descriptionId="alert-message" role="alertdialog" className="alert-dialog">
        <div className="section-head">
          <span className="alert-category">
            {alert.source === "campaign" ? "Campaign alert" : alert.source === "system" ? "Game notification" : "Custom alert"}
          </span>
          {count > 1 && <span className="status">{count} pending</span>}
        </div>
        <h1 id="alert-title">{alert.definition.title}</h1>
        <p id="alert-message" className="alert-message">
          {alert.definition.message}
        </p>
        <p className="muted">Acknowledge this notification before continuing.</p>
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <button className="primary" autoFocus onClick={onAcknowledge}>
          Acknowledge &amp; continue
        </button>
    </Modal>
  );
}
