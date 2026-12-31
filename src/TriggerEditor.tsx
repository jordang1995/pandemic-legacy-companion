import React from "react";
import * as Q from "./conditions";
import {CUBE_COLORS} from "./cubes";
import {DISEASE_STATES} from "./boardState";
import {SYSTEM_NOTIFICATIONS,systemKeys} from "./notificationSettings";

export function Choices<T extends string>({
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
const DEFAULT_CONDITION: Q.Condition = {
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
function initialCondition(kind: Q.Condition["kind"]): Q.Condition {
  switch (kind) {
    case "objective-complete": return {kind,id:""};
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
  objectiveMode,
}: {
  condition: Q.Condition;
  onChange: (condition: Q.Condition) => void;
  index: number;
  onRemove?: () => void;
  cardNames: readonly string[];
  cityNames: readonly string[];
  buildingNames?: readonly string[];
  objectiveMode?:boolean;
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
        <Choices label="Game condition" options={systemKeys.filter(key=>!objectiveMode||!["win","objective"].includes(key)).map(key => [key,SYSTEM_NOTIFICATIONS[key].label] as const)} value={c.value} onChange={value => onChange({...c,value})} />
      ) : c.kind === "stage" ? (
        <Choices
          label="Game stage"
          options={Q.LIFECYCLE_OPTIONS}
          value={c.value}
          onChange={(value) => onChange({ ...c, value })}
        />
      ) : c.kind === "phase" ? (
        <Choices
          label="Turn phase"
          options={Q.PHASE_OPTIONS}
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
              {Object.entries(Q.ALERT_SETUP_STEPS).map(([key, name]) => (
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
            options={Q.CARD_LOCATIONS}
            value={c.location}
            onChange={(location) => onChange({ ...c, location })}
          />
        </>
      ) : c.kind === "player-location" || c.kind === "city-panic" ? (
        <>
          {c.kind==="player-location"&&<label>Player number (player list order)<select value={c.player} onChange={e=>onChange({...c,player:Number(e.target.value)})}>{[1,2,3,4].map(n=><option key={n} value={n}>Player {n}</option>)}</select></label>}
          <label>City<select value={c.kind==="player-location"?c.city:c.name} onChange={e=>onChange(c.kind==="player-location"?{...c,city:e.target.value}:{...c,name:e.target.value})}><option value="">Choose a city</option>{(c.kind==="player-location"?c.city:c.name)&&!cityNames.includes(c.kind==="player-location"?c.city:c.name)&&<option>{c.kind==="player-location"?c.city:c.name}</option>}{cityNames.map(name=><option key={name}>{name}</option>)}</select></label>
          {c.kind==="city-panic"&&<>
            <Choices label="Comparison" options={Q.COMPARISONS} value={c.comparison} onChange={comparison=>onChange({...c,comparison})}/>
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
          <Choices label="Building location" options={Q.BUILDING_SCOPES} value={c.scope} onChange={scope=>onChange({...c,scope})}/>
          {c.scope==="city"&&<label>City
            <select value={c.city??""} onChange={e=>onChange({...c,city:e.target.value})}>
              <option value="">Choose a city</option>
              {c.city&&!cityNames.includes(c.city)&&<option value={c.city}>{c.city}</option>}
              {cityNames.map(name=><option key={name} value={name}>{name}</option>)}
            </select>
          </label>}
          <Choices label="Comparison" options={Q.COMPARISONS} value={c.comparison} onChange={comparison=>onChange({...c,comparison})}/>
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
            options={Q.COMPARISONS}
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
      ) : c.kind==="objective-complete" ? <p>Objective completion</p> : (
        <>
          <label>
            Tracked value
            <select
              value={c.metric}
              onChange={(e) =>
                onChange({
                  ...c,
                  metric: e.target.value as keyof typeof Q.METRICS,
                })
              }
            >
              {Object.entries(Q.METRICS).filter(([key])=>!objectiveMode||key!=="completedObjectives").map(([key, metric]) => (
                <option key={key} value={key}>
                  {metric.label}
                </option>
              ))}
            </select>
          </label>
          <Choices
            label="Comparison"
            options={Q.COMPARISONS}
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

// Keep inactive condition drafts when switching temporarily to manual mode.
export type TriggerDraft = {mode:Q.Trigger["kind"];conditions:Q.Condition[]};
export function draftFromTrigger(trigger?:Q.Trigger):TriggerDraft {
  return {mode:trigger?.kind??"manual",
    conditions:trigger&&trigger.kind!=="manual"?structuredClone(trigger.conditions):[{...DEFAULT_CONDITION}]};
}
export function triggerFromDraft({mode,conditions}:TriggerDraft):Q.Trigger {
  return mode==="manual"?{kind:mode}:{kind:mode,conditions};
}

export function TriggerEditor({draft,onChange,cardNames,cityNames,buildingNames,objectiveMode}:{
  draft:TriggerDraft;
  onChange:(next:TriggerDraft)=>void;
  cardNames:readonly string[];
  cityNames:readonly string[];
  buildingNames?:readonly string[];
  objectiveMode?:boolean;
}) {
  const {mode,conditions}=draft;
  return <>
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
        onChange={mode=>onChange({...draft,mode})}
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
              objectiveMode={objectiveMode}
              onChange={(value) =>
                onChange({...draft,conditions:conditions.map((c,i)=>i===index?value:c)})
              }
              onRemove={
                conditions.length > 1
                  ? () =>
                      onChange({...draft,conditions:conditions.filter((_,i)=>i!==index)})
                  : undefined
              }
            />
          ))}
          <button
            type="button"
            className="secondary"
            onClick={() =>
              onChange({...draft,conditions:[...conditions,{...DEFAULT_CONDITION}]})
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
  </>;
}
