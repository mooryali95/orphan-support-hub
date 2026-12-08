/**
 * Everything the two network layers draw with (paint, legend, lists, country card) and the research
 * data behind them. `WorldMap` imports this only when a network layer is shown, so a map that opens
 * on the platform's own figures does not carry the research file (page budget, PERF-TRY).
 */
export { interactiveCodes, kindCounts, networkPaint } from "./network-layer";
export {
  ExpansionList,
  NetworkCountryCard,
  NetworkIntro,
  NetworkMarkers,
  NetworkPatterns,
  NetworkShapes,
  PresenceList,
} from "./NetworkLayer";
