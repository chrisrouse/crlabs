import { createElement } from "lwc";
import FgridRowActionList from "c/fgrid_rowActionList";

jest.mock(
    "@salesforce/apex/FlowGridController.getFlows",
    () => {
        // eslint-disable-next-line no-undef
        const { createApexTestWireAdapter } = require("@salesforce/wire-service-jest-util");
        return { default: createApexTestWireAdapter(jest.fn()) };
    },
    { virtual: true }
);

// An emittable wire, so a test can say what the chosen flow's variables are.
jest.mock(
    "@salesforce/apex/FlowGridController.getFlowVariables",
    () => {
        // eslint-disable-next-line no-undef
        const { createApexTestWireAdapter } = require("@salesforce/wire-service-jest-util");
        return { default: createApexTestWireAdapter(jest.fn()) };
    },
    { virtual: true }
);

/** Builds the list, and records every value it publishes. */
function build({ actions, display = "Menu" } = {}) {
    const element = createElement("c-fgrid_row-action-list", { is: FgridRowActionList });
    element.display = display;
    element.value = actions ? JSON.stringify(actions) : undefined;
    const published = [];
    element.addEventListener("propertychange", (event) => {
        published.push(event.detail);
        // Flow Builder hands the saved value back, as the editor would.
        element.value = event.detail.value;
    });
    document.body.appendChild(element);
    return { element, published, last: () => JSON.parse(published.at(-1).value) };
}

const flush = () => Promise.resolve();
const rows = (element) => [...element.shadowRoot.querySelectorAll(".actrow__main")];
const addButton = (element) => element.shadowRoot.querySelector(".actlist__add");
const drawer = (element) => element.shadowRoot.querySelector(".actlist__drawer");
const inputLabeled = (element, label) =>
    [...drawer(element).querySelectorAll("lightning-input, lightning-combobox")].find((input) => input.label === label);

function type(input, value) {
    input.value = value;
    input.dispatchEvent(new CustomEvent("change", { detail: { value } }));
}

afterEach(() => {
    while (document.body.firstChild) {
        document.body.removeChild(document.body.firstChild);
    }
});

describe("the list", () => {
    it("shows each saved action with its type", async () => {
        const { element } = build({
            actions: [{ type: "Flow", label: "Change Owner", flowApiName: "Change_Owner" }, { type: "Remove" }]
        });
        await flush();

        expect(rows(element).map((row) => row.textContent)).toEqual([
            "Change OwnerRun a Flow · Change_Owner",
            "Remove RowRemove Row"
        ]);
    });

    it("adds a Remove action and opens it", async () => {
        const { element, published, last } = build();
        await flush();

        addButton(element).click();
        await flush();

        expect(published).toHaveLength(1);
        expect(published[0].property).toBe("rowActions");
        expect(last()).toEqual([{ type: "Remove", label: "Remove Row", name: "remove_row" }]);
        expect(drawer(element)).not.toBeNull();
    });

    it("allows a second action only in a menu", async () => {
        const one = [{ type: "Remove" }];
        const icon = build({ actions: one, display: "Icon" });
        const menu = build({ actions: one, display: "Menu" });
        await flush();

        expect(addButton(icon.element).disabled).toBe(true);
        expect(addButton(menu.element).disabled).toBe(false);
    });

    it("allows a second action with Icon and Menu, and with Button and Menu", async () => {
        const one = [{ type: "Remove" }];
        const iconMenu = build({ actions: one, display: "IconMenu" });
        const buttonMenu = build({ actions: one, display: "ButtonMenu" });
        await flush();

        expect(addButton(iconMenu.element).disabled).toBe(false);
        expect(addButton(buttonMenu.element).disabled).toBe(false);
        expect(iconMenu.element.validationMessage).toBe("");
    });

    it("says which action is on the row and which are in the menu", async () => {
        const { element } = build({ actions: [{ type: "Remove" }, { type: "Next" }], display: "ButtonMenu" });
        await flush();

        expect(rows(element).map((row) => row.textContent)).toEqual([
            "Remove RowRemove Row · On the row",
            "NextGo to Next Screen · In the menu"
        ]);
    });

    it("deletes an action", async () => {
        const { element, last } = build({ actions: [{ type: "Remove" }, { type: "Next" }] });
        await flush();

        element.shadowRoot.querySelector('lightning-button-icon[data-index="0"]').click();
        await flush();

        expect(last().map((action) => action.type)).toEqual(["Next"]);
    });

    it("moves an action with Alt and an arrow key", async () => {
        const { element, last } = build({ actions: [{ type: "Remove" }, { type: "Next" }] });
        await flush();

        rows(element)[0].dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", altKey: true }));
        await flush();

        expect(last().map((action) => action.type)).toEqual(["Next", "Remove"]);
    });
});

describe("editing an action", () => {
    async function open(actions, display = "Menu") {
        const built = build({ actions, display });
        await flush();
        rows(built.element)[0].click();
        await flush();
        return built;
    }

    it("makes the name from the label until the admin names it", async () => {
        const { element, last } = await open([{ type: "Next" }]);

        type(inputLabeled(element, "Label"), "Close as Lost");
        await flush();
        expect(last()[0].name).toBe("close_as_lost");

        type(inputLabeled(element, "Name"), "lost");
        await flush();
        type(inputLabeled(element, "Label"), "Mark Lost");
        await flush();
        expect(last()[0]).toEqual(expect.objectContaining({ label: "Mark Lost", name: "lost" }));
    });

    it("brings the new type's label, and drops a flow's settings when it stops being a flow", async () => {
        const { element, last } = await open([
            { type: "Flow", flowApiName: "A", flowRecordVariable: "record", flowSavesChanges: true }
        ]);

        type(inputLabeled(element, "Type"), "Next");
        await flush();

        expect(last()).toEqual([{ type: "Next", label: "Next", name: "next" }]);
    });

    it("keeps a label the admin wrote when the type changes", async () => {
        const { element, last } = await open([{ type: "Remove", label: "Drop" }]);

        type(inputLabeled(element, "Type"), "Next");
        await flush();

        expect(last()[0].label).toBe("Drop");
    });

    it("stores what the flow picker reports on the action being edited", async () => {
        const { element, last } = await open([{ type: "Flow" }]);

        const picker = drawer(element).querySelector("c-fgrid_flow-action-config");
        picker.dispatchEvent(
            new CustomEvent("propertychange", { detail: { property: "rowActionFlowApiName", value: "Change_Owner" } })
        );
        picker.dispatchEvent(
            new CustomEvent("propertychange", { detail: { property: "rowActionFlowLaunchMode", value: "Headless" } })
        );
        await flush();

        expect(last()[0]).toEqual(expect.objectContaining({ flowApiName: "Change_Owner", flowLaunchMode: "Headless" }));
    });

    it("hints at the fallback icon for an icon, and at none for a menu", async () => {
        const icon = await open([{ type: "Remove" }], "Icon");
        expect(drawer(icon.element).querySelector("c-fgrid_icon-picker").placeholder).toBe("utility:delete");

        const menu = await open([{ type: "Remove" }], "Menu");
        expect(drawer(menu.element).querySelector("c-fgrid_icon-picker").placeholder).toBe("No icon");

        // A button shows no icon unless one is chosen, so it has no fallback to hint at.
        const button = await open([{ type: "Remove" }], "Button");
        expect(drawer(button.element).querySelector("c-fgrid_icon-picker").placeholder).toBe("No icon");

        const iconMenu = await open([{ type: "Remove" }, { type: "Next" }], "IconMenu");
        expect(drawer(iconMenu.element).querySelector("c-fgrid_icon-picker").placeholder).toBe("utility:delete");
    });
});

describe("validation", () => {
    it("refuses more than one action outside a menu", async () => {
        const { element } = build({ actions: [{ type: "Remove" }, { type: "Next" }], display: "Button" });
        await flush();

        expect(element.validationMessage).toContain("Choose a display with a menu");
        expect(element.reportValidity()).toBe(false);
    });

    it("names the flow action that has no flow, and the one that passes it nothing", async () => {
        const noFlow = build({ actions: [{ type: "Flow", label: "Change Owner" }] });
        const noVariable = build({ actions: [{ type: "Flow", label: "Edit", flowApiName: "A" }] });
        await flush();

        expect(noFlow.element.validationMessage).toBe('Choose a flow for "Change Owner".');
        expect(noVariable.element.validationMessage).toContain('both for "Edit"');
    });

    it("refuses two actions by the same name", async () => {
        const { element } = build({ actions: [{ type: "Remove" }, { type: "Next" }] });
        await flush();
        rows(element)[1].click();
        await flush();

        type(inputLabeled(element, "Name"), "remove_row");
        await flush();

        expect(element.validationMessage).toContain('named "remove_row"');
    });

    it("accepts a complete list", async () => {
        const { element } = build({
            actions: [{ type: "Flow", flowApiName: "A", flowIdVariable: "recordId" }, { type: "Remove" }]
        });
        await flush();

        expect(element.validationMessage).toBe("");
        expect(element.reportValidity()).toBe(true);
    });
});

describe("header actions", () => {
    // eslint-disable-next-line no-undef
    const getFlowVariables = require("@salesforce/apex/FlowGridController.getFlowVariables").default;

    function buildHeader(actions) {
        const element = createElement("c-fgrid_row-action-list", { is: FgridRowActionList });
        element.kind = "header";
        element.label = "Header Actions";
        element.value = actions ? JSON.stringify(actions) : undefined;
        const published = [];
        element.addEventListener("propertychange", (event) => {
            published.push(event.detail);
            element.value = event.detail.value;
        });
        document.body.appendChild(element);
        return { element, published, last: () => JSON.parse(published.at(-1).value) };
    }

    async function openHeader(actions) {
        const built = buildHeader(actions);
        await flush();
        rows(built.element)[0].click();
        await flush();
        return built;
    }

    it("publishes Header Actions, starting from Remove Selected", async () => {
        const { element, published, last } = buildHeader();
        await flush();
        expect(element.shadowRoot.textContent).toContain(
            "No header actions. Add one to act on the selected record(s)."
        );

        addButton(element).click();
        await flush();

        expect(published.at(-1).property).toBe("headerActions");
        const picker = () => drawer(element).querySelector("c-fgrid_flow-action-config");
        expect(picker()).toBeNull();
        expect(last()).toEqual([{ type: "RemoveSelected", label: "Remove Selected", name: "remove_selected" }]);
    });

    it("puts the flow picker in its selection wording, and names the selected records in validation", async () => {
        const { element } = await openHeader([{ type: "Flow", label: "Change Owner", flowApiName: "Mass_Update" }]);

        const picker = drawer(element).querySelector("c-fgrid_flow-action-config");
        expect(picker.forSelection).toBe(true);
        expect(picker.help).toBe("Select an active flow to run for the selected record(s).");
        expect(element.validationMessage).toBe(
            'Enter a Record Input Variable, a Record ID Input Variable, or both for "Change Owner", so its flow knows which records are selected.'
        );
    });

    it("offers only the header types", async () => {
        const { element } = await openHeader([{ type: "Next" }]);

        expect(inputLabeled(element, "Type").options.map((option) => option.value)).toEqual([
            "Flow",
            "Next",
            "RemoveSelected",
            "Export"
        ]);
    });

    it("offers File Format and File Name for Export only", async () => {
        const { element, last } = await openHeader([{ type: "Next" }]);
        expect(inputLabeled(element, "File Format")).toBeUndefined();
        expect(inputLabeled(element, "File Name")).toBeUndefined();

        type(inputLabeled(element, "Type"), "Export");
        await flush();
        const format = inputLabeled(element, "File Format");
        expect(format.options.map((option) => option.value)).toEqual(["Excel", "CSV", "Both"]);
        // Nothing stored yet, which the grid reads as Excel.
        expect(format.value).toBe("Excel");
        expect(inputLabeled(element, "File Name").fieldLevelHelp).toBe(
            "The name the export window starts with, before today's date. Leave blank to use the table's label."
        );
        expect(drawer(element).querySelector("c-fgrid_icon-picker").placeholder).toBe("utility:download");

        type(format, "Both");
        await flush();
        type(inputLabeled(element, "File Name"), "Q4 Accounts");
        await flush();
        expect(last()).toEqual([
            {
                type: "Export",
                label: "Export",
                name: "export",
                exportFormat: "Both",
                exportFileName: "Q4 Accounts"
            }
        ]);
    });

    it("drops the export settings when the type changes", async () => {
        const { element, last } = await openHeader([
            { type: "Export", label: "Save", name: "save", exportFormat: "CSV", exportFileName: "Accounts" }
        ]);

        type(inputLabeled(element, "Type"), "RemoveSelected");
        await flush();

        expect(last()).toEqual([{ type: "RemoveSelected", label: "Save", name: "save" }]);
    });

    it("allows any number of actions, whatever the row display", async () => {
        const { element } = buildHeader([{ type: "Next" }, { type: "RemoveSelected" }]);
        element.display = "Icon";
        await flush();

        expect(addButton(element).disabled).toBe(false);
        expect(element.validationMessage).toBe("");
    });

    it("keeps Requires Selected Rows off once it is unticked", async () => {
        const { element, last } = await openHeader([{ type: "Next" }]);
        const box = inputLabeled(element, "Requires Selected Rows");
        expect(box.checked).toBe(true);

        box.checked = false;
        box.dispatchEvent(new CustomEvent("change"));
        await flush();

        expect(last()[0].requiresSelection).toBe(false);
    });

    it("stores whether each variable takes a collection, and says what that means", async () => {
        const { element, last } = await openHeader([
            { type: "Flow", flowApiName: "Mass_Update", flowRecordVariable: "records", flowIdVariable: "recordId" }
        ]);

        getFlowVariables.emit([
            { apiName: "records", isInput: true, isCollection: true, dataType: "SObject" },
            { apiName: "recordId", isInput: true, isCollection: false, dataType: "String" }
        ]);
        await flush();

        expect(last()[0]).toEqual(expect.objectContaining({ flowRecordIsCollection: true }));
        expect(last()[0].flowIdIsCollection).toBeUndefined();
        const notes = [...drawer(element).querySelectorAll(".actlist__kind")].map((note) => note.textContent);
        expect(notes).toEqual([
            "records: Takes a collection, so it gets every selected record.",
            "recordId: Takes one record, so this button works only when one record is selected."
        ]);
    });
});
