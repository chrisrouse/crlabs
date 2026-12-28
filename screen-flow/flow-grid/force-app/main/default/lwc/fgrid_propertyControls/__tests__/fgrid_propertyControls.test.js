import { createElement } from "lwc";
import FgridPropertyControls from "c/fgrid_propertyControls";
import { SECTIONS } from "c/fgrid_propertySchema";

const COLUMNS_SECTION = SECTIONS.find((section) => section.name === "columns");

const CONTEXT = {
    recordLookups: [
        { name: "Get_All", object: "Account", storeOutputAutomatically: true },
        { name: "Get_Some", object: "Account", queriedFields: ["Id", "Name", "AccountNumber"] }
    ]
};

function build(records) {
    const element = createElement("c-fgrid-property-controls", { is: FgridPropertyControls });
    element.section = COLUMNS_SECTION;
    element.values = { records, columnFields: '["Name"]', objectApiName: "Account" };
    element.objectApiName = "Account";
    element.builderContext = CONTEXT;
    document.body.appendChild(element);
    return element;
}

const picker = (element) => element.shadowRoot.querySelector("c-flow-config-field-picker");

afterEach(() => {
    while (document.body.firstChild) {
        document.body.removeChild(document.body.firstChild);
    }
});

describe("the Columns picker offers only what the records carry", () => {
    it("limits a Get Records with chosen fields to those fields, with no relationships", async () => {
        const element = build("{!Get_Some}");
        await Promise.resolve();
        expect(JSON.parse(picker(element).availableFields)).toEqual(["Id", "Name", "AccountNumber"]);
        expect(picker(element).maxRelationshipDepth).toBe(0);
    });

    it("offers every field of a Get Records that stores all, but still no relationships", async () => {
        // A Get Records never returns parent fields, even with all fields stored.
        const element = build("{!Get_All}");
        await Promise.resolve();
        expect(picker(element).availableFields).toBe("");
        expect(picker(element).maxRelationshipDepth).toBe(0);
    });

    it("leaves a source it cannot trace unrestricted", async () => {
        const element = build("{!fromApex}");
        await Promise.resolve();
        expect(picker(element).availableFields).toBe("");
        expect(picker(element).maxRelationshipDepth).toBe(5);
    });
});

describe("the Grouping and Totals section reads its context", () => {
    const GROUPING_SECTION = SECTIONS.find((section) => section.name === "grouping");

    function buildGrouping(values, context) {
        const element = createElement("c-fgrid-property-controls", { is: FgridPropertyControls });
        element.section = GROUPING_SECTION;
        element.values = values;
        element.context = context;
        document.body.appendChild(element);
        return element;
    }

    const combobox = (element, property) =>
        element.shadowRoot.querySelector(`lightning-combobox[data-property="${property}"]`);

    it("offers the context's groupable columns under Group By", async () => {
        const element = buildGrouping(
            {},
            { groupableColumns: [{ label: "Industry", value: "Industry", isDate: false }], fiscalAvailable: false }
        );
        await Promise.resolve();
        expect(combobox(element, "groupByField").options.map((option) => option.value)).toEqual(["", "Industry"]);
    });

    it("shows Group Dates By only when the Group By column is a date", async () => {
        const element = buildGrouping(
            { groupByField: "CloseDate" },
            { groupableColumns: [{ label: "Close Date", value: "CloseDate", isDate: true }], fiscalAvailable: false }
        );
        await Promise.resolve();
        expect(combobox(element, "groupDatesBy")).not.toBeNull();
    });

    describe("Custom Group Order", () => {
        const STAGE_CONTEXT = {
            groupableColumns: [
                {
                    label: "Stage",
                    value: "StageName",
                    isPicklist: true,
                    picklistOptions: [
                        { label: "A", value: "A" },
                        { label: "B", value: "B" },
                        { label: "C", value: "C" }
                    ]
                }
            ]
        };
        const listbox = (element) =>
            element.shadowRoot.querySelector('lightning-dual-listbox[data-property="groupCustomOrder"]');

        it("starts with every value shown, in picklist order", async () => {
            const element = buildGrouping({ groupByField: "StageName", groupOrder: "Custom" }, STAGE_CONTEXT);
            await Promise.resolve();
            expect(listbox(element)).toMatchObject({
                value: ["A", "B", "C"],
                sourceLabel: "Hidden",
                selectedLabel: "Shown, in Order"
            });
        });

        it("saves a custom order as JSON", async () => {
            const element = buildGrouping({ groupByField: "StageName", groupOrder: "Custom" }, STAGE_CONTEXT);
            const changes = [];
            element.addEventListener("propertychange", (event) => changes.push(event.detail));
            await Promise.resolve();
            listbox(element).dispatchEvent(new CustomEvent("change", { detail: { value: ["C", "A"] } }));
            expect(changes).toEqual([
                { property: "groupCustomOrder", value: '["C","A"]', dataType: "String", resource: null }
            ]);
        });

        it("requires at least one shown value, and never saves an empty list", async () => {
            const element = buildGrouping({ groupByField: "StageName", groupOrder: "Custom" }, STAGE_CONTEXT);
            const changes = [];
            element.addEventListener("propertychange", (event) => changes.push(event.detail));
            await Promise.resolve();
            expect(listbox(element)).toMatchObject({
                required: true,
                min: "1",
                messageWhenValueMissing: "Show at least one value."
            });
            listbox(element).dispatchEvent(new CustomEvent("change", { detail: { value: [] } }));
            expect(changes).toEqual([]);
        });
    });
});
