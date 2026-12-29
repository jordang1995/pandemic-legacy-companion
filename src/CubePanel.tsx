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
            <div className="cube-settings-grid">
              {E.COLORS.map((color) => (
                <label key={color}>
                  {color} cube supply
                  <input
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
              <label>
                Limit per city per color
                <input
                  type="number"
                  min={1}
                  max={999}
                  value={settings.cityLimit}
                  onChange={(e) =>
                    set({ ...settings, cityLimit: Number(e.target.value) })
                  }
                />
              </label>
              <label>
                Cubes per regular infection
                <input
                  type="number"
                  min={0}
                  max={999}
                  value={settings.regular}
                  onChange={(e) =>
                    set({ ...settings, regular: Number(e.target.value) })
                  }
                />
              </label>
              <label>
                Cubes per epidemic bottom card
                <input
                  type="number"
                  min={0}
                  max={999}
                  value={settings.epidemic}
                  onChange={(e) =>
                    set({ ...settings, epidemic: Number(e.target.value) })
                  }
                />
              </label>
            </div>
            <h3>Initial placement amounts (draw order)</h3>
            {settings.initial.length ? (
              <div className="cube-settings-grid">
                {settings.initial.map((count, i) => (
                  <label key={i}>
                    Card {i + 1}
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
          </details>
          <p className="muted">
            Initial placement sequence: {settings.initial.join(" · ") || "none"}
            . Check that these amounts match your physical instructions.
          </p>
        </>
      )}
    </>
  );
}

export function CubePlacementList({
  g,
  initial = false,
}: {
  g: E.Game;
  initial?: boolean;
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
      role="status"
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
        Apply these placements once, in draw order. Use Cubes to correct the
        tracker for physical effects or exceptions.
      </p>
      {board.needsReview && (
        <p className="notice">
          Resolve the remaining infections on the physical board, update all
          affected city counts in Cubes, then confirm reconciliation. Placements
          after the first exception have not been applied automatically.
        </p>
      )}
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
  const normalized = (value: string) =>
    value
      .normalize("NFD")
      .replace(/\p{Diacritic}/gu, "")
      .toLowerCase();
  const cities = g.config.cities
    .filter(
      (c) =>
        normalized(c.name).includes(normalized(query)) &&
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
            <button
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
          <div className="cube-city-editor">
            <div className="section-head">
              <h3>{city.name}</h3>
              <button
                className="secondary small"
                onClick={() => setSelected("")}
              >
                Close
              </button>
            </div>
            <p className="muted">Record actual physical cube changes.</p>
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
                      act(
                        `Add ${color.toLowerCase()} cube: ${city.name}`,
                        (next) => B.changeCubeCount(next, city.id, color, 1),
                      )
                    }
                  >
                    +
                  </button>
                </div>
              );
            })}
          </div>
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
