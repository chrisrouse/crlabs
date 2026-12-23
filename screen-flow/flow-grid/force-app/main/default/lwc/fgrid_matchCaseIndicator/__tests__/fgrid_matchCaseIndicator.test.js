import { createElement } from "lwc";
import FgridMatchCaseIndicator, { MATCH_CASE_MESSAGE } from "c/fgrid_matchCaseIndicator";

describe("c-fgrid-match-case-indicator", () => {
    afterEach(() => {
        while (document.body.firstChild) {
            document.body.removeChild(document.body.firstChild);
        }
    });

    it("is a focusable Aa described by its tooltip", () => {
        const element = createElement("c-fgrid-match-case-indicator", { is: FgridMatchCaseIndicator });
        document.body.appendChild(element);

        const badge = element.shadowRoot.querySelector(".badge");
        const tip = element.shadowRoot.querySelector("[role='tooltip']");
        expect(badge.textContent).toBe("Aa");
        expect(badge.getAttribute("tabindex")).toBe("0");
        expect(badge.getAttribute("aria-label")).toBe("Match case is on");
        expect(badge.getAttribute("aria-describedby")).toBe(tip.id);
        expect(tip.textContent).toBe(MATCH_CASE_MESSAGE);
    });
});
