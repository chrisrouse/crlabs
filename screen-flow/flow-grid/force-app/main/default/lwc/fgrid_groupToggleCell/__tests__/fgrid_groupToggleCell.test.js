import { createElement } from "lwc";
import FgridGroupToggleCell from "c/fgrid_groupToggleCell";

function mount(props) {
    const element = createElement("c-fgrid_group-toggle-cell", { is: FgridGroupToggleCell });
    Object.assign(element, props);
    document.body.appendChild(element);
    return element;
}

afterEach(() => {
    while (document.body.firstChild) {
        document.body.removeChild(document.body.firstChild);
    }
});

describe("c-fgrid_group-toggle-cell", () => {
    it("shows an expanded group's chevron and label", () => {
        const element = mount({
            rowKind: "group",
            label: "Prospecting (2)",
            groupName: "Prospecting",
            collapsed: false
        });
        const button = element.shadowRoot.querySelector("lightning-button-icon");
        expect(button.iconName).toBe("utility:chevrondown");
        expect(button.alternativeText).toBe("Collapse Prospecting");
        expect(button.ariaExpanded).toBe("true");
        expect(element.shadowRoot.textContent).toContain("Prospecting (2)");
    });

    it("offers to expand a collapsed group", () => {
        const element = mount({
            rowKind: "group",
            label: "Prospecting (2)",
            groupName: "Prospecting",
            collapsed: true
        });
        const button = element.shadowRoot.querySelector("lightning-button-icon");
        expect(button.iconName).toBe("utility:chevronright");
        expect(button.alternativeText).toBe("Expand Prospecting");
        expect(button.ariaExpanded).toBe("false");
    });

    it("reports a click with the group's key, across the datatable's shadow", () => {
        const element = mount({ rowKind: "group", label: "A (1)", groupName: "A", groupKey: "a", collapsed: false });
        const heard = jest.fn();
        document.body.addEventListener("fgridgrouptoggle", heard);
        element.shadowRoot.querySelector("lightning-button-icon").click();
        document.body.removeEventListener("fgridgrouptoggle", heard);

        expect(heard).toHaveBeenCalledTimes(1);
        const event = heard.mock.calls[0][0];
        expect(event.detail).toEqual({ groupKey: "a" });
        expect(event.composed).toBe(true);
    });

    it("shows the grand total's label with no button", () => {
        const element = mount({ rowKind: "total", label: "Grand Total (7)" });
        expect(element.shadowRoot.querySelector("lightning-button-icon")).toBeNull();
        expect(element.shadowRoot.textContent).toContain("Grand Total (7)");
    });

    it("shows nothing on a record row", () => {
        const element = mount({ rowKind: undefined, label: undefined });
        expect(element.shadowRoot.textContent.trim()).toBe("");
        expect(element.shadowRoot.querySelector("lightning-button-icon")).toBeNull();
    });
});
