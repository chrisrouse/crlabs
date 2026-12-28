import {
    BLANK_GROUP_LABEL,
    DATE_GROUPINGS,
    GROUP_ROW_PREFIX,
    TOTAL_KINDS,
    TOTAL_ROW_KEY,
    aggregate,
    dateBucket,
    groupRows,
    isSyntheticKey,
    layoutGroupedPage,
    totalsFor
} from "c/fgrid_grouping";

const LA = { timeZone: "America/Los_Angeles", locale: "en-US" };
const FY_FEB = { startMonth: 2, nameByStartYear: false };

const labelOf = (value, mode, options = LA) => dateBucket(value, mode, options)?.label;
const sortKeyOf = (value, mode, options = LA) => dateBucket(value, mode, options)?.sortKey;

describe("DATE_GROUPINGS", () => {
    it("lists the report builder's options in its order", () => {
        expect(DATE_GROUPINGS.map((option) => option.label)).toEqual([
            "Day",
            "Calendar Week",
            "Calendar Month",
            "Calendar Quarter",
            "Calendar Year",
            "Fiscal Quarter",
            "Fiscal Year",
            "Calendar Month in Year",
            "Calendar Day in Month"
        ]);
        expect(DATE_GROUPINGS.map((option) => option.value)).toEqual([
            "Day",
            "CalendarWeek",
            "CalendarMonth",
            "CalendarQuarter",
            "CalendarYear",
            "FiscalQuarter",
            "FiscalYear",
            "CalendarMonthInYear",
            "CalendarDayInMonth"
        ]);
        expect(DATE_GROUPINGS.filter((option) => option.fiscal).map((option) => option.value)).toEqual([
            "FiscalQuarter",
            "FiscalYear"
        ]);
    });
});

describe("dateBucket", () => {
    it("labels a date for each calendar mode", () => {
        expect(labelOf("2026-12-27", "Day")).toBe("Dec 27, 2026");
        expect(labelOf("2026-12-27", "CalendarMonth")).toBe("December 2026");
        expect(labelOf("2026-12-27", "CalendarQuarter")).toBe("Q4 2026");
        expect(labelOf("2026-12-27", "CalendarYear")).toBe("2026");
        expect(labelOf("2026-12-27", "CalendarMonthInYear")).toBe("December");
        expect(labelOf("2026-12-27", "CalendarDayInMonth")).toBe("27");
    });

    it("numbers weeks from Sunday, week 1 being the week that holds Jan 1", () => {
        expect(labelOf("2026-12-24", "CalendarWeek")).toBe("Week 52 2026");
        // The week of Sun Dec 27 2026 holds Jan 1 2027, so it is that year's first.
        expect(labelOf("2026-12-27", "CalendarWeek")).toBe("Week 1 2027");
        expect(labelOf("2026-01-03", "CalendarWeek")).toBe("Week 1 2026");
        expect(labelOf("2026-01-04", "CalendarWeek")).toBe("Week 2 2026");
    });

    it("names fiscal quarters and years from the fiscal start month", () => {
        const options = { ...LA, fiscal: FY_FEB };
        expect(labelOf("2026-12-27", "FiscalQuarter", options)).toBe("Q4 FY2027");
        expect(labelOf("2026-12-27", "FiscalYear", options)).toBe("FY2027");
        expect(labelOf("2027-02-01", "FiscalQuarter", options)).toBe("Q1 FY2028");
        expect(labelOf("2027-01-31", "FiscalQuarter", options)).toBe("Q4 FY2027");
        expect(labelOf("2026-12-27", "FiscalYear", { ...LA, fiscal: { startMonth: 2, nameByStartYear: true } })).toBe(
            "FY2026"
        );
        expect(labelOf("2026-12-27", "FiscalYear", { ...LA, fiscal: { startMonth: 1, nameByStartYear: false } })).toBe(
            "FY2026"
        );
    });

    it("has no fiscal bucket without fiscal settings", () => {
        expect(dateBucket("2026-12-27", "FiscalQuarter", LA)).toBeNull();
        expect(dateBucket("2026-12-27", "FiscalYear", { ...LA, fiscal: null })).toBeNull();
    });

    it("has no bucket for a blank or unreadable value", () => {
        expect(dateBucket("", "Day", LA)).toBeNull();
        expect(dateBucket(null, "Day", LA)).toBeNull();
        expect(dateBucket(undefined, "CalendarMonth", LA)).toBeNull();
        expect(dateBucket("not a date", "Day", LA)).toBeNull();
    });

    it("buckets a date/time in the user's time zone", () => {
        const lateOnNewYearsEve = "2027-01-01T07:30:00.000Z";
        expect(labelOf(lateOnNewYearsEve, "CalendarMonth")).toBe("December 2026");
        expect(labelOf(lateOnNewYearsEve, "CalendarYear")).toBe("2026");
        expect(labelOf(lateOnNewYearsEve, "Day")).toBe("Dec 31, 2026");
        expect(labelOf(lateOnNewYearsEve, "CalendarMonth", { timeZone: "UTC", locale: "en-US" })).toBe("January 2027");
    });

    it("never shifts a date-only value by a time zone", () => {
        expect(labelOf("2026-01-01", "Day", { timeZone: "Pacific/Kiritimati", locale: "en-US" })).toBe("Jan 1, 2026");
        expect(labelOf("2026-01-01", "Day")).toBe("Jan 1, 2026");
    });

    it("gives the same key to values in the same bucket", () => {
        expect(dateBucket("2026-12-03", "CalendarMonth", LA).key).toBe(
            dateBucket("2026-12-30", "CalendarMonth", LA).key
        );
        expect(dateBucket("2026-12-03", "CalendarMonth", LA).key).not.toBe(
            dateBucket("2025-12-03", "CalendarMonth", LA).key
        );
        expect(dateBucket("2026-12-03", "CalendarMonthInYear", LA).key).toBe(
            dateBucket("2025-12-30", "CalendarMonthInYear", LA).key
        );
    });

    it("sorts chronologically as plain strings", () => {
        const before = (a, b, mode, options = LA) =>
            expect(sortKeyOf(a, mode, options) < sortKeyOf(b, mode, options)).toBe(true);
        before("2026-12-15", "2027-01-02", "CalendarMonth");
        before("2026-02-15", "2026-11-02", "CalendarMonth");
        before("2026-12-15", "2027-01-02", "Day");
        before("2026-02-15", "2026-11-02", "CalendarWeek");
        before("2026-01-15", "2025-12-02", "CalendarMonthInYear");
        before("2026-12-02", "2026-12-10", "CalendarDayInMonth");
        before("2026-03-02", "2026-11-10", "CalendarQuarter");
        before("2026-12-15", "2027-03-02", "FiscalQuarter", { ...LA, fiscal: FY_FEB });
    });
});

describe("TOTAL_KINDS", () => {
    it("lists the five totals with their cell prefixes", () => {
        expect(TOTAL_KINDS.map(({ value, prefix }) => [value, prefix])).toEqual([
            ["Sum", "Sum"],
            ["Average", "Avg"],
            ["Count", "Count"],
            ["Min", "Min"],
            ["Max", "Max"]
        ]);
    });
});

describe("aggregate", () => {
    const values = [1, null, "", 3];

    it("ignores blanks in every total", () => {
        expect(aggregate(values, "Sum")).toBe(4);
        expect(aggregate(values, "Average")).toBe(2);
        expect(aggregate(values, "Count")).toBe(2);
        expect(aggregate(values, "Min")).toBe(1);
        expect(aggregate(values, "Max")).toBe(3);
    });

    it("totals zero when every value is blank, as reports show $0", () => {
        expect(aggregate([null, ""], "Sum")).toBe(0);
        expect(aggregate([null, ""], "Average")).toBe(0);
        expect(aggregate([null, ""], "Count")).toBe(0);
        expect(aggregate([null], "Min")).toBe(0);
        expect(aggregate([], "Max")).toBe(0);
    });

    it("reads numbers that arrive as strings", () => {
        expect(aggregate(["5"], "Sum")).toBe(5);
        expect(aggregate(["abc", 2], "Sum")).toBe(2);
    });
});

describe("groupRows", () => {
    const options = { timeZone: "America/Los_Angeles", locale: "en-US" };
    const summary = (groups) => groups.map((group) => [group.label, group.rows.map((row) => row.Id)]);

    it("orders picklist groups by the field's values, then unknown values, then blanks", () => {
        const rows = [
            { Id: "1", StageName: "Closed Won" },
            { Id: "2", StageName: "Prospecting" },
            { Id: "3", StageName: "Legacy" },
            { Id: "4", StageName: null },
            { Id: "5", StageName: "Prospecting" },
            { Id: "6", StageName: "Archived" }
        ];
        const spec = {
            path: "StageName",
            kind: "picklist",
            options: [
                { value: "Prospecting", label: "Prospecting" },
                { value: "Qualification", label: "Qualification" },
                { value: "Closed Won", label: "Won" }
            ]
        };
        expect(summary(groupRows(rows, spec, options))).toEqual([
            ["Prospecting", ["2", "5"]],
            ["Won", ["1"]],
            ["Archived", ["6"]],
            ["Legacy", ["3"]],
            [BLANK_GROUP_LABEL, ["4"]]
        ]);
        expect(BLANK_GROUP_LABEL).toBe("-");
    });

    it("groups text without regard to case, A to Z", () => {
        const rows = [
            { Id: "1", Name: "acme" },
            { Id: "2", Name: "Beta" },
            { Id: "3", Name: "Acme" },
            { Id: "4", Name: "" }
        ];
        expect(summary(groupRows(rows, { path: "Name", kind: "text" }, options))).toEqual([
            ["acme", ["1", "3"]],
            ["Beta", ["2"]],
            ["-", ["4"]]
        ]);
    });

    it("keeps two parents with the same name apart, labeled by name", () => {
        const rows = [
            { Id: "1", ParentId: "001B", ParentName: "Zed" },
            { Id: "2", ParentId: "001A", ParentName: "Same" },
            { Id: "3", ParentId: "001C", ParentName: "Same" }
        ];
        const groups = groupRows(rows, { path: "ParentId", labelPath: "ParentName", kind: "lookup" }, options);
        expect(summary(groups)).toEqual([
            ["Same", ["2"]],
            ["Same", ["3"]],
            ["Zed", ["1"]]
        ]);
        expect(new Set(groups.map((group) => group.key)).size).toBe(3);
    });

    it("puts checked before unchecked", () => {
        const rows = [
            { Id: "1", IsActive: false },
            { Id: "2", IsActive: true }
        ];
        expect(summary(groupRows(rows, { path: "IsActive", kind: "checkbox" }, options))).toEqual([
            ["True", ["2"]],
            ["False", ["1"]]
        ]);
    });

    it("groups dates by the chosen period, oldest first, keeping row order inside", () => {
        const rows = [
            { Id: "1", CloseDate: "2026-12-30" },
            { Id: "2", CloseDate: "2027-01-02" },
            { Id: "3", CloseDate: "2026-12-03" }
        ];
        const spec = { path: "CloseDate", kind: "date", dateMode: "CalendarMonth" };
        expect(summary(groupRows(rows, spec, options))).toEqual([
            ["December 2026", ["1", "3"]],
            ["January 2027", ["2"]]
        ]);
    });

    it("gives the blank group a key no value can take", () => {
        const rows = [{ Id: "1", Name: null }];
        const [blank] = groupRows(rows, { path: "Name", kind: "text" }, options);
        expect(blank.key).toBe("\u0000blank");
    });
});

describe("totalsFor", () => {
    it("totals each column under its key", () => {
        const rows = [
            { Amount: 10, Probability: 50 },
            { Amount: 30, Probability: null }
        ];
        expect(
            totalsFor(rows, [
                { columnKey: "Amount__1", path: "Amount", kind: "Sum" },
                { columnKey: "Probability__2", path: "Probability", kind: "Average" },
                { columnKey: "Probability__3", path: "Probability", kind: "Count" }
            ])
        ).toEqual({ Amount__1: 40, Probability__2: 50, Probability__3: 1 });
    });
});

describe("layoutGroupedPage", () => {
    const record = (id, amount) => ({ Id: id, Amount: amount });
    const a = [record("a1", 1), record("a2", 2), record("a3", 3)];
    const b = [record("b1", 10), record("b2", 20)];
    const c = [record("c1", 100), record("c2", 200)];
    const all = [...a, ...b, ...c];
    const groups = [
        { key: "A", label: "Alpha", rows: a },
        { key: "B", label: "Beta", rows: b },
        { key: "C", label: "Gamma", rows: c }
    ];
    const totalColumns = [{ columnKey: "Amount__1", path: "Amount", kind: "Sum" }];
    const layout = (page, overrides = {}) =>
        layoutGroupedPage(groups, all, {
            keyField: "Id",
            collapsed: new Set(),
            page,
            perPage: 3,
            totalColumns,
            showGrandTotal: true,
            ...overrides
        });
    const ids = (state) => state.rows.map((row) => row.Id);
    const hdr = (key) => `${GROUP_ROW_PREFIX}${encodeURIComponent(key)}`;

    it("keys header rows so the datatable's keyboard code can find them", () => {
        // The datatable finds a row with [data-row-key-value="..."], escaping only
        // double quotes; a NUL (the blank group's key) or a backslash breaks it.
        const blank = groupRows([{ Id: "x1", Industry: null }], { path: "Industry", kind: "text" })[0];
        const odd = { key: 'a\\b "c"', label: "odd", rows: [record("o1", 1)] };
        const state = layoutGroupedPage([blank, odd], [...blank.rows, ...odd.rows], {
            keyField: "Id",
            collapsed: new Set(),
            page: 1,
            perPage: 10,
            totalColumns: [],
            showGrandTotal: false
        });
        const headers = state.rows.filter((row) => row.fgridRowKind === "group");
        headers.forEach((row) => {
            expect(row.Id).toMatch(/^[\w:%.!~*'()-]+$/);
            expect(isSyntheticKey(row.Id)).toBe(true);
        });
        // The toggle still reads the group's own key.
        expect(headers.map((row) => row.fgridGroupKey)).toEqual([blank.key, odd.key]);
    });

    it("ends every page with the grand total, which covers every matched row", () => {
        [1, 2, 3].forEach((page) => {
            const { rows } = layout(page);
            const last = rows[rows.length - 1];
            expect(last.Id).toBe(TOTAL_ROW_KEY);
            expect(last.fgridTotal__Amount__1).toBe(336);
        });
    });

    it("cuts pages by records and puts each group's header above its rows", () => {
        expect(ids(layout(1))).toEqual([hdr("A"), "a1", "a2", "a3", TOTAL_ROW_KEY]);
        expect(ids(layout(2))).toEqual([hdr("B"), "b1", "b2", hdr("C"), "c1", TOTAL_ROW_KEY]);
    });

    it("repeats a continued group's header, and runs row numbers on past earlier totals", () => {
        const last = layout(3);
        expect(ids(last)).toEqual([hdr("C"), "c2", TOTAL_ROW_KEY]);
        expect(last).toMatchObject({
            page: 3,
            totalPages: 3,
            totalRows: 7,
            firstRow: 7,
            lastRow: 7,
            isFirstPage: false,
            isLastPage: true,
            renderedOffset: 11,
            pagedRecordCount: 7
        });
    });

    it("gives a collapsed group's records no slots", () => {
        const collapsed = new Set(["B"]);
        expect(ids(layout(1, { collapsed }))).toEqual([hdr("A"), "a1", "a2", "a3", TOTAL_ROW_KEY]);
        const second = layout(2, { collapsed });
        expect(ids(second)).toEqual([hdr("B"), hdr("C"), "c1", "c2", TOTAL_ROW_KEY]);
        expect(second).toMatchObject({ totalPages: 2, totalRows: 5 });
        expect(second.rows[0].fgridCollapsed).toBe(true);
        expect(second.rows[1].fgridCollapsed).toBe(false);
    });

    it("puts every header on one page when every group is collapsed", () => {
        const state = layout(1, { collapsed: new Set(["A", "B", "C"]) });
        expect(ids(state)).toEqual([hdr("A"), hdr("B"), hdr("C"), TOTAL_ROW_KEY]);
        expect(state).toMatchObject({ totalRows: 0, totalPages: 1, firstRow: 0, lastRow: 0, isLastPage: true });
    });

    it("labels headers with their counts and totals every row of the group", () => {
        const state = layout(1, { collapsed: new Set(["A"]) });
        const header = state.rows[0];
        expect(header).toMatchObject({
            Id: hdr("A"),
            fgridRowKind: "group",
            fgridGroupKey: "A",
            fgridGroupLabel: "Alpha (3)",
            fgridCollapsed: true,
            fgridTotal__Amount__1: 6
        });
        const total = layout(3).rows.at(-1);
        expect(total).toMatchObject({
            Id: TOTAL_ROW_KEY,
            fgridRowKind: "total",
            fgridGroupLabel: "Grand Total (7)",
            fgridTotal__Amount__1: 336
        });
    });

    it("names the group without its count, for the chevron's label", () => {
        expect(layout(1).rows[0].fgridGroupName).toBe("Alpha");
    });

    it("shows a zero total on a group whose values are all blank", () => {
        const blanks = [record("x1", null), record("x2", "")];
        const state = layoutGroupedPage([{ key: "X", label: "X", rows: blanks }], blanks, {
            keyField: "Id",
            page: 1,
            perPage: 5,
            totalColumns,
            showGrandTotal: true
        });
        expect(state.rows[0]).toMatchObject({ fgridTotal__Amount__1: 0, fgridTotalShown__Amount__1: true });
        expect(layout(1).rows[0]).toMatchObject({ fgridTotalShown__Amount__1: true });
        const zero = [record("z1", 0)];
        const zeroState = layoutGroupedPage([{ key: "Z", label: "Z", rows: zero }], zero, {
            keyField: "Id",
            page: 1,
            perPage: 5,
            totalColumns,
            showGrandTotal: false
        });
        expect(zeroState.rows[0]).toMatchObject({ fgridTotal__Amount__1: 0, fgridTotalShown__Amount__1: true });
    });

    it("adds the fields synthetic rows need to every synthetic row", () => {
        const state = layout(3, { syntheticFields: { fgridCellClass: "x" } });
        expect(state.rows.filter((row) => isSyntheticKey(row.Id)).map((row) => row.fgridCellClass)).toEqual(["x", "x"]);
        expect(state.rows.find((row) => row.Id === "c2").fgridCellClass).toBeUndefined();
    });

    it("shows only the grand total when totals are on without grouping", () => {
        const first = layoutGroupedPage(null, all, {
            keyField: "Id",
            page: 1,
            perPage: 5,
            totalColumns,
            showGrandTotal: true
        });
        expect(ids(first)).toEqual(["a1", "a2", "a3", "b1", "b2", TOTAL_ROW_KEY]);
        const last = layoutGroupedPage(null, all, {
            keyField: "Id",
            page: 2,
            perPage: 5,
            totalColumns,
            showGrandTotal: true
        });
        expect(ids(last)).toEqual(["c1", "c2", TOTAL_ROW_KEY]);
    });

    it("leaves out the grand total when it is off or nothing matched", () => {
        expect(ids(layout(3, { showGrandTotal: false }))).toEqual([hdr("C"), "c2"]);
        const empty = layoutGroupedPage([], [], {
            keyField: "Id",
            page: 1,
            perPage: 3,
            totalColumns,
            showGrandTotal: true
        });
        expect(empty.rows).toEqual([]);
        expect(empty).toMatchObject({ totalRows: 0, totalPages: 1, firstRow: 0 });
    });

    it("lays out a scroll window as page one", () => {
        const state = layout(1, { perPage: 4 });
        expect(ids(state)).toEqual([hdr("A"), "a1", "a2", "a3", hdr("B"), "b1", TOTAL_ROW_KEY]);
        expect(state.isLastPage).toBe(false);
    });

    it("clamps a page past the end", () => {
        expect(layout(9).page).toBe(3);
    });

    it("uses the key field for synthetic keys", () => {
        const state = layoutGroupedPage(groups, all, {
            keyField: "Code",
            page: 1,
            perPage: 3,
            totalColumns,
            showGrandTotal: true
        });
        expect(state.rows[0].Code).toBe(hdr("A"));
    });
});

describe("isSyntheticKey", () => {
    it("knows group header and grand-total keys from record keys", () => {
        expect(isSyntheticKey(`${GROUP_ROW_PREFIX}x`)).toBe(true);
        expect(isSyntheticKey(TOTAL_ROW_KEY)).toBe(true);
        expect(isSyntheticKey("001xx")).toBe(false);
        expect(isSyntheticKey(null)).toBe(false);
        expect(isSyntheticKey("__fgrid")).toBe(false);
        expect(isSyntheticKey(42)).toBe(false);
    });
});

describe("grouping options", () => {
    const spec = {
        path: "Stage",
        kind: "picklist",
        options: [
            { value: "A", label: "A" },
            { value: "B", label: "B" },
            { value: "C", label: "C" }
        ]
    };
    const rows = [
        { Id: "r1", Stage: "C", Amount: 1 },
        { Id: "r2", Stage: "A", Amount: 2 },
        { Id: "r3", Stage: "A", Amount: 3 },
        { Id: "r4", Stage: null, Amount: 4 },
        { Id: "r5", Stage: "Z", Amount: 5 }
    ];
    const labels = (groups) => groups.map((group) => group.label);
    const ids = (state) => state.rows.map((row) => row.Id);
    const hdr = (key) => `${GROUP_ROW_PREFIX}${encodeURIComponent(key)}`;
    const totalColumns = [{ columnKey: "Amount__1", path: "Amount", kind: "Sum" }];

    it("orders groups descending, keeping blanks last", () => {
        expect(labels(groupRows(rows, spec))).toEqual(["A", "C", "Z", "-"]);
        expect(labels(groupRows(rows, spec, { order: "Descending" }))).toEqual(["Z", "C", "A", "-"]);
    });

    it("shows only the listed values, in list order, under Custom", () => {
        const groups = groupRows(rows, spec, { order: "Custom", customOrder: ["C", "Gone", "A"] });
        expect(labels(groups)).toEqual(["C", "A", "-"]);
        expect(groups.flatMap((group) => group.rows).map((row) => row.Id)).not.toContain("r5");
    });

    it("orders Custom with no list as Ascending", () => {
        expect(labels(groupRows(rows, spec, { order: "Custom", customOrder: [] }))).toEqual(["A", "C", "Z", "-"]);
        expect(labels(groupRows(rows, spec, { order: "Custom", customOrder: null }))).toEqual(["A", "C", "Z", "-"]);
    });

    it("applies Custom only to picklists", () => {
        const text = { path: "Stage", kind: "text" };
        expect(labels(groupRows(rows, text, { order: "Custom", customOrder: ["Z"] }))).toEqual(["A", "C", "Z", "-"]);
    });

    it("renames and hides the blank group", () => {
        expect(labels(groupRows(rows, spec, { blankLabel: "No stage" })).pop()).toBe("No stage");
        const hidden = groupRows(rows, spec, { hideBlank: true });
        expect(labels(hidden)).toEqual(["A", "C", "Z"]);
        expect(hidden.flatMap((group) => group.rows).map((row) => row.Id)).not.toContain("r4");
    });

    it("adds empty picklist groups", () => {
        const groups = groupRows(rows, spec, { includeEmpty: true });
        expect(labels(groups)).toEqual(["A", "B", "C", "Z", "-"]);
        expect(groups[1].rows).toEqual([]);
        const custom = groupRows(rows, spec, { includeEmpty: true, order: "Custom", customOrder: ["C"] });
        expect(labels(custom)).toEqual(["C", "-"]);
    });

    it("marks only an empty group's header as empty, not a collapsed one's", () => {
        const groups = groupRows(rows, spec, { includeEmpty: true });
        const { rows: drawn } = layoutGroupedPage(groups, rows, {
            keyField: "Id",
            collapsed: new Set(["A"]),
            page: 1,
            perPage: 10
        });
        const empty = drawn.filter((row) => row.fgridGroupEmpty).map((row) => row.fgridGroupKey);
        expect(empty).toEqual(["B"]);
    });

    it("places an empty group's header like a collapsed one", () => {
        const groups = [
            { key: "A", label: "A", rows: [{ Id: "a1", Amount: 1 }] },
            { key: "B", label: "B", rows: [] },
            { key: "C", label: "C", rows: [{ Id: "c1", Amount: 2 }] }
        ];
        const all = [...groups[0].rows, ...groups[2].rows];
        const layout = (page) =>
            layoutGroupedPage(groups, all, { keyField: "Id", page, perPage: 1, totalColumns, showGrandTotal: true });
        expect(ids(layout(1))).toEqual([hdr("A"), "a1", TOTAL_ROW_KEY]);
        expect(ids(layout(2))).toEqual([hdr("B"), hdr("C"), "c1", TOTAL_ROW_KEY]);
        expect(layout(1).totalPages).toBe(2);
        // Empty, not collapsed: its chevron still reads as open.
        expect(layout(2).rows[0].fgridCollapsed).toBe(false);
    });

    it("leaves counts out of the labels when asked", () => {
        const groups = [{ key: "A", label: "A", rows: [{ Id: "a1", Amount: 1 }] }];
        const state = layoutGroupedPage(groups, groups[0].rows, {
            keyField: "Id",
            page: 1,
            perPage: 5,
            totalColumns,
            showGrandTotal: true,
            showCounts: false
        });
        expect(state.rows.map((row) => row.fgridGroupLabel)).toEqual(["A", undefined, "Grand Total"]);
    });

    it("links lookup headers", () => {
        const groups = [{ key: "001A", label: "Acme", rows: [{ Id: "x1" }] }];
        const state = layoutGroupedPage(groups, groups[0].rows, {
            keyField: "Id",
            page: 1,
            perPage: 5,
            groupUrls: true
        });
        expect(state.rows[0].fgridGroupUrl).toBe("/001A");
        const plain = layoutGroupedPage(groups, groups[0].rows, { keyField: "Id", page: 1, perPage: 5 });
        expect(plain.rows[0].fgridGroupUrl).toBeUndefined();
    });

    it("leaves the blank lookup group unlinked", () => {
        const lookup = { path: "AccountId", kind: "lookup", labelPath: "Account.Name" };
        const people = [
            { Id: "c1", AccountId: "001A", Account: { Name: "Acme" } },
            { Id: "c2", AccountId: null }
        ];
        const state = layoutGroupedPage(groupRows(people, lookup), people, {
            keyField: "Id",
            page: 1,
            perPage: 5,
            groupUrls: true
        });
        const headers = state.rows.filter((row) => row.fgridRowKind === "group");
        expect(headers.map((row) => row.fgridGroupUrl)).toEqual(["/001A", undefined]);
    });

    it("reads a Custom list naming none of the picklist's values as no list", () => {
        // Saved for another picklist before Group By moved here.
        const groups = groupRows(rows, spec, { order: "Custom", customOrder: ["Prospecting", "Closed Won"] });
        expect(labels(groups)).toEqual(["A", "C", "Z", "-"]);
    });

    it("totals the shown groups only", () => {
        const groups = groupRows(rows, spec, { hideBlank: true });
        const state = layoutGroupedPage(groups, rows, {
            keyField: "Id",
            page: 1,
            perPage: 10,
            totalColumns,
            showGrandTotal: true
        });
        expect(state.rows[state.rows.length - 1].fgridTotal__Amount__1).toBe(11);
        expect(state.recordCount).toBe(4);
    });

    it("counts blanks as zero when asked", () => {
        expect(aggregate([4, null, 2], "Average", { blanksAsZero: true })).toBe(2);
        expect(aggregate([4, null], "Count", { blanksAsZero: true })).toBe(2);
        expect(aggregate([4, null], "Sum", { blanksAsZero: true })).toBe(4);
        expect(
            totalsFor([{ v: 4 }, { v: null }], [{ columnKey: "k", path: "v", kind: "Average", blanksAsZero: true }])
        ).toEqual({
            k: 2
        });
    });
});
