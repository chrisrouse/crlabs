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
