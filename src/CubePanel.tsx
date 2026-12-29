import React, { useState } from "react";
import * as E from "./engine";
import * as B from "./cubes";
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
            "All physical infections are resolved and every tracked cube count matches the board?",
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

function CityCubeControls({
  g,
  city,
  act,
  onClose,
}: {
  g: E.Game;
  city: E.City;
  act: Action;
  onClose?: () => void;
}) {
  const settings = g.config.cubeSettings!;
  return (
    <div className="cube-city-editor">
      <div className="section-head">
        <h3>{city.name}</h3>
        {onClose && (
          <button type="button" className="secondary small" onClick={onClose}>
            Close
          </button>
        )}
      </div>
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
                count >= settings.cityLimit || !B.remainingCubes(g, color)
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
    current.find((p) => p.result !== "placed")?.city ?? "",
  );
  const initialChoices = new Set(current.map((p) => p.city));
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
        affected city counts here. Later placements were not calculated.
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
          <p className="muted">
            Repeat for every affected city. Confirm only when the board matches
            the tracker.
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
          {entries.length} {entries.length === 1 ? "city" : "cities"}
        </span>
      </div>
      <ol className="digital-draw-list">
        {entries.map((p, i) => {
          const city = g.config.cities.find((c) => c.id === p.city)!;
          return (
            <li key={i} className="cube-placement-row">
              <span className="digital-draw-position">{i + 1}</span>
              <span className={"dot " + p.color.toLowerCase()} />
              <strong>{city.name}</strong>
              <span
                className={
                  p.result === "placed"
                    ? "cube-placement-amount"
                    : "danger-text cube-placement-amount"
                }
              >
                {!board.needsReview && p.result !== "placed"
                  ? "Reconciled manually"
                  : p.result === "placed"
                    ? p.placed
                      ? `Place ${p.placed} ${p.color.toLowerCase()} cube${p.placed === 1 ? "" : "s"}`
                      : "No cubes to place"
                    : p.result === "limit"
                      ? `${p.requested} ${p.color.toLowerCase()} requested · city limit`
                      : p.result === "supply"
                        ? `${p.requested} ${p.color.toLowerCase()} requested · supply shortage`
                        : `${p.requested} ${p.color.toLowerCase()} requested · resolve manually`}
              </span>
            </li>
          );
        })}
      </ol>
      <p className="muted">
        Apply the listed automatic placements once, in draw order.{" "}
        {board.needsReview && act
          ? "Resolve the remaining infections below."
          : "Use Cubes to correct the tracker for physical effects or exceptions."}
      </p>
      {board.needsReview &&
        (act ? (
          <InlineCubeReview g={g} act={act} />
        ) : (
          <p className="notice">
            Resolve the remaining infections on the physical board, update all
            affected city counts in Cubes, then confirm reconciliation.
            Placements after the first exception have not been applied
            automatically.
          </p>
        ))}
    </div>
  );
}

export function CubePanel({ g, act }: { g: E.Game; act: Action }) {
  const [query, setQuery] = useState("");
  const [onlyOccupied, setOnlyOccupied] = useState(false);
  const [selected, setSelected] = useState("");
  const board = g.cubes,
    settings = g.config.cubeSettings;
  if (!board || !settings)
    return (
      <section className="panel">
        <h2>Cube tracking is off</h2>
        <p>
          Enable automatic placements in Configuration for your next game.
          Existing deck observations are unchanged.
        </p>
      </section>
    );
  const city = g.config.cities.find((c) => c.id === selected);
  const cities = g.config.cities
    .filter(
      (c) =>
        normalizeCity(c.name).includes(normalizeCity(query)) &&
        (!onlyOccupied ||
          E.COLORS.some((color) => B.cubeCount(g, c.id, color) > 0)),
    )
    .sort((a, b) => a.name.localeCompare(b.name));
  return (
    <div className="cube-panel-layout">
      <section className="panel">
        <h2>Cube supply</h2>
        <div className="cube-supplies">
          {E.COLORS.map((color) => (
            <div key={color} className="cube-supply">
              <span>
                <span className={"dot " + color.toLowerCase()} /> {color}
              </span>
              <strong>
                {B.remainingCubes(g, color)} / {settings.supply[color]}
              </strong>
              <small>{B.usedCubes(g, color)} on board</small>
            </div>
          ))}
        </div>
        {board.needsReview && (
          <div className="notice">
            <strong>Physical board reconciliation required</strong>
            <p>
              Apply the unresolved infections on the board, record all affected
              cube counts below, then confirm that the board and tracker match.
            </p>
            <ConfirmCubeReview act={act} />
          </div>
        )}
        <CubePlacementList g={g} initial={!g.ready} />
      </section>
      <section className="panel">
        <div className="section-head">
          <h2>City cubes</h2>
          <span className="pill">
            {Object.keys(board.cities).length} occupied
          </span>
        </div>
        <label>
          Find city
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search city names"
          />
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={onlyOccupied}
            onChange={(e) => setOnlyOccupied(e.target.checked)}
          />{" "}
          Only cities with cubes
        </label>
        {city && (
          <CityCubeControls
            g={g}
            city={city}
            act={act}
            onClose={() => setSelected("")}
          />
        )}
        <div className="cube-city-list">
          {cities.map((c) => (
            <button
              key={c.id}
              className="cube-city-button"
              aria-pressed={selected === c.id}
              onClick={() => setSelected(c.id)}
            >
              <span>
                <span className={"dot " + c.color.toLowerCase()} />
                {c.name}
              </span>
              <span className="cube-city-counts">
                {E.COLORS.filter((color) => B.cubeCount(g, c.id, color)).map(
                  (color) => (
                    <span
                      key={color}
                      className="cube-mini"
                      aria-label={`${B.cubeCount(g, c.id, color)} ${color.toLowerCase()} cubes`}
                    >
                      <span className={"dot " + color.toLowerCase()} />
                      {B.cubeCount(g, c.id, color)}
                    </span>
                  ),
                )}
              </span>
            </button>
          ))}
          {!cities.length && <p className="muted">No matching cities.</p>}
        </div>
      </section>
    </div>
  );
}
