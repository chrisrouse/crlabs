import { LightningElement } from "lwc";

/** What the indicator's tooltip says. Also read by the grids' no-match note. */
export const MATCH_CASE_MESSAGE = "Search and filters are case-sensitive: “edge” does not find “Edge”.";

/**
 * The "Aa" inside a grid's empty search box, shown only while Match Case on Filters
 * is on. That setting makes the SEARCH case-sensitive as well as the filters,
 * which nothing else on screen says, so a lowercase search that finds nothing
 * looks broken. Used by the runtime grid and the Studio preview alike.
 */
export default class FgridMatchCaseIndicator extends LightningElement {
    message = MATCH_CASE_MESSAGE;
}
