import { createElement } from "lwc";
import FgridFilterEditor from "c/fgrid_filterEditor";
import { FILTER_KIND } from "c/fgrid_gridModel";

const NOTE = "Filters are case-sensitive.";

function noteShown(kind, matchCase = true) {
    const element = createElement("c-fgrid-filter-editor", { is: FgridFilterEditor });
    element.column = { path: "Field", label: "Field", kind, options: [] };
    element.matchCase = matchCase;
    // Set after the column, as the grid does: the draft is built from both.
    element.filter = null;
    document.body.appendChild(element);
    const shown = [...element.shadowRoot.querySelectorAll("p")].some((p) => p.textContent.trim() === NOTE);
    document.body.removeChild(element);
    return shown;
}

describe("c-fgrid-filter-editor", () => {
    it("says filters are case-sensitive only on a text filter, where Match Case applies", () => {
        expect(noteShown(FILTER_KIND.TEXT)).toBe(true);
        expect(noteShown(FILTER_KIND.DATE)).toBe(false);
        expect(noteShown(FILTER_KIND.NUMBER)).toBe(false);
        expect(noteShown(FILTER_KIND.PICKLIST)).toBe(false);
        expect(noteShown(FILTER_KIND.BOOLEAN)).toBe(false);
        expect(noteShown(FILTER_KIND.TEXT, false)).toBe(false);
    });
});
