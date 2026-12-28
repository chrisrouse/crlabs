import { createElement } from "lwc";
import FgridFlowGrid from "c/fgrid_flowGrid";
import { GROUP_ROW_PREFIX, TOTAL_ROW_KEY } from "c/fgrid_grouping";

jest.mock(
    "@salesforce/apex/FlowGridController.getGridMetadata",
    () => {
        // eslint-disable-next-line no-undef
        const { createApexTestWireAdapter } = require("@salesforce/wire-service-jest-util");
        return { default: createApexTestWireAdapter(jest.fn()) };
    },
    { virtual: true }
);
jest.mock(
    "@salesforce/apex/FlowGridController.getFlowVariables",
    () => {
        // eslint-disable-next-line no-undef
        const { createApexTestWireAdapter } = require("@salesforce/wire-service-jest-util");
        return { default: createApexTestWireAdapter(jest.fn()) };
    },
    { virtual: true }
);
jest.mock(
    "@salesforce/apex/FlowGridController.getFiscalYearInfo",
    () => ({ default: jest.fn(() => Promise.resolve({ startMonth: 2, nameByStartYear: false })) }),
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

function build(props = {}) {
    const element = createElement("c-fgrid_flow-grid", { is: FgridFlowGrid });
    element.objectApiName = "Account";
    element.columnFields = '["Name","Industry","Amount"]';
    element.columnConfig = JSON.stringify({ Amount: { type: "currency", total: "Sum" } });
    element.groupByField = "Industry";
    element.showSearchBar = true;
    Object.assign(element, props);
    document.body.appendChild(element);
    return element;
}

const table = (element) => element.shadowRoot.querySelector("c-fgrid_custom-datatable");
const keys = (element) => table(element).data.map((row) => row.Id);
const flush = () => Promise.resolve();

async function toggle(element, groupKey) {
    table(element).dispatchEvent(new CustomEvent("grouptoggle", { detail: { groupKey } }));
    await flush();
}

async function select(element, rows) {
    table(element).dispatchEvent(new CustomEvent("rowselection", { detail: { selectedRows: rows } }));
    await flush();
}

function published(element, name) {
    const values = [];
    element.addEventListener("lightning__flowattributechange", (event) => {
        if (event.detail?.attributeName === name) values.push(event.detail.value);
    });
    return values;
}

afterEach(() => {
    while (document.body.firstChild) {
        document.body.removeChild(document.body.firstChild);
    }
});

describe("grouped rows", () => {
    it("puts each group's header above its rows, A to Z, with its subtotal", () => {
        const element = build({ records: records(5) });
        expect(keys(element)).toEqual([hdr("energy"), id(1), id(3), hdr("retail"), id(0), id(2), id(4), TOTAL_ROW_KEY]);

        const [energy] = table(element).data;
        const amount = table(element).columns.find((column) => column.fgridField === "Amount");
        expect(energy.fgridGroupLabel).toBe("Energy (2)");
        expect(energy[`fgridTotal__${amount.columnKey}`]).toBe(40);
        expect(table(element).data.at(-1)[`fgridTotal__${amount.columnKey}`]).toBe(100);
    });

    it("leads with the group column", () => {
        const element = build({ records: records(5) });
        expect(table(element).columns[0].columnKey).toBe("fgridGroup");
        expect(table(element).columns.find((column) => column.fgridField === "Amount").type).toBe("fgridNumber");
    });

    it("collapses and expands a group from its chevron, and keeps that through a search", async () => {
        const element = build({ records: records(5) });
        await toggle(element, "energy");
        expect(keys(element)).toEqual([hdr("energy"), hdr("retail"), id(0), id(2), id(4), TOTAL_ROW_KEY]);
        expect(table(element).data[0].fgridCollapsed).toBe(true);

        const search = element.shadowRoot.querySelector(".grid__search lightning-input");
        search.value = "Account";
        search.dispatchEvent(new CustomEvent("change"));
        await flush();
        expect(table(element).data[0].fgridCollapsed).toBe(true);

        await toggle(element, "energy");
        expect(keys(element).slice(0, 3)).toEqual([hdr("energy"), id(1), id(3)]);
    });

    it("can start with every group collapsed", () => {
        const element = build({ records: records(5), groupsStartCollapsed: true });
        expect(keys(element)).toEqual([hdr("energy"), hdr("retail"), TOTAL_ROW_KEY]);
    });

    it("keeps groups a search hid collapsed when they come back", async () => {
        const element = build({ records: records(5), groupsStartCollapsed: true });
        const search = element.shadowRoot.querySelector(".grid__search lightning-input");
        search.value = "Account 1";
        search.dispatchEvent(new CustomEvent("change"));
        await flush();
        await toggle(element, "energy");

        search.value = "";
        search.dispatchEvent(new CustomEvent("change"));
        await flush();
        // Energy was opened; Retail never was.
        expect(keys(element)).toEqual([hdr("energy"), id(1), id(3), hdr("retail"), TOTAL_ROW_KEY]);
    });

    it("goes to the page holding a group the user just opened", async () => {
        // Six records, three per page. With Energy open, opening Retail pushes
        // Retail onto page 2; staying on page 1 would make it vanish.
        const element = build({
            records: records(6),
            groupsStartCollapsed: true,
            rowLoading: "Paginate",
            recordsPerPage: 3
        });
        await toggle(element, "energy");
        expect(keys(element)).toEqual([hdr("energy"), id(1), id(3), id(5), hdr("retail"), TOTAL_ROW_KEY]);

        await toggle(element, "retail");
        expect(keys(element)).toEqual([hdr("retail"), id(0), id(2), id(4), TOTAL_ROW_KEY]);
    });

    it("leaves out the grand total when Show Grand Total is off", () => {
        const element = build({ records: records(5), showGrandTotal: false });
        expect(keys(element)).not.toContain(TOTAL_ROW_KEY);
        expect(keys(element)[0]).toBe(hdr("energy"));
    });

    it("keeps the group column at the width the user dragged it to", async () => {
        const element = build({ records: records(5) });
        const widths = table(element).columns.map((column) => (column.columnKey === "fgridGroup" ? 320 : 150));
        table(element).dispatchEvent(
            new CustomEvent("resize", { detail: { columnWidths: widths, isUserTriggered: true } })
        );
        await flush();
        // A search rebuilds the rows; the width must survive it.
        const search = element.shadowRoot.querySelector(".grid__search lightning-input");
        search.value = "Account";
        search.dispatchEvent(new CustomEvent("change"));
        await flush();
        const group = table(element).columns.find((column) => column.columnKey === "fgridGroup");
        expect(group.initialWidth).toBe(320);
    });

    it("counts records per page and runs row numbers on across pages", async () => {
        const element = build({ records: records(5), rowLoading: "Paginate", recordsPerPage: 3 });
        expect(keys(element)).toEqual([hdr("energy"), id(1), id(3), hdr("retail"), id(0), TOTAL_ROW_KEY]);

        element.shadowRoot
            .querySelector("c-fgrid_pagination")
            .dispatchEvent(new CustomEvent("pagechange", { detail: { page: 2 } }));
        await flush();
        expect(keys(element)).toEqual([hdr("retail"), id(2), id(4), TOTAL_ROW_KEY]);
        expect(table(element).rowNumberOffset).toBe(6);
    });

    it("stops loading more once every shown record is in the window", async () => {
        const many = records(60);
        const element = build({ records: many });
        expect(table(element).enableInfiniteLoading).toBe(true);
        await toggle(element, "energy");
        expect(table(element).enableInfiniteLoading).toBe(false);
    });

    it("keeps header and total rows disabled and out of the selection", async () => {
        const element = build({ records: records(5), selectionMode: "Multiple" });
        const selected = published(element, "outputSelectedRecordIds");
        await select(element, [table(element).data[0], table(element).data[1], table(element).data.at(-1)]);

        expect(table(element).disabledRows).toEqual(
            expect.arrayContaining([hdr("energy"), hdr("retail"), TOTAL_ROW_KEY])
        );
        expect(table(element).selectedRows).toEqual([id(1)]);
        expect(selected.at(-1)).toEqual([id(1)]);
    });

    it("leaves a collapsed group's records out of Select All, and keeps ones already ticked", async () => {
        const element = build({ records: records(5), selectionMode: "Multiple" });
        const selected = published(element, "outputSelectedRecordIds");
        await select(element, [table(element).data[1]]);
        await toggle(element, "energy");
        await select(element, table(element).data);

        expect([...selected.at(-1)].sort()).toEqual([id(0), id(1), id(2), id(4)].sort());
    });

    it("counts only records toward Maximum Selection", async () => {
        const element = build({ records: records(5), selectionMode: "Multiple", maxSelection: 2 });
        const selected = published(element, "outputSelectedRecordIds");
        const data = table(element).data;
        await select(element, [data[0], data[1], data[2]]);
        expect(selected.at(-1)).toEqual([id(1), id(3)]);
    });

    it("ignores a row action on a header row", async () => {
        const element = build({
            records: records(5),
            rowActions: JSON.stringify([{ type: "Remove" }])
        });
        const clicked = published(element, "outputClickedActionName");
        table(element).dispatchEvent(
            new CustomEvent("rowaction", {
                detail: { action: { name: "fgridRowAction" }, row: table(element).data[0] }
            })
        );
        await flush();
        expect(clicked).toEqual([]);
        expect(keys(element)).toContain(id(1));
    });

    it("shows No Matches, not a lone total, when the search finds nothing", async () => {
        const element = build({ records: records(5) });
        const search = element.shadowRoot.querySelector(".grid__search lightning-input");
        search.value = "zzz";
        search.dispatchEvent(new CustomEvent("change"));
        await flush();
        expect(table(element)).toBeNull();
        expect(element.shadowRoot.querySelector(".grid__empty")).not.toBeNull();
    });

    it("drops a group the search empties", async () => {
        const element = build({ records: records(5) });
        const search = element.shadowRoot.querySelector(".grid__search lightning-input");
        search.value = "Account 1";
        search.dispatchEvent(new CustomEvent("change"));
        await flush();
        expect(keys(element)).toEqual([hdr("energy"), id(1), TOTAL_ROW_KEY]);
    });

    it("moves a row to its new group once the edit is saved", async () => {
        const element = build({
            records: records(5),
            columnConfig: JSON.stringify({ Amount: { type: "currency", total: "Sum" }, Industry: { edit: true } })
        });
        table(element).dispatchEvent(
            new CustomEvent("cellchange", { detail: { draftValues: [{ Id: id(0), Industry: "Energy" }] } })
        );
        await flush();
        expect(keys(element).slice(0, 3)).toEqual([hdr("energy"), id(1), id(3)]);

        table(element).dispatchEvent(
            new CustomEvent("save", { detail: { draftValues: [{ Id: id(0), Industry: "Energy" }] } })
        );
        await flush();
        expect(keys(element).slice(0, 4)).toEqual([hdr("energy"), id(0), id(1), id(3)]);
        expect(table(element).data[0].fgridGroupLabel).toBe("Energy (3)");
    });

    it("counts records, not header or total rows, in the item count", () => {
        const element = build({ records: records(5), showHeader: true, showRecordCount: true });
        expect(element.shadowRoot.textContent).toContain("5 items");
    });

    it("counts every matched record when all groups are collapsed", () => {
        const element = build({
            records: records(5),
            groupsStartCollapsed: true,
            rowLoading: "Paginate",
            recordsPerPage: 3,
            showHeader: true,
            showRecordCount: true
        });
        const pagination = element.shadowRoot.querySelector("c-fgrid_pagination");
        expect(element.shadowRoot.textContent).toContain("5 items");
        expect(pagination).toMatchObject({ totalRows: 5, firstRow: 1, lastRow: 5, totalPages: 1 });
    });

    it("shows only a grand total when a column has a total but nothing is grouped", () => {
        const element = build({ records: records(3), groupByField: undefined });
        expect(keys(element)).toEqual([id(0), id(1), id(2), TOTAL_ROW_KEY]);
    });

    it("leaves an ungrouped grid with no totals exactly as it was", () => {
        const element = build({ records: records(3), groupByField: undefined, columnConfig: "{}" });
        expect(keys(element)).toEqual([id(0), id(1), id(2)]);
        expect(table(element).columns[0].columnKey).not.toBe("fgridGroup");
        expect(table(element).rowNumberOffset).toBe(0);
    });

    it("ignores a Group By field that isn't one of the columns", () => {
        const element = build({ records: records(3), groupByField: "Rating", columnConfig: "{}" });
        expect(keys(element)).toEqual([id(0), id(1), id(2)]);
    });
});

describe("grouping options", () => {
    // eslint-disable-next-line no-undef
    const metadata = require("@salesforce/apex/FlowGridController.getGridMetadata").default;
    const INDUSTRIES = [
        { label: "Banking", value: "Banking" },
        { label: "Energy", value: "Energy" },
        { label: "Retail", value: "Retail" }
    ];

    /** Industry described as a picklist, so the picklist options apply. */
    async function buildPicklist(props = {}) {
        const element = build(props);
        metadata.emit({
            objectInfo: { apiName: "Account", isAccessible: true },
            columns: [
                { fieldPath: "Name", label: "Name", dataType: "string", displayType: "STRING", isAccessible: true },
                {
                    fieldPath: "Industry",
                    label: "Industry",
                    dataType: "picklist",
                    displayType: "PICKLIST",
                    isAccessible: true,
                    picklistOptions: INDUSTRIES
                },
                {
                    fieldPath: "Amount",
                    label: "Amount",
                    dataType: "currency",
                    displayType: "CURRENCY",
                    isAccessible: true
                }
            ]
        });
        await flush();
        await flush();
        return element;
    }

    const headers = (element) => table(element).data.filter((row) => row.fgridRowKind === "group");

    it("orders groups descending", () => {
        const element = build({ records: records(5), groupOrder: "Descending" });
        expect(headers(element).map((row) => row.fgridGroupKey)).toEqual(["retail", "energy"]);
    });

    it("hides the blank group and leaves it out of the totals and counts", async () => {
        const rows = [...records(4), { Id: "001xblank000001", Name: "Account blank", Industry: null, Amount: 1000 }];
        const element = build({ records: rows, showBlankGroup: false, showHeader: true, showRecordCount: true });
        const search = element.shadowRoot.querySelector(".grid__search lightning-input");
        search.value = "Account";
        search.dispatchEvent(new CustomEvent("change"));
        await flush();

        expect(keys(element)).not.toContain("001xblank000001");
        expect(headers(element).map((row) => row.fgridGroupKey)).toEqual(["energy", "retail"]);
        const amount = table(element).columns.find((column) => column.fgridField === "Amount");
        expect(table(element).data.at(-1)[`fgridTotal__${amount.columnKey}`]).toBe(60);
        expect(element.shadowRoot.textContent).toContain("4 items");
    });

    it("leaves the hidden blank group out of the count when every group is collapsed", () => {
        const rows = [...records(4), { Id: "001xblank000001", Name: "Account blank", Industry: null, Amount: 1000 }];
        const element = build({
            records: rows,
            showBlankGroup: false,
            groupsStartCollapsed: true,
            rowLoading: "Paginate",
            recordsPerPage: 3,
            showHeader: true,
            showRecordCount: true
        });
        const pagination = element.shadowRoot.querySelector("c-fgrid_pagination");
        expect(element.shadowRoot.textContent).toContain("4 items");
        expect(pagination).toMatchObject({ totalRows: 4, firstRow: 1, lastRow: 4 });
    });

    it("drops the page bar when every matched record is ungrouped and those are off", () => {
        const rows = [{ Id: "001xblank000001", Name: "Account blank", Industry: null, Amount: 1 }];
        const paged = { records: rows, rowLoading: "Paginate", recordsPerPage: 3 };
        const bar = (element) => element.shadowRoot.querySelector("c-fgrid_pagination");
        expect(bar(build(paged))).not.toBeNull();
        expect(bar(build({ ...paged, showBlankGroup: false }))).toBeNull();
    });

    it("shows every group expanded with no chevron when collapsing is off", () => {
        const element = build({ records: records(5), allowGroupCollapse: false, groupsStartCollapsed: true });
        expect(keys(element)).toEqual([hdr("energy"), id(1), id(3), hdr("retail"), id(0), id(2), id(4), TOTAL_ROW_KEY]);
        const groupColumn = table(element).columns.find((column) => column.columnKey === "fgridGroup");
        expect(groupColumn.typeAttributes.collapsible).toBe(false);
    });

    it("links lookup group headers to the record", async () => {
        const ACME = "001xACME00000001";
        const element = build({
            objectApiName: "Contact",
            columnFields: '["Name","AccountId"]',
            columnConfig: "{}",
            groupByField: "AccountId",
            linkGroupHeaders: true,
            records: [
                { Id: "003x1", Name: "Ann", AccountId: ACME, Account: { Name: "Acme" } },
                { Id: "003x2", Name: "Bob", AccountId: ACME, Account: { Name: "Acme" } }
            ]
        });
        metadata.emit({
            objectInfo: { apiName: "Contact", isAccessible: true },
            columns: [
                { fieldPath: "Name", label: "Name", dataType: "string", displayType: "STRING", isAccessible: true },
                {
                    fieldPath: "AccountId",
                    label: "Account",
                    dataType: "reference",
                    displayType: "REFERENCE",
                    relationshipName: "Account",
                    referenceTo: "Account",
                    isAccessible: true
                }
            ]
        });
        await flush();
        await flush();

        expect(headers(element)[0].fgridGroupUrl).toBe(`/${ACME}`);
        const groupColumn = table(element).columns.find((column) => column.columnKey === "fgridGroup");
        expect(groupColumn.typeAttributes.url).toEqual({ fieldName: "fgridGroupUrl" });
        expect(groupColumn.typeAttributes.target).toBe("_blank");
    });

    it("leaves text group headers unlinked", () => {
        const element = build({ records: records(5), linkGroupHeaders: true });
        expect(headers(element)[0].fgridGroupUrl).toBeUndefined();
    });

    it("drops the count from the headers", () => {
        const element = build({ records: records(5), showGroupCounts: false });
        expect(headers(element).map((row) => row.fgridGroupLabel)).toEqual(["Energy", "Retail"]);
    });

    it("adds headers for empty picklist values", async () => {
        const element = await buildPicklist({ records: records(5), showEmptyGroups: true });
        expect(headers(element).map((row) => row.fgridGroupKey)).toEqual(["Banking", "Energy", "Retail"]);
    });

    it("says no records match, rather than drawing empty headers, when a search matches nothing", async () => {
        const element = await buildPicklist({ records: records(5), showEmptyGroups: true });
        const search = element.shadowRoot.querySelector(".grid__search lightning-input");
        search.value = "zzz";
        search.dispatchEvent(new CustomEvent("change"));
        await flush();

        expect(table(element)).toBeNull();
        expect(element.shadowRoot.textContent).toContain("No records match your search or filters.");
    });

    it("says there are no records, rather than drawing empty headers, for an empty collection", async () => {
        const element = await buildPicklist({ records: [], showEmptyGroups: true });
        expect(table(element)).toBeNull();
        expect(element.shadowRoot.textContent).toContain("No records to display.");
    });

    it("applies the saved custom order", async () => {
        const element = await buildPicklist({
            records: records(5),
            groupOrder: "Custom",
            groupCustomOrder: '["Retail","Energy"]'
        });
        expect(headers(element).map((row) => row.fgridGroupKey)).toEqual(["Retail", "Energy"]);
    });

    it("reads a malformed custom order as no list", async () => {
        const element = await buildPicklist({ records: records(5), groupOrder: "Custom", groupCustomOrder: "[Retail" });
        expect(headers(element).map((row) => row.fgridGroupKey)).toEqual(["Energy", "Retail"]);
    });

    it("labels the blank group as Label for Ungrouped Records says", () => {
        const rows = [...records(2), { Id: "001xblank000001", Name: "Account blank", Industry: null, Amount: 1 }];
        const element = build({ records: rows, blankGroupLabel: "No Industry" });
        expect(headers(element).at(-1).fgridGroupLabel).toBe("No Industry (1)");
    });
});
