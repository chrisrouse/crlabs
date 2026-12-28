import {
    buildColumns,
    parseHeaderActions,
    headerActionState,
    splitHeaderActions,
    headerActionIcon,
    EXPORT_FORMATS,
    HEADER_ACTION_DEFAULT_LABELS,
    flowOutcomeMessage,
    plainTextOf,
    buildSampleRows,
    inferType,
    defaultLabel,
    searchRows,
    filterRows,
    filterKindFor,
    isFilterActive,
    describeFilter,
    resolveDateValue,
    parseRelativeDate,
    dateValueLabel,
    normalizeFilter,
    matchesFilter,
    operatorsFor,
    defaultOperatorFor,
    FILTER_KIND,
    FILTER_OPERATOR,
    paginationItems,
    rowsPerPageOptions,
    buildRows,
    imageOf,
    linkOf,
    sortRows,
    BLANKS_FIRST_ACTION_NAME,
    PICKLIST_SELECTED_SUFFIX,
    PICKLIST_OPTIONS_SUFFIX,
    PICKLIST_LOCKED_SUFFIX,
    MASTER_RECORD_TYPE_ID,
    withRowActionColumn,
    parseRowActions,
    ROW_ACTION_NAME,
    parseFieldList,
    ringArc,
    visibleColumns,
    parseColumnConfig,
    PERCENT_TYPE
} from "c/fgrid_gridModel";

describe("a Hidden column", () => {
    const config = { Industry: { hidden: true } };

    it("stays in the column list, marked, and out of the datatable's copy", () => {
        const columns = buildColumns(["Name", "Industry"], config);
        expect(columns.map((column) => column.fieldName)).toEqual(["Name", "Industry"]);
        expect(columns[1].fgridHidden).toBe(true);
        expect(visibleColumns(columns).map((column) => column.fieldName)).toEqual(["Name"]);
    });

    it("hands back the same array when nothing is hidden", () => {
        // Callers memoize on identity; a new array would reset the datatable's widths.
        const columns = buildColumns(["Name"], {});
        expect(visibleColumns(columns)).toBe(columns);
    });

    it("is still searched, and its value is still on every row", () => {
        const columns = buildColumns(["Name", "Industry"], config);
        const rows = buildRows(
            [
                { Id: "1", Name: "Acme", Industry: "Energy" },
                { Id: "2", Name: "Globex", Industry: "Retail" }
            ],
            columns
        );
        expect(rows[0].Industry).toBe("Energy");
        expect(searchRows(rows, columns, "retail").map((row) => row.Name)).toEqual(["Globex"]);
    });
});

describe("columns know their field", () => {
    it("keeps the field on the column even when fieldName is repointed", () => {
        // The Studio drags a preview column by this, and a link or lookup
        // column's fieldName is a synthetic row field.
        const [column] = buildColumns(["Owner.Name"], {});
        expect(column.fgridField).toBe("Owner.Name");
    });
});

describe("the progress bar display", () => {
    const bar = (attrs = {}) => buildColumns(["Complete"], { Complete: { type: "fgridProgressBar", ...attrs } })[0];
    const rowsFor = (records, attrs = {}) => buildRows(records, [bar(attrs)]);

    it("renders the blueprint's classes, with thickness as the size modifier", () => {
        expect(bar().typeAttributes.barClass).toBe("slds-progress-bar slds-progress-bar_medium");
        expect(bar({ progressThickness: "x-small" }).typeAttributes.barClass).toContain("slds-progress-bar_x-small");
        expect(bar({ progressShape: "circular" }).typeAttributes.barClass).toContain("slds-progress-bar_circular");
    });

    it("paints the fill with the column's picked color, inline", () => {
        const colored = bar({ colorMode: "column", columnColor: "#AD1071" });
        const [row] = buildRows([{ Id: "1", Complete: 25 }], [colored]);
        expect(colored.typeAttributes.fillClass).toBe("slds-progress-bar__value");
        expect(row.Complete__fgridProgressStyle).toBe("width: 25%; background: #ad1071");
    });

    it("recolors the fill, not the cell, for the rows a rule matches", () => {
        const ruled = bar({
            colorMode: "conditional",
            format: [{ color: "#ba0517", conditions: [{ field: "Complete", operator: "lessThan", value: 30 }] }]
        });
        expect(ruled.cellAttributes?.class).toBeUndefined();
        const [low, high] = buildRows(
            [
                { Id: "1", Complete: 20 },
                { Id: "2", Complete: 80 }
            ],
            [ruled]
        );
        expect(low.Complete__fgridProgressStyle).toBe("width: 20%; background: #ba0517");
        expect(high.Complete__fgridProgressStyle).toBe("width: 80%");
    });

    it("turns an old Theme into the matching fill color", () => {
        const [row] = buildRows([{ Id: "1", Complete: 50 }], [bar({ progressTheme: "success" })]);
        expect(row.Complete__fgridProgressStyle).toBe("width: 50%; background: #2e844a");
    });

    it("takes a stored percent as-is, NOT as a fraction", () => {
        // A Salesforce Percent field stores 25 for 25%, which is already what
        // a gauge wants. The datatable's own `percent` type needs 0.25 and we
        // convert for it -- keyed on the type, so this display skips it. Get
        // this wrong and a 25% field draws an empty bar.
        const [row] = rowsFor([{ Id: "1", Complete: 25 }]);
        expect(row.Complete__fgridProgress).toBe(25);
        expect(row.Complete__fgridProgressStyle).toBe("width: 25%");
        expect(row.Complete__fgridProgressLabel).toBe("25%");
    });

    it("clamps out-of-range values rather than overflowing the track", () => {
        const [over] = rowsFor([{ Id: "1", Complete: 140 }]);
        expect(over.Complete__fgridProgress).toBe(100);
        const [under] = rowsFor([{ Id: "1", Complete: -20 }]);
        expect(under.Complete__fgridProgress).toBe(0);
    });

    it("reads a blank or non-numeric value as zero", () => {
        [null, undefined, "", "abc"].forEach((value) => {
            const [row] = rowsFor([{ Id: "1", Complete: value }]);
            expect(row.Complete__fgridProgress).toBe(0);
        });
    });

    it("forces the column read-only, because a gauge has no editor", () => {
        // The type ships no editTemplate, so an edit pencil would do nothing.
        expect(bar({ edit: true }).editable).toBe(false);
    });

    it("shows the value unless it is turned off", () => {
        expect(bar().typeAttributes.showValue).toBe(true);
        expect(bar({ showProgressValue: false }).typeAttributes.showValue).toBe(false);
    });
});

describe("the progress ring and circle displays", () => {
    const column = (type, attrs = {}) => buildColumns(["Complete"], { Complete: { type, ...attrs } })[0];
    const ring = (attrs) => column("fgridProgressRing", attrs);
    const circle = (attrs) => column("fgridProgressCircle", attrs);
    const rowFor = (col, value) => buildRows([{ Id: "1", Complete: value }], [col])[0];

    it("draws the blueprint's own 88% example when draining", () => {
        // v1.lightningdesignsystem.com renders d="M 1 0 A 1 1 0 1 1 0.73 -0.68 L 0 0".
        const { path } = ringArc(88, true);
        expect(path).toMatch(/^M 1 0 A 1 1 0 1 1 0\.72\d+ -0\.68\d+ L 0 0$/);
    });

    it("fills with sweep 0 and the opposite y, per lightning-progress-ring", () => {
        expect(ringArc(25, false).path).toBe("M 1 0 A 1 1 0 0 0 0 -1 L 0 0");
        expect(ringArc(25, true).path).toBe("M 1 0 A 1 1 0 0 1 0 1 L 0 0");
    });

    it("uses the long arc only past half", () => {
        expect(ringArc(50, false).path).toContain("A 1 1 0 0 0");
        expect(ringArc(51, false).path).toContain("A 1 1 0 1 0");
    });

    it("closes the ring at 100%, where a single arc would draw nothing", () => {
        expect(ringArc(100, false).path).toBe("M 1 0 A 1 1 0 1 1 -1 0 A 1 1 0 1 1 1 0 Z");
    });

    it("takes a stored percent as-is and clamps it, like the bar", () => {
        expect(rowFor(ring(), 25).Complete__fgridProgress).toBe(25);
        expect(rowFor(ring(), 140).Complete__fgridProgressLabel).toBe("100%");
        expect(rowFor(circle(), -5).Complete__fgridProgress).toBe(0);
    });

    it("forces both read-only", () => {
        expect(ring({ edit: true }).editable).toBe(false);
        expect(circle({ edit: true }).editable).toBe(false);
    });

    it("maps ring variant and size onto the blueprint's modifiers", () => {
        expect(rowFor(ring(), 40).Complete__fgridProgressClass).toBe("slds-progress-ring");
        expect(
            rowFor(ring({ progressRingSize: "large", progressRingVariant: "warning" }), 40).Complete__fgridProgressClass
        ).toBe("slds-progress-ring slds-progress-ring_large slds-progress-ring_warning");
    });

    it("shows the variant's icon unless it is hidden", () => {
        expect(rowFor(ring({ progressRingVariant: "expired" }), 40).Complete__fgridProgressIconLabel).toBe("Expired");
        expect(rowFor(ring({ progressRingVariant: "base" }), 40).Complete__fgridProgressIconPath).toBe("");
        expect(
            rowFor(ring({ progressRingVariant: "expired", hideProgressIcon: true }), 40).Complete__fgridProgressIconPath
        ).toBe("");
    });

    it("completes Base, Complete at 100% only at 100, and not with the icon hidden", () => {
        const auto = ring({ progressRingVariant: "base-autocomplete" });
        expect(rowFor(auto, 99).Complete__fgridProgressClass).not.toContain("_complete");
        expect(rowFor(auto, 100).Complete__fgridProgressClass).toContain("slds-progress-ring_complete");
        expect(rowFor(auto, 100).Complete__fgridProgressIconLabel).toBe("Complete");
        const hidden = ring({ progressRingVariant: "base-autocomplete", hideProgressIcon: true });
        expect(rowFor(hidden, 100).Complete__fgridProgressClass).toBe("slds-progress-ring");
    });

    it("puts the ring's head on the arc's end, and only part-way round", () => {
        const row = rowFor(ring(), 25);
        expect(row.Complete__fgridProgressHeadVisible).toBe(true);
        expect(row.Complete__fgridProgressHeadX).toBe(0);
        expect(row.Complete__fgridProgressHeadY).toBe(-0.7);
        expect(rowFor(ring(), 0).Complete__fgridProgressHeadVisible).toBe(false);
        expect(rowFor(ring(), 100).Complete__fgridProgressHeadVisible).toBe(false);
    });

    it("gives the circle no head, since the blueprint's is sized for the ring", () => {
        expect(rowFor(circle(), 25).Complete__fgridProgressHeadVisible).toBe(false);
    });

    it("sizes and thickens the circle through our classes", () => {
        expect(
            rowFor(circle({ progressCircleSize: "large", progressCircleThickness: "x-small" }), 40)
                .Complete__fgridProgressClass
        ).toBe("slds-progress-ring fgridCircle fgridCircle_large fgridCircleThickness_x-small");
    });

    it("fills the arc and head with the picked color, and leaves the blueprint's otherwise", () => {
        expect(rowFor(circle({ colorMode: "column", columnColor: "#00aea9" }), 40).Complete__fgridProgressFill).toBe(
            "fill: #00aea9"
        );
        expect(rowFor(ring(), 40).Complete__fgridProgressFill).toBe("");
    });

    it("writes the value inside the circle and beside the ring", () => {
        expect(circle().typeAttributes).toMatchObject({ valueInside: true, valueBeside: false });
        expect(ring().typeAttributes).toMatchObject({ valueInside: false, valueBeside: true });
        expect(circle({ showProgressValue: false }).typeAttributes.valueInside).toBe(false);
        expect(circle({ progressCircleLabel: "done" }).typeAttributes.caption).toBe("done");
    });

    it("does not write the bar's width onto a ring row", () => {
        expect(rowFor(ring(), 25).Complete__fgridProgressStyle).toBeUndefined();
    });
});

describe("conditional formatting reaches the rendered cell", () => {
    // The gap that made rules look broken: they were saved and read by the
    // editor, and nothing in the rendering path ever evaluated them.
    const RULES = [
        { color: "#ba0517", conditions: [{ field: "Status", operator: "equals", value: "Overdue" }] },
        { color: "#2e844a", conditions: [{ field: "Status", operator: "equals", value: "Paid" }] }
    ];
    const config = { Amount: { type: "currency", colorMode: "conditional", format: RULES } };
    const records = [
        { Id: "1", Amount: 10, Status: "Overdue" },
        { Id: "2", Amount: 20, Status: "Paid" },
        { Id: "3", Amount: 30, Status: "Draft" }
    ];

    it("points the cell class at a per-row field", () => {
        const [column] = buildColumns(["Amount"], config);
        expect(column.cellAttributes.class).toEqual({ fieldName: "Amount__fgridFormat" });
    });

    it("resolves a class per row, and an empty string when nothing matches", () => {
        const columns = buildColumns(["Amount"], config);
        const rows = buildRows(records, columns);
        // Slots in the order the colors first appear, which is also the order
        // the grid sets their custom properties in.
        expect(rows[0].Amount__fgridFormat).toBe("fgridFormat fgridColor_0");
        expect(rows[1].Amount__fgridFormat).toBe("fgridFormat fgridColor_1");
        // Empty string, not null: the datatable writes this straight into
        // `class`, and null would render the literal word "null".
        expect(rows[2].Amount__fgridFormat).toBe("");
    });

    it("carries a tested field that is not displayed", () => {
        // Status is not a column here. Without carrying it the row has no
        // Status and every rule silently fails.
        const columns = buildColumns(["Amount"], config);
        const rows = buildRows(records, columns);
        expect(rows[0].Status).toBe("Overdue");
        expect(rows[0].Amount__fgridFormat).toContain("fgridColor_0");
    });

    it("skips every rule that tests a field the user cannot read, so a color cannot give it away", () => {
        const mixed = {
            Amount: {
                type: "currency",
                colorMode: "conditional",
                format: [
                    { color: "#ba0517", conditions: [{ field: "Status", operator: "equals", value: "Overdue" }] },
                    {
                        color: "#2e844a",
                        logic: "any",
                        conditions: [
                            { field: "Amount", operator: "greaterThan", value: "100" },
                            { field: "Status", operator: "equals", value: "Paid" }
                        ]
                    },
                    { color: "#0176d3", conditions: [{ field: "Amount", operator: "equals", value: "30" }] }
                ]
            }
        };
        const describeByPath = {
            Amount: { fieldPath: "Amount", dataType: "currency", isAccessible: true },
            Status: { fieldPath: "Status", dataType: "string", isAccessible: false }
        };
        const columns = buildColumns(["Amount"], mixed, { describeByPath });
        const rows = buildRows(records, columns);

        expect(columns[0].fgridFormatRules.map((rule) => rule.color)).toEqual(["#0176d3"]);
        expect(rows[0].Status).toBeUndefined();
        expect(rows[0].Amount__fgridFormat).toBe("");
        expect(rows[2].Amount__fgridFormat).toContain("fgridColor_");
    });

    it("uses a fixed class for a per-column color, with no row field", () => {
        const [column] = buildColumns(["Amount"], {
            Amount: { colorMode: "column", columnColor: "#e5e5e5" }
        });
        expect(column.cellAttributes.class).toBe("fgridFormat fgridColor_0");
        expect(column.fgridFormatRules).toBeUndefined();
    });

    it("adds a matched rule's Emphasis beside its color, and only to rows it matches", () => {
        const emphasized = {
            Amount: {
                type: "currency",
                colorMode: "conditional",
                format: [
                    { color: "#ba0517", emphasis: "boldCaps", conditions: [RULES[0].conditions[0]] },
                    { color: "#2e844a", conditions: [RULES[1].conditions[0]] }
                ]
            }
        };
        const rows = buildRows(records, buildColumns(["Amount"], emphasized));
        expect(rows[0].Amount__fgridFormat).toBe("fgridFormat fgridColor_0 fgridEmphasisBold fgridEmphasisCaps");
        // A rule with no Emphasis carries only its color.
        expect(rows[1].Amount__fgridFormat).toBe("fgridFormat fgridColor_1");
        expect(rows[2].Amount__fgridFormat).toBe("");
    });

    it("applies a per-column Emphasis with or without a color", () => {
        const [withColor] = buildColumns(["Amount"], {
            Amount: { colorMode: "column", columnColor: "#e5e5e5", emphasis: "caps" }
        });
        const [alone] = buildColumns(["Amount"], { Amount: { colorMode: "column", emphasis: "bold" } });
        expect(withColor.cellAttributes.class).toBe("fgridFormat fgridColor_0 fgridEmphasisCaps");
        expect(alone.cellAttributes.class).toBe("fgridEmphasisBold");
    });

    it("colors the BADGE, not the cell, on a badged picklist", () => {
        // Coloring the cell would paint around the badge rather than the badge.
        const columns = buildColumns(["Stage"], {
            Stage: {
                type: "fgridPicklist",
                badge: true,
                colorMode: "conditional",
                format: [{ color: "#ba0517", conditions: [{ field: "Stage", operator: "equals", value: "Lost" }] }]
            }
        });
        expect(columns[0].typeAttributes.badgeClass).toEqual({ fieldName: "Stage__fgridFormat" });
        expect(columns[0].cellAttributes?.class).toBeUndefined();

        const rows = buildRows([{ Id: "1", Stage: "Lost" }], columns);
        // slds-badge must survive alongside the conditional class, or the
        // badge stops looking like a badge the moment a rule matches.
        expect(rows[0].Stage__fgridFormat).toBe("slds-badge fgridFormat fgridColor_0");
    });

    it("compares a number as a number, not as text", () => {
        // The panel stores no `kind`, and a kindless condition used to be read
        // as text, where "less than 30" fell through to "contains 30".
        const columns = buildColumns(["Amount"], {
            Amount: {
                type: "currency",
                colorMode: "conditional",
                format: [{ color: "#ba0517", conditions: [{ field: "Amount", operator: "lessThan", value: "30" }] }]
            }
        });
        const [twenty, three00] = buildRows(
            [
                { Id: "1", Amount: 20 },
                { Id: "2", Amount: 300 }
            ],
            columns
        );
        expect(twenty.Amount__fgridFormat).toBe("fgridFormat fgridColor_0");
        expect(three00.Amount__fgridFormat).toBe("");
    });

    it("accepts thousands separators in a number condition, as an admin types them", () => {
        // The rule's value box is text, so "300,000,000" is stored as typed;
        // Number() makes that NaN, and the rule never matched any row.
        const ruleFor = (value) =>
            buildColumns(["AnnualRevenue"], {
                AnnualRevenue: {
                    type: "currency",
                    colorMode: "conditional",
                    format: [
                        { color: "#ba0517", conditions: [{ field: "AnnualRevenue", operator: "lessThan", value }] }
                    ]
                }
            });
        const accounts = [
            { Id: "1", AnnualRevenue: 139000000 },
            { Id: "2", AnnualRevenue: 350000000 }
        ];
        const classes = (value) => buildRows(accounts, ruleFor(value)).map((row) => row.AnnualRevenue__fgridFormat);

        expect(classes("300,000,000")).toEqual(["fgridFormat fgridColor_0", ""]);
        expect(classes(" 300,000,000.50 ")).toEqual(["fgridFormat fgridColor_0", ""]);
        // Currency symbols, typed as the cell shows the value.
        expect(classes("$300,000,000")).toEqual(["fgridFormat fgridColor_0", ""]);
        expect(classes("€ 300000000")).toEqual(["fgridFormat fgridColor_0", ""]);
        expect(classes("-$5")).toEqual(["", ""]);
        // Not a thousands grouping: left unread rather than guessed at.
        expect(classes("3,00")).toEqual(["", ""]);
    });

    it("compares a percent rule against the percent, as the admin typed it", () => {
        // The rule's 50 means 50%, and the row holds the stored 25 for 25%.
        const columns = buildColumns(["Complete"], {
            Complete: {
                type: "percent",
                colorMode: "conditional",
                format: [{ color: "#ba0517", conditions: [{ field: "Complete", operator: "lessThan", value: "50%" }] }]
            }
        });
        const rows = buildRows(
            [
                { Id: "1", Complete: 25 },
                { Id: "2", Complete: 75 }
            ],
            columns
        );
        expect(rows.map((row) => row.Complete__fgridFormat)).toEqual(["fgridFormat fgridColor_0", ""]);
    });

    it("reads a checkbox condition's stored string as a boolean", () => {
        const columns = buildColumns(["Active"], {
            Active: {
                type: "boolean",
                colorMode: "conditional",
                format: [{ color: "#ba0517", conditions: [{ field: "Active", operator: "equals", value: "false" }] }]
            }
        });
        const [off, on] = buildRows(
            [
                { Id: "1", Active: false },
                { Id: "2", Active: true }
            ],
            columns
        );
        expect(off.Active__fgridFormat).toBe("fgridFormat fgridColor_0");
        expect(on.Active__fgridFormat).toBe("");
    });

    it("still renders a config saved with the old named styles", () => {
        const [column] = buildColumns(["Amount"], { Amount: { colorMode: "column", columnStyle: "neutral" } });
        expect(column.cellAttributes.class).toBe("fgridFormat fgridColor_0");
    });

    it("keeps a plain badge styled when the column has no rules", () => {
        const columns = buildColumns(["Stage"], { Stage: { type: "fgridPicklist", badge: true } });
        expect(columns[0].typeAttributes.badgeClass).toBe("slds-badge");
    });
});

describe("header icon, hidden label and the picklist badge", () => {
    it("puts a cell icon on every cell and a header icon on the header", () => {
        // Two different properties. The old panel offered only the first and
        // called it a header icon, which it never was.
        const [column] = buildColumns(["Name"], { Name: { icon: "utility:check", headerIcon: "utility:user" } });
        expect(column.cellAttributes.iconName).toBe("utility:check");
        expect(column.iconName).toBe("utility:user");
    });

    it("hides the header label only when there is an icon to replace it", () => {
        // hideLabel swaps the text FOR the icon. Alone, the text stays and
        // truncates, which is worse than either -- so it is ignored.
        const [withIcon] = buildColumns(["Name"], { Name: { headerIcon: "utility:user", hideLabel: true } });
        expect(withIcon.hideLabel).toBe(true);

        const [without] = buildColumns(["Name"], { Name: { hideLabel: true } });
        expect(without.hideLabel).toBeUndefined();
    });

    it("badges a picklist and refuses to badge anything else", () => {
        const [picklist] = buildColumns(["Stage"], { Stage: { type: "fgridPicklist", badge: true } });
        expect(picklist.typeAttributes.badge).toBe(true);

        const [text] = buildColumns(["Name"], { Name: { type: "text", badge: true } });
        expect(text.typeAttributes?.badge).toBeUndefined();
    });

    it("still reads the retired JSON escape hatches from a saved config", () => {
        // The panel no longer writes them, but a flow saved before today can
        // still carry them and must keep working.
        const [column] = buildColumns(["Name"], {
            Name: { otherAttribs: { hideDefaultActions: true }, cellAttribs: { alignment: "center" } }
        });
        expect(column.hideDefaultActions).toBe(true);
        expect(column.cellAttributes.alignment).toBe("center");
    });
});

describe("decimals and currency reach the datatable's own type attributes", () => {
    const attrs = (config) => buildColumns(["Amount"], config)[0].typeAttributes || {};

    it("reads the legacy scale as both minimum and maximum", () => {
        // `scale` was our own single value. Saved configs still carry it, so it
        // keeps working -- the editor writes the pair now and scale fades out
        // as columns are re-edited.
        expect(attrs({ Amount: { type: "currency", scale: 2 } })).toMatchObject({
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
        });
    });

    it("lets an explicit pair override scale", () => {
        expect(attrs({ Amount: { type: "currency", scale: 2, minDecimals: 0, maxDecimals: 4 } })).toMatchObject({
            minimumFractionDigits: 0,
            maximumFractionDigits: 4
        });
    });

    it("allows a minimum without a maximum, and the reverse", () => {
        expect(attrs({ Amount: { type: "number", minDecimals: 2 } })).toMatchObject({ minimumFractionDigits: 2 });
        expect(attrs({ Amount: { type: "number", minDecimals: 2 } }).maximumFractionDigits).toBeUndefined();
        expect(attrs({ Amount: { type: "number", maxDecimals: 3 } })).toMatchObject({ maximumFractionDigits: 3 });
    });

    it("honors a zero, which is a real setting and not an absent one", () => {
        expect(attrs({ Amount: { type: "number", minDecimals: 0, maxDecimals: 0 } })).toMatchObject({
            minimumFractionDigits: 0,
            maximumFractionDigits: 0
        });
    });

    it("passes the whole-digit minimum through", () => {
        expect(attrs({ Amount: { type: "number", minIntegerDigits: 3 } })).toMatchObject({
            minimumIntegerDigits: 3
        });
    });

    it("passes the currency code and display mode through", () => {
        expect(attrs({ Amount: { type: "currency", currencyCode: "EUR", currencyDisplayAs: "code" } })).toMatchObject({
            currencyCode: "EUR",
            currencyDisplayAs: "code"
        });
    });

    it("sets none of them when nothing is configured", () => {
        const bare = attrs({ Amount: { type: "number" } });
        ["minimumFractionDigits", "maximumFractionDigits", "minimumIntegerDigits", "currencyCode"].forEach((key) =>
            expect(bare[key]).toBeUndefined()
        );
    });
});

describe("parseFieldList reads every shape columnFields arrives in", () => {
    it("reads the kit picker's JSON array", () => {
        expect(parseFieldList('["Id","Name","Owner.Alias"]')).toEqual(["Id", "Name", "Owner.Alias"]);
    });

    it("reads a single bare API name", () => {
        expect(parseFieldList("Name")).toEqual(["Name"]);
    });

    it("reads a hand-typed comma-separated list", () => {
        // How a user-defined object names its columns: there is no describe to pick
        // from, so the admin types the JSON keys. Previously this parsed as ONE
        // field literally called "Id, Name, Amount".
        expect(parseFieldList("Id, Name, Amount")).toEqual(["Id", "Name", "Amount"]);
    });

    it("forgives stray spacing and a trailing comma", () => {
        expect(parseFieldList("  Id ,Name,  Amount ,")).toEqual(["Id", "Name", "Amount"]);
    });

    it("still reads nothing from nothing", () => {
        expect(parseFieldList("")).toEqual([]);
        expect(parseFieldList(null)).toEqual([]);
        expect(parseFieldList("   ")).toEqual([]);
    });
});

describe("the row-action icon color uses SLDS classes", () => {
    // Ours never worked. `typeAttributes.class` lands the class on an element
    // `lightning-primitive-cell-factory` renders -- a grandchild of the datatable --
    // so no stylesheet of ours can select it. Declaring `.fgrid-action_red` in the
    // grid's CSS failed, and moving it to the datatable subclass's CSS failed too;
    // both were measured in a running org and the color never applied.
    //
    // SLDS's own icon utilities are in the global stylesheet, so their selectors
    // match wherever the element lives, and they set the same custom property to
    // the same values. Pinning the class names because a name of our own here is
    // silently dead again.
    const iconClassFor = (color) => {
        const columns = withRowActionColumn([], {
            actions: parseRowActions([{ type: "Flow" }]),
            display: "Icon",
            color
        });
        return columns.find((c) => c.fieldName === ROW_ACTION_NAME).typeAttributes.iconClass;
    };

    it("draws a forward icon labeled Next for the Go to Next Screen action", () => {
        const column = withRowActionColumn([], { actions: parseRowActions([{ type: "Next" }]), display: "Icon" }).find(
            (c) => c.fieldName === ROW_ACTION_NAME
        );
        expect(column.typeAttributes.iconName).toBe("utility:forward");
        expect(column.typeAttributes.title).toBe("Next");
    });

    it("uses SLDS utilities, never a class of ours", () => {
        expect(iconClassFor("Red")).toBe("slds-icon-text-error");
        expect(iconClassFor("Green")).toBe("slds-icon-text-success");
        expect(iconClassFor("Black")).toBe("slds-icon-text-default");
        ["Red", "Green", "Black"].forEach((color) => {
            expect(iconClassFor(color)).not.toMatch(/fgrid/);
        });
    });

    it("passes it as iconClass, which is a documented button-icon attribute", () => {
        const columns = withRowActionColumn([], {
            actions: parseRowActions([{ type: "Flow" }]),
            display: "Icon",
            color: "Green"
        });
        const action = columns.find((c) => c.fieldName === ROW_ACTION_NAME);

        expect(action.typeAttributes.iconClass).toBe("slds-icon-text-success");
        expect(action.typeAttributes.class).toBeUndefined();
    });

    it("defaults a Remove action to red without being told", () => {
        const columns = withRowActionColumn([], { actions: parseRowActions([{ type: "Remove" }]), display: "Icon" });
        const action = columns.find((c) => c.fieldName === ROW_ACTION_NAME);

        expect(action.typeAttributes.iconClass).toBe("slds-icon-text-error");
    });

    it("leaves every other action neutral, matching what the panel offers", () => {
        // The panel resolves an unset color through DEFAULTS_FROM, which answers
        // Black here. Red is for deleting, so an unset Flow action must not borrow it.
        const columns = withRowActionColumn([], { actions: parseRowActions([{ type: "Flow" }]), display: "Icon" });
        const action = columns.find((c) => c.fieldName === ROW_ACTION_NAME);

        expect(action.typeAttributes.iconClass).toBe(iconClassFor("Black"));
    });
});

describe("parseRowActions", () => {
    it("names each action from its label, and fills a missing label from its type", () => {
        expect(parseRowActions('[{"type":"Flow","label":"Close as Lost"},{"type":"Remove"}]')).toEqual([
            expect.objectContaining({ name: "close_as_lost", label: "Close as Lost" }),
            expect.objectContaining({ name: "remove_row", label: "Remove Row" })
        ]);
    });

    it("keeps a name the admin chose", () => {
        expect(parseRowActions([{ type: "Next", label: "Approve", name: "approve_deal" }])[0].name).toBe(
            "approve_deal"
        );
    });

    it("never reports two actions by the same name", () => {
        const names = parseRowActions([
            { type: "Next", label: "Approve" },
            { type: "Next", label: "Approve" },
            { type: "Next", name: "fgridRowAction" }
        ]).map((action) => action.name);

        expect(new Set(names).size).toBe(3);
        // The column's own name is what a button reports, so an action may not take it.
        expect(names).not.toContain("fgridRowAction");
    });

    it("drops unknown types, including the removed Standard action", () => {
        expect(parseRowActions([{ type: "Standard" }, { type: "Remove" }]).map((a) => a.type)).toEqual(["Remove"]);
    });

    it("reads anything that is not a JSON list as no actions", () => {
        expect(parseRowActions("not json")).toEqual([]);
        expect(parseRowActions('{"type":"Remove"}')).toEqual([]);
        expect(parseRowActions(null)).toEqual([]);
    });
});

describe("the row action menu", () => {
    const menu = (position = "Right") =>
        withRowActionColumn([{ fieldName: "Name" }], {
            actions: parseRowActions([
                { type: "Flow", label: "Change Owner", iconName: "utility:user" },
                { type: "Remove" }
            ]),
            display: "Menu",
            position
        });

    it("puts every action in the datatable's own row menu, in order", () => {
        const column = menu().at(-1);

        expect(column.type).toBe("action");
        expect(column.typeAttributes.rowActions).toEqual([
            { label: "Change Owner", name: "change_owner", iconName: "utility:user" },
            { label: "Remove Row", name: "remove_row", iconName: undefined }
        ]);
    });

    it("sits on the chosen side and opens away from that edge", () => {
        expect(menu("Right").at(-1).typeAttributes.menuAlignment).toBe("auto");
        const left = menu("Left")[0];
        expect(left.type).toBe("action");
        expect(left.typeAttributes.menuAlignment).toBe("left");
    });

    it("shows only the first action when the display is a button", () => {
        const columns = withRowActionColumn([], {
            actions: parseRowActions([
                { type: "Next", label: "Approve", iconName: "utility:check" },
                { type: "Remove" }
            ]),
            display: "Button"
        });

        expect(columns).toHaveLength(1);
        expect(columns[0].typeAttributes).toEqual(
            expect.objectContaining({ label: "Approve", iconName: "utility:check" })
        );
    });

    describe("with the first action on the row", () => {
        const combined = (display, position, list, menuPosition) =>
            withRowActionColumn([{ fieldName: "Name" }], {
                actions: parseRowActions(list),
                display,
                position,
                menuPosition
            });
        const two = [{ type: "Next", label: "Approve" }, { type: "Remove" }];

        it("draws the first as an icon and the rest in a menu at the table's edge", () => {
            const columns = combined("IconMenu", "Right", two);

            expect(columns.map((c) => c.type || c.fieldName)).toEqual(["Name", "button-icon", "action"]);
            expect(columns[1].typeAttributes.title).toBe("Approve");
            expect(columns[2].typeAttributes.rowActions.map((a) => a.name)).toEqual(["remove_row"]);
        });

        it("mirrors on the left, keeping the menu at the edge", () => {
            expect(combined("ButtonMenu", "Left", two).map((c) => c.type || c.fieldName)).toEqual([
                "action",
                "button",
                "Name"
            ]);
        });

        it("puts the menu on its own side when told to", () => {
            const kinds = (position, menuPosition) =>
                combined("IconMenu", position, two, menuPosition).map((c) => c.type || c.fieldName);

            expect(kinds("Left", "Right")).toEqual(["button-icon", "Name", "action"]);
            expect(kinds("Right", "Left")).toEqual(["action", "Name", "button-icon"]);
        });

        it("opens the menu away from its own edge, not the icon's", () => {
            const columns = combined("IconMenu", "Right", two, "Left");
            expect(columns[0].typeAttributes.menuAlignment).toBe("left");
        });

        it("draws no empty menu when there is only one action", () => {
            expect(combined("ButtonMenu", "Right", [two[0]]).map((c) => c.type || c.fieldName)).toEqual([
                "Name",
                "button"
            ]);
        });
    });

    it("adds no column when there are no actions", () => {
        expect(withRowActionColumn([{ fieldName: "Name" }], { actions: [], display: "Menu" })).toHaveLength(1);
    });
});

describe("the row-action column header stays blank", () => {
    // `label` is documented as required and as what assistive tech reads, so a real
    // label plus `hideLabel: true` was tried. It made things WORSE: `hideLabel` only
    // works paired with `iconName`, swapping text for an icon, so alone the text
    // stayed and truncated to "Ru..." inside the 60px column.
    //
    // This pins the empty label so that is not retried without also setting
    // `iconName`. The action itself is labeled on every cell through
    // `typeAttributes.title` and `alternativeText`.
    it("leaves the icon variant's header label empty and sets no hideLabel", () => {
        const columns = withRowActionColumn([], { actions: parseRowActions([{ type: "Flow" }]), display: "Icon" });
        const action = columns.find((c) => c.fieldName === ROW_ACTION_NAME);

        expect(action.label).toBe("");
        expect(action.hideLabel).toBeUndefined();
        // The cell still describes itself.
        expect(action.typeAttributes.title).toBeTruthy();
        expect(action.typeAttributes.alternativeText).toBeTruthy();
    });

    it("leaves the button variant's header label empty", () => {
        const columns = withRowActionColumn([], { actions: parseRowActions([{ type: "Remove" }]), display: "Button" });
        const action = columns.find((c) => c.fieldName === ROW_ACTION_NAME);

        expect(action.label).toBe("");
        expect(action.hideLabel).toBeUndefined();
        expect(action.typeAttributes.label).toBeTruthy();
    });
});

describe("inferType", () => {
    it("honors an explicit override over any guess", () => {
        expect(inferType("AnnualRevenue", "text")).toBe("text");
    });

    it("guesses from the leaf of a relationship path", () => {
        expect(inferType("Owner.Email")).toBe("email");
    });

    it.each([
        ["AnnualRevenue", "currency"],
        ["NumberOfEmployees", "number"],
        ["Website", "url"],
        ["Phone", "phone"],
        ["CreatedDate", "date"],
        ["IsDeleted", "boolean"],
        ["Name", "text"]
    ])("maps %s to %s", (field, expected) => {
        expect(inferType(field)).toBe(expected);
    });
});

describe("defaultLabel", () => {
    it("humanizes camel case", () => {
        expect(defaultLabel("AnnualRevenue")).toBe("Annual Revenue");
    });

    it("strips the custom field suffix", () => {
        expect(defaultLabel("Deal_Size__c")).toBe("Deal Size");
    });

    it("uses the leaf of a relationship path", () => {
        expect(defaultLabel("Owner.Alias")).toBe("Alias");
    });
});

describe("buildColumns", () => {
    it("returns an empty list for no fields", () => {
        expect(buildColumns(null)).toEqual([]);
        expect(buildColumns([])).toEqual([]);
    });

    it("preserves field order", () => {
        const columns = buildColumns(["Industry", "Name", "AnnualRevenue"]);
        expect(columns.map((c) => c.fieldName)).toEqual(["Industry", "Name", "AnnualRevenue"]);
    });

    it("derives a label when none is configured and uses the override when there is", () => {
        const [derived, overridden] = buildColumns(["AnnualRevenue", "Name"], { Name: { label: "Account" } });
        expect(derived.label).toBe("Annual Revenue");
        expect(overridden.label).toBe("Account");
    });

    it("maps alignment and icon onto datatable shapes", () => {
        const [column] = buildColumns(["Name"], {
            Name: { align: "right", icon: "standard:account" }
        });
        expect(column.cellAttributes).toEqual({ alignment: "right", iconName: "standard:account" });
    });

    it("treats a width as a starting width that still reflows", () => {
        // Never fixedWidth. An exact width refuses to reflow, so narrowing the window
        // past the sum of the pinned columns forces horizontal overflow. A stored
        // `flex` value is ignored: it meant "no width of its own", which an empty
        // Width field already says.
        const [column] = buildColumns(["Name"], { Name: { width: 220 } });
        expect(column.initialWidth).toBe(220);
        expect(column.fixedWidth).toBeUndefined();

        const [ignored] = buildColumns(["Name"], { Name: { width: 220, flex: false } });
        expect(ignored.initialWidth).toBe(220);
        expect(ignored.fixedWidth).toBeUndefined();
    });

    it("wraps text by default, and only on types that support it", () => {
        expect(buildColumns(["Name"])[0].wrapText).toBe(true);
        expect(buildColumns(["Name"], { Name: { wrap: false } })[0].wrapText).toBe(false);
        // Wrapping is unsupported for these, so the property is not set at all.
        expect(buildColumns(["Flag"], { Flag: { type: "boolean" } })[0].wrapText).toBeUndefined();
        expect(buildColumns(["Due"], { Due: { type: "date-local" } })[0].wrapText).toBeUndefined();
    });

    it("gives every column a unique columnKey, even on the same field", () => {
        const columns = buildColumns(["Name", "Name"]);
        expect(columns[0].columnKey).not.toBe(columns[1].columnKey);
    });

    it("carries step and linkify into typeAttributes", () => {
        const [amount] = buildColumns(["Amount"], { Amount: { type: "currency", step: 0.001 } });
        expect(amount.typeAttributes.step).toBe(0.001);
        const [notes] = buildColumns(["Notes"], { Notes: { linkify: true } });
        expect(notes.typeAttributes.linkify).toBe(true);
    });

    it("draws linked text in its own cell, so the links open where the grid says", () => {
        const notes = (options, config = { linkify: true }) => buildColumns(["Notes"], { Notes: config }, options)[0];
        // lightning-formatted-text, behind the standard text type, always opens a new tab.
        expect(notes({}).type).toBe("fgridLongText");
        expect(notes({}).typeAttributes.linkTarget).toBe("_blank");
        expect(notes({ openLinksInSameTab: true }).typeAttributes.linkTarget).toBe("_self");
        expect(notes({}, {}).type).toBe("text");
        // An editable column keeps its own editor; the in-place cell needs row keys.
        expect(notes({}, { linkify: true, edit: true }).type).toBe("text");
    });

    it("shows the read-only lock only when asked, and only on read-only columns", () => {
        const [plain] = buildColumns(["Name"], {}, { readOnlyIcon: true });
        expect(plain.displayReadOnlyIcon).toBe(true);
        const [editable] = buildColumns(["Name"], { Name: { edit: true } }, { readOnlyIcon: true });
        expect(editable.displayReadOnlyIcon).toBeUndefined();
        const [off] = buildColumns(["Name"], {}, {});
        expect(off.displayReadOnlyIcon).toBeUndefined();
    });

    it("turns scale into fraction-digit type attributes", () => {
        const [column] = buildColumns(["AnnualRevenue"], { AnnualRevenue: { scale: 2 } });
        expect(column.typeAttributes).toEqual({ minimumFractionDigits: 2, maximumFractionDigits: 2 });
    });

    it("keeps scale 0 rather than treating it as unset", () => {
        const [column] = buildColumns(["AnnualRevenue"], { AnnualRevenue: { scale: 0 } });
        expect(column.typeAttributes).toEqual({ minimumFractionDigits: 0, maximumFractionDigits: 0 });
    });

    it("omits initialWidth when width is absent or zero", () => {
        expect(buildColumns(["Name"])[0].initialWidth).toBeUndefined();
        expect(buildColumns(["Name"], { Name: { width: 0 } })[0].initialWidth).toBeUndefined();
    });

    it("carries edit and wrap flags through", () => {
        const [column] = buildColumns(["Name"], { Name: { edit: true, wrap: true } });
        expect(column.editable).toBe(true);
        expect(column.wrapText).toBe(true);
    });

    it("disables sorting and default actions when header actions are hidden", () => {
        const [column] = buildColumns(["Name"], {}, { hideHeaderActions: true });
        expect(column.sortable).toBe(false);
        expect(column.hideDefaultActions).toBe(true);
    });

    it("merges custom type and cell attribute blobs", () => {
        const [column] = buildColumns(["Amount"], {
            Amount: { typeAttribs: { currencyCode: "EUR" }, cellAttribs: { class: "slds-theme_shade" } }
        });
        expect(column.typeAttributes).toEqual({ currencyCode: "EUR" });
        expect(column.cellAttributes).toEqual({ class: "slds-theme_shade" });
    });

    it("spreads other attributes onto the column itself", () => {
        const [column] = buildColumns(["Description"], {
            Description: { otherAttribs: { wrapTextMaxLines: 5 } }
        });
        expect(column.wrapTextMaxLines).toBe(5);
    });

    it("ignores a non-object attribute blob rather than throwing", () => {
        const [column] = buildColumns(["Name"], { Name: { typeAttribs: "not json", otherAttribs: 42 } });
        expect(column.typeAttributes).toBeUndefined();
        expect(column.label).toBe("Name");
    });
});

describe("buildSampleRows", () => {
    it("fabricates the requested number of rows", () => {
        expect(buildSampleRows(["Name"], {}, 4)).toHaveLength(4);
    });

    it("gives every row a unique key on the configured key field", () => {
        const rows = buildSampleRows(["Name"], {}, 5, "Code__c");
        const keys = rows.map((row) => row.Code__c);
        expect(new Set(keys).size).toBe(5);
    });

    it("populates every requested field", () => {
        const [row] = buildSampleRows(["Name", "AnnualRevenue", "Website"], {}, 1);
        expect(row.Name).toEqual(expect.any(String));
        expect(row.AnnualRevenue).toEqual(expect.any(Number));
        expect(row.Website).toContain("https://");
    });

    it("is deterministic, so the preview does not churn between renders", () => {
        const fields = ["Name", "CreatedDate", "AnnualRevenue"];
        expect(buildSampleRows(fields, {}, 3)).toEqual(buildSampleRows(fields, {}, 3));
    });

    it("respects a type override when generating a value", () => {
        const [row] = buildSampleRows(["Code"], { Code: { type: "currency" } }, 1);
        expect(typeof row.Code).toBe("number");
    });

    it("tolerates no fields", () => {
        expect(buildSampleRows(null, {}, 2)).toHaveLength(2);
    });
});

describe("searchRows", () => {
    const COLUMNS = [{ fieldName: "FirstName" }, { fieldName: "LastName" }, { fieldName: "Company" }];
    const ROWS = [
        { FirstName: "Chris", LastName: "Smith", Company: "Amplify" },
        { FirstName: "Dana", LastName: "Smith", Company: "Globex" },
        { FirstName: "Chris", LastName: "Jones", Company: "Smith Ltd" }
    ];

    it("matches a name split across two columns", () => {
        // The reason tokenising exists: "Chris Smith" is in no single field when
        // FirstName and LastName are separate columns.
        const found = searchRows(ROWS, COLUMNS, "Chris Smith");
        expect(found.map((row) => row.Company)).toContain("Amplify");
    });

    it("ignores the order the words are typed in", () => {
        expect(searchRows(ROWS, COLUMNS, "Smith Chris")).toEqual(searchRows(ROWS, COLUMNS, "Chris Smith"));
    });

    it("leaves single-word search behaving exactly as before", () => {
        expect(searchRows(ROWS, COLUMNS, "smith")).toHaveLength(3);
        expect(searchRows(ROWS, COLUMNS, "globex")).toHaveLength(1);
    });

    it("requires every word to match something", () => {
        expect(searchRows(ROWS, COLUMNS, "Chris Umbrella")).toHaveLength(0);
    });

    it("accepts words matching across different columns", () => {
        // The documented tradeoff: Chris + Jones + "Smith Ltd" also qualifies.
        expect(searchRows(ROWS, COLUMNS, "Chris Smith")).toHaveLength(2);
    });

    it("returns every row for a blank term", () => {
        expect(searchRows(ROWS, COLUMNS, "   ")).toHaveLength(3);
    });

    it("searches the displayed text of a lookup, not the stored Id", () => {
        const columns = [{ fieldName: "AccountId", fgridTextField: "AccountId__fgridLookupLabel" }];
        const rows = [{ AccountId: "001xx000003DGb2AAG", AccountId__fgridLookupLabel: "Acme Corporation" }];
        expect(searchRows(rows, columns, "Acme")).toHaveLength(1);
    });
});

describe("searchRows across name column shapes", () => {
    // Both shapes are common on a Contact grid and both must find the same person,
    // whether the name lives in one field or two.
    const FULL = [{ fieldName: "Name" }];
    const SPLIT = [{ fieldName: "FirstName" }, { fieldName: "LastName" }];
    const BOTH = [{ fieldName: "Name" }, { fieldName: "FirstName" }, { fieldName: "LastName" }];

    const fullRows = [{ Name: "Chris Smith" }, { Name: "Dana Jones" }];
    const splitRows = [{ FirstName: "Chris", LastName: "Smith" }];
    const bothRows = [{ Name: "Chris Smith", FirstName: "Chris", LastName: "Smith" }];

    it("matches a single Full Name field", () => {
        expect(searchRows(fullRows, FULL, "Chris Smith")).toHaveLength(1);
    });

    it("matches Full Name in either word order", () => {
        expect(searchRows(fullRows, FULL, "Smith Chris")).toHaveLength(1);
    });

    it("still matches a partial word", () => {
        expect(searchRows(fullRows, FULL, "Chris Smi")).toHaveLength(1);
    });

    it("matches split columns too", () => {
        expect(searchRows(splitRows, SPLIT, "Chris Smith")).toHaveLength(1);
    });

    it("matches when both shapes are present, without duplicating the row", () => {
        expect(searchRows(bothRows, BOTH, "Chris Smith")).toHaveLength(1);
    });

    it("does not combine words from different rows", () => {
        // "Chris" is only in row one and "Jones" only in row two, so neither row
        // holds both words and nothing matches. Picking a surname that exists in
        // the data is the point — a word absent everywhere would pass for the wrong
        // reason and prove nothing about cross-row matching.
        expect(searchRows(fullRows, FULL, "Chris Jones")).toHaveLength(0);
    });
});

describe("searchRows phrase mode", () => {
    const SPLIT = [{ fieldName: "FirstName" }, { fieldName: "LastName" }];
    const FULL = [{ fieldName: "Name" }];
    const splitRows = [{ FirstName: "Chris", LastName: "Smith" }];
    const fullRows = [{ Name: "Chris Smith" }];

    it("cannot match a name split across columns, by design", () => {
        expect(searchRows(splitRows, SPLIT, "Chris Smith", false, false)).toHaveLength(0);
    });

    it("still matches a phrase inside one column", () => {
        expect(searchRows(fullRows, FULL, "Chris Smith", false, false)).toHaveLength(1);
    });

    it("is order-sensitive, unlike word mode", () => {
        expect(searchRows(fullRows, FULL, "Smith Chris", false, false)).toHaveLength(0);
        expect(searchRows(fullRows, FULL, "Smith Chris", false, true)).toHaveLength(1);
    });

    it("treats a single word the same as word mode", () => {
        expect(searchRows(splitRows, SPLIT, "rouse", false, false)).toEqual(
            searchRows(splitRows, SPLIT, "rouse", false, true)
        );
    });

    it("defaults to word mode when the flag is omitted", () => {
        expect(searchRows(splitRows, SPLIT, "Chris Smith")).toHaveLength(1);
    });
});

describe("filter kinds and operators", () => {
    it("picks the right filter kind from the column type", () => {
        expect(filterKindFor({ type: "text" })).toBe(FILTER_KIND.TEXT);
        expect(filterKindFor({ type: "fgridPicklist" })).toBe(FILTER_KIND.PICKLIST);
        expect(filterKindFor({ type: "fgridMultiPicklist" })).toBe(FILTER_KIND.PICKLIST);
        expect(filterKindFor({ type: "date-local" })).toBe(FILTER_KIND.DATE);
        expect(filterKindFor({ type: "currency" })).toBe(FILTER_KIND.NUMBER);
        expect(filterKindFor({ type: "boolean" })).toBe(FILTER_KIND.BOOLEAN);
        // A lookup filters as text, on its displayed name.
        expect(filterKindFor({ type: "fgridLookup" })).toBe(FILTER_KIND.TEXT);
    });

    it("offers blank operators on every kind except checkbox", () => {
        // A Salesforce checkbox is never null, so "is blank" could never match.
        [FILTER_KIND.TEXT, FILTER_KIND.PICKLIST, FILTER_KIND.NUMBER, FILTER_KIND.DATE].forEach((kind) => {
            const values = operatorsFor(kind).map((option) => option.value);
            expect(values).toContain(FILTER_OPERATOR.BLANK);
            expect(values).toContain(FILTER_OPERATOR.NOT_BLANK);
        });
        expect(operatorsFor(FILTER_KIND.BOOLEAN).map((o) => o.value)).toEqual([FILTER_OPERATOR.EQUALS]);
    });

    it("offers dates the list view's operators, with relative dates as values instead", () => {
        expect(operatorsFor(FILTER_KIND.DATE).map((o) => o.value)).toEqual(
            operatorsFor(FILTER_KIND.NUMBER).map((o) => o.value)
        );
        expect(operatorsFor(FILTER_KIND.DATE).map((o) => o.value)).not.toContain(FILTER_OPERATOR.TODAY);
    });

    it("defaults text to contains and everything else to equals", () => {
        expect(defaultOperatorFor(FILTER_KIND.TEXT)).toBe(FILTER_OPERATOR.CONTAINS);
        expect(defaultOperatorFor(FILTER_KIND.NUMBER)).toBe(FILTER_OPERATOR.EQUALS);
    });
});

describe("filterRows", () => {
    const ROWS = [
        { Industry: "Electronics", Revenue: 139, Created: "2026-08-20T23:45:00.000Z", Active: true },
        { Industry: "Apparel", Revenue: 350, Created: "2026-01-05", Active: false },
        { Industry: "Construction", Revenue: 950, Created: "2026-08-25", Active: true },
        { Industry: null, Revenue: null, Created: null, Active: false }
    ];
    const filter = (path, spec) => filterRows(ROWS, { [path]: spec });

    it("matches any selected picklist value", () => {
        const found = filter("Industry", {
            kind: FILTER_KIND.PICKLIST,
            operator: FILTER_OPERATOR.EQUALS,
            values: ["Electronics", "Apparel"]
        });
        expect(found.map((r) => r.Industry)).toEqual(["Electronics", "Apparel"]);
    });

    it("inverts a picklist match for is-none-of", () => {
        const found = filter("Industry", {
            kind: FILTER_KIND.PICKLIST,
            operator: FILTER_OPERATOR.NOT_EQUALS,
            values: ["Electronics"]
        });
        expect(found.map((r) => r.Industry)).toEqual(["Apparel", "Construction"]);
    });

    it("matches one value of a multi-select picklist", () => {
        const rows = [{ Tags: "Hot;Warm" }, { Tags: "Cold" }];
        const spec = { kind: FILTER_KIND.PICKLIST, operator: FILTER_OPERATOR.EQUALS, values: ["Warm"] };
        expect(filterRows(rows, { Tags: spec })).toHaveLength(1);
    });

    it.each([
        [FILTER_OPERATOR.EQUALS, 350, ["Apparel"]],
        [FILTER_OPERATOR.NOT_EQUALS, 350, ["Electronics", "Construction"]],
        [FILTER_OPERATOR.GREATER, 350, ["Construction"]],
        [FILTER_OPERATOR.GREATER_EQUAL, 350, ["Apparel", "Construction"]],
        [FILTER_OPERATOR.LESS, 350, ["Electronics"]],
        [FILTER_OPERATOR.LESS_EQUAL, 350, ["Electronics", "Apparel"]]
    ])("applies the number operator %s", (operator, value, expected) => {
        const found = filter("Revenue", { kind: FILTER_KIND.NUMBER, operator, value });
        expect(found.map((r) => r.Industry)).toEqual(expected);
    });

    it("compares dates on the date part, so a late-in-day datetime still matches", () => {
        // 2026-08-20T23:45Z would fall outside a naive comparison against the bare
        // date "2026-08-20".
        const found = filter("Created", {
            kind: FILTER_KIND.DATE,
            operator: FILTER_OPERATOR.EQUALS,
            value: "2026-08-20"
        });
        expect(found.map((r) => r.Industry)).toEqual(["Electronics"]);
    });

    it("matches a relative date value against today", () => {
        jest.useFakeTimers().setSystemTime(new Date("2026-08-25T18:00:00.000Z"));
        try {
            const found = filter("Created", {
                kind: FILTER_KIND.DATE,
                operator: FILTER_OPERATOR.EQUALS,
                value: "LAST_N_DAYS:30"
            });
            expect(found.map((r) => r.Industry)).toEqual(["Electronics", "Construction"]);
        } finally {
            jest.useRealTimers();
        }
    });

    it("filters booleans on true or false", () => {
        expect(
            filter("Active", { kind: FILTER_KIND.BOOLEAN, operator: FILTER_OPERATOR.EQUALS, value: true })
        ).toHaveLength(2);
        expect(
            filter("Active", { kind: FILTER_KIND.BOOLEAN, operator: FILTER_OPERATOR.EQUALS, value: false })
        ).toHaveLength(2);
    });

    it.each([
        [FILTER_OPERATOR.EQUALS, "electronics", ["Electronics"]],
        [FILTER_OPERATOR.NOT_EQUALS, "electronics", ["Apparel", "Construction"]],
        [FILTER_OPERATOR.CONTAINS, "con", ["Construction"]],
        [FILTER_OPERATOR.NOT_CONTAINS, "con", ["Electronics", "Apparel"]],
        [FILTER_OPERATOR.STARTS_WITH, "app", ["Apparel"]]
    ])("applies the text operator %s", (operator, value, expected) => {
        const found = filter("Industry", { kind: FILTER_KIND.TEXT, operator, value });
        expect(found.map((r) => r.Industry)).toEqual(expected);
    });

    it("finds blank and non-blank rows", () => {
        const blank = filter("Industry", { kind: FILTER_KIND.TEXT, operator: FILTER_OPERATOR.BLANK });
        expect(blank).toHaveLength(1);
        const filled = filter("Industry", { kind: FILTER_KIND.TEXT, operator: FILTER_OPERATOR.NOT_BLANK });
        expect(filled).toHaveLength(3);
    });

    it("excludes blank rows from every value-bearing operator", () => {
        // A blank cannot satisfy a comparison, including a negated one.
        expect(
            filter("Industry", { kind: FILTER_KIND.TEXT, operator: FILTER_OPERATOR.NOT_EQUALS, value: "zzz" })
        ).toHaveLength(3);
    });

    it("ignores a filter that would not narrow anything", () => {
        expect(isFilterActive({ kind: FILTER_KIND.PICKLIST, operator: FILTER_OPERATOR.EQUALS, values: [] })).toBe(
            false
        );
        expect(isFilterActive({ kind: FILTER_KIND.NUMBER, operator: FILTER_OPERATOR.EQUALS, value: "" })).toBe(false);
        expect(isFilterActive({ kind: FILTER_KIND.TEXT, operator: FILTER_OPERATOR.BLANK })).toBe(true);
        expect(isFilterActive({ kind: FILTER_KIND.BOOLEAN, operator: FILTER_OPERATOR.EQUALS, value: false })).toBe(
            true
        );
        expect(isFilterActive({ kind: FILTER_KIND.TEXT, value: "no operator" })).toBe(false);
        expect(
            filterRows(ROWS, { Industry: { kind: FILTER_KIND.PICKLIST, operator: FILTER_OPERATOR.EQUALS, values: [] } })
        ).toHaveLength(4);
    });

    it("still accepts a bare string as a contains filter", () => {
        // Shape used before filters carried operators.
        expect(filterRows(ROWS, { Industry: "elect" })).toHaveLength(1);
    });

    it("combines filters on different columns with AND", () => {
        const filters = {
            Active: { kind: FILTER_KIND.BOOLEAN, operator: FILTER_OPERATOR.EQUALS, value: true },
            Revenue: { kind: FILTER_KIND.NUMBER, operator: FILTER_OPERATOR.GREATER, value: 500 }
        };
        expect(filterRows(ROWS, filters).map((r) => r.Industry)).toEqual(["Construction"]);
    });

    it("resolves every relative date as SOQL does", () => {
        // Tuesday 2026-08-25, in the third quarter.
        const today = new Date("2026-08-25T18:00:00.000Z");
        const at = (value) => resolveDateValue(value, today, { timeZone: "UTC", firstDayOfWeek: 1 });
        const range = (from, to = from) => ({ from, to });
        expect(at("TODAY")).toEqual(range("2026-08-25"));
        expect(at("YESTERDAY")).toEqual(range("2026-08-24"));
        expect(at("TOMORROW")).toEqual(range("2026-08-26"));
        expect(at("THIS_WEEK")).toEqual(range("2026-08-23", "2026-08-29"));
        expect(at("LAST_WEEK")).toEqual(range("2026-08-16", "2026-08-22"));
        expect(at("NEXT_WEEK")).toEqual(range("2026-08-30", "2026-09-05"));
        expect(at("THIS_MONTH")).toEqual(range("2026-08-01", "2026-08-31"));
        expect(at("LAST_MONTH")).toEqual(range("2026-07-01", "2026-07-31"));
        expect(at("NEXT_MONTH")).toEqual(range("2026-09-01", "2026-09-30"));
        expect(at("THIS_QUARTER")).toEqual(range("2026-07-01", "2026-09-30"));
        expect(at("LAST_QUARTER")).toEqual(range("2026-04-01", "2026-06-30"));
        expect(at("NEXT_QUARTER")).toEqual(range("2026-10-01", "2026-12-31"));
        expect(at("THIS_YEAR")).toEqual(range("2026-01-01", "2026-12-31"));
        expect(at("LAST_YEAR")).toEqual(range("2025-01-01", "2025-12-31"));
        expect(at("NEXT_YEAR")).toEqual(range("2027-01-01", "2027-12-31"));
        // LAST_N_DAYS:n is today and the n days before it; NEXT_N_DAYS:n starts tomorrow.
        expect(at("LAST_N_DAYS:30")).toEqual(range("2026-07-26", "2026-08-25"));
        expect(at("NEXT_N_DAYS:7")).toEqual(range("2026-08-26", "2026-09-01"));
        expect(at("N_DAYS_AGO:25")).toEqual(range("2026-07-31"));
        expect(at("2026-01-05")).toEqual(range("2026-01-05"));
        expect(at("nonsense")).toBeNull();
    });

    it("crosses year boundaries for months and quarters", () => {
        const january = new Date("2027-01-10T18:00:00.000Z");
        const at = (value) => resolveDateValue(value, january, { timeZone: "UTC" });
        expect(at("LAST_MONTH")).toEqual({ from: "2026-12-01", to: "2026-12-31" });
        expect(at("LAST_QUARTER")).toEqual({ from: "2026-10-01", to: "2026-12-31" });
        const december = new Date("2026-12-10T18:00:00.000Z");
        expect(resolveDateValue("NEXT_QUARTER", december, { timeZone: "UTC" })).toEqual({
            from: "2027-01-01",
            to: "2027-03-31"
        });
    });

    it("reads only well-formed relative dates", () => {
        expect(parseRelativeDate("last_n_days:90")).toEqual(expect.objectContaining({ count: 90 }));
        expect(parseRelativeDate("LAST_N_DAYS")).toBeNull(); // needs its number
        expect(parseRelativeDate("TODAY:3")).toBeNull(); // takes none
        expect(parseRelativeDate("LAST_N_WEEKS:2")).toBeNull(); // not offered
        expect(dateValueLabel("LAST_N_DAYS:90")).toBe("Last 90 days");
        expect(dateValueLabel("N_DAYS_AGO:3")).toBe("3 days ago");
        expect(dateValueLabel("THIS_QUARTER")).toBe("This quarter");
        expect(dateValueLabel("2026-01-05")).toBe("2026-01-05");
    });

    it("takes today from the user's time zone, not UTC", () => {
        // 03:00 UTC on the 26th is still the evening of the 25th in Los Angeles.
        const lateEvening = new Date("2026-08-26T03:00:00.000Z");
        const zone = (timeZone) => resolveDateValue("TODAY", lateEvening, { timeZone });
        expect(zone("America/Los_Angeles")).toEqual({ from: "2026-08-25", to: "2026-08-25" });
        expect(zone("Asia/Tokyo")).toEqual({ from: "2026-08-26", to: "2026-08-26" });
        expect(
            resolveDateValue("THIS_YEAR", new Date("2027-01-01T04:00:00.000Z"), { timeZone: "America/New_York" })
        ).toEqual({ from: "2026-01-01", to: "2026-12-31" });
    });

    it("starts the week on the locale's first day", () => {
        const tuesday = new Date("2026-08-25T18:00:00.000Z");
        const week = (firstDayOfWeek) => resolveDateValue("THIS_WEEK", tuesday, { timeZone: "UTC", firstDayOfWeek });
        expect(week(1)).toEqual({ from: "2026-08-23", to: "2026-08-29" }); // Sunday
        expect(week(2)).toEqual({ from: "2026-08-24", to: "2026-08-30" }); // Monday
        const sunday = new Date("2026-08-23T18:00:00.000Z");
        expect(resolveDateValue("THIS_WEEK", sunday, { timeZone: "UTC", firstDayOfWeek: 2 })).toEqual({
            from: "2026-08-17",
            to: "2026-08-23"
        });
    });

    it("compares against a range the way SOQL does", () => {
        jest.useFakeTimers().setSystemTime(new Date("2026-08-25T18:00:00.000Z"));
        try {
            const thisMonth = (operator) => ({ kind: FILTER_KIND.DATE, operator, value: "THIS_MONTH" });
            const july = "2026-07-31";
            const august = "2026-08-15";
            const september = "2026-09-01";
            const check = (operator) => [july, august, september].map((day) => matchesFilter(day, thisMonth(operator)));
            expect(check(FILTER_OPERATOR.EQUALS)).toEqual([false, true, false]);
            expect(check(FILTER_OPERATOR.NOT_EQUALS)).toEqual([true, false, true]);
            expect(check(FILTER_OPERATOR.LESS)).toEqual([true, false, false]);
            expect(check(FILTER_OPERATOR.GREATER)).toEqual([false, false, true]);
            expect(check(FILTER_OPERATOR.LESS_EQUAL)).toEqual([true, true, false]);
            expect(check(FILTER_OPERATOR.GREATER_EQUAL)).toEqual([false, true, true]);
            // A Datetime counts as the day it falls on for the user (Los Angeles in Jest).
            const today = { kind: FILTER_KIND.DATE, operator: FILTER_OPERATOR.EQUALS, value: "TODAY" };
            expect(matchesFilter("2026-08-26T03:00:00.000Z", today)).toBe(true);
            expect(matchesFilter("2026-08-25T03:00:00.000Z", today)).toBe(false);
        } finally {
            jest.useRealTimers();
        }
    });

    it("reads a rule or filter saved with a legacy relative-date operator", () => {
        expect(
            normalizeFilter({ kind: FILTER_KIND.DATE, operator: FILTER_OPERATOR.LAST_30, from: "a", to: "b" })
        ).toEqual({
            kind: FILTER_KIND.DATE,
            operator: FILTER_OPERATOR.EQUALS,
            value: "LAST_N_DAYS:30"
        });
        jest.useFakeTimers().setSystemTime(new Date("2026-08-25T18:00:00.000Z"));
        try {
            const isToday = { kind: FILTER_KIND.DATE, operator: FILTER_OPERATOR.TODAY };
            expect(isFilterActive(isToday)).toBe(true);
            expect(matchesFilter("2026-08-25", isToday)).toBe(true);
            expect(matchesFilter("2026-08-24", isToday)).toBe(false);
        } finally {
            jest.useRealTimers();
        }
    });
});

describe("describeFilter", () => {
    it("reads as a sentence for the pill", () => {
        expect(
            describeFilter("Industry", {
                kind: FILTER_KIND.PICKLIST,
                operator: FILTER_OPERATOR.EQUALS,
                values: ["Apparel"]
            })
        ).toBe("Industry is one of Apparel");
        expect(
            describeFilter("Revenue", { kind: FILTER_KIND.NUMBER, operator: FILTER_OPERATOR.GREATER, value: 500 })
        ).toBe("Revenue greater than 500");
        expect(
            describeFilter("Active", { kind: FILTER_KIND.BOOLEAN, operator: FILTER_OPERATOR.EQUALS, value: false })
        ).toBe("Active equals False");
    });

    it("omits the value for operators that do not take one", () => {
        expect(describeFilter("Industry", { kind: FILTER_KIND.TEXT, operator: FILTER_OPERATOR.BLANK })).toBe(
            "Industry is blank"
        );
        expect(
            describeFilter("Created", {
                kind: FILTER_KIND.DATE,
                operator: FILTER_OPERATOR.EQUALS,
                value: "LAST_N_DAYS:30"
            })
        ).toBe("Created equals Last 30 days");
    });

    it("counts rather than lists a long picklist selection", () => {
        const many = { kind: FILTER_KIND.PICKLIST, operator: FILTER_OPERATOR.EQUALS, values: ["a", "b", "c", "d"] };
        expect(describeFilter("Industry", many)).toBe("Industry is one of 4 values");
    });
});

describe("paginationItems", () => {
    const render = (current, total) =>
        paginationItems(current, total)
            .map((item) => (item.isGap ? "…" : String(item.page)))
            .join(" ");

    it("shows every page up to the truncation threshold", () => {
        // Eight is the point at which truncating stops saving width, so below it
        // nothing is hidden.
        expect(render(3, 7)).toBe("1 2 3 4 5 6 7");
        expect(render(4, 8)).toBe("1 2 3 4 5 6 7 8");
    });

    it("truncates on the right on the first page", () => {
        expect(render(1, 32)).toBe("1 2 3 4 … 32");
    });

    it("truncates on both sides in the middle", () => {
        // Window leans one before, two after.
        expect(render(5, 32)).toBe("1 … 4 5 6 7 … 32");
    });

    it("truncates on the left on the last page", () => {
        expect(render(32, 32)).toBe("1 … 29 30 31 32");
    });

    it("never renders an ellipsis that hides nothing", () => {
        // At page 2 the window starts at 1, so there is no left gap to mark.
        expect(render(2, 32)).toBe("1 2 3 4 … 32");
        // Symmetrically at the far end.
        expect(render(31, 32)).toBe("1 … 29 30 31 32");
    });

    it("never exceeds eight slots", () => {
        for (let total = 9; total <= 60; total += 1) {
            for (let page = 1; page <= total; page += 1) {
                expect(paginationItems(page, total).length).toBeLessThanOrEqual(8);
            }
        }
    });

    it("always includes the first and last page", () => {
        const items = paginationItems(17, 40)
            .filter((item) => !item.isGap)
            .map((item) => item.page);
        expect(items).toContain(1);
        expect(items).toContain(40);
    });

    it("marks exactly one page current, and clamps a page out of range", () => {
        expect(paginationItems(5, 32).filter((item) => item.isCurrent)).toHaveLength(1);
        expect(paginationItems(99, 10).find((item) => item.isCurrent).page).toBe(10);
        expect(paginationItems(0, 10).find((item) => item.isCurrent).page).toBe(1);
    });

    it("survives nonsense input", () => {
        expect(render(1, 0)).toBe("1");
        expect(render(undefined, undefined)).toBe("1");
    });
});

describe("rowsPerPageOptions", () => {
    const values = (...args) => rowsPerPageOptions(...args).map((option) => Number(option.value));

    it("offers the fixed steps", () => {
        expect(values(10, null)).toEqual([10, 25, 50, 100]);
    });

    it("drops options above the row cap, since each would yield one page", () => {
        expect(values(10, 30)).toEqual([10, 25]);
    });

    it("includes the admin's own page size when it is not a step", () => {
        // Otherwise the select cannot represent 15 and would silently change it.
        expect(values(15, null)).toEqual([10, 15, 25, 50, 100]);
    });

    it("never returns an empty list, even below the smallest step", () => {
        expect(values(5, 5)).toEqual([5]);
        expect(values(50, 3)).toEqual([3]);
    });
});

describe("editability", () => {
    const describeFor = (extra) => ({ Field: { label: "Field", dataType: "text", ...extra } });

    it("lets the column config opt a field in", () => {
        const [column] = buildColumns(
            ["Field"],
            { Field: { edit: true } },
            {
                describeByPath: describeFor({ isEditable: true })
            }
        );
        expect(column.editable).toBe(true);
    });

    it("refuses a record Id even when the config asks for it", () => {
        // A working text box over an 18-character key. Apex reports ID as
        // non-editable; the config used to override that outright.
        const [column] = buildColumns(
            ["Id"],
            { Id: { edit: true } },
            {
                describeByPath: { Id: { label: "Account ID", dataType: "text", displayType: "ID", isEditable: false } }
            }
        );
        expect(column.editable).toBe(false);
    });

    it("allows an updateable Date, which the datatable can edit after all", () => {
        // A line in the component reference claims dates cannot be inline-edited.
        // Observed behavior says otherwise: the picker opens and the edit commits.
        const [column] = buildColumns(
            ["Due"],
            { Due: { edit: true } },
            {
                describeByPath: {
                    Due: { label: "Due", dataType: "date-local", displayType: "DATE", isEditable: true }
                }
            }
        );
        expect(column.editable).toBe(true);
    });

    it("refuses an audit field, because it is not updateable", () => {
        // CreatedDate, LastModifiedDate and SystemModstamp all report isUpdateable
        // false, so no extra type list is needed to keep them read-only. Confirmed by
        // describe in the org.
        const [column] = buildColumns(
            ["CreatedDate"],
            { CreatedDate: { edit: true } },
            {
                describeByPath: {
                    CreatedDate: {
                        label: "Created Date",
                        dataType: "date",
                        displayType: "DATETIME",
                        isEditable: false
                    }
                }
            }
        );
        expect(column.editable).toBe(false);
    });

    it("refuses a formula or auto-number field", () => {
        const [column] = buildColumns(
            ["Field"],
            { Field: { edit: true } },
            {
                describeByPath: describeFor({ isEditable: false })
            }
        );
        expect(column.editable).toBe(false);
    });

    it("still trusts the config when there is no describe to check against", () => {
        // A user-defined object, or the Studio preview before Apex answers.
        const [column] = buildColumns(["Anything"], { Anything: { edit: true } }, {});
        expect(column.editable).toBe(true);
    });

    it("keeps forceReadOnly absolute", () => {
        const [column] = buildColumns(
            ["Field"],
            { Field: { edit: true } },
            {
                describeByPath: describeFor({ isEditable: true }),
                forceReadOnly: true
            }
        );
        expect(column.editable).toBe(false);
    });
});

describe("plain text columns", () => {
    const describeOf = (displayType, dataType = "text") => ({
        Title: { label: "Title", dataType, displayType, isEditable: true, length: 80 }
    });

    it("edits an editable Text field in place, on one line, bounded by its length", () => {
        const [column] = buildColumns(["Title"], { Title: { edit: true } }, { describeByPath: describeOf("STRING") });
        expect(column.type).toBe("fgridText");
        expect(column.typeAttributes).toEqual(
            expect.objectContaining({
                maxLength: 80,
                singleLine: true,
                rowKey: { fieldName: "Id" },
                columnKey: column.columnKey,
                label: "Title"
            })
        );
    });

    it("keeps a read-only Text field on the standard text type", () => {
        const [column] = buildColumns(["Title"], {}, { describeByPath: describeOf("STRING") });
        expect(column.type).toBe("text");
    });

    it.each([
        ["EMAIL", "email"],
        ["PHONE", "phone"],
        ["URL", "url"]
    ])("leaves %s fields on the datatable's editor", (displayType, dataType) => {
        const [column] = buildColumns(
            ["Title"],
            { Title: { edit: true } },
            { describeByPath: describeOf(displayType, dataType) }
        );
        expect(column.type).toBe(dataType);
    });

    it("leaves a Text field shown as Email on the datatable's editor", () => {
        const [column] = buildColumns(
            ["Title"],
            { Title: { edit: true, type: "email" } },
            { describeByPath: describeOf("STRING") }
        );
        expect(column.type).toBe("email");
    });

    it("stays native without a describe, where the field kind is unknown", () => {
        const [column] = buildColumns(["Title"], { Title: { edit: true } });
        expect(column.type).toBe("text");
    });
});

describe("long text columns", () => {
    const longText = (extra = {}) => ({
        Description: {
            label: "Description",
            dataType: "text",
            displayType: "TEXTAREA",
            isEditable: true,
            isLongText: true,
            length: 32000,
            ...extra
        }
    });

    it("uses the textarea cell when editable, bounded by the field length", () => {
        // The datatable's own text editor is a single line, which would flatten the
        // newlines out of a long text field and save it back that way.
        const [column] = buildColumns(["Description"], { Description: { edit: true } }, { describeByPath: longText() });
        expect(column.type).toBe("fgridLongText");
        expect(column.typeAttributes.maxLength).toBe(32000);
    });

    it("passes Turn URLs into Links to the long text cell", () => {
        const [column] = buildColumns(
            ["Description"],
            { Description: { edit: true, linkify: true } },
            { describeByPath: longText() }
        );
        expect(column.typeAttributes).toEqual(expect.objectContaining({ maxLength: 32000, linkify: true }));
    });

    it("tells the cell its row key, column key and label, for editing in place", () => {
        const [column] = buildColumns(
            ["Description"],
            { Description: { edit: true } },
            { describeByPath: longText(), keyField: "External_Id__c" }
        );
        expect(column.typeAttributes).toEqual(
            expect.objectContaining({
                rowKey: { fieldName: "External_Id__c" },
                columnKey: column.columnKey,
                label: "Description"
            })
        );
    });

    it("keys the cell by Id when no key field is given", () => {
        const [column] = buildColumns(["Description"], { Description: { edit: true } }, { describeByPath: longText() });
        expect(column.typeAttributes.rowKey).toEqual({ fieldName: "Id" });
    });

    it("stays plain text when not editable", () => {
        // Read-only, the custom cell would add a render path for no visible gain.
        const [column] = buildColumns(["Description"], {}, { describeByPath: longText() });
        expect(column.type).toBe("text");
    });

    it("leaves rich text read-only, since Apex reports it non-editable", () => {
        // Rich text stores HTML; a plain textarea would re-save raw markup.
        const [column] = buildColumns(
            ["Body"],
            { Body: { edit: true } },
            {
                describeByPath: {
                    Body: {
                        label: "Body",
                        dataType: "text",
                        displayType: "TEXTAREA",
                        isEditable: false,
                        isLongText: false,
                        isRichText: true
                    }
                }
            }
        );
        expect(column.editable).toBe(false);
        expect(column.type).toBe("fgridRichText");
    });

    it("reads a saved Long Text as Text, so a plain text field edits on one line", () => {
        // Long Text was once the admin's choice, and on a 255-character field it
        // gave a textarea with no cap. The field decides now.
        const [column] = buildColumns(
            ["Name"],
            { Name: { type: "fgridLongText", edit: true } },
            {
                describeByPath: {
                    Name: { label: "Name", dataType: "text", displayType: "STRING", isEditable: true, length: 255 }
                }
            }
        );
        // Editable Text edits in place on one line (fgridText), not in a textarea.
        expect(column.type).toBe("fgridText");
        expect(column.typeAttributes.singleLine).toBe(true);
        expect(parseColumnConfig({ Name: { type: "fgridLongText" } }).Name.type).toBe("text");
    });

    it("keeps the textarea for a text area saved as Long Text", () => {
        const [column] = buildColumns(
            ["Description"],
            { Description: { type: "fgridLongText", edit: true } },
            { describeByPath: longText() }
        );
        expect(column.type).toBe("fgridLongText");
    });
});

describe("rich text columns", () => {
    const describeByPath = {
        Body: { label: "Body", dataType: "text", displayType: "TEXTAREA", isEditable: false, isRichText: true }
    };

    it("renders formatted, and searches the words rather than the markup", () => {
        const columns = buildColumns(["Body"], {}, { describeByPath });
        expect(columns[0].type).toBe("fgridRichText");

        const rows = buildRows([{ Id: "1", Body: "<p><strong>Acme</strong> renewal</p>" }], columns);
        expect(rows[0].Body).toBe("<p><strong>Acme</strong> renewal</p>");
        expect(searchRows(rows, columns, "acme renewal")).toHaveLength(1);
        expect(searchRows(rows, columns, "strong")).toHaveLength(0);
        // The hover text: with wrapping limited to three lines, the only way to
        // read the rest.
        expect(columns[0].typeAttributes.plainText).toEqual({ fieldName: columns[0].fgridTextField });
        expect(rows[0][columns[0].fgridTextField]).toBe("Acme renewal");
    });

    it("links bare URLs only when Turn URLs into Links is on, opening where the grid says", () => {
        const html = (config, options = {}) => {
            const columns = buildColumns(["Body"], { Body: config }, { describeByPath, ...options });
            const [row] = buildRows(
                [{ Id: "1", Body: '<p>See www.acme.com and <a href="https://x.test" target="_blank">X</a></p>' }],
                columns
            );
            expect(columns[0].typeAttributes.html).toEqual({ fieldName: columns[0].fgridRichHtmlField });
            return row[columns[0].fgridRichHtmlField];
        };
        expect(html({})).toBe(
            '<p>See www.acme.com and <a href="https://x.test" target="_blank" rel="noopener">X</a></p>'
        );
        expect(html({ linkify: true }, { openLinksInSameTab: true })).toBe(
            '<p>See <a href="http://www.acme.com" target="_self" rel="noopener">www.acme.com</a> and ' +
                '<a href="https://x.test" target="_self" rel="noopener">X</a></p>'
        );
    });

    it("strips tags without running words together", () => {
        expect(plainTextOf("<p>One</p><ul><li>Two</li><li>Three<br>Four</li></ul>")).toBe("One\nTwo\nThree\nFour");
        expect(plainTextOf("<b>Acme</b>Corp &amp; Sons&nbsp;Ltd")).toBe("AcmeCorp & Sons Ltd");
        expect(plainTextOf(null)).toBeNull();
    });
});

describe("percent columns", () => {
    const columns = buildColumns(["Margin"], { Margin: { type: "percent" } });

    it("keeps the stored percent, so the editor shows 67 for 67% as a record page does", () => {
        // The standard `percent` type needs 0.67, and its editor then shows 0.67.
        const [row] = buildRows([{ Id: "a", Margin: 67 }], columns, "Id");
        expect(row.Margin).toBe(67);
    });

    it("renders through our percent cell, right-aligned like the other numbers", () => {
        const [column] = columns;
        expect(column.type).toBe(PERCENT_TYPE);
        expect(column.cellAttributes.alignment).toBe("right");
        // The standard editor's step; without one a decimal percent is invalid.
        expect(column.typeAttributes.step).toBe(0.01);
    });

    it("keeps an alignment and step the admin set", () => {
        const [column] = buildColumns(["Margin"], { Margin: { type: "percent", align: "center", step: 0.1 } });
        expect(column.cellAttributes.alignment).toBe("center");
        expect(column.typeAttributes.step).toBe(0.1);
    });

    it("filters as a number against the percent the user typed", () => {
        const rows = buildRows(
            [
                { Id: "a", Margin: 25 },
                { Id: "b", Margin: 75 }
            ],
            columns,
            "Id"
        );
        expect(filterKindFor(columns[0])).toBe(FILTER_KIND.NUMBER);
        const found = filterRows(rows, {
            Margin: { kind: FILTER_KIND.NUMBER, operator: FILTER_OPERATOR.GREATER, value: 50 }
        });
        expect(found.map((row) => row.Id)).toEqual(["b"]);
    });

    it("leaves a blank percent alone rather than turning it into zero", () => {
        const [row] = buildRows([{ Id: "a", Margin: null }], columns, "Id");
        expect(row.Margin).toBeNull();
    });

    it("samples whole percents for the preview", () => {
        const [row] = buildSampleRows(["Margin"], { Margin: { type: "percent" } }, 1);
        expect(row.Margin).toBe(11);
    });
});

describe("time columns", () => {
    const describeTime = { Start__c: { label: "Start", dataType: "text", displayType: "TIME", isEditable: true } };

    it("uses the time cell, so the raw value is never rendered", () => {
        // A Time arrives from Apex as 14:30:00.000Z, which a text cell shows verbatim.
        const [column] = buildColumns(["Start__c"], {}, { describeByPath: describeTime });
        expect(column.type).toBe("fgridTime");
    });

    it("uses the time cell even when read-only", () => {
        // Unlike picklists, a read-only Time is not indistinguishable from text.
        const [column] = buildColumns(["Start__c"], { Start__c: { edit: false } }, { describeByPath: describeTime });
        expect(column.type).toBe("fgridTime");
        expect(column.editable).toBe(false);
    });

    it("leaves the stored value untouched for the cell to format", () => {
        // Nothing is formatted here: the display template hands the raw value to
        // lightning-formatted-time. Leaving it alone is also what keeps sorting
        // correct, since HH:mm:ss orders lexically.
        const columns = buildColumns(["Start__c"], {}, { describeByPath: describeTime });
        const [row] = buildRows([{ Id: "a", Start__c: "14:30:00.000Z" }], columns, "Id");
        expect(row.Start__c).toBe("14:30:00.000Z");
    });

    it("adds no synthetic row fields for a time column", () => {
        const columns = buildColumns(["Start__c"], {}, { describeByPath: describeTime });
        const [row] = buildRows([{ Id: "a", Start__c: "14:30:00.000Z" }], columns, "Id");
        expect(Object.keys(row).filter((key) => key.includes("fgridTime"))).toEqual([]);
    });
});

describe("date and datetime formatting", () => {
    const datetime = { When__c: { label: "When", dataType: "date", displayType: "DATETIME", isEditable: true } };
    const dateOnly = { Due__c: { label: "Due", dataType: "date-local", displayType: "DATE", isEditable: true } };

    it("shows the time on a Datetime column", () => {
        // With no typeAttributes the component uses a medium DATE format, so a
        // Datetime rendered as "Apr 18, 2024" and the time was invisible.
        const [column] = buildColumns(["When__c"], {}, { describeByPath: datetime });
        expect(column.type).toBe("date");
        expect(column.typeAttributes).toMatchObject({ hour: "2-digit", minute: "2-digit" });
    });

    it("lets an admin's typeAttribs win over the datetime defaults", () => {
        const [column] = buildColumns(
            ["When__c"],
            { When__c: { typeAttribs: { year: "2-digit" } } },
            { describeByPath: datetime }
        );
        expect(column.typeAttributes.year).toBe("2-digit");
        expect(column.typeAttributes.hour).toBeUndefined();
    });

    it("leaves a plain Date column on date-local with no typeAttributes", () => {
        // date-local performs no timezone conversion, which is what keeps a
        // YYYY-MM-DD value showing the same day everywhere.
        const [column] = buildColumns(["Due__c"], {}, { describeByPath: dateOnly });
        expect(column.type).toBe("date-local");
        expect(column.typeAttributes).toBeUndefined();
    });

    it("moves a formatted Date column to date and pins it to UTC", () => {
        // date-local ignores typeAttributes, so custom formatting means switching to
        // `date` — which converts to the user's zone and can show the wrong day
        // unless the timezone is pinned, exactly as the reference prescribes.
        const [column] = buildColumns(
            ["Due__c"],
            { Due__c: { typeAttribs: { month: "long" } } },
            { describeByPath: dateOnly }
        );
        expect(column.type).toBe("date");
        expect(column.typeAttributes).toMatchObject({ month: "long", timeZone: "UTC" });
    });

    it("does not override a timezone the admin set deliberately", () => {
        const [column] = buildColumns(
            ["Due__c"],
            { Due__c: { typeAttribs: { timeZone: "America/New_York" } } },
            { describeByPath: dateOnly }
        );
        expect(column.typeAttributes.timeZone).toBe("America/New_York");
    });
});

describe("datetime timezone", () => {
    const datetime = { When__c: { label: "When", dataType: "date", displayType: "DATETIME", isEditable: true } };

    it("renders a Datetime in the user's Salesforce timezone", () => {
        // Not the browser's. The two disagree whenever a laptop clock differs from
        // the user record, and the cell would be out by the difference.
        const [column] = buildColumns(
            ["When__c"],
            {},
            { describeByPath: datetime, userTimeZone: "America/Los_Angeles" }
        );
        expect(column.typeAttributes.timeZone).toBe("America/Los_Angeles");
    });

    it("lets an explicit timezone win over the user's", () => {
        const [column] = buildColumns(
            ["When__c"],
            { When__c: { typeAttribs: { timeZone: "UTC" } } },
            { describeByPath: datetime, userTimeZone: "America/Los_Angeles" }
        );
        expect(column.typeAttributes.timeZone).toBe("UTC");
    });

    it("omits the timezone when the org did not supply one", () => {
        const [column] = buildColumns(["When__c"], {}, { describeByPath: datetime });
        expect(column.typeAttributes.timeZone).toBeUndefined();
    });
});

describe("read-only lock reflects configuration, not the preview", () => {
    const describeFor = {
        Name: { label: "Name", dataType: "text", isEditable: true },
        CreatedDate: { label: "Created", dataType: "date", isEditable: false }
    };

    it("locks only the columns that are not configured as editable", () => {
        const [name, created] = buildColumns(
            ["Name", "CreatedDate"],
            { Name: { edit: true } },
            { describeByPath: describeFor, readOnlyIcon: true }
        );

        expect(name.displayReadOnlyIcon).toBeUndefined();
        expect(created.displayReadOnlyIcon).toBe(true);
    });

    it("keeps those same locks in the Studio preview", () => {
        // The preview forces every column read-only because it cannot edit anything,
        // which used to put a lock on all of them — including a column the admin had
        // just ticked Edit on.
        const [name, created] = buildColumns(
            ["Name", "CreatedDate"],
            { Name: { edit: true } },
            { describeByPath: describeFor, readOnlyIcon: true, forceReadOnly: true }
        );

        expect(name.editable).toBe(false);
        expect(name.displayReadOnlyIcon).toBeUndefined();
        expect(created.displayReadOnlyIcon).toBe(true);
    });
});

describe("an editable Name column is not linked", () => {
    // A link column's fieldName is rewritten to the generated URL field, and the
    // inline editor binds to fieldName — so linking an editable Name column put the
    // record URL in the edit box, and saving would have written it over the name.
    const nameDescribe = { Name: { label: "Name", dataType: "text", isEditable: true, isNameField: true } };

    it("links the Name field when it is read-only", () => {
        const [column] = buildColumns(["Name"], {}, { describeByPath: nameDescribe, linkNameField: true });

        expect(column.type).toBe("url");
        expect(column.fieldName).not.toBe("Name");
    });

    it("keeps the real field when the admin ticked Edit", () => {
        const [column] = buildColumns(
            ["Name"],
            { Name: { edit: true } },
            { describeByPath: nameDescribe, linkNameField: true }
        );

        expect(column.fieldName).toBe("Name");
        expect(column.type).not.toBe("url");
        expect(column.editable).toBe(true);
    });

    it("makes the same choice in the Studio preview", () => {
        // The preview forces every column read-only, so testing column.editable here
        // would have linked it in the preview and not at runtime.
        const [column] = buildColumns(
            ["Name"],
            { Name: { edit: true } },
            { describeByPath: nameDescribe, linkNameField: true, forceReadOnly: true }
        );

        expect(column.fieldName).toBe("Name");
        expect(column.type).not.toBe("url");
    });
});

describe("sorting ignores case", () => {
    // Not a setting. Comparing raw strings compares character codes, which puts every
    // capitalized value ahead of every lowercase one, and no end-user reason to want
    // that was found.
    const rows = [{ Name: "Zebra" }, { Name: "acme corp" }, { Name: "Bahringer" }];

    it("orders text the way a reader expects", () => {
        expect(sortRows(rows, "Name", "asc").map((r) => r.Name)).toEqual(["acme corp", "Bahringer", "Zebra"]);
    });

    it("reverses cleanly", () => {
        expect(sortRows(rows, "Name", "desc").map((r) => r.Name)).toEqual(["Zebra", "Bahringer", "acme corp"]);
    });

    it("leaves numbers alone", () => {
        const numeric = [{ N: 10 }, { N: 2 }, { N: 33 }];
        expect(sortRows(numeric, "N", "asc").map((r) => r.N)).toEqual([2, 10, 33]);
    });
});

describe("show blanks first", () => {
    const rows = [{ Name: "Zebra" }, { Name: null }, { Name: "acme" }, { Name: "" }];

    it("sends blanks to the bottom by default, in both directions", () => {
        // Blanks are grouped rather than sorted, so reversing does not scatter them
        // through the middle.
        expect(sortRows(rows, "Name", "asc").map((r) => r.Name)).toEqual(["acme", "Zebra", null, ""]);
        expect(sortRows(rows, "Name", "desc").map((r) => r.Name)).toEqual(["Zebra", "acme", null, ""]);
    });

    it("sends them to the top when asked", () => {
        expect(sortRows(rows, "Name", "asc", true).map((r) => r.Name)).toEqual([null, "", "acme", "Zebra"]);
        expect(sortRows(rows, "Name", "desc", true).map((r) => r.Name)).toEqual([null, "", "Zebra", "acme"]);
    });

    it("offers the action on any sortable column, ticked only where it is on", () => {
        const describeFor = { Name: { label: "Name", dataType: "text", isSortable: true } };
        const [plain] = buildColumns(["Name"], {}, { describeByPath: describeFor });
        const [ticked] = buildColumns(["Name"], {}, { describeByPath: describeFor, blanksFirstFields: ["Name"] });

        const find = (column) => column.actions.find((a) => a.name === BLANKS_FIRST_ACTION_NAME);
        expect(find(plain).checked).toBe(false);
        expect(find(ticked).checked).toBe(true);
    });

    it("offers no actions at all when header actions are hidden", () => {
        const [column] = buildColumns(
            ["Name"],
            {},
            { describeByPath: { Name: { label: "Name", dataType: "text" } }, hideHeaderActions: true }
        );
        expect(column.actions).toBeUndefined();
    });
});

describe("picklist options are the active values only", () => {
    // Matching a record page: a stored value that has since been deactivated is not
    // offered, and changing away from it is one-way unless the user cancels. The old
    // behavior injected it into that row's own list, which is why options used to be
    // addressed per row at all.
    const describeFor = {
        Rating: {
            label: "Rating",
            dataType: "picklist",
            displayType: "PICKLIST",
            isEditable: true,
            picklistOptions: [
                { label: "Hot", value: "Hot" },
                { label: "Warm", value: "Warm" }
            ]
        }
    };

    it("offers the active values as one list on the column", () => {
        const [column] = buildColumns(
            ["Rating"],
            { Rating: { edit: true } },
            { describeByPath: describeFor, allowNone: false }
        );

        expect(column.type).toBe("fgridPicklist");
        expect(column.typeAttributes.options).toEqual([
            { label: "Hot", value: "Hot" },
            { label: "Warm", value: "Warm" }
        ]);
    });

    it("does not offer a stored value that is no longer active", () => {
        const [column] = buildColumns(["Rating"], { Rating: { edit: true } }, { describeByPath: describeFor });
        const [row] = buildRows([{ Id: "a", Rating: "Retired" }], [column], "Id");

        expect(column.typeAttributes.options.map((o) => o.value)).not.toContain("Retired");
        // And no per-row option list is built any more.
        expect(Object.keys(row).some((key) => key.includes("Options"))).toBe(false);
    });

    it("puts --None-- at the top when it is allowed, and omits it when not", () => {
        const allowed = buildColumns(
            ["Rating"],
            { Rating: { edit: true } },
            { describeByPath: describeFor, allowNone: true }
        )[0];
        expect(allowed.typeAttributes.options[0]).toEqual({ label: "--None--", value: "" });

        const hidden = buildColumns(
            ["Rating"],
            { Rating: { edit: true } },
            { describeByPath: describeFor, allowNone: false }
        )[0];
        expect(hidden.typeAttributes.options.map((o) => o.value)).not.toContain("");
    });

    it("still splits a multi-select's stored value per row", () => {
        const multi = {
            Tags: {
                label: "Tags",
                dataType: "picklist",
                displayType: "MULTIPICKLIST",
                isEditable: true,
                picklistOptions: [
                    { label: "A", value: "A" },
                    { label: "B", value: "B" }
                ]
            }
        };
        const [column] = buildColumns(["Tags"], { Tags: { edit: true } }, { describeByPath: multi });
        const [row] = buildRows([{ Id: "a", Tags: "A;B" }], [column], "Id");

        expect(row["Tags" + PICKLIST_SELECTED_SUFFIX]).toEqual(["A", "B"]);
        // No --None-- for a checkbox group: clearing every box already says that.
        expect(column.typeAttributes.options.map((o) => o.value)).toEqual(["A", "B"]);
    });
});

describe("record-type and dependent picklists", () => {
    const describeFor = {
        Type: {
            label: "Type",
            dataType: "picklist",
            displayType: "PICKLIST",
            isEditable: true,
            picklistOptions: [
                { label: "Retail", value: "Retail" },
                { label: "Wholesale", value: "Wholesale" }
            ]
        },
        SubType: {
            label: "Sub Type",
            dataType: "picklist",
            displayType: "PICKLIST",
            isEditable: true,
            controllerField: "Type",
            picklistOptions: [
                { label: "Shop", value: "Shop" },
                { label: "Depot", value: "Depot" }
            ]
        }
    };
    const config = { Type: { edit: true }, SubType: { edit: true } };

    // One UI API payload: values narrowed to the record type, plus validFor indexing
    // into controllerValues.
    const payload = {
        SubType: {
            controllerValues: { Retail: 0, Wholesale: 1 },
            values: [
                { label: "Shop", value: "Shop", validFor: [0] },
                { label: "Depot", value: "Depot", validFor: [1] }
            ]
        }
    };
    const context = {
        recordTypeFor: (record) => record?.RecordTypeId || MASTER_RECORD_TYPE_ID,
        valuesFor: (recordTypeId, field) => (recordTypeId === "012A" ? payload[field] : null)
    };

    function build(options = {}) {
        return buildColumns(["Type", "SubType"], config, {
            describeByPath: describeFor,
            allowNone: false,
            ...options
        });
    }

    it("marks a dependent column with the chosen icon", () => {
        const [, subType] = build({ dependentPicklistIcon: "utility:hierarchy" });
        expect(subType.iconName).toBe("utility:hierarchy");
    });

    it("marks it in a read-only preview too", () => {
        // The Studio forces every column read-only. Testing editability here would
        // have shown the mark at runtime and hidden it in the preview.
        const [, subType] = build({ dependentPicklistIcon: "utility:hierarchy", forceReadOnly: true });
        expect(subType.iconName).toBe("utility:hierarchy");
    });

    it("shows no icon when the admin clears it", () => {
        const [, subType] = build({ dependentPicklistIcon: "" });
        expect(subType.iconName).toBeUndefined();
    });

    it("leaves an independent column unmarked", () => {
        const [type] = build({ dependentPicklistIcon: "utility:hierarchy" });
        expect(type.iconName).toBeUndefined();
    });

    it("keeps options on the column when nothing can vary per row", () => {
        const [type] = buildColumns(["Type"], { Type: { edit: true } }, { describeByPath: { Type: describeFor.Type } });
        expect(Array.isArray(type.typeAttributes.options)).toBe(true);
    });

    it("moves them to a row field once a column is dependent", () => {
        const [, subType] = build();
        expect(subType.typeAttributes.options.fieldName).toBe("SubType" + PICKLIST_OPTIONS_SUFFIX);
    });

    it("narrows a dependent picklist to its controlling value", () => {
        const columns = build();
        const [retail, wholesale] = buildRows(
            [
                { Id: "a", RecordTypeId: "012A", Type: "Retail" },
                { Id: "b", RecordTypeId: "012A", Type: "Wholesale" }
            ],
            columns,
            "Id",
            context
        );

        expect(retail["SubType" + PICKLIST_OPTIONS_SUFFIX].map((o) => o.value)).toEqual(["Shop"]);
        expect(wholesale["SubType" + PICKLIST_OPTIONS_SUFFIX].map((o) => o.value)).toEqual(["Depot"]);
    });

    it("locks the cell when the controlling field is blank", () => {
        const columns = build();
        const [row] = buildRows([{ Id: "a", RecordTypeId: "012A", Type: null }], columns, "Id", context);

        expect(row["SubType" + PICKLIST_OPTIONS_SUFFIX]).toEqual([]);
        expect(row["SubType" + PICKLIST_LOCKED_SUFFIX]).toBe(true);
    });

    it("names the controlling field in the locked placeholder", () => {
        const [, subType] = build();
        expect(subType.typeAttributes.lockedText).toBe("Set Type first");
    });

    it("shares one array between rows that resolve the same way", () => {
        // The cache is keyed by record type, field and controlling value, so a grid of
        // 2000 rows builds a handful of arrays rather than 2000.
        const columns = build();
        const rows = buildRows(
            [
                { Id: "a", RecordTypeId: "012A", Type: "Retail" },
                { Id: "b", RecordTypeId: "012A", Type: "Retail" }
            ],
            columns,
            "Id",
            context
        );

        expect(rows[0]["SubType" + PICKLIST_OPTIONS_SUFFIX]).toBe(rows[1]["SubType" + PICKLIST_OPTIONS_SUFFIX]);
    });

    it("narrows from an UNSAVED controlling value", () => {
        // A record page narrows the dependent picklist the moment the controlling one
        // is chosen, not when it is saved. The record still says Retail; the draft says
        // Wholesale.
        const columns = build();
        const withDraft = {
            ...context,
            controllingValueFor: () => "Wholesale"
        };
        const [row] = buildRows([{ Id: "a", RecordTypeId: "012A", Type: "Retail" }], columns, "Id", withDraft);

        expect(row["SubType" + PICKLIST_OPTIONS_SUFFIX].map((o) => o.value)).toEqual(["Depot"]);
    });

    it("locks again when the controlling field is cleared but not saved", () => {
        const columns = build();
        const cleared = { ...context, controllingValueFor: () => "" };
        const [row] = buildRows([{ Id: "a", RecordTypeId: "012A", Type: "Retail" }], columns, "Id", cleared);

        expect(row["SubType" + PICKLIST_LOCKED_SUFFIX]).toBe(true);
    });

    it("uses the stored value when there is no draft for that field", () => {
        // `undefined` means "no pending change", which is different from a pending
        // change TO undefined — the second must not fall back to the record.
        const columns = build();
        const noDraft = { ...context, controllingValueFor: () => undefined };
        const [row] = buildRows([{ Id: "a", RecordTypeId: "012A", Type: "Retail" }], columns, "Id", noDraft);

        expect(row["SubType" + PICKLIST_OPTIONS_SUFFIX].map((o) => o.value)).toEqual(["Shop"]);
    });

    it("falls back to the describe values when no payload answers", () => {
        // An unfetched record type, or a field missing from the payload: show the
        // unfiltered list rather than an empty one nobody asked for.
        const columns = build();
        const [row] = buildRows([{ Id: "a", RecordTypeId: "012ZZZ", Type: "Retail" }], columns, "Id", context);

        expect(row["SubType" + PICKLIST_OPTIONS_SUFFIX].map((o) => o.value)).toEqual(["Shop", "Depot"]);
        expect(row["SubType" + PICKLIST_LOCKED_SUFFIX]).toBe(false);
    });
});

describe("URL field columns", () => {
    const describeByPath = { Website: { label: "Website", dataType: "url", displayType: "URL", isEditable: true } };

    it("shows the stored value and opens a new tab, as a record page does", () => {
        const [column] = buildColumns(["Website"], {}, { describeByPath });
        expect(column.fieldName).toBe("Website");
        expect(column.typeAttributes).toEqual({ label: { fieldName: "Website" }, target: "_blank" });
    });

    it("opens in the same tab when the grid says so", () => {
        const [column] = buildColumns(["Website"], {}, { describeByPath, openLinksInSameTab: true });
        expect(column.typeAttributes.target).toBe("_self");
    });

    it("opens lookups where the grid's links open", () => {
        const lookup = {
            ParentId: { label: "Parent", dataType: "text", displayType: "REFERENCE", referenceTo: "Account" }
        };
        const target = (openLinksInSameTab) =>
            buildColumns(["ParentId"], {}, { describeByPath: lookup, openLinksInSameTab })[0].typeAttributes.target;
        expect(target(false)).toBe("_blank");
        expect(target(true)).toBe("_self");
    });
});

describe("HYPERLINK() formula columns", () => {
    const describeByPath = {
        Website_Link__c: {
            label: "Website Link",
            dataType: "url",
            displayType: "STRING",
            isEditable: false,
            isHtmlFormula: true,
            isLinkFormula: true
        }
    };

    it("reads the address and label of the formula's tag, as measured in the org", () => {
        expect(linkOf('<a href="https://www.salesforce.com" target="_blank">Flow Grid Link Test</a>')).toEqual({
            url: "https://www.salesforce.com",
            label: "Flow Grid Link Test"
        });
        expect(linkOf('<a href="/001Ws00006FctxX" target="_self">Open Acme &amp; Co</a>')).toEqual({
            url: "/001Ws00006FctxX",
            label: "Open Acme & Co"
        });
    });

    it("falls back to the address for a picture or empty label, and to no link without a tag", () => {
        expect(linkOf('<a href="https://x.test"><img src="/a.png"/></a>').label).toBe("https://x.test");
        expect(linkOf('<a href="" target="_blank">Blank</a>').url).toBeNull();
        expect(linkOf("https://x.test").url).toBeNull();
        expect(linkOf(null)).toEqual({ url: null, label: null });
    });

    it("makes the column a read-only link cell on its own, and fills each row", () => {
        const columns = buildColumns(["Website_Link__c"], {}, { describeByPath });
        const [column] = columns;
        expect(column).toEqual(
            expect.objectContaining({
                type: "url",
                editable: false,
                fieldName: "Website_Link__c__fgridUrl",
                fgridLinkFor: "Website_Link__c",
                fgridTextField: "Website_Link__c__fgridLinkLabel",
                typeAttributes: {
                    label: { fieldName: "Website_Link__c__fgridLinkLabel" },
                    target: "_blank"
                }
            })
        );

        const [row] = buildRows(
            [{ Id: "001A", Website_Link__c: '<a href="www.burlington.com" target="_blank">Burlington</a>' }],
            columns
        );
        expect(row.Website_Link__c__fgridUrl).toBe("www.burlington.com");
        expect(row.Website_Link__c__fgridLinkLabel).toBe("Burlington");
    });

    it("opens where the grid's links open, whatever the formula's target says", () => {
        const target = (openLinksInSameTab) =>
            buildColumns(["Website_Link__c"], {}, { describeByPath, openLinksInSameTab })[0].typeAttributes.target;
        expect(target(false)).toBe("_blank");
        expect(target(true)).toBe("_self");
    });

    it("stays a link when URL is chosen, and shows the markup only when Text is", () => {
        expect(
            buildColumns(["Website_Link__c"], { Website_Link__c: { type: "url" } }, { describeByPath })[0].fieldName
        ).toBe("Website_Link__c__fgridUrl");
        const [asText] = buildColumns(["Website_Link__c"], { Website_Link__c: { type: "text" } }, { describeByPath });
        expect(asText.type).toBe("text");
        expect(asText.fieldName).toBe("Website_Link__c");
    });
});

describe("image columns", () => {
    const photo = { Photo__c: { label: "Photo", dataType: "url", displayType: "URL", isEditable: true } };
    const formula = {
        Logo__c: { label: "Logo", dataType: "text", displayType: "STRING", isEditable: false, isHtmlFormula: true }
    };

    it("reads an address as it is", () => {
        expect(imageOf(" /resource/Logo ")).toEqual({ url: "/resource/Logo", alt: null });
        expect(imageOf("https://cdn.example.com/a.png").url).toBe("https://cdn.example.com/a.png");
    });

    it("reads an IMAGE() formula's src and alt, entities decoded", () => {
        expect(imageOf('<img src="/img/a.png?x=1&amp;y=2" alt="Acme &amp; Co" border="0"/>')).toEqual({
            url: "/img/a.png?x=1&y=2",
            alt: "Acme & Co"
        });
    });

    it("treats a blank formula, whose src is a single space, as no image", () => {
        expect(imageOf('<img src=" " alt="Bahringer Group" border="0"/>').url).toBeNull();
        expect(imageOf(null)).toEqual({ url: null, alt: null });
    });

    it("drops anything that is not a web address or a path on the org", () => {
        // Built at runtime: the literal trips the no-script-url lint rule.
        const scriptUrl = ["javascript", "alert(1)"].join(":");
        expect(imageOf(scriptUrl).url).toBeNull();
        expect(imageOf("data:image/png;base64,AAAA").url).toBeNull();
        expect(imageOf('<img src="javascript:alert(1)" alt="x"/>').url).toBeNull();
    });

    it("makes an IMAGE() formula an Image column on its own", () => {
        const [column] = buildColumns(["Logo__c"], {}, { describeByPath: formula });
        expect(column.type).toBe("fgridImage");
        expect(column.typeAttributes).toEqual(
            expect.objectContaining({
                imageUrl: { fieldName: "Logo__c__fgridImageUrl" },
                imageAlt: { fieldName: "Logo__c__fgridImageAlt" },
                imageSize: "medium",
                label: "Logo"
            })
        );
    });

    it("leaves an IMAGE() formula as the admin's chosen type", () => {
        const [column] = buildColumns(["Logo__c"], { Logo__c: { type: "text" } }, { describeByPath: formula });
        expect(column.type).toBe("text");
    });

    it("shows a URL field as an image when chosen, read-only even if editable", () => {
        const [column] = buildColumns(
            ["Photo__c"],
            { Photo__c: { type: "fgridImage", edit: true, imageSize: "large" } },
            { describeByPath: photo }
        );
        expect(column.type).toBe("fgridImage");
        expect(column.editable).toBe(false);
        expect(column.typeAttributes.imageSize).toBe("large");
    });

    it("fills the address and alt text on every row, for the cell and for search", () => {
        const columns = buildColumns(["Logo__c"], {}, { describeByPath: formula });
        const [row] = buildRows(
            [{ Id: "001A", Logo__c: '<img src="/resource/Logo" alt="Acme" border="0"/>' }],
            columns
        );
        expect(row.Logo__c__fgridImageUrl).toBe("/resource/Logo");
        expect(row.Logo__c__fgridImageAlt).toBe("Acme");
        expect(columns[0].fgridTextField).toBe("Logo__c__fgridImageUrl");
    });
});

describe("flowOutcomeMessage", () => {
    it("uses Salesforce's own wording for success and error, whatever the count", () => {
        expect(flowOutcomeMessage("success")).toBe("Your changes are saved.");
        expect(flowOutcomeMessage("success", { count: 4 })).toBe("Your changes are saved.");
        expect(flowOutcomeMessage("error")).toBe("Your changes couldn't be saved.");
        expect(flowOutcomeMessage("error", { count: 4 })).toBe("Your changes couldn't be saved.");
    });

    it("names the object and record for one deletion", () => {
        expect(
            flowOutcomeMessage("deleted", { count: 1, objectLabel: "Account", recordName: "Schroeder and Sons" })
        ).toBe('Account "Schroeder and Sons" was deleted.');
    });

    it("counts several deletions with the plural label", () => {
        expect(flowOutcomeMessage("deleted", { count: 3, pluralLabel: "Accounts" })).toBe("3 Accounts were deleted.");
    });

    it("falls back to plain wording without a label or name", () => {
        expect(flowOutcomeMessage("deleted")).toBe("The record was deleted.");
        expect(flowOutcomeMessage("deleted", { count: 1, objectLabel: "Account" })).toBe("The record was deleted.");
        expect(flowOutcomeMessage("deleted", { count: 2 })).toBe("2 records were deleted.");
    });
});

describe("parseHeaderActions", () => {
    it("fills labels and names from the header types and drops row-only ones", () => {
        const parsed = parseHeaderActions(
            JSON.stringify([{ type: "Flow" }, { type: "RemoveSelected" }, { type: "Remove" }, { type: "Next" }])
        );
        expect(parsed.map((action) => action.label)).toEqual(["Run Flow", "Remove Selected", "Next"]);
        expect(parsed.map((action) => action.name)).toEqual(["run_flow", "remove_selected", "next"]);
        expect(HEADER_ACTION_DEFAULT_LABELS).toEqual({
            Flow: "Run Flow",
            Next: "Next",
            RemoveSelected: "Remove Selected",
            Export: "Export"
        });
    });

    it("keeps names unique and tolerates bad input", () => {
        expect(parseHeaderActions([{ type: "Next" }, { type: "Next" }]).map((a) => a.name)).toEqual(["next", "next_2"]);
        expect(parseHeaderActions("{not json")).toEqual([]);
        expect(parseHeaderActions(null)).toEqual([]);
    });
});

describe("headerActionState", () => {
    const flow = (record, id) => ({
        type: "Flow",
        flowRecordVariable: record === undefined ? undefined : "rec",
        flowRecordIsCollection: record,
        flowIdVariable: id === undefined ? undefined : "ids",
        flowIdIsCollection: id
    });
    const state = (action, count) => headerActionState(action, count);
    const ONE = { disabled: true, reason: "Select one row." };
    const ANY = { disabled: true, reason: "Select at least one row." };
    const OK = { disabled: false, reason: null };

    it("needs at least one ticked row to remove", () => {
        expect(state({ type: "RemoveSelected" }, 0)).toEqual(ANY);
        expect(state({ type: "RemoveSelected" }, 3)).toEqual(OK);
    });

    it("takes any number of rows when a mapped variable is a collection", () => {
        expect(state(flow(true), 0)).toEqual(ANY);
        expect(state(flow(true), 1)).toEqual(OK);
        expect(state(flow(true), 2)).toEqual(OK);
        expect(state(flow(false, true), 2)).toEqual(OK);
    });

    it("takes exactly one row when every mapped variable is single", () => {
        expect(state(flow(false), 0)).toEqual(ONE);
        expect(state(flow(false), 1)).toEqual(OK);
        expect(state(flow(false), 2)).toEqual(ONE);
        expect(state(flow(false, false), 2)).toEqual(ONE);
        expect(state(flow(undefined, false), 2)).toEqual(ONE);
    });

    it("still needs a row for a flow with nothing mapped", () => {
        expect(state(flow(), 0)).toEqual(ANY);
        expect(state(flow(), 2)).toEqual(OK);
    });

    it("requires selected rows for Next unless that is turned off", () => {
        expect(state({ type: "Next" }, 0)).toEqual(ANY);
        expect(state({ type: "Next" }, 1)).toEqual(OK);
        expect(state({ type: "Next", requiresSelection: false }, 0)).toEqual(OK);
    });

    it("exports with nothing ticked", () => {
        expect(headerActionState({ type: "Export" }, 0, 5)).toEqual(OK);
        expect(headerActionState({ type: "Export" }, 2, 2)).toEqual(OK);
    });

    it("disables Export when there is nothing to export", () => {
        const none = { disabled: true, reason: "No records to export." };
        expect(headerActionState({ type: "Export" }, 0, 0)).toEqual(none);
        expect(headerActionState({ type: "Export" }, 2, 0)).toEqual(none);
    });
});

describe("the Export action", () => {
    it("offers Excel, CSV and Both, in that order", () => {
        expect(EXPORT_FORMATS.map((format) => format.value)).toEqual(["Excel", "CSV", "Both"]);
    });

    it("falls back to the download icon, where other header actions have none", () => {
        expect(headerActionIcon({ type: "Export", iconName: null })).toBe("utility:download");
        expect(headerActionIcon({ type: "Export", iconName: "utility:save" })).toBe("utility:save");
        expect(headerActionIcon({ type: "Next", iconName: null })).toBeUndefined();
    });
});

describe("splitHeaderActions", () => {
    const list = ["a", "b", "c", "d", "e"].map((name) => ({ name }));
    const names = ({ buttons, overflow }) => [buttons.map((a) => a.name), overflow.map((a) => a.name)];

    it("shows the visible count as buttons and the rest in the menu", () => {
        expect(names(splitHeaderActions(list, 3))).toEqual([
            ["a", "b", "c"],
            ["d", "e"]
        ]);
        expect(names(splitHeaderActions(list, 0))).toEqual([[], ["a", "b", "c", "d", "e"]]);
        expect(names(splitHeaderActions(list, 9))).toEqual([["a", "b", "c", "d", "e"], []]);
    });

    it("treats a blank or non-numeric count as three", () => {
        expect(names(splitHeaderActions(list, ""))).toEqual([
            ["a", "b", "c"],
            ["d", "e"]
        ]);
        expect(names(splitHeaderActions(list, undefined))).toEqual([
            ["a", "b", "c"],
            ["d", "e"]
        ]);
        expect(names(splitHeaderActions(list, "two"))).toEqual([
            ["a", "b", "c"],
            ["d", "e"]
        ]);
        expect(names(splitHeaderActions(list, "2"))).toEqual([
            ["a", "b"],
            ["c", "d", "e"]
        ]);
    });
});
