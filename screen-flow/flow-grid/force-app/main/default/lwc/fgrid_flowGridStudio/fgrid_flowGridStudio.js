/**
 * Grid Studio — a wide workspace launched from the Flow Builder property panel:
 * a live preview in the middle and one inspector on the right, with Data, Table
 * and Columns tabs. Layout C of studio-layout-c.html, a design mockup now
 * deleted; it is in git history at eba68e8f.
 *
 * Renders as the platform's own SLDS 2 modal: this extends `LightningModal` and
 * is opened by the editor with `FgridFlowGridStudio.open({ size: "large" })`.
 *
 * WHY THE PLATFORM MODAL, NOT HAND-ROLLED MARKUP
 * Flow Builder wraps the property panel in transformed ancestors. A transform
 * creates both a containing block for `position: fixed` and a new stacking
 * context, so a z-index on any element *inside* the property editor is scoped to
 * that ancestor and cannot outrank the screen canvas beside it. The canvas chip,
 * its Move/Delete buttons and the connector lines painted straight over the old
 * hand-rolled modal, and three separate attempts failed to stop it: an explicit
 * z-index, elevating the component host via the kit's `setPopoverHostActive`, and
 * an opaque backdrop.
 *
 * A reduced repro reproduced the bleed with every custom style removed, which
 * cleared this stylesheet of blame, and showed that the platform modal does not
 * bleed at any size. That repro has been deleted now the fix is confirmed; it is
 * in git history if it is ever needed again. `lightning/modal` renders
 * in the platform's overlay container rather than in the editor's subtree, so it
 * is not a descendant of those transformed ancestors at all. That is the fix: the
 * problem was never CSS, it was where the modal lived in the DOM.
 *
 * `size="large"` is not a downgrade from the old 92vw. SLDS 2 modal sizes are
 * viewport-relative, and `large` measured at 89% of the viewport against the old
 * 92% — a difference of about 90px on a wide monitor.
 *
 * This component owns no configuration state. It renders what the editor hands it
 * and relays every change back up, so the editor stays the single writer to Flow
 * Builder. Preview updates are instant because the editor keeps optimistic local
 * values rather than waiting for Flow Builder to republish inputVariables.
 *
 * RELAYS ARE CALLBACKS, NOT EVENTS
 * A modal's events cannot be caught by the component that opened it — they bubble
 * to a root outside it — so `lightning/modal` requires handlers to be passed into
 * `open()`. Those passed handlers are invoked directly here instead of dispatching
 * events, which also avoids the documented requirement that modal *events* need
 * Lightning Web Security enabled in the org.
 */
import { api } from "lwc";
import LightningModal from "lightning/modal";
import {
    parseHeaderActions,
    splitHeaderActions,
    headerActionIcon,
    buildColumns,
    buildRows,
    buildSampleRows,
    parseFieldList,
    parseColumnConfig,
    visibleColumns,
    withRowActionColumn,
    parseRowActions,
    filterRows,
    searchRows,
    filterKindFor,
    isFilterActive,
    describeFilter,
    FILTER_ACTION_NAME,
    MIN_COLUMN_WIDTH,
    ROW_ACTION_NAME,
    withGrouping,
    groupSpecFor,
    totalColumnsOf,
    syntheticRowFields,
    dataRowClassFields
} from "c/fgrid_gridModel";
import { DATE_GROUPINGS, groupRows, isSyntheticKey, layoutGroupedPage, parseCustomOrder } from "c/fgrid_grouping";
import getFiscalYearInfo from "@salesforce/apex/FlowGridController.getFiscalYearInfo";
import USER_TIME_ZONE from "@salesforce/i18n/timeZone";
import USER_LOCALE from "@salesforce/i18n/locale";
import getGridMetadata from "@salesforce/apex/FlowGridController.getGridMetadata";
import getPreviewRecords from "@salesforce/apex/FlowGridController.getPreviewRecords";
import { sourceConditions, sourceSortOrder } from "c/fgrid_recordSource";
import { loadStyle } from "lightning/platformResourceLoader";
import FGRID_FORMAT_STYLES from "@salesforce/resourceUrl/fgridFormatStyles";
import { colorSlotsFor, colorVarsFor } from "c/fgrid_formatRules";
import { MATCH_CASE_MESSAGE } from "c/fgrid_matchCaseIndicator";

/** Where each section lives. Data is the left panel's; Table and Columns are
 *  the inspector's tabs. */
const TAB = { DATA: "data", TABLE: "table", COLUMNS: "columns" };

/** What a field dragged from the Fields tab carries. Shared with
 *  c/fgrid_fieldPalette, which sets it. */
const FIELD_DRAG_TYPE = "application/x-fgrid-field";

/** The left panel's tabs. */
const LEFT_TAB = { FIELDS: "fields", DATA: "data" };

const TABS = [
    { name: TAB.DATA, label: "Data" },
    { name: TAB.TABLE, label: "Table" },
    { name: TAB.COLUMNS, label: "Columns" }
];

/** Where the records come from and how rows behave, and choosing columns.
 *  Every other section is about the grid as a whole, so it goes on Table --
 *  including any section added later, which is the safe default. */
const DATA_SECTIONS = ["source", "rows"];
const COLUMNS_SECTIONS = ["columns"];

function tabForSection(name) {
    if (DATA_SECTIONS.includes(name)) {
        return TAB.DATA;
    }
    return COLUMNS_SECTIONS.includes(name) ? TAB.COLUMNS : TAB.TABLE;
}

const PREVIEW_ROW_COUNT = 6;

/**
 * Widths the preview can render at, mirroring Flow Builder's own Preview Size
 * control so an admin does not have to learn a second idiom.
 *
 * These are the SLDS modal sizes, which is what Flow Builder's sizes appear to be
 * based on. They are OUR values, not read from the platform: SLDS 2 defines its
 * modal widths as viewport fractions inside slds-plus.css, which a component
 * stylesheet cannot reach, and Flow Builder publishes no widths either. Measured
 * in the org, SLDS 2 `medium` came out at 39% of the viewport and `large` at 89%.
 *
 * Large is deliberately unconstrained rather than 89%: the preview already sits
 * inside a large modal, so its natural width IS large. Pinning it to a fraction of
 * the viewport would make the default narrower than the pane holding it.
 */
const PREVIEW_SIZES = [
    { label: "Large", value: "large", maxWidth: null },
    { label: "Medium", value: "medium", maxWidth: "40rem" },
    { label: "Small", value: "small", maxWidth: "20rem" }
];

export default class FgridFlowGridStudio extends LightningModal {
    @api sections = [];

    /**
     * Current configuration. Changing the object or the column selection
     * invalidates the preview sample, so the setter refetches on those.
     */
    @api
    get values() {
        return this._values || {};
    }
    set values(next) {
        this._values = next || {};
        this.refreshPreviewIfStale();
    }
    @api valueDataTypes = {};
    @api
    get objectApiName() {
        return this._objectApiName;
    }
    set objectApiName(next) {
        this._objectApiName = next;
        this.refreshPreviewIfStale();
    }

    @api validationErrors = [];

    /**
     * The Flow's elements, which say how the grid's records are sorted. Part of
     * the preview sample's signature, so it refetches when this arrives.
     */
    @api
    get builderContext() {
        return this._builderContext;
    }
    set builderContext(next) {
        this._builderContext = next;
        this.refreshPreviewIfStale();
    }
    @api automaticOutputVariables;
    @api apiVersion;

    /* ------------------------------------------------------------------ *
     * Callbacks supplied by the editor through open()
     * ------------------------------------------------------------------ */

    /**
     * Called with the same detail the old `propertychange` event carried.
     *
     * Deliberately not named `onPropertyChange`: LWC reserves `on*` property
     * names for event handlers and rejects them on `@api`, which is the same rule
     * that makes an `on*` key in `open()` bind an event rather than set a prop.
     * These are plain function props, invoked directly.
     */
    @api notifyPropertyChange;

    /** Called with the same detail the old `columnconfigchange` event carried. */
    @api notifyColumnConfigChange;

    /**
     * Handed this instance once, on open.
     *
     * The editor needs a reference for two things the old template-child
     * arrangement gave it for free: pushing fresh `values` down as it commits, and
     * pulling `collectValidity()` during validation. `open()` returns a promise
     * rather than an instance, so the instance has to be handed out from in here.
     */
    @api notifyReady;

    connectedCallback() {
        super.connectedCallback?.();
        // The grid's global stylesheet, without which the preview shows no
        // picked colors and no circle sizing. Failure only costs the color,
        // as it does in the grid itself.
        loadStyle(this, FGRID_FORMAT_STYLES).catch(() => {});
        // Decides whether the fiscal Group Dates By options are offered. A
        // failure leaves them out, as an org with custom fiscal years does.
        getFiscalYearInfo()
            .then((info) => {
                this._fiscalYear = info || null;
            })
            .catch(() => {});
        // The first sample waits for this: `open()` sets values before
        // builderContext, and a fetch on values alone had no sort, so the
        // sample changed the moment any setting did.
        this._isConnected = true;
        this.refreshPreviewIfStale();
        this.notifyReady?.(this);
        this.startAnchorWatch();
    }

    disconnectedCallback() {
        super.disconnectedCallback?.();
        this._isConnected = false;
        this.stopAnchorWatch();
    }

    /* ------------------------------------------------------------------ *
     * Kit picker popovers
     * ------------------------------------------------------------------ */

    _anchorFrame = null;
    _anchorSignature = "";

    /**
     * Keeps an open kit picker's dropdown attached to its field.
     *
     * The pickers render their dropdown `position: fixed` at coordinates they
     * compute themselves -- inside a `lightning-accordion-section`, which is where
     * our controls live, that is the same choice `lightning-base-combobox` makes,
     * so it is correct rather than a mistake. They then reposition from a
     * capture-phase `scroll` listener on `window`, and THAT is the gap: `scroll` is
     * not composed, so it never crosses a shadow boundary. Neither our own
     * scrolling panes nor Flow Builder's property panel -- whose scroller sits
     * inside Flow Builder's shadow root -- can be observed that way. Confirmed in a
     * browser: a capture-phase `scroll` listener on `document` logs nothing at all
     * while that panel scrolls.
     *
     * So this stops trying to observe scrollers and watches the result instead. One
     * probe rect per animation frame; when it moves, tell the kit that something
     * changed and let it recompute from its own anchor. That covers a scroll
     * wherever it happens, and anything else that moves the anchor -- a transform,
     * an animation, a layout shift -- and it never reaches outside this component,
     * so no Lightning Web Security question arises.
     *
     * A single probe is enough because everything in a scroller moves together, and
     * the kit only needs to be told THAT something moved, not what.
     *
     * Native comboboxes track their field this way too, including following it out
     * of view rather than clamping. Verified against a standard Salesforce
     * component's picklist, 2026-09-06.
     *
     * Deliberately not a change to the vendored kit, which VENDOR.md forbids
     * editing so the copy stays diffable. The general fix belongs upstream -- a
     * per-frame check inside `createPopoverViewportController`, six lines, no picker
     * changes -- and is recorded in STATUS with a reproduction at
     * `repro/picker-popover-scroll`.
     */
    startAnchorWatch() {
        if (this._anchorFrame !== null || typeof window.requestAnimationFrame !== "function") {
            return;
        }
        // eslint-disable-next-line @lwc/lwc/no-async-operation
        this._anchorFrame = window.requestAnimationFrame(this.checkAnchors);
    }

    stopAnchorWatch() {
        if (this._anchorFrame !== null) {
            window.cancelAnimationFrame(this._anchorFrame);
            this._anchorFrame = null;
        }
    }

    checkAnchors = () => {
        this._anchorFrame = null;
        const probe = this.template.querySelector("c-fgrid_property-controls");
        if (probe) {
            const rect = probe.getBoundingClientRect();
            const signature = `${Math.round(rect.left)}:${Math.round(rect.top)}:${Math.round(rect.width)}`;
            if (this._anchorSignature && signature !== this._anchorSignature) {
                // CustomEvent rather than Event only to satisfy the lint rule; a
                // listener keys on the event TYPE, not the interface.
                window.dispatchEvent(new CustomEvent("scroll"));
            }
            this._anchorSignature = signature;
        }
        this.startAnchorWatch();
    };

    /* ------------------------------------------------------------------ *
     * Preview size
     * ------------------------------------------------------------------ */

    /**
     * Width the preview renders at. Not a Flow property: it is a view preference
     * for this sitting, and the grid's runtime width comes from wherever the flow
     * is embedded.
     */
    previewSize = "large";

    previewSizeOptions = PREVIEW_SIZES.map(({ label, value }) => ({ label, value }));

    handlePreviewSizeChange(event) {
        this.previewSize = event.detail.value;
    }

    /** The runtime grid's floor, so a narrow preview degrades the same way. */
    get previewMinColumnWidth() {
        return MIN_COLUMN_WIDTH;
    }

    get previewFrameStyle() {
        const size = PREVIEW_SIZES.find((candidate) => candidate.value === this.previewSize);
        return size?.maxWidth ? `max-width: ${size.maxWidth};` : "";
    }

    /* ------------------------------------------------------------------ *
     * Inspector tabs
     * ------------------------------------------------------------------ */

    /** The tab the admin chose. Null until they choose, so the Studio can open
     *  on whichever tab has something to do. */
    activeTab = null;

    /**
     * Where a new grid starts: Data until there are columns to configure, then
     * Columns, which is where most of the work is.
     */
    get currentTab() {
        return this.activeTab || TAB.COLUMNS;
    }

    get isColumnsTab() {
        return this.currentTab === TAB.COLUMNS;
    }

    get currentTabLabel() {
        return TABS.find((tab) => tab.name === this.currentTab)?.label;
    }

    /** The sections the current tab shows, in the order the editor supplies. */
    get tabSections() {
        return (this.sections || []).filter((section) => tabForSection(section.name) === this.currentTab);
    }

    /* ----- the left panel: Fields and Data ----- */

    /** The left tab the admin chose. Null until they choose: Data until there
     *  are records to take fields from, then Fields. */
    leftTab = null;

    get currentLeftTab() {
        return this.leftTab || (this.hasObject ? LEFT_TAB.FIELDS : LEFT_TAB.DATA);
    }

    get isFieldsTab() {
        return this.currentLeftTab === LEFT_TAB.FIELDS;
    }

    get isLeftDataTab() {
        return this.currentLeftTab === LEFT_TAB.DATA;
    }

    /** Data Source and Configure Rows, which live in the left panel now. */
    get dataSections() {
        return (this.sections || []).filter((section) => tabForSection(section.name) === TAB.DATA);
    }

    handleLeftTabActive(event) {
        this.leftTab = event.target.value;
    }

    /** A field clicked in the palette, relayed as the property the Columns
     *  picker writes, so the editor handles both the same way. */
    handlePaletteFieldsChange(event) {
        event.stopPropagation();
        this.publishColumnFields(event.detail.value);
    }

    publishColumnFields(value) {
        this.notifyPropertyChange?.({ property: "columnFields", value, dataType: "String", resource: null });
    }

    /* ----- dragging a field into the preview ----- */

    /** Where the dragged field would land, or null when nothing is dragged. */
    dropIndex = null;
    dropIndicatorStyle = "";

    get previewClass() {
        return this.dropIndex === null ? "preview" : "preview preview_dropping";
    }

    /** Only a field from our palette; files and text dragged in are ignored. */
    isFieldDrag(event) {
        return [...(event.dataTransfer?.types || [])].includes(FIELD_DRAG_TYPE);
    }

    handlePreviewDragOver(event) {
        if (!this.isFieldDrag(event)) {
            return;
        }
        // Allowing the drop is what preventDefault means for dragover.
        event.preventDefault();
        // "move" suits both: a header or a list row is moved, and a new field
        // from the palette is taken out of the list of fields not yet shown.
        event.dataTransfer.dropEffect = "move";
        const { index, x } = this.dropTarget(event.clientX);
        this.dropIndex = index;
        this.dropIndicatorStyle = x === null ? "" : `left: ${x}px;`;
    }

    handlePreviewDragLeave(event) {
        // Moving between cells fires leave on the way out of each; only a
        // leave that exits the preview altogether ends the drag.
        if (!event.currentTarget.contains(event.relatedTarget)) {
            this.endDrop();
        }
    }

    handlePreviewDrop(event) {
        if (!this.isFieldDrag(event)) {
            return;
        }
        event.preventDefault();
        const field = event.dataTransfer.getData(FIELD_DRAG_TYPE);
        const index = this.dropIndex ?? this.dropTarget(event.clientX).index;
        this.endDrop();
        if (!field) {
            return;
        }
        // The index is among the columns the preview draws; a Hidden column is
        // not one of them. Land before the visible column the field was
        // dropped in front of, or at the very end, and move rather than
        // duplicate a field already in the grid.
        const before = this.visibleColumnFields.filter((path) => path !== field)[
            index - (this.visibleColumnFields.slice(0, index).includes(field) ? 1 : 0)
        ];
        const next = this.columnFields.filter((path) => path !== field);
        const at = before ? next.indexOf(before) : next.length;
        next.splice(at, 0, field);
        this.publishColumnFields(JSON.stringify(next));
    }

    endDrop() {
        this.dropIndex = null;
        this.dropIndicatorStyle = "";
    }

    /**
     * The column position under the pointer, and where to draw the marker.
     *
     * The datatable reports its header cells; the field columns are the ones
     * after its own checkbox and row-number cells, less the row action column
     * on whichever side it sits. A drop left of a column's middle goes before
     * it. With no table to measure -- nothing chosen yet -- the field goes
     * first and no marker is drawn.
     */
    dropTarget(clientX) {
        const fields = this.visibleColumnFields;
        const table = this.template.querySelector("c-fgrid_custom-datatable");
        const grid = this.template.querySelector(".preview__grid");
        const edges = table?.getColumnEdges?.() || [];
        const columns = this.previewTableColumns.length;
        if (!fields.length || edges.length < columns || !grid) {
            return { index: fields.length, x: null };
        }
        // Columns ahead of the fields: the group column when grouped, then none,
        // one, or an icon or button and a menu, depending on the display and
        // the two positions.
        const leading = Math.max(
            0,
            this.previewTableColumns.findIndex(
                (column) =>
                    column.fieldName !== ROW_ACTION_NAME &&
                    column.type !== "action" &&
                    column.columnKey !== "fgridGroup"
            )
        );
        const own = edges.slice(edges.length - columns);
        const cells = own.slice(leading).slice(0, fields.length);
        const index = cells.filter((cell) => (cell.left + cell.right) / 2 < clientX).length;
        const edge = index < cells.length ? cells[index].left : cells[cells.length - 1].right;
        return { index, x: Math.round(edge - grid.getBoundingClientRect().left) };
    }

    get isTableTab() {
        return this.currentTab === TAB.TABLE;
    }

    /** Flow Builder's own error indicator on a tab, rather than a count. The
     *  list above the tabs says what each error is. */
    get dataTabHasErrors() {
        return this.errorList.some((error) => error.tab === TAB.DATA);
    }

    get tableTabHasErrors() {
        return this.errorList.some((error) => error.tab === TAB.TABLE);
    }

    get columnsTabHasErrors() {
        return this.errorList.some((error) => error.tab === TAB.COLUMNS);
    }

    /**
     * Each error with the tab and section that fix it.
     *
     * An error's `key` is the property it is about, which the schema maps to a
     * section, and a section to a tab. One the schema does not know stays in the
     * list without a link rather than pointing somewhere wrong.
     */
    get errorList() {
        return (this.validationErrors || []).map((error) => {
            const section = (this.sections || []).find((candidate) =>
                (candidate.controls || []).some((control) => control.property === error.key)
            );
            const tab = section ? tabForSection(section.name) : null;
            const tabLabel = TABS.find((candidate) => candidate.name === tab)?.label;
            return {
                ...error,
                tab,
                where: tab ? `${tabLabel} › ${section.label}` : ""
            };
        });
    }

    handleSelectTab(event) {
        const { tab } = event.currentTarget.dataset;
        // Data is on the left now; everything else is on the right.
        if (tab === TAB.DATA) {
            this.leftTab = LEFT_TAB.DATA;
            return;
        }
        this.activeTab = tab;
    }

    /** The tabset reports the tab it activated, including the first one. */
    handleTabActive(event) {
        this.activeTab = event.target.value;
    }

    /* ------------------------------------------------------------------ *
     * Panel size
     * ------------------------------------------------------------------ */

    /** Medium or x-large, as Flow Builder's panel resizes. A view preference
     *  for this sitting, like the preview size, so not a Flow property. */
    isInspectorExpanded = false;

    get inspectorClass() {
        const size = this.isInspectorExpanded ? "slds-size_x-large" : "slds-size_medium";
        return `studio__inspector slds-panel slds-panel_docked slds-panel_docked-right slds-border_left slds-grid slds-grid_vertical ${size}`;
    }

    get expandIcon() {
        return this.isInspectorExpanded ? "utility:contract_alt" : "utility:expand_alt";
    }

    get inspectorExpandedLabel() {
        return String(this.isInspectorExpanded);
    }

    handleToggleExpand() {
        this.isInspectorExpanded = !this.isInspectorExpanded;
    }

    _values = {};
    _objectApiName;
    /** Real field metadata, keyed by field path. Null until Apex answers. */
    _describeByPath = null;
    /** Real sample records. Empty means fall back to fabricated rows. */
    _sampleRecords = [];

    /** The org's standard fiscal year, or null when fiscal grouping is unavailable. */
    _fiscalYear = null;

    _builderContext;

    /** False until the modal is on the page; no sample is fetched before. */
    _isConnected = false;
    /** Signature of the object + columns the current sample was fetched for. */
    _sampleSignature = null;
    _isLoadingSample = false;
    _hasLoadedSampleOnce = false;
    /** Filters applied to the preview. Real, not decorative: the preview holds real
     *  sample records, so filtering them demonstrates the actual behavior rather
     *  than showing a control that does nothing. */
    // Null until the admin changes a preview filter, so the columns' starting
    // filters show until then, as at run time.
    _previewFilters = null;
    /** What the preview's search box holds: null until typed in, so the Starting
     *  Search shows until then. Searches the sample rows only. */
    _previewSearchTerm = null;
    _previewFilterEditorPath = null;
    /** The column whose starting filter the filter editor is editing, if any. */
    _startingFilterField = null;

    /** Field metadata for the column attributes table, which uses it only to tell
     *  which columns are lookups. */
    get describeByPath() {
        return this._describeByPath;
    }

    /* ------------------------------------------------------------------ *
     * Preview
     * ------------------------------------------------------------------ */

    get columnFields() {
        return parseFieldList(this.values?.columnFields);
    }

    get columnConfigObject() {
        return parseColumnConfig(this.values?.columnConfig);
    }

    get hasColumns() {
        return this.columnFields.length > 0;
    }

    /** Columns come from the selected object, so there is nothing to configure
     *  until a record collection has established one. */
    get hasObject() {
        return Boolean(this.objectApiName);
    }

    /**
     * Whether the per-column attribute grid has anything to edit.
     *
     * A user-defined object never establishes an object, so gating this on
     * `hasObject` alone hid the grid in the one mode that needs it most: with no
     * describe, Field Type Override is the ONLY way to make a column anything
     * other than text.
     */
    get canConfigureColumns() {
        return this.hasObject || Boolean(this.values?.isUserDefinedObject);
    }

    /** Same switch the runtime applies, so the preview wraps the same way. */
    get previewWrappedLines() {
        return this.values?.limitWrappedLines ? "3" : undefined;
    }

    /** What the preview's datatable draws: the preview columns less the
     *  Hidden ones, which stay in `previewColumns` for rows and search. */
    get previewTableColumns() {
        return visibleColumns(this.previewColumns);
    }

    /** The column fields the preview draws, in order. */
    get visibleColumnFields() {
        const config = this.columnConfigObject;
        return this.columnFields.filter((field) => config[field]?.hidden !== true);
    }

    get previewColumns() {
        const columns = buildColumns(this.columnFields, this.columnConfigObject, {
            hideHeaderActions: Boolean(this.values?.hideHeaderActions),
            defaultEditable: false,
            // The preview cannot edit anything — its search box and pagination are
            // disabled for the same reason — so editable columns would only offer a
            // pencil that does nothing. It also keeps custom picklist cell types out
            // of the preview entirely: their option lists are addressed as row
            // fields, and buildSampleRows works from field names, so a synthetic row
            // has no options array for the editor to render.
            forceReadOnly: true,
            // Filtering IS offered here, unlike editing: it needs no writable data
            // and it is the only way an admin can confirm from the preview which
            // columns they marked filterable.
            filterActions: true,
            readOnlyIcon: Boolean(this.values?.showReadOnlyIcon),
            // Marked here too: the preview exists to show what will ship, and a
            // dependent column is dependent whether or not the preview can edit it.
            dependentPicklistIcon: this.values?.dependentPicklistIcon,
            describeByPath: this._describeByPath,
            // Links are inert in a preview and would invite a misclick that
            // navigates away from the editor.
            linkNameField: false
        });
        // Built the same way the runtime builds it, so the icon, color, side and
        // button variant on screen are the ones that will ship. No `onrowaction`
        // handler is wired, which leaves the control inert like the preview's
        // disabled search box and pagination buttons — clicking it here must not
        // launch a flow or drop a row from the editor.
        const withActions = withRowActionColumn(columns, {
            actions: parseRowActions(this.values?.rowActions),
            display: this.values?.rowActionDisplay,
            position: this.values?.rowActionPosition,
            menuPosition: this.values?.rowActionMenuPosition,
            color: this.values?.rowActionColor,
            buttonIconPosition: this.values?.rowActionButtonIconPosition,
            buttonVariant: this.values?.rowActionButtonVariant
        });
        return withGrouping(withActions, this.columnConfigObject, {
            active: this.wantsGrouping(columns),
            collapsible: this.values?.allowGroupCollapse !== false
        });
    }

    /** The runtime's test for the group column: a usable Group By column, or a
     *  total on a number column. */
    wantsGrouping(columns) {
        const groupByField = this.values?.groupByField;
        if (groupByField && groupSpecFor(columns.find((column) => column.fgridField === groupByField))) {
            return true;
        }
        return columns.some(
            (column) =>
                this.columnConfigObject?.[column.fgridField]?.total &&
                ["currency", "number", "fgridPercent"].includes(column.type)
        );
    }

    /** What the property controls need beyond the values: the columns Group By
     *  can use, and whether the fiscal Group Dates By options apply. */
    get propertyContext() {
        const groupableColumns = this.previewColumns
            .map((column) => ({ column, spec: groupSpecFor(column) }))
            .filter(({ spec }) => spec)
            .map(({ column, spec }) => ({
                label: column.label,
                value: column.fgridField,
                isDate: spec.kind === "date",
                isPicklist: spec.kind === "picklist",
                isLookup: spec.kind === "lookup",
                picklistOptions: spec.kind === "picklist" ? spec.options : []
            }));
        return { groupableColumns, fiscalAvailable: Boolean(this._fiscalYear) };
    }

    /** The grouping the preview draws, as the runtime computes it. */
    get previewGroupSpec() {
        const groupByField = this.values?.groupByField;
        if (!groupByField) {
            return null;
        }
        const column = this.previewColumns.find((candidate) => candidate.fgridField === groupByField);
        const groupDatesBy = this.values?.groupDatesBy;
        const fiscal = DATE_GROUPINGS.find((option) => option.value === groupDatesBy)?.fiscal;
        return groupSpecFor(column, fiscal && !this._fiscalYear ? "Day" : groupDatesBy);
    }

    /**
     * The datatable's rows: the preview's records, with header and total rows
     * laid over them when the grid groups or totals. Kept apart from
     * `previewRows`, which the item count and the empty state read as records.
     */
    get previewData() {
        const rows = this.previewRows;
        const columns = this.previewColumns;
        const spec = this.previewGroupSpec;
        const totalColumns = totalColumnsOf(columns);
        if (!spec && !totalColumns.length) {
            return rows;
        }
        const values = this.values || {};
        // The runtime's options, so the preview groups as the grid will.
        const groups = spec
            ? groupRows(rows, spec, {
                  timeZone: USER_TIME_ZONE,
                  locale: USER_LOCALE,
                  fiscal: this._fiscalYear,
                  order: values.groupOrder,
                  customOrder: parseCustomOrder(values.groupCustomOrder),
                  blankLabel: values.blankGroupLabel,
                  hideBlank: values.showBlankGroup === false,
                  includeEmpty: Boolean(values.showEmptyGroups)
              })
            : null;
        const startCollapsed = values.groupsStartCollapsed && values.allowGroupCollapse !== false;
        const state = layoutGroupedPage(groups, rows, {
            keyField: this.previewKeyField,
            collapsed: new Set(startCollapsed ? (groups || []).map((group) => group.key) : []),
            page: 1,
            perPage: Math.max(rows.length, 1),
            totalColumns,
            showGrandTotal: values.showGrandTotal !== false,
            showCounts: values.showGroupCounts !== false,
            // Preview links stay inert, so lookup headers are never linked here.
            groupUrls: false,
            syntheticFields: syntheticRowFields(columns)
        });
        const dataFields = dataRowClassFields(columns);
        return state.rows.map((row) => {
            return isSyntheticKey(row?.[this.previewKeyField]) ? row : { ...row, ...dataFields };
        });
    }

    /** Header and total rows: not records, so never selectable. */
    get previewDisabledRows() {
        return this.previewData.map((row) => row?.[this.previewKeyField]).filter((key) => isSyntheticKey(key));
    }

    /** True when the rows on screen are real records, not fabricated ones. */
    get isRealSample() {
        return this._sampleRecords.length > 0;
    }

    get previewRows() {
        const keyField = this.values?.keyField || "Id";
        const rows = this.isRealSample
            ? buildRows(this._sampleRecords, this.previewColumns, keyField)
            : buildSampleRows(this.columnFields, this.columnConfigObject, PREVIEW_ROW_COUNT, keyField);
        const matchCase = this.previewMatchCase;
        // The runtime's own search, so the preview behaves as the grid will,
        // including Match Case and Search Whole Phrase.
        const searched = searchRows(
            rows,
            this.previewColumns,
            this.previewSearchTerm,
            matchCase,
            !this.values?.searchWholePhrase
        );
        const filtered = filterRows(searched, this.previewFilters, matchCase);
        const max = Number(this.values?.maxNumberOfRows);
        const perPage = this.values?.rowLoading === "Paginate" ? Number(this.values?.recordsPerPage) : null;
        const limit = [max, perPage].filter((n) => Number.isFinite(n) && n > 0).sort((a, b) => a - b)[0];
        return limit ? filtered.slice(0, limit) : filtered;
    }

    get previewKeyField() {
        return this.values?.keyField || "Id";
    }

    /** `lightning-datatable` selection modes. */
    get previewMaxRowSelection() {
        if (this.values?.selectionMode === "Single") {
            return 1;
        }
        return undefined;
    }

    get previewHideCheckbox() {
        return this.values?.selectionMode === "None";
    }

    get showPreviewHeader() {
        return Boolean(this.values?.showHeader);
    }

    get previewHeaderLabel() {
        return this.values?.tableLabel || "Untitled grid";
    }

    get previewHeaderIcon() {
        return this.values?.tableIcon || null;
    }

    get hasPreviewHeaderIcon() {
        return Boolean(this.values?.tableIcon);
    }

    get previewCountLabel() {
        const parts = [];
        if (this.values?.showRecordCount) {
            parts.push(`${this.previewRows.length} items`);
        }
        if (this.values?.showSelectedCount) {
            parts.push("0 selected");
        }
        return parts.join(" • ");
    }

    get hasPreviewCountLabel() {
        return Boolean(this.previewCountLabel);
    }

    /** Honors the configured grid height so the preview reflects it. */
    get previewGridStyle() {
        const height = this.values?.tableHeight;
        // The same color custom properties the grid sets, so the preview's
        // slot classes resolve to the colors picked in the column panel.
        const colors = colorVarsFor(colorSlotsFor(this.columnFields, this.columnConfigObject));
        return [height ? `height: ${height}; overflow: auto;` : "", colors].filter(Boolean).join(" ");
    }

    /* Datatable attributes the preview mirrors so layout choices are visible here. */

    get showPaginationChrome() {
        return this.values?.rowLoading === "Paginate";
    }

    get showFirstLast() {
        return Boolean(this.values?.showFirstLastButtons);
    }

    get showSearchBar() {
        return Boolean(this.values?.showSearchBar);
    }

    /* ----- preview toolbar ----- */

    /**
     * The preview mirrors the runtime toolbar's shape but offers no filtering:
     * filters are set from a column's header menu, and a header menu in the
     * preview would have nothing to act on. `buildColumns` is called without
     * `filterActions`, so no Filter item appears there either.
     */
    get showPreviewToolbar() {
        return this.showPreviewHeader || this.showSearchBar || this.hasPreviewHeaderActions;
    }

    /* ----- preview header actions -----
       Shown as the runtime lays them out, but inert: the preview has no ticked
       rows to act on. */

    get previewHeaderActionGroups() {
        return splitHeaderActions(
            parseHeaderActions(this.values?.headerActions).map((action) => ({
                ...action,
                iconName: headerActionIcon(action)
            })),
            this.values?.headerActionsVisibleCount
        );
    }

    get hasPreviewHeaderActions() {
        return this.previewHeaderActionGroups.buttons.length + this.previewHeaderActionGroups.overflow.length > 0;
    }

    get previewHeaderButtons() {
        return this.previewHeaderActionGroups.buttons;
    }

    get previewHeaderOverflow() {
        return this.previewHeaderActionGroups.overflow;
    }

    get hasPreviewHeaderOverflow() {
        return this.previewHeaderOverflow.length > 0;
    }

    /* ----- preview filters -----
       Mirrors the runtime: set from a column's header menu, reported by pills. The
       column descriptors are built the same way, so the operators and value
       controls an admin sees here are the ones that will appear at runtime. */

    get previewFilterColumns() {
        const config = this.columnConfigObject;
        return this.previewColumns
            .filter((column) => column.fieldName !== ROW_ACTION_NAME)
            .map((column) => ({
                fieldName: column.fieldName,
                configKey: column.fgridLinkFor || column.fieldName,
                path: column.fgridTextField || column.fgridLinkFor || column.fieldName,
                label: column.label,
                kind: filterKindFor(column),
                options: (column.fgridPicklistOptions || []).map((option) => ({
                    label: option.label,
                    value: option.value
                }))
            }))
            .filter((entry) => config?.[entry.configKey]?.filter === true);
    }

    get previewFilterPills() {
        const byPath = new Map(this.previewFilterColumns.map((column) => [column.path, column]));
        return Object.entries(this.previewFilters)
            .filter(([, filter]) => isFilterActive(filter))
            .map(([path, filter]) => ({
                path,
                label: describeFilter(byPath.get(path)?.label || path, filter)
            }));
    }

    get hasPreviewFilters() {
        return this.previewFilterPills.length > 0;
    }

    get previewFilterEditorColumn() {
        if (this._startingFilterField) {
            return this.previewFilterColumns.find((column) => column.configKey === this._startingFilterField) || null;
        }
        return this.previewFilterColumns.find((column) => column.path === this._previewFilterEditorPath) || null;
    }

    get isPreviewFilterEditorOpen() {
        return Boolean(this.previewFilterEditorColumn);
    }

    get previewFilterEditorFilter() {
        if (this._startingFilterField) {
            return this.columnConfigObject[this._startingFilterField]?.startingFilter || null;
        }
        return this._previewFilterEditorPath ? this.previewFilters[this._previewFilterEditorPath] || null : null;
    }

    /** The filters on the preview: the columns' starting filters until the admin changes one. */
    get previewFilters() {
        if (this._previewFilters) {
            return this._previewFilters;
        }
        const config = this.columnConfigObject;
        const filters = {};
        this.previewFilterColumns.forEach((column) => {
            const filter = config[column.configKey]?.startingFilter;
            if (isFilterActive(filter)) {
                filters[column.path] = filter;
            }
        });
        return filters;
    }

    /** What the preview's search box shows: the Starting Search until the admin types. */
    get previewSearchTerm() {
        return this._previewSearchTerm ?? (this.showSearchBar ? this.values?.startingSearch || "" : "");
    }

    /** From the column panel's Set Starting Filter: edit it in the preview's own filter editor. */
    handleStartingFilterEdit(event) {
        event.stopPropagation();
        this._previewFilterEditorPath = null;
        this._startingFilterField = event.detail.field;
    }

    /** Writes a column's starting filter, or removes it, and shows the preview as it will open. */
    saveStartingFilter(filter) {
        const field = this._startingFilterField;
        const config = this.columnConfigObject;
        const attributes = { ...(config[field] || {}) };
        if (filter) {
            attributes.startingFilter = filter;
        } else {
            delete attributes.startingFilter;
        }
        this.notifyColumnConfigChange?.({ value: JSON.stringify({ ...config, [field]: attributes }) });
        this._startingFilterField = null;
        this._previewFilters = null;
    }

    handlePreviewHeaderAction(event) {
        const { action, columnDefinition } = event.detail;
        if (action?.name !== FILTER_ACTION_NAME) {
            return;
        }
        const name = columnDefinition?.fieldName;
        this._previewFilterEditorPath =
            this.previewFilterColumns.find((candidate) => candidate.fieldName === name)?.path || null;
    }

    handlePreviewFilterSave(event) {
        if (this._startingFilterField) {
            this.saveStartingFilter(event.detail.filter);
            return;
        }
        this.applyPreviewFilter(event.detail.path, event.detail.filter);
        this._previewFilterEditorPath = null;
    }

    handlePreviewFilterRemove(event) {
        if (this._startingFilterField) {
            this.saveStartingFilter(null);
            return;
        }
        this.applyPreviewFilter(event.detail.path, null);
        this._previewFilterEditorPath = null;
    }

    handlePreviewFilterEditorClose() {
        this._previewFilterEditorPath = null;
        this._startingFilterField = null;
    }

    handleEditPreviewPill(event) {
        this._previewFilterEditorPath = event.currentTarget.dataset.path;
    }

    handleRemovePreviewPill(event) {
        this.applyPreviewFilter(event.currentTarget.dataset.path, null);
    }

    /** The Aa sits in the empty search box, as at run time. */
    get showPreviewMatchCaseBadge() {
        return this.previewMatchCase && !this.previewSearchTerm;
    }

    handlePreviewSearch(event) {
        this._previewSearchTerm = event.target.value || "";
    }

    /** Match Case on Filters makes the search case-sensitive too; the "Aa" says so. */
    get previewMatchCase() {
        return Boolean(this.values?.matchCaseOnFilters);
    }

    get matchCaseMessage() {
        return MATCH_CASE_MESSAGE;
    }

    /** The grid's No Matches Message when set, so the preview shows what will ship. */
    get previewNoMatchesText() {
        return this.values?.noMatchesMessage?.trim() || "No sample records match your search or filters.";
    }

    /** True when sample rows exist but the preview's search or filters hid them all. */
    get isPreviewFilteredEmpty() {
        const narrowed = Boolean(this.previewSearchTerm.trim()) || Object.keys(this.previewFilters).length > 0;
        return narrowed && this.previewRows.length === 0;
    }

    handleClearPreviewFilters() {
        this._previewFilters = {};
    }

    applyPreviewFilter(path, filter) {
        const next = { ...this.previewFilters };
        if (filter === null || filter === undefined) {
            delete next[path];
        } else {
            next[path] = filter;
        }
        this._previewFilters = next;
    }

    get rowActionSummary() {
        const actions = parseRowActions(this.values?.rowActions);
        if (!actions.length) {
            return null;
        }
        // Left, matching the property default and withRowActionColumn's own.
        const side = (this.values?.rowActionPosition || "Left").toLowerCase();
        const display = this.values?.rowActionDisplay || "Icon";
        if (display === "Menu") {
            const count = actions.length === 1 ? "1 row action" : `${actions.length} row actions`;
            return `${count} in a menu on the ${side}`;
        }
        const shown = display === "Button" || display === "ButtonMenu" ? "a button" : "an icon";
        const single = `${actions[0].type} row action, shown as ${shown} on the ${side}`;
        const more = actions.length - 1;
        if ((display === "IconMenu" || display === "ButtonMenu") && more > 0) {
            const menuSide = (this.values?.rowActionMenuPosition || side).toLowerCase();
            const where = menuSide === side ? "beside it" : `on the ${menuSide}`;
            return `${single}, and ${more} more in a menu ${where}`;
        }
        return single;
    }

    get hasRowAction() {
        return Boolean(this.rowActionSummary);
    }

    get hasValidationErrors() {
        return (this.validationErrors || []).length > 0;
    }

    /**
     * The order the grid's records arrive in, read from the Get Records or
     * Collection Sort behind the Records setting, so the sample shows the
     * records the admin will see first.
     */
    get sampleSort() {
        return sourceSortOrder(this._values?.records, this._builderContext);
    }

    /** The sort as the preview query takes it: `Name DESC NULLS LAST`. */
    get sampleSortOrders() {
        return this.sampleSort.sort.map((entry) => {
            const nulls = entry.nullsFirst === null ? "" : entry.nullsFirst ? " NULLS FIRST" : " NULLS LAST";
            return `${entry.field} ${entry.direction}${nulls}`;
        });
    }

    /**
     * The record conditions of the Get Records and Collection Filters behind
     * the Records setting, so the sample holds records the Flow would return.
     */
    get sampleConditions() {
        return sourceConditions(this._values?.records, this._builderContext);
    }

    /**
     * The banner warns that the rows are made up, or that some of the Flow's
     * conditions could not be applied to real ones. Otherwise real records
     * need no banner, and during the first load the spinner already says what
     * is happening.
     */
    get showPreviewBanner() {
        if (this.isFirstSamplePending) {
            return false;
        }
        return !this.isRealSample || this.sampleConditions.skipped > 0;
    }

    get previewBannerText() {
        if (this.isRealSample) {
            return "Some of the Flow's conditions compare against variables, which have no value yet, so these records may include some the Flow leaves out.";
        }
        if (this.hasObject && this.hasColumns && this.sampleConditions.groups.length) {
            return "No records match the Flow's conditions, so the rows below are fabricated. Column layout and formatting are real.";
        }
        if (this.hasObject && this.hasColumns) {
            return "No records found for this object, so the rows below are fabricated. Column layout and formatting are real.";
        }
        return "Preview with sample data. Values are fabricated; column layout and formatting are real.";
    }

    /**
     * True only while the FIRST sample is in flight.
     *
     * The datatable computes its column widths when it renders and does not
     * recompute them until something else makes it re-render. On open it was
     * rendering with fabricated rows while the modal was still animating in, and
     * `lightning/modal` scales as it opens -- a transform skews
     * getBoundingClientRect without changing layout width -- so the widths came
     * out short and then snapped wider the moment real records arrived and forced
     * a second render.
     *
     * Holding the table back until the sample resolves means it renders once, by
     * which time the animation is long over. Deliberately only the first load: a
     * later refetch, when the admin changes the object or a column, keeps the old
     * table on screen rather than flickering to a spinner, and by then the pane
     * measures correctly anyway.
     */
    get isFirstSamplePending() {
        return this._isLoadingSample && !this._hasLoadedSampleOnce;
    }

    /* ------------------------------------------------------------------ *
     * Preview data loading
     * ------------------------------------------------------------------ */

    /**
     * Refetches describe and a record sample when the object or the column
     * selection changes.
     *
     * Guarded by a signature rather than a lifecycle hook: Flow Builder
     * republishes `values` on every keystroke, and refetching on each one would
     * hammer Apex for a preview.
     */
    refreshPreviewIfStale() {
        if (!this._isConnected) {
            return;
        }
        const object = this._objectApiName;
        const paths = parseFieldList(this._values?.columnFields);
        const sortOrders = this.sampleSortOrders;
        const conditionsJson = JSON.stringify(this.sampleConditions.groups);
        // The sort and conditions are part of the signature, so changing either
        // in the Flow reloads the sample.
        const signature = object ? `${object}|${paths.join(",")}|${sortOrders.join(",")}|${conditionsJson}` : null;

        if (signature === this._sampleSignature) {
            return;
        }
        this._sampleSignature = signature;
        this._describeByPath = null;
        this._sampleRecords = [];

        if (!object || !paths.length) {
            return;
        }
        this.loadPreview(object, paths, signature, sortOrders, conditionsJson);
    }

    /**
     * Loads real metadata and records for the preview.
     *
     * Both calls are best effort. Describe failing means the preview keeps
     * guessing types from field names; no records means it keeps fabricating
     * rows. Neither should break the editor.
     */
    async loadPreview(object, paths, signature, sortOrders = [], conditionsJson = "[]") {
        this._isLoadingSample = true;
        try {
            const [metadata, records] = await Promise.all([
                getGridMetadata({ objectApiName: object, fieldPaths: paths }).catch(() => null),
                getPreviewRecords({
                    objectApiName: object,
                    fieldPaths: paths,
                    recordLimit: PREVIEW_ROW_COUNT,
                    sortOrders,
                    conditionsJson
                }).catch(() => [])
            ]);

            // The admin may have changed the object while this was in flight.
            if (signature !== this._sampleSignature) {
                return;
            }
            if (metadata?.columns?.length) {
                this._describeByPath = metadata.columns.reduce((map, column) => {
                    map[column.fieldPath] = column;
                    return map;
                }, {});
            }
            this._sampleRecords = Array.isArray(records) ? records : [];
        } finally {
            if (signature === this._sampleSignature) {
                this._isLoadingSample = false;
                this._hasLoadedSampleOnce = true;
            }
        }
    }

    /* ------------------------------------------------------------------ *
     * Relays — the editor remains the only writer
     * ------------------------------------------------------------------ */

    handlePropertyChange(event) {
        event.stopPropagation();
        this.notifyPropertyChange?.(event.detail);
    }

    handleColumnConfigChange(event) {
        event.stopPropagation();
        this.notifyColumnConfigChange?.(event.detail);
    }

    /** Escape, the close button and the backdrop are the platform's job now. */
    handleClose() {
        this.close();
    }

    /** Forwarded so the editor's validate() can reach controls in this subtree. */
    @api
    collectValidity(errorsByKey) {
        const found = [];
        this.template.querySelectorAll("c-fgrid_property-controls").forEach((controls) => {
            (controls.collectValidity(errorsByKey) || []).forEach((error) => found.push(error));
        });
        return found;
    }
}
