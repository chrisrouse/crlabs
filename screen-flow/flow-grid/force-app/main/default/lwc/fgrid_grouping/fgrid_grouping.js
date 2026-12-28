/**
 * Grouping and totals for the Flow Grid: which group a row falls in, the
 * order groups come in, the totals under each column, and how a page of
 * grouped rows is laid out.
 *
 * Pure functions with no component state, kept apart from c/fgrid_gridModel
 * so grouping can be reasoned about (and tested) on its own.
 *
 * @see screen-flow/flow-grid/docs/superpowers/specs/2026-12-27-group-by-totals-design.md
 */

/**
 * The date groupings Salesforce's report builder offers in an org with a
 * standard fiscal year, in its order and with its names. Fiscal Period and
 * Fiscal Week exist only with custom fiscal years, which are out of scope.
 */
export const DATE_GROUPINGS = [
    { value: "Day", label: "Day", fiscal: false },
    { value: "CalendarWeek", label: "Calendar Week", fiscal: false },
    { value: "CalendarMonth", label: "Calendar Month", fiscal: false },
    { value: "CalendarQuarter", label: "Calendar Quarter", fiscal: false },
    { value: "CalendarYear", label: "Calendar Year", fiscal: false },
    { value: "FiscalQuarter", label: "Fiscal Quarter", fiscal: true },
    { value: "FiscalYear", label: "Fiscal Year", fiscal: true },
    { value: "CalendarMonthInYear", label: "Calendar Month in Year", fiscal: false },
    { value: "CalendarDayInMonth", label: "Calendar Day in Month", fiscal: false }
];

/** The totals a number column can show, with the word that leads its cell. */
export const TOTAL_KINDS = [
    { value: "Sum", label: "Sum", prefix: "Sum" },
    { value: "Average", label: "Average", prefix: "Avg" },
    { value: "Count", label: "Count", prefix: "Count" },
    { value: "Min", label: "Min", prefix: "Min" },
    { value: "Max", label: "Max", prefix: "Max" }
];

/** Label of the group holding rows with no value, as Salesforce reports show it. */
export const BLANK_GROUP_LABEL = "-";

/** Key of the blank group. The NUL makes it impossible for a real value. */
const BLANK_KEY = "\u0000blank";

const DAY_MS = 86400000;
const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * The bucket a date or date/time falls in for one grouping mode.
 *
 * A date-only value ("2026-12-27") is a calendar date and is never shifted by
 * a time zone. A date/time is an instant, so it is first read as a calendar
 * date in the user's Salesforce time zone: 11:30 p.m. on Dec 31 in Los Angeles
 * belongs to December even though it is already January in UTC.
 *
 * `sortKey` orders buckets chronologically when compared as plain strings;
 * `key` is equal for every value in the same bucket.
 *
 * @param {string} value date or ISO date/time
 * @param {string} mode one of DATE_GROUPINGS' values
 * @param {{timeZone?: string, locale?: string, fiscal?: {startMonth: number, nameByStartYear: boolean}|null}} [options]
 * @returns {{key: string, sortKey: string, label: string}|null} null for a blank
 *          or unreadable value, or a fiscal mode without fiscal settings
 * @example
 * dateBucket("2026-12-27", "CalendarMonth", { timeZone: "America/Los_Angeles" });
 * // => { key: "2026-12", sortKey: "2026-12", label: "December 2026" }
 */
export function dateBucket(value, mode, { timeZone, locale = "en-US", fiscal = null } = {}) {
    const date = calendarDate(value, timeZone);
    if (!date) {
        return null;
    }
    const { year, month, day } = date;
    const mm = pad(month);
    const dd = pad(day);

    switch (mode) {
        case "CalendarWeek": {
            const { weekYear, week } = weekOf(year, month, day);
            return bucket(`${weekYear}-W${pad(week)}`, `Week ${week} ${weekYear}`);
        }
        case "CalendarMonth":
            return bucket(`${year}-${mm}`, `${monthName(month, locale)} ${year}`);
        case "CalendarQuarter":
            return bucket(`${year}-Q${quarterOf(month)}`, `Q${quarterOf(month)} ${year}`);
        case "CalendarYear":
            return bucket(String(year), String(year));
        case "FiscalQuarter":
        case "FiscalYear": {
            if (!fiscal) {
                return null;
            }
            const { name, quarter } = fiscalOf(year, month, fiscal);
            return mode === "FiscalYear"
                ? bucket(`FY${name}`, `FY${name}`)
                : bucket(`FY${name}-Q${quarter}`, `Q${quarter} FY${name}`);
        }
        case "CalendarMonthInYear":
            return bucket(`M${mm}`, monthName(month, locale));
        case "CalendarDayInMonth":
            return bucket(`D${dd}`, String(day));
        default:
            return bucket(
                `${year}-${mm}-${dd}`,
                new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" }).format(
                    new Date(Date.UTC(year, month - 1, day))
                )
            );
    }
}

function bucket(key, label) {
    return { key, sortKey: key, label };
}

/** The year, month and day a value falls on, or null. */
function calendarDate(value, timeZone) {
    if (typeof value !== "string" || !value) {
        return null;
    }
    const dateOnly = DATE_ONLY.exec(value);
    if (dateOnly) {
        return { year: Number(dateOnly[1]), month: Number(dateOnly[2]), day: Number(dateOnly[3]) };
    }
    const instant = new Date(value);
    if (Number.isNaN(instant.getTime())) {
        return null;
    }
    const parts = {};
    new Intl.DateTimeFormat("en-US", {
        timeZone: timeZone || undefined,
        year: "numeric",
        month: "numeric",
        day: "numeric"
    })
        .formatToParts(instant)
        .forEach((part) => {
            parts[part.type] = Number(part.value);
        });
    return { year: parts.year, month: parts.month, day: parts.day };
}

/**
 * Week number with weeks starting Sunday and week 1 being the week that holds
 * Jan 1. A week belongs to the year its Saturday falls in, so the last days of
 * December can open the next year's week 1.
 */
function weekOf(year, month, day) {
    const time = Date.UTC(year, month - 1, day);
    const start = time - new Date(time).getUTCDay() * DAY_MS;
    const weekYear = new Date(start + 6 * DAY_MS).getUTCFullYear();
    const jan1 = Date.UTC(weekYear, 0, 1);
    const firstStart = jan1 - new Date(jan1).getUTCDay() * DAY_MS;
    return { weekYear, week: Math.round((start - firstStart) / (7 * DAY_MS)) + 1 };
}

function quarterOf(month) {
    return Math.floor((month - 1) / 3) + 1;
}

/**
 * Fiscal year name and quarter under a standard fiscal year. The fiscal year
 * is named for the calendar year it starts in or the one it ends in, per the
 * org's setting; a January start makes both the same.
 */
function fiscalOf(year, month, { startMonth, nameByStartYear }) {
    const start = Number(startMonth) || 1;
    const startYear = month >= start ? year : year - 1;
    const endYear = start === 1 ? startYear : startYear + 1;
    const monthsIn = (month - start + 12) % 12;
    return { name: nameByStartYear ? startYear : endYear, quarter: Math.floor(monthsIn / 3) + 1 };
}

function monthName(month, locale) {
    return new Intl.DateTimeFormat(locale, { month: "long", timeZone: "UTC" }).format(
        new Date(Date.UTC(2000, month - 1, 1))
    );
}

function pad(number) {
    return String(number).padStart(2, "0");
}

/**
 * One total over a column's values. Blanks and non-numbers are ignored by
 * every kind; Count is the number of values left.
 *
 * @param {unknown[]} values the column's values
 * @param {"Sum"|"Average"|"Count"|"Min"|"Max"} kind
 * @param {{blanksAsZero?: boolean}} [options] blanksAsZero counts a blank as 0
 *        in Average and Count (the column's Treat Blanks as Zero)
 * @returns {number} 0 when no number is left, for every kind
 * @example
 * aggregate([1, null, 3], "Average"); // => 2
 */
export function aggregate(values, kind, { blanksAsZero = false } = {}) {
    const zeroed = blanksAsZero && (kind === "Average" || kind === "Count");
    const numbers = (values || [])
        .map(toNumber)
        .map((number) => (number === null && zeroed ? 0 : number))
        .filter((number) => number !== null);
    // Nothing to total reads as zero, as a report's summary shows $0 (Chris).
    if (!numbers.length) {
        return 0;
    }
    if (kind === "Count") {
        return numbers.length;
    }
    switch (kind) {
        case "Average":
            return numbers.reduce((sum, number) => sum + number, 0) / numbers.length;
        case "Min":
            return Math.min(...numbers);
        case "Max":
            return Math.max(...numbers);
        default:
            return numbers.reduce((sum, number) => sum + number, 0);
    }
}

function toNumber(value) {
    if (value === null || value === undefined || value === "" || typeof value === "boolean") {
        return null;
    }
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
}

/**
 * Totals for several columns over the same rows.
 *
 * @param {object[]} rows
 * @param {{columnKey: string, path: string, kind: string, blanksAsZero?: boolean}[]} totalColumns
 * @returns {Object<string, number|null>} keyed by columnKey
 */
export function totalsFor(rows, totalColumns) {
    const totals = {};
    (totalColumns || []).forEach(({ columnKey, path, kind, blanksAsZero }) => {
        totals[columnKey] = aggregate(
            (rows || []).map((row) => valueAt(row, path)),
            kind,
            { blanksAsZero }
        );
    });
    return totals;
}

/**
 * Reads the saved Custom Group Order: a JSON array of picklist values.
 * Anything else, including malformed JSON, reads as no list, so the groups
 * fall back to Ascending rather than all disappearing.
 *
 * @param {string|string[]|null|undefined} raw
 * @returns {string[]|null}
 */
export function parseCustomOrder(raw) {
    if (Array.isArray(raw)) {
        return raw;
    }
    try {
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed.map(String) : null;
    } catch {
        return null;
    }
}

/**
 * Splits rows into groups by one field, in the order the spec fixes:
 * picklist order for picklists (values the field doesn't define come after,
 * A to Z), A to Z for text and lookups, checked before unchecked, oldest first
 * for dates, and blanks last. Rows keep their incoming order inside a group,
 * which is how a column sort applies within each group.
 *
 * @param {object[]} rows
 * @param {{path: string, kind: "picklist"|"text"|"lookup"|"checkbox"|"date",
 *          labelPath?: string, options?: {value: string, label: string}[], dateMode?: string}} spec
 * Options beyond dates:
 * - `order`: "Ascending" (the order above), "Descending" (reversed, blanks
 *   still last) or "Custom". Custom applies to picklists only, and only with
 *   a non-empty `customOrder`; otherwise it is Ascending, so picking Custom
 *   never empties the grid.
 * - `customOrder`: picklist values in the order to show. Groups not listed are
 *   dropped with their rows; the blank group follows `hideBlank` instead.
 * - `blankLabel` (default "-") and `hideBlank`, which drops the blank group.
 * - `includeEmpty`: an empty group for each picklist value (each listed value
 *   under Custom) that has no rows.
 *
 * @param {{timeZone?: string, locale?: string, fiscal?: object|null, order?: string,
 *          customOrder?: string[]|null, blankLabel?: string, hideBlank?: boolean,
 *          includeEmpty?: boolean}} [options]
 * @returns {{key: string, label: string, rows: object[]}[]}
 */
export function groupRows(rows, spec, options = {}) {
    const byKey = new Map();
    const optionIndex = new Map((spec.options || []).map((option, index) => [option.value, index]));
    const optionLabel = new Map((spec.options || []).map((option) => [option.value, option.label]));

    (rows || []).forEach((row) => {
        const place = placeOf(row, spec, options, optionIndex, optionLabel);
        let group = byKey.get(place.key);
        if (!group) {
            group = { ...place, rows: [] };
            byKey.set(place.key, group);
        }
        group.rows.push(row);
    });

    const isPicklist = spec.kind === "picklist";
    // A list naming none of this picklist's values was saved for another Group By
    // column; it reads as no list, rather than hiding every group.
    const namesAValue = (options.customOrder || []).some((value) => optionIndex.has(value));
    const custom = isPicklist && options.order === "Custom" && namesAValue ? options.customOrder : null;
    if (isPicklist && options.includeEmpty) {
        (spec.options || []).forEach((option, index) => {
            if (!byKey.has(option.value)) {
                byKey.set(option.value, { key: option.value, label: option.label, rank: index, sortKey: "", rows: [] });
            }
        });
    }
    let groups = [...byKey.values()];
    if (options.hideBlank) {
        groups = groups.filter((group) => group.key !== BLANK_KEY);
    }
    if (custom) {
        const listed = new Map(custom.map((value, index) => [String(value), index]));
        groups = groups
            .filter((group) => group.key === BLANK_KEY || listed.has(group.key))
            .map((group) => (group.key === BLANK_KEY ? group : { ...group, rank: listed.get(group.key), sortKey: "" }));
    }

    const isDate = spec.kind === "date";
    groups = groups
        .sort((a, b) => {
            if (a.rank !== b.rank) {
                return a.rank - b.rank;
            }
            if (isDate) {
                return a.sortKey < b.sortKey ? -1 : a.sortKey > b.sortKey ? 1 : 0;
            }
            return a.sortKey.localeCompare(b.sortKey, options.locale, { sensitivity: "base" });
        })
        .map(({ key, label, rows: groupRowsList }) => ({ key, label, rows: groupRowsList }));
    if (options.order === "Descending") {
        const blank = groups.filter((group) => group.key === BLANK_KEY);
        groups = [...groups.filter((group) => group.key !== BLANK_KEY).reverse(), ...blank];
    }
    return groups;
}

/** Which group a row belongs to, and how that group sorts. */
function placeOf(row, spec, options, optionIndex, optionLabel) {
    const value = valueAt(row, spec.path);
    const blank = {
        key: BLANK_KEY,
        label: options.blankLabel || BLANK_GROUP_LABEL,
        rank: Number.MAX_SAFE_INTEGER,
        sortKey: ""
    };
    if (value === null || value === undefined || value === "") {
        return blank;
    }
    switch (spec.kind) {
        case "picklist": {
            const text = String(value);
            const label = optionLabel.get(text) ?? text;
            return optionIndex.has(text)
                ? { key: text, label, rank: optionIndex.get(text), sortKey: "" }
                : { key: text, label, rank: optionIndex.size, sortKey: label };
        }
        case "checkbox": {
            const checked = value === true || value === "true";
            return { key: String(checked), label: checked ? "True" : "False", rank: checked ? 0 : 1, sortKey: "" };
        }
        case "date": {
            const found = dateBucket(String(value), spec.dateMode || "Day", options);
            return found ? { key: found.key, label: found.label, rank: 0, sortKey: found.sortKey } : blank;
        }
        case "lookup": {
            const label = String(valueAt(row, spec.labelPath) ?? value);
            return { key: String(value), label, rank: 0, sortKey: label };
        }
        default: {
            const label = String(value);
            return { key: label.toLowerCase(), label, rank: 0, sortKey: label };
        }
    }
}

/** A row's value at a field path, flat key first, then dotted path. */
function valueAt(row, path) {
    if (!row || !path) {
        return undefined;
    }
    if (path in row) {
        return row[path];
    }
    return String(path)
        .split(".")
        .reduce((current, part) => (current === null || current === undefined ? current : current[part]), row);
}

/** Key prefix of a group header row. Can't collide with a Salesforce Id. */
export const GROUP_ROW_PREFIX = "__fgridGroup__:";

/** Key of the grand-total row. */
export const TOTAL_ROW_KEY = "__fgridTotal__";

/**
 * Whether a row key belongs to a group header or the grand total rather than a
 * record. Those rows must never be selected, edited, or reach an output.
 *
 * @param {unknown} key
 * @returns {boolean}
 */
export function isSyntheticKey(key) {
    return typeof key === "string" && (key === TOTAL_ROW_KEY || key.startsWith(GROUP_ROW_PREFIX));
}

/**
 * One page of grouped rows, in the same shape as c/fgrid_gridModel paginate().
 *
 * Every count is in RECORDS (Chris: Records Per Page counts records); the
 * header and total rows ride along on top. The rules:
 * 1. Only expanded groups' records take slots, so collapsing a group pulls
 *    later records forward.
 * 2. A page is a slice of those records.
 * 3. A group's header sits above its first record on the page, so a page that
 *    starts mid-group repeats the header.
 * 4. A collapsed group's header, or an empty group's (Show Groups With No Records), goes
 *    on the page holding the next record after it, or on the last page if
 *    there is none.
 * 5. The grand total ends every page, when on and anything matched, so it
 *    is always at the bottom of what the user sees. It covers every row of
 *    the groups shown (every matched row when ungrouped), so rows a grouping
 *    option hides are left out, as a filter would leave them.
 * 6. Totals cover every row of the group (or every matched row), wherever it
 *    is paged and even when collapsed.
 * 7. `renderedOffset` counts every row drawn on earlier pages, so row numbers
 *    run on across pages.
 *
 * `groups === null` means totals without grouping: no headers, just the total.
 * Scroll mode passes page 1 and its window size as `perPage`.
 *
 * @param {{key: string, label: string, rows: object[]}[]|null} groups from groupRows
 * @param {object[]} allRows every matched row, for the grand total
 * `showCounts` (default true) puts "(count)" on the labels; `groupUrls` gives
 * each header `fgridGroupUrl`, "/" + the group key, for lookup groups.
 *
 * @param {{keyField: string, collapsed?: Set<string>, page: number, perPage: number,
 *          totalColumns?: object[], showGrandTotal?: boolean, syntheticFields?: object,
 *          showCounts?: boolean, groupUrls?: boolean}} options
 * @returns {object} paginate()'s page state plus renderedOffset, pagedRecordCount
 *          and recordCount (the records in the groups shown)
 */
export function layoutGroupedPage(groups, allRows, options) {
    const {
        keyField,
        collapsed = new Set(),
        totalColumns = [],
        showGrandTotal = false,
        syntheticFields = {},
        showCounts = true,
        groupUrls = false
    } = options;
    const shownRows = groups ? groups.flatMap((group) => group.rows) : allRows || [];
    const counted = (label, count) => (showCounts ? `${label} (${count})` : label);
    const sections = (groups ?? [{ key: null, rows: allRows || [] }]).map((group) => ({
        group,
        isCollapsed: group.key !== null && collapsed.has(group.key),
        // No records take slots: a collapsed group, or an empty one (Show Empty
        // Groups). Its header places by rule 4.
        isHeaderOnly: group.key !== null && (collapsed.has(group.key) || !group.rows.length),
        hasHeader: group.key !== null
    }));
    const count = sections.reduce((sum, section) => sum + (section.isHeaderOnly ? 0 : section.group.rows.length), 0);
    const size = Number(options.perPage);
    const perPage = Number.isFinite(size) && size >= 1 ? size : Math.max(count, 1);
    const totalPages = Math.max(1, Math.ceil(count / perPage));
    const page = Math.min(Math.max(1, Number(options.page) || 1), totalPages);
    const synthetic = (fields) => ({ ...syntheticFields, ...fields });
    const totalsAsFields = (rows) => {
        const fields = {};
        Object.entries(totalsFor(rows, totalColumns)).forEach(([columnKey, value]) => {
            fields[`fgridTotal__${columnKey}`] = value;
            fields[`fgridTotalShown__${columnKey}`] = value !== null;
        });
        return fields;
    };
    const header = ({ group, isCollapsed }) =>
        synthetic({
            // Encoded: the datatable finds rows by an attribute selector that
            // escapes only double quotes, so a NUL (the blank group) or a
            // backslash in the key would leave keyboard focus nowhere.
            [keyField]: `${GROUP_ROW_PREFIX}${encodeURIComponent(group.key)}`,
            fgridRowKind: "group",
            fgridGroupKey: group.key,
            fgridGroupLabel: counted(group.label, group.rows.length),
            // The blank group has no record to open.
            ...(groupUrls && group.key !== BLANK_KEY ? { fgridGroupUrl: `/${group.key}` } : {}),
            fgridGroupName: group.label,
            fgridCollapsed: isCollapsed,
            fgridGroupEmpty: !group.rows.length,
            ...totalsAsFields(group.rows)
        });

    const rowsOf = (pageNumber) => {
        const start = (pageNumber - 1) * perPage;
        const end = Math.min(start + perPage, count);
        const isLast = pageNumber === totalPages;
        const rows = [];
        let index = 0;
        sections.forEach((section) => {
            if (section.isHeaderOnly) {
                if ((index >= start && index < end) || (index >= count && isLast)) {
                    rows.push(header(section));
                }
                return;
            }
            const groupRowsList = section.group.rows;
            const from = Math.max(start, index);
            const to = Math.min(end, index + groupRowsList.length);
            if (from < to) {
                if (section.hasHeader) {
                    rows.push(header(section));
                }
                rows.push(...groupRowsList.slice(from - index, to - index));
            }
            index += groupRowsList.length;
        });
        if (showGrandTotal && shownRows.length) {
            rows.push(
                synthetic({
                    [keyField]: TOTAL_ROW_KEY,
                    fgridRowKind: "total",
                    fgridGroupLabel: counted("Grand Total", shownRows.length),
                    ...totalsAsFields(shownRows)
                })
            );
        }
        return rows;
    };

    let renderedOffset = 0;
    for (let earlier = 1; earlier < page; earlier++) {
        renderedOffset += rowsOf(earlier).length;
    }
    const start = (page - 1) * perPage;
    const lastRow = Math.min(start + perPage, count);
    return {
        rows: rowsOf(page),
        page,
        totalPages,
        totalRows: count,
        firstRow: count ? start + 1 : 0,
        lastRow,
        isFirstPage: page === 1,
        isLastPage: page === totalPages,
        renderedOffset,
        pagedRecordCount: count,
        recordCount: shownRows.length
    };
}
