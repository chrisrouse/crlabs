import {
    buildColumns,
    dataRowClassFields,
    filterKindFor,
    groupSpecFor,
    parseRowActions,
    syntheticRowFields,
    totalColumnsOf,
    withGrouping,
    withRowActionColumn
} from "c/fgrid_gridModel";

const FIELDS = ["Name", "Amount", "Quantity", "Percent_Test__c", "Industry", "Status__c"];
const CONFIG = {
    Amount: { type: "currency", total: "Sum" },
    Quantity: { type: "number", total: "Count" },
    Percent_Test__c: { total: "Average" },
    Industry: { colorMode: "column", columnColor: "#ba0517" },
    Status__c: {
        colorMode: "conditional",
        format: [{ color: "#2e844a", conditions: [{ field: "Status__c", operator: "equals", value: "Paid" }] }]
    }
};
const columns = () => buildColumns(FIELDS, CONFIG);
const byField = (list, field) => list.find((column) => column.fgridField === field);

describe("withGrouping", () => {
    it("leaves columns untouched when grouping is off", () => {
        const plain = columns();
        expect(withGrouping(plain, CONFIG, { active: false })).toEqual(columns());
    });

    it("leads with the group column", () => {
        const [first] = withGrouping(columns(), CONFIG, { active: true });
        expect(first).toMatchObject({
            columnKey: "fgridGroup",
            type: "fgridGroupHeader",
            fieldName: "fgridGroupLabel",
            label: "",
            initialWidth: 200,
            hideDefaultActions: true,
            sortable: false
        });
    });

    it("turns a totalled currency column into the number type that shows a total", () => {
        const amount = byField(withGrouping(columns(), CONFIG, { active: true }), "Amount");
        const key = amount.columnKey;
        expect(amount.type).toBe("fgridNumber");
        expect(amount.fgridTotalKind).toBe("Sum");
        expect(amount.cellAttributes.alignment).toBe("right");
        expect(amount.typeAttributes).toMatchObject({
            formatStyle: "currency",
            totalPrefix: "Sum",
            isCount: false,
            total: { fieldName: `fgridTotal__${key}` },
            totalShown: { fieldName: `fgridTotalShown__${key}` },
            isSynthetic: { fieldName: "fgridSyntheticRow" }
        });
    });

    it("formats a Count as a plain number", () => {
        const quantity = byField(withGrouping(columns(), CONFIG, { active: true }), "Quantity");
        expect(quantity.type).toBe("fgridNumber");
        expect(quantity.typeAttributes).toMatchObject({ formatStyle: "decimal", totalPrefix: "Count", isCount: true });
    });

    it("keeps a percent column's own type and adds its total", () => {
        const percent = byField(withGrouping(columns(), CONFIG, { active: true }), "Percent_Test__c");
        expect(percent.type).toBe("fgridPercent");
        expect(percent.typeAttributes.totalPrefix).toBe("Avg");
    });

    it("ignores a total on a column that isn't a number", () => {
        const config = { ...CONFIG, Industry: { total: "Sum" } };
        const industry = byField(withGrouping(buildColumns(FIELDS, config), config, { active: true }), "Industry");
        expect(industry.type).not.toBe("fgridNumber");
        expect(industry.fgridTotalKind).toBeUndefined();
    });

    it("points every cell's class at a row field, keeping a column color for record rows", () => {
        const grouped = withGrouping(columns(), CONFIG, { active: true });
        grouped.forEach((column) => expect(column.cellAttributes.class).toEqual({ fieldName: expect.any(String) }));

        const industry = byField(grouped, "Industry");
        const original = byField(columns(), "Industry").cellAttributes.class;
        expect(typeof original).toBe("string");
        expect(industry.fgridDataClass).toBe(original);
        expect(industry.cellAttributes.class).toEqual({ fieldName: `fgridCellClass__${industry.columnKey}` });

        const status = byField(grouped, "Status__c");
        expect(status.cellAttributes.class).toEqual({ fieldName: byField(columns(), "Status__c").fgridFormatKey });
    });

    it("keeps row actions off header and total rows", () => {
        const actions = parseRowActions([
            { type: "Flow", label: "Edit", name: "edit" },
            { type: "Remove", label: "Remove", name: "remove" }
        ]);
        const withActions = withRowActionColumn(columns(), { actions, display: "ButtonMenu" });
        const grouped = withGrouping(withActions, CONFIG, { active: true });

        const button = grouped.find((column) => column.type === "button");
        expect(button.typeAttributes.disabled).toEqual({ fieldName: "fgridSyntheticRow" });

        const menu = grouped.find((column) => column.type === "action");
        const offered = (row) => {
            let result;
            menu.typeAttributes.rowActions(row, (list) => {
                result = list;
            });
            return result;
        };
        expect(offered({ fgridRowKind: "group" })).toEqual([]);
        expect(offered({ fgridRowKind: "total" })).toEqual([]);
        expect(offered({ Id: "001" }).map((action) => action.name)).toEqual(["remove"]);
    });
});

describe("totalColumnsOf", () => {
    it("lists the totalled columns for the layout", () => {
        const grouped = withGrouping(columns(), CONFIG, { active: true });
        expect(totalColumnsOf(grouped)).toEqual([
            { columnKey: byField(grouped, "Amount").columnKey, path: "Amount", kind: "Sum", blanksAsZero: false },
            { columnKey: byField(grouped, "Quantity").columnKey, path: "Quantity", kind: "Count", blanksAsZero: false },
            {
                columnKey: byField(grouped, "Percent_Test__c").columnKey,
                path: "Percent_Test__c",
                kind: "Average",
                blanksAsZero: false
            }
        ]);
    });
});

describe("syntheticRowFields", () => {
    it("styles the label and total cells and blanks every other cell", () => {
        const grouped = withGrouping(columns(), CONFIG, { active: true });
        const fields = syntheticRowFields(grouped);
        expect(fields.fgridSyntheticRow).toBe(true);
        expect(fields.fgridCellClass__fgridGroup).toBe("fgrid-synthetic-row");
        expect(fields[`fgridCellClass__${byField(grouped, "Amount").columnKey}`]).toBe("fgrid-synthetic-row");
        expect(fields[`fgridCellClass__${byField(grouped, "Name").columnKey}`]).toBe(
            "fgrid-synthetic-row fgrid-synthetic-blank"
        );
        expect(fields[byField(columns(), "Status__c").fgridFormatKey]).toBe(
            "fgrid-synthetic-row fgrid-synthetic-blank"
        );
    });
});

describe("dataRowClassFields", () => {
    it("carries a fixed column color to record rows", () => {
        const grouped = withGrouping(columns(), CONFIG, { active: true });
        const industry = byField(grouped, "Industry");
        expect(dataRowClassFields(grouped)).toEqual({
            [`fgridCellClass__${industry.columnKey}`]: industry.fgridDataClass
        });
    });
});

describe("groupSpecFor", () => {
    const describeByPath = {
        StageName: {
            fieldPath: "StageName",
            dataType: "PICKLIST",
            picklistOptions: [
                { label: "Prospecting", value: "Prospecting" },
                { label: "Won", value: "Closed Won" }
            ]
        }
    };
    const built = (fields, config = {}, options = {}) => buildColumns(fields, config, options);

    it("groups a picklist by its values, in the field's order", () => {
        const [stage] = built(["StageName"], {}, { describeByPath });
        expect(groupSpecFor(stage)).toEqual({
            path: "StageName",
            kind: "picklist",
            options: describeByPath.StageName.picklistOptions
        });
    });

    it("groups a lookup by its Id, labeled by the parent's name", () => {
        const [parent] = built(["ParentId"], { ParentId: { type: "fgridLookup" } });
        expect(groupSpecFor(parent)).toMatchObject({
            path: "ParentId",
            kind: "lookup",
            labelPath: parent.fgridTextField
        });
    });

    it("groups dates by the chosen period, Day by default", () => {
        const [close] = built(["CloseDate"]);
        expect(groupSpecFor(close)).toEqual({ path: "CloseDate", kind: "date", dateMode: "Day" });
        expect(groupSpecFor(close, "FiscalYear").dateMode).toBe("FiscalYear");
    });

    it("groups checkboxes and text", () => {
        expect(groupSpecFor(built(["IsActive"])[0]).kind).toBe("checkbox");
        expect(groupSpecFor(built(["Industry"])[0])).toEqual({ path: "Industry", kind: "text" });
        expect(groupSpecFor(built(["Name"], {}, { linkNameField: true })[0])).toEqual({ path: "Name", kind: "text" });
    });

    it("refuses columns that can't be grouped", () => {
        expect(groupSpecFor(built(["Amount"])[0])).toBeNull();
        expect(groupSpecFor(built(["Percent_Test__c"])[0])).toBeNull();
        expect(groupSpecFor(built(["Tags__c"], { Tags__c: { type: "fgridMultiPicklist" } })[0])).toBeNull();
        expect(groupSpecFor(built(["Notes__c"], { Notes__c: { type: "fgridRichText" } })[0])).toBeNull();
        expect(groupSpecFor(undefined)).toBeNull();
    });
});

describe("a totalled number column still edits and filters as a number", () => {
    const grouped = () => withGrouping(columns(), CONFIG, { active: true });

    it("edits currency in cents and numbers in any step, as the standard editors do", () => {
        expect(byField(grouped(), "Amount").typeAttributes.step).toBe(0.01);
        expect(byField(grouped(), "Quantity").typeAttributes.step).toBe("any");
    });

    it("keeps a step the admin chose", () => {
        const config = { ...CONFIG, Amount: { ...CONFIG.Amount, step: 5 } };
        const amount = byField(withGrouping(buildColumns(FIELDS, config), config, { active: true }), "Amount");
        expect(amount.typeAttributes.step).toBe(5);
    });

    it("filters with number operators", () => {
        expect(filterKindFor(byField(grouped(), "Amount"))).toBe("number");
        expect(filterKindFor(byField(grouped(), "Quantity"))).toBe("number");
    });
});

describe("grouping options on the columns", () => {
    it("passes the header link and collapsing to the group column", () => {
        const [group] = withGrouping(columns(), CONFIG, { active: true, collapsible: false, linkTarget: "_blank" });
        expect(group.typeAttributes).toMatchObject({
            url: { fieldName: "fgridGroupUrl" },
            target: "_blank",
            collapsible: false,
            empty: { fieldName: "fgridGroupEmpty" }
        });
        const [plain] = withGrouping(columns(), CONFIG, { active: true });
        expect(plain.typeAttributes).toMatchObject({ collapsible: true, target: null });
    });

    it("marks blanks-as-zero on a totalled column", () => {
        const config = { ...CONFIG, Amount: { type: "currency", total: "Average", totalBlanksAsZero: true } };
        const totals = totalColumnsOf(withGrouping(buildColumns(FIELDS, config), config, { active: true }));
        expect(totals.find((total) => total.path === "Amount")).toMatchObject({ kind: "Average", blanksAsZero: true });
        expect(totals.find((total) => total.path === "Quantity").blanksAsZero).toBe(false);
    });
});
