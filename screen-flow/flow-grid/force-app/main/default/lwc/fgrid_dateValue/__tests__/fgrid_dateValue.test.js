import { createElement } from "lwc";
import FgridDateValue from "c/fgrid_dateValue";

function build(value = "") {
    const element = createElement("c-fgrid_date-value", { is: FgridDateValue });
    element.value = value;
    document.body.appendChild(element);
    const emitted = [];
    element.addEventListener("change", (event) => emitted.push(event.detail.value));
    return { element, emitted };
}

const choice = (element) => element.shadowRoot.querySelector("lightning-combobox");
const detail = (element) => element.shadowRoot.querySelector(".date-value__detail");

function pick(element, value) {
    choice(element).dispatchEvent(new CustomEvent("change", { detail: { value } }));
}

function type(input, value) {
    input.value = value;
    input.dispatchEvent(new CustomEvent("change"));
}

afterEach(() => {
    while (document.body.firstChild) {
        document.body.removeChild(document.body.firstChild);
    }
});

describe("c-fgrid_date-value", () => {
    it("disables both controls when disabled", async () => {
        const { element } = build("2026-11-11");
        element.disabled = true;
        await Promise.resolve();
        expect(choice(element).disabled).toBe(true);
        expect(detail(element).disabled).toBe(true);
    });

    it("starts on a specific date, with a date box", async () => {
        const { element, emitted } = build("2026-11-11");
        await Promise.resolve();
        expect(choice(element).value).toBe("SPECIFIC");
        expect(detail(element).type).toBe("date");
        expect(detail(element).value).toBe("2026-11-11");

        type(detail(element), "2026-12-01");
        expect(emitted).toEqual(["2026-12-01"]);
    });

    it("emits a relative date as its SOQL literal, with no second box", async () => {
        const { element, emitted } = build();
        pick(element, "THIS_QUARTER");
        await Promise.resolve();
        expect(emitted).toEqual(["THIS_QUARTER"]);
        expect(detail(element)).toBeNull();
    });

    it("asks for the number of days, and emits nothing usable until it is a whole number", async () => {
        const { element, emitted } = build();
        pick(element, "LAST_N_DAYS");
        await Promise.resolve();
        expect(detail(element).type).toBe("number");
        expect(emitted).toEqual([""]);

        // The parent stores "" meanwhile and passes it back; the choice must survive.
        element.value = "";
        await Promise.resolve();
        expect(choice(element).value).toBe("LAST_N_DAYS");

        type(detail(element), "2.5");
        type(detail(element), "90");
        expect(emitted).toEqual(["", "", "LAST_N_DAYS:90"]);
    });

    it("shows a stored relative date with its number", async () => {
        const { element } = build("N_DAYS_AGO:3");
        await Promise.resolve();
        expect(choice(element).value).toBe("N_DAYS_AGO");
        expect(detail(element).value).toBe(3);
    });

    it("keeps the inner controls' own change events inside", async () => {
        const { element, emitted } = build("2026-11-11");
        const heard = [];
        document.body.addEventListener("change", (event) => heard.push(event.detail?.value));
        await Promise.resolve();
        const inner = new CustomEvent("change", { bubbles: true, composed: true });
        detail(element).value = "2026-12-24";
        detail(element).dispatchEvent(inner);
        expect(emitted).toEqual(["2026-12-24"]);
        expect(heard).toEqual([]);
    });
});
