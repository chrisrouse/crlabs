/**
 * Saves grid rows as a CSV or Excel file, in the browser.
 *
 * `tableOf` turns the grid's columns and rows into one plain table of labels,
 * numbers and date text. `toCsv` and `toExcel` only format that table and know
 * nothing about the grid.
 */
import { loadScript } from "lightning/platformResourceLoader";
import ORG_CURRENCY from "@salesforce/i18n/currency";
import USER_LOCALE from "@salesforce/i18n/locale";
import WRITE_EXCEL_FILE from "@salesforce/resourceUrl/fgridWriteExcelFile";
import { splitMultiPicklist } from "c/fgrid_gridModel";

const LEFT_OUT = new Set(["fgridImage", "action", "button", "button-icon", "fgridGroupHeader"]);
const PERCENT_TYPES = new Set(["fgridPercent", "fgridProgressBar", "fgridProgressRing", "fgridProgressCircle"]);
const NUMERIC_TYPES = new Set(["number", "currency", "percent"]);

const DEFAULT_NAME = "Records";
const MAX_DECIMALS = 3;
const MAX_CELL_TEXT = 32767;
const MAX_SHEET_NAME = 31;
const MIN_WIDTH = 8;
const MAX_WIDTH = 50;
const HEADING_FILL = "#f3f3f3";
const MS_PER_MINUTE = 60000;
const MINUTES_PER_DAY = 1440;

/** The only type Lightning Web Security lets both formats download as. */
const DOWNLOAD_TYPE = "application/octet-stream";

/* ----- the table ----- */

/**
 * @param {object} source
 * @param {object[]} source.columns the grid's datatable columns
 * @param {object[]} source.rows the grid's rows, with group header and total rows
 *        among them when grouped
 * @param {string} [source.sheetName]
 * @param {string} [source.timeZone] the user's time zone, for date/time columns
 * @returns {{sheetName: string, columns: object[], rows: {kind: string, cells: any[]}[]}}
 */
export function tableOf({ columns, rows, sheetName, timeZone }) {
    const clock = clockFor(timeZone);
    const sources = columns.filter((column) => !LEFT_OUT.has(column.type));
    const types = sources.map(typeOf);
    const table = {
        sheetName,
        columns: [],
        rows: rows.map((row) => ({
            kind: row.fgridRowKind || "record",
            cells: sources.map((column, index) => {
                return row.fgridRowKind ? totalOf(column, row) : cellOf(column, types[index], row, clock);
            })
        }))
    };
    table.columns = sources.map((column, index) => ({
        label: String(column.label ?? ""),
        type: types[index],
        ...(NUMERIC_TYPES.has(types[index]) && numberSettings(column, types[index], table.rows, index))
    }));
    if (rows.some((row) => row.fgridRowKind)) {
        table.columns.unshift({ label: "Group", type: "text", isGroup: true });
        table.rows.forEach((row, index) => row.cells.unshift(rows[index].fgridGroupLabel ?? null));
    }
    return table;
}

function typeOf(column) {
    const { type, typeAttributes } = column;
    if (type === "currency" || (type === "fgridNumber" && typeAttributes?.formatStyle === "currency")) {
        return "currency";
    }
    if (type === "number" || type === "fgridNumber") {
        return "number";
    }
    if (PERCENT_TYPES.has(type)) {
        return "percent";
    }
    if (type === "date-local" || (type === "date" && typeAttributes?.timeZone === "UTC")) {
        return "date";
    }
    if (type === "date") {
        return "datetime";
    }
    if (type === "fgridTime") {
        return "time";
    }
    return type === "boolean" ? "boolean" : "text";
}

function totalOf(column, row) {
    return row[`fgridTotalShown__${column.columnKey}`] ? row[`fgridTotal__${column.columnKey}`] : null;
}

function cellOf(column, type, row, clock) {
    const value = row[column.fgridTextField || column.fgridLinkFor || column.fieldName];
    if (value === null || value === undefined || value === "") {
        return null;
    }
    if (NUMERIC_TYPES.has(type)) {
        const number = Number(value);
        return Number.isNaN(number) ? String(value) : number;
    }
    switch (type) {
        case "boolean":
            return value === true || value === "true";
        case "date":
            return String(value).slice(0, 10);
        case "datetime":
            return clock(value);
        case "time":
            return typeof value === "number" ? new Date(value).toISOString().slice(11, 16) : String(value).slice(0, 5);
        default:
            return textOf(column, value);
    }
}

function textOf(column, value) {
    const options = column.fgridPicklistOptions;
    if (!options && column.type !== "fgridMultiPicklist") {
        return String(value);
    }
    const labelFor = (held) => options?.find((option) => option.value === held)?.label ?? held;
    // Only a multi-select holds several values. A picklist value can contain a semicolon.
    const whole = options?.find((option) => option.value === value);
    return whole ? whole.label : splitMultiPicklist(value).map(labelFor).join("; ");
}

/** Formats a date/time as `YYYY-MM-DD HH:mm` in the given time zone. */
function clockFor(timeZone) {
    const format = new Intl.DateTimeFormat("en-US", {
        timeZone,
        hourCycle: "h23",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit"
    });
    return (value) => {
        const date = new Date(value);
        if (Number.isNaN(date.getTime())) {
            return String(value);
        }
        const part = Object.fromEntries(format.formatToParts(date).map((entry) => [entry.type, entry.value]));
        return `${part.year.padStart(4, "0")}-${part.month}-${part.day} ${part.hour}:${part.minute}`;
    };
}

/** One currency for the whole column, or null when its setting isn't one code. */
function currencyOf(code) {
    const currency = code || ORG_CURRENCY;
    return typeof currency === "string" && /^[A-Za-z]{3}$/.test(currency) ? currency : null;
}

/** Decimals as the grid shows them: the column's settings, else as many as its values use. */
function numberSettings(column, type, rows, index) {
    const { minimumFractionDigits, maximumFractionDigits, currencyCode, totalPrefix, isCount } =
        column.typeAttributes || {};
    const currency = type === "currency" ? currencyOf(currencyCode) : undefined;
    const usual = currency
        ? new Intl.NumberFormat("en-US", { style: "currency", currency }).resolvedOptions().maximumFractionDigits
        : type === "currency"
          ? 2
          : undefined;
    const most = maximumFractionDigits ?? Math.max(minimumFractionDigits ?? 0, usual ?? MAX_DECIMALS);
    const least = Math.min(minimumFractionDigits ?? usual ?? 0, most);
    const decimals = rows.reduce((found, row) => {
        const value = row.cells[index];
        if (typeof value !== "number" || (isCount && row.kind !== "record")) {
            return found;
        }
        const used =
            value
                .toFixed(most)
                .replace(/\.?0+$/, "")
                .split(".")[1]?.length ?? 0;
        return Math.max(found, used);
    }, least);
    return { decimals, currency, totalPrefix, isCount };
}

/* ----- CSV ----- */

/** Records only: no group headers, totals or Group column. */
export function toCsv(table) {
    const kept = table.columns.map((column, index) => index).filter((index) => !table.columns[index].isGroup);
    const lines = [
        kept.map((index) => table.columns[index].label),
        ...table.rows.filter((row) => row.kind === "record").map((row) => kept.map((index) => row.cells[index]))
    ];
    // The byte order mark is what makes Excel read the file as UTF-8.
    return "\ufeff" + lines.map((cells) => cells.map(csvCell).join(",") + "\r\n").join("");
}

function csvCell(value) {
    if (value === null || value === undefined) {
        return "";
    }
    if (typeof value !== "string") {
        return String(value).toUpperCase();
    }
    // A spreadsheet runs text that starts like this as a formula. Phone numbers are safe.
    const risky = /^[=+\-@\t\r]/.test(value) && !/^[\d +\-().]*$/.test(value);
    const text = risky ? `'${value}` : value;
    // Excel splits columns on semicolons in some regions.
    return /[",;\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/* ----- Excel ----- */

/**
 * @param {object} table from `tableOf`
 * @param {Function} write the write-excel-file library
 * @returns {Promise<{buffer: ArrayBuffer, truncated: boolean}>} truncated when text
 *          was too long for a cell and was cut
 */
export async function toExcel(table, write) {
    let truncated = false;
    const text = (value) => {
        truncated = truncated || value.length > MAX_CELL_TEXT;
        return { value: value.slice(0, MAX_CELL_TEXT), type: String, format: "@" };
    };
    const heading = (cell) => ({ ...cell, fontWeight: "bold", backgroundColor: HEADING_FILL });

    const rows = [
        table.columns.map((column) => heading(text(column.label))),
        ...table.rows.map((row) => {
            const cells = table.columns.map((column, index) =>
                excelCell(column, row.cells[index], row.kind !== "record", text)
            );
            return row.kind === "record" ? cells : cells.map(heading);
        })
    ];
    const grouped = table.rows.some((row) => row.kind === "group");
    const levels = [0, ...table.rows.map((row) => (grouped && row.kind === "record" ? 1 : 0))];

    const buffer = await write(
        rows,
        {
            // Salesforce can block background workers.
            worker: false,
            sheet: sheetNameOf(table.sheetName),
            stickyRowsCount: 1,
            columns: table.columns.map((column, index) => ({ width: widthOf(table, column, index) }))
        },
        grouped ? { features: [collapsibleRows(levels)] } : undefined
    ).toArrayBuffer();
    return { buffer, truncated };
}

function excelCell(column, value, isTotal, text) {
    if (value === null || value === undefined) {
        return { value: null };
    }
    if (typeof value === "boolean") {
        return { value, type: Boolean };
    }
    if (typeof value === "number") {
        const isCount = isTotal && column.isCount;
        return {
            value: column.type === "percent" && !isCount ? value / 100 : value,
            type: Number,
            format: numberFormat(column, isTotal, isCount)
        };
    }
    if (column.type === "time" && /^\d\d:\d\d$/.test(value)) {
        const [hours, minutes] = value.split(":").map(Number);
        return { value: (hours * 60 + minutes) / MINUTES_PER_DAY, type: Number, format: "hh:mm" };
    }
    if (column.type === "date" || column.type === "datetime") {
        const date = new Date(`${value.replace(" ", "T")}${column.type === "date" ? "T00:00" : ""}Z`);
        // Excel has no dates before 1900.
        if (date.getUTCFullYear() >= 1900) {
            return { value: date, type: Date, format: column.type === "date" ? "yyyy-mm-dd" : "yyyy-mm-dd hh:mm" };
        }
    }
    return text(value);
}

/** The prefix a total shows in the grid goes in the format, so the cell stays a number. */
function numberFormat(column, isTotal, isCount) {
    const quoted = (label) => `"${label.replace(/"/g, "")}"`;
    const prefix = isTotal && column.totalPrefix ? quoted(`${column.totalPrefix} `) : "";
    if (isCount) {
        return `${prefix}#,##0`;
    }
    const decimals = column.decimals ? `.${"0".repeat(column.decimals)}` : "";
    if (column.type === "percent") {
        return `${prefix}0${decimals}%`;
    }
    const symbol = column.currency ? quoted(symbolOf(column.currency)) : "";
    const body = `${symbol}#,##0${decimals}`;
    // Without its own section, a negative would put the minus before the prefix.
    return prefix ? `${prefix}${body};${prefix}-${body}` : body;
}

function symbolOf(currency) {
    return new Intl.NumberFormat(USER_LOCALE, { style: "currency", currency })
        .formatToParts(0)
        .find((part) => part.type === "currency").value;
}

function widthOf(table, column, index) {
    const extra = (column.totalPrefix ? column.totalPrefix.length + 1 : 0) + (column.currency ? 3 : 0);
    const shownAs = new Intl.NumberFormat("en-US", { minimumFractionDigits: column.decimals });
    const longest = table.rows.reduce((found, { cells }) => {
        const value = cells[index];
        if (typeof value === "number") {
            return Math.max(found, shownAs.format(value).length + extra);
        }
        return Math.max(found, String(value ?? "").length);
    }, column.label.length);
    return Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, longest + 2));
}

function sheetNameOf(name) {
    const clean = String(name ?? "")
        .replace(/[\\/?*[\]:]/g, " ")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, MAX_SHEET_NAME)
        .replace(/^['\s]+|['\s]+$/g, "");
    return clean || DEFAULT_NAME;
}

/** Excel's own collapsible rows, which the library doesn't build in. */
function collapsibleRows(levels) {
    return {
        files: {
            transform: {
                "xl/worksheets/sheet{id}.xml": {
                    transformElementAttributes: (tag, attributes, index) => {
                        return tag === "row" && levels[index]
                            ? { ...attributes, outlineLevel: levels[index] }
                            : attributes;
                    },
                    // `outlineLevelRow` makes room for the collapse buttons.
                    // Group headers sit above their records, not below.
                    transform: (content) =>
                        content
                            .replace(/(<worksheet[^>]*>)/, '$1<sheetPr><outlinePr summaryBelow="0"/></sheetPr>')
                            .replace("<cols>", '<sheetFormatPr defaultRowHeight="15" outlineLevelRow="1"/><cols>')
                }
            }
        }
    };
}

/* ----- the file ----- */

/** `Name YYYY-MM-DD`, with today's date in the user's time zone. */
export function defaultFileName(name, timeZone, now = new Date()) {
    return `${String(name ?? "").trim() || DEFAULT_NAME} ${clockFor(timeZone)(now).slice(0, 10)}`;
}

/** The name with its extension, less anything a file name can't hold. */
export function fullFileName(name, extension) {
    const clean = String(name ?? "")
        // eslint-disable-next-line no-control-regex
        .replace(/[\\/:*?"<>|\u0000-\u001f]/g, "-")
        .replace(new RegExp(`\\.${extension}$`, "i"), "")
        .trim();
    return `${clean || DEFAULT_NAME}.${extension}`;
}

/**
 * Builds the file and downloads it.
 *
 * @param {object} options
 * @param {LightningElement} options.host the component the Excel library loads through
 * @param {"CSV"|"Excel"} options.format
 * @param {boolean} [options.offersCsv] whether the user could pick CSV instead
 * @param {string} options.name the file name, without its extension
 * @param {string} options.sheetName
 * @param {object[]} options.columns
 * @param {object[]} options.rows
 * @param {string} [options.timeZone]
 * @returns {Promise<{truncated: boolean}>} rejects with an Error whose message can be shown
 */
export async function exportFile({ host, format, offersCsv, name, sheetName, columns, rows, timeZone }) {
    try {
        const table = tableOf({ columns, rows, sheetName, timeZone });
        if (format === "CSV") {
            download(toCsv(table), fullFileName(name, "csv"));
            return { truncated: false };
        }
        const { buffer, truncated } = await toExcel(table, await excelLibrary(host));
        download(buffer, fullFileName(name, "xlsx"));
        return { truncated };
    } catch (cause) {
        const advice =
            format !== "CSV" && offersCsv ? "Try CSV, or refresh the page." : "Refresh the page and try again.";
        const kind = format === "CSV" ? "CSV" : "Excel";
        throw new Error(`The ${kind} file couldn't be created. ${advice}`, { cause });
    }
}

async function excelLibrary(host) {
    if (!window.writeXlsxFile) {
        await loadScript(host, WRITE_EXCEL_FILE);
    }
    return window.writeXlsxFile;
}

function download(content, fileName) {
    const url = URL.createObjectURL(new Blob([content], { type: DOWNLOAD_TYPE }));
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName;
    link.click();
    // Some browsers read the file only after the click returns.
    // eslint-disable-next-line @lwc/lwc/no-async-operation
    setTimeout(() => URL.revokeObjectURL(url), MS_PER_MINUTE);
}
