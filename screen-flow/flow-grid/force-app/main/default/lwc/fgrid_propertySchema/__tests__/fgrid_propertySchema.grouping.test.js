import { CONTROL, DEFAULTS, SECTIONS, resolveSection } from "c/fgrid_propertySchema";

const section = () => SECTIONS.find((candidate) => candidate.name === "grouping");
const context = {
    groupableColumns: [
        { label: "Industry", value: "Industry", isDate: false },
        { label: "Close Date", value: "CloseDate", isDate: true }
    ],
    fiscalAvailable: true
};
const shown = (values, ctx = context) => resolveSection(section(), values, ctx);
const control = (values, property, ctx) => shown(values, ctx).find((candidate) => candidate.property === property);

describe("Grouping and Totals section", () => {
    it("sits right after Table Display", () => {
        const names = SECTIONS.map((candidate) => candidate.name);
        expect(names.indexOf("grouping")).toBe(names.indexOf("display") + 1);
        expect(section().label).toBe("Grouping and Totals");
    });

    it("offers the grid's groupable columns, with None first", () => {
        const groupBy = control({}, "groupByField");
        expect(groupBy).toMatchObject({ type: CONTROL.SELECT, label: "Group By" });
        expect(groupBy.options).toEqual([
            { label: "None", value: "" },
            { label: "Industry", value: "Industry" },
            { label: "Close Date", value: "CloseDate" }
        ]);
        expect(groupBy.help).toBe(
            "Splits the rows into collapsible groups by this column's value. The column can be hidden."
        );
    });

    it("shows Group Dates By only for a date column", () => {
        expect(control({ groupByField: "Industry" }, "groupDatesBy")).toBeUndefined();
        const dates = control({ groupByField: "CloseDate" }, "groupDatesBy");
        expect(dates).toMatchObject({ type: CONTROL.SELECT, label: "Group Dates By" });
        expect(dates.options.map((option) => option.label)).toEqual([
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
    });

    it("leaves out the fiscal options when the org's fiscal year can't be used", () => {
        const dates = control({ groupByField: "CloseDate" }, "groupDatesBy", { ...context, fiscalAvailable: false });
        expect(dates.options.map((option) => option.value)).not.toContain("FiscalQuarter");
        expect(dates.options.map((option) => option.value)).not.toContain("FiscalYear");
        expect(dates.options).toHaveLength(7);
    });

    it("shows Start Groups Collapsed only once Group By is set", () => {
        expect(control({}, "groupsStartCollapsed")).toBeUndefined();
        expect(control({ groupByField: "Industry" }, "groupsStartCollapsed")).toMatchObject({
            type: CONTROL.CHECKBOX,
            label: "Start Groups Collapsed"
        });
    });

    it("works with no context, offering only None", () => {
        expect(control({}, "groupByField", null).options).toEqual([{ label: "None", value: "" }]);
    });

    it("offers Show Grand Total, on unless the admin turns it off", () => {
        // Also offered ungrouped: a column total alone still draws the grand total.
        expect(control({}, "showGrandTotal")).toMatchObject({ type: CONTROL.CHECKBOX, label: "Show Grand Total" });
        expect(DEFAULTS.showGrandTotal).toBe(true);
    });
});

describe("grouping options", () => {
    const STAGES = [
        { label: "Prospecting", value: "Prospecting" },
        { label: "Closed Won", value: "Closed Won" }
    ];
    const rich = {
        groupableColumns: [
            { label: "Industry", value: "Industry", isDate: false },
            { label: "Close Date", value: "CloseDate", isDate: true },
            { label: "Stage", value: "StageName", isPicklist: true, picklistOptions: STAGES },
            { label: "Account", value: "AccountId", isLookup: true }
        ],
        fiscalAvailable: true
    };
    const has = (values, property) => Boolean(control(values, property, rich));
    const order = (values) => control(values, "groupOrder", rich).options.map((option) => option.value);

    it("lists the controls in order once a column is grouped", () => {
        expect(shown({ groupByField: "StageName", groupOrder: "Custom" }, rich).map((item) => item.property)).toEqual([
            "groupByField",
            "groupOrder",
            "groupCustomOrder",
            "showBlankGroup",
            "blankGroupLabel",
            "showGroupCounts",
            "allowGroupCollapse",
            "groupsStartCollapsed",
            "showEmptyGroups",
            "showGrandTotal"
        ]);
    });

    it("hides the group options until a column is grouped", () => {
        ["groupOrder", "blankGroupLabel", "showBlankGroup", "showGroupCounts", "allowGroupCollapse"].forEach(
            (property) => expect(has({}, property)).toBe(false)
        );
        expect(control({ groupByField: "Industry" }, "groupOrder", rich)).toMatchObject({
            type: CONTROL.SELECT,
            label: "Group Order",
            help: "Custom lets you choose the order and hide values. Available for picklist columns."
        });
        expect(control({ groupByField: "Industry" }, "blankGroupLabel", rich)).toMatchObject({
            type: CONTROL.TEXT,
            label: "Label for Ungrouped Records"
        });
        expect(control({ groupByField: "Industry" }, "showBlankGroup", rich)).toMatchObject({
            type: CONTROL.CHECKBOX,
            label: "Show Ungrouped Records",
            help: "Turn off to leave out records with nothing in the Group By column, as a filter would."
        });
        expect(control({ groupByField: "Industry" }, "showGroupCounts", rich)).toMatchObject({
            label: "Show Group Counts"
        });
        expect(control({ groupByField: "Industry" }, "allowGroupCollapse", rich)).toMatchObject({
            label: "Allow Collapsing"
        });
    });

    it("offers Custom only for a picklist column", () => {
        expect(order({ groupByField: "Industry" })).toEqual(["Ascending", "Descending"]);
        expect(order({ groupByField: "AccountId" })).toEqual(["Ascending", "Descending"]);
        expect(order({ groupByField: "StageName" })).toEqual(["Ascending", "Descending", "Custom"]);
    });

    it("shows a saved Custom as Ascending once the column isn't a picklist, as the grid reads it", () => {
        const saved = (groupByField, groupOrder) => control({ groupByField, groupOrder }, "groupOrder", rich).value;
        expect(saved("Industry", "Custom")).toBe("Ascending");
        expect(saved("StageName", "Custom")).toBe("Custom");
        expect(saved("Industry", "Descending")).toBe("Descending");
    });

    it("shows Custom Group Order only for Custom on a picklist, with its values", () => {
        expect(has({ groupByField: "StageName" }, "groupCustomOrder")).toBe(false);
        expect(has({ groupByField: "Industry", groupOrder: "Custom" }, "groupCustomOrder")).toBe(false);
        const custom = control({ groupByField: "StageName", groupOrder: "Custom" }, "groupCustomOrder", rich);
        expect(custom).toMatchObject({ type: CONTROL.ORDERED_VALUES, label: "Custom Group Order" });
        expect(custom.options).toEqual(STAGES);
    });

    it("reads an unset custom order as every value, in picklist order", () => {
        const custom = control({ groupByField: "StageName", groupOrder: "Custom" }, "groupCustomOrder", rich);
        expect(custom.orderedValues).toEqual(["Prospecting", "Closed Won"]);
        const saved = control(
            { groupByField: "StageName", groupOrder: "Custom", groupCustomOrder: '["Closed Won"]' },
            "groupCustomOrder",
            rich
        );
        expect(saved.orderedValues).toEqual(["Closed Won"]);
    });

    it("reads a custom order saved for another picklist as every value", () => {
        const stale = control(
            { groupByField: "StageName", groupOrder: "Custom", groupCustomOrder: '["Energy","Retail"]' },
            "groupCustomOrder",
            rich
        );
        expect(stale.orderedValues).toEqual(["Prospecting", "Closed Won"]);
    });

    it("offers Show Groups With No Records only for a picklist column", () => {
        expect(has({ groupByField: "Industry" }, "showEmptyGroups")).toBe(false);
        expect(control({ groupByField: "StageName" }, "showEmptyGroups", rich)).toMatchObject({
            type: CONTROL.CHECKBOX,
            label: "Show Groups With No Records",
            help: "Adds a header for every picklist value, even ones with no records."
        });
    });

    it("shows Link Lookup Headers only for a lookup column", () => {
        expect(has({ groupByField: "Industry" }, "linkGroupHeaders")).toBe(false);
        expect(control({ groupByField: "AccountId" }, "linkGroupHeaders", rich)).toMatchObject({
            type: CONTROL.CHECKBOX,
            label: "Link Lookup Headers"
        });
    });

    it("hides Label for Ungrouped Records when those records are left out", () => {
        expect(has({ groupByField: "Industry", showBlankGroup: false }, "blankGroupLabel")).toBe(false);
        expect(has({ groupByField: "Industry", showBlankGroup: true }, "blankGroupLabel")).toBe(true);
    });

    it("hides Start Groups Collapsed when collapsing is off", () => {
        expect(has({ groupByField: "Industry", allowGroupCollapse: false }, "groupsStartCollapsed")).toBe(false);
        expect(has({ groupByField: "Industry", allowGroupCollapse: true }, "groupsStartCollapsed")).toBe(true);
    });

    it("defaults the new options", () => {
        expect(DEFAULTS).toMatchObject({
            groupOrder: "Ascending",
            blankGroupLabel: "-",
            showGroupCounts: true,
            allowGroupCollapse: true,
            showBlankGroup: true
        });
    });
});
