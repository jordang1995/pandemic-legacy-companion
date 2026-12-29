// Informational adjacency reference adapted from the third-party diagram
// "Pandemic game graph.svg" by Cmglee (Wikimedia Commons).
// https://commons.wikimedia.org/wiki/File:Pandemic_game_graph.svg
// Adapted data licensed CC BY-SA 4.0:
// https://creativecommons.org/licenses/by-sa/4.0/
// Transcribed only the city-name pairs from the openly licensed diagram;
// no board image, layout coordinates, or card artwork is included.
// The graph uses Toronto / Montreal; this catalogue uses Montreal.
// It includes the starred Bangkok–Ho Chi Minh City link, which the source
// notes is absent in the 10th anniversary edition. Verify against your copy.
import type { City } from "./engine";
import { DEFAULT_CITIES } from "./cityCatalogue";
import {
  cityNameKey,
  connectionPair,
  type CityConnection,
} from "./connections";

// Store each connection once, in groups for easier reference and review.
const LINKS: Record<string, readonly string[]> = {
  "San Francisco": ["Chicago", "Los Angeles", "Tokyo", "Manila"],
  Chicago: ["Los Angeles", "Mexico City", "Atlanta", "Montreal"],
  Atlanta: ["Washington", "Miami"],
  Montreal: ["New York", "Washington"],
  "New York": ["Washington", "London", "Madrid"],
  Washington: ["Miami"],
  London: ["Madrid", "Essen", "Paris"],
  Madrid: ["Paris", "São Paulo", "Algiers"],
  Paris: ["Essen", "Milan", "Algiers"],
  Essen: ["Milan", "St Petersburg"],
  Milan: ["Istanbul"],
  "St Petersburg": ["Istanbul", "Moscow"],
  "Los Angeles": ["Mexico City", "Sydney"],
  "Mexico City": ["Miami", "Bogota", "Lima"],
  Miami: ["Bogota"],
  Bogota: ["Lima", "São Paulo", "Buenos Aires"],
  Lima: ["Santiago"],
  "São Paulo": ["Buenos Aires", "Lagos"],
  Lagos: ["Kinshasa", "Khartoum"],
  Kinshasa: ["Khartoum", "Johannesburg"],
  Khartoum: ["Johannesburg", "Cairo"],
  Algiers: ["Istanbul", "Cairo"],
  Istanbul: ["Moscow", "Baghdad", "Cairo"],
  Moscow: ["Tehran"],
  Baghdad: ["Cairo", "Riyadh", "Karachi", "Tehran"],
  Tehran: ["Karachi", "Delhi"],
  Cairo: ["Riyadh"],
  Riyadh: ["Karachi"],
  Karachi: ["Delhi", "Mumbai"],
  Delhi: ["Mumbai", "Chennai", "Kolkata"],
  Mumbai: ["Chennai"],
  Chennai: ["Kolkata", "Bangkok", "Jakarta"],
  Kolkata: ["Bangkok", "Hong Kong"],
  Seoul: ["Beijing", "Shanghai", "Tokyo"],
  Tokyo: ["Shanghai", "Osaka"],
  Osaka: ["Taipei"],
  Beijing: ["Shanghai"],
  Shanghai: ["Taipei", "Hong Kong"],
  Taipei: ["Hong Kong", "Manila"],
  "Hong Kong": ["Manila", "Ho Chi Minh City", "Bangkok"],
  Bangkok: ["Ho Chi Minh City", "Jakarta"],
  "Ho Chi Minh City": ["Manila", "Jakarta"],
  Jakarta: ["Sydney"],
  Manila: ["Sydney"],
};

/** Only offer graph defaults when every named city matches the reference.
 * Never guess a replacement for a custom city or use positional IDs.
 */
export function graphDefaults(
  cities: readonly City[],
): CityConnection[] | undefined {
  const ids = new Map(cities.map((city) => [cityNameKey(city.name), city.id]));
  const names = Object.values(DEFAULT_CITIES).flat();
  if (
    cities.length !== names.length ||
    ids.size !== names.length ||
    names.some((name) => !ids.has(cityNameKey(name)))
  )
    return undefined;
  return Object.entries(LINKS).flatMap(([from, destinations]) =>
    destinations.map((to) =>
      connectionPair(ids.get(cityNameKey(from))!, ids.get(cityNameKey(to))!),
    ),
  );
}
