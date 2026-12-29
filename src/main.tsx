import React, { useState, useEffect } from "react";
import { createRoot } from "react-dom/client";
import * as E from "./engine";
import { CATALOGUE_SOURCE, DEFAULT_CITIES } from "./cityCatalogue";
import { INITIAL_EVENTS } from "./eventCatalogue";
import "./style.css";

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
const savedEventNames = (config?: E.Config) =>
  config?.events.map(
    ({ name }) =>
      INITIAL_EVENTS.find(
        (event) => event.toLowerCase() === name.trim().toLowerCase(),
      ) ?? name,
  ) ?? [];
const defaults = (config?: E.Config) => ({
  cities: E.COLORS.map(
    (c) =>
      config?.cities
        .filter((x) => x.color === c)
        .map((x) => x.name)
        .join("\n") ?? DEFAULT_CITIES[c].join("\n"),
  ),
  events: savedEventNames(config),
  funding: config?.events.length ?? 0,
  names: config?.players ?? ["Player 1", "Player 2"],
  hand: config?.handSize ?? 4,
  initial: config?.initialInfections ?? 9,
  rates: config?.rates.join(", ") ?? "2, 2, 2, 3, 3, 4",
});
function SetupForm({
  onStart,
  initial,
  onCancel,
}: {
  onStart: (c: E.Config) => void;
  initial?: E.Config;
  onCancel?: () => void;
}) {
  const [form, setForm] = useState(() => defaults(initial)),
    [error, setError] = useState("");
  const total = form.cities.reduce((n, s) => n + split(s).length, 0);
  const eventOptions = [
    ...new Set([...INITIAL_EVENTS, ...savedEventNames(initial)]),
  ];
  const selectedCount = form.events.length;
  function submit(e: React.FormEvent) {
    e.preventDefault();
    try {
      const events = form.events;
      E.assert(
        events.length === form.funding,
        "Select exactly as many event cards as your funding level.",
      );
      const config: E.Config = {
        cities: form.cities.flatMap((text, i) =>
          split(text).map((name, j) => ({
            id: "city-" + i + "-" + j,
            name,
            color: E.COLORS[i],
          })),
        ),
        events: events.map((name, i) => ({ id: "event-" + i, name })),
        players: form.names,
        handSize: form.hand,
        initialInfections: form.initial,
        rates: split(form.rates).map(Number),
      };
      E.init(config);
      onStart(config);
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <main className="setup-main">
      <section className="intro">
        <span className="eyebrow">NEW GAME</span>
        <h1>Set up your decks</h1>
        <p>
          Confirm the prefilled city names match your physical decks, then
          choose your funded events. Nothing is drawn digitally.
        </p>
      </section>
      <form onSubmit={submit} className="setup-layout">
        <section className="panel">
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
          <div className="catalogue">
            {E.COLORS.map((c, i) => (
              <label key={c}>
                <span className="label-row">
                  <span className={"dot " + c.toLowerCase()} />
                  {c}
                  <span className="muted">{split(form.cities[i]).length}</span>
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
        </section>
        <div className="setup-side">
          <section className="panel">
            <h2>Players</h2>
            <label>
              Player count
              <select
                value={form.names.length}
                onChange={(e) => {
                  const n = Number(e.target.value);
                  setForm((f) => ({
                    ...f,
                    names: Array.from(
                      { length: n },
                      (_, i) => f.names[i] ?? "Player " + (i + 1),
                    ),
                    hand: { 2: 4, 3: 3, 4: 2 }[n] ?? 4,
                  }));
                }}
              >
                {[2, 3, 4].map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </select>
            </label>
            {form.names.map((name, i) => (
              <label key={i}>
                Player {i + 1}
                <input
                  required
                  value={name}
                  onChange={(e) =>
                    setForm((f) => ({
                      ...f,
                      names: f.names.map((s, j) =>
                        i === j ? e.target.value : s,
                      ),
                    }))
                  }
                />
              </label>
            ))}
            <label>
              Starting cards per player
              <input
                type="number"
                min={0}
                max={8}
                value={form.hand}
                onChange={(e) =>
                  setForm((f) => ({ ...f, hand: Number(e.target.value) }))
                }
              />
            </label>
          </section>
          <section className="panel">
            <h2>Events & infection</h2>
            <label>
              Funding / selected events
              <input
                type="number"
                min={0}
                max={eventOptions.length}
                value={form.funding}
                onChange={(e) =>
                  setForm((f) => ({ ...f, funding: Number(e.target.value) }))
                }
              />
            </label>
            <div className="section-head">
              <h3>Funded events</h3>
              <span
                className={
                  "pill " + (selectedCount === form.funding ? "good" : "")
                }
                role="status"
              >
                {selectedCount} / {form.funding} selected
              </span>
            </div>
            <p className="muted">
              Set funding, then select the corresponding event cards from your
              physical deck.
            </p>
            <div
              className="event-options selectable"
              role="group"
              aria-label="Funded event choices"
            >
              {eventOptions.map((name) => {
                const selected = form.events.includes(name);
                return (
                  <button
                    key={name}
                    type="button"
                    aria-pressed={selected}
                    disabled={!selected && selectedCount >= form.funding}
                    onClick={() =>
                      setForm((f) => ({
                        ...f,
                        events: f.events.includes(name)
                          ? f.events.filter((event) => event !== name)
                          : [...f.events, name],
                      }))
                    }
                  >
                    <span className="dot event" aria-hidden="true" />
                    {name}
                  </button>
                );
              })}
            </div>
            {selectedCount > form.funding && (
              <p className="notice">
                Deselect {selectedCount - form.funding} event(s) to match
                funding.
              </p>
            )}
            <label>
              Initial infection cards
              <input
                type="number"
                min={0}
                max={48}
                value={form.initial}
                onChange={(e) =>
                  setForm((f) => ({ ...f, initial: Number(e.target.value) }))
                }
              />
            </label>
            <label>
              Infection rate track (six steps)
              <input
                value={form.rates}
                onChange={(e) =>
                  setForm((f) => ({ ...f, rates: e.target.value }))
                }
              />
            </label>
            <p className="muted">
              Confirm the defaults against your physical setup. Practice and
              campaign games use the same configurable model.
            </p>
          </section>
        </div>
        <div className="setup-submit">
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          {onCancel && (
            <button type="button" className="secondary" onClick={onCancel}>
              Cancel
            </button>
          )}
          <button className="primary">Record starting cards</button>
        </div>
      </form>
    </main>
  );
}
function Starting({
  g,
  act,
  onEdit,
}: {
  g: E.Game;
  act: Action;
  onEdit: () => void;
}) {
  const [player, setPlayer] = useState(0);
  const cards = E.playerCards(g.config),
    byId = (id: string) => cards.find((c) => c.id === id)!;
  const handReady = g.hands.every((h) => h.length === g.config.handSize),
    infectionReady = g.initialDrawn === g.config.initialInfections;
  return (
    <main>
      <section className="intro">
        <span className="eyebrow">SETUP IN PROGRESS</span>
        <h1>Record the starting cards</h1>
        <p>
          Match your physical hands and infection discard. The five player piles
          will be calculated once setup is complete.
        </p>
      </section>
      <div className="two-col">
        <section className="panel">
          <div className="section-head">
            <h2>Starting hands</h2>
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
              label="Starting cards"
              cards={cards.filter((c) => g.playerDeck.includes(c.id))}
              onPick={(id) =>
                act("Starting hand: " + byId(id).name, (g) =>
                  E.setupHand(g, player, id),
                )
              }
            />
          ) : (
            <p className="success">Hand complete.</p>
          )}
        </section>
        <section className="panel">
          <div className="section-head">
            <h2>Initial infections</h2>
            <span className="pill">
              {g.initialDrawn} / {g.config.initialInfections}
            </span>
          </div>
          <div className="chips">
            {g.infectionDiscard.map((id) => (
              <span key={id}>
                <Dot card={byId(id)} />
                {byId(id).name}
              </span>
            ))}
          </div>
          {!infectionReady ? (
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
          ) : (
            <p className="success">Initial infections complete.</p>
          )}
        </section>
      </div>
      <div className="setup-submit">
        <button className="secondary" onClick={onEdit}>
          Change setup
        </button>
        <button
          className="primary"
          disabled={!handReady || !infectionReady}
          onClick={() => act("Complete setup", E.finishSetup)}
        >
          Start tracking
        </button>
      </div>
    </main>
  );
}
function ProbabilityTable({
  g,
  deck,
  draws,
}: {
  g: E.Game;
  deck: "infection" | "player";
  draws: number;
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
        ? g.skip
          ? 0
          : E.infectionProbability(g, c.id, E.rate(g))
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
          ? "Next card and at least once in the next full regular infection phase, assuming no intervening epidemic. Not outbreak risk."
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
                  ? "Next phase"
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
function Infection({ g, act }: { g: E.Game; act: Action }) {
  const cities = g.config.cities,
    map = new Map(cities.map((c) => [c.id, c])),
    cards = (ids: string[]) => ids.map((id) => map.get(id)!);
  const [effect, setEffect] = useState<"none" | "remove" | "reveal">("none"),
    [observed, setObserved] = useState<string[]>([]),
    [reordered, setReordered] = useState<string[]>([]),
    [editing, setEditing] = useState(false),
    [pause, setPause] = useState(false);
  const resetReveal = () => {
    setObserved([]);
    setReordered([]);
    setEditing(false);
  };
  const byName = (id: string) => map.get(id)?.name ?? id;
  const deckIds = g.layers.flatMap((l) => l.cards);
  return (
    <div className="two-col">
      <div className="column">
        <section className="panel action-panel">
          <div className="section-head">
            <h2>{g.pending ? "Resolve epidemic" : "Record infection draw"}</h2>
            <span className="pill">
              {g.pending
                ? g.pending + " pending"
                : g.skip
                  ? "Phase skipped"
                  : E.rate(g) + " / phase"}
            </span>
          </div>
          {g.intensifying ? (
            <>
              <p className="notice">
                Bottom draw recorded. Apply any permitted event effects, then
                confirm the discard was shuffled onto the deck.
              </p>
              <button
                className="primary"
                onClick={() => act("Intensify infection discard", E.intensify)}
              >
                Record intensify
              </button>
            </>
          ) : g.pending > 0 ? (
            <>
              <p className="muted">
                Select the observed bottom card. The default records the
                increased rate and the completed shuffle of the discard onto the
                top.
              </p>
              <label className="check">
                <input
                  type="checkbox"
                  checked={pause}
                  onChange={(e) => setPause(e.target.checked)}
                />{" "}
                Pause before intensify for an observed event effect
              </label>
              <CardPicker
                key="bottom"
                label="Bottom card"
                cards={cards(E.edgeCards(g, "bottom"))}
                onPick={(id) => {
                  act(
                    (pause ? "Epidemic bottom: " : "Resolve epidemic: ") +
                      byName(id),
                    (g) =>
                      pause
                        ? E.recordEpidemicBottom(g, id)
                        : E.resolveEpidemic(g, id),
                  );
                  setPause(false);
                }}
              />
            </>
          ) : g.skip ? (
            <>
              <p className="notice">
                The next regular infection phase is marked skipped.
              </p>
              <button
                className="primary"
                onClick={() =>
                  act("Acknowledge skipped phase", E.acknowledgeSkip)
                }
              >
                Acknowledge skipped phase
              </button>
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
        </section>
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
        <section className="panel">
          <h2>Manual event effects</h2>
          <p className="muted">
            Apply only effects explicitly permitted by a card you have played.
            Record the spent event in the player hand separately.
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
                resetReveal();
              }}
            >
              Reveal / reorder top
            </button>
            <button
              className="secondary"
              disabled={g.skip}
              onClick={() =>
                act("Mark next infection phase skipped", E.setSkip)
              }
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
                  : "Record revealed top-to-bottom order"}
              </h3>
              {!editing ? (
                <>
                  <ol className="ordered">
                    {observed.map((id) => (
                      <li key={id}>{byName(id)}</li>
                    ))}
                  </ol>
                  <CardPicker
                    label="Revealed card"
                    cards={cards(
                      deckIds.filter((id) => !observed.includes(id)),
                    )}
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
                        "Reveal / reorder " +
                          observed.length +
                          " infection cards",
                        (g) => E.revealTop(g, observed, reordered),
                      );
                      resetReveal();
                    }}
                  >
                    Apply observed order
                  </button>
                </>
              )}
              <button className="secondary" onClick={resetReveal}>
                Clear selection
              </button>
            </div>
          )}
        </section>
      </div>
      <ProbabilityTable g={g} deck="infection" draws={E.rate(g)} />
    </div>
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
  const [player, setPlayer] = useState(0),
    [handCards, setHandCards] = useState<string[]>([]),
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
  return (
    <div className="two-col">
      <div className="column">
        <section className="panel action-panel">
          <div className="section-head">
            <h2>Record player draw</h2>
            <span className="pill">{g.playerDrawn} drawn</span>
          </div>
          <div className="segmented">
            {g.config.players.map((n, i) => (
              <button
                key={i}
                aria-pressed={player === i}
                onClick={() => {
                  setPlayer(i);
                  setHandCards([]);
                }}
              >
                {n} <span>{g.hands[i].length}</span>
              </button>
            ))}
          </div>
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
        </section>
        <section className="panel">
          <div className="section-head">
            <h2>{g.config.players[player]}'s hand</h2>
            <span className="pill">{g.hands[player].length} cards</span>
          </div>
          <div className="chips selectable">
            {g.hands[player].map((id) => (
              <button
                key={id}
                aria-pressed={selectedCards.includes(id)}
                onClick={() =>
                  setHandCards((selected) =>
                    selected.includes(id)
                      ? selected.filter((card) => card !== id)
                      : [...selected, id],
                  )
                }
              >
                <Dot card={get(id)!} />
                {name(id)}
              </button>
            ))}
          </div>
          <div className="section-head">
            <p className="muted" aria-live="polite">
              {selectedCards.length === 1
                ? "Move " + name(selectedCards[0]) + " to:"
                : hasSelection
                  ? selectedCards.length + " cards selected"
                  : g.hands[player].length
                    ? "Select one or more cards to move."
                    : "No cards in hand."}
            </p>
            {hasSelection && (
              <button
                className="secondary small"
                onClick={() => setHandCards([])}
              >
                Clear selection
              </button>
            )}
          </div>
          <div
            className="actions hand-actions"
            role="group"
            aria-label="Move selected cards"
          >
            <button
              disabled={!hasSelection}
              onClick={() => moveSelected("discard")}
            >
              Discard / play / spend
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
            <label>
              Recover card to {g.config.players[player]}
              <select
                value={recover}
                onChange={(e) => setRecover(e.target.value)}
              >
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
        </section>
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
export function App() {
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
  const [save, setSave] = useState<E.Save | null>(initial.save),
    [error, setError] = useState(initial.error),
    [blocked, setBlocked] = useState(!!initial.error),
    [tab, setTab] = useState<"infection" | "player" | "history">("infection"),
    [editing, setEditing] = useState(false),
    [draws, setDraws] = useState(2),
    [persisted, setPersisted] = useState(true);
  useEffect(() => {
    if (save && !blocked) {
      try {
        localStorage.setItem(E.STORAGE_KEY, JSON.stringify(save));
        setPersisted(true);
      } catch {
        setPersisted(false);
      }
    }
  }, [save, blocked]);
  const act: Action = (label, fn) => {
    if (!save) return;
    try {
      setSave(E.commit(save, label, fn));
      setError("");
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const undo = (index?: number) => {
    if (!save || !save.history.length) return;
    setSave(E.rewind(save, index ?? save.history.length - 1));
    setError("");
  };
  const start = (c: E.Config) => {
    setSave(E.fresh(c));
    setBlocked(false);
    setEditing(false);
    setError("");
    setTab("infection");
  };
  const g = save?.game;
  const reset = () => {
    if (
      g &&
      confirm(
        "Reset this game? All observations and undo history will be lost. The card catalogue will be kept.",
      )
    ) {
      start(g.config);
    }
  };
  return (
    <>
      <header className="header">
        <div className="header-inner">
          <div className="brand">
            <span className="brand-mark" aria-hidden="true">
              ▱
            </span>
            <div>
              Deck Companion<small>LOCAL · OBSERVATIONS ONLY</small>
            </div>
          </div>
          <div className="header-actions">
            {g && (
              <>
                <span className="save-status">
                  {persisted ? "● Saved locally" : "⚠ Not saved"}
                </span>
                <button
                  className="header-button"
                  disabled={!save?.history.length || editing}
                  onClick={() => undo()}
                >
                  ↶ Undo
                </button>
                <button
                  className="header-button"
                  disabled={editing}
                  onClick={reset}
                >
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
      ) : !g || editing ? (
        <SetupForm
          initial={g?.config}
          onStart={start}
          onCancel={g ? () => setEditing(false) : undefined}
        />
      ) : !g.ready ? (
        <Starting
          g={g}
          act={act}
          onEdit={() => {
            if (
              !save?.history.length ||
              confirm(
                "Changing setup will replace the recorded starting cards. Continue?",
              )
            )
              setEditing(true);
          }}
        />
      ) : (
        <main>
          <section className="game-heading">
            <div>
              <span className="eyebrow">ACTIVE GAME</span>
              <h1>Deck tracker</h1>
            </div>
            <span className="status">Manual tracking</span>
          </section>
          <div className="stats">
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
          </div>
          {g.pending > 0 && (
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
          <nav aria-label="Tracker sections" className="tabs">
            {(["infection", "player", "history"] as const).map((t) => (
              <button
                key={t}
                aria-pressed={tab === t}
                onClick={() => setTab(t)}
              >
                {t === "infection"
                  ? "Infection deck"
                  : t === "player"
                    ? "Player deck"
                    : "Activity / corrections"}
              </button>
            ))}
          </nav>
          {tab === "infection" ? (
            <Infection g={g} act={act} />
          ) : tab === "player" ? (
            <Player g={g} act={act} draws={draws} setDraws={setDraws} />
          ) : (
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
          )}
        </main>
      )}
      <footer>
        Unofficial, independent deck tracker · No hidden information · No
        strategic recommendations
      </footer>
    </>
  );
}
const root = document.getElementById("root");
if (root) createRoot(root).render(<App />);
