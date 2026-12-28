import { createElement } from "lwc";
import FgridCustomDatatable from "c/fgrid_customDatatable";

function mount() {
    const element = createElement("c-fgrid_custom-datatable", { is: FgridCustomDatatable });
    element.keyField = "Id";
    document.body.appendChild(element);
    return element;
}

afterEach(() => {
    while (document.body.firstChild) {
        document.body.removeChild(document.body.firstChild);
    }
});

describe("grouped rows in the datatable", () => {
    it("never opens an editor on a header or total row", () => {
        const element = mount();
        const reached = jest.fn();
        element.shadowRoot.addEventListener("privateeditcell", reached);

        ["__fgridGroup__:Prospecting", "__fgridTotal__"].forEach((rowKeyValue) => {
            element.shadowRoot.dispatchEvent(
                new CustomEvent("privateeditcell", { detail: { rowKeyValue, colKeyValue: "Name__0-text-0" } })
            );
        });
        expect(reached).not.toHaveBeenCalled();

        element.shadowRoot.dispatchEvent(
            new CustomEvent("privateeditcell", { detail: { rowKeyValue: "001A", colKeyValue: "Name__0-text-0" } })
        );
        expect(reached).toHaveBeenCalledTimes(1);
    });

    it("passes a chevron click on as grouptoggle", () => {
        const element = mount();
        const toggled = jest.fn();
        element.addEventListener("grouptoggle", toggled);

        element.shadowRoot.dispatchEvent(
            new CustomEvent("fgridgrouptoggle", { detail: { groupKey: "Prospecting" }, bubbles: true, composed: true })
        );

        expect(toggled).toHaveBeenCalledTimes(1);
        expect(toggled.mock.calls[0][0].detail).toEqual({ groupKey: "Prospecting" });
    });
});
