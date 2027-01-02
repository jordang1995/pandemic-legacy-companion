import React, {useState} from "react";
import * as E from "./engine";

export const pct = (p: number) =>
  p === 0 ? "0%" : p === 1 ? "100%" : (p * 100).toFixed(1) + "%";
export const searchable = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
const cardColor = (c: E.Card) => c.color?.toLowerCase() ?? "event";
export function Dot({ card }: { card: E.Card }) {
  return (
    <span
      className={"dot " + cardColor(card)}
      aria-label={card.color ?? "Event"}
    />
  );
}
export function CardPicker({
  cards,
  label,
  onPick,
  empty = "No eligible cards",
  infectionOnly = false,
}: {
  cards: E.Card[];
  label: string;
  onPick: (id: string) => void;
  empty?: string;
  infectionOnly?: boolean;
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
          {["All", ...E.COLORS, ...(infectionOnly ? [] : ["Event"])].map((c) => (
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

export function CardProbabilityTable({cards, hint, phaseLabel, pending=false, includeEvents=false}: {cards:{c:E.Card;next:number;phase:number}[];hint:string;phaseLabel:string;pending?:boolean;includeEvents?:boolean}) {
  const [query, setQuery] = useState(""),
    [color, setColor] = useState("All"),
    [available, setAvailable] = useState(false);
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
      <p className="muted">{hint}</p>
      {pending && <p className="notice">Resolve the pending epidemic(s) before using infection probabilities.</p>}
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
          {["All", ...E.COLORS, ...(includeEvents ? ["Event"] : [])].map(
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
                {phaseLabel}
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
                <td>{pending ? "—" : pct(next)}</td>
                <td className="prob-value">
                  {pending ? (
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
