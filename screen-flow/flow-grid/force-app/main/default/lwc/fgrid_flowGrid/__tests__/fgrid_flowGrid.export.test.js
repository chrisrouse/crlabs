import { createElement } from "lwc";
import Toast from "lightning/toast";
import FgridFlowGrid from "c/fgrid_flowGrid";
import { exportFile } from "c/fgrid_export";
import FgridExportModal from "c/fgrid_exportModal";
import { GROUP_ROW_PREFIX, TOTAL_ROW_KEY } from "c/fgrid_grouping";

jest.mock("c/fgrid_export", () => ({
    exportFile: jest.fn(),
    defaultFileName: (name) => `${name} TODAY`
}));
jest.mock(
    "@salesforce/apex/FlowGridController.getGridMetadata",
    () => {
        // eslint-disable-next-line no-undef
        const { createApexTestWireAdapter } = require("@salesforce/wire-service-jest-util");
        return { default: createApexTestWireAdapter(jest.fn()) };
    },
    { virtual: true }
);

const hdr = (key) => `${GROUP_ROW_PREFIX}${encodeURIComponent(key)}`;

/** Accounts 0..n-1; even ones Retail, odd ones Energy; Amount is 10 x index. */
function records(count) {
    return Array.from({ length: count }, (_, i) => ({
        Id: `001x${String(i).padStart(12, "0")}`,
        Name: `Account ${i}`,
        Industry: i % 2 ? "Energy" : "Retail",
        Amount: i * 10
    }));
}
const id = (i) => records(i + 1)[i].Id;
const ungroupedRecord = { Id: "001xblank000001", Name: "Account blank", Industry: null, Amount: 1000 };

/** A grid with one Export action, ungrouped unless `props` say otherwise. */
function build({ action = {}, ...props } = {}) {
    const element = createElement("c-fgrid_flow-grid", { is: FgridFlowGrid });
    element.objectApiName = "Account";
    element.columnFields = '["Name","Industry","Amount"]';
    element.records = records(5);
    element.selectionMode = "Multiple";
    element.showSearchBar = true;
    element.headerActions = JSON.stringify([{ type: "Export", ...action }]);
    Object.assign(element, props);
    document.body.appendChild(element);
    return element;
}

const GROUPED = {
    groupByField: "Industry",
    columnConfig: JSON.stringify({ Amount: { type: "currency", total: "Sum" } })
};

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const table = (element) => element.shadowRoot.querySelector("c-fgrid_custom-datatable");
const button = (element) => element.shadowRoot.querySelector("lightning-button.grid__header-action");
const sent = () => exportFile.mock.calls.at(-1)[0];
/** What the Export dialog was opened with. */
const asked = () => FgridExportModal.open.mock.calls.at(-1)[0];
const sentKeys = () => sent().rows.map((row) => row.Id);

async function tick(element, ids) {
    const selectedRows = table(element).data.filter((row) => ids.includes(row.Id));
    table(element).dispatchEvent(new CustomEvent("rowselection", { detail: { selectedRows } }));
    await settle();
}

async function search(element, term) {
    const input = element.shadowRoot.querySelector(".grid__search lightning-input");
    input.value = term;
    input.dispatchEvent(new CustomEvent("change"));
    await settle();
}

async function filterIndustry(element, value) {
    const columnDefinition = table(element).columns.find((column) => column.fgridField === "Industry");
    table(element).dispatchEvent(
        new CustomEvent("headeraction", { detail: { action: { name: "fgridFilter" }, columnDefinition } })
    );
    await settle();
    element.shadowRoot.querySelector("c-fgrid_filter-editor").dispatchEvent(
        new CustomEvent("filtersave", {
            detail: { path: "Industry", filter: { kind: "text", operator: "equals", value } }
        })
    );
    await settle();
}

async function sortByName(element, sortDirection) {
    const { fieldName, columnKey } = table(element).columns.find((column) => column.fgridField === "Name");
    table(element).dispatchEvent(new CustomEvent("sort", { detail: { fieldName, columnKey, sortDirection } }));
    await settle();
}

async function choose(menu, value) {
    menu.dispatchEvent(new CustomEvent("select", { detail: { value } }));
    await settle();
}

/** Exports with the dialog's starting choices, or those in `picked`. Null cancels. */
async function exportNow(element, picked = {}) {
    FgridExportModal.open = jest.fn(async ({ selectedCount, formats, fileName }) => {
        return picked && { rows: selectedCount ? "Selected" : "All", format: formats[0], fileName, ...picked };
    });
    button(element).click();
    await settle();
}

function toasts() {
    const seen = [];
    Toast.show = jest.fn((config) => seen.push(config));
    return seen;
}

beforeEach(() => {
    exportFile.mockReset();
    exportFile.mockResolvedValue({ truncated: false });
});

afterEach(() => {
    while (document.body.firstChild) {
        document.body.removeChild(document.body.firstChild);
    }
});

describe("which rows export", () => {
    it("exports every matched row across pages", async () => {
        const element = build({ rowLoading: "Paginate", recordsPerPage: 2, tableLabel: "Key Accounts" });
        await sortByName(element, "desc");
        await search(element, "Account");
        expect(table(element).data).toHaveLength(2);
        await exportNow(element);

        expect(sentKeys()).toEqual([id(4), id(3), id(2), id(1), id(0)]);
        expect(sent()).toMatchObject({
            host: expect.anything(),
            format: "Excel",
            name: "Key Accounts TODAY",
            sheetName: "Key Accounts",
            offersCsv: false,
            timeZone: expect.any(String)
        });
        expect(sent().columns).toEqual(table(element).columns);
        expect(element.outputClickedActionName).toBe("export");
    });

    it("exports only what the search and filters leave", async () => {
        const element = build();
        await search(element, "Account 3");
        await exportNow(element);
        expect(sentKeys()).toEqual([id(3)]);
    });

    it("exports every row when the user picks All, whatever is ticked", async () => {
        const element = build();
        await tick(element, [id(1)]);
        await exportNow(element, { rows: "All" });
        expect(asked()).toMatchObject({ offersSelected: true, selectedCount: 1, totalCount: 5 });
        expect(sentKeys()).toHaveLength(5);
    });

    it("still offers ticked rows when the search matches nothing", async () => {
        const element = build();
        await tick(element, [id(1)]);
        await search(element, "nothing like this");
        await exportNow(element);
        expect(asked()).toMatchObject({ selectedCount: 1, totalCount: 0 });
        expect(sentKeys()).toEqual([id(1)]);
    });

    it("counts only the ticked rows grouping shows", async () => {
        const element = build({
            ...GROUPED,
            records: [...records(2), ungroupedRecord],
            showBlankGroup: false,
            preSelectedRecords: [ungroupedRecord]
        });
        await settle();
        await exportNow(element);
        expect(asked()).toMatchObject({ selectedCount: 0, totalCount: 2 });
        expect(sentKeys()).toContain(id(0));
    });

    it("exports the ticked rows, even ones a filter hides", async () => {
        const element = build({
            columnConfig: JSON.stringify({ Industry: { filter: true } }),
            action: { exportFileName: "Picked" }
        });
        await sortByName(element, "desc");
        await tick(element, [id(0), id(1), id(2)]);
        await filterIndustry(element, "Energy");
        expect(table(element).data.map((row) => row.Id)).toEqual([id(3), id(1)]);
        await exportNow(element);

        expect(sentKeys()).toEqual([id(2), id(1), id(0)]);
        expect(sent()).toMatchObject({ name: "Picked TODAY", sheetName: "Records" });
    });

    it("puts ticked rows a search hides under their own group, and totals only those", async () => {
        const element = build(GROUPED);
        await tick(element, [id(0), id(1), id(2)]);
        await search(element, "Account 1");
        await exportNow(element);

        expect(sentKeys()).toEqual([hdr("energy"), id(1), hdr("retail"), id(0), id(2), TOTAL_ROW_KEY]);
        const amount = sent().columns.find((column) => column.fgridField === "Amount");
        expect(sent().rows.at(-1)[`fgridTotal__${amount.columnKey}`]).toBe(30);
    });

    it("leaves out records grouping hides", async () => {
        const props = { ...GROUPED, records: [...records(2), ungroupedRecord], showBlankGroup: false };
        await exportNow(build(props));
        expect(sentKeys()).toEqual([hdr("energy"), id(1), hdr("retail"), id(0), TOTAL_ROW_KEY]);

        await exportNow(build({ ...props, action: { exportFormat: "CSV" } }));
        expect(sentKeys()).toEqual([id(1), id(0)]);
    });

    it("disables Export when grouping hides every record", async () => {
        const element = build({ ...GROUPED, records: [ungroupedRecord], showBlankGroup: false });
        await settle();
        expect(button(element)).toMatchObject({ disabled: true, title: "No records to export." });
        await exportNow(element);
        expect(exportFile).not.toHaveBeenCalled();
    });

    it("offers all records only in View Only, where preselected rows show no ticks", async () => {
        await exportNow(build({ selectionMode: "None", preSelectedRecords: [records(1)[0]] }));
        expect(asked()).toMatchObject({ offersSelected: false, selectedCount: 0 });
        expect(sentKeys()).toHaveLength(5);
    });

    it("keeps to Maximum Records to Display", async () => {
        await exportNow(build({ maxNumberOfRows: 2 }));
        expect(sentKeys()).toEqual([id(0), id(1)]);
    });
});

describe("what each format gets", () => {
    it("lays out every group, expanded, for Excel", async () => {
        const element = build({
            ...GROUPED,
            groupsStartCollapsed: true,
            rowLoading: "Paginate",
            recordsPerPage: 2
        });
        await exportNow(element);

        expect(sentKeys()).toEqual([hdr("energy"), id(1), id(3), hdr("retail"), id(0), id(2), id(4), TOTAL_ROW_KEY]);
        expect(sent().rows[0]).toMatchObject({ fgridRowKind: "group", fgridGroupLabel: "Energy (2)" });
        // The screen itself stays collapsed.
        expect(table(element).data.map((row) => row.Id)).toEqual([hdr("energy"), hdr("retail"), TOTAL_ROW_KEY]);
    });

    it("sends the grand total to Excel when nothing is grouped", async () => {
        await exportNow(build({ ...GROUPED, groupByField: undefined, records: records(2) }));
        expect(sentKeys()).toEqual([id(0), id(1), TOTAL_ROW_KEY]);
    });

    it("sends records only for CSV", async () => {
        await exportNow(build({ ...GROUPED, action: { exportFormat: "CSV" } }));
        expect(sent().format).toBe("CSV");
        expect(sentKeys()).toEqual([id(1), id(3), id(0), id(2), id(4)]);
    });

    it("offers the formats the admin allows", async () => {
        const offered = async (action) => {
            await exportNow(build({ action }));
            return [asked().formats, sent().offersCsv];
        };
        expect(await offered({})).toEqual([["Excel"], false]);
        expect(await offered({ exportFormat: "CSV" })).toEqual([["CSV"], true]);
        expect(await offered({ exportFormat: "Both" })).toEqual([["Excel", "CSV"], true]);
    });

    it("saves nothing when the dialog is canceled", async () => {
        const element = build();
        await exportNow(element, null);
        expect(exportFile).not.toHaveBeenCalled();
        expect(button(element).disabled).toBe(false);
    });

    it("opens from More Actions", async () => {
        const element = build({ headerActionsVisibleCount: 0 });
        FgridExportModal.open = jest.fn(async () => ({ rows: "All", format: "Excel", fileName: "Mine" }));
        await choose(element.shadowRoot.querySelector(".grid__header-more"), "export");
        expect(sent()).toMatchObject({ name: "Mine", format: "Excel" });
    });
});

describe("while and after exporting", () => {
    it("shows an error and frees the buttons when export fails", async () => {
        const seen = toasts();
        let fail;
        exportFile.mockReturnValue(
            new Promise((_, reject) => {
                fail = reject;
            })
        );
        const element = build();
        await exportNow(element);
        expect(button(element).disabled).toBe(true);

        fail(new Error("The Excel file couldn't be created. Refresh the page."));
        await settle();
        expect(seen).toEqual([{ label: "The Excel file couldn't be created. Refresh the page.", variant: "error" }]);
        expect(button(element).disabled).toBe(false);
    });

    it("warns when text was cut", async () => {
        const seen = toasts();
        exportFile.mockResolvedValue({ truncated: true });
        await exportNow(build());
        expect(seen).toEqual([{ label: "Some text was too long for Excel and was cut short.", variant: "warning" }]);
    });

    it("keeps the ticks", async () => {
        const seen = toasts();
        const element = build({ rowLoading: "Paginate", recordsPerPage: 2 });
        await tick(element, [id(1)]);
        const before = table(element).data;
        await exportNow(element);

        expect(sentKeys()).toEqual([id(1)]);
        expect(table(element).selectedRows).toEqual([id(1)]);
        expect(table(element).data).toBe(before);
        expect(seen).toEqual([]);
    });
});
