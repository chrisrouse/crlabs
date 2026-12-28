import { createElement } from "lwc";
import FgridColorPicker from "c/fgrid_colorPicker";

function mount(props = {}) {
    const element = createElement("c-fgrid-color-picker", { is: FgridColorPicker });
    Object.assign(element, { label: "Color", ...props });
    document.body.appendChild(element);
    return element;
}

const flush = () => Promise.resolve();
const $ = (element, selector) => element.shadowRoot.querySelector(selector);

async function openPicker(element) {
    $(element, ".slds-color-picker__summary-button").click();
    await flush();
}

function listen(element) {
    const values = [];
    element.addEventListener("colorchange", (event) => values.push(event.detail.value));
    return values;
}

function change(input, value) {
    input.value = value;
    input.dispatchEvent(new CustomEvent("change"));
}

describe("c-fgrid_color-picker", () => {
    afterEach(() => {
        while (document.body.firstChild) {
            document.body.removeChild(document.body.firstChild);
        }
    });

    it("shows the swatch button and hex field, and no popover until asked", () => {
        const element = mount({ value: "#BA0517" });
        expect($(element, ".slds-color-picker__summary-button")).not.toBeNull();
        expect($(element, ".slds-color-picker__summary-input input").value).toBe("#ba0517");
        expect($(element, "section")).toBeNull();
    });

    it("shows an empty, struck-through swatch and a None placeholder when no color is set", () => {
        const empty = mount();
        const swatch = $(empty, ".slds-color-picker__summary-button .slds-swatch");
        expect(swatch.className).toContain("fgridColorPicker__swatch_none");
        expect(swatch.getAttribute("style")).toBeFalsy();
        expect($(empty, ".slds-color-picker__summary-input input").placeholder).toBe("None");

        const set = mount({ value: "#3cba4c" });
        const chosen = $(set, ".slds-color-picker__summary-button .slds-swatch");
        expect(chosen.className).not.toContain("fgridColorPicker__swatch_none");
        expect(chosen.getAttribute("style")).toContain("#3cba4c");
    });

    const panel = (element) => $(element, "c-cr-color-picker");
    const pick = (element, value) =>
        panel(element).dispatchEvent(new CustomEvent("colorchange", { detail: { value } }));

    it("opens the shared picker, solid colors only, on the current color", async () => {
        const element = mount({ value: "#BA0517" });
        await openPicker(element);

        expect($(element, "section.slds-color-picker__selector")).not.toBeNull();
        expect(panel(element)).not.toBeNull();
        expect(panel(element).hideOpacity).toBe(true);
        expect(panel(element).value).toBe("#ba0517");
        expect(panel(element).label).toBe("Color");
    });

    it("starts the shared picker on the fallback blue when nothing is set", async () => {
        const element = mount();
        await openPicker(element);
        expect(panel(element).value).toBe("#5679c0");
    });

    it("commits the picked color on Done, and not before", async () => {
        const element = mount();
        const values = listen(element);
        await openPicker(element);

        pick(element, "#0B5CAB");
        await flush();
        expect(values).toEqual([]);
        expect(panel(element).value).toBe("#0b5cab");

        $(element, ".slds-button_brand").click();
        await flush();
        expect(values).toEqual(["#0b5cab"]);
        expect($(element, "section")).toBeNull();
        expect($(element, ".slds-color-picker__summary-input input").value).toBe("#0b5cab");
    });

    it("does not let the shared picker's own event escape as a committed color", async () => {
        const element = mount();
        const values = listen(element);
        await openPicker(element);

        panel(element).dispatchEvent(
            new CustomEvent("colorchange", { detail: { value: "#0b5cab" }, bubbles: true, composed: true })
        );
        await flush();

        expect(values).toEqual([]);
    });

    it("discards the choice on Cancel and on Escape", async () => {
        const element = mount({ value: "#ba0517" });
        const values = listen(element);

        await openPicker(element);
        pick(element, "#fff099");
        $(element, ".slds-button_neutral").click();
        await flush();
        expect($(element, "section")).toBeNull();

        await openPicker(element);
        expect(panel(element).value).toBe("#ba0517");
        pick(element, "#fff099");
        $(element, "section").dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
        await flush();
        expect($(element, "section")).toBeNull();
        expect(values).toEqual([]);
    });

    it("takes a hex typed into the summary field, and flags a bad one", async () => {
        const element = mount();
        const values = listen(element);
        const input = $(element, ".slds-color-picker__summary-input input");

        change(input, "not a color");
        await flush();
        expect($(element, ".slds-color-picker__summary").classList).toContain("slds-has-error");
        expect(values).toEqual([]);

        change(input, "#AD1071");
        await flush();
        expect(values).toEqual(["#ad1071"]);
        expect($(element, ".slds-color-picker__summary").classList).not.toContain("slds-has-error");
    });

    it("clears to None when the hex is deleted", async () => {
        const element = mount({ value: "#ad1071" });
        const values = listen(element);

        change($(element, ".slds-color-picker__summary-input input"), "");
        await flush();

        expect(values).toEqual([""]);
        expect($(element, ".slds-color-picker__summary").classList).not.toContain("slds-has-error");
        expect($(element, ".slds-color-picker__summary-button .slds-swatch").className).toContain(
            "fgridColorPicker__swatch_none"
        );
    });

    it("refuses an empty hex when a color is required, as on a rule", async () => {
        const element = mount({ value: "#ad1071", required: true });
        const values = listen(element);
        expect($(element, ".slds-required")).not.toBeNull();

        change($(element, ".slds-color-picker__summary-input input"), "  ");
        await flush();

        expect(values).toEqual([]);
        expect($(element, ".slds-color-picker__summary").classList).toContain("slds-has-error");
        expect($(element, ".slds-color-picker__summary-button .slds-swatch").getAttribute("style")).toContain(
            "#ad1071"
        );
    });

    it("stays open for a press inside it", async () => {
        // The org regression: every press inside was read as outside, so
        // choosing a tab closed the popover.
        const element = mount();
        await openPicker(element);
        panel(element).dispatchEvent(new CustomEvent("pointerdown", { bubbles: true, composed: true }));
        await flush();
        expect($(element, "section")).not.toBeNull();
    });

    it("opens in the page flow, not floating, and stays open until Done or Cancel", async () => {
        // Inline by decision: a fixed popover drifted off its button inside
        // the Studio modal. So a press elsewhere does not dismiss it either.
        const element = mount();
        await openPicker(element);
        const section = $(element, "section");
        expect(section.classList).toContain("fgridColorPicker__inline");
        expect(section.getAttribute("style")).toBeNull();

        document.body.dispatchEvent(new CustomEvent("pointerdown", { bubbles: true, composed: true }));
        await flush();
        expect($(element, "section")).not.toBeNull();

        // The swatch button toggles it closed again.
        $(element, ".slds-color-picker__summary-button").click();
        await flush();
        expect($(element, "section")).toBeNull();
    });
});
