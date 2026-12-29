import React, { useState } from "react";
import type { City } from "./engine";
import { graphDefaults } from "./connectionCatalogue";
import {
  neighbors,
  toggleConnection,
  type CityConnection,
} from "./connections";
import { CATALOGUE_SOURCE } from "./cityCatalogue";

const searchKey = (name: string) =>
  name
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

export function ConnectionEditor({
  cities,
  connections,
  orphaned,
  onChange,
}: {
  cities: City[];
  connections: CityConnection[];
  orphaned: number;
  onChange: (next: CityConnection[]) => void;
}) {
  const [selected, setSelected] = useState("");
  const [query, setQuery] = useState("");
  const [neighborQuery, setNeighborQuery] = useState("");
  const sorted = [...cities].sort((a, b) => a.name.localeCompare(b.name));
  const city = sorted.find((c) => c.id === selected) ?? sorted[0];
  const adjacent = new Set(neighbors(connections, city?.id ?? ""));
  const isolated = cities.filter(
    (c) => !neighbors(connections, c.id).length,
  ).length;
  const defaults = graphDefaults(cities);
  const matches = (c: City, value: string) =>
    searchKey(c.name).includes(searchKey(value.trim()));
  return (
    <>
      <div className="section-head">
        <h2>City connections</h2>
        <span className="pill">{connections.length} connections</span>
      </div>
      <p className="muted">
        Connections run both ways. Check the defaults against your physical
        copy, and edit any that differ.
      </p>
      {orphaned > 0 && (
        <p className="notice" role="status">
          {orphaned} connection{orphaned === 1 ? "" : "s"} to removed or renamed
          cities will be cleared when you save. Select the replacement cities to
          add their connections.
        </p>
      )}
      {isolated > 0 && (
        <p className="notice">
          {isolated} {isolated === 1 ? "city has" : "cities have"} no recorded
          connections.
        </p>
      )}
      <details className="advanced-options">
        <summary>Review or edit connections</summary>
        <div className="connection-editor">
          <div>
            <label>
              Find city
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search cities"
              />
            </label>
            <div
              className="connection-options"
              role="group"
              aria-label="Select connection city"
            >
              {sorted
                .filter((c) => matches(c, query))
                .map((c) => (
                  <button
                    type="button"
                    key={c.id}
                    aria-pressed={city?.id === c.id}
                    onClick={() => {
                      setSelected(c.id);
                      setNeighborQuery("");
                    }}
                  >
                    <span
                      className={"dot " + c.color.toLowerCase()}
                      aria-hidden="true"
                    />
                    <span>{c.name}</span>
                    <small>{neighbors(connections, c.id).length}</small>
                  </button>
                ))}
            </div>
          </div>
          {city && (
            <div>
              <div className="section-head">
                <h3>{city.name}</h3>
                <span className="pill">{adjacent.size} connected</span>
              </div>
              <label>
                Find neighboring city
                <input
                  type="search"
                  value={neighborQuery}
                  onChange={(e) => setNeighborQuery(e.target.value)}
                  placeholder="Search connections"
                />
              </label>
              <div
                className="connection-options connection-neighbors"
                role="group"
                aria-label={"Connections for " + city.name}
              >
                {sorted
                  .filter((c) => c.id !== city.id && matches(c, neighborQuery))
                  .sort(
                    (a, b) =>
                      Number(adjacent.has(b.id)) - Number(adjacent.has(a.id)),
                  )
                  .map((c) => (
                    <button
                      type="button"
                      key={c.id}
                      aria-pressed={adjacent.has(c.id)}
                      onClick={() =>
                        onChange(toggleConnection(connections, city.id, c.id))
                      }
                    >
                      <span
                        className={"dot " + c.color.toLowerCase()}
                        aria-hidden="true"
                      />
                      <span>{c.name}</span>
                      <span className="connection-check" aria-hidden="true">
                        {adjacent.has(c.id) ? "✓" : "+"}
                      </span>
                    </button>
                  ))}
              </div>
            </div>
          )}
        </div>
        <div className="actions">
          <button
            type="button"
            className="secondary"
            disabled={!defaults}
            onClick={() => {
              if (
                defaults &&
                confirm(
                  "Replace your edited connections with the reference graph defaults?",
                )
              )
                onChange(defaults);
            }}
          >
            Restore graph defaults
          </button>
        </div>
        <p className="muted">
          Reference:{" "}
          <a href={CATALOGUE_SOURCE} target="_blank" rel="noreferrer">
            Cmglee's openly licensed graph
          </a>
          . The starred Bangkok–Ho Chi Minh City link is included; some editions
          omit it.
        </p>
        {!defaults && (
          <p className="muted">
            Graph defaults require the original city names. Your custom
            connections remain editable.
          </p>
        )}
      </details>
    </>
  );
}
