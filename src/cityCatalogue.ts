// City labels and color grouping adapted from the third-party graph:
// "Pandemic game graph.svg" by Cmglee (Wikimedia Commons).
// Source: https://commons.wikimedia.org/wiki/File:Pandemic_game_graph.svg
// Catalogue data licensed CC BY-SA 4.0: https://creativecommons.org/licenses/by-sa/4.0/
// Modifications: joined line-broken labels, normalized whitespace, alphabetized,
// mapped gray shading to Black, and selected Montreal from Toronto / Montreal.
// Only names and group identifiers are used; artwork and edges are not included.
import type { Color } from "./engine";

export const CATALOGUE_SOURCE =
  "https://commons.wikimedia.org/wiki/File:Pandemic_game_graph.svg";

export const DEFAULT_CITIES: Record<Color, readonly string[]> = {
  Blue: [
    "Atlanta",
    "Chicago",
    "Essen",
    "London",
    "Madrid",
    "Milan",
    "Montreal",
    "New York",
    "Paris",
    "San Francisco",
    "St Petersburg",
    "Washington",
  ],
  Yellow: [
    "Bogota",
    "Buenos Aires",
    "Johannesburg",
    "Khartoum",
    "Kinshasa",
    "Lagos",
    "Lima",
    "Los Angeles",
    "Mexico City",
    "Miami",
    "Santiago",
    "São Paulo",
  ],
  Black: [
    "Algiers",
    "Baghdad",
    "Cairo",
    "Chennai",
    "Delhi",
    "Istanbul",
    "Karachi",
    "Kolkata",
    "Moscow",
    "Mumbai",
    "Riyadh",
    "Tehran",
  ],
  Red: [
    "Bangkok",
    "Beijing",
    "Ho Chi Minh City",
    "Hong Kong",
    "Jakarta",
    "Manila",
    "Osaka",
    "Seoul",
    "Shanghai",
    "Sydney",
    "Taipei",
    "Tokyo",
  ],
};
