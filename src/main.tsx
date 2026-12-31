import React, { useState, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import * as E from "./engine";
import * as A from "./alerts";
import * as B from "./cubes";
import * as H from "./buildings";
import { BuildingSettingsEditor, StartingBuildings } from "./BuildingPanel";
import { BoardSettingsEditor, StartingBoardState, PlayerLocations, DiseaseSummary } from "./BoardStatePanel";
import * as R from "./boardState";
import { CubeSettingsEditor, CubePlacementList } from "./CubePanel";
import { BoardWorkspace } from "./BoardWorkspace";
import { CAMPAIGN_ALERTS } from "./campaignAlerts";
import * as O from "./objectives";
import {ObjectiveEditor,ObjectiveProgress,CurrentObjectives} from "./ObjectivePanel";
import { AlertPanel, AlertInterruption } from "./AlertPanel";
import { CATALOGUE_SOURCE } from "./cityCatalogue";
import { stableCatalogueIds } from "./connections";
import { ConnectionEditor } from "./ConnectionEditor";
import { INITIAL_EVENTS } from "./eventCatalogue";
import { STARTING_CHARACTERS } from "./characterCatalogue";
import "./style.css";
import * as P from "./profiles";
import * as C from "./campaign";
import { CampaignPanel, FinishReview } from "./CampaignPanel";
import { defaultLossSettings, lossReasons } from "./loss";
import { notificationSettings, systemKeys, SYSTEM_NOTIFICATIONS } from "./notificationSettings";
import * as V from "./events";
import { EventPlayDialog } from "./EventPlayDialog";
import { Modal, BackupExportContext } from "./Modal";
import { BackupDialog } from "./BackupDialog";
import * as BK from "./backup";
import * as T from "./actions";
import { ActionBudgetPanel } from "./ActionBudgetPanel";
import {MovementPanel} from "./MovementPanel";
import {EventDefinitionEditor} from "./EventDefinitionEditor";
import {CharacterModifierEditor} from "./CharacterModifierEditor";
import {defaultMovementSettings} from "./gameRules";
import { defaultStartingHands } from "./configuration";
import {
  CONFIGURATION_KEY,
  Configuration,
  configurationFromGame,
  defaultSetupRandomization,
  restoreConfiguration,
  newGameConfig,
  validateConfiguration,
} from "./configuration";

type Action = (label: string, fn: (g: E.Game) => void) => void;
const pct = (p: number) =>
  p === 0 ? "0%" : p === 1 ? "100%" : (p * 100).toFixed(1) + "%";
const split = (s: string) =>
  s
    .split(/[,\n]/)
    .map((s) => s.trim())
    .filter(Boolean);
const searchable = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
const cardColor = (c: E.Card) => c.color?.toLowerCase() ?? "event";
function Dot({ card }: { card: E.Card }) {
  return (
    <span
      className={"dot " + cardColor(card)}
      aria-label={card.color ?? "Event"}
    />
  );
}
function CardPicker({
  cards,
  label,
  onPick,
  empty = "No eligible cards",
}: {
  cards: E.Card[];
  label: string;
  onPick: (id: string) => void;
  empty?: string;
}) {
  const [search, setSearch] = useState(""),
    [color, setColor] = useState("All");
  const filtered = cards
    .filter(
      (c) =>
        searchable(c.name).includes(searchable(search)) &&
        (color === "All" || (color === "Event" ? !c.color : c.color === color)),
    )
    .sort((a, b) => a.name.localeCompare(b.name));
  return (
    <div className="picker">
      <div className="picker-tools">
        <input
          aria-label={"Search " + label}
          placeholder={"Search " + label.toLowerCase()}
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select
          aria-label="Filter by color"
          value={color}
          onChange={(e) => setColor(e.target.value)}
        >
          {["All", ...E.COLORS, "Event"].map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </div>
      <div className="card-options">
        {filtered.map((c) => (
          <button
            className="card-option"
            key={c.id}
            onClick={() => {
              onPick(c.id);
              setSearch("");
            }}
          >
            <Dot card={c} />
            {c.name}
          </button>
        ))}
        {!filtered.length && (
          <p className="muted">{cards.length ? "No matching cards" : empty}</p>
        )}
      </div>
    </div>
  );
}
function ExtraEventNames({
  value,
  onChange,
}: {
  value: string;
  onChange: (next: string) => void;
}) {
  const [name, setName] = useState("");
  const names = split(value);
  const next = name.trim();
  return (
    <details className="advanced-options">
      <summary>
        Additional event names{names.length ? " (" + names.length + ")" : ""}
      </summary>
      {names.length > 0 && (
        <div className="chips selectable">
          {names.map((item) => (
            <button
              type="button"
              key={item}
              aria-label={"Remove extra event " + item}
              onClick={() =>
                onChange(names.filter((n) => n !== item).join("\n"))
              }
            >
              {item} ×
            </button>
          ))}
        </div>
      )}
      <div className="custom-name-row">
        <input
          aria-label="Additional event name"
          placeholder="Name from your physical card"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <button
          type="button"
          className="secondary"
          disabled={
            !next ||
            [...names, ...INITIAL_EVENTS].some(
              (item) => item.toLowerCase() === next.toLowerCase(),
            ) ||
            /[,\n]/.test(next)
          }
          onClick={() => {
            onChange([...names, next].join("\n"));
            setName("");
          }}
        >
          Add event
        </button>
      </div>
    </details>
  );
}
function NewGameSetup({ configuration, profileName, recentPlayers, onStart, onTab, campaign }: {
  configuration: Configuration; profileName: string; recentPlayers: string[]; campaign?: C.Campaign;
  onStart: (c: E.Config) => void; onTab: (tab: GameTab) => void;
}) {
  const [players, setPlayers] = useState(recentPlayers);
  const [error, setError] = useState("");
  return <main className="setup-main">
    <section className="game-heading"><h1>Game setup</h1></section>
    <form className="panel new-game-players" onSubmit={e => {
      e.preventDefault();
      try {
        const config = newGameConfig(campaign?C.campaignConfiguration(configuration,campaign):configuration, players.map(p => p.trim()), true);
        E.validateConfig(config);
        onStart(config);
      } catch (e) { setError((e as Error).message); }
    }}>
      <div className="section-head"><h2>Choose players</h2><span className="pill">{profileName}</span></div>
      <p className="muted">{campaign?campaign.name+" · "+C.MONTHS[campaign.month-1]+" · Attempt "+campaign.attempt:"Practice game · no campaign changes"}</p>
      <button type="button" className="secondary small" onClick={()=>onTab("campaign")}>Choose campaign</button>
      <label>Player count<select value={players.length} onChange={e => setPlayers(Array.from({length: Number(e.target.value)}, (_, i) => players[i] ?? "Player " + (i+1)))}>
        {[2,3,4].map(n => <option key={n} value={n}>{n}</option>)}
      </select></label>
      <div className="new-game-player-grid">{players.map((name,i) => <label key={i}>Player {i+1}<input value={name} onChange={e => setPlayers(p => p.map((n,j) => i===j ? e.target.value : n))} required /></label>)}</div>
      <p className="muted">{configuration.infectionMode ?? "digital"} infection deck · {configuration.playerMode ?? "digital"} player deck · {campaign?.funding ?? configuration.funding ?? 0} funded events · {configuration.initialInfections} initial infections</p>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="primary">Begin setup</button>
    </form>
  </main>;
}
function ConfigurationForm({
  configuration,
  profiles, onLoad, onDelete,
  onSave,
}: {
  configuration: Configuration;
  profiles: P.ProfileStore;
  onLoad: (id: string) => void;
  onDelete: (id: string) => void;
  onSave: (config: Configuration, name?: string) => void;
}) {
  const [form, setForm] = useState(() => ({
    cities: E.COLORS.map((color) =>
      configuration.cities
        .filter((city) => city.color === color)
        .map((city) => city.name)
        .join("\n"),
    ),
    connections: configuration.connections ?? [],
    extraEvents: configuration.eventCatalogue
      .filter(
        (name) =>
          !INITIAL_EVENTS.some(
            (event) => event.toLowerCase() === name.toLowerCase(),
          ),
      )
      .join("\n"),
    rates: configuration.rates,
    initial: configuration.initialInfections,
    handLimit: configuration.handLimit,
    actionsPerTurn: configuration.actionsPerTurn ?? T.DEFAULT_ACTIONS_PER_TURN,
    movementSettings: configuration.movementSettings??defaultMovementSettings(),
    characterModifiers: configuration.characterModifiers??[],
    eventDefinitions: configuration.eventDefinitions??[],
    infectionMode: configuration.infectionMode ?? "digital",
    playerMode: configuration.playerMode ?? "digital",
    setupRandomization:
      configuration.setupRandomization ?? defaultSetupRandomization(),
    cubeSettings: configuration.cubeSettings,
    buildingSettings: configuration.buildingSettings ?? H.defaultBuildingSettings(configuration.cities),
    boardSettings: configuration.boardSettings ?? R.defaultBoardSettings(configuration.cities),
    characters: configuration.characters,
    characterCatalogue: configuration.characterCatalogue,
    funding: configuration.funding ?? 0,
    fixedEvents: configuration.fixedEvents ?? [],
    startingHands: configuration.startingHands ?? defaultStartingHands() as Record<number, number>,
    specialRules: configuration.specialRules ?? "",
    extraSetupTasks: (configuration.extraSetupTasks ?? []).join("\n"),
    autoInfectionDraws: configuration.autoInfectionDraws !== false,
    lossSettings: configuration.lossSettings ?? defaultLossSettings(),
    notifications: notificationSettings(configuration.notifications),
    objectiveSettings: configuration.objectiveSettings??O.defaultObjectiveSettings(),
  }));
  const [profileName, setProfileName] = useState("");
  const currentProfile = P.activeProfile(profiles);
  const [custom, setCustom] = useState("");
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const total = form.cities.reduce((n, s) => n + split(s).length, 0);
  const cities = stableCatalogueIds(
    configuration.cities,
    form.cities.flatMap((value, i) =>
      split(value).map((name) => ({ name, color: E.COLORS[i] })),
    ),
  );
  const ids = new Set(cities.map((city) => city.id));
  const connections = form.connections.filter(
    ([a, b]) => ids.has(a) && ids.has(b),
  );
  const orphaned = form.connections.length - connections.length;
  const buildingSettings = {...form.buildingSettings, initial:form.buildingSettings.initial.filter(p=>ids.has(p.city))};
  const removedBuildingPlacements = form.buildingSettings.initial.length-buildingSettings.initial.length;
  const boardSettings = {...form.boardSettings,startCity:form.boardSettings.startCity&&ids.has(form.boardSettings.startCity)?form.boardSettings.startCity:null,initialPanic:Object.fromEntries(Object.entries(form.boardSettings.initialPanic).filter(([id])=>ids.has(id)))};
  const removedBoardCities = boardSettings.startCity!==form.boardSettings.startCity||Object.keys(boardSettings.initialPanic).length!==Object.keys(form.boardSettings.initialPanic).length;
  const config: Configuration = {
    cities,
    connections,
    eventCatalogue: [...INITIAL_EVENTS, ...split(form.extraEvents)],
    characterCatalogue: form.characterCatalogue,
    characters: form.characters,
    rates: form.rates,
    initialInfections: form.initial,
    handLimit: form.handLimit,
    actionsPerTurn: form.actionsPerTurn,
    movementSettings: form.movementSettings,
    characterModifiers: form.characterModifiers,
    eventDefinitions: form.eventDefinitions,
    infectionMode: form.infectionMode,
    playerMode: form.playerMode,
    cubeSettings: form.cubeSettings,
    buildingSettings,
    boardSettings,
    setupRandomization: form.setupRandomization,
    funding: form.funding, fixedEvents: form.fixedEvents,
    startingHands: form.startingHands,
    specialRules: form.specialRules.trim(), extraSetupTasks: form.extraSetupTasks.split("\n").map(task => task.trim()).filter(Boolean),
    autoInfectionDraws: form.autoInfectionDraws, lossSettings: form.lossSettings,
    notifications: form.notifications, objectiveSettings:form.objectiveSettings,
  };
  // Comparison uses city names/colors (rather than regenerated card IDs).
  const comparable = (c: Configuration) =>
    JSON.stringify({
      cities: E.COLORS.map((color) =>
        c.cities
          .filter((city) => city.color === color)
          .map((city) => city.name),
      ),
      connections: c.connections ?? [],
      eventCatalogue: c.eventCatalogue,
      characterCatalogue: c.characterCatalogue,
      characters: c.characters,
      rates: c.rates,
      initialInfections: c.initialInfections,
      handLimit: c.handLimit,
      actionsPerTurn: c.actionsPerTurn ?? T.DEFAULT_ACTIONS_PER_TURN,
      movementSettings: c.movementSettings??defaultMovementSettings(),
      characterModifiers: c.characterModifiers??[],
      eventDefinitions: c.eventDefinitions??[],
      infectionMode: c.infectionMode ?? "digital",
      playerMode: c.playerMode ?? "digital",
      setupRandomization: c.setupRandomization ?? defaultSetupRandomization(),
      cubeSettings: c.cubeSettings,
      buildingSettings: c.buildingSettings ?? H.defaultBuildingSettings(c.cities),
      boardSettings: c.boardSettings ?? R.defaultBoardSettings(c.cities),
      funding: c.funding ?? 0, fixedEvents: c.fixedEvents ?? [],
      startingHands: c.startingHands ?? defaultStartingHands(),
      specialRules: c.specialRules ?? "", extraSetupTasks: c.extraSetupTasks ?? [],
      autoInfectionDraws: c.autoInfectionDraws !== false, lossSettings: c.lossSettings ?? defaultLossSettings(),
      notifications: notificationSettings(c.notifications), objectiveSettings:c.objectiveSettings??O.defaultObjectiveSettings(),
    });
  const dirty = comparable(config) !== comparable(configuration);
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      onSave(validateConfiguration(config));
      setForm((f) => ({ ...f, connections, buildingSettings, boardSettings }));
      setError("");
      setSaved(true);
    } catch (e) {
      setError((e as Error).message);
    }
  };
  return (
    <>
      <p className="muted configuration-description">
        Saved once and reused for new games. Changes affect future games only;
        the current game's setup, choices and observations stay unchanged.
      </p>
      <form onSubmit={submit} className="configuration-layout">
        <section className="panel profile-panel">
          <div className="section-head"><h2>Configuration profiles</h2><span className="pill">{currentProfile.builtin ? "Built-in" : "Custom"}</span></div>
          <div className="profile-controls">
            <label>Active profile<select value={currentProfile.id} onChange={e => {
              if (!dirty || confirm("Discard unsaved configuration changes?")) onLoad(e.target.value);
            }}>{P.allProfiles(profiles).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
            <label>New profile name<input value={profileName} onChange={e => setProfileName(e.target.value)} placeholder="e.g. Practice night" /></label>
            <button type="button" className="secondary" disabled={!profileName.trim()} onClick={() => {
              try { onSave(validateConfiguration(config), profileName); setError(""); setProfileName(""); }
              catch (e) { setError((e as Error).message); }
            }}>Save as new profile</button>
            {!currentProfile.builtin && <button type="button" className="secondary" onClick={() => {
              if (confirm("Delete profile " + currentProfile.name + "?")) onDelete(currentProfile.id);
            }}>Delete profile</button>}
          </div>
          <p className="muted">Built-in profiles stay unchanged. Editing one and saving creates a custom copy. Profiles are stored locally and apply to the next game.</p>
        </section>
        <div className="configuration-top">
          <section className="panel configuration-behavior">
            <h2>Game defaults</h2>
            <div className="configuration-decks">
              <div>
                <h3>Infection deck</h3>
                <div
                  className="segmented"
                  role="group"
                  aria-label="Default infection deck mode"
                >
                  <button
                    type="button"
                    aria-pressed={form.infectionMode === "physical"}
                    onClick={() =>
                      setForm((f) => ({ ...f, infectionMode: "physical" }))
                    }
                  >
                    Physical deck
                  </button>
                  <button
                    type="button"
                    aria-pressed={form.infectionMode === "digital"}
                    onClick={() =>
                      setForm((f) => ({ ...f, infectionMode: "digital" }))
                    }
                  >
                    Digital deck
                  </button>
                </div>
              </div>
              <div>
                <h3>Player deck</h3>
                <div
                  className="segmented"
                  role="group"
                  aria-label="Default player deck mode"
                >
                  <button
                    type="button"
                    aria-pressed={form.playerMode === "physical"}
                    onClick={() =>
                      setForm((f) => ({ ...f, playerMode: "physical" }))
                    }
                  >
                    Physical deck
                  </button>
                  <button
                    type="button"
                    aria-pressed={form.playerMode === "digital"}
                    onClick={() =>
                      setForm((f) => ({ ...f, playerMode: "digital" }))
                    }
                  >
                    Digital deck
                  </button>
                </div>
              </div>
            </div>
            <label className="check"><input type="checkbox" checked={form.autoInfectionDraws} onChange={e => setForm(f => ({...f, autoInfectionDraws:e.target.checked}))} />Automatically draw infection cards when the infection phase begins</label>
            <h3>Automatic setup choices</h3>
            {(
              [
                ["events", "Randomize funded events"],
                ["characters", "Randomize character assignments"],
                ["order", "Randomize turn order"],
              ] as const
            ).map(([key, label]) => (
              <label className="configuration-toggle check" key={key}>
                <input
                  type="checkbox"
                  checked={form.setupRandomization[key]}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setForm((f) => ({
                      ...f,
                      setupRandomization: {
                        ...f.setupRandomization,
                        [key]: checked,
                      },
                    }));
                  }}
                />{" "}
                {label}
              </label>
            ))}
            <p className="muted">
              Randomized events are chosen when a new game starts. Characters and turn order can be changed during setup.
            </p>
          </section>
          <section className="panel configuration-rules">
            <h2>Game rules</h2>
            <div className="configuration-rule-numbers">
              <label>
                Default initial infection cards
                <input
                  type="number"
                  min={0}
                  max={48}
                  value={form.initial}
                  onChange={(e) =>
                    setForm((f) => ({
                      ...f,
                      initial: Number(e.target.value),
                      cubeSettings: B.resizeCubeSettings(
                        f.cubeSettings,
                        Number(e.target.value),
                      ),
                    }))
                  }
                />
              </label>
              <label>
                Default hand limit
                <input
                  type="number"
                  min={1}
                  max={48}
                  value={form.handLimit}
                  onChange={(e) =>
                    setForm((f) => ({
                      ...f,
                      handLimit: Number(e.target.value),
                    }))
                  }
                />
              </label>
              <label>Actions per turn<input type="number" min={0} max={T.MAX_ACTION_COUNT} value={form.actionsPerTurn} onChange={e=>setForm(f=>({...f,actionsPerTurn:Number(e.target.value)}))}/></label>
            </div>
            <details className="advanced-options">
              <summary>Movement and construction rules</summary>
              <p className="muted">Panic thresholds: 0 disables that restriction.</p>
              <div className="configuration-rule-numbers">
                {([["flightBlockAt","Block flights at panic"],["roadCardAt","First road card at panic"],["roadSecondCardAt","Second road card at panic"],["buildBlockAt","Block construction at panic"]] as const).map(([key,label])=><label key={key}>{label}<input type="number" min={0} max={99} value={form.movementSettings[key]??2} onChange={e=>setForm(f=>({...f,movementSettings:{...f.movementSettings,[key]:Number(e.target.value)}}))}/></label>)}
              </div>
              <label className="check"><input type="checkbox" checked={form.movementSettings.buildRequiresCityCard!==false} onChange={e=>setForm(f=>({...f,movementSettings:{...f.movementSettings,buildRequiresCityCard:e.target.checked}}))}/> Construction requires the current city card</label>
            </details>
            <details className="advanced-options">
              <summary>Treatment rules</summary>
              <label>Cubes removed per ordinary treatment<input type="number" min={1} max={99} value={form.movementSettings.treatCubesPerAction??1} onChange={e=>setForm(f=>({...f,movementSettings:{...f.movementSettings,treatCubesPerAction:Number(e.target.value)}}))}/></label>
              <label className="check"><input type="checkbox" checked={form.movementSettings.treatCuredAll!==false} onChange={e=>setForm(f=>({...f,movementSettings:{...f.movementSettings,treatCuredAll:e.target.checked}}))}/> Cured disease treatment removes all cubes of the chosen color</label>
            </details>
            <details className="advanced-options">
              <summary>Card sharing rules</summary>
              <label className="check"><input type="checkbox" checked={form.movementSettings.shareRequiresCityCard!==false} onChange={e=>setForm(f=>({...f,movementSettings:{...f.movementSettings,shareRequiresCityCard:e.target.checked}}))}/> Share only the card matching the meeting city</label>
            </details>
            <details className="advanced-options">
              <summary>Cure rules</summary>
              <div className="configuration-rule-numbers">
                <label>Cards required for a cure<input type="number" min={1} max={99} value={form.movementSettings.cureCardsRequired??5} onChange={e=>setForm(f=>({...f,movementSettings:{...f.movementSettings,cureCardsRequired:Number(e.target.value)}}))}/></label>
              </div>
              <label className="check"><input type="checkbox" checked={form.movementSettings.cureRequiresStation!==false} onChange={e=>setForm(f=>({...f,movementSettings:{...f.movementSettings,cureRequiresStation:e.target.checked}}))}/> Curing requires a research station</label>
              <h3>Optional disease-specific card requirements</h3>
              <div className="configuration-rule-numbers">{E.COLORS.map(color=><label key={color}>{color}<input type="number" min={1} max={99} placeholder={String(form.movementSettings.cureCardsRequired??5)} value={form.movementSettings.cureCardsByColor?.[color]??""} onChange={e=>{const value=e.target.value;setForm(f=>{const overrides={...f.movementSettings.cureCardsByColor};if(value==="")delete overrides[color];else overrides[color]=Number(value);return {...f,movementSettings:{...f.movementSettings,cureCardsByColor:overrides}};});}}/></label>)}</div>
              <p className="muted">Leave a color blank to use the default requirement. Character card discounts still apply (minimum one card).</p>
            </details>
            <h3>Starting cards per player</h3>
            <div className="configuration-rule-numbers">
              {[2,3,4].map(n => <label key={n}>{n} players<input type="number" min={0} max={24} value={form.startingHands[n]} onChange={e => setForm(f => ({...f, startingHands:{...f.startingHands,[n]:Number(e.target.value)}}))} /></label>)}
            </div>
            <div className="rate-settings">
              <h3>Infection rate track</h3>
              <div className="rate-options">
                {form.rates.map((rate, index) => (
                  <label key={index}>
                    Step {index + 1}
                    <input
                      type="number"
                      min={1}
                      max={48}
                      aria-label={"Infection rate step " + (index + 1)}
                      value={rate}
                      onChange={(e) =>
                        setForm((f) => ({
                          ...f,
                          rates: f.rates.map((value, i) =>
                            i === index ? Number(e.target.value) : value,
                          ),
                        }))
                      }
                    />
                  </label>
                ))}
              </div>
            </div>
          </section>
        </div>
        <div className="configuration-top">
          <section className="panel">
            <h2>Special rules &amp; setup reminders</h2>
            <label>Special rules / notes<textarea rows={4} value={form.specialRules} onChange={e => setForm(f => ({...f,specialRules:e.target.value}))} /></label>
            <label>Extra physical setup tasks (one per line)<textarea rows={3} value={form.extraSetupTasks} onChange={e => setForm(f => ({...f,extraSetupTasks:e.target.value}))} /></label>
            <p className="muted">Notes and extra tasks are carried into every new game. Only configured tracker rules are applied automatically.</p>
          </section>
          <section className="panel">
            <h2>Loss conditions</h2>
            <label className="check"><input type="checkbox" checked={form.lossSettings.cubeSupply} onChange={e => setForm(f => ({...f,lossSettings:{...f.lossSettings,cubeSupply:e.target.checked}}))} />Not enough cubes for a required placement</label>
            <label className="check"><input type="checkbox" checked={form.lossSettings.playerDeck} onChange={e => setForm(f => ({...f,lossSettings:{...f.lossSettings,playerDeck:e.target.checked}}))} />Not enough player cards for a required draw</label>
            <label>Maximum outbreaks (0 disables)<input type="number" min={0} value={form.lossSettings.outbreakLimit ?? 0} onChange={e => setForm(f => ({...f,lossSettings:{...f.lossSettings,outbreakLimit:Number(e.target.value) || null}}))} /></label>
          </section>
        </div>
        <section className="panel"><h2>Objectives &amp; victory</h2><ObjectiveEditor value={form.objectiveSettings} config={config} onChange={objectiveSettings=>setForm(f=>({...f,objectiveSettings}))}/></section>
        <section className="panel notification-settings">
          <div className="section-head"><h2>Notification settings</h2><span className="pill">Acknowledgement required</span></div>
          <p className="muted">Choose which built-in conditions open a popup and customize their wording. Loss rules above still determine the outcome. These preferences apply to new games using this profile.</p>
          <div className="notification-settings-grid">
            {systemKeys.map(key=>{
              const setting=form.notifications[key];
              const update=(field:Partial<typeof setting>)=>setForm(f=>({...f,notifications:{...f.notifications,[key]:{...f.notifications[key],...field}}}));
              return <div className="notification-setting" key={key}>
                <label className="check"><input type="checkbox" checked={setting.enabled} onChange={e=>update({enabled:e.target.checked})}/>{SYSTEM_NOTIFICATIONS[key].label}</label>
                <details className="advanced-options"><summary>Customize message</summary>
                  <label>Title<input aria-label={SYSTEM_NOTIFICATIONS[key].label+" notification title"} value={setting.title} onChange={e=>update({title:e.target.value})}/></label>
                  <label>Message<textarea aria-label={SYSTEM_NOTIFICATIONS[key].label+" notification message"} rows={3} value={setting.message} onChange={e=>update({message:e.target.value})}/></label>
                  <button type="button" className="secondary small" onClick={()=>update({title:SYSTEM_NOTIFICATIONS[key].title,message:SYSTEM_NOTIFICATIONS[key].message})}>Restore wording</button>
                </details>
              </div>;
            })}
          </div>
        </section>
        <section className="panel configuration-cubes">
          <h2>Cube tracking</h2>
          <CubeSettingsEditor
            defaultMode
            settings={form.cubeSettings}
            initialCount={form.initial}
            onChange={(cubeSettings) =>
              setForm((f) => ({ ...f, cubeSettings }))
            }
          />
        </section>
        <section className="panel configuration-buildings">
          <h2>Buildings &amp; starting placements</h2>
          <p className="muted">Set the building types, pool sizes and starting locations for new games. Add only buildings already revealed in your campaign.</p>
          {removedBuildingPlacements>0&&<p className="notice">{removedBuildingPlacements} starting placement(s) refer to cities removed from the catalogue and will be removed when saving.</p>}
          <BuildingSettingsEditor cities={cities} settings={buildingSettings} onChange={settings=>setForm(f=>({...f,buildingSettings:settings}))}/>
        </section>
        <section className="panel configuration-buildings">
          <h2>Starting board state</h2>
          {removedBoardCities&&<p className="notice">Removed cities will be cleared from starting pawn and panic settings when saving.</p>}
          <BoardSettingsEditor cities={cities} settings={boardSettings} onChange={settings=>setForm(f=>({...f,boardSettings:settings}))}/>
        </section>
        <div
          className="configuration-catalogues"
          aria-label="Card and city catalogues"
        >
          <section className="panel configuration-city-catalogue">
            <div className="section-head">
              <h2>City catalogue</h2>
              <span className={"pill " + (total === 48 ? "good" : "")}>
                {total} / 48
              </span>
            </div>
            <p className="muted">
              Prefilled from an{" "}
              <a href={CATALOGUE_SOURCE} target="_blank" rel="noreferrer">
                openly licensed graph
              </a>
              . Edit names if your edition differs. The catalogue is reused on
              reset.
            </p>
            <div className="catalogue-counts">
              {E.COLORS.map((color, i) => (
                <span key={color}>
                  <span className={"dot " + color.toLowerCase()} />
                  {color} <strong>{split(form.cities[i]).length}</strong>
                </span>
              ))}
            </div>
            <details className="advanced-options">
              <summary>Edit city catalogue</summary>
              <div className="catalogue">
                {E.COLORS.map((c, i) => (
                  <label key={c}>
                    <span className="label-row">
                      <span className={"dot " + c.toLowerCase()} />
                      {c}
                      <span className="muted">
                        {split(form.cities[i]).length}
                      </span>
                    </span>
                    <textarea
                      aria-label={c + " cities"}
                      rows={6}
                      value={form.cities[i]}
                      onChange={(e) =>
                        setForm((f) => ({
                          ...f,
                          cities: f.cities.map((s, j) =>
                            j === i ? e.target.value : s,
                          ),
                        }))
                      }
                      placeholder={"Enter " + c.toLowerCase() + " city names"}
                    />
                  </label>
                ))}
              </div>
            </details>
          </section>
          <section className="panel configuration-city-catalogue">
            <ConnectionEditor
              cities={cities}
              connections={connections}
              orphaned={orphaned}
              onChange={(next) =>
                setForm((f) => ({
                  ...f,
                  connections: [
                    ...f.connections.filter(
                      ([a, b]) => !ids.has(a) || !ids.has(b),
                    ),
                    ...next,
                  ],
                }))
              }
            />
          </section>
          <section className="panel">
            <h2>Event catalogue</h2>
            <div className="chips">
              {INITIAL_EVENTS.map((name) => (
                <span key={name}>{name}</span>
              ))}
            </div>
            <ExtraEventNames
              value={form.extraEvents}
              onChange={(extraEvents) =>
                setForm((f) => ({ ...f, extraEvents }))
              }
            />
            <label>Funding / selected events<input type="number" min={0} max={config.eventCatalogue.length} value={form.funding} onChange={e => setForm(f => ({...f,funding:Number(e.target.value),fixedEvents:f.fixedEvents.slice(0,Number(e.target.value))}))} /></label>
            {form.setupRandomization.events ? <p className="muted">A new selection of {form.funding} funded events will be randomized at the beginning of each game.</p> : <>
              <p className="muted">{form.fixedEvents.length} / {form.funding} selected</p>
              <div role="group" aria-label="Funded event choices" className="event-options selectable">
                {config.eventCatalogue.map(name => <button key={name} type="button" aria-pressed={form.fixedEvents.includes(name)} disabled={!form.fixedEvents.includes(name) && form.fixedEvents.length >= form.funding} onClick={() => setForm(f => ({...f,fixedEvents:f.fixedEvents.includes(name) ? f.fixedEvents.filter(n => n !== name) : [...f.fixedEvents,name]}))}>{name}</button>)}
              </div>
            </>}
          </section>
          <section className="panel">
            <h2>Character catalogue</h2>
            <p className="muted">
              Select roles normally available in your physical game. Assign them
              to players during setup.
            </p>
            <div
              className="event-options selectable"
              role="group"
              aria-label="Default available characters"
            >
              {form.characterCatalogue.map((name) => (
                <button
                  type="button"
                  key={name}
                  aria-pressed={form.characters.includes(name)}
                  onClick={() =>
                    setForm((f) => ({
                      ...f,
                      characters: f.characters.includes(name)
                        ? f.characters.filter((n) => n !== name)
                        : [...f.characters, name],
                    }))
                  }
                >
                  {name}
                </button>
              ))}
            </div>
            <details className="advanced-options">
              <summary>Add a revealed character</summary>
              <div className="custom-name-row">
                <input
                  aria-label="Additional character name"
                  value={custom}
                  onChange={(e) => setCustom(e.target.value)}
                  placeholder="Name from your physical card"
                />
                <button
                  type="button"
                  className="secondary"
                  disabled={
                    !custom.trim() ||
                    form.characterCatalogue.some(
                      (name) =>
                        name.toLowerCase() === custom.trim().toLowerCase(),
                    )
                  }
                  onClick={() => {
                    const name = custom.trim();
                    setForm((f) => ({
                      ...f,
                      characterCatalogue: [...f.characterCatalogue, name],
                      characters: [...f.characters, name],
                    }));
                    setCustom("");
                  }}
                >
                  Add character
                </button>
              </div>
            </details>
          </section>
        </div>
        <EventDefinitionEditor catalogue={config.eventCatalogue} entries={form.eventDefinitions} onChange={eventDefinitions=>setForm(f=>({...f,eventDefinitions}))}/>
        <CharacterModifierEditor catalogue={form.characterCatalogue} entries={form.characterModifiers} rules={form.movementSettings} baseActions={form.actionsPerTurn} onChange={characterModifiers=>setForm(f=>({...f,characterModifiers}))}/>
        <div className="configuration-save">
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <p role="status" className="muted">
            {dirty
              ? "Unsaved changes"
              : saved
                ? "Configuration saved."
                : "All settings saved."}
          </p>
          <button className="primary" disabled={!dirty}>
            Save configuration
          </button>
        </div>
      </form>
    </>
  );
}
const GAME_TABS = [
  { id: "flow", label: "Game flow" },
  { id: "board", label: "Board" },
  { id: "infection", label: "Infection deck" },
  { id: "player", label: "Player deck" },
  { id: "history", label: "Activity / corrections" },
  { id: "objectives", label: "Objectives" },
  { id: "alerts", label: "Alerts" },
  { id: "campaign", label: "Campaign" },
  { id: "configuration", label: "Configuration" },
] as const;
type GameTab = (typeof GAME_TABS)[number]["id"];
type SetupFocus = E.SetupStep | "review" | null;

// One navigation component for setup and play. It stays outside the page
// content, so switching sections never duplicates or scrolls away the menu.
function SectionNavigation<T extends string>({ label, items, tab, onTab, enabled = () => true }: {
  label: string;
  items: readonly { id: T; label: string }[];
  tab: T;
  onTab: (tab: T) => void;
  enabled?: (id: T) => boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const menuId = label.toLowerCase().replace(/ /g, "-") + "-links";
  return <nav aria-label={label} className="section-navigation">
    <button className="section-menu-toggle" type="button" aria-label={"Toggle " + label.toLowerCase()} aria-expanded={expanded} aria-controls={menuId} onClick={() => setExpanded(!expanded)}>
      <span className="section-menu-icon" aria-hidden="true">☰</span>
      <span>{items.find(item => item.id === tab)?.label}</span>
      <span className="section-menu-chevron" aria-hidden="true">{expanded ? "▴" : "▾"}</span>
    </button>
    <div className={"section-links" + (expanded ? " expanded" : "")} id={menuId}>
      {items.map(({id,label}) => <button type="button" key={id} aria-pressed={tab === id} aria-current={tab === id ? "page" : undefined} disabled={!enabled(id)} onClick={() => {
        setExpanded(false);
        onTab(id);
        if (id !== tab && window.scrollY > 0) window.scrollTo(0,0);
      }}>{label}</button>)}
    </div>
  </nav>;
}
const SETUP_INFO: Record<
  E.SetupStep,
  { title: string; tab: GameTab; confirm: string }
> = {
  board: {
    title: "Prepare the board & markers",
    tab: "board",
    confirm: "Confirm board ready",
  },
  "special-rules": {
    title: "Special rules & extra setup",
    tab: "board",
    confirm: "Confirm special rules",
  },
  markers: {
    title: "Set starting markers",
    tab: "board",
    confirm: "Confirm markers ready",
  },
  players: {
    title: "Prepare players and pieces",
    tab: "board",
    confirm: "Confirm players ready",
  },
  "infection-deck": {
    title: "Prepare the infection deck",
    tab: "infection",
    confirm: "Confirm infection deck ready",
  },
  "initial-infections": {
    title: "Record initial infections",
    tab: "infection",
    confirm: "Confirm initial infections",
  },
  "player-deck": {
    title: "Prepare the player deck",
    tab: "player",
    confirm: "Confirm player deck ready",
  },
  "starting-hands": {
    title: "Record starting hands",
    tab: "player",
    confirm: "Confirm starting hands",
  },
  "epidemic-piles": {
    title: "Prepare epidemic piles",
    tab: "player",
    confirm: "Confirm epidemic piles ready",
  },
  "turn-order": {
    title: "Choose turn order",
    tab: "flow",
    confirm: "Confirm turn order",
  },
};
function StartingHands({ g, act }: { g: E.Game; act: Action }) {
  const [player, setPlayer] = useState(0);
  const cards = E.playerCards(g.config);
  const byId = (id: string) => cards.find((c) => c.id === id)!;
  if (E.isDigitalPlayer(g)) {
    const ready = E.startingHandsReady(g);
    const deckConfirmed = E.setupProgress(g).confirmed.includes("player-deck");
    return (
      <>
        <div className="section-head">
          <h3>Starting hands</h3>
          <span className="pill">
            {g.hands.flat().length} / {g.hands.length * g.config.handSize}
          </span>
        </div>
        <p className="muted">
          {g.config.handSize} starting cards per player are generated
          automatically for this setup step.
        </p>
        {g.config.events.length > 0 && <div className="chips" aria-label="Funded events in this game">{g.config.events.map(e => <span key={e.id}>{e.name}</span>)}</div>}
        {ready && g.config.setupRandomization?.events && g.config.events.length > 0 && !E.setupProgress(g).confirmed.includes("starting-hands") && (
          <button className="secondary" onClick={() => {
            if (confirm("Randomize the funded events again and replace all starting hands?")) act("Regenerate funded events and starting hands", E.regenerateDigitalSetupEvents);
          }}>Regenerate events and hands</button>
        )}
        {g.config.players.map((name, i) => (
          <div key={i} className="digital-starting-hand">
            <div className="section-head">
              <strong>{name}</strong>
              <span className="pill">
                {g.hands[i].length} / {g.config.handSize}
              </span>
            </div>
            <div className="chips">
              {g.hands[i].map((id) => (
                <span key={id}>
                  <Dot card={byId(id)} />
                  {byId(id).name}
                </span>
              ))}
            </div>
          </div>
        ))}
        {!ready && deckConfirmed && (
          <button
            className="secondary"
            onClick={() =>
              act("Deal digital starting hands", E.dealDigitalStartingHands)
            }
          >
            Generate starting hands
          </button>
        )}
        {ready &&
          deckConfirmed &&
          g.config.handSize > 0 &&
          !E.setupProgress(g).confirmed.includes("starting-hands") && (
            <button
              className="secondary"
              onClick={() => {
                if (
                  confirm(
                    "Replace all starting hands and reshuffle the digital player deck?",
                  )
                )
                  act(
                    "Regenerate starting hands",
                    E.regenerateDigitalStartingHands,
                  );
              }}
            >
              Regenerate starting hands
            </button>
          )}
        {!ready && !deckConfirmed && (
          <button className="secondary" onClick={() => act("Generate starting hands", next => {
            E.confirmSetupStep(next,"player-deck");
          })}>Generate starting hands</button>
        )}
        {ready && (
          <p className="success">
            All starting hands are dealt. Confirm to continue.
          </p>
        )}
      </>
    );
  }
  return (
    <>
      <p className="muted">
        Deal {g.config.handSize} starting card(s) to each player from the
        physical deck. Select each player and record their actual hand.
      </p>
      <div className="section-head">
        <h3>Starting hands</h3>
        <span className="pill">
          {g.hands.flat().length} / {g.hands.length * g.config.handSize}
        </span>
      </div>
      <div className="segmented">
        {g.config.players.map((name, i) => (
          <button
            aria-pressed={player === i}
            key={i}
            onClick={() => setPlayer(i)}
          >
            {name}{" "}
            <span>
              {g.hands[i].length}/{g.config.handSize}
            </span>
          </button>
        ))}
      </div>
      <div className="chips">
        {g.hands[player].map((id) => (
          <span key={id}>
            <Dot card={byId(id)} />
            {byId(id).name}
          </span>
        ))}
      </div>
      {g.hands[player].length < g.config.handSize ? (
        <CardPicker
          key={player}
          label="Starting cards"
          cards={cards.filter((c) => g.playerDeck.includes(c.id))}
          onPick={(id) =>
            act(
              "Starting hand: " +
                g.config.players[player] +
                " · " +
                byId(id).name,
              (g) => E.setupHand(g, player, id),
            )
          }
        />
      ) : (
        <p className="success">Hand complete.</p>
      )}
      {!E.startingHandsReady(g) && (
        <p className="muted">
          Record every player's complete hand before confirming this step.
        </p>
      )}
    </>
  );
}
function drawDigitalEpidemic(g: E.Game, act: Action) {
  const id = g.digitalInfection?.order.at(-1);
  if (!id) return;
  const name = g.config.cities.find((city) => city.id === id)?.name ?? id;
  act("Epidemic bottom: " + name, E.drawDigitalEpidemicBottom);
}
function drawDigitalPhase(g: E.Game, act: Action) {
  const count = Math.min(E.digitalRegularDrawTarget(g), E.infectionCount(g));
  if (!count) return;
  const names = g
    .digitalInfection!.order.slice(0, count)
    .map((id) => g.config.cities.find((city) => city.id === id)?.name ?? id);
  act("Infection draw: " + names.join(", "), E.drawDigitalInfectionPhase);
}
function DigitalDrawResult({ g }: { g: E.Game }) {
  const draw = g.digitalInfection?.lastDraw;
  const city = g.config.cities.find((c) => c.id === draw?.id);
  if (!draw || !city) return null;
  if (draw.kind === "regular") {
    const ids = g.digitalInfection?.lastRegularDraw ?? [draw.id];
    return (
      <div className="digital-draw-result" role="status" aria-live="polite">
        <div className="section-head">
          <span className="muted">Infection cards drawn</span>
          <span className="pill">
            {ids.length} {ids.length === 1 ? "card" : "cards"}
          </span>
        </div>
        <ol className="digital-draw-list" aria-label="Drawn infection cards">
          {ids.map((id, i) => {
            const card = g.config.cities.find((c) => c.id === id)!;
            return (
              <li key={id}>
                <span className="digital-draw-position">{i + 1}</span>
                <Dot card={card} />
                <strong>{card.name}</strong>
              </li>
            );
          })}
        </ol>
      </div>
    );
  }
  return (
    <div className="digital-draw-result" role="status" aria-live="polite">
      <span className="muted">
        {draw.kind === "epidemic"
          ? "Last epidemic bottom card"
          : "Last initial infection"}
      </span>
      <strong>
        <Dot card={city} />
        {city.name}
      </strong>
    </div>
  );
}
function InitialInfections({ g, act }: { g: E.Game; act: Action }) {
  const byId = (id: string) => g.config.cities.find((c) => c.id === id)!;
  return (
    <>
      <PhysicalReminders
        items={[
          E.isDigitalInfection(g)
            ? "Initial infections are generated automatically for this setup step."
            : "Draw and record the initial infection cards in their observed order.",
          ...(g.cubes
            ? [
                "Follow the configured placement list and match your physical board.",
              ]
            : g.config.initialInfections === 9
              ? [
                  "For the standard nine-card start, the first, second and third groups of three receive 3, 2 and 1 cubes per city respectively. Follow your current physical instructions if they differ.",
                ]
              : [
                  "Apply the initial infections according to your current physical instructions.",
                ]),
          E.isDigitalInfection(g)
            ? "Apply the revealed infections to your physical board. No physical infection discard is needed."
            : "Make sure the physical infection discard and board match the recorded cards.",
        ]}
      />
      <div className="section-head">
        <h3>Initial infections</h3>
        <span className="pill">
          {g.initialDrawn} / {g.config.initialInfections}
        </span>
      </div>
      {g.cubes ? (
        <CubePlacementList g={g} initial act={act} />
      ) : E.isDigitalInfection(g) ? (
        <>
          <ol className="ordered initial-digital-infections">
            {g.infectionDiscard.map((id, i) => (
              <li key={id}>
                <span>
                  <Dot card={byId(id)} />
                  {byId(id).name}
                </span>
                {g.config.initialInfections === 9 && (
                  <strong>
                    {3 - Math.floor(i / 3)} cube
                    {Math.floor(i / 3) === 2 ? "" : "s"}
                  </strong>
                )}
              </li>
            ))}
          </ol>
        </>
      ) : (
        <div className="chips">
          {g.infectionDiscard.map((id) => (
            <span key={id}>
              <Dot card={byId(id)} />
              {byId(id).name}
            </span>
          ))}
        </div>
      )}
      {!g.cubes?.needsReview && !E.initialInfectionsReady(g) ? (
        E.isDigitalInfection(g) ? (
          E.setupProgress(g).confirmed.includes("infection-deck") ? (
            <button
              className="secondary"
              onClick={() =>
                act("Draw initial infections", E.drawDigitalInitialInfections)
              }
            >
              Generate initial infections
            </button>
          ) : (
            <button className="secondary" onClick={() => act("Prepare digital infection deck", next => E.confirmSetupStep(next,"infection-deck"))}>Generate initial infections</button>
          )
        ) : (
          <CardPicker
            label="Infection cities"
            cards={g.config.cities.filter((c) =>
              E.edgeCards(g, "top").includes(c.id),
            )}
            onPick={(id) =>
              act("Initial infection: " + byId(id).name, (g) =>
                E.drawInfection(g, id),
              )
            }
          />
        )
      ) : (
        !g.cubes?.needsReview && (
          <p className="success">
            All initial cards recorded. Confirm once you have applied the
            physical infections.
          </p>
        )
      )}
      {E.isDigitalInfection(g) &&
        E.initialInfectionsReady(g) &&
        g.config.initialInfections > 0 &&
        E.setupProgress(g).confirmed.includes("infection-deck") &&
        !E.setupProgress(g).confirmed.includes("initial-infections") && (
          <button
            className="secondary"
            onClick={() => {
              const message = g.cubes
                ? "Replace initial infections and reset tracked cube counts, including manual cube edits? Remove the old physical placements and follow the new list."
                : "Replace initial infections? Remove the old physical placements and follow the new list.";
              if (confirm(message))
                act(
                  "Regenerate initial infections",
                  E.regenerateDigitalInitialInfections,
                );
            }}
          >
            Regenerate initial infections
          </button>
        )}
    </>
  );
}
function TurnOrderPicker({ g, act }: { g: E.Game; act: Action }) {
  const order = E.setupProgress(g).order;
  const commitOrder = (next: number[], label: string) =>
    act(label, (g) => E.setSetupTurnOrder(g, next));
  const move = (index: number, offset: number) => {
    const next = [...order];
    const target = index + offset;
    [next[index], next[target]] = [next[target], next[index]];
    commitOrder(
      next,
      "Reorder players: " + next.map((p) => g.config.players[p]).join(" → "),
    );
  };
  return (
    <>
      <p className="muted">
        Select players in the order they will take their turns, starting with
        the first player. Or randomize the entire order.
      </p>
      <div className="actions">
        <button
          className="secondary"
          onClick={() => {
            const next = E.randomPlayerOrder(g);
            commitOrder(
              next,
              "Randomize turn order: " +
                next.map((p) => g.config.players[p]).join(" → "),
            );
          }}
        >
          Randomize order
        </button>
        <button
          className="secondary"
          disabled={!order.length}
          onClick={() => commitOrder([], "Clear turn order")}
        >
          Clear order
        </button>
      </div>
      <div
        className="segmented"
        role="group"
        aria-label="Select players in turn order"
      >
        {g.config.players.map((name, i) => (
          <button
            key={i}
            disabled={order.includes(i)}
            onClick={() =>
              commitOrder([...order, i], "Add to turn order: " + name)
            }
          >
            {name}
          </button>
        ))}
      </div>
      <ol className="player-order-list" aria-label="Selected turn order">
        {g.config.players.map((_, i) => {
          const player = order[i];
          return (
            <li key={i}>
              <span className="step-indicator">{i + 1}</span>
              <strong>
                {player !== undefined
                  ? g.config.players[player]
                  : "Not selected"}
              </strong>
              {player !== undefined && (
                <div className="order-controls">
                  <button
                    className="secondary small"
                    aria-label={"Move " + g.config.players[player] + " earlier"}
                    disabled={i === 0}
                    onClick={() => move(i, -1)}
                  >
                    ↑
                  </button>
                  <button
                    className="secondary small"
                    aria-label={"Move " + g.config.players[player] + " later"}
                    disabled={i === order.length - 1}
                    onClick={() => move(i, 1)}
                  >
                    ↓
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </>
  );
}
function CharacterSetup({ g, act }: { g: E.Game; act: Action }) {
  const names = E.getAvailableCharacters(g);
  const known = E.getKnownCharacters(g);
  const assigned = E.getCharacterAssignments(g);
  const [player, setPlayer] = useState(0);
  const [custom, setCustom] = useState("");
  const update = (name: string | null) => {
    const next = [...assigned];
    next[player] = name;
    act(
      "Assign character: " +
        g.config.players[player] +
        " · " +
        (name ?? "Unassigned"),
      (g) => E.setCharacterAssignments(g, next),
    );
  };
  const setAvailable = (next: string[]) =>
    act("Update available characters", (g) => E.setCharacterCatalogue(g, next));
  const customName = custom.trim();
  return (
    <>
      <div className="section-head">
        <h3>Characters</h3>
        <span className="pill">
          {assigned.filter(Boolean).length} / {g.config.players.length} assigned
        </span>
      </div>
      {names.length ? (
        <>
          <div
            className="segmented character-players"
            role="group"
            aria-label="Choose player for character assignment"
          >
            {g.config.players.map((name, i) => (
              <button
                key={i}
                aria-pressed={player === i}
                onClick={() => setPlayer(i)}
              >
                {name}
                <small>{assigned[i] ?? "Unassigned"}</small>
              </button>
            ))}
          </div>
          <div className="section-head">
            <h3>Character for {g.config.players[player]}</h3>
            {assigned[player] && (
              <button className="secondary small" onClick={() => update(null)}>
                Clear assignment
              </button>
            )}
          </div>
          <div
            className="event-options selectable"
            role="group"
            aria-label={"Character for " + g.config.players[player]}
          >
            {names.map((name) => (
              <button
                key={name}
                aria-pressed={assigned[player] === name}
                disabled={assigned.some(
                  (value, i) => i !== player && value === name,
                )}
                onClick={() => update(assigned[player] === name ? null : name)}
              >
                {name}
              </button>
            ))}
          </div>
          <button
            className="secondary"
            disabled={names.length < g.config.players.length}
            onClick={() => {
              const next = E.randomCharacterAssignments(g);
              act("Randomize characters: " + next.join(", "), (g) =>
                E.setCharacterAssignments(g, next),
              );
            }}
          >
            Randomize characters
          </button>
          {names.length < g.config.players.length && (
            <p className="notice">
              Enable enough available characters for every player.
            </p>
          )}
        </>
      ) : (
        <p className="muted">
          Character tracking skipped. Enable characters below if you want to
          assign them.
        </p>
      )}
      <details className="advanced-options">
        <summary>
          Manage available characters for this game ({names.length})
        </summary>
        <p className="muted">
          Override the saved available characters for this game only. Use only
          names from your physical cards.
        </p>
        <div
          className="event-options selectable"
          role="group"
          aria-label="Available characters"
        >
          {known.map((name) => (
            <button
              key={name}
              aria-pressed={names.includes(name)}
              onClick={() =>
                setAvailable(
                  names.includes(name)
                    ? names.filter((item) => item !== name)
                    : [...names, name],
                )
              }
            >
              {name}
            </button>
          ))}
        </div>
        <div className="actions">
          <button
            className="secondary small"
            onClick={() => setAvailable([...STARTING_CHARACTERS])}
          >
            Use starting characters
          </button>
          <button
            className="secondary small"
            onClick={() => setAvailable([])}
            disabled={!names.length}
          >
            Skip character tracking
          </button>
        </div>
        <div className="custom-name-row">
          <input
            aria-label="Additional character name"
            placeholder="Add a character from your cards"
            value={custom}
            onChange={(e) => setCustom(e.target.value)}
          />
          <button
            className="secondary"
            disabled={
              !customName ||
              known.some(
                (name) => name.toLowerCase() === customName.toLowerCase(),
              )
            }
            onClick={() => {
              setAvailable([...names, customName]);
              setCustom("");
            }}
          >
            Add character
          </button>
        </div>
      </details>
    </>
  );
}
function SpecialSetup({g,act}: {g:E.Game;act:Action}) {
  const confirmed = E.setupProgress(g).extraConfirmed ?? [];
  return <>
    {g.config.specialRules && <p className="special-rule-note">{g.config.specialRules}</p>}
    {(g.config.extraSetupTasks ?? []).map((task,index) => <label className="check" key={task}><input type="checkbox" checked={confirmed.includes(index)} onChange={() => act("Toggle extra task: " + task, next => E.toggleExtraSetupTask(next,index))} />{task}</label>)}
  </>;
}
function SetupStepCard({
  g,
  act,
  step,
  showBoardState = true,
}: {
  g: E.Game;
  act: Action;
  step: E.SetupStep;
  showBoardState?: boolean;
}) {
  const info = SETUP_INFO[step];
  const confirmed = E.visibleSetupConfirmed(g,step);
  return (
    <section className="panel action-panel">
      <div className="section-head">
        <h2>{info.title}</h2>
        <span className={"pill " + (confirmed ? "good" : "")}>
          {confirmed ? "Confirmed" : "Pending"}
        </span>
      </div>
      {step === "board" ? (
        <>
        <PhysicalReminders
          items={[
            "Lay out the physical board and the components needed for this game.",
            "Check the setup instructions you have already unlocked, including any changes that apply to this game.",
            "Set the outbreak marker to its starting position.",
            "Set the infection-rate marker to the beginning of the track (" + g.config.rates[0] + ").",
            "Prepare the remaining markers and supplies according to your physical instructions.",
          ]}
        />
        <StartingBuildings g={g}/>
        {showBoardState&&<StartingBoardState g={g}/>}
        </>
      ) : step === "special-rules" ? (
        <SpecialSetup g={g} act={act} />
      ) : step === "players" ? (
        <>
          <CharacterSetup g={g} act={act} />
          {showBoardState&&<PlayerLocations g={g} act={act}/>}
          <PhysicalReminders
            items={[
              "Prepare the chosen characters and their player pieces.",
              "Place starting pawns and any other player pieces where your current physical setup instructions require them.",
            ]}
          />
        </>
      ) : step === "infection-deck" ? (
        <PhysicalReminders
          items={
            E.isDigitalInfection(g)
              ? [
                  "The digital infection deck contains " +
                    g.config.cities.length +
                    " city cards and is already shuffled.",
                  "Keep the physical infection cards in the box. Confirm to generate the initial infections.",
                ]
              : [
                  "Separate the " +
                    g.config.cities.length +
                    " physical infection cards from the player cards.",
                  "Shuffle the infection deck and leave the discard area empty.",
                ]
          }
        />
      ) : step === "initial-infections" ? (
        <InitialInfections g={g} act={act} />
      ) : step === "player-deck" ? (
        <>
          <PhysicalReminders
            items={
              E.isDigitalPlayer(g)
                ? [
                    "Select the funded events for the digital deck. The app shuffles them with the configured ordinary cards.",
                    "Epidemics are not included in the starting deal. You do not need a physical player deck.",
                  ]
                : [
                    "Set the five epidemic cards aside until after dealing starting hands.",
                    "Include only the funded event cards selected below.",
                    "Shuffle the remaining ordinary player deck before dealing.",
                  ]
            }
          />
          <div className="chips">{g.config.events.length ? g.config.events.map(e => <span key={e.id}>{e.name}</span>) : <span>No funded events</span>}</div>
          {g.config.setupRandomization?.events && g.config.events.length > 0 && E.canChangeSetupEvents(g) && !confirmed && <button className="secondary" onClick={() => act("Regenerate funded events", next => {
            const catalogue = next.config.eventCatalogue ?? [];
            E.setSetupEvents(next, E.shuffled(catalogue).slice(0,next.config.events.length), catalogue);
          })}>Regenerate funded events</button>}
        </>
      ) : step === "starting-hands" ? (
        <StartingHands g={g} act={act} />
      ) : step === "epidemic-piles" ? (
        <>
          <PhysicalReminders
            items={
              E.isDigitalPlayer(g)
                ? [
                    "The app will prepare the five digital piles with one hidden epidemic per pile using the sizes below.",
                    "No physical shuffling or stacking is needed.",
                  ]
                : [
                    "After dealing starting hands, divide the remaining ordinary player cards into five piles of the indicated sizes.",
                    "Shuffle one physical epidemic card into each pile separately.",
                    "Stack the five piles in the shown top-to-bottom order without mixing them together.",
                  ]
            }
          />
          {E.startingHandsReady(g) ? (
            <table className="setup-pile-table">
              <thead>
                <tr>
                  <th>Pile (top to bottom)</th>
                  <th>Ordinary</th>
                  <th>Epidemic</th>
                  <th>Total</th>
                </tr>
              </thead>
              <tbody>
                {E.makePiles(g.playerDeck.length).map((pile, i) => (
                  <tr key={i}>
                    <th scope="row">Pile {i + 1}</th>
                    <td>{pile.remaining - 1}</td>
                    <td>1</td>
                    <td>{pile.remaining}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="notice">
              Finish recording all starting hands to calculate the pile sizes.
            </p>
          )}
        </>
      ) : (
        <TurnOrderPicker g={g} act={act} />
      )}
      {confirmed ? (
        <button
          className="secondary"
          onClick={() =>
            act("Reopen setup: " + info.title, (g) =>
              E.reopenVisibleSetupStep(g, step),
            )
          }
        >
          Mark {info.title.toLowerCase()} incomplete
        </button>
      ) : (
        <button
          className="primary"
          disabled={
            !E.canConfirmSetup(g, step) ||
            (step === "players" && g.config.characters === undefined)
          }
          onClick={() =>
            act("Setup confirmed: " + info.title, (g) =>
              E.confirmVisibleSetupStep(g, step),
            )
          }
        >
          {info.confirm}
        </button>
      )}
    </section>
  );
}
function SetupChecklist({
  g,
  current,
  focus,
  onSelect,
}: {
  g: E.Game;
  current?: E.SetupStep;
  focus: SetupFocus;
  onSelect: (step: SetupFocus) => void;
}) {
  const steps = E.visibleSetupSteps(g);
  const confirmed = steps.filter(step => E.visibleSetupConfirmed(g, step));
  return (
    <section className="panel">
      <div className="section-head">
        <h2>Setup checklist</h2>
        <span className="pill">
          {confirmed.length} / {steps.length}
        </span>
      </div>
      <ol className="setup-checklist">
        {steps.map((step, i) => (
          <li key={step} aria-current={step === current ? "step" : undefined}>
            <button
              className={
                "setup-checklist-step " + (step === current ? "current" : "")
              }
              onClick={() => onSelect(step==="turn-order"?"review":step)}
            >
              <span className="step-indicator">
                {confirmed.includes(step) ? "✓" : i + 1}
              </span>
              <span>{SETUP_INFO[step].title}</span>
              <small>
                {confirmed.includes(step) ? "Confirmed" : "Pending"}
              </small>
            </button>
          </li>
        ))}
      </ol>
      <button className="secondary" aria-pressed={focus==="review"} onClick={()=>onSelect("review")}>Review &amp; start</button>
    </section>
  );
}
function SetupReview({ g, onFinish }: { g: E.Game; onFinish: () => void }) {
  const complete = E.setupComplete(g);
  return (
    <section className="panel action-panel">
      <h2>Ready to start?</h2>
      <p className="muted">
        All starting observations and physical setup steps must be confirmed
        before tracking the first turn.
      </p>
      <div className="setup-review-stats">
        <div>
          <span>
            Starting hands ·{" "}
            {E.isDigitalPlayer(g) ? "digital deck" : "physical deck"}
          </span>
          <strong>
            {g.hands.flat().length} / {g.config.handSize * g.hands.length}
          </strong>
        </div>
        <div>
          <span>
            Initial infections ·{" "}
            {E.isDigitalInfection(g) ? "digital deck" : "physical deck"}
          </span>
          <strong>
            {g.initialDrawn} / {g.config.initialInfections}
          </strong>
        </div>
        <div>
          <span>Turn order</span>
          <strong>
            {E.setupProgress(g)
              .order.map((p) => g.config.players[p])
              .join(" → ") || "Not selected"}
          </strong>
        </div>
      </div>
      <p className={complete ? "success" : "notice"}>
        {complete
          ? "All setup steps confirmed."
          : "Confirm the remaining setup steps before continuing."}
      </p>
      <button className="primary" disabled={!complete} onClick={onFinish}>
        Start tracking
      </button>
    </section>
  );
}
function Starting({
  g,
  act,
  tab,
  focus,
  onSelect,
  onFinish,
  savedReference,
}: {
  g: E.Game;
  act: Action;
  tab: GameTab;
  savedReference: Configuration;
  focus: SetupFocus;
  onSelect: (step: SetupFocus) => void;
  onFinish: () => void;
}) {
  const steps = E.visibleSetupSteps(g);
  const confirmed = steps.filter(step => E.visibleSetupConfirmed(g, step));
  const current = steps.find((step) => !confirmed.includes(step));
  const selected = focus==="review" ? "turn-order" : focus??current;
  const visibleSteps = tab==="flow"
    ? selected&&steps.includes(selected)?[selected]:[]
    : steps.filter(step=>SETUP_INFO[step].tab===tab);
  const tasks = (
      <div className="setup-guide-layout">
        <div className="column">
          {tab === "flow" && selected && (
            <div className="setup-step-progress" role="status">
              Step {steps.indexOf(selected) + 1} of{" "}
              {steps.length} · {confirmed.length} confirmed
            </div>
          )}
          {visibleSteps.map((step) => (
            <SetupStepCard key={step} g={g} act={act} step={step} showBoardState={tab!=="board"}/>
          ))}
          {tab==="flow" && (focus==="review"||!current) && (
            <SetupReview g={g} onFinish={onFinish} />
          )}
        </div>
        <SetupChecklist g={g} current={current} focus={focus} onSelect={onSelect} />
      </div>
  );
  return <main>
    <section className="game-heading"><div>
      <span className="eyebrow">SETUP IN PROGRESS</span>
      <h1>{tab==="board"?"Board":"Game setup"}</h1>
    </div></section>
    {tab==="board"?<BoardWorkspace g={g} act={act} savedReference={savedReference}>{tasks}</BoardWorkspace>:tasks}
  </main>;
}
function ProbabilityTable({
  g,
  deck,
  draws,
  guided = false,
}: {
  g: E.Game;
  deck: "infection" | "player";
  draws: number;
  guided?: boolean;
}) {
  const [query, setQuery] = useState(""),
    [color, setColor] = useState("All"),
    [available, setAvailable] = useState(false);
  const cards = (
    deck === "infection" ? g.config.cities : E.playerCards(g.config)
  ).map((c) => ({
    c,
    next:
      deck === "infection"
        ? E.infectionProbability(g, c.id, 1)
        : E.playerTargetProbability(g, [c.id], 1),
    phase:
      deck === "infection"
        ? (guided ? E.skipDueNow(g) : g.skip)
          ? 0
          : E.infectionProbability(g, c.id, draws)
        : E.playerTargetProbability(g, [c.id], draws),
  }));
  const filtered = cards
    .filter(
      ({ c, phase, next }) =>
        searchable(c.name).includes(searchable(query)) &&
        (color === "All" ||
          (color === "Event" ? !c.color : c.color === color)) &&
        (!available || phase > 0 || next > 0),
    )
    .sort(
      (a, b) =>
        b.phase - a.phase ||
        b.next - a.next ||
        a.c.name.localeCompare(b.c.name),
    );
  return (
    <section className="panel probabilities">
      <div className="section-head">
        <h2>Card probabilities</h2>
        <span className="muted">{filtered.length} cards</span>
      </div>
      <p className="muted">
        {deck === "infection"
          ? guided
            ? "Next card and at least once in the remaining regular infection draws, assuming no intervening epidemic. Not outbreak risk."
            : "Next card and at least once in the next full regular infection phase, assuming no intervening epidemic. Not outbreak risk."
          : "At least once in the selected number of upcoming player cards; no unobserved card order is assumed."}
      </p>
      {deck === "infection" && g.pending > 0 && (
        <p className="notice">
          Resolve the pending epidemic(s) before using infection probabilities.
        </p>
      )}
      <div className="picker-tools">
        <input
          type="search"
          placeholder="Search card name"
          aria-label="Search probabilities"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <select
          aria-label="Probability color filter"
          value={color}
          onChange={(e) => setColor(e.target.value)}
        >
          {["All", ...E.COLORS, ...(deck === "player" ? ["Event"] : [])].map(
            (c) => (
              <option key={c}>{c}</option>
            ),
          )}
        </select>
      </div>
      <label className="check">
        <input
          type="checkbox"
          checked={available}
          onChange={(e) => setAvailable(e.target.checked)}
        />{" "}
        Hide zero-probability cards
      </label>
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th>Card</th>
              <th>Next card</th>
              <th>
                {deck === "infection"
                  ? guided
                    ? "Remaining phase"
                    : "Next phase"
                  : draws === 1
                    ? "1 draw"
                    : "2 draws"}
              </th>
            </tr>
          </thead>
          <tbody>
            {filtered.map(({ c, next, phase }) => (
              <tr key={c.id}>
                <td>
                  <Dot card={c} />
                  {c.name}
                </td>
                <td>{deck === "infection" && g.pending ? "—" : pct(next)}</td>
                <td className="prob-value">
                  {deck === "infection" && g.pending ? (
                    "—"
                  ) : (
                    <>
                      <span
                        className="bar"
                        style={{ width: phase * 100 + "%" }}
                      />
                      {pct(phase)}
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!filtered.length && <p className="muted">No matching cards.</p>}
      </div>
    </section>
  );
}
function PhysicalReminders({ items }: { items: string[] }) {
  return (
    <aside className="physical-reminders" aria-label="Physical reminders">
      <strong>Physical reminders</strong>
      <ul>
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </aside>
  );
}
function InfectionDrawPanel({
  g,
  act,
  guided = false,
}: {
  g: E.Game;
  act: Action;
  guided?: boolean;
}) {
  const digital = E.isDigitalInfection(g);
  const digitalTarget = E.digitalRegularDrawTarget(g);
  const digitalCount = Math.min(digitalTarget, E.infectionCount(g));
  const digitalComplete =
    digital && !g.pending && g.guide?.phase === "complete" && !g.guide.paused;
  const alignedGuide = g.guide && !g.guide.paused ? g.guide : undefined;
  const showDigitalResult =
    digital &&
    (g.pending > 0
      ? g.digitalInfection?.lastDraw?.kind === "epidemic"
      : !alignedGuide ||
        ((alignedGuide.phase === "infection" ||
          alignedGuide.phase === "complete") &&
          g.digitalInfection?.lastDraw?.kind === "regular" &&
          g.digitalInfection.lastDraw.id === alignedGuide.lastInfection));
  const waitingForPlayerDraws =
    (digital || E.isDigitalPlayer(g)) &&
    g.guide &&
    !g.guide.paused &&
    g.guide.phase === "draw" &&
    g.guide.drawn < 2;
  const map = new Map(g.config.cities.map((c) => [c.id, c]));
  const cards = (ids: string[]) => ids.map((id) => map.get(id)!);
  const byName = (id: string) => map.get(id)?.name ?? id;
  const [pause, setPause] = useState(false);
  const lastCity = g.guide?.lastInfection
    ? byName(g.guide.lastInfection)
    : undefined;
  return (
    <section className="panel action-panel">
      <div className="section-head">
        <h2>
          {g.pending
            ? "Resolve epidemic"
            : digitalComplete
              ? "Infection phase complete"
              : digital
                ? "Draw infection cards"
                : "Record infection draw"}
        </h2>
        <span className="pill">
          {g.pending
            ? g.pending + " pending"
            : digitalComplete
              ? "Draw complete"
              : E.skipDueNow(g)
                ? "Phase skipped"
                : guided && g.guide?.phase === "infection"
                  ? g.guide.infected + " / " + g.guide.infectionTarget
                  : E.rate(g) + " / phase"}
        </span>
      </div>
      {showDigitalResult && !g.cubes && <DigitalDrawResult g={g} />}
      {g.cubes &&
        (g.cubes.needsReview ||
          !guided ||
          g.intensifying ||
          alignedGuide?.lastInfection) && <CubePlacementList g={g} act={act} />}
      {g.cubes?.needsReview ? (
        <p className="notice">
          Reconcile the physical board in Board before continuing infections.
        </p>
      ) : g.intensifying ? (
        <>
          {digital ? (
            <PhysicalReminders
              items={[
                g.cubes
                  ? "Apply the listed cube placements and outbreak marker changes once."
                  : "Resolve the revealed epidemic infection and any outbreaks on the board.",
                "Apply any permitted event effects before the shuffle.",
                "The app will shuffle the digital discard onto the top of the deck.",
              ]}
            />
          ) : guided ? (
            <PhysicalReminders
              items={[
                lastCity
                  ? "Make sure the epidemic infection in " +
                    lastCity +
                    " is resolved."
                  : "Resolve the epidemic infection on the physical board.",
                g.cubes
                  ? "Apply the listed placements and outbreak marker changes once."
                  : "Resolve any resulting outbreaks.",
                "Apply and record any event effects before the shuffle.",
                "Shuffle the infection discard, place it on top of the deck, then record intensify.",
              ]}
            />
          ) : (
            <p className="notice">
              Bottom draw recorded. Apply any permitted event effects, then
              confirm the discard was shuffled onto the deck.
            </p>
          )}
          <button
            className="primary"
            onClick={() => act("Intensify infection discard", E.intensify)}
          >
            {digital ? "Shuffle discard onto deck" : "Record intensify"}
          </button>
        </>
      ) : g.pending > 0 ? (
        <>
          {waitingForPlayerDraws ? (
            <p className="notice">
              Record both player cards before resolving any epidemic.
            </p>
          ) : digital ? (
            <>
              <PhysicalReminders
                items={[
                  "Advance the physical infection-rate marker for this epidemic.",
                  g.cubes
                    ? "Draw the digital bottom card and apply the resulting placement instructions."
                    : "Draw the digital bottom card, resolve its infection and any outbreaks on the board.",
                  "Apply any permitted event effects before shuffling the discard.",
                ]}
              />
              <button
                className="primary"
                disabled={!E.infectionCount(g)}
                onClick={() => drawDigitalEpidemic(g, act)}
              >
                Draw epidemic bottom card
              </button>
              {!E.infectionCount(g) && (
                <p className="notice">
                  The infection deck is empty. Check your physical game
                  instructions.
                </p>
              )}
            </>
          ) : (
            <>
              {guided ? (
                <PhysicalReminders
                  items={[
                    "Make sure the physical infection-rate marker has advanced one position for this epidemic.",
                    "Draw the bottom infection card and select it below.",
                    g.cubes
                      ? "Apply the placement instructions and marker changes before shuffling."
                      : "Resolve its infection and any outbreaks, then shuffle the discard onto the top of the deck.",
                  ]}
                />
              ) : (
                <>
                  <p className="muted">
                    {g.cubes
                      ? "Select the observed bottom card, apply the placement instructions, then record intensify."
                      : "Select the observed bottom card. The default records the increased rate and the completed shuffle of the discard onto the top."}
                  </p>
                  {!g.cubes && (
                    <label className="check">
                      <input
                        type="checkbox"
                        checked={pause}
                        onChange={(e) => setPause(e.target.checked)}
                      />{" "}
                      Pause before intensify for an observed event effect
                    </label>
                  )}
                </>
              )}
              <CardPicker
                key="bottom"
                label="Bottom card"
                cards={cards(E.edgeCards(g, "bottom"))}
                onPick={(id) => {
                  act(
                    (guided || pause || g.cubes
                      ? "Epidemic bottom: "
                      : "Resolve epidemic: ") + byName(id),
                    (g) =>
                      guided || pause || g.cubes
                        ? E.recordEpidemicBottom(g, id)
                        : E.resolveEpidemic(g, id),
                  );
                  setPause(false);
                }}
              />
            </>
          )}
        </>
      ) : digitalComplete ? (
        <p className="notice">
          {g.cubes
            ? "Apply the displayed placements once and continue to the next turn."
            : "Resolve any remaining infections on the board and continue to the next turn."}
        </p>
      ) : E.skipDueNow(g) ? (
        <>
          <p className="notice">
            The next regular infection phase is marked skipped.
          </p>
          <button
            className="primary"
            onClick={() => act("Acknowledge skipped phase", E.acknowledgeSkip)}
          >
            Acknowledge skipped phase
          </button>
        </>
      ) : (
        <>
          {g.skip && !E.skipDueNow(g) && (
            <p className="notice">
              The following infection phase is marked skipped. Finish the
              current phase.
            </p>
          )}
          {digital ? (
            <PhysicalReminders
              items={[
                "Resolve the revealed cities in the displayed order.",
                g.cubes
                  ? "Apply the displayed cube placements and marker changes once in draw order."
                  : "Resolve any resulting outbreaks before starting the next turn.",
              ]}
            />
          ) : (
            guided && (
              <PhysicalReminders
                items={[
                  ...(lastCity
                    ? [
                        g.cubes
                          ? "Before the next draw, apply the displayed placements and marker changes once."
                          : "Before the next draw, make sure the infection in " +
                            lastCity +
                            " and any resulting outbreaks are resolved.",
                      ]
                    : []),
                  "Draw and record one infection card.",
                  g.cubes
                    ? "Apply the placement instructions before drawing the next card."
                    : "Resolve the city's infection and any outbreaks before drawing the next card.",
                ]}
              />
            )
          )}
          {digital ? (
            <>
              <button
                className="primary"
                onClick={() => drawDigitalPhase(g, act)}
                disabled={!digitalCount}
              >
                Draw {digitalCount || digitalTarget} infection{" "}
                {digitalCount === 1 ? "card" : "cards"}
              </button>
              {digitalCount < digitalTarget && (
                <p className="notice">
                  Only {digitalCount} of the {digitalTarget} required cards
                  remain in the infection deck. Check your physical game
                  instructions.
                </p>
              )}
            </>
          ) : (
            <CardPicker
              key="top"
              label="Top card"
              cards={cards(E.edgeCards(g, "top"))}
              onPick={(id) =>
                act("Infection draw: " + byName(id), (g) =>
                  E.drawInfection(g, id),
                )
              }
            />
          )}
        </>
      )}
    </section>
  );
}
function InfectionEffects({ g, act }: { g: E.Game; act: Action }) {
  const digital = E.isDigitalInfection(g);
  const map = new Map(g.config.cities.map((c) => [c.id, c]));
  const cards = (ids: string[]) => ids.map((id) => map.get(id)!);
  const byName = (id: string) => map.get(id)?.name ?? id;
  const deckIds = g.layers.flatMap((l) => l.cards);
  const [effect, setEffect] = useState<"none" | "remove" | "reveal">("none"),
    [observed, setObserved] = useState<string[]>([]),
    [reordered, setReordered] = useState<string[]>([]),
    [editing, setEditing] = useState(false);
  const [revealCount, setRevealCount] = useState(Math.min(6, deckIds.length));
  const resetReveal = () => {
    setObserved([]);
    setReordered([]);
    setEditing(false);
  };
  return (
    <section className="panel">
      <h2>Manual deck corrections</h2>
      <p className="muted">
        Use Play event for supported event cards. These corrections are only for
        exceptional physical effects or inaccurate observations. Do not apply an
        effect twice; these controls do not spend an event card.
      </p>
      <div className="actions">
        <button
          className="secondary"
          onClick={() => {
            setEffect(effect === "remove" ? "none" : "remove");
            resetReveal();
          }}
        >
          Remove from discard
        </button>
        <button
          className="secondary"
          onClick={() => {
            setEffect(effect === "reveal" ? "none" : "reveal");
            if (digital) setRevealCount(Math.min(6, deckIds.length));
            resetReveal();
          }}
        >
          Reveal / reorder top
        </button>
        <button
          className="secondary"
          disabled={g.skip}
          onClick={() => act("Mark next infection phase skipped", E.setSkip)}
        >
          Skip next phase
        </button>
      </div>
      {effect === "remove" && (
        <div className="effect">
          <h3>Remove infection discard card</h3>
          <CardPicker
            label="Discard"
            cards={cards(g.infectionDiscard)}
            onPick={(id) =>
              act("Remove infection card: " + byName(id), (g) =>
                E.removeInfectionDiscard(g, id),
              )
            }
          />
        </div>
      )}
      {effect === "reveal" && (
        <div className="effect">
          <h3>
            {editing
              ? "New top-to-bottom order"
              : digital
                ? "Reveal top cards"
                : "Record revealed top-to-bottom order"}
          </h3>
          {!editing ? (
            digital ? (
              <>
                <label>
                  Number of cards to reveal
                  <input
                    type="number"
                    min={1}
                    max={deckIds.length}
                    value={revealCount}
                    onChange={(e) => setRevealCount(Number(e.target.value))}
                  />
                </label>
                <button
                  className="primary"
                  disabled={
                    !Number.isInteger(revealCount) ||
                    revealCount < 1 ||
                    revealCount > deckIds.length
                  }
                  onClick={() => {
                    const ids = g.digitalInfection!.order.slice(0, revealCount);
                    act(
                      "Reveal top " + revealCount + " infection cards",
                      (next) => E.revealDigitalTop(next, revealCount),
                    );
                    setObserved(ids);
                    setReordered(ids);
                    setEditing(true);
                  }}
                >
                  Reveal top cards
                </button>
              </>
            ) : (
              <>
                <ol className="ordered">
                  {observed.map((id) => (
                    <li key={id}>{byName(id)}</li>
                  ))}
                </ol>
                <CardPicker
                  label="Revealed card"
                  cards={cards(deckIds.filter((id) => !observed.includes(id)))}
                  onPick={(id) => setObserved((prev) => [...prev, id])}
                />
                <button
                  className="primary"
                  disabled={!observed.length}
                  onClick={() => {
                    setReordered([...observed]);
                    setEditing(true);
                  }}
                >
                  Continue to reorder
                </button>
              </>
            )
          ) : (
            <>
              <ol className="ordered">
                {reordered.map((id, i) => (
                  <li key={id}>
                    <span>{byName(id)}</span>
                    <div>
                      <button
                        aria-label={"Move " + byName(id) + " up"}
                        className="secondary small"
                        disabled={!i}
                        onClick={() =>
                          setReordered((a) =>
                            a.map((v, j) =>
                              j === i ? a[i - 1] : j === i - 1 ? a[i] : v,
                            ),
                          )
                        }
                      >
                        ↑
                      </button>{" "}
                      <button
                        aria-label={"Move " + byName(id) + " down"}
                        className="secondary small"
                        disabled={i === reordered.length - 1}
                        onClick={() =>
                          setReordered((a) =>
                            a.map((v, j) =>
                              j === i ? a[i + 1] : j === i + 1 ? a[i] : v,
                            ),
                          )
                        }
                      >
                        ↓
                      </button>
                    </div>
                  </li>
                ))}
              </ol>
              <button
                className="primary"
                onClick={() => {
                  act(
                    "Reveal / reorder " + observed.length + " infection cards",
                    (g) => E.revealTop(g, observed, reordered),
                  );
                  resetReveal();
                }}
              >
                {digital ? "Apply new order" : "Apply observed order"}
              </button>
              {digital && (
                <p className="muted">
                  The revealed order is already saved. Reorder only as permitted
                  by your event.
                </p>
              )}
            </>
          )}
          <button className="secondary" onClick={resetReveal}>
            Clear selection
          </button>
        </div>
      )}
    </section>
  );
}
function Infection({ g, act }: { g: E.Game; act: Action }) {
  const map = new Map(g.config.cities.map((c) => [c.id, c]));
  const cards = (ids: string[]) => ids.map((id) => map.get(id)!);
  return (
    <div className="two-col">
      <div className="column">
        <InfectionDrawPanel g={g} act={act} />
        <section className="panel">
          <div className="section-head">
            <h2>Infection layers</h2>
            <span className="muted">Top → bottom</span>
          </div>
          {!g.layers.length && <p className="muted">Empty deck</p>}
          {g.layers.map((l, i) => (
            <details key={i} className="layer" open={i === 0}>
              <summary>
                <span className="layer-index">
                  {i === 0
                    ? "TOP"
                    : i === g.layers.length - 1
                      ? "BOTTOM"
                      : "LAYER " + (i + 1)}
                </span>
                <strong>{l.cards.length} cards</strong>
                <span className="muted">
                  {l.known ? "Known order" : "Shuffled"}
                </span>
              </summary>
              <div className="chips">
                {cards(l.cards).map((c) => (
                  <span key={c.id}>
                    <Dot card={c} />
                    {c.name}
                  </span>
                ))}
              </div>
            </details>
          ))}
          <details className="layer">
            <summary>
              <strong>Discard</strong>
              <span>{g.infectionDiscard.length}</span>
            </summary>
            <div className="chips">
              {cards(g.infectionDiscard).map((c) => (
                <span key={c.id}>
                  <Dot card={c} />
                  {c.name}
                </span>
              ))}
            </div>
          </details>
          <details className="layer">
            <summary>
              <strong>Removed</strong>
              <span>{g.infectionRemoved.length}</span>
            </summary>
            <div className="chips">
              {cards(g.infectionRemoved).map((c) => (
                <span key={c.id}>
                  <Dot card={c} />
                  {c.name}
                </span>
              ))}
            </div>
          </details>
        </section>
      </div>
      <ProbabilityTable g={g} deck="infection" draws={E.rate(g)} />
    </div>
  );
}
function PlayerSelector({
  g,
  player,
  onSelect,
}: {
  g: E.Game;
  player: number;
  onSelect: (n: number) => void;
}) {
  return (
    <div className="segmented" role="group" aria-label="Select player">
      {g.config.players.map((n, i) => (
        <button key={i} aria-pressed={player === i} onClick={() => onSelect(i)}>
          {n} <span>{g.hands[i].length}</span>
        </button>
      ))}
    </div>
  );
}
function DigitalPlayerDrawResult({ g }: { g: E.Game }) {
  const draw = g.digitalPlayer?.lastDraw;
  if (!draw) return null;
  const cards = E.playerCards(g.config);
  return (
    <div className="digital-draw-result" role="status" aria-live="polite">
      <div className="section-head">
        <span className="muted">
          {g.config.players[draw.player]} · Player cards drawn
        </span>
        <span className="pill">
          {draw.cards.length} {draw.cards.length === 1 ? "card" : "cards"}
        </span>
      </div>
      <ol className="digital-draw-list" aria-label="Drawn player cards">
        {draw.cards.map((id, i) => {
          const card = cards.find((c) => c.id === id);
          return (
            <li
              key={i}
              className={id === E.EPIDEMIC ? "digital-epidemic-card" : ""}
            >
              <span className="digital-draw-position">{i + 1}</span>
              {card && <Dot card={card} />}
              <strong>
                {id === E.EPIDEMIC ? "Epidemic" : (card?.name ?? id)}
              </strong>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
function PlayerDrawPanel({
  g,
  act,
  player,
  onSelectPlayer,
  guided = false,
}: {
  g: E.Game;
  act: Action;
  player: number;
  onSelectPlayer?: (n: number) => void;
  guided?: boolean;
}) {
  const cards = E.playerCards(g.config);
  const name = (id: string) =>
    cards.find((c) => c.id === id)?.name ?? "Epidemic";
  const digital = E.isDigitalPlayer(g);
  const target = digital ? E.digitalPlayerDrawTarget(g, player) : 0;
  const available = E.playerCount(g);
  return (
    <section className="panel action-panel">
      <div className="section-head">
        <h2>{digital ? "Draw player cards" : "Record player draw"}</h2>
        <span className="pill">
          {guided
            ? (g.guide?.drawn ?? 0) + " / 2 drawn"
            : g.playerDrawn + " drawn"}
        </span>
      </div>
      {onSelectPlayer ? (
        <PlayerSelector g={g} player={player} onSelect={onSelectPlayer} />
      ) : (
        <p className="muted">Drawing for {g.config.players[player]}</p>
      )}
      {digital ? (
        <>
          {!guided && <DigitalPlayerDrawResult g={g} />}
          {target > 0 ? (
            <>
              <button
                className="primary"
                disabled={available < target}
                onClick={() => {
                  const ids = g.digitalPlayer!.order.slice(0, target);
                  act(
                    "Player draw: " +
                      g.config.players[player] +
                      " · " +
                      ids.map(name).join(", "),
                    (next) => E.drawDigitalPlayerCards(next, player),
                  );
                }}
              >
                Draw {target} player {target === 1 ? "card" : "cards"}
              </button>
              {available < target && (
                <p className="notice">
                  Only {available} of the {target} required player cards remain.
                  Check your physical game instructions.
                </p>
              )}
            </>
          ) : (
            <p className="notice">
              {g.pending
                ? "Resolve pending epidemics before the next player draw."
                : "No player draw is due for this player. Follow the guided turn or align its position."}
            </p>
          )}
        </>
      ) : (
        <>
          <button
            className="epidemic-button"
            disabled={!E.canDrawEpidemic(g)}
            onClick={() =>
              act("Player draw: epidemic", (g) =>
                E.drawPlayer(g, player, E.EPIDEMIC),
              )
            }
          >
            Record observed epidemic
          </button>
          {E.canDrawRegular(g) ? (
            <CardPicker
              label="Player card"
              cards={cards.filter((c) => g.playerDeck.includes(c.id))}
              onPick={(id) =>
                act("Player draw: " + name(id), (g) =>
                  E.drawPlayer(g, player, id),
                )
              }
            />
          ) : (
            <p className="muted">
              {E.playerCount(g)
                ? "Only an epidemic is possible in this position."
                : "Player deck empty."}
            </p>
          )}
        </>
      )}
    </section>
  );
}
function HandPanel({
  g,
  act,
  player,
  onSelectPlayer,
  board = false,
}: {
  g: E.Game;
  act: Action;
  player: number;
  onSelectPlayer?: (n: number) => void;
  board?: boolean;
}) {
  const [handCards, setHandCards] = useState<string[]>([]),
    [recover, setRecover] = useState("");
  const cards = E.playerCards(g.config),
    get = (id: string) => cards.find((c) => c.id === id),
    name = (id: string) => get(id)?.name ?? "Epidemic";
  const selectedCards = g.hands[player].filter((id) => handCards.includes(id));
  const hasSelection = selectedCards.length > 0;
  useEffect(() => {
    setHandCards((previous) => {
      const current = previous.filter((id) => g.hands[player].includes(id));
      return current.length === previous.length ? previous : current;
    });
  }, [g.hands, player]);
  function moveSelected(to: number | "discard" | "removed") {
    if (!hasSelection) return;
    const destination =
      typeof to === "number"
        ? g.config.players[to]
        : to === "discard"
          ? "discard"
          : "removed from game";
    act(
      "Move " + selectedCards.map(name).join(", ") + " to " + destination,
      (g) => {
        for (const id of selectedCards) E.moveHand(g, player, id, to);
      },
    );
    setHandCards([]);
  }
  const limit=g.guide?.handLimit??g.config.handLimit??7;
  const assignments=E.getCharacterAssignments(g);
  function selectOwner(i:number) {
    if(i!==player){setHandCards([]);onSelectPlayer?.(i);}
  }
  function handChips(i:number) {
    const ids=board?[...g.hands[i]].sort((a,b)=>{
      const rank=(id:string)=>{const color=get(id)?.color;return color?E.COLORS.indexOf(color):E.COLORS.length;};
      return rank(a)-rank(b);
    }):g.hands[i];
    return <div className="chips selectable">
      {ids.map(id=><button key={id} type="button"
        aria-pressed={i===player&&selectedCards.includes(id)}
        onClick={()=>{
          if(i!==player){onSelectPlayer?.(i);setHandCards([id]);}
          else setHandCards(selected=>selected.includes(id)?selected.filter(card=>card!==id):[...selected,id]);
        }}>
        <Dot card={get(id)!}/>{name(id)}
      </button>)}
    </div>;
  }
  return (
    <section className={board?"board-hands":"panel"} aria-label={board?"Player hands":undefined}>
      {board?<div className="board-hands-grid">
        {g.config.players.map((owner,i)=>{
          const active=g.ready&&g.guide?.player===i&&!g.guide.paused;
          const location=g.config.cities.find(c=>c.id===g.boardState?.locations[i])?.name;
          const count=g.hands[i].length;
          return <section key={i} className={"board-hand"+(active?" current-hand":"")+(i===player&&hasSelection?" selected-hand":"")} aria-label={owner+"'s hand"}>
            <div className="board-hand-head">
              <div><h3 aria-label={owner+"'s hand"}>{owner}</h3>
                <small>{assignments[i]??"Unassigned"}{location?" · "+location:""}</small></div>
              <div className="board-hand-status">{active&&<span className="board-current-turn">Current turn</span>}<span className={"board-hand-count"+(count>limit?" over-limit":"")}>{count} / {limit}{count>limit?" · "+(count-limit)+" over":""}</span></div>
            </div>
            {count?handChips(i):<span className="muted board-empty-hand">No cards</span>}
          </section>;
        })}
      </div>:<>
        <div className="section-head">
          <h2>{g.config.players[player]}'s hand</h2>
          <span className="pill">{g.hands[player].length} cards</span>
        </div>
        {onSelectPlayer&&<PlayerSelector g={g} player={player} onSelect={onSelectPlayer}/>}
        {handChips(player)}
      </>}
      {(!board||hasSelection)&&<div className={board?"board-hand-selection":undefined}>
      <div className="section-head">
        <p className="muted" aria-live="polite">
          {selectedCards.length === 1
            ? (board?g.config.players[player]+": ":"")+"Move " + name(selectedCards[0]) + " to:"
            : hasSelection
              ? (board?g.config.players[player]+": ":"")+selectedCards.length + " cards selected"
              : g.hands[player].length
                ? "Select one or more cards to move."
                : "No cards in hand."}
        </p>
        {hasSelection && (
          <button className="secondary small" onClick={() => setHandCards([])}>
            Clear selection
          </button>
        )}
      </div>
      {g.guide?.phase==="actions"&&<p className="muted">Hand corrections only (no action cost). Use Share in the action planner to transfer cards during play.</p>}
      <div
        className="actions hand-actions"
        role="group"
        aria-label="Move selected cards"
      >
        <button
          disabled={!hasSelection}
          onClick={() => moveSelected("discard")}
        >
          Discard / spend
        </button>
        <button
          disabled={!hasSelection}
          onClick={() => moveSelected("removed")}
        >
          Remove from game
        </button>
        {g.config.players.map(
          (n, i) =>
            i !== player && (
              <button
                key={i}
                disabled={!hasSelection}
                onClick={() => moveSelected(i)}
              >
                Give to {n}
              </button>
            ),
        )}
      </div>
      </div>}
      <div className={board?"board-hand-piles":undefined}>
      <details className="layer">
        <summary>
          <strong>Player discard</strong>
          <span>{g.playerDiscard.length}</span>
        </summary>
        <div className="chips">
          {g.playerDiscard.map((id, i) => (
            <span key={id + "-" + i}>
              {get(id) && <Dot card={get(id)!} />} {name(id)}
            </span>
          ))}
        </div>
        {board&&onSelectPlayer&&<label>Recover to<select value={player} onChange={e=>selectOwner(Number(e.target.value))}>{g.config.players.map((n,i)=><option key={i} value={i}>{n}</option>)}</select></label>}
        <label>
          {board?"Card to recover":"Recover card to "+g.config.players[player]}
          <select value={recover} onChange={(e) => setRecover(e.target.value)}>
            <option value="">Select eligible card</option>
            {g.playerDiscard
              .filter((id) => id !== E.EPIDEMIC)
              .map((id) => (
                <option key={id} value={id}>
                  {name(id)}
                </option>
              ))}
          </select>
        </label>
        <button
          className="secondary"
          disabled={!recover || !g.playerDiscard.includes(recover)}
          onClick={() => {
            act("Recover " + name(recover), (g) =>
              E.recoverDiscard(g, recover, player),
            );
            setRecover("");
          }}
        >
          Recover observed card
        </button>
      </details>
      <details className="layer">
        <summary>
          <strong>Removed from game</strong>
          <span>{g.playerRemoved.length}</span>
        </summary>
        <div className="chips">
          {g.playerRemoved.map((id) => (
            <span key={id}>{name(id)}</span>
          ))}
        </div>
      </details>
      </div>
    </section>
  );
}
function Player({
  g,
  act,
  draws,
  setDraws,
}: {
  g: E.Game;
  act: Action;
  draws: number;
  setDraws: (n: number) => void;
}) {
  const [player, setPlayer] = useState(g.guide?.player ?? 0);
  return (
    <div className="two-col">
      <div className="column">
        <PlayerDrawPanel
          g={g}
          act={act}
          player={player}
          onSelectPlayer={setPlayer}
        />
        <HandPanel g={g} act={act} player={player} />
        <section className="panel">
          <div className="section-head">
            <h2>Five epidemic piles</h2>
            <span className="muted">Top → bottom</span>
          </div>
          {g.piles.map((p, i) => (
            <div
              className={"pile " + (p === E.currentPile(g) ? "active" : "")}
              key={i}
            >
              <strong>Pile {i + 1}</strong>
              <div className="pile-track" aria-hidden="true">
                {Array.from({ length: p.remaining }, (_, j) => (
                  <span key={j} />
                ))}
              </div>
              <span>
                {p.remaining} left · {p.epidemic ? "1 epidemic" : "0 epidemics"}
              </span>
            </div>
          ))}
          <p className="muted">
            Pile sizes are known; epidemic positions and individual unseen card
            locations are not.
          </p>
        </section>
      </div>
      <div className="column">
        <section className="panel">
          <div className="section-head">
            <h2>Upcoming draw</h2>
            <div className="segmented compact">
              {[1, 2].map((n) => (
                <button
                  key={n}
                  aria-pressed={n === draws}
                  onClick={() => setDraws(n)}
                >
                  {n} card{n === 1 ? "" : "s"}
                </button>
              ))}
            </div>
          </div>
          <div className="risk">
            <div>
              <span className="muted">At least one epidemic</span>
              <strong>{pct(E.epidemicProbability(g, draws))}</strong>
            </div>
            <div className="risk-track">
              <span
                style={{ width: E.epidemicProbability(g, draws) * 100 + "%" }}
              />
            </div>
            {draws === 2 && (
              <p className="muted">
                Two epidemics: {pct(E.epidemicDistribution(g.piles, 2)[2] ?? 0)}
              </p>
            )}
          </div>
          <h3>At least one city of each color</h3>
          <div className="color-grid">
            {E.COLORS.map((color) => (
              <div key={color}>
                <span>
                  <i className={"dot " + color.toLowerCase()} />
                  {color}
                </span>
                <strong>
                  {pct(
                    E.playerTargetProbability(
                      g,
                      g.config.cities
                        .filter((c) => c.color === color)
                        .map((c) => c.id),
                      draws,
                    ),
                  )}
                </strong>
              </div>
            ))}
          </div>
          <p className="muted">
            Choose one card if the first card of the current physical draw has
            already been recorded.
          </p>
        </section>
        <ProbabilityTable g={g} deck="player" draws={draws} />
      </div>
    </div>
  );
}
const TURN_STEPS: readonly { phase: E.TurnPhase; label: string }[] = [
  { phase: "actions", label: "Actions" },
  { phase: "draw", label: "Draw 2" },
  { phase: "hand", label: "Hand review" },
  { phase: "infection", label: "Infection" },
  { phase: "complete", label: "Next player" },
];
function TurnAlignment({
  g,
  act,
  onDone,
  onCancel,
}: {
  g: E.Game;
  act: Action;
  onDone: () => void;
  onCancel?: () => void;
}) {
  const t = g.guide;
  const [player, setPlayer] = useState(t?.player ?? 0);
  const [phase, setPhase] = useState<E.TurnPhase>(
    g.pending ? "draw" : (t?.phase ?? "actions"),
  );
  const [drawn, setDrawn] = useState(t?.drawn ?? Math.min(2, g.pending));
  const [infected, setInfected] = useState(
    Math.min(t?.infected ?? 0, E.rate(g)),
  );
  const [limit, setLimit] = useState(t?.handLimit ?? E.DEFAULT_HAND_LIMIT);
  const validPending = !g.pending || (phase === "draw" && drawn >= g.pending);
  return (
    <section className="panel">
      <h2>
        {t
          ? t.paused
            ? "Realign the guided turn"
            : "Adjust guided turn"
          : "Start guided tracking"}
      </h2>
      <p className="muted">
        {t?.paused
          ? "A manual observation did not match the current guided step. The card data was still recorded. "
          : ""}
        Match these fields to your current physical turn. No cards will be
        added, removed, or redrawn.
      </p>
      <label>
        Current player
        <select
          value={player}
          onChange={(e) => setPlayer(Number(e.target.value))}
        >
          {g.config.players.map((name, i) => (
            <option key={i} value={i}>
              {name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Current step
        <select
          value={phase}
          onChange={(e) => setPhase(e.target.value as E.TurnPhase)}
        >
          {TURN_STEPS.map((step) => (
            <option key={step.phase} value={step.phase}>
              {step.label}
            </option>
          ))}
        </select>
      </label>
      {phase === "draw" && (
        <label>
          Player cards already recorded this turn
          <select
            value={drawn}
            onChange={(e) => setDrawn(Number(e.target.value))}
          >
            {[0, 1, 2].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
      )}
      {phase === "infection" && (
        <label>
          Regular infection cards already recorded this phase
          <select
            value={infected}
            onChange={(e) => setInfected(Number(e.target.value))}
          >
            {Array.from({ length: E.rate(g) + 1 }, (_, i) => (
              <option key={i}>{i}</option>
            ))}
          </select>
        </label>
      )}
      <label>
        Hand limit for guided review
        <input
          type="number"
          min={1}
          max={48}
          step={1}
          value={limit}
          onChange={(e) => setLimit(Number(e.target.value))}
        />
      </label>
      {!validPending && (
        <p className="notice">
          Resolve pending epidemics or choose the draw step with the number of
          already recorded player cards.
        </p>
      )}
      <div className="actions">
        <button
          className="primary"
          disabled={
            !validPending || !Number.isInteger(limit) || limit < 1 || limit > 48
          }
          onClick={() => {
            act(
              "Align guided turn to " +
                g.config.players[player] +
                " — " +
                phase,
              (next) =>
                E.alignGuide(next, player, phase, drawn, infected, limit),
            );
            onDone();
          }}
        >
          {t ? "Save guided position" : "Start guided turn"}
        </button>
        {onCancel && (
          <button className="secondary" onClick={onCancel}>
            Cancel
          </button>
        )}
      </div>
    </section>
  );
}
function GuidedTurn({ g, act, onFinish, interruptJourney, board = false }: { g: E.Game; act: Action; onFinish?:()=>void;interruptJourney?:(g:E.Game)=>boolean;board?:boolean }) {
  const t = g.guide;
  const [adjusting, setAdjusting] = useState(false);
  const [handPlayer, setHandPlayer] = useState(t?.player ?? 0);
  useEffect(() => {
    setHandPlayer(t?.player ?? 0);
  }, [t?.player, t?.number]);
  const needsAlignment = !t || t.paused || adjusting;
  const phase = t?.phase ?? "actions";
  const budget = T.actionSummary(g);
  const phaseIndex = TURN_STEPS.findIndex((s) => s.phase === phase);
  const player = g.config.players[t?.player ?? 0];
  const excess = E.excessHands(g);
  const remainingDraws = t ? 2 - t.drawn : 2;
  const waitingForDraws =
    !!t && !t.paused && phase === "draw" && remainingDraws > 0;
  const resolvingEpidemics = g.pending > 0 && !waitingForDraws;
  const remainingInfections = t
    ? Math.max(0, t.infectionTarget - t.infected)
    : E.rate(g);
  // Both entry points use the same engine transition, hand-limit gate,
  // and history label. The map replaces only the action planner.
  const finishActions = <button className="primary"
    disabled={!!excess.length || !!g.cubes?.needsReview || !!g.pendingEvent || !!O.outcome(g)}
    onClick={()=>act("Finish " + player + "'s actions", E.beginPlayerDraw)}>
    Finish actions &amp; draw
  </button>;
  const handPanel = <HandPanel g={g} act={act} player={handPlayer} onSelectPlayer={setHandPlayer} board={board}/>;
  const overflowWarning = excess.length>0&&<div className="notice" role="alert">
    <strong>Resolve hand limit before continuing</strong>
    <p>{excess.map(i=>g.config.players[i]+": "+g.hands[i].length+" / "+(t?.handLimit??g.config.handLimit??7)+" cards").join(" · ")}</p>
    Discard excess cards in the corresponding hand or play an eligible event.
    <div className="actions">{excess.map(i=><button key={i} className="secondary small" type="button" onClick={()=>setHandPlayer(i)}>Review {g.config.players[i]}’s hand</button>)}</div>
  </div>;
  if(board && !needsAlignment && phase==="actions" && !resolvingEpidemics) {
    return <div className="board-turn-compact">
      <div className="board-turn-toolbar">
        <div><strong>{player}'s turn · Actions</strong><small className="muted">{budget?.remaining==null?"Action count unknown":budget.remaining+" / "+budget.total+" actions remaining"}</small></div>
        <div className="actions">
          {onFinish&&<button className="secondary small" disabled={!!g.pendingEvent} onClick={onFinish}>Finish game</button>}
          {finishActions}
        </div>
      </div>
      {g.cubes?.needsReview&&<CubePlacementList g={g} act={act}/>}
      {overflowWarning}
      <div className="board-turn-tools">
        <details className="layer"><summary>Action counter &amp; corrections</summary><ActionBudgetPanel key={"budget:"+t!.player+":"+t!.number} g={g} act={act}/></details>
      </div>
      {handPanel}
    </div>;
  }
  return (
    <>
      {needsAlignment&&onFinish&&<section className="panel"><button className="secondary" disabled={!!g.pendingEvent} onClick={onFinish}>Finish game</button></section>}
      {!needsAlignment && t && (
        <section className="panel guide-header">
          <div className="section-head">
            <div>
              <h2>{player}'s turn</h2>
              {E.getCharacterAssignments(g)[t.player] && (
                <p className="muted">
                  {E.getCharacterAssignments(g)[t.player]}
                </p>
              )}
              <span className="muted">
                Guided turn {t.number} · Hand limit {t.handLimit}{phase!=="actions"&&budget?.spent!==null&&budget?.spent!==undefined? " · "+budget.spent+" / "+budget.total+" actions spent":""}
              </span>
            </div>
            <div className="actions">
              {onFinish&&<button className="secondary small" disabled={!!g.pendingEvent} onClick={onFinish}>Finish game</button>}
              <button className="secondary small" onClick={() => setAdjusting(true)}>Adjust turn</button>
            </div>
          </div>
          <p className="muted turn-order-summary">
            Turn order:{" "}
            {E.getTurnOrder(g)
              .map((i) => g.config.players[i])
              .join(" → ")}
          </p>
          {g.config.specialRules && (
            <details className="special-rules-summary">
              <summary>Special rules & notes</summary>
              <p>{g.config.specialRules}</p>
            </details>
          )}
          {!board&&<><PlayerLocations g={g} act={act} compact/><DiseaseSummary g={g}/></>}
          <ol className="turn-steps" aria-label="Turn progress">
            {TURN_STEPS.map((s, i) => (
              <li
                key={s.phase}
                className={
                  i === phaseIndex
                    ? "current"
                    : i < phaseIndex
                      ? "complete"
                      : ""
                }
                aria-current={i === phaseIndex ? "step" : undefined}
              >
                <span className="step-indicator">
                  {i < phaseIndex ? "✓" : i + 1}
                </span>
                <span>{s.label}</span>
              </li>
            ))}
          </ol>
        </section>
      )}
      <div className="guide-grid">
        <div className="column guide-primary">
          <div className="column guide-step-content">
            {E.isDigitalPlayer(g) &&
              g.digitalPlayer?.lastDraw &&
              (resolvingEpidemics ||
              (t &&
                !needsAlignment &&
                (phase === "draw" || phase === "hand") &&
                g.digitalPlayer.lastDraw.turn === t.number &&
                g.digitalPlayer.lastDraw.player === t.player) ? (
                <DigitalPlayerDrawResult g={g} />
              ) : null)}
            {needsAlignment ? (
              <>
                <TurnAlignment
                  g={g}
                  act={act}
                  onDone={() => setAdjusting(false)}
                  onCancel={
                    adjusting && !t?.paused
                      ? () => setAdjusting(false)
                      : undefined
                  }
                />
                {resolvingEpidemics && <InfectionDrawPanel g={g} act={act} />}
              </>
            ) : resolvingEpidemics ? (
              <InfectionDrawPanel g={g} act={act} guided />
            ) : phase === "actions" ? (
              <section className="panel action-panel">
                <h2>Actions</h2>
                <ActionBudgetPanel key={"budget:"+t!.player+":"+t!.number} g={g} act={act}/>
                {overflowWarning}
                <MovementPanel key={"movement:"+t!.player+":"+t!.number} g={g} act={act} interruptJourney={interruptJourney}/>
                <p className="muted">Use the manual counter for actions not yet tracked. Travel, building, treatment, sharing and curing spend their actions automatically. Board and hand corrections stay free; you may finish early.</p>
                {finishActions}
              </section>
            ) : phase === "draw" ? (
              <>
                {g.pending > 0 && (
                  <p className="notice" role="status">
                    {g.pending} epidemic{g.pending === 1 ? "" : "s"} recorded.
                    Record the remaining player card before resolving{" "}
                    {g.pending === 1 ? "it" : "them"}.
                  </p>
                )}
                <PlayerDrawPanel g={g} act={act} player={t!.player} guided />
                <section className="panel">
                  <div className="section-head">
                    <h2>Remaining draw risk</h2>
                    <span className="pill">
                      {remainingDraws} card{remainingDraws === 1 ? "" : "s"}
                    </span>
                  </div>
                  <div className="risk">
                    <div>
                      <span className="muted">At least one epidemic</span>
                      <strong>
                        {pct(E.epidemicProbability(g, remainingDraws))}
                      </strong>
                    </div>
                  </div>
                </section>
              </>
            ) : phase === "hand" ? (
              <section className="panel action-panel">
                <h2>Review hand sizes</h2>
                <p className="muted">
                  Resolve any hands over the configured limit of {t!.handLimit}.
                  Select a hand below or use the card actions at any time.
                </p>
                {!board&&<div className="hand-review-list">
                  {g.config.players.map((name, i) => (
                    <button
                      className="secondary hand-review-row"
                      key={i}
                      onClick={() => setHandPlayer(i)}
                      aria-pressed={handPlayer === i}
                    >
                      <span>{name}</span>
                      <strong
                        className={
                          g.hands[i].length > t!.handLimit ? "danger-text" : ""
                        }
                      >
                        {g.hands[i].length} / {t!.handLimit}
                        {g.hands[i].length > t!.handLimit
                          ? " · " + (g.hands[i].length - t!.handLimit) + " over"
                          : ""}
                      </strong>
                    </button>
                  ))}
                </div>}
                {excess.length > 0 ? (
                  <p className="notice">
                    Resolve the extra cards before proceeding.
                  </p>
                ) : (
                  <p className="success">
                    All hands are within the configured limit.
                  </p>
                )}
                <button
                  className="primary"
                  disabled={!!excess.length}
                  onClick={() =>
                    act(
                      "Confirm hand sizes; begin infections",
                      E.beginInfection,
                    )
                  }
                >
                  Continue to infections
                </button>
              </section>
            ) : phase === "infection" ? (
              <InfectionDrawPanel g={g} act={act} guided />
            ) : (
              <section className="panel action-panel">
                <h2>
                  {g.cubes?.needsReview
                    ? "Resolve remaining infections"
                    : "Turn complete"}
                </h2>
                {g.cubes && (g.cubes.needsReview || t?.lastInfection) && (
                  <CubePlacementList g={g} act={act} />
                )}
                {!g.cubes &&
                  E.isDigitalInfection(g) &&
                  g.digitalInfection?.lastDraw?.kind === "regular" &&
                  g.digitalInfection?.lastDraw.id === t?.lastInfection && (
                    <DigitalDrawResult g={g} />
                  )}
                {!g.cubes?.needsReview && (
                  <PhysicalReminders
                    items={[
                      g.cubes
                        ? "Apply the displayed cube placements and any outbreak marker changes once."
                        : E.isDigitalInfection(g) &&
                            g.digitalInfection?.lastDraw?.kind === "regular" &&
                            g.digitalInfection.lastDraw.id === t?.lastInfection
                          ? "Resolve all displayed infections in order, including any resulting outbreaks."
                          : t?.lastInfection
                            ? "Make sure the infection in " +
                              (g.config.cities.find(
                                (c) => c.id === t.lastInfection,
                              )?.name ?? t.lastInfection) +
                              " and any resulting outbreaks are resolved."
                            : "Make sure all physical effects are resolved.",
                      "Pass the turn to the next player.",
                    ]}
                  />
                )}
                <button
                  className="primary"
                  disabled={!!g.cubes?.needsReview || lossReasons(g).length > 0}
                  onClick={() =>
                    act(
                      "Start " +
                        g.config.players[E.nextPlayer(g, t!.player)] +
                        "'s turn",
                      E.nextGuidedPlayer,
                    )
                  }
                >
                  Start {g.config.players[E.nextPlayer(g, t!.player)]}
                  's turn
                </button>
              </section>
            )}
          </div>
          {!board && !needsAlignment && phase === "draw" && remainingDraws > 0 && (
            <div className="guide-probabilities">
              <ProbabilityTable
                key="guide-player"
                g={g}
                deck="player"
                draws={remainingDraws}
                guided
              />
            </div>
          )}
          {!board && !needsAlignment && !g.pending && phase === "infection" && (
            <div className="guide-probabilities">
              <ProbabilityTable
                key="guide-infection"
                g={g}
                deck="infection"
                draws={remainingInfections}
                guided
              />
            </div>
          )}
        </div>
        <div className="column guide-secondary">
          <div className="guide-hands">
            {handPanel}
          </div>
        </div>
      </div>
    </>
  );
}
export function App({
  campaignAlerts = CAMPAIGN_ALERTS,
}: { campaignAlerts?: readonly A.AlertDefinition[] } = {}) {
  // Remount the workspace only after a fully validated restore is persisted.
  // This also clears stale draft forms and any startup storage-load errors.
  const [workspace,setWorkspace] = useState({key:0,automaticSetupPaused:false});
  return <Workspace key={workspace.key} campaignAlerts={campaignAlerts}
    automaticSetupPaused={workspace.automaticSetupPaused}
    onRestored={paused=>setWorkspace(previous=>({key:previous.key+1,automaticSetupPaused:paused}))}/>;
}
function Workspace({campaignAlerts,automaticSetupPaused,onRestored}: {
  campaignAlerts: readonly A.AlertDefinition[];
  automaticSetupPaused: boolean;
  onRestored: (paused: boolean) => void;
}) {
  const [alertInitial] = useState(() => {
    try {
      for (const alert of campaignAlerts) A.validateDefinition(alert);
      if (
        new Set(campaignAlerts.map((a) => a.id)).size !== campaignAlerts.length
      )
        throw new Error("Duplicate campaign alert IDs.");
      const raw = localStorage.getItem(A.ALERT_STORAGE_KEY);
      return { store: raw ? A.restoreAlerts(raw) : A.freshAlerts(), error: "" };
    } catch (e) {
      return {
        store: A.freshAlerts(),
        error:
          "Could not load alerts. Your saved alert data has not been changed. " +
          (e as Error).message,
      };
    }
  });
  const [baseAlertStore, setAlertStore] = useState(alertInitial.store);
  const [alertBlocked, setAlertBlocked] = useState(alertInitial.error);
  const [serializeSave] = useState(E.createSaveSerializer);
  const [initial] = useState(() => {
    try {
      const raw = localStorage.getItem(E.STORAGE_KEY);
      return { save: raw ? E.restore(raw) : null, error: "" };
    } catch (e) {
      return {
        save: null,
        error:
          "Could not restore the saved game. Your data has not been overwritten. " +
          (e as Error).message,
      };
    }
  });
  const [profileInitial] = useState(() => {
    let legacy = configurationFromGame(initial.save?.game.config);
    try {
      const legacyRaw = localStorage.getItem(CONFIGURATION_KEY);
      if (legacyRaw) {
        const raw = JSON.parse(legacyRaw);
        const oldGame = initial.save?.game.config;
        if (oldGame && raw.funding === undefined) {
          raw.funding = oldGame.events.length;
          raw.fixedEvents = oldGame.events.map(e => e.name);
          raw.eventCatalogue = [...new Set([...raw.eventCatalogue, ...raw.fixedEvents])];
          raw.specialRules = oldGame.specialRules ?? "";
          raw.extraSetupTasks = oldGame.extraSetupTasks ?? [];
        }
        legacy = restoreConfiguration(JSON.stringify(raw));
      }
    } catch {}
    try { return {store:P.restoreProfiles(localStorage.getItem(P.PROFILES_KEY), legacy), error:""}; }
    catch { return {store:P.restoreProfiles(null, legacy), error:"Saved profiles could not be read. Profile data has not been overwritten."}; }
  });
  const [campaignInitial] = useState(() => {
    try {const raw=localStorage.getItem(C.CAMPAIGN_KEY);return {store:raw?C.restoreCampaigns(raw):C.freshCampaigns(),error:""};}
    catch(e){return {store:C.freshCampaigns(),error:"Could not read saved campaigns. The original data has not been overwritten. "+(e as Error).message};}
  });
  const [campaignStore,setCampaignStore]=useState(campaignInitial.store);
  const updateCampaigns=(next:C.CampaignStore):boolean=>{
    if(campaignInitial.error){setError(campaignInitial.error);return false;}
    try{C.restoreCampaigns(JSON.stringify(next));localStorage.setItem(C.CAMPAIGN_KEY,JSON.stringify(next));setCampaignStore(next);setError("");return true;}
    catch(e){setError("Could not save campaign: "+(e as Error).message);return false;}
  };
  const [profiles, setProfiles] = useState(profileInitial.store);
  const profile = P.activeProfile(profiles);
  const configuration = profile.configuration;
  const [recentPlayers, setRecentPlayers] = useState(
    initial.save?.game.config.players ?? ["Player 1", "Player 2"],
  );
  const [save, setSave] = useState<E.Save | null>(initial.save),
    [error, setError] = useState(initial.error),
    [blocked, setBlocked] = useState(!!initial.error),
    [tab, setTab] = useState<GameTab>("flow"),
    [setupFocus,setSetupFocus]=useState<SetupFocus>(null),
    [draws, setDraws] = useState(2),
    [persisted, setPersisted] = useState(true);
  const [eventOpen, setEventOpen] = useState(false);
  const [backupOpen, setBackupOpen] = useState(false);
  const [reviewRequested,setReviewRequested]=useState(false);
  const selectedCampaign=C.activeCampaign(campaignStore);
  const linkedCampaign=save?.game.campaign?campaignStore.campaigns.find(c=>c.id===save.game.campaign!.campaignId):undefined;
  const currentCampaign=save?linkedCampaign:selectedCampaign;
  const finalized=!!C.recordedGame(linkedCampaign,save?.game);
  const campaignMissing=!!save?.game.campaign&&!linkedCampaign;
  const detectedOutcome=save?O.outcome(save.game):undefined;
  const gameOver=!!detectedOutcome;
  const lossReviewId=gameOver&&save?.game.ready&&!finalized&&(linkedCampaign||detectedOutcome==="win")?save.game.campaign?.sessionId??"practice":undefined;
  useEffect(()=>{
    if(lossReviewId){
      setTab("flow");
      setReviewRequested(false);
      if(window.scrollY>0)window.scrollTo(0,0);
    }
  },[lossReviewId]);
  const showCampaignReview=!!save?.game.ready&&!!linkedCampaign&&!finalized&&(gameOver||reviewRequested);
  const requestReview=()=>{
    setReviewRequested(!gameOver);
    setTab("flow");
    if(window.scrollY>0)window.scrollTo(0,0);
  };
  const alertStore=currentCampaign?{...baseAlertStore,campaign:currentCampaign.alerts}:baseAlertStore;
  useEffect(() => {
    if (save && !blocked) {
      try {
        localStorage.setItem(E.STORAGE_KEY, serializeSave(save));
        setPersisted(true);
      } catch {
        setPersisted(false);
      }
    }
  }, [save, blocked]);
  useEffect(() => {
    if (profileInitial.error) { setError(profileInitial.error); return; }
    try {
      localStorage.setItem(P.PROFILES_KEY, JSON.stringify(profiles));
      localStorage.setItem(CONFIGURATION_KEY, JSON.stringify(configuration));
    } catch { setPersisted(false); }
  }, [profiles]);
  const updateProfiles = (next: P.ProfileStore) => {
    if (profileInitial.error) throw Error(profileInitial.error);
    localStorage.setItem(P.PROFILES_KEY, JSON.stringify(next));
    localStorage.setItem(CONFIGURATION_KEY, JSON.stringify(P.activeProfile(next).configuration));
    setProfiles(next);
  };
  const saveConfiguration = (next: Configuration, name?: string) => updateProfiles(P.saveProfile(profiles,next,name));
  const loadProfile = (id: string) => { try { updateProfiles({...profiles,activeId:id}); } catch(e) { setError((e as Error).message); } };
  const deleteProfile = (id: string) => { try { updateProfiles({activeId:"default",custom:profiles.custom.filter(p => p.id!==id)}); } catch(e) { setError((e as Error).message); } };
  const saveAlertData = (next: A.AlertStore): boolean => {
    try {
      // Acknowledgement must be durably stored before play can resume.
      // Campaign acknowledgement progress is isolated and included in backups.
      const baseNext=currentCampaign?{...next,campaign:baseAlertStore.campaign}:next;
      if(currentCampaign&&JSON.stringify(next.campaign)!==JSON.stringify(currentCampaign.alerts))
        if(!updateCampaigns(C.putCampaign(campaignStore,{...currentCampaign,alerts:next.campaign})))return false;
      localStorage.setItem(A.ALERT_STORAGE_KEY, JSON.stringify(baseNext));
      setAlertStore(baseNext);
      setError("");
      return true;
    } catch {
      setError(
        "Could not save alerts. Free some browser storage and try again.",
      );
      return false;
    }
  };
  useEffect(() => {
    if (blocked || alertBlocked || finalized || campaignMissing) return;
    const next = A.syncSystemAlerts(alertStore,save?.game);
    if (next !== alertStore) saveAlertData(next);
  }, [save,alertStore,blocked,alertBlocked]);
  const pendingAlerts =
    !blocked && !alertBlocked && !finalized && !campaignMissing
      ? A.pendingAlerts(alertStore, campaignAlerts, save?.game)
      : [];
  const suppressAutomaticSetup = useRef(automaticSetupPaused);
  const exportGameState = () => {
    const diagnostics: BK.BackupDiagnostic[] = [];
    for (const [section,key,problem] of [
      ["Game",E.STORAGE_KEY,blocked ? initial.error : ""],
      ["Profiles",P.PROFILES_KEY,profileInitial.error],
      ["Campaigns",C.CAMPAIGN_KEY,campaignInitial.error],
      ["Alerts",A.ALERT_STORAGE_KEY,alertBlocked],
    ]) {
      if (!problem) continue;
      let raw: string | null = null;
      try {raw=localStorage.getItem(key);} catch {}
      diagnostics.push({section,error:problem,raw});
    }
    BK.downloadBackup(BK.exportBackup({
      save,profiles,campaigns:campaignStore,alerts:baseAlertStore,
      automaticSetupPaused:suppressAutomaticSetup.current,
    },diagnostics));
  };
  const restoreGameState = (raw: string) => {
    const restored=BK.restoreBackup(localStorage,raw);
    onRestored(restored.automaticSetupPaused);
  };
  const backupDialog = backupOpen && <BackupDialog onClose={()=>setBackupOpen(false)}
    onExport={exportGameState} onRestore={restoreGameState}/>;
  useEffect(() => {
    if (
      !save ||
      finalized || campaignMissing || reviewRequested ||
      blocked ||
      alertBlocked ||
      pendingAlerts.length ||
      backupOpen || eventOpen || save.game.pendingEvent || save.game.cubes?.pendingOutbreak ||
      suppressAutomaticSetup.current
    )
      return;
    const game = save.game;
    if (O.outcome(game)) return;
    const confirmed = E.setupProgress(game).confirmed;
    const first = E.SETUP_STEPS.find(step => !confirmed.includes(step));
    const hidden = !game.ready && E.SETUP_STEPS.find(step =>
      !confirmed.includes(step) && E.automaticSetupStep(game,step) && E.canConfirmSetup(game,step) &&
      (step === first || (step === "infection-deck" && (tab === "infection" || setupFocus==="initial-infections")) || (step === "player-deck" && (tab === "player" || setupFocus==="starting-hands"))));
    const next = E.pendingDigitalSetup(game);
    const autoDraw = game.ready && game.config.autoInfectionDraws !== false && E.isDigitalInfection(game) &&
      game.guide?.phase === "infection" && !game.guide.paused && !game.cubes?.needsReview &&
      E.digitalRegularDrawTarget(game)>0 && E.infectionCount(game)>0;
    if (!next && !hidden && !autoDraw) return;
    try {
      if (autoDraw) setSave(E.commit(save,"Automatically draw infection cards",E.drawDigitalInfectionPhase));
      else if (hidden) setSave(E.commit(save,"Automatically confirm setup: " + hidden, g => E.confirmSetupStep(g,hidden)));
      else
      if (next === "initial-infections")
        setSave(
          E.commit(
            save,
            "Automatically generate initial infections",
            E.drawDigitalInitialInfections,
          ),
        );
      else
        setSave(
          E.commit(
            save,
            "Automatically generate starting hands",
            E.dealDigitalStartingHands,
          ),
        );
      setError("");
    } catch (e) {
      setError((e as Error).message);
    }
  }, [save, blocked, alertBlocked, pendingAlerts.length, tab, setupFocus, eventOpen, backupOpen, finalized, campaignMissing, reviewRequested]);
  const interruptJourney=(next:E.Game)=>!!O.outcome(next)||A.pendingAlerts(A.syncSystemAlerts(alertStore,next),campaignAlerts,next).length>0;
  const act = (label: string, fn: (game: E.Game) => void, outbreakChoice=false): boolean => {
    if (!save || finalized || campaignMissing || alertBlocked || pendingAlerts.length || (save.game.cubes?.pendingOutbreak&&!outbreakChoice)) return false;
    if(O.victory(save.game)&&!["board","objectives","history"].includes(tab)){setError("Victory detected. Use Undo or the Board / Objectives sections to correct the record.");return false;}
    try {
      suppressAutomaticSetup.current = false;
      setSave(E.commit(save, label, fn));
      if(label.startsWith("Setup confirmed: ")&&setupFocus!=="review")setSetupFocus(null);
      setError("");
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    }
  };
  const undo = (index?: number) => {
    if (!save || finalized || campaignMissing || !save.history.length || alertBlocked || pendingAlerts.length)
      return;
    let target = index ?? save.history.length - 1;
    // Auto transitions belong to the user action that triggered them.
    if (index === undefined) {
      if (save.history[target].label.startsWith("Automatically ")) {
        while (target > 0 && save.history[target-1].label.startsWith("Automatically ")) target--;
        const previous = save.history[target-1]?.label;
        if (previous?.startsWith("Setup confirmed: ") || previous === "Confirm hand sizes; begin infections") target--;
      }
    }
    suppressAutomaticSetup.current = true;
    const rewound=E.rewind(save,target);
    if(save.game.ready&&!rewound.game.ready){setTab("flow");setSetupFocus(null);}
    setSave(rewound);
    setError("");
  };
  const start = (c: E.Config) => {
    if (alertBlocked || pendingAlerts.length) return;
    suppressAutomaticSetup.current = false;
    const next=E.fresh(c);
    if(selectedCampaign) C.linkGame(next.game,selectedCampaign);
    // Persist the link with the initial game before automatic setup can run.
    try {localStorage.setItem(E.STORAGE_KEY,serializeSave(next));}
    catch(e){setError("Could not start game: "+(e as Error).message);return;}
    setSave(next);
    setReviewRequested(false);
    setRecentPlayers(c.players);
    setBlocked(false);
    setError("");
    setTab("flow");
    setSetupFocus(null);
  };
  const g = save?.game;
  const alertCityNames = [
    ...new Set([
      ...(g?.config.cities ?? configuration.cities).map((c) => c.name),
      ...configuration.cities.map((c) => c.name),
    ]),
  ].sort((a, b) => a.localeCompare(b));
  const alertBuildingNames = [...new Set([...(configuration.buildingSettings?.types??[]),...(g?.config.buildingSettings?.types??[])].map(t=>t.name))].sort((a,b)=>a.localeCompare(b));
  const alertCardNames = [
    ...new Set([
      ...configuration.cities.map((c) => c.name),
      ...configuration.eventCatalogue,
      ...(g ? E.playerCards(g.config).map((c) => c.name) : []),
    ]),
  ].sort((a, b) => a.localeCompare(b));
  const reset = (nextGame=false) => {
    if (
      g &&
      !alertBlocked &&
      !pendingAlerts.length &&
      (nextGame&&finalized||confirm(
        g.campaign&&!finalized
        ? "Abandon this unrecorded campaign game? Its observations and unsaved permanent changes will be discarded. Existing campaign progress and acknowledgements are kept."
        : "Reset this game? All observations, per-game choices, undo history and game-only custom alerts will be lost. Saved configuration, campaign progress and reusable custom alerts will be kept.",
      ))
    ) {
      try {
        if (!saveAlertData(A.resetGameAlerts(alertStore))) return;
        localStorage.removeItem(E.STORAGE_KEY);
        setRecentPlayers(g.config.players);
        setSave(null);
        setReviewRequested(false);
        setEventOpen(false);
        setSetupFocus(null);
        setTab("flow");
        setError("");
      } catch {
        setError("Could not clear the saved game.");
      }
    }
  };
  // Render only the interruption while an alert is awaiting acknowledgement,
  // so navigation, keyboard controls, undo and reset cannot bypass it.
  if (alertBlocked)
    return (
      <>
      <main className="alert-interruption" inert={backupOpen} aria-hidden={backupOpen || undefined}>
        <section className="panel">
          <h1>Alert data could not be loaded</h1>
          <p role="alert" className="error">
            {alertBlocked}
          </p>
          <p>
            Keep the existing alert data, or explicitly clear unreadable alert
            storage. Clearing it loses saved custom alerts and campaign
            acknowledgements, but not your deck observations.
          </p>
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          <button className="primary" onClick={()=>setBackupOpen(true)}>Game state backup</button>
          <button
            className="secondary"
            onClick={() => {
              if (
                confirm(
                  "Permanently clear alert data, including campaign acknowledgements?",
                )
              ) {
                try {
                  localStorage.removeItem(A.ALERT_STORAGE_KEY);
                  setAlertStore(A.freshAlerts());
                  setAlertBlocked("");
                  setError("");
                } catch {
                  setError("Could not clear alert storage.");
                }
              }
            }}
          >
            Clear unreadable alert data
          </button>
        </section>
      </main>
      {backupDialog}
      </>
    );
  const eventDialogVisible = !!g && (eventOpen || !!g.pendingEvent);
  const pendingOutbreak = !finalized&&!campaignMissing ? g?.cubes?.pendingOutbreak : undefined;
  const modalActive = backupOpen || pendingAlerts.length > 0 || eventDialogVisible || !!pendingOutbreak;
  const campaignPanel=<CampaignPanel key={g?.campaign?.sessionId??selectedCampaign?.id??"practice"} store={campaignStore} config={configuration} game={g} error={campaignInitial.error} onSave={updateCampaigns} onNext={()=>reset(true)} onReview={requestReview}/>;
  return (
    <BackupExportContext.Provider value={exportGameState}>
      <div inert={modalActive} aria-hidden={modalActive || undefined} className="app-content">
      <header className="header">
        <div className="header-inner">
          <div className="brand">
            <span className="brand-mark" aria-hidden="true">
              ▱
            </span>
            <div>
              <div className="brand-title">
                <span>Pamdemic</span>
                {finalized ? <span className="header-campaign-status" role="status">Game saved</span> : gameOver && <span className={detectedOutcome==="win"?"header-campaign-status":"header-loss-status"} role="status">{detectedOutcome==="win"?"Victory":"Game over"}</span>}
              </div>
              <small>
                {g && E.isDigitalInfection(g) && E.isDigitalPlayer(g)
                  ? "LOCAL · DIGITAL DECKS"
                  : g && E.isDigitalInfection(g)
                    ? "LOCAL · DIGITAL INFECTION DECK"
                    : g && E.isDigitalPlayer(g)
                      ? "LOCAL · DIGITAL PLAYER DECK"
                      : "LOCAL · OBSERVATIONS ONLY"}
              </small>
            </div>
          </div>
          <div className="header-actions">
            <button className="header-button" onClick={()=>setBackupOpen(true)}>Game state backup</button>
            {g && (
              <>
                <span className="save-status">
                  {persisted ? "● Saved locally" : "⚠ Not saved"}
                </span>
                {g.ready && !finalized && <button className="header-button header-event-button" aria-label="Play event" disabled={!V.heldEvents(g).length || gameOver || campaignMissing}
                  title="Play an event from any player's hand"
                  onClick={() => {setError("");setEventOpen(true);}}>Play event <span className="header-event-count">{V.heldEvents(g).length}</span></button>}
                <button
                  className="header-button"
                  disabled={finalized || campaignMissing || !save?.history.length}
                  onClick={() => undo()}
                >
                  ↶ Undo
                </button>
                <button className="header-button" onClick={()=>reset()}>
                  Reset
                </button>
              </>
            )}
          </div>
        </div>
      </header>
      {error && (
        <div className="alert-wrap">
          <p role="alert" className="error">
            {error}{" "}
            <button className="secondary small" onClick={() => setError("")}>
              Dismiss
            </button>
          </p>
        </div>
      )}
      {!persisted && (
        <div className="alert-wrap">
          <p className="error">
            Browser storage is unavailable or full. Keep this page open; changes
            may be lost on reload.
          </p>
        </div>
      )}
      <div className={"app-layout" + (blocked || campaignMissing ? " without-navigation" : "")}>
      {!blocked && !campaignMissing && <SectionNavigation label="Game sections" items={GAME_TABS} tab={tab}
        onTab={next=>{setSetupFocus(null);setTab(next);}}
        enabled={id=>finalized?["flow","campaign"].includes(id):["flow","configuration","campaign","alerts"].includes(id)||!!g&&(id!=="history"||g.ready)}/>}

      {blocked ? (
        <main>
          <section className="panel">
            <h1>Saved game could not be loaded</h1>
            <p>Keep the existing data or explicitly clear it to start over.</p>
            <button
              className="primary"
              onClick={() => {
                if (confirm("Permanently clear the unreadable local save?")) {
                  try {
                    localStorage.removeItem(E.STORAGE_KEY);
                    setBlocked(false);
                    setTab("flow");setSetupFocus(null);
                    setError("");
                  } catch {
                    setError("Could not clear browser storage.");
                  }
                }
              }}
            >
              Clear unreadable save
            </button>
          </section>
        </main>
      ) : finalized || campaignMissing ? (
        <main className="setup-main"><section className="game-heading"><h1>{finalized&&tab==="flow"?"Game flow":"Campaign"}</h1></section>{campaignPanel}</main>
      ) : g && tab==="objectives" ? (
        <main><section className="game-heading"><h1>Objectives</h1></section><CurrentObjectives game={g} act={act}/></main>
      ) : (!g || !g.ready) && tab === "campaign" ? (
        <main className="setup-main"><section className="game-heading"><h1>Campaign</h1></section>
          {campaignPanel}
        </main>
      ) : (!g || !g.ready) && tab === "alerts" ? (
        <main className="setup-main">
          <section className="game-heading">
            <h1>Alerts</h1>
          </section>
          <AlertPanel
            store={alertStore}
            campaign={campaignAlerts}
            game={g} settings={g ? g.config.notifications : configuration.notifications}
            onConfigure={() => setTab("configuration")}
            onSave={saveAlertData}
            cardNames={alertCardNames}
            cityNames={alertCityNames}
            buildingNames={alertBuildingNames}
          />
        </main>
      ) : (!g || !g.ready) && tab === "configuration" ? (
        <main className="setup-main">
          <section className="game-heading">
            <div>
              <h1>Configuration</h1>
            </div>
          </section>
          <ConfigurationForm
            key={profile.id} configuration={configuration} profiles={profiles} onLoad={loadProfile} onDelete={deleteProfile}
            onSave={saveConfiguration}
          />
        </main>
      ) : !g ? (
        <NewGameSetup key={profile.id+":"+(selectedCampaign?.id??"practice")} profileName={profile.name} configuration={configuration} campaign={selectedCampaign} recentPlayers={recentPlayers} onStart={start} onTab={setTab} />
      ) : !g.ready ? (
        <Starting
          g={g}
          act={act}
          tab={tab}
          savedReference={configuration}
          focus={setupFocus}
          onSelect={focus=>{setSetupFocus(focus);setTab("flow");if(window.scrollY>0)window.scrollTo(0,0);}}
          onFinish={() => {
            if(act("Complete setup", E.finishGuidedSetup)){setSetupFocus(null);setTab("flow");}
          }}
        />
      ) : (
        <main>
          <section className="game-heading">
            <div>
              {!(tab==="flow"&&showCampaignReview) && tab !== "configuration" && tab !== "alerts" && tab !== "campaign" && (
                <span className="eyebrow">ACTIVE GAME</span>
              )}
              <h1>
                {tab==="flow" ? (showCampaignReview?"Campaign game result":"Game flow") : tab==="board" ? "Board" : tab === "campaign" ? "Campaign" : tab === "configuration"
                  ? "Configuration"
                  : tab === "alerts"
                    ? "Alerts"
                    : "Deck tracker"}
              </h1>
            </div>
            {!(tab==="flow"&&showCampaignReview) && tab !== "configuration" && tab !== "alerts" && tab !== "campaign" && (
              <span className="status">
                {tab === "flow" ? "Guided tracking" : "Manual tracking"}
              </span>
            )}
          </section>
          {!(tab==="flow"&&showCampaignReview) && tab !== "configuration" && tab !== "alerts" && tab !== "campaign" && tab !== "board" && (
            <div className={"stats" + (g.cubes ? " stats-with-outbreaks" : "")}>
              <div>
                <span>Player deck</span>
                <strong>{E.playerCount(g)}</strong>
                <small>{g.epidemics} / 5 epidemics drawn</small>
              </div>
              <div>
                <span>Infection deck</span>
                <strong>{E.infectionCount(g)}</strong>
                <small>{g.layers.length} deck layers</small>
              </div>
              <div>
                <span>Infection rate</span>
                <strong>{E.rate(g)}</strong>
                <small>
                  {g.pending
                    ? "Pending epidemic(s)"
                    : g.skip
                      ? "Next phase skipped"
                      : "Cards per phase"}
                </small>
              </div>
              <div>
                <span>Next 2 player cards</span>
                <strong className="danger-text">
                  {pct(E.epidemicProbability(g, 2))}
                </strong>
                <small>At least one epidemic</small>
              </div>
              {g.cubes && (
                <div>
                  <span>Outbreak marker</span>
                  <strong>{g.cubes.outbreaks ?? "—"}</strong>
                  <small>
                    {g.cubes.needsReview
                      ? "Reconciliation pending"
                      : g.cubes.outbreaks === undefined
                        ? "Set in Board"
                        : "Tracked outbreaks"}
                  </small>
                </div>
              )}
            </div>
          )}
          {g.pending > 0 &&
            tab !== "flow" &&
            tab !== "board" &&
            tab !== "configuration" &&
            tab !== "alerts" && (
              <div className="notice pending">
                {g.pending} epidemic{g.pending !== 1 ? "s" : ""} awaiting
                resolution.{" "}
                <button
                  className="secondary small"
                  onClick={() => setTab("infection")}
                >
                  Go to infection
                </button>
              </div>
            )}
          {tab === "flow" ? (
            showCampaignReview && linkedCampaign ? <FinishReview
              key={g.campaign!.sessionId+":"+JSON.stringify([detectedOutcome,lossReasons(g),g.boardState?.panic,O.summary(g)])}
              campaign={linkedCampaign} game={g}
              config={{...configuration,cities:g.config.cities,boardSettings:g.config.boardSettings}}
              onFinish={review=>{const ok=updateCampaigns(C.finishCampaignGame(campaignStore,g,review));if(ok)setTab("flow");return ok;}}
              onCancel={()=>setReviewRequested(false)}
              onCorrect={()=>{setTab("board");if(window.scrollY>0)window.scrollTo(0,0);}}
            /> : detectedOutcome==="win" ? <div className="column"><section className="panel"><h2>Victory detected</h2><p>The configured victory conditions have been met. Automatic draws and actions have stopped.</p><button className="secondary" onClick={()=>setTab("objectives")}>Review objectives</button></section><ObjectiveProgress game={g}/></div> : <>{O.settings(g).objectives.length>0&&<ObjectiveProgress game={g} act={act} onOpen={()=>setTab("objectives")}/>}<GuidedTurn g={g} act={act} onFinish={linkedCampaign?requestReview:undefined} interruptJourney={interruptJourney}/></>
          ) : tab === "infection" ? (
            detectedOutcome==="win"?<section className="panel"><h2>Victory detected</h2><p>Infection draws are closed. Use Undo to correct the result.</p></section>:<Infection g={g} act={act} />
          ) : tab === "player" ? (
            detectedOutcome==="win"?<section className="panel"><h2>Victory detected</h2><p>Player draws are closed. Use Undo to correct the result.</p></section>:<Player g={g} act={act} draws={draws} setDraws={setDraws} />
          ) : tab === "board" ? (
            <BoardWorkspace g={g} act={act} savedReference={configuration} actionsDisabled={!!(finalized||campaignMissing||reviewRequested||alertBlocked||pendingAlerts.length>0)} interruptJourney={interruptJourney}
              turnFlow={!gameOver&&!finalized&&!campaignMissing&&!reviewRequested&&<GuidedTurn g={g} act={act} board onFinish={linkedCampaign?requestReview:undefined} interruptJourney={interruptJourney}/>}/>
          ) : tab === "alerts" ? (
            <AlertPanel
              store={alertStore}
              campaign={campaignAlerts}
              game={g} settings={g.config.notifications}
              onConfigure={() => setTab("configuration")}
              onSave={saveAlertData}
              cardNames={alertCardNames}
              cityNames={alertCityNames}
            buildingNames={alertBuildingNames}
            />
          ) : tab === "campaign" ? (
            campaignPanel
          ) : tab === "configuration" ? (
            <ConfigurationForm
              key={profile.id} configuration={configuration} profiles={profiles} onLoad={loadProfile} onDelete={deleteProfile}
              onSave={saveConfiguration}
            />
          ) : (
            <div className="column">
            {detectedOutcome!=="win"&&<InfectionEffects g={g} act={act}/>}
            <section className="panel">
              <h2>Activity & corrections</h2>
              <p className="muted">
                Undo the last action, or rewind to immediately before an older
                observation. Actions after that point must be re-entered in
                order.
              </p>
              {save?.history.length ? (
                <div className="history">
                  {save.history
                    .map((x, i) => ({ x, i }))
                    .reverse()
                    .map(({ x, i }) => (
                      <div key={i}>
                        <span>
                          <small>#{i + 1}</small> {x.label}
                        </span>
                        <button
                          className="secondary small"
                          onClick={() => {
                            if (
                              confirm(
                                "Rewind to before this action? This and all later actions will be removed.",
                              )
                            )
                              undo(i);
                          }}
                        >
                          Rewind
                        </button>
                      </div>
                    ))}
                </div>
              ) : (
                <p className="muted">No observations yet.</p>
              )}
            </section>
            </div>
          )}
        </main>
      )}
      </div>
      <footer>
        Unofficial, independent deck tracker ·{" "}
        {g && (E.isDigitalInfection(g) || E.isDigitalPlayer(g))
          ? "Shuffled order concealed"
          : "No hidden information"}{" "}
        · No strategic recommendations
      </footer>
      </div>
      {backupOpen ? backupDialog : pendingAlerts.length > 0 ? (
        <AlertInterruption key={pendingAlerts[0].source + ":" + pendingAlerts[0].definition.id}
          alert={pendingAlerts[0]} count={pendingAlerts.length} error={error}
          onAcknowledge={() => saveAlertData(A.acknowledgeAlert(alertStore,pendingAlerts[0]))}/>
      ) : pendingOutbreak && g ? (
        <Modal labelId="outbreak-choice-title" descriptionId="outbreak-choice-description" className="outbreak-choice-dialog">
          <h2 id="outbreak-choice-title">Choose the next outbreak</h2>
          <p id="outbreak-choice-description">Several cities have pending outbreaks. Their order can affect which outbreaks and physical changes happen before the configured loss limit. Choose the next city to resolve.</p>
          <div className="chips">
            <span><strong>Outbreak marker:</strong> {g.cubes?.outbreaks??"Not recorded"}{(g.config.lossSettings??defaultLossSettings()).outbreakLimit!==null?" / "+(g.config.lossSettings??defaultLossSettings()).outbreakLimit:""}</span>
            <span><strong>Cube supply:</strong> {B.remainingCubes(g,g.cubes!.placements[pendingOutbreak.placementIndex].color)} {g.cubes!.placements[pendingOutbreak.placementIndex].color.toLowerCase()}</span>
          </div>
          <p className="muted">Already recorded in this chain: {pendingOutbreak.resolved.map(id=>g.config.cities.find(c=>c.id===id)?.name??id).join(", ")}. Apply the final ordered instructions once the selection is complete.</p>
          <div className="outbreak-choice-list">
            {pendingOutbreak.queue.map(id=>{
              const city=g.config.cities.find(c=>c.id===id)!;
              const panic=g.boardState?.panic[id];
              return <button className="secondary" type="button" key={id} onClick={()=>act("Choose chained outbreak: "+city.name,next=>B.chooseOutbreak(next,id),true)}>
                <span><span className={"dot "+g.cubes!.placements[pendingOutbreak.placementIndex].color.toLowerCase()}/>{city.name}</span>
                {g.boardState&&<small>Panic {panic??"unknown"}</small>}
              </button>;
            })}
          </div>
          {error&&<p className="error" role="alert">{error}</p>}
          <button className="secondary" type="button" disabled={!save?.history.length} onClick={()=>undo()}>Undo last action</button>
        </Modal>
      ) : eventDialogVisible && g ? (
        <EventPlayDialog g={g} commit={act} error={error} onClose={() => {setEventOpen(false);setError("");}}/>
      ) : null}
    </BackupExportContext.Provider>
  );
}
const root = document.getElementById("root");
if (root) createRoot(root).render(<App />);
