import type { Game } from "./engine";

export type LossSettings = {
  cubeSupply: boolean;
  outbreakLimit: number | null;
  playerDeck: boolean;
};
export const defaultLossSettings = (): LossSettings => ({
  cubeSupply: true, outbreakLimit: 8, playerDeck: true,
});
export function lossReasons(g: Game): string[] {
  const settings = g.config.lossSettings ?? defaultLossSettings();
  const reasons: string[] = [];
  if (settings.cubeSupply && g.cubes) {
    const failure = g.cubes.placements.find(p => p.supplyFailure || (g.cubes!.needsReview && p.result === "supply" && g.cubes!.placements.indexOf(p) >= g.cubes!.lastBatchStart));
    if (failure) reasons.push("Not enough " + failure.color.toLowerCase() + " cubes for a required placement.");
  }
  if (settings.outbreakLimit !== null && g.cubes?.outbreaks !== undefined && g.cubes.outbreaks >= settings.outbreakLimit)
    reasons.push("Outbreak limit reached (" + g.cubes.outbreaks + " / " + settings.outbreakLimit + ").");
  const guide = g.guide;
  if (settings.playerDeck && g.ready && guide && !guide.paused && guide.phase === "draw") {
    const remaining = g.piles.reduce((sum, p) => sum + p.remaining, 0);
    const required = 2 - guide.drawn;
    if (remaining < required)
      reasons.push("Not enough player cards to complete the draw (" + remaining + " available, " + required + " required).");
  }
  return reasons;
}
