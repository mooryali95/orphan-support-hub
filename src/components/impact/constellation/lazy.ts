import { lazy } from "react";

/** «كوكبة أثرك» in its own chunk, so the «أثري» page stays within the page budget */
export const LazyImpactConstellation = lazy(() => import("./ImpactConstellation"));
