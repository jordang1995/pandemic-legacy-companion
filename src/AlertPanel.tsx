import React, { useState } from "react";
import * as A from "./alerts";
import { CUBE_COLORS } from "./cubes";
import { DISEASE_STATES } from "./boardState";
import { Modal } from "./Modal";
import { SYSTEM_NOTIFICATIONS, systemKeys, notificationSettings, type NotificationSettings, type SystemNotificationKey } from "./notificationSettings";
import type { Game } from "./engine";

type SaveAlerts = (next: A.AlertStore) => boolean;

function Choices<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: readonly (readonly [T, string])[];
  value: T;
  onChange: (value: T) => void;
  label: string;
}) {
  return (
    <div className="alert-choices" role="group" aria-label={label}>
      {options.map(([key, name]) => (
        <button
          type="button"
          key={key}
          aria-pressed={value === key}
          onClick={() => onChange(key)}
        >
          {name}
        </button>
      ))}
    </div>
  );
}
const DEFAULT_CONDITION: A.Condition = {
  kind: "metric",
  metric: "epidemics",
  comparison: "atLeast",
  value: 1,
};
const CONDITION_TYPES = [
  ["stage", "Game stage"],
  ["setup", "Setup step"],
  ["phase", "Turn phase"],
  ["metric", "Tracked count / value"],
  ["card", "Card location"],
  ["city-cubes", "City cube count"],
  ["building-count", "Building count"],
  ["player-location", "Player location"],
  ["disease-state", "Disease state"],
  ["city-panic", "City panic level"],
  ["fact", "Game condition"],
] as const;
function initialCondition(kind: A.Condition["kind"]): A.Condition {
  switch (kind) {
    case "fact": return {kind,value:"loss"};
    case "stage":
      return { kind, value: "setup" };
    case "phase":
      return { kind, value: "epidemic" };
    case "setup":
      return { kind, step: "board", status: "next" };
    case "metric":
      return { ...DEFAULT_CONDITION };
    case "card":
      return { kind, name: "", location: "hand" };
    case "city-cubes":
      return { kind, name: "", color: "Blue", comparison: "atLeast", value: 1 };
    case "player-location": return {kind,player:1,city:""};
    case "disease-state": return {kind,color:"Blue",state:"cured"};
    case "city-panic": return {kind,name:"",comparison:"atLeast",value:1};
    case "building-count":
      return {kind,name:"",scope:"built",comparison:"atLeast",value:1};
  }
}

function ConditionEditor({
  condition: c,
  onChange,
  index,
  onRemove,
  cardNames,
  cityNames,
  buildingNames,
}: {
  condition: A.Condition;
  onChange: (condition: A.Condition) => void;
  index: number;
  onRemove?: () => void;
  cardNames: readonly string[];
  cityNames: readonly string[];
  buildingNames?: readonly string[];
}) {
  return (
    <fieldset className="alert-condition">
      <legend>Condition {index + 1}</legend>
      <Choices
        label={"Condition " + (index + 1) + " type"}
        options={CONDITION_TYPES}
        value={c.kind}
        onChange={(kind) => onChange(initialCondition(kind))}
      />
      {c.kind === "fact" ? (
        <Choices label="Game condition" options={systemKeys.map(key => [key,SYSTEM_NOTIFICATIONS[key].label] as const)} value={c.value} onChange={value => onChange({...c,value})} />
      ) : c.kind === "stage" ? (
        <Choices
          label="Game stage"
          options={A.LIFECYCLE_OPTIONS}
          value={c.value}
          onChange={(value) => onChange({ ...c, value })}
        />
      ) : c.kind === "phase" ? (
        <Choices
          label="Turn phase"
          options={A.PHASE_OPTIONS}
          value={c.value}
          onChange={(value) => onChange({ ...c, value })}
        />
      ) : c.kind === "setup" ? (
        <>
          <label>
            Setup step
            <select
              value={c.step}
              onChange={(e) =>
                onChange({ ...c, step: e.target.value as typeof c.step })
              }
            >
              {Object.entries(A.ALERT_SETUP_STEPS).map(([key, name]) => (
                <option key={key} value={key}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <Choices
            label="Setup condition"
            options={
              [
                ["next", "Is next"],
                ["confirmed", "Confirmed"],
              ] as const
            }
            value={c.status}
            onChange={(status) => onChange({ ...c, status })}
          />
        </>
      ) : c.kind === "card" ? (
        <>
          <label>
            Card
            <select
              value={c.name}
              onChange={(e) => onChange({ ...c, name: e.target.value })}
            >
              <option value="">Choose a known card</option>
              {c.name && !cardNames.includes(c.name) && (
                <option value={c.name}>{c.name}</option>
              )}
              {cardNames.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <Choices
            label="Observed location"
            options={A.CARD_LOCATIONS}
            value={c.location}
            onChange={(location) => onChange({ ...c, location })}
          />
        </>
      ) : c.kind === "player-location" || c.kind === "city-panic" ? (
        <>
          {c.kind==="player-location"&&<label>Player number (player list order)<select value={c.player} onChange={e=>onChange({...c,player:Number(e.target.value)})}>{[1,2,3,4].map(n=><option key={n} value={n}>Player {n}</option>)}</select></label>}
          <label>City<select value={c.kind==="player-location"?c.city:c.name} onChange={e=>onChange(c.kind==="player-location"?{...c,city:e.target.value}:{...c,name:e.target.value})}><option value="">Choose a city</option>{(c.kind==="player-location"?c.city:c.name)&&!cityNames.includes(c.kind==="player-location"?c.city:c.name)&&<option>{c.kind==="player-location"?c.city:c.name}</option>}{cityNames.map(name=><option key={name}>{name}</option>)}</select></label>
          {c.kind==="city-panic"&&<>
            <Choices label="Comparison" options={A.COMPARISONS} value={c.comparison} onChange={comparison=>onChange({...c,comparison})}/>
            <label>Threshold<input type="number" min={0} value={Number.isNaN(c.value)?"":c.value} onChange={e=>onChange({...c,value:e.target.valueAsNumber})}/></label>
          </>}
        </>
      ) : c.kind === "disease-state" ? (
        <>
          <Choices label="Disease color" options={CUBE_COLORS.map(color=>[color,color] as const)} value={c.color} onChange={color=>onChange({...c,color})}/>
          <Choices label="Disease state" options={DISEASE_STATES.map(state=>[state,state[0].toUpperCase()+state.slice(1)] as const)} value={c.state} onChange={state=>onChange({...c,state})}/>
        </>
      ) : c.kind === "building-count" ? (
        <>
          <label>Building type
            <select value={c.name} onChange={e=>onChange({...c,name:e.target.value})}>
              <option value="">Choose a building type</option>
              {c.name&&!(buildingNames??[]).includes(c.name)&&<option value={c.name}>{c.name}</option>}
              {(buildingNames??[]).map(name=><option key={name} value={name}>{name}</option>)}
            </select>
          </label>
          <Choices label="Building location" options={A.BUILDING_SCOPES} value={c.scope} onChange={scope=>onChange({...c,scope})}/>
          {c.scope==="city"&&<label>City
            <select value={c.city??""} onChange={e=>onChange({...c,city:e.target.value})}>
              <option value="">Choose a city</option>
              {c.city&&!cityNames.includes(c.city)&&<option value={c.city}>{c.city}</option>}
              {cityNames.map(name=><option key={name} value={name}>{name}</option>)}
            </select>
          </label>}
          <Choices label="Comparison" options={A.COMPARISONS} value={c.comparison} onChange={comparison=>onChange({...c,comparison})}/>
          <label>Threshold<input type="number" min={0} step={1} value={Number.isNaN(c.value)?"":c.value} onChange={e=>onChange({...c,value:e.target.valueAsNumber})}/></label>
        </>
      ) : c.kind === "city-cubes" ? (
        <>
          <label>
            City
            <select
              value={c.name}
              onChange={(e) => onChange({ ...c, name: e.target.value })}
            >
              <option value="">Choose a city</option>
              {c.name && !cityNames.includes(c.name) && (
                <option value={c.name}>{c.name}</option>
              )}
              {cityNames.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <Choices
            label="Cube color"
            options={CUBE_COLORS.map((color) => [color, color] as const)}
            value={c.color}
            onChange={(color) => onChange({ ...c, color })}
          />
          <Choices
            label="Comparison"
            options={A.COMPARISONS}
            value={c.comparison}
            onChange={(comparison) => onChange({ ...c, comparison })}
          />
          <label>
            Threshold
            <input
              type="number"
              min={0}
              step={1}
              value={Number.isNaN(c.value) ? "" : c.value}
              onChange={(e) =>
                onChange({ ...c, value: e.target.valueAsNumber })
              }
            />
          </label>
        </>
      ) : (
        <>
          <label>
            Tracked value
            <select
              value={c.metric}
              onChange={(e) =>
                onChange({
                  ...c,
                  metric: e.target.value as keyof typeof A.METRICS,
                })
              }
            >
              {Object.entries(A.METRICS).map(([key, metric]) => (
                <option key={key} value={key}>
                  {metric.label}
                </option>
              ))}
            </select>
          </label>
          <Choices
            label="Comparison"
            options={A.COMPARISONS}
            value={c.comparison}
            onChange={(comparison) => onChange({ ...c, comparison })}
          />
          <label>
            Threshold
            <input
              type="number"
              min={0}
              step={1}
              value={Number.isNaN(c.value) ? "" : c.value}
              onChange={(e) =>
                onChange({ ...c, value: e.target.valueAsNumber })
              }
            />
          </label>
        </>
      )}
      {onRemove && (
        <button type="button" className="secondary small" onClick={onRemove}>
          Remove condition {index + 1}
        </button>
      )}
    </fieldset>
  );
}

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
  const [mode, setMode] = useState<A.Trigger["kind"]>(
    initial?.trigger.kind ?? "manual",
  );
  const [conditions, setConditions] = useState<A.Condition[]>(
    initial && initial.trigger.kind !== "manual"
      ? initial.trigger.conditions
      : [{ ...DEFAULT_CONDITION }],
  );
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
            trigger:
              mode === "manual" ? { kind: mode } : { kind: mode, conditions },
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
      <h3>Trigger</h3>
      <Choices
        label="Trigger mode"
        options={
          [
            ["manual", "Manual"],
            ["all", "All conditions match"],
            ["any", "Any condition matches"],
          ] as const
        }
        value={mode}
        onChange={setMode}
      />
      {mode === "manual" ? (
        <p className="muted">
          Trigger it yourself when the physical condition occurs.
        </p>
      ) : (
        <>
          {conditions.map((condition, index) => (
            <ConditionEditor
              key={index}
              index={index}
              condition={condition}
              cardNames={cardNames}
              cityNames={cityNames}
              buildingNames={buildingNames}
              onChange={(value) =>
                setConditions((prev) =>
                  prev.map((c, i) => (i === index ? value : c)),
                )
              }
              onRemove={
                conditions.length > 1
                  ? () =>
                      setConditions((prev) =>
                        prev.filter((_, i) => i !== index),
                      )
                  : undefined
              }
            />
          ))}
          <button
            type="button"
            className="secondary"
            onClick={() =>
              setConditions((prev) => [...prev, { ...DEFAULT_CONDITION }])
            }
          >
            + Add condition
          </button>
          <p className="muted">
            Conditions are checked after recorded actions. Use “At least” for
            thresholds that a multi-card draw may pass.
          </p>
        </>
      )}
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
        {A.systemDefinitions(preferences,game).map(alert => {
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
