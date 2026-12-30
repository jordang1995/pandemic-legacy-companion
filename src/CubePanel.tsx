import React, { useState } from "react";
import * as E from "./engine";
import * as B from "./cubes";
import { CityBuildings } from "./BuildingPanel";
import { CityStateSummary, CityPanicEditor } from "./BoardStatePanel";
type Action = (label: string, fn: (g: E.Game) => void) => void;

export function CubeSettingsEditor({
  settings,
  initialCount,
  onChange,
  defaultMode = false,
}: {
  settings: B.CubeSettings | undefined;
  initialCount: number;
  onChange: (settings: B.CubeSettings | undefined) => void;
  defaultMode?: boolean;
}) {
  const [remembered, setRemembered] = useState<B.CubeSettings | undefined>(
    settings,
  );
  const set = (next: B.CubeSettings) => {
    setRemembered(next);
    onChange(next);
  };
  return (
    <>
      <div
        className="segmented"
        role="group"
        aria-label={defaultMode ? "Default cube tracking" : "Cube tracking"}
      >
        <button
          type="button"
          aria-pressed={!settings}
          onClick={() => {
            if (settings) setRemembered(settings);
            onChange(undefined);
          }}
        >
          Off
        </button>
        <button
          type="button"
          aria-pressed={!!settings}
          disabled={
            !Number.isInteger(initialCount) ||
            initialCount < 0 ||
            initialCount > 48
          }
          onClick={() =>
            set(
              B.resizeCubeSettings(remembered, initialCount) ??
                B.defaultCubeSettings(initialCount),
            )
          }
        >
          Automatic placements
        </button>
      </div>
      {settings && (
        <>
          <p className="muted">
            Record infections and get physical board placement instructions.
            Correct counts for any special rules or untracked effects.
          </p>
          <label className="check">
            <input
              type="checkbox"
              checked={settings.autoOutbreaks !== false}
              onChange={(e) =>
                set({ ...settings, autoOutbreaks: e.target.checked })
              }
            />
            Automatically resolve outbreaks using city connections
          </label>
          <label className="check">
            <input type="checkbox" checked={settings.randomizeOutbreakChoice===true}
              disabled={settings.autoOutbreaks===false} onChange={e=>set({...settings,randomizeOutbreakChoice:e.target.checked})}/>
            Randomly select the next chained outbreak when order matters
          </label>
          <p className="muted">When several pending outbreaks compete before a loss limit, choose manually unless random selection is enabled.</p>
          <details className="advanced-options">
            <summary>Cube supply and placement amounts</summary>
            <div className="cube-config-section">
              <h3>Available cube supply</h3>
              <div className="cube-config-supply">
                {E.COLORS.map((color) => (
                  <label key={color} className="cube-config-cell">
                    <span className="label-row">
                      <span className={"dot " + color.toLowerCase()} />
                      {color}
                    </span>
                    <input
                      aria-label={color + " cube supply"}
                      type="number"
                      min={0}
                      max={999}
                      value={settings.supply[color]}
                      onChange={(e) =>
                        set({
                          ...settings,
                          supply: {
                            ...settings.supply,
                            [color]: Number(e.target.value),
                          },
                        })
                      }
                    />
                  </label>
                ))}
              </div>
            </div>
            <div className="cube-config-section">
              <h3>Placement rules</h3>
              <div className="cube-config-rules">
                {(
                  [
                    [
                      "cityLimit",
                      "Limit per city per color",
                      "Per city / color",
                      1,
                    ],
                    [
                      "regular",
                      "Cubes per regular infection",
                      "Regular infection",
                      0,
                    ],
                    [
                      "epidemic",
                      "Cubes per epidemic bottom card",
                      "Epidemic infection",
                      0,
                    ],
                  ] as const
                ).map(([key, label, shortLabel, min]) => (
                  <label key={key} className="cube-config-cell">
                    <span>{shortLabel}</span>
                    <input
                      aria-label={label}
                      type="number"
                      min={min}
                      max={999}
                      value={settings[key]}
                      onChange={(e) =>
                        set({ ...settings, [key]: Number(e.target.value) })
                      }
                    />
                  </label>
                ))}
              </div>
            </div>
            <div className="cube-config-section">
              <h3>Initial placements</h3>
              <p className="muted">Cubes per card, in draw order.</p>
              {settings.initial.length ? (
                <div className="cube-config-sequence">
                  {settings.initial.map((count, i) => (
                    <label key={i}>
                      <span>Card {i + 1}</span>
                      <input
                        aria-label={"Initial cubes for card " + (i + 1)}
                        type="number"
                        min={0}
                        max={999}
                        value={count}
                        onChange={(e) =>
                          set({
                            ...settings,
                            initial: settings.initial.map((n, j) =>
                              i === j ? Number(e.target.value) : n,
                            ),
                          })
                        }
                      />
                    </label>
                  ))}
                </div>
              ) : (
                <p className="muted">No initial infections configured.</p>
              )}
            </div>
          </details>
        </>
      )}
    </>
  );
}

const normalizeCity = (value: string) =>
  value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

function ConfirmCubeReview({ act }: { act: Action }) {
  return (
    <button
      type="button"
      className="primary"
      onClick={() => {
        if (
          confirm(
            "All physical infections are resolved and cube counts, the outbreak marker, and tracked city panic match the board?",
          )
        )
          act(
            "Confirm physical cube reconciliation",
            B.confirmCubeReconciliation,
          );
      }}
    >
      Confirm cube reconciliation
    </button>
  );
}

function OutbreakMarker({ g, act }: { g: E.Game; act: Action }) {
  const value = g.cubes?.outbreaks;
  const [draft, setDraft] = useState("");
  const parsed = Number(draft);
  const set = (n: number) =>
    act("Set outbreak marker: " + n, (next) => B.setOutbreakCount(next, n));
  return (
    <div className="outbreak-marker">
      <div className="section-head">
        <h3>Outbreak marker</h3>
        <strong className="outbreak-total">{value ?? "Not recorded"}</strong>
      </div>
      {value === undefined ? (
        <>
          <p className="muted">
            Set its actual position from your physical board. Previous outbreaks
            were not tracked.
          </p>
          <div className="custom-name-row">
            <input
              aria-label="Current outbreak marker"
              type="number"
              min={0}
              value={draft}
              placeholder="Current count"
              onChange={(e) => setDraft(e.target.value)}
            />
            <button
              type="button"
              className="secondary"
              disabled={
                !draft.trim() || !Number.isSafeInteger(parsed) || parsed < 0
              }
              onClick={() => set(parsed)}
            >
              Set marker
            </button>
          </div>
        </>
      ) : (
        <div className="outbreak-marker-controls">
          <span className="muted">Adjust only to match physical marker.</span>
          <button
            type="button"
            className="secondary small"
            aria-label="Decrease outbreak marker"
            disabled={value === 0}
            onClick={() => set(value - 1)}
          >
            −
          </button>
          <button
            type="button"
            className="secondary small"
            aria-label="Increase outbreak marker"
            onClick={() => set(value + 1)}
          >
            +
          </button>
        </div>
      )}
    </div>
  );
}

export function CityCubeControls({
  g,
  city,
  act,
  onClose,
  embedded = false,
}: {
  g: E.Game;
  city: E.City;
  act: Action;
  onClose?: () => void;
  embedded?: boolean;
}) {
  const settings = g.config.cubeSettings!;
  return (
    <div className={embedded?"board-cube-controls":"cube-city-editor"}>
      {!embedded&&<><div className="section-head">
        <h3>{city.name}</h3>
        {onClose && (
          <button type="button" className="secondary small" onClick={onClose}>
            Close
          </button>
        )}
      </div>
      <CityBuildings g={g} city={city.id}/>
      <CityStateSummary g={g} city={city.id}/>
      {g.cubes?.needsReview&&g.boardState&&<CityPanicEditor g={g} city={city} act={act}/>}</>}
      {E.COLORS.map((color) => {
        const count = B.cubeCount(g, city.id, color);
        return (
          <div key={color} className="cube-edit-row">
            <span>
              <span className={"dot " + color.toLowerCase()} />
              {color}
            </span>
            <button
              type="button"
              aria-label={`Remove ${color.toLowerCase()} cube from ${city.name}`}
              disabled={count === 0}
              onClick={() =>
                act(
                  `Remove ${color.toLowerCase()} cube: ${city.name}`,
                  (next) => B.changeCubeCount(next, city.id, color, -1),
                )
              }
            >
              −
            </button>
            <strong>{count}</strong>
            <button
              type="button"
              aria-label={`Add ${color.toLowerCase()} cube to ${city.name}`}
              disabled={
                count >= settings.cityLimit || !B.remainingCubes(g, color) || g.boardState?.diseases[color]==="eradicated"
              }
              onClick={() =>
                act(`Add ${color.toLowerCase()} cube: ${city.name}`, (next) =>
                  B.changeCubeCount(next, city.id, color, 1),
                )
              }
            >
              +
            </button>
          </div>
        );
      })}
    </div>
  );
}

function InlineCubeReview({ g, act }: { g: E.Game; act: Action }) {
  const current = g.cubes!.placements.slice(g.cubes!.lastBatchStart);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(
    current.find((p) => p.result !== "placed" && p.result !== "outbreak" && p.result !== "prevented")
      ?.city ?? "",
  );
  const initialChoices = new Set(
    current.flatMap((p) => [
      p.city,
      ...(p.shortageCity ? [p.shortageCity] : []),
      ...(p.steps?.map((step) => step.city) ?? []),
    ]),
  );
  const choices = g.config.cities
    .filter((city) =>
      query.trim()
        ? normalizeCity(city.name).includes(normalizeCity(query.trim()))
        : initialChoices.has(city.id),
    )
    .sort((a, b) => a.name.localeCompare(b.name));
  const city = g.config.cities.find((c) => c.id === selected);
  return (
    <div className="inline-cube-review">
      <div className="section-head">
        <strong>Board check required</strong>
      </div>
      <p>
        Resolve the remaining infections on your physical board, then match the
        affected city counts and any tracked panic changes here. Later placements were not calculated.
      </p>
      <button
        type="button"
        className={open ? "secondary" : "primary"}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {open ? "Hide cube editor" : "Reconcile cubes here"}
      </button>
      {open && (
        <div
          className="inline-cube-editor"
          role="region"
          aria-label="Reconcile physical cube counts"
        >
          <label>
            Find affected city
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search any city"
            />
          </label>
          <div className="inline-city-options">
            {choices.map((c) => (
              <button
                type="button"
                key={c.id}
                aria-pressed={c.id === selected}
                onClick={() => setSelected(c.id)}
              >
                <span className={"dot " + c.color.toLowerCase()} />
                {c.name}
              </button>
            ))}
            {!choices.length && <p className="muted">No matching cities.</p>}
          </div>
          {city && <CityCubeControls g={g} city={city} act={act} />}
          <OutbreakMarker g={g} act={act} />
          <p className="muted">
            Repeat for every affected city. Match panic levels and the outbreak marker, then
            confirm reconciliation.
          </p>
          <ConfirmCubeReview act={act} />
        </div>
      )}
    </div>
  );
}

export function CubePlacementList({
  g,
  initial = false,
  act,
}: {
  g: E.Game;
  initial?: boolean;
  act?: Action;
}) {
  const board = g.cubes;
  if (!board) return null;
  const entries = initial
    ? board.placements.filter((p) => p.kind === "initial")
    : board.placements.slice(board.lastBatchStart);
  if (!entries.length) return null;
  const outbreakTotal = entries.reduce(
    (n, p) => n + (p.steps?.filter((s) => s.kind === "outbreak").length ?? 0),
    0,
  );
  const cityName = (id: string) =>
    g.config.cities.find((c) => c.id === id)?.name ?? id;
  return (
    <div
      className="cube-placement-list"
      aria-label="Physical cube placements"
      role="region"
    >
      <div className="section-head">
        <strong>
          {initial ? "Initial cube placements" : "Latest cube placements"}
        </strong>
        <span className="pill">
          {entries.length} {entries.length === 1 ? "card" : "cards"}
        </span>
      </div>
      {outbreakTotal > 0 && (
        <div className="outbreak-batch-summary" role="status">
          <strong>
            {outbreakTotal} {outbreakTotal === 1 ? "outbreak" : "outbreaks"}
          </strong>
          <span>
            Advance the physical outbreak marker by {outbreakTotal} in total.
          </span>
          {board.outbreaks !== undefined && (
            <span className="muted">
              Tracked marker: {board.outbreaks}
              {board.needsReview ? " (before reconciliation)" : ""}
            </span>
          )}
        </div>
      )}
      <ol className="digital-draw-list">
        {entries.map((p, i) => {
          const city = g.config.cities.find((c) => c.id === p.city)!;
          return (
            <li key={i} className="cube-placement-row">
              <span className="digital-draw-position">{i + 1}</span>
              <span className={"dot " + p.color.toLowerCase()} />
              <strong>{city.name}</strong>
              {p.result === "outbreak" || (p.result==="supply"&&!!p.steps?.length) ? (
                <>
                  <span className="danger-text cube-placement-amount">
                    {p.result==="supply" ? "Insufficient supply at "+cityName(p.shortageCity??p.city) : board.pendingOutbreak?.placementIndex===board.placements.indexOf(p) ? "Awaiting outbreak choice" : "Outbreak recorded"}
                  </span>
                  <ol
                    className="outbreak-steps"
                    aria-label={"Resolution for " + city.name}
                  >
                    {p.steps?.map((step, j) => (
                      <li
                        key={j}
                        className={
                          step.kind === "outbreak" ? "outbreak-step-alert" : ""
                        }
                      >
                        <span className="step-index">{j + 1}</span>
                        {step.kind === "outbreak" ? (
                          <span><strong>Outbreak · {cityName(step.city)}</strong>{step.panicBefore!==undefined&&<span> · Panic {step.panicBefore} → {step.panicAfter}</span>}{step.panicUnknown&&<span> · Record physical panic change manually</span>}</span>
                        ) : (
                          <span>
                            <strong>{cityName(step.city)}</strong> — place{" "}
                            {step.amount} {p.color.toLowerCase()} cube
                            {step.amount === 1 ? "" : "s"}
                            {step.before !== undefined && step.after !== undefined && <strong className="cube-count-change"> · {step.before} → {step.after}</strong>}
                          </span>
                        )}
                      </li>
                    ))}
                  </ol>
                </>
              ) : (
                <span
                  className={
                    (p.result === "placed" || p.result==="prevented" ? "" : "danger-text ") +
                    "cube-placement-amount"
                  }
                >
                  {p.result==="prevented" ? "Eradicated · no cubes to place" : p.result==="cancelled" ? "Not resolved · game ended" : p.result==="deferred"&&board.pendingOutbreak ? "Waiting for outbreak choice" : !board.needsReview && p.result !== "placed" && p.result!=="supply"
                    ? "Reconciled manually"
                    : p.result === "placed"
                      ? p.placed
                        ? `Place ${p.placed} ${p.color.toLowerCase()} cube${p.placed === 1 ? "" : "s"}`
                        : "No cubes to place"
                      : p.result === "limit"
                        ? `${p.requested} ${p.color.toLowerCase()} requested · city limit`
                        : p.result === "supply"
                          ? `Insufficient ${p.color.toLowerCase()} supply${p.shortageCity ? " at " + cityName(p.shortageCity) : ""}`
                          : `${p.requested} ${p.color.toLowerCase()} requested · resolve manually`}
                  {p.result === "placed" && p.before !== undefined && p.after !== undefined && <strong className="cube-count-change"> · {p.before} → {p.after}</strong>}
                </span>
              )}
            </li>
          );
        })}
      </ol>
      {B.cubeLoss(g)&&<p className="notice"><strong>Resolution stopped at the loss limit.</strong> Apply only the recorded changes; do not resolve later cards or spread additional cubes.</p>}
      <p className="muted">
        Apply the listed placements once, in draw order.{" "}
        {outbreakTotal > 0 &&
          "Do not spread additional cubes beyond the recorded instructions. "}
        {board.needsReview && act && !B.cubeLoss(g)
          ? "Resolve the remaining infections below."
          : "Use Board to correct the tracker for physical effects or exceptions."}
      </p>
      {board.needsReview && !B.cubeLoss(g) &&
        (act ? (
          <InlineCubeReview g={g} act={act} />
        ) : (
          <p className="notice">
            Resolve the remaining infections on the physical board, update all
            affected city counts and panic levels in Board, then confirm reconciliation.
            Placements after the first exception have not been applied
            automatically.
          </p>
        ))}
    </div>
  );
}

export function OutbreakPanel({g,act,savedReference}:{
  g:E.Game;act:Action;savedReference?:Pick<E.Config,"cities"|"connections"|"cubeSettings">;
}) {
  if(!g.cubes||!g.config.cubeSettings)return null;
  const auto=B.automaticOutbreaks(g);
  const available=!auto&&savedReference?.cubeSettings?.autoOutbreaks!==false&&savedReference
    ? B.connectionsForGame(g,savedReference.cities,savedReference.connections):undefined;
  return <section className="panel board-outbreak-panel">
    <OutbreakMarker g={g} act={act}/>
    <div className="section-head"><span>Resolution</span><span className={"pill "+(auto?"good":"")}>{auto?"Automatic":"Manual"}</span></div>
    {auto&&<p className="muted">Outbreak choice: {g.config.cubeSettings.randomizeOutbreakChoice?"Random":"Manual when order matters"}</p>}
    {!auto&&<p className="muted">{g.config.cubeSettings.autoOutbreaks===false?"Automatic resolution is off for this game.":"A complete city connection reference is required for automatic spread."}</p>}
    {available&&<button type="button" className="secondary" disabled={g.cubes.needsReview} onClick={()=>{
      if(confirm("Use the saved city connections for future infections in this game? Check that they match your board. Existing observations will not be recalculated."))
        act("Enable automatic outbreaks with saved connections",next=>B.adoptConnections(next,available));
    }}>Use saved connections for this game</button>}
    {g.cubes.needsReview&&<div className="notice"><strong>Physical board reconciliation required</strong><p>Match affected city cubes, panic and the outbreak marker, then confirm.</p><ConfirmCubeReview act={act}/></div>}
  </section>;
}
