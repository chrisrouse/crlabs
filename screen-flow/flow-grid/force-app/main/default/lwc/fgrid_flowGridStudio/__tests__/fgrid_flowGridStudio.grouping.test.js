import { createElement } from "lwc";
import FgridFlowGridStudio from "c/fgrid_flowGridStudio";
import { SECTIONS } from "c/fgrid_propertySchema";
import getPreviewRecords from "@salesforce/apex/FlowGridController.getPreviewRecords";
import getFiscalYearInfo from "@salesforce/apex/FlowGridController.getFiscalYearInfo";

jest.mock(
    "@salesforce/apex/FlowGridController.getGridMetadata",
    () => ({ default: jest.fn(() => Promise.resolve({ objectInfo: {}, columns: [] })) }),
    { virtual: true }
);
jest.mock(
    "@salesforce/apex/FlowGridController.getPreviewRecords",
    () => ({ default: jest.fn(() => Promise.resolve([])) }),
    { virtual: true }
);
jest.mock(
    "@salesforce/apex/FlowGridController.getFiscalYearInfo",
    () => ({ default: jest.fn(() => Promise.resolve(null)) }),
    { virtual: true }
);

const RECORDS = [
    { Id: "001A", Name: "Acme", Industry: "Energy", AnnualRevenue: 10 },
    { Id: "001B", Name: "Globex", Industry: "Banking", AnnualRevenue: 20 },
    { Id: "001C", Name: "Initech", Industry: "Energy", AnnualRevenue: 30 }
];

function flushPromises() {
    return new Promise((resolve) => setTimeout(resolve, 0));
}

function build(values = {}) {
    const element = createElement("c-fgrid_flow-grid-studio", { is: FgridFlowGridStudio });
    element.sections = SECTIONS;
    element.builderContext = { recordLookups: [{ name: "Get_Accounts", label: "Get Accounts" }] };
    element.values = {
        columnFields: '["Name","Industry","AnnualRevenue"]',
        columnConfig: null,
        keyField: "Id",
        records: "{!Get_Accounts}",
        ...values
    };
    element.objectApiName = "Account";
    document.body.appendChild(element);
    return element;
}

function datatable(element) {
    return element.shadowRoot.querySelector(".preview lightning-datatable, .preview c-fgrid_custom-datatable");
}

describe("Studio grouping", () => {
    beforeEach(() => {
        getPreviewRecords.mockImplementation(() => Promise.resolve(RECORDS));
        getFiscalYearInfo.mockImplementation(() => Promise.resolve(null));
    });

    afterEach(() => {
        while (document.body.firstChild) {
            document.body.removeChild(document.body.firstChild);
        }
    });

    it("shows a header row over each group in the preview, and a grand total", async () => {
        const element = build({ groupByField: "Industry" });
        await flushPromises();

        const kinds = datatable(element).data.map((row) => row.fgridRowKind || row.Name);
        expect(kinds).toEqual(["group", "Globex", "group", "Acme", "Initech", "total"]);
        // Header and total rows are not records, so their checkboxes are disabled.
        const synthetic = datatable(element)
            .data.filter((row) => row.fgridRowKind)
            .map((row) => row.Id);
        expect(datatable(element).disabledRows).toEqual(synthetic);
        // The chevron and the group's label sit in their own leading column.
        expect(datatable(element).columns[0].columnKey).toBe("fgridGroup");
    });

    it("leaves out the grand total when Show Grand Total is off", async () => {
        const element = build({ groupByField: "Industry", showGrandTotal: false });
        await flushPromises();

        expect(datatable(element).data.map((row) => row.fgridRowKind || row.Name)).toEqual([
            "group",
            "Globex",
            "group",
            "Acme",
            "Initech"
        ]);
    });

    it("leaves the preview ungrouped when Group By is empty", async () => {
        const element = build();
        await flushPromises();

        expect(datatable(element).data.map((row) => row.Name)).toEqual(["Acme", "Globex", "Initech"]);
    });

    it("collapses the preview's groups when Start Groups Collapsed is on", async () => {
        const element = build({ groupByField: "Industry", groupsStartCollapsed: true });
        await flushPromises();

        expect(datatable(element).data.map((row) => row.fgridRowKind)).toEqual(["group", "group", "total"]);
    });

    it("offers the grid's groupable columns to the property controls", async () => {
        const element = build();
        await flushPromises();

        const controls = element.shadowRoot.querySelector("c-fgrid_property-controls");
        const values = controls.context.groupableColumns.map((option) => option.value);
        expect(values).toEqual(expect.arrayContaining(["Name", "Industry"]));
        expect(controls.context.fiscalAvailable).toBe(false);
    });

    it("tells the property controls when the org's fiscal year is available", async () => {
        getFiscalYearInfo.mockImplementation(() => Promise.resolve({ startMonth: 2, nameByStartYear: false }));
        const element = build();
        await flushPromises();

        const controls = element.shadowRoot.querySelector("c-fgrid_property-controls");
        expect(controls.context.fiscalAvailable).toBe(true);
    });
});
