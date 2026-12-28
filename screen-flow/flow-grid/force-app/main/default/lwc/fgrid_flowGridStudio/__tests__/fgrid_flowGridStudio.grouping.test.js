import { createElement } from "lwc";
import FgridFlowGridStudio from "c/fgrid_flowGridStudio";
import { SECTIONS } from "c/fgrid_propertySchema";
import getPreviewRecords from "@salesforce/apex/FlowGridController.getPreviewRecords";
import getFiscalYearInfo from "@salesforce/apex/FlowGridController.getFiscalYearInfo";
import getGridMetadata from "@salesforce/apex/FlowGridController.getGridMetadata";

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

describe("Studio grouping options", () => {
    const INDUSTRIES = [
        { label: "Banking", value: "Banking" },
        { label: "Energy", value: "Energy" }
    ];

    beforeEach(() => {
        getPreviewRecords.mockImplementation(() =>
            Promise.resolve([...RECORDS, { Id: "001D", Name: "Hooli", Industry: null, AnnualRevenue: 40 }])
        );
        getFiscalYearInfo.mockImplementation(() => Promise.resolve(null));
    });

    afterEach(() => {
        getGridMetadata.mockImplementation(() => Promise.resolve({ objectInfo: {}, columns: [] }));
        while (document.body.firstChild) {
            document.body.removeChild(document.body.firstChild);
        }
    });

    const groupLabels = (element) =>
        datatable(element)
            .data.filter((row) => row.fgridRowKind === "group")
            .map((row) => row.fgridGroupLabel);

    it("orders the preview's groups as Group Order says", async () => {
        const element = build({ groupByField: "Industry", groupOrder: "Descending" });
        await flushPromises();
        expect(groupLabels(element)).toEqual(["Energy (2)", "Banking (1)", "- (1)"]);
    });

    it("hides the preview's blank group", async () => {
        const element = build({ groupByField: "Industry", showBlankGroup: false });
        await flushPromises();
        expect(groupLabels(element)).toEqual(["Banking (1)", "Energy (2)"]);
        expect(datatable(element).data.map((row) => row.Name)).not.toContain("Hooli");
    });

    it("draws the preview's headers without counts or a chevron, all expanded, when those are off", async () => {
        const element = build({
            groupByField: "Industry",
            showGroupCounts: false,
            allowGroupCollapse: false,
            groupsStartCollapsed: true
        });
        await flushPromises();
        expect(groupLabels(element)).toEqual(["Banking", "Energy", "-"]);
        expect(datatable(element).data.map((row) => row.Name)).toContain("Acme");
        expect(datatable(element).columns[0].typeAttributes.collapsible).toBe(false);
    });

    it("passes picklist values to the property controls", async () => {
        getGridMetadata.mockImplementation(() =>
            Promise.resolve({
                objectInfo: { apiName: "Account" },
                columns: [
                    {
                        fieldPath: "Industry",
                        label: "Industry",
                        dataType: "picklist",
                        displayType: "PICKLIST",
                        isAccessible: true,
                        picklistOptions: INDUSTRIES
                    }
                ]
            })
        );
        const element = build();
        await flushPromises();

        const controls = element.shadowRoot.querySelector("c-fgrid_property-controls");
        const industry = controls.context.groupableColumns.find((option) => option.value === "Industry");
        expect(industry).toMatchObject({ isPicklist: true, isLookup: false, picklistOptions: INDUSTRIES });
    });
});
