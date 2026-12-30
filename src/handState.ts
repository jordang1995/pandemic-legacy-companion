// Shared hand transition used by live card transfers and lightweight planning
// projections. The live engine separately records discard/removed piles.
export function moveHeldCard(hands: string[][], from: number, id: string, to?: number) {
  if (!hands[from]?.includes(id)) throw new Error("This card is not in the selected hand.");
  if (to !== undefined && (to === from || !hands[to]))
    throw new Error("Choose another player or a destination.");
  hands[from] = hands[from].filter(card => card !== id);
  if (to !== undefined) hands[to].push(id);
}
