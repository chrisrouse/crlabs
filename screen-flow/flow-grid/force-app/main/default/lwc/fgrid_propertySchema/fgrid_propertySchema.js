/**
 * Single definition of Flow Grid's configuration surface.
 *
 * Both the narrow Flow Builder property panel and the wide Grid Studio modal
 * render from this list, through `c/fgrid_propertyControls`. Defining a control
 * once is what keeps the two surfaces from drifting apart.
 *
 * Every `property` here must exist in fgrid_flowGrid.js-meta.xml. `columnConfig`
 * and `objectApiName` are deliberately absent: the first has its own grid, the
 * second is a mirror the editor maintains, never something an admin edits.
 *
 * LABEL CASE — every `label`, including section labels and option labels, is Title
 * Case. Capitalize each word EXCEPT articles (a, an, the), coordinating conjunctions
 * (and, or, nor, but) and prepositions of three letters or fewer (in, at, on, to, of,
 * by, up, per, via, for, off, as). Longer prepositions are capitalized: "Above",
 * "Without", "Instead". The first word is always capitalized whatever it is.
 *
 *   Show a Header Above the Grid        Records per Page
 *   Load as You Scroll                  Use a User-Defined Object Instead of ...
 *
 * The same applies to `label="..."` in fgrid_flowGrid.js-meta.xml, which is what an
 * admin sees if they ever reach a property outside this editor. Help text and
 * descriptions are ordinary sentences and are NOT title-cased.
 */

import { parseRowActions, parseHeaderActions } from "c/fgrid_gridModel";
import { DATE_GROUPINGS, parseCustomOrder } from "c/fgrid_grouping";

/** Control types `fgrid_propertyControls` knows how to render. */
export const CONTROL = {
    CHECKBOX: "checkbox",
    SELECT: "select",
    /** Radio group. Same value shape as SELECT; use it when the options are few and
     *  the choice steers the rest of a section, so all of them stay readable. */
    RADIO: "radio",
    /** A plain whole number. Unlike NUMBER it does NOT go through the kit's value
     *  input, so it cannot take a Flow resource — use it where only a literal makes
     *  sense and a bound formula would be meaningless. Honors `min` and `minFrom`. */
    INTEGER: "integer",
    TEXT: "text",
    NUMBER: "number",
    /** A number paired with a CSS unit, written back as one string like "30rem".
     *  Use it where the value is a length: a free-text CSS box invites `calc()`
     *  and typos, and offers a Flow resource picker for something that is really
     *  a number and a unit. */
    DIMENSION: "dimension",
    ICON: "icon",
    RESOURCE: "resource",
    FIELD: "field",
    FIELDS: "fields",
    /** The row action list, edited by `c/fgrid_rowActionList` and stored as one
     *  JSON string. A component of its own because each action carries a flow
     *  picker, which needs Apex. */
    ROW_ACTIONS: "rowActions",
    /** Choose and order values from a list, on a dual listbox; saved as a JSON
     *  array string. Unset reads as every option, in option order. */
    ORDERED_VALUES: "orderedValues"
};

/** Flow `valueDataType` each control type writes. */
export const DATA_TYPE_FOR = {
    [CONTROL.CHECKBOX]: "Boolean",
    [CONTROL.SELECT]: "String",
    [CONTROL.ICON]: "String",
    [CONTROL.FIELD]: "String",
    [CONTROL.FIELDS]: "String",
    [CONTROL.RESOURCE]: "reference",
    // "Number", NOT "Integer". Flow's value data types are String, Number, Boolean,
    // Date, DateTime and reference; "Integer" is a PROPERTY type in js-meta.xml and
    // not one of them. Sending it made Flow Builder fail to build the element at all:
    // "can't access property 1, Object.entries(...).find(...) is undefined" from
    // builder_platform_interaction:elementFactory, on save. The kit's own number input
    // sends "Number", which is the path that has always worked.
    [CONTROL.INTEGER]: "Number",
    // A CSS length is composed into a string before it is published.
    [CONTROL.DIMENSION]: "String",
    [CONTROL.ROW_ACTIONS]: "String",
    [CONTROL.ORDERED_VALUES]: "String"
    // TEXT and NUMBER take their data type from the picker's event, because the
    // admin may supply either a literal or a Flow reference.
};

/**
 * Units a dimension control offers, matching the set Experience Builder uses for
 * its own height and width fields so the two feel like the same control.
 */
export const DIMENSION_UNITS = [
    { label: "px", value: "px" },
    { label: "rem", value: "rem" },
    { label: "em", value: "em" },
    { label: "vw", value: "vw" },
    { label: "vh", value: "vh" }
];

const DEFAULT_DIMENSION_UNIT = "rem";

/**
 * Splits a stored CSS length into the number and unit a dimension control edits.
 *
 * Anything that is not a plain number-and-unit returns a null number, which
 * renders as an empty field. `calc()` is the case that matters: the property used
 * to accept any CSS and the help text advertised it, so a saved flow may still
 * hold one. The value is left alone until the admin sets a number -- editing is
 * what discards it, not merely opening the panel.
 */
export function parseDimension(value) {
    const match = /^\s*(-?\d*\.?\d+)\s*(px|rem|em|vw|vh)\s*$/i.exec(String(value ?? ""));
    return match
        ? { number: Number(match[1]), unit: match[2].toLowerCase() }
        : { number: null, unit: DEFAULT_DIMENSION_UNIT };
}

/** Composes the pair back into the CSS string the component consumes. */
export function formatDimension(number, unit) {
    const parsed = Number(number);
    if (number === null || number === undefined || number === "" || !Number.isFinite(parsed)) {
        return null;
    }
    return `${parsed}${unit || DEFAULT_DIMENSION_UNIT}`;
}

export const SELECTION_MODES = [
    { label: "Multiple", value: "Multiple" },
    { label: "Single", value: "Single" },
    { label: "View Only", value: "None" }
];

/** How a single selection is presented, and therefore whether it can be undone. */
/** How editable picklists are narrowed by record type. */
export const PICKLIST_RECORD_TYPE_MODES = [
    { label: "Do Not Filter", value: "None" },
    { label: "Globally", value: "Global" },
    { label: "Per Row", value: "PerRow" }
];

/** How a single selection is presented, and therefore whether it can be undone. */
export const SINGLE_SELECT_CONTROLS = [
    { label: "Radio Button", value: "Radio" },
    { label: "Checkbox", value: "Checkbox" }
];

/** Header action types: each acts on the selected records. Export also offers every record. */
export const HEADER_ACTION_TYPES = [
    { label: "Run a Flow", value: "Flow" },
    { label: "Go to Next Screen", value: "Next" },
    { label: "Remove Selected", value: "RemoveSelected" },
    { label: "Export", value: "Export" }
];

/** What a row action can do. There is no None: an empty list is no action. */
export const ROW_ACTION_TYPES = [
    { label: "Remove Row", value: "Remove" },
    { label: "Run a Flow", value: "Flow" },
    { label: "Go to Next Screen", value: "Next" }
];

/**
 * Row loading strategies. There is no "render everything" option: the standard
 * datatable has no such mode, and it was the old default — which is what made a
 * 300-record grid render 300 rows of DOM before it could be touched.
 */
const ROW_LOADING_MODES = [
    { label: "Load as You Scroll", value: "Scroll" },
    { label: "Paginate", value: "Paginate" }
];

const MODAL_SIZES = [
    { label: "Small", value: "Small" },
    { label: "Medium", value: "Medium" },
    { label: "Large", value: "Large" }
];

const ROW_ACTION_DISPLAYS = [
    { label: "Icon", value: "Icon" },
    { label: "Button", value: "Button" },
    { label: "Menu", value: "Menu" },
    { label: "Icon and Menu", value: "IconMenu" },
    { label: "Button and Menu", value: "ButtonMenu" }
];

const SIDES = [
    { label: "Left", value: "Left" },
    { label: "Right", value: "Right" }
];

const ACTION_COLORS = [
    { label: "Red", value: "Red" },
    { label: "Green", value: "Green" },
    { label: "Black", value: "Black" }
];

const BUTTON_VARIANTS = [
    { label: "Neutral", value: "neutral" },
    { label: "Brand", value: "brand" },
    { label: "Destructive", value: "destructive" },
    { label: "Success", value: "success" },
    { label: "Inverse", value: "inverse" }
];

/**
 * Properties the editor writes but no declarative control owns.
 *
 * `objectApiName` mirrors the generic type mapping; `columnConfig` has its own
 * grid. They still have to appear in the editor's value map, or the components
 * that own them receive nothing.
 */
export const EDITOR_MANAGED_PROPERTIES = ["objectApiName", "columnConfig"];

/**
 * Defaults that depend on another value, resolved by the editor alongside DEFAULTS.
 *
 * Kept separate because DEFAULTS is a plain map the editor reads without context.
 * A resolver is handed a `get` for other properties, which are themselves resolved
 * against DEFAULTS -- so a resolver must not depend on another resolved property.
 */
export const DEFAULTS_FROM = {
    // Red belongs to deleting, not to row actions in general. The runtime already
    // works this way: `rowActionIconClass` tints an unset Remove action red and
    // leaves everything else neutral. A flat "Red" here showed a Flow action a
    // color the grid would not actually use.
    // Unset, the menu follows the action column, as the grid does with a blank.
    rowActionMenuPosition: (get) => get("rowActionPosition"),
    // The first action is the one an Icon display shows.
    rowActionColor: (get) => (parseRowActions(get("rowActions"))[0]?.type === "Remove" ? "Red" : "Black")
};

/** Values Flow Grid assumes when an admin has not set the property. */
export const DEFAULTS = {
    keyField: "Id",
    rowLoading: "Scroll",
    selectionMode: "Multiple",
    picklistRecordTypeMode: "None",
    dependentPicklistIcon: "utility:hierarchy",
    singleSelectControl: "Radio",
    rowActionDisplay: "Icon",
    rowActionPosition: "Left",
    rowActionButtonIconPosition: "Left",
    rowActionButtonVariant: "neutral",
    rowActionFlowModalHeader: "Edit Record",
    rowActionFlowModalSize: "Medium",
    headerActionsVisibleCount: 3,
    showGrandTotal: true,
    groupOrder: "Ascending",
    blankGroupLabel: "-",
    showGroupCounts: true,
    allowGroupCollapse: true,
    showBlankGroup: true
};

/**
 * Named visibility predicates. Descriptors reference these by key rather than
 * holding functions, so a descriptor stays comparable and testable.
 */
export const VISIBILITY = {
    sobjectSource: (v) => !v.isUserDefinedObject,
    userDefinedSource: (v) => Boolean(v.isUserDefinedObject),
    hasObject: (v) => Boolean(v.objectApiName),
    headerShown: (v) => Boolean(v.showHeader),
    selectable: (v) => v.selectionMode !== "None",
    globalPicklistRecordType: (v) => v.picklistRecordTypeMode === "Global",
    singleSelect: (v) => v.selectionMode === "Single",
    multiSelect: (v) => v.selectionMode === "Multiple",
    paginated: (v) => v.rowLoading === "Paginate",
    searchable: (v) => Boolean(v.showSearchBar),
    grouped: (v) => Boolean(v.groupByField),
    /** The Group By column is a date. Reads the Studio's context, which knows column types. */
    groupedByDate: (v, context) =>
        (context?.groupableColumns || []).some((column) => column.value === v.groupByField && column.isDate),
    groupedByPicklist: (v, context) => Boolean(groupColumnOf(v, context)?.isPicklist),
    groupedByLookup: (v, context) => Boolean(groupColumnOf(v, context)?.isLookup),
    customGroupOrder: (v, context) => v.groupOrder === "Custom" && VISIBILITY.groupedByPicklist(v, context),
    /** Grouped, with the no-value group shown: its label means nothing without it. */
    blankGroupShown: (v) => VISIBILITY.grouped(v) && v.showBlankGroup !== false,
    /** Grouped, with the chevron on: Start Groups Collapsed means nothing without it. */
    collapsible: (v) => VISIBILITY.grouped(v) && v.allowGroupCollapse !== false,
    // parseRowActions drops unknown types, so an action left over from the
    // removed Standard action does not show sub-options.
    hasRowAction: (v) => parseRowActions(v.rowActions).length > 0,
    hasHeaderAction: (v) => parseHeaderActions(v.headerActions).length > 0,
    iconAction: (v) => VISIBILITY.hasRowAction(v) && ["Icon", "IconMenu"].includes(v.rowActionDisplay || "Icon"),
    buttonAction: (v) => VISIBILITY.hasRowAction(v) && ["Button", "ButtonMenu"].includes(v.rowActionDisplay),
    /** Icon and Menu, or Button and Menu: the two columns can sit on different sides. */
    combinedAction: (v) => VISIBILITY.hasRowAction(v) && ["IconMenu", "ButtonMenu"].includes(v.rowActionDisplay),
    removeAction: (v) =>
        parseRowActions(v.rowActions).some((action) => action.type === "Remove") ||
        parseHeaderActions(v.headerActions).some((action) => action.type === "RemoveSelected"),
    /** Modal options only mean something for a flow that renders screens, row or
     *  header, and wait for a chosen flow. */
    screenFlowAction: (v) =>
        [...parseRowActions(v.rowActions), ...parseHeaderActions(v.headerActions)].some(
            (action) => action.type === "Flow" && action.flowApiName && action.flowLaunchMode !== "Headless"
        )
};

/** Named predicates that gray a control out instead of hiding it. */
export const DISABLED = {
    headerActionsHidden: (v) => Boolean(v.hideHeaderActions),
    editsAutoSave: (v) => Boolean(v.autoSaveEdits)
};

/**
 * Named placeholder resolvers, following the same pattern as VISIBILITY: a
 * descriptor references one by key so it stays comparable and testable.
 */
export const PLACEHOLDERS = {};

/**
 * Named option lists that depend on more than the saved values, following
 * VISIBILITY's pattern. Each reads the context the Studio passes to
 * resolveSection: the grid's groupable columns, and whether the org's fiscal
 * year can be used.
 */
export const OPTIONS = {
    groupableColumns: (v, context) => [
        { label: "None", value: "" },
        ...(context?.groupableColumns || []).map(({ label, value }) => ({ label, value }))
    ],
    dateGroupings: (v, context) =>
        DATE_GROUPINGS.filter((option) => !option.fiscal || context?.fiscalAvailable).map(({ label, value }) => ({
            label,
            value
        })),
    /** Custom needs the values a picklist lists, so only a picklist offers it. */
    groupOrders: (v, context) => [
        { label: "Ascending", value: "Ascending" },
        { label: "Descending", value: "Descending" },
        ...(VISIBILITY.groupedByPicklist(v, context) ? [{ label: "Custom", value: "Custom" }] : [])
    ],
    groupPicklistValues: (v, context) => groupColumnOf(v, context)?.picklistOptions || []
};

/** The Studio context's entry for the Group By column, if it is one. */
function groupColumnOf(v, context) {
    return (context?.groupableColumns || []).find((column) => column.value === v.groupByField);
}

export const SECTIONS = [
    {
        name: "source",
        label: "Data Source",
        controls: [
            {
                property: "isUserDefinedObject",
                type: CONTROL.CHECKBOX,
                label: "Use a User-Defined Object Instead of Salesforce Records",
                help: "Turn this on when the grid is fed serialized JSON rather than a record collection."
            },
            {
                property: "records",
                type: CONTROL.RESOURCE,
                label: "Records",
                required: true,
                acceptedTypes: "SObject",
                collection: "only",
                when: ["sobjectSource"],
                help: "Record collection to display. Choosing this sets the grid's object and resets the column selection. If this collection changes while the screen is open — because something upstream recalculated it — the grid reloads from the new data and any unsaved inline edits are discarded."
            },
            {
                property: "preSelectedRecords",
                type: CONTROL.RESOURCE,
                label: "Pre-Selected Records",
                acceptedTypes: "SObject",
                collection: "only",
                when: ["sobjectSource"],
                help: "Records to show as already selected. Reapplied whenever this collection changes, replacing whatever the user had selected. Leave it unset to let the user's selection stand; set it to an empty collection to clear the selection."
            },
            {
                property: "disabledRecords",
                type: CONTROL.RESOURCE,
                label: "Disabled Records",
                acceptedTypes: "SObject",
                collection: "only",
                when: ["sobjectSource"],
                help: "Records the user cannot select or edit. They still appear, grayed, so it is clear why a row is unavailable rather than it simply being missing. Build the collection in the Flow — for example every record whose Status is Pending. Matched to rows by the key field."
            },
            {
                property: "recordsJson",
                type: CONTROL.TEXT,
                label: "Records (JSON)",
                required: true,
                when: ["userDefinedSource"],
                help: "Text variable holding a serialized collection of objects. If this value changes while the screen is open, the grid reloads from the new data and any unsaved inline edits are discarded."
            },
            {
                property: "preSelectedRecordsJson",
                type: CONTROL.TEXT,
                label: "Pre-Selected Records (JSON)",
                when: ["userDefinedSource"],
                help: "Serialized collection of the rows to show as already selected. Reapplied whenever this value changes, replacing whatever the user had selected."
            },
            {
                property: "disabledRecordsJson",
                type: CONTROL.TEXT,
                label: "Disabled Records (JSON)",
                when: ["userDefinedSource"],
                help: "Serialized collection of the rows the user cannot select or edit. Matched to rows by the key field."
            }
            /* REMOVED 2026-09-19: "Records Arrive Pre-Serialized" and its companion
               "Serialized Record Data". The pair only chose which String property the
               JSON was read from -- same parse, same result -- so it duplicated
               Records (JSON) while promising something else.

               In the component this replaces the flag means something real, and
               something different: a bidirectional channel whose setter REPLACES the
               table mid-screen, used to push SObject data back in before Flow had
               reactive screens. It is mutually exclusive with the user-defined mode
               there, not nested under it as it was here.

               Flow Grid does not need it. Reactivity is handled by the "incoming data
               is authoritative" rule, so recordsJson already reloads the grid when the
               Flow reassigns it. */
        ]
    },
    {
        name: "rows",
        label: "Configure Rows",
        controls: [
            {
                property: "selectionMode",
                type: CONTROL.RADIO,
                label: "Row Selection Mode",
                options: SELECTION_MODES
            },
            {
                property: "minSelection",
                type: CONTROL.INTEGER,
                label: "Minimum Selection",
                when: ["multiSelect"],
                inline: true,
                min: 0
            },
            {
                property: "maxSelection",
                type: CONTROL.INTEGER,
                label: "Maximum Selection",
                when: ["multiSelect"],
                inline: true,
                // Never below the minimum: a maximum under it can never be satisfied.
                min: 1,
                minFrom: "minSelection"
            },
            {
                // Single only. For Multiple, a Minimum of 1 says the same thing, and
                // two controls meaning one thing is how a panel gets confusing.
                property: "isRequired",
                type: CONTROL.CHECKBOX,
                label: "Require User to Make a Selection",
                when: ["singleSelect"]
            },
            {
                property: "singleSelectControl",
                type: CONTROL.RADIO,
                label: "Row Selector Type",
                options: SINGLE_SELECT_CONTROLS,
                when: ["singleSelect"],
                help: "Checkbox allows users to deselect a row"
            },
            {
                property: "keyField",
                type: CONTROL.FIELD,
                label: "Unique Identifier",
                when: ["sobjectSource", "hasObject"],
                help: "Field that uniquely identifies each row. Normally Id."
            },
            {
                property: "keyField",
                type: CONTROL.TEXT,
                label: "Unique Identifier",
                // Defaults to Id, which a user-defined object need not have — this is
                // exactly the case where the key is a code or an external reference,
                // so leaving the control hidden made the default unescapable.
                when: ["userDefinedSource"],
                help: "The JSON key that uniquely identifies each row. Defaults to Id, but a user-defined object often keys on something else."
            }
        ]
    },
    {
        name: "columns",
        label: "Configure Columns",
        // The per-column attribute grid renders after these controls.
        hasColumnGrid: true,
        controls: [
            {
                property: "columnFields",
                type: CONTROL.FIELDS,
                label: "Columns",
                required: true,
                // `sobjectSource` as well as `hasObject`: an admin who configures a
                // record collection and then switches to a user-defined object leaves
                // objectApiName behind, which would otherwise render both variants.
                when: ["sobjectSource", "hasObject"],
                help: "Pick the fields to show, in the order they should appear. Drag to reorder."
            },
            {
                property: "columnFields",
                type: CONTROL.TEXT,
                label: "Columns",
                required: true,
                // A user-defined object has no describe, so there is no field list to
                // pick from and the kit's picker has nothing to show. Typed by hand.
                when: ["userDefinedSource"],
                help: "Comma-separated keys from your JSON, in the order they should appear: Id, Name, Amount. There is no Salesforce object to read them from, so they cannot be offered as a list. Every column is text unless you set Field Type Override for it in Grid Studio."
            }
        ]
    },
    {
        name: "display",
        label: "Table Display",
        controls: [
            { property: "showHeader", type: CONTROL.CHECKBOX, label: "Show a Header Above the Grid" },
            { property: "tableLabel", type: CONTROL.TEXT, label: "Header Label", when: ["headerShown"] },
            { property: "tableIcon", type: CONTROL.ICON, label: "Header Icon", when: ["headerShown"] },
            {
                property: "showRecordCount",
                type: CONTROL.CHECKBOX,
                label: "Show the Record Count in the Header",
                when: ["headerShown"]
            },
            {
                property: "showSelectedCount",
                type: CONTROL.CHECKBOX,
                label: "Show the Selected Count in the Header",
                when: ["headerShown"]
            },
            {
                property: "showRowNumbers",
                type: CONTROL.CHECKBOX,
                label: "Show Row Numbers",
                help: "Row numbers are always shown when any column is editable: the table needs that column to display row errors, and Salesforce does not allow it to be turned off."
            },
            {
                property: "limitWrappedLines",
                type: CONTROL.CHECKBOX,
                label: "Limit Wrapped Text to Three Lines",
                help: "Limit the number of lines shown when text is wrapped to three lines."
            },
            {
                property: "showReadOnlyIcon",
                type: CONTROL.CHECKBOX,
                label: "Show a Lock on Read-Only Columns",
                help: "Only worth turning on when some columns are editable, or every column wears a lock."
            },
            {
                property: "tableHeight",
                type: CONTROL.DIMENSION,
                label: "Grid Height",
                help: "With Paginate, leave blank to fit the rows on the page. Load as You Scroll needs a height for more rows to load, so blank uses 30rem there. Set a height to stop the bottom of the screen moving as row content varies."
            },
            {
                property: "noRecordsMessage",
                type: CONTROL.TEXT,
                label: "No Records Message",
                help: 'Shown when there are no records to display. Leave blank for "No records to display." Can be a Flow resource.'
            },
            {
                property: "noMatchesMessage",
                type: CONTROL.TEXT,
                label: "No Matches Message",
                help: 'Shown when search or filters hide every row. Leave blank for "No records match your search or filters." Can be a Flow resource.'
            }
        ]
    },
    {
        name: "grouping",
        label: "Grouping and Totals",
        // Group By lists the grid's columns by type, which takes the describe
        // only the Studio loads; the narrow panel leaves it there, as it does
        // column attributes.
        studioOnly: true,
        controls: [
            {
                property: "groupByField",
                type: CONTROL.SELECT,
                label: "Group By",
                optionsFrom: "groupableColumns",
                help: "Splits the rows into collapsible groups by this column's value. The column can be hidden."
            },
            {
                property: "groupDatesBy",
                type: CONTROL.SELECT,
                label: "Group Dates By",
                optionsFrom: "dateGroupings",
                when: ["groupedByDate"],
                help: "The same choices as a report's Group Dates By. Day when not set."
            },
            {
                property: "groupOrder",
                type: CONTROL.SELECT,
                label: "Group Order",
                optionsFrom: "groupOrders",
                when: ["grouped"],
                help: "Custom lets you choose the order and hide values. Available for picklist columns."
            },
            {
                property: "groupCustomOrder",
                type: CONTROL.ORDERED_VALUES,
                label: "Custom Group Order",
                optionsFrom: "groupPicklistValues",
                when: ["customGroupOrder"],
                help: "Groups show in this order. A value moved to Hidden leaves its records out."
            },
            {
                property: "showBlankGroup",
                type: CONTROL.CHECKBOX,
                label: "Show Ungrouped Records",
                when: ["grouped"],
                help: "Turn off to leave out records with nothing in the Group By column, as a filter would."
            },
            {
                property: "blankGroupLabel",
                type: CONTROL.TEXT,
                label: "Label for Ungrouped Records",
                when: ["blankGroupShown"],
                help: "The header of the group of records with no value."
            },
            {
                property: "showGroupCounts",
                type: CONTROL.CHECKBOX,
                label: "Show Group Counts",
                when: ["grouped"],
                help: "Shows each group's record count in its header."
            },
            {
                property: "allowGroupCollapse",
                type: CONTROL.CHECKBOX,
                label: "Allow Collapsing",
                when: ["grouped"],
                help: "Shows the chevron that collapses and expands a group."
            },
            {
                property: "groupsStartCollapsed",
                type: CONTROL.CHECKBOX,
                label: "Start Groups Collapsed",
                when: ["collapsible"],
                help: "Every group opens collapsed, showing only its header row and totals."
            },
            {
                property: "showEmptyGroups",
                type: CONTROL.CHECKBOX,
                label: "Show Groups With No Records",
                when: ["groupedByPicklist"],
                help: "Adds a header for every picklist value, even ones with no records."
            },
            {
                property: "linkGroupHeaders",
                type: CONTROL.CHECKBOX,
                label: "Link Lookup Headers",
                when: ["groupedByLookup"],
                help: "Links each group's header to its record."
            },
            {
                property: "showGrandTotal",
                type: CONTROL.CHECKBOX,
                label: "Show Grand Total",
                help: "Ends each page with a row totalling every matched record, under each column that has a total."
            }
        ]
    },
    {
        name: "find",
        label: "Search, Filter & Sort",
        controls: [
            { property: "showSearchBar", type: CONTROL.CHECKBOX, label: "Show a Search Bar" },
            {
                property: "startingSearch",
                type: CONTROL.TEXT,
                label: "Starting Search",
                when: ["searchable"],
                help: "Text the search box opens with, so the grid starts narrowed to matching rows. The user can change or clear it. Can be a Flow resource."
            },
            {
                property: "searchWholePhrase",
                type: CONTROL.CHECKBOX,
                label: "Limit Search to a Single Column",
                when: ["searchable"],
                help: "Off (the default): every word typed must appear somewhere in the row, in any column and in any order — so a full name is found even when first and last name are separate columns. On: the whole phrase must appear within a single column, which is stricter but cannot match a value split across two fields."
            },
            {
                property: "hideHeaderActions",
                type: CONTROL.CHECKBOX,
                label: "Hide Column Header Actions",
                help: "Removes sort, wrap/clip text, and filter from every column header."
            },
            {
                // Reached only through a column header menu, so hiding the header
                // actions leaves it with nothing to govern.
                property: "matchCaseOnFilters",
                type: CONTROL.CHECKBOX,
                label: "Match Case on Column Filters",
                disabledWhen: ["headerActionsHidden"],
                help: 'Off, a filter for "acme" also matches "Acme". Unavailable while column header actions are hidden, because there is no filter to apply it to.'
            }
        ]
    },
    {
        name: "pagination",
        label: "Pagination",
        controls: [
            {
                property: "rowLoading",
                type: CONTROL.SELECT,
                label: "Row Loading",
                options: ROW_LOADING_MODES,
                help: "Load as you scroll renders a batch of rows and grows as the user scrolls, which keeps a large collection responsive. Paginate shows a fixed page size with First/Previous/Next/Last. Either way the grid needs a height — 30rem is used when none is set."
            },
            { property: "recordsPerPage", type: CONTROL.NUMBER, label: "Records per Page", when: ["paginated"] },
            {
                property: "showRowsPerPage",
                type: CONTROL.CHECKBOX,
                label: "Let Users Change the Page Size",
                when: ["paginated"],
                help: "Adds a Rows per page picker to the pagination footer, offering 10, 25, 50 and 100. Options above the maximum row count are left out, since each would produce a single page, and the page size you set here is always included even if it is not one of those steps."
            },
            {
                property: "maxNumberOfRows",
                type: CONTROL.NUMBER,
                label: "Maximum Records to Display",
                help: "Leave blank for no limit."
            }
        ]
    },
    {
        name: "editing",
        label: "Inline Editing",
        controls: [
            {
                property: "autoSaveEdits",
                type: CONTROL.CHECKBOX,
                label: "Hide the Cancel/Save Buttons",
                help: "Each edit applies as soon as the user leaves the cell, so nothing is ever pending for Cancel or Save to act on. There is no undo."
            },
            {
                property: "navigateNextOnSave",
                type: CONTROL.CHECKBOX,
                label: "Go to the Next Flow Element on Save",
                disabledWhen: ["editsAutoSave"],
                help: "Unavailable while edits save themselves, because there is no Save to react to."
            }
        ]
    },
    {
        name: "headeractions",
        label: "Header Actions",
        controls: [
            {
                property: "headerActions",
                type: CONTROL.ROW_ACTIONS,
                kind: "header",
                label: "Header Actions"
            },
            {
                property: "headerActionsVisibleCount",
                type: CONTROL.INTEGER,
                label: "Visible Header Actions",
                when: ["hasHeaderAction"],
                min: 0,
                help: "How many actions show as buttons. The rest go in a menu."
            }
        ]
    },
    {
        name: "rowaction",
        label: "Row Action",
        controls: [
            {
                property: "rowActionDisplay",
                type: CONTROL.SELECT,
                label: "Display as",
                options: ROW_ACTION_DISPLAYS,
                help: "Icon and Button show one action on each row. Menu shows every action in a menu on each row. Icon and Menu, and Button and Menu, show the first action on the row and the rest in a menu beside it."
            },
            {
                property: "rowActions",
                type: CONTROL.ROW_ACTIONS,
                label: "Row Actions"
            },
            {
                property: "rowActionPosition",
                type: CONTROL.SELECT,
                label: "Action Column Position",
                options: SIDES,
                when: ["hasRowAction"]
            },
            {
                property: "rowActionMenuPosition",
                type: CONTROL.SELECT,
                label: "Menu Column Position",
                options: SIDES,
                when: ["combinedAction"],
                help: "Where the menu goes. On the same side as the action column, the menu takes the table's edge."
            },
            {
                property: "rowActionColor",
                type: CONTROL.SELECT,
                label: "Icon Color",
                options: ACTION_COLORS,
                when: ["iconAction"]
            },
            {
                property: "rowActionButtonIconPosition",
                type: CONTROL.SELECT,
                label: "Button Icon Position",
                options: SIDES,
                when: ["buttonAction"]
            },
            {
                property: "rowActionButtonVariant",
                type: CONTROL.SELECT,
                label: "Button Variant",
                options: BUTTON_VARIANTS,
                when: ["buttonAction"]
            },
            {
                property: "maxRemovedRows",
                type: CONTROL.NUMBER,
                label: "Maximum Rows That Can Be Removed",
                when: ["removeAction"],
                help: "Leave blank for no limit."
            },
            {
                property: "rowActionFlowModalHeader",
                type: CONTROL.TEXT,
                label: "Modal Header",
                when: ["screenFlowAction"],
                help: "Used by every Run a Flow action that opens a screen flow."
            },
            {
                property: "rowActionFlowModalSize",
                type: CONTROL.SELECT,
                label: "Modal Size",
                options: MODAL_SIZES,
                when: ["screenFlowAction"]
            },
            {
                property: "rowActionFlowPreventClose",
                type: CONTROL.CHECKBOX,
                label: "Prevent Closing Until the Flow Finishes",
                when: ["screenFlowAction"],
                help: "Hides the close button and blocks Esc so the flow cannot be dismissed part way through. Only the flow finishing or faulting will close it, so use it only when every branch of the flow reaches an end."
            }
        ]
    },
    {
        name: "formatting",
        label: "Links & Formatting",
        controls: [
            {
                property: "hideNameFieldLink",
                type: CONTROL.CHECKBOX,
                label: "Do Not Link the Name Field",
                help: "A Name column with Edit ticked is never linked, whatever this says: a link and a text editor cannot share the cell, and editing wins."
            },
            {
                property: "openLinkInSameTab",
                type: CONTROL.CHECKBOX,
                label: "Open Links in the Same Tab",
                help: "Applies to every link in the grid: the Name field, URL fields, lookups, HYPERLINK() formulas and links inside text."
            },
            {
                property: "suppressCurrencyConversion",
                type: CONTROL.CHECKBOX,
                label: "Do Not Convert Currency Values",
                help: "Only relevant in a multi-currency org."
            }
        ]
    },
    {
        name: "picklists",
        label: "Picklist Editing",
        controls: [
            {
                property: "picklistRecordTypeMode",
                type: CONTROL.RADIO,
                label: "Filter Picklists by Record Type",
                options: PICKLIST_RECORD_TYPE_MODES,
                help: "Dependent picklists narrow by their controlling field whatever this is set to."
            },
            {
                property: "recordTypeId",
                type: CONTROL.TEXT,
                label: "Record Type Id",
                when: ["globalPicklistRecordType"],
                help: "All picklists are filtered by this record type."
            },
            {
                property: "dependentPicklistIcon",
                type: CONTROL.ICON,
                label: "Dependent Picklist Icon",
                help: "Marks a column whose values depend on another field. Clear it to show no icon."
            },
            { property: "hideNoneOption", type: CONTROL.CHECKBOX, label: "Hide --None-- in Editable Picklists" }
        ]
    }
];

/**
 * Every property name the schema drives, for tests and validation.
 *
 * Deduplicated: a property may declare more than one control when the way it is
 * edited depends on the mode — `columnFields` is picked from a describe for an
 * SObject and typed by hand for a user-defined object. Their `when` predicates
 * are mutually exclusive, so only ever one of them renders.
 */
export function schemaProperties() {
    return [...new Set(SECTIONS.flatMap((section) => section.controls.map((control) => control.property)))];
}

/** True when every named predicate in `keys` passes for `values`. */
function allPass(registry, keys, values, context) {
    if (!keys || !keys.length) {
        return false;
    }
    return keys.every((key) => {
        const predicate = registry[key];
        return predicate ? predicate(values, context) : false;
    });
}

/**
 * Resolves one section's controls against the current configuration, returning
 * only what should render, each stamped with the per-type booleans a template
 * needs (LWC cannot switch on a value in markup).
 */
export function resolveSection(section, values, context = {}) {
    return section.controls
        .filter((control) => !control.when || allPass(VISIBILITY, control.when, values, context))
        .map((control) => ({
            ...control,
            ...(control.optionsFrom ? { options: OPTIONS[control.optionsFrom]?.(values, context) ?? [] } : {}),
            key: control.property,
            value: values[control.property] ?? null,
            placeholder: control.placeholderFrom
                ? (PLACEHOLDERS[control.placeholderFrom]?.(values) ?? control.placeholder ?? null)
                : (control.placeholder ?? null),
            disabled: Boolean(control.disabledWhen) && allPass(DISABLED, control.disabledWhen, values),
            // Controls marked `inline` share a row with the next one; everything else
            // takes the full width.
            cssClass: control.inline ? "control control_inline" : "control",
            // `minFrom` reads the floor off another property, so Maximum selection
            // cannot be set below Minimum selection. Falls back to the control's own
            // `min` when that property is blank.
            min: control.minFrom
                ? Math.max(Number(control.min ?? 0), Number(values[control.minFrom]) || Number(control.min ?? 0))
                : (control.min ?? null),
            isCheckbox: control.type === CONTROL.CHECKBOX,
            isSelect: control.type === CONTROL.SELECT,
            isRadio: control.type === CONTROL.RADIO,
            isInteger: control.type === CONTROL.INTEGER,
            isText: control.type === CONTROL.TEXT,
            isNumber: control.type === CONTROL.NUMBER,
            isDimension: control.type === CONTROL.DIMENSION,
            // A dimension edits a number and a unit but stores one string, so the
            // control needs both halves resolved for it.
            dimension: control.type === CONTROL.DIMENSION ? parseDimension(values[control.property]) : null,
            isIcon: control.type === CONTROL.ICON,
            isResource: control.type === CONTROL.RESOURCE,
            isField: control.type === CONTROL.FIELD,
            isFields: control.type === CONTROL.FIELDS,
            isRowActions: control.type === CONTROL.ROW_ACTIONS,
            isOrderedValues: control.type === CONTROL.ORDERED_VALUES
        }))
        .map((control) => {
            // Custom, saved while grouped by a picklist, reads as Ascending on any
            // other column, as the grid reads it. The saved value is left alone.
            if (control.property === "groupOrder" && !control.options.some(({ value }) => value === control.value)) {
                return { ...control, value: DEFAULTS.groupOrder };
            }
            if (!control.isOrderedValues) {
                return control;
            }
            // Unset, or saved for another picklist, reads as every option in option
            // order, as the grid reads it.
            const known = control.options.map((option) => option.value);
            const saved = parseCustomOrder(control.value);
            const orderedValues = saved?.some((value) => known.includes(value)) ? saved : known;
            return { ...control, orderedValues };
        });
}
