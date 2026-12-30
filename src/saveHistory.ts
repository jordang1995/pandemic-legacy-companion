import type { Game, Save, History } from "./engine";

// On disk, store one complete current game and reverse deltas in undo order.
// In memory the existing independent snapshot API remains unchanged.
type Delta =
  | null
  | ["v", unknown]
  | ["o", [string, Delta][], string[]]
  | ["a", number, [number, Delta][]];
type CompactSave = {
  version: 2;
  game: Game;
  history: { label: string; delta: Delta }[];
};
type RecordValue = Record<string, unknown>;
const record = (value: unknown): value is RecordValue =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const own = (obj: object, key: string | number) =>
  Object.prototype.hasOwnProperty.call(obj, key);
const present = (obj: RecordValue, key: string) =>
  own(obj, key) && obj[key] !== undefined;

function difference(source: unknown, target: unknown): Delta {
  if (source === target) return null;
  if (Array.isArray(source) && Array.isArray(target)) {
    const changes: [number, Delta][] = [];
    for (let i = 0; i < target.length; i++) {
      const change: Delta = i >= source.length
        ? ["v", target[i] ?? null]
        : difference(source[i] ?? null, target[i] ?? null);
      if (change !== null) changes.push([i, change]);
    }
    return changes.length || source.length !== target.length
      ? ["a", target.length, changes] : null;
  }
  if (record(source) && record(target)) {
    const changes: [string, Delta][] = [];
    const removed = Object.keys(source).filter(k => present(source, k) && !present(target, k));
    for (const key of Object.keys(target)) {
      if (!present(target, key)) continue;
      const change: Delta = present(source, key)
        ? difference(source[key], target[key]) : ["v", target[key]];
      if (change !== null) changes.push([key, change]);
    }
    return changes.length || removed.length ? ["o", changes, removed] : null;
  }
  return ["v", target];
}

function valid(condition: unknown): asserts condition {
  if (!condition) throw new Error("Invalid compact undo history.");
}

// Apply only to a private copy, with explicit own-property writes so even
// unusual user-configured identifiers cannot mutate object prototypes.
function reverse(source: unknown, delta: unknown): unknown {
  if (delta === null) return source;
  valid(Array.isArray(delta));
  if (delta[0] === "v") {
    valid(delta.length === 2);
    return structuredClone(delta[1]);
  }
  if (delta[0] === "o") {
    valid(delta.length === 3 && record(source) &&
      Array.isArray(delta[1]) && Array.isArray(delta[2]));
    const seen = new Set<string>();
    for (const key of delta[2]) {
      valid(typeof key === "string" && own(source, key) && !seen.has(key));
      seen.add(key);
      delete source[key];
    }
    for (const change of delta[1]) {
      valid(Array.isArray(change) && change.length === 2);
      const [key, patch] = change;
      valid(typeof key === "string" && !seen.has(key) && patch !== null);
      valid(own(source, key) || (Array.isArray(patch) && patch[0] === "v"));
      seen.add(key);
      const value = reverse(own(source, key) ? source[key] : undefined, patch);
      Object.defineProperty(source, key, { value, writable: true, enumerable: true, configurable: true });
    }
    return source;
  }
  if (delta[0] === "a") {
    valid(delta.length === 3 && Array.isArray(source) &&
      Number.isSafeInteger(delta[1]) && delta[1] >= 0 && Array.isArray(delta[2]));
    const length: number = delta[1];
    const oldLength = source.length;
    // A growing target must supply every new element; don't allocate sparse arrays.
    valid(length <= oldLength + delta[2].length);
    const seen = new Set<number>();
    for (const change of delta[2]) {
      valid(Array.isArray(change) && change.length === 2);
      const [index, patch] = change;
      valid(Number.isSafeInteger(index) && index >= 0 && index < length &&
        !seen.has(index) && patch !== null);
      valid(index < oldLength || (Array.isArray(patch) && patch[0] === "v"));
      seen.add(index);
      source[index] = reverse(source[index], patch);
    }
    for (let i = oldLength; i < length; i++) valid(seen.has(i));
    source.length = length;
    return source;
  }
  throw new Error("Invalid compact undo history.");
}

// Cache only pairs of historical snapshots, which commit/rewind treat as
// immutable. The live game's delta is always freshly computed. This avoids
// re-diffing all earlier games on each save, including after an undo/branch.
export function createSaveSerializer() {
  const cache = new WeakMap<History[number], { newer: Game; delta: Delta }>();
  return (save: Save): string => {
    const compact: CompactSave = {
      version: 2,
      game: save.game,
      history: save.history.map((entry, i) => {
        const next = save.history[i + 1];
        const newer = next?.game ?? save.game;
        const cached = next ? cache.get(entry) : undefined;
        const delta = cached?.newer === newer
          ? cached.delta : difference(newer, entry.game);
        if (next) cache.set(entry, { newer, delta });
        return { label: entry.label, delta };
      }),
    };
    return JSON.stringify(compact);
  };
}

// Stateless entry point for callers that do not use immutable history objects.
export const serializeSave = (save: Save) => createSaveSerializer()(save);

export function decodeSave(raw: string): Save {
  const data: unknown = JSON.parse(raw);
  valid(record(data));
  if (data.version === 1) return data as Save;
  if (data.version !== 2) throw new Error("Unsupported save format.");
  valid(record(data.game) && Array.isArray(data.history));
  let newer = data.game as Game;
  const history: History = new Array(data.history.length);
  for (let i = data.history.length - 1; i >= 0; i--) {
    const entry: unknown = data.history[i];
    valid(record(entry) && typeof entry.label === "string" && own(entry, "delta"));
    const game = reverse(structuredClone(newer), entry.delta);
    valid(record(game));
    history[i] = { label: entry.label, game: game as Game };
    newer = game as Game;
  }
  return { version: 1, game: data.game as Game, history };
}
