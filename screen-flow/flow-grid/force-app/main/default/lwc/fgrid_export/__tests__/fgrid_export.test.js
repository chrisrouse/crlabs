import { loadScript } from "lightning/platformResourceLoader";
import { readXlsx } from "./readXlsx";
import * as exporter from "c/fgrid_export";

jest.mock("@salesforce/i18n/currency", () => ({ default: "EUR" }), { virtual: true });

const { defaultFileName, fullFileName, tableOf, toCsv, toExcel } = exporter;
// eslint-disable-next-line no-undef
const writeXlsxFile = require("../../../staticresources/fgridWriteExcelFile.js");

const NEW_YORK = "America/New_York";
const column = (type, extra = {}) => ({ type, fieldName: "F", columnKey: "F__0", label: "F", ...extra });
const cellOf = (source, row) => {
    const table = tableOf({ columns: [source], rows: [row], timeZone: NEW_YORK });
    return [table.columns[0]?.type, table.rows[0].cells[0]];
};

const GROUPED_COLUMNS = [
    { type: "fgridGroupHeader", fieldName: "fgridGroupLabel", columnKey: "fgridGroup", label: "" },
    { type: "text", fieldName: "Name", columnKey: "Name__0", label: "Account Name" },
    {
        type: "fgridNumber",
        fieldName: "Amount",
        columnKey: "Amount__1",
        label: "Amount",
        fgridTotalKind: "Sum",
        typeAttributes: { formatStyle: "currency", currencyCode: "USD", totalPrefix: "" }
    }
];
const total = (kind, label, amount) => ({
    fgridRowKind: kind,
    fgridGroupLabel: label,
    fgridTotal__Amount__1: amount,
    fgridTotalShown__Amount__1: true
});
const GROUPED_ROWS = [
    total("group", "Energy (2)", 80),
    { Name: "Acme", Amount: 50 },
    { Name: "Globex", Amount: 30 },
    total("group", "- (1)", 10),
    { Name: "Hooli", Amount: 10 },
    total("total", "Grand Total (3)", 90)
];
const grouped = () => tableOf({ columns: GROUPED_COLUMNS, rows: GROUPED_ROWS, sheetName: "Accounts" });

const excelOf = async (table) => {
    const { buffer, truncated } = await toExcel(table, writeXlsxFile);
    return { ...readXlsx(buffer), truncated };
};

describe("tableOf", () => {
    const options = [
        { label: "Hot Lead", value: "Hot" },
        { label: "Cold Lead", value: "Cold" }
    ];

    it.each([
        ["text", column("text"), { F: "Acme" }, ["text", "Acme"]],
        ["a blank", column("text"), { F: null }, ["text", null]],
        ["a picklist", column("fgridPicklist", { fgridPicklistOptions: options }), { F: "Hot" }, ["text", "Hot Lead"]],
        [
            "a read-only picklist",
            column("text", { fgridPicklistOptions: options }),
            { F: "Cold" },
            ["text", "Cold Lead"]
        ],
        [
            "a multi-select",
            column("fgridMultiPicklist", { fgridPicklistOptions: options }),
            { F: "Hot;Old" },
            ["text", "Hot Lead; Old"]
        ],
        ["a lookup", column("fgridLookup", { fgridTextField: "T" }), { F: "001", T: "Acme" }, ["text", "Acme"]],
        ["rich text", column("fgridRichText", { fgridTextField: "T" }), { F: "<b>Hi</b>", T: "Hi" }, ["text", "Hi"]],
        [
            "a link formula",
            column("url", { fgridLinkFor: "L", fgridLinkFormula: true, fgridTextField: "T" }),
            { F: "https://a.co", L: "<a>", T: "Open" },
            ["text", "Open"]
        ],
        ["a linked Name", column("url", { fgridLinkFor: "Name" }), { F: "/001", Name: "Acme" }, ["text", "Acme"]],
        ["currency", column("currency"), { F: 1234.5 }, ["currency", 1234.5]],
        [
            "a totaled currency",
            column("fgridNumber", { typeAttributes: { formatStyle: "currency" } }),
            { F: 5 },
            ["currency", 5]
        ],
        ["a number held as text", column("number"), { F: "12.5" }, ["number", 12.5]],
        ["a percent", column("fgridPercent"), { F: 11 }, ["percent", 11]],
        ["a progress ring", column("fgridProgressRing"), { F: 67 }, ["percent", 67]],
        ["a checkbox", column("boolean"), { F: false }, ["boolean", false]],
        ["a date", column("date-local"), { F: "2026-12-28" }, ["date", "2026-12-28"]],
        [
            "a formatted date",
            column("date", { typeAttributes: { timeZone: "UTC" } }),
            { F: "2026-12-28" },
            ["date", "2026-12-28"]
        ],
        ["a time", column("fgridTime"), { F: "14:30:00.000Z" }, ["time", "14:30"]],
        ["a time in milliseconds", column("fgridTime"), { F: 52200000 }, ["time", "14:30"]]
    ])("maps each column type to its value: %s", (_, source, row, expected) => {
        expect(cellOf(source, row)).toEqual(expected);
    });

    it("leaves out images and row actions", () => {
        const table = tableOf({
            columns: [
                column("fgridImage"),
                column("action"),
                column("button"),
                column("button-icon"),
                column("text", { label: "Name" })
            ],
            rows: [{ F: "Acme" }]
        });
        expect(table.columns.map(({ label }) => label)).toEqual(["Name"]);
        expect(table.rows).toEqual([{ kind: "record", cells: ["Acme"] }]);
    });

    it("shows a date and time in the user's time zone", () => {
        expect(cellOf(column("date"), { F: "2026-12-29T03:30:00.000Z" })).toEqual(["datetime", "2026-12-28 22:30"]);
        expect(cellOf(column("date"), { F: "2026-12-28T05:00:00.000Z" })).toEqual(["datetime", "2026-12-28 00:00"]);
    });

    it("adds a Group column with headers, subtotals and the grand total for grouped rows", () => {
        const table = grouped();
        expect(table.columns.map(({ label }) => label)).toEqual(["Group", "Account Name", "Amount"]);
        expect(table.rows[0]).toEqual({ kind: "group", cells: ["Energy (2)", null, 80] });
        expect(table.rows[1]).toEqual({ kind: "record", cells: [null, "Acme", 50] });
        expect(table.rows[5]).toEqual({ kind: "total", cells: ["Grand Total (3)", null, 90] });
    });
});

describe("picklists and decimals", () => {
    it("keeps a picklist value that contains a semicolon whole", () => {
        const options = [{ label: "A and B", value: "A;B" }];
        expect(cellOf(column("fgridPicklist", { fgridPicklistOptions: options }), { F: "A;B" })[1]).toBe("A and B");
    });

    it("uses the column's decimals, or as many as its values need", () => {
        const decimals = (typeAttributes, values, type = "number") =>
            tableOf({ columns: [column(type, { typeAttributes })], rows: values.map((F) => ({ F })) }).columns[0]
                .decimals;
        expect(decimals({ minimumFractionDigits: 1, maximumFractionDigits: 1 }, [2.25])).toBe(1);
        expect(decimals(undefined, [5, 100])).toBe(0);
        expect(decimals(undefined, [5, 1.25])).toBe(2);
        expect(decimals(undefined, [0.1 + 0.2])).toBe(1);
        expect(decimals({ currencyCode: "JPY" }, [500], "currency")).toBe(0);
        expect(decimals({ currencyCode: "USD", maximumFractionDigits: 0 }, [500], "currency")).toBe(0);
    });
});

describe("toCsv", () => {
    const line = (value, source = column("text")) => {
        const csv = toCsv(tableOf({ columns: [source], rows: [{ F: value }], timeZone: NEW_YORK }));
        expect(csv.startsWith("\ufeffF\r\n")).toBe(true);
        return csv.slice(4).replace(/\r\n$/, "");
    };

    it("quotes commas, quotes and line breaks", () => {
        expect(line('Acme, "Inc."')).toBe('"Acme, ""Inc."""');
        expect(line("two\nlines")).toBe('"two\nlines"');
        expect(line("a;=1+1")).toBe('"a;=1+1"');
        expect(line("plain")).toBe("plain");
        expect(line(null)).toBe("");
    });

    it("stops text running as a formula", () => {
        expect(line("=1+1")).toBe("'=1+1");
        expect(line("@x")).toBe("'@x");
        expect(line("-cmd")).toBe("'-cmd");
        expect(line("\tx")).toBe("'\tx");
        expect(line('=HYPERLINK("a","b")')).toBe('"\'=HYPERLINK(""a"",""b"")"');
        expect(line("+1 (555) 010-1000")).toBe("+1 (555) 010-1000");
        expect(line(-5, column("number"))).toBe("-5");
    });

    it("guards column labels too", () => {
        const csv = toCsv(tableOf({ columns: [column("text", { label: "=A,B" })], rows: [] }));
        expect(csv).toBe('\ufeff"\'=A,B"\r\n');
    });

    it("writes checkboxes as TRUE and FALSE, and a percent as its stored number", () => {
        expect(line(true, column("boolean"))).toBe("TRUE");
        expect(line(11, column("fgridPercent"))).toBe("11");
    });

    it("writes records only", () => {
        expect(toCsv(grouped())).toBe("\ufeffAccount Name,Amount\r\nAcme,50\r\nGlobex,30\r\nHooli,10\r\n");
    });
});

describe("file names", () => {
    const now = new Date("2026-12-29T03:30:00.000Z");

    it("starts from the name and today's date", () => {
        expect(defaultFileName("Accounts", NEW_YORK, now)).toBe("Accounts 2026-12-28");
        expect(defaultFileName("  ", NEW_YORK, now)).toBe("Records 2026-12-28");
    });

    it("drops what a file name can't hold", () => {
        expect(fullFileName("Q4/Accounts", "csv")).toBe("Q4-Accounts.csv");
        expect(fullFileName("  ", "xlsx")).toBe("Records.xlsx");
        expect(fullFileName("Mine.CSV", "csv")).toBe("Mine.csv");
    });
});

describe("toExcel", () => {
    it("writes real numbers, dates and true/false", async () => {
        const columns = [
            column("currency", { fieldName: "A", typeAttributes: { currencyCode: "USD" } }),
            column("fgridPercent", { fieldName: "B" }),
            column("date-local", { fieldName: "C" }),
            column("date", { fieldName: "D" }),
            column("fgridTime", { fieldName: "E" }),
            column("boolean", { fieldName: "G" }),
            column("number", { fieldName: "H" })
        ];
        const row = {
            A: 1234.5,
            B: 11,
            C: "2026-12-28",
            D: "2026-12-29T03:30:00.000Z",
            E: "18:00:00.000Z",
            G: true,
            H: 1.25
        };
        const { rows } = await excelOf(tableOf({ columns, rows: [row], timeZone: NEW_YORK }));
        const { A, B, C, D, E, F, G } = rows[1].cells;
        expect(A).toMatchObject({ value: 1234.5, format: '"$"#,##0.00' });
        expect(B).toMatchObject({ value: 0.11, format: "0%" });
        expect(C).toMatchObject({ value: 46384, format: "yyyy-mm-dd" });
        expect(D.value).toBeCloseTo(46384 + 22.5 / 24, 6);
        expect(D.format).toBe("yyyy-mm-dd hh:mm");
        expect(E).toMatchObject({ value: 0.75, format: "hh:mm" });
        expect(F.value).toBe(true);
        expect(G).toMatchObject({ value: 1.25, format: "#,##0.00" });
    });

    it("keeps leading zeros and formula-like text as text", async () => {
        const table = tableOf({ columns: [column("text")], rows: [{ F: "02134" }, { F: "=1+1 <&>" }] });
        const { rows, sheetXml } = await excelOf(table);
        expect(rows.slice(1).map((row) => row.cells.A.value)).toEqual(["02134", "=1+1 <&>"]);
        expect(sheetXml).not.toContain("<f>");
    });

    it("makes records collapsible under their group", async () => {
        const { rows, sheetXml } = await excelOf(grouped());
        expect(rows.map((row) => row.level)).toEqual([0, 0, 1, 1, 0, 1, 0]);
        expect(sheetXml).toContain('summaryBelow="0"');
        expect(sheetXml).toMatch(/<sheetFormatPr [^>]*outlineLevelRow="1"\/><cols>/);
        expect(rows[1].cells.A).toMatchObject({ value: "Energy (2)", bold: true });
        expect(rows[1].cells.C).toMatchObject({ value: 80, bold: true });
        expect(rows[2].cells.B).toMatchObject({ value: "Acme", bold: false });
        expect(rows[6].cells.C.value).toBe(90);
    });

    it("shows which total a subtotal is, and a count as a plain number", async () => {
        const kind = (fgridTotalKind, totalPrefix) => {
            const source = { ...GROUPED_COLUMNS[2], fgridTotalKind };
            source.typeAttributes = { ...source.typeAttributes, totalPrefix, isCount: fgridTotalKind === "Count" };
            return excelOf(tableOf({ columns: [GROUPED_COLUMNS[0], source], rows: GROUPED_ROWS }));
        };
        expect((await kind("Average", "Avg")).rows[1].cells.B.format).toBe('"Avg ""$"#,##0.00;"Avg "-"$"#,##0.00');
        expect((await kind("Count", "Count")).rows[1].cells.B.format).toBe('"Count "#,##0');
    });

    it("writes a plain sheet for an ungrouped grid", async () => {
        const table = tableOf({ columns: [column("text")], rows: [{ F: "Acme" }], sheetName: "A/B [x]" });
        const { rows, sheetXml, workbookXml } = await excelOf(table);
        expect(rows).toHaveLength(2);
        expect(sheetXml).not.toContain("outlineLevel");
        expect(workbookXml).toContain('name="A B x"');
    });

    it("cuts text too long for a cell and says so", async () => {
        const columns = [column("text")];
        const long = await excelOf(tableOf({ columns, rows: [{ F: "x".repeat(40000) }] }));
        expect(long.rows[1].cells.A.value).toHaveLength(32767);
        expect(long.truncated).toBe(true);
        expect((await excelOf(tableOf({ columns, rows: [{ F: "x" }] }))).truncated).toBe(false);
    });

    it("never starts a worker", async () => {
        const write = jest.fn(writeXlsxFile);
        await toExcel(grouped(), write);
        expect(write.mock.calls[0][1].worker).toBe(false);
    });
});

describe("currency", () => {
    it("uses the org's currency when the column doesn't name one", async () => {
        const { rows } = await excelOf(tableOf({ columns: [column("currency")], rows: [{ F: -5 }] }));
        expect(rows[1].cells.A).toMatchObject({ value: -5, format: '"€"#,##0.00' });
    });

    it.each([[{ fieldName: "CurrencyIsoCode" }], ["not a code"]])(
        "shows a plain number when the currency isn't one code: %j",
        async (currencyCode) => {
            const columns = [column("currency", { typeAttributes: { currencyCode } })];
            const { rows } = await excelOf(tableOf({ columns, rows: [{ F: 5 }] }));
            expect(rows[1].cells.A).toMatchObject({ value: 5, format: "#,##0.00" });
        }
    );
});

describe("exportFile", () => {
    let saved;
    const run = (format, extra = {}) =>
        exporter.exportFile({
            host: {},
            format,
            name: "Accounts",
            sheetName: "Accounts",
            columns: [column("text")],
            rows: [{ F: "Acme" }],
            timeZone: NEW_YORK,
            ...extra
        });

    beforeEach(() => {
        saved = [];
        loadScript.mockReset();
        loadScript.mockImplementation(() => {
            window.writeXlsxFile = writeXlsxFile;
            return Promise.resolve();
        });
        delete window.writeXlsxFile;
        URL.createObjectURL = jest.fn((blob) => {
            saved.push({ type: blob.type, size: blob.size });
            return "blob:x";
        });
        URL.revokeObjectURL = jest.fn();
        jest.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function click() {
            saved.at(-1).name = this.download;
        });
    });
    afterEach(() => jest.restoreAllMocks());

    it("downloads each format as a type Lightning Web Security allows", async () => {
        await run("CSV");
        await expect(run("Excel")).resolves.toEqual({ truncated: false });
        expect(saved.map(({ type }) => type)).toEqual(["application/octet-stream", "application/octet-stream"]);
        expect(saved[0].name).toMatch(/^Accounts\.csv$/);
        expect(saved[1].name).toMatch(/^Accounts\.xlsx$/);
    });

    it("loads the library once, and only for Excel", async () => {
        await run("CSV");
        expect(loadScript).not.toHaveBeenCalled();
        await run("Excel");
        await run("Excel");
        expect(loadScript).toHaveBeenCalledTimes(1);
    });

    it("says so when the library can't load, and tries again next time", async () => {
        loadScript.mockRejectedValueOnce(new Error("404"));
        await expect(run("Excel", { offersCsv: true })).rejects.toThrow(
            "The Excel file couldn't be created. Try CSV, or refresh the page."
        );
        loadScript.mockRejectedValueOnce(new Error("404"));
        await expect(run("Excel")).rejects.toThrow(
            "The Excel file couldn't be created. Refresh the page and try again."
        );
        await expect(run("Excel")).resolves.toEqual({ truncated: false });
        expect(saved).toHaveLength(1);
    });
});
