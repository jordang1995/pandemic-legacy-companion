import type { AlertDefinition } from "./alerts";

// Permanent, version-controlled campaign catalogue. Add ONLY conditions and
// messages provided from the owner's already-revealed physical campaign.
// Stable IDs preserve acknowledgements across games and application updates.
// Do not preload later campaign cards or infer unrevealed conditions.
export const CAMPAIGN_ALERTS: readonly AlertDefinition[] = [];
