/**
 * Which fields the grid's records actually carry.
 *
 * A Get Records element can "Choose fields and let Salesforce do the rest",
 * and then only those fields are queried. A column on any other field fails at
 * run time, so the Studio's field list offers only what the source retrieves.
 *
 * Pure: reads the Records reference and Flow Builder's `builderContext`, and
 * returns where the records come from and which fields they hold. The shape of
 * `builderContext.recordLookups` follows the Flow metadata -- `name`, `object`,
 * `queriedFields`, `storeOutputAutomatically`, `outputReference` -- which the
 * Flow Config Editor Kit reads the same way. `queriedFields` is parsed
 * defensively, as strings or `{ name }` / `{ value }` objects, because how
 * Flow Builder serializes it into the context has not been measured.
 */

/** How far a Filter or Sort chain is followed before giving up. */
const MAX_HOPS = 10;

/** `{!Get_Accounts}` or `Get_Accounts`, to the element or variable name. */
export function referenceName(value) {
    if (typeof value !== "string") {
        return "";
    }
    const trimmed = value.trim();
    const match = /^\{!\s*([^}]+?)\s*\}$/.exec(trimmed);
    return match ? match[1] : trimmed;
}

/**
 * Where the records come from and which fields they carry.
 *
 * `fields` is null when every field is available -- a Get Records that stores
 * all fields, or a source this cannot see into, such as a loop or a plain
 * collection variable, where guessing a restriction would hide real fields.
 * Otherwise it is the queried fields plus Id, which a query always returns.
 *
 * `fromGetRecords` is true when the source was traced to a Get Records. Such
 * records never carry parent fields -- not even when all fields are stored --
 * so a relationship path like Owner.Name is always empty there.
 */
export function retrievedFields(recordsValue, builderContext) {
    const context = builderContext || {};
    let name = referenceName(recordsValue);
    if (!name) {
        return { sourceLabel: "", fields: null, fromGetRecords: false };
    }
    const requested = name;

    for (let hop = 0; hop < MAX_HOPS; hop++) {
        const lookup = findLookup(context, name);
        if (lookup) {
            const queried = queriedFieldNames(lookup);
            return {
                sourceLabel: lookup.label || lookup.name || requested,
                fields: queried.length ? [...new Set(["Id", ...queried])] : null,
                fromGetRecords: true
            };
        }
        const processor = findProcessor(context, name);
        if (!processor?.collectionReference) {
            break;
        }
        // A Filter or Sort keeps its input's records, fields and all.
        name = referenceName(processor.collectionReference);
    }
    return { sourceLabel: requested, fields: null, fromGetRecords: false };
}

/**
 * The order the grid's records arrive in, as far as the flow says:
 * `{ sourceLabel, sort: [{ field, direction, nullsFirst }] }`, where direction
 * is "ASC" or "DESC" and `nullsFirst` is true, false, or null when unstated.
 * `sort` is empty when nothing sorts the records.
 *
 * Follows the same chain as retrievedFields. The element CLOSEST to the grid
 * that sorts decides. A Collection Sort has no output: it re-orders the
 * collection it is given in place, and Flow refuses the Sort element itself
 * as a value (seen 2026-12-26). So a Sort counts wherever its
 * `collectionReference` is a collection on the chain, and wins over the Get
 * Records it re-orders. A Collection Filter keeps order and is passed
 * through. Where in the flow the Sort runs is not checked.
 *
 * Read defensively, as queriedFields is: a Get Records carries `sortField` and
 * `sortOrder` ("Asc"/"Desc"); a Collection Sort carries `sortOptions`, each
 * with `sortField`, `sortOrder` and `doesPutEmptyStringAndNullFirst`. How Flow
 * Builder serializes these into builderContext has not been measured; the
 * Studio shows the order it found, so a wrong guess is visible.
 */
export function sourceSortOrder(recordsValue, builderContext) {
    const context = builderContext || {};
    let name = referenceName(recordsValue);

    for (let hop = 0; name && hop < MAX_HOPS; hop++) {
        const sorter = findSortOf(context, name);
        const sort = asArray(sorter?.sortOptions)
            .map((option) =>
                sortEntry(option?.sortField, option?.sortOrder, option?.doesPutEmptyStringAndNullFirst ?? null)
            )
            .filter(Boolean);
        if (sort.length) {
            return { sourceLabel: sorter.label || sorter.name || name, sort };
        }
        const lookup = findLookup(context, name);
        if (lookup) {
            const entry = sortEntry(lookup.sortField, lookup.sortOrder, null);
            return { sourceLabel: lookup.label || lookup.name || name, sort: entry ? [entry] : [] };
        }
        const processor = findProcessor(context, name);
        if (!processor?.collectionReference) {
            break;
        }
        name = referenceName(processor.collectionReference);
    }
    return { sourceLabel: "", sort: [] };
}

/**
 * The record conditions behind the grid's records, as far as the preview can
 * apply them: `{ groups: [{ logic, conditions: [{ field, operator, value }] }],
 * skipped }`.
 *
 * Follows the same chain as retrievedFields, collecting the Get Records
 * `filters` / `filterLogic` and each Collection Filter's `conditions` /
 * `conditionLogic`; every group must hold, so the preview ANDs them. Shapes
 * follow the Flow metadata, as the sort did; how Flow Builder serializes them
 * into builderContext has not been measured.
 *
 * Only a condition compared with a typed value can run at design time. One on
 * a Flow variable (an `elementReference`) has no value yet and is left out,
 * and counted in `skipped`. Leaving one out of an "and" group only widens the
 * sample; in "or" or custom logic it could narrow it wrongly, so such a group
 * is left out whole. A formula-based Collection Filter is left out too.
 */
export function sourceConditions(recordsValue, builderContext) {
    const context = builderContext || {};
    const groups = [];
    let skipped = 0;
    let name = referenceName(recordsValue);

    const addGroup = (logic, entries) => {
        if (!entries.length) {
            return;
        }
        const literal = entries.filter(Boolean);
        const normalizedLogic = String(logic || "and")
            .trim()
            .toLowerCase();
        if (normalizedLogic === "and") {
            skipped += entries.length - literal.length;
            if (literal.length) {
                groups.push({ logic: "and", conditions: literal });
            }
        } else if (literal.length < entries.length) {
            skipped += entries.length;
        } else {
            groups.push({ logic: normalizedLogic, conditions: literal });
        }
    };

    for (let hop = 0; name && hop < MAX_HOPS; hop++) {
        const lookup = findLookup(context, name);
        if (lookup) {
            addGroup(
                lookup.filterLogic,
                asArray(lookup.filters).map((filter) =>
                    literalCondition(filter?.field, filter?.operator, filter?.value)
                )
            );
            break;
        }
        const processor = findProcessor(context, name);
        if (!processor) {
            break;
        }
        const conditions = asArray(processor.conditions);
        if (processor.formula) {
            skipped += 1;
        } else {
            addGroup(
                processor.conditionLogic,
                conditions.map((condition) =>
                    literalCondition(
                        currentItemField(condition?.leftValueReference),
                        condition?.operator,
                        condition?.rightValue
                    )
                )
            );
        }
        if (!processor.collectionReference) {
            break;
        }
        name = referenceName(processor.collectionReference);
    }
    return { groups, skipped };
}

/** `currentItem_Filter.Industry` to `Industry`; anything deeper is not a field of the record. */
function currentItemField(reference) {
    const parts = typeof reference === "string" ? reference.trim().split(".") : [];
    return parts.length === 2 ? parts[1] : "";
}

const LITERAL_KEYS = ["stringValue", "numberValue", "booleanValue", "dateValue", "dateTimeValue"];

/** A condition the preview can send, value as text, or null when it has no typed value. */
function literalCondition(field, operator, value) {
    if (typeof field !== "string" || !field.trim() || typeof operator !== "string" || !operator.trim()) {
        return null;
    }
    let literal;
    if (value !== null && typeof value === "object") {
        if (value.elementReference || value.formulaExpression) {
            return null;
        }
        const key = LITERAL_KEYS.find((candidate) => value[candidate] !== null && value[candidate] !== undefined);
        literal = key ? value[key] : undefined;
    } else {
        literal = value;
    }
    if (
        literal === undefined ||
        literal === null ||
        (typeof literal === "string" && /^\{!.*\}$/.test(literal.trim()))
    ) {
        return null;
    }
    return { field: field.trim(), operator: operator.trim(), value: String(literal) };
}

function sortEntry(field, order, nullsFirst) {
    const fieldName = typeof field === "string" ? field.trim() : "";
    if (!fieldName) {
        return null;
    }
    const direction = String(order || "").toUpperCase() === "DESC" ? "DESC" : "ASC";
    return { field: fieldName, direction, nullsFirst: typeof nullsFirst === "boolean" ? nullsFirst : null };
}

/** The Get Records element with this name, or the one that stores into it. */
function findLookup(context, name) {
    const lookups = asArray(context.recordLookups);
    return (
        lookups.find((lookup) => (lookup?.name || lookup?.apiName) === name) ||
        lookups.find((lookup) => referenceName(lookup?.outputReference) === name)
    );
}

/** A Collection Filter or Sort element by name. */
function findProcessor(context, name) {
    return asArray(context.collectionProcessors).find((candidate) => (candidate?.name || candidate?.apiName) === name);
}

/** The Collection Sort that re-orders this collection in place, if any. */
function findSortOf(context, name) {
    return asArray(context.collectionProcessors).find(
        (candidate) => candidate?.sortOptions && referenceName(candidate.collectionReference) === name
    );
}

function queriedFieldNames(lookup) {
    return asArray(lookup.queriedFields)
        .map((entry) => (typeof entry === "string" ? entry : entry?.name || entry?.value || entry?.field))
        .filter((entry) => typeof entry === "string" && entry.trim())
        .map((entry) => entry.trim());
}

function asArray(value) {
    if (Array.isArray(value)) {
        return value;
    }
    return value === undefined || value === null ? [] : [value];
}
