/**
 * Flow Grid — runtime screen component.
 *
 * Renders the record collection a Flow supplies, using real field metadata from
 * `FlowGridController.getGridMetadata` and the two JSON configuration properties
 * the property editor writes: `columnFields` (ordered paths) and `columnConfig`
 * (per-column attributes keyed by path).
 *
 * Column derivation is shared with the Grid Studio preview through
 * `c/fgrid_gridModel`, so what an admin previews is what runs.
 *
 * The row pipeline runs in a fixed order, which is what makes the counts read
 * correctly: source -> minus removed -> cap -> search -> filter -> sort -> page.
 * The cap (maxNumberOfRows) sits before search and filter on purpose: it is a
 * ceiling on what the grid will handle, not a ceiling on results.
 *
 * IMPLEMENTED: display, real labels and types, record links, selection and its
 * outputs, sorting, search, per-column filters, pagination, row actions (remove
 * and launch-a-flow), required validation, header and counts, row cap, the
 * user-defined-object JSON source, and inline editing — standard types plus
 * picklist, multi-select picklist and lookup cells via `c/fgrid_customDatatable`.
 *
 * Picklist options can be narrowed two ways, both fed by the same UI API payload:
 * by record type, globally or per row, and by a controlling field for a dependent
 * picklist. See `picklistContext`.
 */
import { LightningElement, api, wire } from "lwc";
import { FlowAttributeChangeEvent, FlowNavigationFinishEvent, FlowNavigationNextEvent } from "lightning/flowSupport";
import Toast from "lightning/toast";
import ToastContainer from "lightning/toastContainer";
import FgridFlowActionModal from "c/fgrid_flowActionModal";
import getGridMetadata from "@salesforce/apex/FlowGridController.getGridMetadata";
import runFlow from "@salesforce/apex/FlowGridController.runFlow";
import runFlowForRecords from "@salesforce/apex/FlowGridController.runFlowForRecords";
import getRecordsByIds from "@salesforce/apex/FlowGridController.getRecordsByIds";
import getRecordNames from "@salesforce/apex/FlowGridController.getRecordNames";
import getFlowVariables from "@salesforce/apex/FlowGridController.getFlowVariables";
import getFiscalYearInfo from "@salesforce/apex/FlowGridController.getFiscalYearInfo";
import USER_TIME_ZONE from "@salesforce/i18n/timeZone";
import USER_LOCALE from "@salesforce/i18n/locale";
import { loadStyle } from "lightning/platformResourceLoader";
import FGRID_FORMAT_STYLES from "@salesforce/resourceUrl/fgridFormatStyles";
import {
    MIN_COLUMN_WIDTH,
    buildColumns,
    buildRows,
    sortRows,
    searchRows,
    filterRows,
    paginate,
    withRowActionColumn,
    parseRowActions,
    parseHeaderActions,
    headerActionState,
    splitHeaderActions,
    headerActionIcon,
    parseFieldList,
    parseColumnConfig,
    joinMultiPicklist,
    filterKindFor,
    isFilterActive,
    describeFilter,
    FILTER_ACTION_NAME,
    BLANKS_FIRST_ACTION_NAME,
    PICKLIST_SELECTED_SUFFIX,
    MASTER_RECORD_TYPE_ID,
    ROW_ACTION_NAME,
    flowOutcomeMessage,
    visibleColumns,
    withGrouping,
    totalColumnsOf,
    syntheticRowFields,
    dataRowClassFields,
    groupSpecFor
} from "c/fgrid_gridModel";
import { DATE_GROUPINGS, groupRows, isSyntheticKey, layoutGroupedPage, parseCustomOrder } from "c/fgrid_grouping";
import { defaultFileName, exportFile } from "c/fgrid_export";
import FgridExportModal from "c/fgrid_exportModal";
import { linkTargetFor } from "c/fgrid_links";
import { colorSlotsFor, colorVarsFor } from "c/fgrid_formatRules";
import { MATCH_CASE_MESSAGE } from "c/fgrid_matchCaseIndicator";

/**
 * Rows rendered per batch in scroll mode, and the amount each `loadmore` adds.
 *
 * The records are already in memory — a Flow hands over the whole collection — so
 * this is a RENDERING window, not a fetch size. Growing the window is what keeps the
 * DOM small; there is nothing to load from the server.
 */
const SCROLL_BATCH_SIZE = 50;

/**
 * Stacking layer for the toast container.
 *
 * In an Experience Cloud LWR site a theme's sticky header was measured at 100001
 * and covered the toast, so it fired and was invisible. Bisected from the other
 * side: with the container at 10000, a header at 10000 lost and 10001 won.
 *
 * A high value is defensible HERE in a way it would not be for a popover. A toast
 * is the topmost layer by definition -- SLDS puts it above its own modals -- so
 * being outranked by page chrome is a failure, not politeness. That is the opposite
 * of the vendored kit's `z-index: 1000000` on a picker popover, which paints over
 * Flow Builder chrome that native dropdowns correctly sit within.
 *
 * The write always LANDS. What defeated it for the modal row action is that the
 * platform rewrites the same element's inline style back to 10000 while unmounting
 * `lightning-modal-base`, about 180ms after we set it.
 *
 * Traced with a MutationObserver on `lightning-overlay-container`'s shadow root,
 * following each mutation's `oldValue` for one `lightning-toast-container` -- id
 * stable throughout, so it is rewritten, never replaced:
 *
 *     ms 2459  was 10000    modal opens; we set 100002
 *     ms 2459  was 100002   platform rewrites to 10000
 *     ms 4500  was 10000    our toast() elevation sets 100002
 *     ms 4679  was 100002   platform rewrites to 10000, in the same batch as
 *                           `lightning-modal-base` being REMOVED
 *
 * Nothing rewrites it after teardown, which is what makes a late write stick. See
 * `elevateToastContainer` for why the retry is a window rather than a delay.
 *
 * Do NOT raise the number. It was never too low, and it was never landing on the
 * wrong object either -- both of those were wrong diagnoses. See STATUS.md.
 */
const TOAST_Z_INDEX = "100002";

/**
 * How long to keep re-asserting the toast container's z-index, and how often.
 *
 * A WINDOW rather than a delay, deliberately. The one measurement said 180ms, but
 * that is one machine on one render with whatever animation settings were in force,
 * and tuning a single `setTimeout` to it would repeat the mistake that produced
 * four failed fixes: fitting a number to one observation.
 *
 * Correctness here does not depend on the duration being right. It depends only on
 * the platform stopping eventually, which the trace shows it does at teardown --
 * so the last write wins. The `!==` guard makes every redundant pass free, and on
 * the autolaunched paths, where the first write already sticks, all of them are
 * redundant.
 *
 * A second is far longer than any teardown observed, and costs 20 property reads.
 */
const TOAST_ELEVATION_RETRY_MS = 50;
const TOAST_ELEVATION_WINDOW_MS = 1000;

/** Applied when no grid height is set AND rows load by scrolling, because
 *  infinite scrolling needs a scroll boundary to exist before `loadmore` will
 *  ever fire. Paginate needs no boundary, so it gets no default. */
const DEFAULT_TABLE_HEIGHT = "30rem";

/**
 * The clamp SLDS 2 applies, and the only one available.
 *
 * `slds-plus.css` hardcodes it — `.slds-line-clamp { -webkit-line-clamp: 3 }`, no
 * `var()` — so the count passed to `wrap-text-max-lines` cannot change the outcome.
 * Passing anything gets the class; the class is always three lines.
 *
 * A NUMBER, not the string "3". `lightning-datatable` validates this attribute and
 * logged `The attribute "wrapTextMaxLines" value passed in is incorrect.
 * "wrapTextMaxLines" value should be an integer > 0` on every load with a string,
 * which is easy to miss because the clamp still applied — the class does not depend
 * on the value surviving validation.
 */
const WRAPPED_LINE_CLAMP = 3;

/** `FlowVariableView.DataType` for a record variable, as Apex reports it. */
const SOBJECT_DATA_TYPE = "SObject";

export default class FgridFlowGrid extends LightningElement {
    /* ----- Injected by the flow runtime -----
     *
     * Declared because Flow sets them on every `lightning__FlowScreen` component
     * whether it asks for them or not, and an undeclared property logs
     * `[LWC warn]: Unknown public property "..."` on every page load. Four such
     * warnings were coming from this component and drowning real ones.
     *
     * `availableActions` is the one with a use: it lists the navigation the current
     * screen actually permits, so `NEXT` is absent on a flow's last screen. See
     * `navigateNextOnSave`.
     *
     * `navigateFlow` and `flowImplicit$dirtyProps` are deliberately NOT declared.
     * They are runtime plumbing rather than documented screen properties, and
     * publishing internal platform names as this component's API to silence a
     * dev-mode warning is the worse trade. Those two warnings remain by choice.
     */
    @api availableActions = [];
    @api screenHelpText;

    // ----- Data source -----
    @api objectApiName;
    @api keyField = "Id";
    @api isUserDefinedObject = false;
    /**
     * A user-defined grid's rows, as JSON. Treated like Records: a genuine change
     * -- compared by the rows, not the text -- discards unsaved edits and sends
     * Remaining Records again.
     */
    @api
    get recordsJson() {
        return this._recordsJson;
    }
    set recordsJson(value) {
        this._recordsJson = value;
        const signature = recordSignature(parseRecordJson(value), this.signatureFields);
        const changed = this._recordsJsonSignature !== null && this._recordsJsonSignature !== signature;
        this._recordsJsonSignature = signature;
        if (changed && this.isUserDefinedObject) {
            this.discardUnsavedEdits();
            this.resetVisibleRows();
            if (this._publishedOnLoad) {
                this.publishRemoval();
            }
            this.applyPreSelection();
        }
    }
    _recordsJson;
    _recordsJsonSignature = null;
    /* No accessor needed, unlike preSelectedRecords: this is not user-mutable, so
       there is no local selection for an incoming value to fight over. The getter
       below simply reads whatever the Flow currently supplies. */
    @api disabledRecords;
    @api disabledRecordsJson;

    // ----- Table display -----
    @api showHeader = false;
    @api tableLabel;
    @api tableIcon;
    @api showRecordCount = false;
    @api showSelectedCount = false;
    /**
     * IGNORED WHENEVER ANY COLUMN IS EDITABLE, and not by us.
     *
     * From the lightning-datatable documentation: "When there's an editable
     * column, `lightning-datatable` sets the `show-row-number-column` attribute to
     * true to show the row errors in the number column. You can't override this
     * setting." The row error icon lives in that column, so the datatable takes it
     * whether asked or not.
     *
     * The value is still passed through, because it decides the column for a
     * read-only grid. Grid Studio's preview is unaffected for exactly this reason:
     * it builds its columns with `forceReadOnly`.
     *
     * Turning it off on an editable grid therefore does nothing, which cost a long
     * investigation before the sentence above was found. Do not try to defeat it:
     * an explicit `false`, omitting the attribute, dropping `errors` and adding a
     * column of our own were all tried and all failed.
     */
    @api showRowNumbers = false;
    @api tableHeight;
    @api limitWrappedLines = false;
    @api showReadOnlyIcon = false;

    // ----- Selection -----
    @api selectionMode = "Multiple";
    /**
     * Commit each edit as the user leaves the cell, instead of on Save.
     *
     * The Cancel and Save buttons then never appear — not because they are hidden,
     * but because nothing is ever pending for them to act on. The bottom bar itself
     * stays available, which is where table-level errors surface.
     */
    @api autoSaveEdits = false;
    @api isRequired = false;
    @api minSelection;
    @api maxSelection;
    @api singleSelectControl = "Radio";

    // ----- Search, filter, sort -----
    @api showSearchBar = false;
    /* Inverted: Flow Builder drops a false Boolean, so the persistable state is
       "whole phrase" and word mode is the absence of it. See the meta.xml note. */
    @api searchWholePhrase = false;
    @api hideHeaderActions = false;
    @api matchCaseOnFilters = false;
    /** Search text the grid opens with, while the search bar shows. */
    @api startingSearch;
    /** Said when the collection is empty. Blank keeps "No records to display." */
    @api noRecordsMessage;
    /** Said when search or filters hide every row. Blank keeps the default. */
    @api noMatchesMessage;

    // ----- Row loading and paging -----
    /** Scroll | Paginate. Default resolved in `rowLoadingMode`, not here. */
    @api rowLoading;

    /** The column the rows are grouped by. Blank, or not one of the columns: no groups. */
    @api groupByField;
    /** How a date Group By column groups (c/fgrid_grouping DATE_GROUPINGS); Day when unset. */
    @api groupDatesBy;
    /** Every group starts collapsed. */
    @api groupsStartCollapsed = false;
    /** Ends each page with a Grand Total row. On unless the admin turns it off:
     *  unset reads as on, since LWC requires a Boolean @api to default false. */
    @api showGrandTotal;
    /** Ascending, Descending, or Custom (picklist columns, using groupCustomOrder). */
    @api groupOrder;
    /** A JSON array of picklist values: the groups shown under Custom, in order. */
    @api groupCustomOrder;
    /** The blank group's label; "-" when unset. */
    @api blankGroupLabel;
    /** Shows records with no Group By value, under the blank group. Unset reads as
     *  on; off leaves them out, as a filter would. */
    @api showBlankGroup;
    /** Shows each group's record count in its header. Unset reads as on. */
    @api showGroupCounts;
    /** Shows the chevron that collapses a group. Unset reads as on. */
    @api allowGroupCollapse;
    /** Adds a header for every picklist value, even ones with no records. */
    @api showEmptyGroups = false;
    /** Links a lookup group's header to its record. */
    @api linkGroupHeaders = false;
    /** Deprecated, superseded by rowLoading. Still declared because the contract
     *  cannot drop a property a flow references, but no longer read. */
    @api showPagination = false;
    @api recordsPerPage;
    /** Deprecated: the truncated navigation always shows page 1 and the last page,
     *  so explicit First/Last buttons are redundant. Kept only because the contract
     *  cannot drop a property a flow references. */
    @api showFirstLastButtons = false;
    /** Lets the user change page size at runtime. Off by default, so a screen sized
     *  around a fixed page size stays that way. */
    @api showRowsPerPage = false;
    @api maxNumberOfRows;

    // ----- Inline editing -----
    @api navigateNextOnSave = false;

    // ----- Row action -----
    /**
     * The actions, as a JSON list (see parseRowActions). Each carries its own
     * type, label, icon and name, and a Flow action its own flow, launch mode,
     * input variables and "saves its own changes". Icon and Button show the
     * first; Menu shows them all.
     */
    @api rowActions;
    /** Header actions on the ticked rows, as a JSON list set by the property editor. */
    @api
    get headerActions() {
        return this._headerActions;
    }
    set headerActions(value) {
        this._headerActions = value;
        this.loadHeaderVariables();
    }
    _headerActions;
    /** How many header actions show as buttons; the rest go in a menu. */
    @api headerActionsVisibleCount = 3;
    @api rowActionDisplay = "Icon";
    @api rowActionPosition = "Left";
    /** Where Icon and Menu, or Button and Menu, put the menu. Blank follows rowActionPosition. */
    @api rowActionMenuPosition;
    @api rowActionColor;
    @api rowActionButtonIconPosition = "Left";
    @api rowActionButtonVariant = "neutral";
    @api maxRemovedRows;

    // ----- Flow row action, shared by every Flow action -----
    @api rowActionFlowModalHeader = "Edit Record";
    @api rowActionFlowModalSize = "Medium";

    /**
     * Locks the row-action modal until its flow reaches an end.
     *
     * For a flow that collects input across several screens, where dismissing it
     * half way through discards everything typed so far.
     *
     * The trade is real and worth stating: with this on, the ONLY ways out are
     * the flow finishing or faulting. A flow with a screen that has no path
     * onward leaves the user stuck until they reload the page, so it belongs on
     * flows whose every branch reaches an end -- not as a default.
     */
    @api rowActionFlowPreventClose = false;

    /* ----- Outcome messages -----
     *
     * Fixed, in Salesforce's own wording (see `flowOutcomeMessage`), rather than
     * three admin properties. Every reason the grid authors itself reports as the
     * error wording; only the flow's own fault text still gets a detail line, on
     * the row, because that is the one message we cannot write better.
     *
     * Each message goes in the toast's `label`, and this is REQUIRED rather than
     * stylistic: on small screens and in the mobile app the toast drops its icon
     * and its `message`, keeping only `label`.
     */

    // ----- Links and formatting -----
    @api hideNameFieldLink = false;
    @api openLinkInSameTab = false;
    @api suppressCurrencyConversion = false;

    // ----- Picklist editing -----
    @api recordTypeId;

    /** "None", "Global" or "PerRow" — see picklistRecordTypeIds. */
    @api picklistRecordTypeMode = "None";

    /** Header icon for a dependent picklist column. */
    @api dependentPicklistIcon = "utility:hierarchy";
    @api hideNoneOption = false;

    @api flowRuntimeApiVersion;

    // ----- Outputs -----
    @api outputSelectedRecords = [];
    @api outputSelectedRecord;
    @api outputEditedRecords = [];
    @api outputRemovedRecords = [];
    @api outputRemainingRecords = [];
    @api outputActionedRecord;
    @api outputSelectedRecordsJson;
    @api outputEditedRecordsJson;
    /** Edited Records with only each record's Id, its key and the fields that changed. */
    @api outputEditedFields = [];
    @api outputEditedFieldsJson;
    @api outputRemovedRecordsJson;
    @api outputRemainingRecordsJson;
    @api outputActionedRecordIds;
    @api outputActionedRecordJson;
    /** Name of the action last clicked, so a Decision can tell a menu's items apart. */
    @api outputClickedActionName;

    @api selectedCount = 0;
    @api editedCount = 0;
    @api removedCount = 0;
    @api selectedRowKey;
    @api outputSelectedRecordIds = [];
    @api selectedRecordIdsForQuery;
    @api recordCount;
    @api sortedBy;
    @api sortDirection;

    /**
     * Returns a cached derived value, recomputing only when a dependency changes.
     *
     * Dependencies are compared by identity, which works because every mutable
     * piece of state here is replaced rather than mutated — `_filters`,
     * `_editsByKey`, `_removedKeys` and friends are all reassigned to new objects.
     * A dependency list that misses an input would serve a stale value, so each
     * call site lists them explicitly rather than relying on a coarser key.
     */
    memoized(name, deps, compute) {
        const cached = this._memo[name];
        if (cached && cached.deps.length === deps.length && cached.deps.every((dep, i) => dep === deps[i])) {
            return cached.value;
        }
        const value = compute();
        this._memo[name] = { deps, value };
        return value;
    }

    /* ------------------------------------------------------------------ *
     * Reactive inputs
     * ------------------------------------------------------------------ */

    _records = [];
    _publishedOnLoad = false;
    _columnPaths = [];
    _columnConfig = {};
    _selectedKeys = [];
    _metadata;
    _metadataError;
    _sortField;
    _sortDirection = "asc";

    /** Column the table draws its sort arrow on; see tableSortedBy. */
    _tableSortedBy = null;

    /** Fields whose sort puts blanks at the top, toggled from the header menu. */
    _blanksFirst = [];

    /** UI API payloads by record type id, filled by the fan-out children. */
    _picklistValues = {};
    _touched = false;
    // Null until someone searches or clears, so the Starting Search shows until then.
    _searchTerm = null;
    /** Per-column filter text, keyed by field path. */
    // Null until someone sets, removes or clears a filter, so the columns' starting
    // filters apply until then.
    _filters = null;
    _page = 1;

    /** Group keys whose chevron the user flipped from the Start Groups
     *  Collapsed state. Replaced, never mutated (see memoized). */
    _toggledGroups = new Set();
    /** The org's standard fiscal year, read only when a fiscal grouping is set. */
    _fiscalYear = null;
    _fiscalYearRequested = false;
    /** Keys of rows the user removed with the Remove row action. */
    _removedKeys = [];
    /**
     * The rows Undo can put back, in the order they were removed. Only the
     * Remove action's: a record a row action flow deleted is in _removedKeys
     * too, and is gone from Salesforce, so restoring it would offer a row
     * that no longer exists.
     */
    _undoableRemovedKeys = [];
    /** Rows taken out by each removal, newest last, so Undo puts back a whole batch. */
    _removalBatchSizes = [];
    /**
     * Unsaved edits of removed rows, by key, set aside so the Save bar never
     * holds an edit to a row that is not in the grid. Undo puts them back.
     */
    _parkedDrafts = {};
    _removalBlockedMessage = null;

    /** Field patches applied by the row-action flow, keyed by keyField. */
    _editsByKey = {};

    /**
     * Values confirmed to be in the database already, applied for display only.
     *
     * A row-action flow that does its own DML has already saved its change, so the
     * change is not pending and must not appear in Edited Records — otherwise the
     * calling flow saves it a second time. But the cell still has to SHOW it, and the
     * source collection the grid was handed is now stale. Hence a second overlay:
     * `_editsByKey` is what the calling flow should save, this is what the user sees.
     */
    _savedByKey = {};

    /** Keys of every row whose action has been clicked, in click order, deduped. */
    _actionedKeys = [];
    /** Records the flow returned whose key was not already in the grid. */
    _addedRecords = [];
    /** The record currently open in the row-action flow modal. */
    _flowRecord = null;
    _isRunningFlow = false;
    /**
     * A row action failed. Guards success reporting and drives the row error.
     *
     * A FLAG, not the message it used to be. Every reason the grid itself can give
     * -- no flow configured, the record is gone, the flow did not complete, it
     * returned a record with no key -- now reports as Salesforce's fixed error wording,
     * because all four were developer sentences shown to whoever is using the
     * table. They made a failure look worse without telling that person anything
     * they could act on.
     */
    _flowFailed = false;

    /**
     * The one error detail still worth showing, or null.
     *
     * Only the autolaunched path sets it, and only from the flow's OWN fault text
     * as Apex surfaces it. That is the single message the grid does not author and
     * cannot improve on -- it says what actually went wrong inside the flow. Every
     * message we write ourselves is now folded into the fixed error wording instead.
     */
    _flowErrorDetail = null;

    /**
     * How many records the action deleted rather than updated.
     *
     * Selects the deleted wording over the success wording, and
     * kept apart from `_flowFailed` deliberately. That flag covers four genuine
     * failures -- no flow configured, the flow did not run, it did not complete, it
     * returned a record with no key -- and puts the error wording on the
     * row as an error. None of that is true of a
     * record the action deleted on purpose: the action finished, and it did exactly
     * what it was asked to.
     *
     * Announced rather than passed over, because a row disappearing is easy to miss
     * -- especially for anyone who cannot see the row count change.
     */
    _flowDeletedCount = 0;
    /** The last record a flow deleted, for naming it in the message. */
    _lastDeletedRecord = null;
    /** The header action being run; null while a row action is. */
    _activeHeaderAction = null;
    /** A header action's flow is open or running, or a file is being exported. */
    _headerBusy = false;
    _flowVariables = [];
    /** The flow `_flowVariables` describes. See flowVariables. */
    _flowVariablesFor = null;
    /** Name of the action last clicked; until then, the first action. */
    _activeActionName = null;
    /** Interval handle for `keepToastContainerElevated`. Cleared on disconnect. */
    _toastElevationTimer = null;
    /** Content signature of the last incoming collection. Null until first set,
     *  so the initial assignment is not treated as a change. */
    _recordsSignature = null;
    _preSelectedRecords;
    _preSelectedRecordsJson;
    /** Pending inline edits the datatable is showing in its Cancel/Save bar. */
    _draftValues = [];
    /** Signature of the last applied preselection, so a user who deselects
     *  everything does not get it silently restored. */
    _preSelectionSignature = null;
    /** Field path whose filter editor is open, or null. */
    _filterEditorPath = null;
    /** Widths the user dragged, by columnKey. The columns array is rebuilt on every
     *  render, which resets the datatable's own width state, so they are re-applied
     *  from here or every re-render would snap the columns back. */
    _columnWidths = {};
    /** Page the grid last scrolled to the top for. */
    _scrolledForPage = 1;
    /** Rows rendered so far in scroll mode. Reset whenever the result set changes,
     *  or the grid would keep showing a window sized for the previous results. */
    _visibleCount = SCROLL_BATCH_SIZE;
    /** Page size the user picked at runtime, overriding the configured one. */
    _userRecordsPerPage = null;
    /**
     * Derived-value cache, keyed by dependency identity.
     *
     * LWC getters are not memoized, and this component's row pipeline is a deep
     * chain with many entry points: the template alone reads rows, hasRows,
     * isFilteredEmpty, showPaginationBar, pageSummary, isFirstPage, isLastPage and
     * headerCounts, and each one re-entered the chain from the top. With 300 records
     * that meant buildRows running about nine times per render and buildColumns more
     * than ten, each rebuilding describeByPath from scratch — several seconds before
     * the table would respond.
     *
     * Mutated in place rather than reassigned, so LWC does not treat filling the
     * cache during render as a state change and re-render because of it.
     */
    _memo = {};

    /* Reactive, so a preselection recomputed upstream reaches the grid. Both
       accessors funnel into applyPreSelection, which decides whether the value
       actually changed. */
    @api
    get preSelectedRecords() {
        return this._preSelectedRecords;
    }
    set preSelectedRecords(value) {
        this._preSelectedRecords = value;
        this.applyPreSelection();
    }

    @api
    get preSelectedRecordsJson() {
        return this._preSelectedRecordsJson;
    }
    set preSelectedRecordsJson(value) {
        this._preSelectedRecordsJson = value;
        this.applyPreSelection();
    }

    /**
     * Fields the change signature is computed over: the key, plus the columns.
     *
     * NOT every field on the record. A Get Records set to "automatically store all
     * fields" hands us everything the object has, and hashing all of it was
     * O(records x fields) with a sort per record — 2000 records of a 200-field object
     * meant 2000 sorts and 400,000 string concatenations, on EVERY re-render, because
     * Flow reassigns the collection each time an output is published.
     *
     * Narrowing to the used fields is also more correct. The signature exists to
     * decide whether the incoming data changed enough to discard unsaved edits, and a
     * field the grid never displays or edits is not a reason to throw a user's work
     * away.
     */
    get signatureFields() {
        const fields = new Set([this.keyField, ...(this._columnPaths || [])]);
        return [...fields].filter(Boolean).sort();
    }

    @api
    get records() {
        return this._records;
    }
    set records(value) {
        const next = Array.isArray(value) ? value : [];
        // Upstream data is authoritative: a genuine change to the incoming
        // collection discards unsaved inline edits and reapplies the
        // preselection. Compared by CONTENT, never by array identity — Flow
        // reassigns collection arrays on virtually every re-render, so keying off
        // identity would throw away a user's half-finished edit whenever anything
        // else on the screen moved.
        const signature = recordSignature(next, this.signatureFields);
        const changed = this._recordsSignature !== null && this._recordsSignature !== signature;
        this._recordsSignature = signature;
        this._records = next;
        if (changed) {
            this.discardUnsavedEdits();
            this.resetVisibleRows();
            if (this._publishedOnLoad) {
                this.publishRemoval();
            }
        }
        this.applyPreSelection();
    }

    /** Ordered field paths. Also the reactive key for the Apex describe call. */
    @api
    get columnFields() {
        return this._columnFieldsRaw;
    }
    set columnFields(value) {
        this._columnFieldsRaw = value;
        this._columnPaths = parseFieldList(value);
    }

    @api
    get columnConfig() {
        return this._columnConfigRaw;
    }
    set columnConfig(value) {
        this._columnConfigRaw = value;
        this._columnConfig = parseColumnConfig(value);
    }

    /**
     * Variables the configured row-action flow actually declares.
     *
     * The mapping properties carry platform defaults of `record` and `recordId`
     * that cannot be removed — an immutable flow version references them, and
     * Salesforce refuses to drop a default that is in use. So rather than trust
     * the configured names, the runtime checks them against the flow and sends
     * only variables that exist. A flow declaring neither used to be handed both
     * and fail with "the input variable doesn't exist in the active version".
     *
     * This also covers a variable being edited out of a flow after the row action
     * was configured.
     */
    @wire(getFlowVariables, { flowApiName: "$rowFlowApiName" })
    wiredFlowVariables({ data }) {
        this._flowVariables = data || [];
        this._flowVariablesFor = this.rowFlowApiName;
    }

    /**
     * The row action's flow, for the wire above. Header actions never steer it:
     * they look their variables up themselves, so switching between the two
     * cannot file one flow's list under the other.
     */
    get rowFlowApiName() {
        const items = this.rowActionItems;
        const action = items.find((item) => item.name === this._activeActionName) || items[0];
        return action?.flowApiName || null;
    }

    /** Each header flow's declared variables, by flow API name, once looked up. */
    _headerVariables = {};

    /** Looks up the variables of every header flow not looked up yet. */
    loadHeaderVariables() {
        parseHeaderActions(this._headerActions)
            .filter((action) => action.type === "Flow" && action.flowApiName)
            .forEach((action) => this.headerVariablesFor(action.flowApiName));
    }

    /** One header flow's declared variables; [] when the lookup fails or gives nothing. */
    async headerVariablesFor(flowApiName) {
        if (this._headerVariables[flowApiName]) {
            return this._headerVariables[flowApiName];
        }
        let list = [];
        try {
            list = (await getFlowVariables({ flowApiName })) || [];
        } catch {
            list = [];
        }
        this._headerVariables = { ...this._headerVariables, [flowApiName]: list };
        return list;
    }

    /* ----- the action being run -----
     *
     * These stand in for what used to be one property per setting, so the launch
     * code below reads the same whichever action was clicked. */

    get rowActionItems() {
        return this.memoized("rowActionItems", [this.rowActions], () => parseRowActions(this.rowActions));
    }

    get activeRowAction() {
        if (this._activeHeaderAction) {
            return this._activeHeaderAction;
        }
        const items = this.rowActionItems;
        return items.find((item) => item.name === this._activeActionName) || items[0] || null;
    }

    get rowActionType() {
        return this.activeRowAction?.type || "None";
    }

    get rowActionFlowApiName() {
        return this.activeRowAction?.flowApiName || null;
    }

    get rowActionFlowLaunchMode() {
        return this.activeRowAction?.flowLaunchMode || null;
    }

    get rowActionFlowRecordVariable() {
        return this.activeRowAction?.flowRecordVariable || null;
    }

    get rowActionFlowIdVariable() {
        return this.activeRowAction?.flowIdVariable || null;
    }

    /** The launched flow does its own DML, so its changes are not pending. */
    get rowActionFlowSavesChanges() {
        return Boolean(this.activeRowAction?.flowSavesChanges);
    }

    /**
     * The variables of the flow about to run, or none while they are loading.
     *
     * With a menu of several flows, clicking a second one starts a new lookup,
     * and until it answers `_flowVariables` still describes the first. Checked
     * against that list, the second flow's inputs would be dropped as undeclared;
     * treated as not loaded yet, they are sent as configured.
     */
    get flowVariables() {
        if (this._activeHeaderAction) {
            return this._headerVariables[this.rowActionFlowApiName] || [];
        }
        return this._flowVariablesFor === this.rowActionFlowApiName ? this._flowVariables : [];
    }

    /**
     * The object to describe, or undefined to describe nothing.
     *
     * A user-defined object has no SObject behind it, but it CAN carry an
     * objectApiName: Flow Builder refuses to save a screen whose generic type is
     * unmapped, so the editor maps T to a placeholder purely to satisfy it. Left
     * unguarded, the wire would then ask Apex to describe that placeholder using
     * the JSON's own keys and fail on fields it has never heard of.
     *
     * Undefined rather than null: an undefined reactive parameter stops an Apex
     * wire provisioning at all, which is the same mechanism that keeps it quiet
     * before an object has been chosen.
     */
    get describeObjectApiName() {
        return this.isUserDefinedObject ? undefined : this.objectApiName;
    }

    /**
     * Real field metadata. Cacheable, so repeated interviews on the same object
     * and columns cost one server call.
     */
    @wire(getGridMetadata, { objectApiName: "$describeObjectApiName", fieldPaths: "$_columnPaths" })
    wiredMetadata({ data, error }) {
        if (data) {
            this._metadata = data;
            this._metadataError = undefined;
        } else if (error) {
            this._metadata = undefined;
            this._metadataError = reduceError(error);
        }
    }

    /* ------------------------------------------------------------------ *
     * Derived state
     * ------------------------------------------------------------------ */

    /** Describe keyed by field path, for buildColumns. */
    get describeByPath() {
        return this.memoized("describeByPath", [this._metadata], () => {
            const columns = this._metadata?.columns;
            if (!columns) {
                return null;
            }
            return columns.reduce((map, column) => {
                map[column.fieldPath] = column;
                return map;
            }, {});
        });
    }

    /**
     * The records to display, from whichever source is configured.
     *
     * In user-defined mode the Flow supplies serialized JSON instead of a record
     * collection, so there is no SObject and no describe; column types come from
     * columnConfig or the name-based guess.
     */
    get sourceRecords() {
        if (!this.isUserDefinedObject) {
            return this._records;
        }
        // Memoized because this parses JSON, and an unmemoized parse per read was
        // multiplied by every entry into the row pipeline.
        return this.memoized("sourceRecords", [this.recordsJson], () => parseRecordJson(this.recordsJson));
    }

    /**
     * The grid's live working collection.
     *
     * This is what replaces the "Reactive Record Collection" helper the previous
     * component needed: the grid seeds from its input and then owns the current
     * state itself, applying flow edits, upserted additions, and removals.
     */
    /**
     * Every record the grid knows about, edits applied, including removed ones.
     *
     * Removed rows stay reachable here so an actioned row can still be reported
     * after it has been taken out of the grid.
     */
    get allKnownRecords() {
        return this.memoized(
            "allKnownRecords",
            [this.sourceRecords, this._addedRecords, this._editsByKey, this._savedByKey, this.keyField],
            () => {
                const all = this._addedRecords.length
                    ? [...this.sourceRecords, ...this._addedRecords]
                    : this.sourceRecords;
                return all.map((record) => {
                    const key = record?.[this.keyField];
                    // Saved first, then pending: a later inline edit of the same
                    // field must win over what the database happens to hold.
                    const saved = this._savedByKey[key];
                    const patch = this._editsByKey[key];
                    if (!saved && !patch) {
                        return record;
                    }
                    return { ...record, ...(saved || {}), ...(patch || {}) };
                });
            }
        );
    }

    get remainingRecords() {
        if (!this._removedKeys.length) {
            return this.allKnownRecords;
        }
        return this.memoized("remainingRecords", [this.allKnownRecords, this._removedKeys, this.keyField], () => {
            const removed = new Set(this._removedKeys);
            return this.allKnownRecords.filter((record) => !removed.has(record?.[this.keyField]));
        });
    }

    /**
     * Records whose values a row action actually changed.
     *
     * `_editsByKey` only holds fields that genuinely differed, so a flow that
     * hands back an untouched record does not appear here. The difference between
     * this and `actionedRecords` is exactly "touched" versus "changed".
     */
    get editedRecords() {
        const keys = new Set(Object.keys(this._editsByKey));
        if (!keys.size) {
            return [];
        }
        // A row the user has since REMOVED is not reported as edited, matching the
        // component this replaces. Otherwise a row edited and then removed appears in
        // both outputEditedRecords and outputRemovedRecords, and a flow told to update
        // it and delete it has been given contradictory instructions.
        const removed = new Set(this._removedKeys.map((key) => String(key)));
        return this.allKnownRecords.filter((record) => {
            const key = String(record?.[this.keyField]);
            return keys.has(key) && !removed.has(key);
        });
    }

    get columns() {
        // Every scalar that feeds buildColumns or withRowActionColumn is listed, so a
        // configuration change still rebuilds. Missing one here would show stale
        // columns after an edit in the property panel.
        return this.memoized(
            "columns",
            [
                this._columnPaths,
                this._columnConfig,
                this.describeByPath,
                this._columnWidths,
                this.hideHeaderActions,
                this.isNameFieldLinked,
                this.isUserDefinedObject,
                this.openLinkInSameTab,
                this.allowGroupCollapse,
                this.isNoneAllowed,
                this.showReadOnlyIcon,
                this.rowActionItems,
                this.rowActionDisplay,
                this.rowActionPosition,
                this.rowActionMenuPosition,
                this.rowActionColor,
                this.rowActionButtonIconPosition,
                this.rowActionButtonVariant,
                this._blanksFirst,
                this.groupByField
            ],
            () => this.buildGridColumns()
        );
    }

    /* ----- picklist narrowing ----- */

    /**
     * Record type ids to fetch picklist values for.
     *
     * Global is one id. Per row is however many distinct ids the collection holds,
     * read off the RECORDS rather than the rows — `RecordTypeId` is rarely a displayed
     * column, and a Get Records set to store all fields already carries it.
     *
     * Even with filtering off, one fetch happens when any column is a dependent
     * picklist: `validFor` lives in the same payload, so narrowing by a controlling
     * field needs it whether or not record types are involved. The master id is used
     * for that, which is what an object without record types has anyway.
     */
    get picklistRecordTypeIds() {
        if (!this.objectApiName || !this.hasPicklistColumns) {
            return [];
        }
        if (this.picklistRecordTypeMode === "Global") {
            return this.recordTypeId ? [this.recordTypeId] : [MASTER_RECORD_TYPE_ID];
        }
        if (this.picklistRecordTypeMode === "PerRow") {
            const ids = new Set();
            this.sourceRecords.forEach((record) => {
                ids.add(record?.RecordTypeId || MASTER_RECORD_TYPE_ID);
            });
            return [...ids];
        }
        return this.hasDependentPicklistColumns ? [MASTER_RECORD_TYPE_ID] : [];
    }

    /** The ids above, as keyed rows a template can iterate. */
    get picklistRecordTypes() {
        return this.picklistRecordTypeIds.map((id) => ({ key: id, recordTypeId: id }));
    }

    get hasPicklistColumns() {
        return Object.values(this.describeByPath || {}).some((describe) => describe?.picklistOptions?.length);
    }

    get hasDependentPicklistColumns() {
        return Object.values(this.describeByPath || {}).some((describe) => describe?.controllerField);
    }

    /** True when options can differ row to row, which moves them to a row field. */
    get hasPerRowPicklists() {
        return this.picklistRecordTypeMode === "PerRow" || this.hasDependentPicklistColumns;
    }

    /**
     * What `buildRows` needs to resolve one cell's options: which record type a record
     * belongs to, and the payload for it.
     */
    get picklistContext() {
        if (!this.hasPerRowPicklists && this.picklistRecordTypeMode !== "Global") {
            return null;
        }
        const values = this._picklistValues;
        const perRow = this.picklistRecordTypeMode === "PerRow";
        const fixed =
            this.picklistRecordTypeMode === "Global"
                ? this.recordTypeId || MASTER_RECORD_TYPE_ID
                : MASTER_RECORD_TYPE_ID;
        const drafts = this.draftFieldValues;
        return {
            recordTypeFor: (record) => (perRow ? record?.RecordTypeId || MASTER_RECORD_TYPE_ID : fixed),
            valuesFor: (recordTypeId, field) => values[recordTypeId]?.[field] || null,
            // An unsaved change to the controlling field wins over the stored value,
            // so the dependent picklist narrows as soon as it is chosen.
            controllingValueFor: (record, field) => {
                const pending = drafts?.[String(record?.[this.keyField])];
                return pending && field in pending ? pending[field] : undefined;
            }
        };
    }

    /**
     * Maps each column's `columnKey` back to its field name.
     *
     * Drafts are keyed by columnKey, NOT fieldName. Columns carry a columnKey so a
     * dragged width survives a rebuild, and the datatable then reports edits under it —
     * an edit to `Date_Test__c` arrived as `Date_Test__c__3` and was once written to
     * the record verbatim, leaving the real field untouched while a phantom one held
     * the edit. Every draft path goes through this.
     */
    get fieldByColumnKey() {
        return new Map(
            this.columns.filter((column) => column.columnKey).map((column) => [column.columnKey, column.fieldName])
        );
    }

    /**
     * Pending draft values by row key, resolved to real field names.
     *
     * A dependent picklist has to narrow the moment its controlling field changes,
     * before anything is saved — that is how a record page behaves. Committed edits
     * already reach `buildRows` through `allKnownRecords`, but a draft sitting in the
     * Cancel/Save bar does not, so it is read from here.
     *
     * Drafts arrive keyed by columnKey, not fieldName, so they need the same
     * translation `normalizeDraft` does.
     */
    get draftFieldValues() {
        if (!this._draftValues.length) {
            return null;
        }
        const fieldByColumnKey = this.fieldByColumnKey;
        const byKey = {};
        this._draftValues.forEach((draft) => {
            const rowKey = draft?.[this.keyField];
            if (rowKey === null || rowKey === undefined) {
                return;
            }
            const values = {};
            Object.keys(draft).forEach((key) => {
                if (key === this.keyField) {
                    return;
                }
                values[fieldByColumnKey.get(key) || key] = draft[key];
            });
            byKey[String(rowKey)] = values;
        });
        return byKey;
    }

    /** Collects one record type's payload from a fan-out child. */
    handlePicklistValues(event) {
        const { recordTypeId, picklistFieldValues } = event.detail;
        if (!recordTypeId || !picklistFieldValues) {
            return;
        }
        // Replaced rather than mutated, so the rows memo sees a new dependency and
        // rebuilds once the values arrive.
        this._picklistValues = { ...this._picklistValues, [recordTypeId]: picklistFieldValues };
    }

    buildGridColumns() {
        const built = buildColumns(this._columnPaths, this._columnConfig, {
            hideHeaderActions: this.hideHeaderActions,
            keyField: this.keyField,
            describeByPath: this.describeByPath,
            // A user-defined object has no record id, so there is nothing to
            // link to.
            linkNameField: this.isNameFieldLinked && !this.isUserDefinedObject,
            openLinksInSameTab: this.openLinkInSameTab,
            allowNone: this.isNoneAllowed,
            // Only the runtime offers filtering. The Studio preview shows layout and
            // cannot filter, so a header action there would do nothing.
            filterActions: true,
            readOnlyIcon: Boolean(this.showReadOnlyIcon),
            blanksFirstFields: this._blanksFirst,
            perRowPicklists: this.hasPerRowPicklists,
            dependentPicklistIcon: this.dependentPicklistIcon,
            userTimeZone: this._metadata?.userTimeZone
        });
        // A field the running user cannot read is left out entirely, with no
        // message: Get Records does the same with it, and a column that is not
        // there cannot be searched, filtered or edited. Chris, 2026-12-27.
        const columns = built.filter((column) => !column.fgridInaccessible);

        // Re-apply anything the user dragged. Rebuilding `columns` on every render
        // resets the datatable's internal width state, so without this a resize was
        // lost the moment anything else changed — paging, sorting, a filter.
        const dragged = this._columnWidths;
        if (Object.keys(dragged).length) {
            columns.forEach((column) => {
                const width = dragged[column.columnKey];
                if (width) {
                    // initialWidth, not fixedWidth: a column the user has already
                    // dragged must stay draggable.
                    column.initialWidth = width;
                    delete column.fixedWidth;
                }
            });
        }

        const withActions = withRowActionColumn(columns, {
            actions: this.rowActionItems,
            display: this.rowActionDisplay,
            position: this.rowActionPosition,
            menuPosition: this.rowActionMenuPosition,
            color: this.rowActionColor,
            buttonIconPosition: this.rowActionButtonIconPosition,
            buttonVariant: this.rowActionButtonVariant
        });
        const grouped = withGrouping(withActions, this._columnConfig, {
            active: this.wantsGrouping(columns),
            collapsible: this.allowGroupCollapse !== false,
            linkTarget: linkTargetFor(this.openLinkInSameTab)
        });
        // The group column is added after the dragged widths above, so its own
        // width is put back here.
        const groupWidth = dragged.fgridGroup;
        return groupWidth
            ? grouped.map((column) => {
                  return column.columnKey === "fgridGroup" ? { ...column, initialWidth: groupWidth } : column;
              })
            : grouped;
    }

    /** Whether the columns call for the group column: a usable Group By
     *  column, or a total on a number column. */
    wantsGrouping(columns) {
        const groupColumn = columns.find((column) => column.fgridField === this.groupByField);
        if (this.groupByField && groupSpecFor(groupColumn)) {
            return true;
        }
        return columns.some(
            (column) =>
                this._columnConfig?.[column.fgridField]?.total &&
                ["currency", "number", "fgridPercent"].includes(column.type)
        );
    }

    /**
     * The columns the datatable draws: `columns` less the Hidden ones.
     *
     * Memoized on `columns`, so the datatable is handed a new array only when
     * the columns really changed; a fresh one each render would reset its
     * widths. Rows and search keep using `columns`, which is how a Hidden
     * column is still searched.
     */
    get tableColumns() {
        return this.memoized("tableColumns", [this.columns], () => visibleColumns(this.columns));
    }

    /** Every row available after removals and the display cap. */
    get cappedRows() {
        return this.memoized(
            "cappedRows",
            [
                this.remainingRecords,
                this.columns,
                this.keyField,
                this.maxNumberOfRows,
                // Rows carry per-row option lists once picklists are narrowed, so the
                // arriving payloads have to invalidate them.
                this._picklistValues,
                // Names the grid looked up for lookup columns.
                this._lookupNames,
                // And so does an unsaved change to a controlling field — but only
                // where a dependent picklist exists to care. Otherwise every draft
                // would rebuild every row for nothing.
                this.hasDependentPicklistColumns ? this._draftValues : null
            ],
            () => {
                const rows = buildRows(
                    this.remainingRecords,
                    this.columns,
                    this.keyField,
                    this.picklistContext,
                    this._lookupNames
                );
                const cap = Number(this.maxNumberOfRows);
                return Number.isFinite(cap) && cap > 0 ? rows.slice(0, cap) : rows;
            }
        );
    }

    /** Rows surviving search and per-column filters, then sorted. */
    get matchedRows() {
        return this.memoized(
            "matchedRows",
            [
                this.cappedRows,
                this.columns,
                this.searchTerm,
                this.activeFilters,
                this._sortField,
                this._sortDirection,
                this.matchCaseOnFilters,
                this.isSearchByWord,
                this._blanksFirst
            ],
            () => {
                const columns = this.columns;
                let rows = searchRows(
                    this.cappedRows,
                    columns,
                    this.searchTerm,
                    this.matchCaseOnFilters,
                    this.isSearchByWord
                );
                rows = filterRows(rows, this.activeFilters, this.matchCaseOnFilters);
                return this.inSortOrder(rows);
            }
        );
    }

    /** The rows in the grid's current sort order. */
    inSortOrder(rows) {
        return this._sortField
            ? sortRows(rows, this._sortField, this._sortDirection, this._blanksFirst.includes(this._sortField))
            : rows;
    }

    /** How the Group By column groups, or null when nothing is grouped. */
    get groupSpec() {
        return this.memoized(
            "groupSpec",
            [this.columns, this.groupByField, this.groupDatesBy, this._fiscalYear],
            () => {
                if (!this.groupByField) {
                    return null;
                }
                const column = this.columns.find((candidate) => candidate.fgridField === this.groupByField);
                // A fiscal grouping the org can't support (custom fiscal years), or
                // whose settings haven't arrived yet, groups by day instead.
                const fiscal = DATE_GROUPINGS.find((option) => option.value === this.groupDatesBy)?.fiscal;
                return groupSpecFor(column, fiscal && !this._fiscalYear ? "Day" : this.groupDatesBy);
            }
        );
    }

    /** The columns carrying a total, for the header and grand-total rows. */
    get totalColumns() {
        return this.memoized("totalColumns", [this.columns], () => totalColumnsOf(this.columns));
    }

    /** True when rows are grouped or totalled, which brings in header and total rows. */
    get isGrouped() {
        return Boolean(this.groupSpec) || this.totalColumns.length > 0;
    }

    /** The matched rows split into groups, in group order. */
    get groups() {
        return this.memoized(
            "groups",
            [
                this.matchedRows,
                this.groupSpec,
                this._metadata,
                this._fiscalYear,
                this.groupOrder,
                this.groupCustomOrder,
                this.blankGroupLabel,
                this.showBlankGroup,
                this.showEmptyGroups
            ],
            () => this.groupsOf(this.matchedRows)
        );
    }

    /** Rows split into groups by the grid's settings, or null when nothing is grouped. */
    groupsOf(rows) {
        if (!this.groupSpec) {
            return null;
        }
        return groupRows(rows, this.groupSpec, {
            timeZone: this.userTimeZone,
            locale: USER_LOCALE,
            fiscal: this._fiscalYear,
            order: this.groupOrder,
            customOrder: parseCustomOrder(this.groupCustomOrder),
            blankLabel: this.blankGroupLabel,
            hideBlank: this.showBlankGroup === false,
            includeEmpty: Boolean(this.showEmptyGroups)
        });
    }

    get userTimeZone() {
        return this._metadata?.userTimeZone || USER_TIME_ZONE;
    }

    /** Keys of the collapsed groups. */
    /** The groups drawn collapsed: each one starts as Start Groups Collapsed
     *  says, and a chevron click flips it. Kept as flips, not as a fixed set,
     *  so a group a search hid, or a group an edit creates, still starts the
     *  way the setting says. */
    get collapsedGroups() {
        return this.memoized(
            "collapsedGroups",
            [this._toggledGroups, this.groupsStartCollapsed, this.groups, this.allowGroupCollapse],
            () =>
                new Set(
                    (this.allowGroupCollapse === false ? [] : this.groups || [])
                        .map((group) => group.key)
                        .filter((key) => Boolean(this.groupsStartCollapsed) !== this._toggledGroups.has(key))
                )
        );
    }

    /** A chevron click: collapse or expand that group. */
    handleGroupToggle(event) {
        const key = event.detail?.groupKey;
        const next = new Set(this._toggledGroups);
        if (next.has(key)) {
            next.delete(key);
        } else {
            next.add(key);
        }
        this._toggledGroups = next;
        // Opening or closing a group reflows the pages after it; follow the
        // group so it doesn't move off the page the user is looking at.
        if (this.isPaginated) {
            this._page = this.pageOfGroup(key);
        }
    }

    /** Reads the fiscal year once, and only when a fiscal grouping needs it. */
    loadFiscalYear() {
        const fiscal = DATE_GROUPINGS.find((option) => option.value === this.groupDatesBy)?.fiscal;
        if (!fiscal || this._fiscalYearRequested) {
            return;
        }
        this._fiscalYearRequested = true;
        getFiscalYearInfo()
            .then((info) => {
                this._fiscalYear = info || null;
            })
            .catch(() => {
                this._fiscalYear = null;
            });
    }

    /**
     * Scroll or Paginate, defaulting to Scroll.
     *
     * The default lives here rather than in the contract, following the rule in §4:
     * a declared default is re-asserted by Flow Builder and cannot be changed later.
     *
     * There is no third "render everything" mode. The standard datatable has no such
     * behavior, and it was the previous default — which is what made a 300-record
     * grid render 300 rows of DOM before anyone could touch it.
     */
    get rowLoadingMode() {
        return this.rowLoading === "Paginate" ? "Paginate" : "Scroll";
    }

    get isPaginated() {
        return this.rowLoadingMode === "Paginate";
    }

    get isScrolling() {
        return this.rowLoadingMode === "Scroll";
    }

    /**
     * Whether the datatable should keep asking for more rows.
     *
     * Turned off once the window covers everything, so the datatable stops firing
     * `loadmore` at the bottom of a fully rendered list.
     */
    get enableInfiniteLoading() {
        return this.isScrolling && this._visibleCount < this.pagedRecordCount;
    }

    /**
     * Page size in force: the user's runtime choice if they made one, otherwise the
     * configured value.
     */
    get effectiveRecordsPerPage() {
        return this._userRecordsPerPage || this.recordsPerPage;
    }

    /** Page state for the current result set. */
    get pageState() {
        return this.memoized(
            "pageState",
            [
                this.matchedRows,
                this.rowLoadingMode,
                this._page,
                this.effectiveRecordsPerPage,
                this._visibleCount,
                this.isGrouped,
                this.groups,
                this.collapsedGroups,
                this.columns,
                this.showGrandTotal,
                this.showGroupCounts,
                this.linkGroupHeaders
            ],
            () => this.computePageState()
        );
    }

    computePageState() {
        if (this.isGrouped) {
            return this.computeGroupedPageState();
        }
        if (this.isPaginated) {
            return paginate(this.matchedRows, this._page, this.effectiveRecordsPerPage);
        }
        // Scroll mode: a window over the matched rows, grown by `loadmore`. The page
        // fields are filled in so every consumer of pageState keeps working, but
        // there is only ever one "page".
        const matched = this.matchedRows;
        const rows = matched.length > this._visibleCount ? matched.slice(0, this._visibleCount) : matched;
        return {
            rows,
            page: 1,
            totalPages: 1,
            totalRows: matched.length,
            firstRow: rows.length ? 1 : 0,
            lastRow: rows.length,
            isFirstPage: true,
            isLastPage: true
        };
    }

    /**
     * A page of grouped or totalled rows. Records Per Page and the scroll
     * window both count records; header and total rows ride along on top.
     */
    computeGroupedPageState() {
        const state = this.layoutGroupedRows(this.isPaginated ? this._page : 1);
        // Every group collapsed: no record takes a slot, but every matched record
        // is on screen in a collapsed group, so the counts say so rather than
        // "No rows" (Chris). pagedRecordCount stays 0 for loading.
        const matched = state.recordCount;
        state.allCollapsed = Boolean(this.groups?.length) && !state.pagedRecordCount && matched > 0;
        if (state.allCollapsed) {
            state.totalRows = matched;
            state.firstRow = 1;
            state.lastRow = matched;
        }
        // A fixed column color moved to a row field so header rows could look
        // different; record rows carry it back.
        const dataFields = dataRowClassFields(this.columns);
        if (Object.keys(dataFields).length) {
            state.rows = state.rows.map((row) => {
                return isSyntheticKey(row?.[this.keyField]) ? row : { ...row, ...dataFields };
            });
        }
        if (this.isScrolling) {
            // One "page" in scroll mode, as the ungrouped path reports it.
            state.page = 1;
            state.totalPages = 1;
            state.isFirstPage = true;
            state.isLastPage = true;
        }
        return state;
    }

    /** One page of the grouped layout, before record rows get their class fields. */
    layoutGroupedRows(page) {
        return layoutGroupedPage(this.groups, this.matchedRows, {
            ...this.groupLayoutOptions,
            collapsed: this.collapsedGroups,
            page,
            perPage: this.isPaginated ? this.effectiveRecordsPerPage : this._visibleCount
        });
    }

    /** What the header and total rows hold, the same on screen and in an export. */
    get groupLayoutOptions() {
        return {
            keyField: this.keyField,
            totalColumns: this.totalColumns,
            showGrandTotal: this.showGrandTotal !== false,
            showCounts: this.showGroupCounts !== false,
            groupUrls: Boolean(this.linkGroupHeaders) && this.groupSpec?.kind === "lookup",
            syntheticFields: syntheticRowFields(this.columns)
        };
    }

    /** The first page that shows the group's header row. */
    pageOfGroup(key) {
        const { totalPages } = this.layoutGroupedRows(1);
        for (let page = 1; page <= totalPages; page++) {
            const { rows } = this.layoutGroupedRows(page);
            if (rows.some((row) => row.fgridRowKind === "group" && row.fgridGroupKey === key)) {
                return page;
            }
        }
        return 1;
    }

    /** Records the pages and the scroll window are cut from: every matched row,
     *  less a collapsed group's. */
    get pagedRecordCount() {
        return this.pageState.pagedRecordCount ?? this.matchedRows.length;
    }

    /** The rows actually handed to the datatable. */
    get rows() {
        return this.pageState.rows;
    }

    /**
     * Where the datatable starts counting its row numbers.
     *
     * Without it the numbers RESTART AT 1 on every page: the datatable numbers the
     * rows it was handed, and in Paginate mode it is handed one page at a time. So
     * page two of ten-per-page showed rows 11-20 numbered 1-10, which is worse than
     * no numbers at all -- two different records both labeled "1".
     *
     * `firstRow` is the 1-based position of the page's first row, and the offset is
     * what precedes it. Scroll mode reports `firstRow: 1`, so this is 0 there and
     * the window's numbering already runs from the top.
     */
    get rowNumberOffset() {
        if (this.pageState.renderedOffset !== undefined) {
            // Grouped: header rows take numbers too, so count every row drawn before.
            return this.pageState.renderedOffset;
        }
        const firstRow = this.pageState.firstRow;
        return firstRow > 0 ? firstRow - 1 : 0;
    }

    /** True when there are records to show. A grouped grid counts records, not
     *  drawn rows: empty headers (Show Groups With No Records) alone give way to the empty
     *  state (Chris, 2026-12-28). */
    get hasRows() {
        return this.isGrouped ? this.pageState.recordCount > 0 : this.rows.length > 0;
    }

    /** True when rows exist but search or filters hid them all. */
    get isFilteredEmpty() {
        return !this.hasRows && this.cappedRows.length > 0;
    }

    /** The Aa sits in the empty search box, so it goes once something is typed. */
    get showMatchCaseBadge() {
        return this.matchCaseOnFilters && !this.searchTerm;
    }

    get noMatchesText() {
        return this.noMatchesMessage?.trim() || "No records match your search or filters.";
    }

    get noRecordsText() {
        return this.noRecordsMessage?.trim() || "No records to display.";
    }

    /** Said under "No records match" while Match Case on Filters is on. */
    get matchCaseMessage() {
        return MATCH_CASE_MESSAGE;
    }

    get hasColumns() {
        return this._columnPaths.length > 0;
    }

    get hasError() {
        return Boolean(this._metadataError);
    }

    get errorMessage() {
        return this._metadataError;
    }

    /* True-defaulting booleans: undefined means the admin never touched it. */

    get isNameFieldLinked() {
        return !this.hideNameFieldLink;
    }

    /** Default ON: matching each word separately is what finds a name split across
     *  First Name and Last Name, which is the common case. */
    get isSearchByWord() {
        return !this.searchWholePhrase;
    }

    get isNoneAllowed() {
        return !this.hideNoneOption;
    }

    /* ----- selection ----- */

    get isSelectable() {
        return this.selectionMode !== "None";
    }

    get hideCheckboxColumn() {
        return !this.isSelectable;
    }

    get maxRowSelection() {
        if (this.selectionMode === "Single") {
            return 1;
        }
        const limit = Number(this.maxSelection);
        return Number.isFinite(limit) && limit > 0 ? limit : undefined;
    }

    /**
     * Radio unless the admin asked for a checkbox.
     *
     * The distinction is whether a single selection can be undone: a radio cannot be
     * cleared once chosen, a checkbox can be unticked. This is the platform's own
     * mechanism for it, and the reason no Clear Selection button is needed.
     */
    /** Shared with the Studio preview, so the preview cannot flatter the runtime. */
    get minColumnWidth() {
        return MIN_COLUMN_WIDTH;
    }

    get singleRowSelectionMode() {
        return this.selectionMode === "Single" && this.singleSelectControl === "Checkbox" ? "checkbox" : undefined;
    }

    /** Fewest rows that must be selected, or 0 when nothing is required. */
    get requiredSelectionCount() {
        // View only has no selection column, so nothing can be required. The stored
        // values survive a mode change — Flow keeps a property it was given, and the
        // editor only stops SHOWING min/max and Require — so a grid switched from
        // Multiple to View only was still demanding rows the user had no way to pick,
        // and the screen could not be advanced at all.
        if (!this.isSelectable) {
            return 0;
        }
        if (this.selectionMode === "Single") {
            return this.isRequired ? 1 : 0;
        }
        const minimum = Number(this.minSelection);
        return Number.isFinite(minimum) && minimum > 0 ? Math.trunc(minimum) : 0;
    }

    /**
     * Selected keys for the rows currently on screen.
     *
     * Two reasons this is not simply `_selectedKeys`.
     *
     * It is FILTERED because the datatable can only tick a row it is rendering, and
     * handing it keys for rows it cannot see tells it nothing.
     *
     * It is MEMOIZED ON `rows` so the array identity changes whenever the page does.
     * Returning the same array meant that after paging away and back, the datatable —
     * which had rebuilt its internal selection when the data changed — was never
     * handed the prop again, so a row stayed selected in our state and unticked on
     * screen. The count was right and the checkbox was wrong.
     */
    get selectedRowKeys() {
        return this.memoized("selectedRowKeys", [this.rows, this._selectedKeys, this.keyField], () => {
            const selected = new Set(this._selectedKeys.map((key) => String(key)));
            return this.rows.map((row) => row?.[this.keyField]).filter((key) => selected.has(String(key)));
        });
    }

    /**
     * Keys of rows the user can neither select nor edit.
     *
     * The Flow decides what "unavailable" means — typically a filtered collection
     * such as Status = Pending — and the datatable grays them. Showing them grayed
     * rather than omitting them is the whole point: the user can see why a row is
     * not offered instead of wondering where it went.
     *
     * A disabled row that is ALSO preselected still counts toward the selection
     * limit, per the component reference. Nothing here can change that, but it is
     * worth knowing before setting both to the same collection.
     */
    get disabledRows() {
        const source = this.isUserDefinedObject ? parseRecordJson(this.disabledRecordsJson) : this.disabledRecords;
        const configured = Array.isArray(source)
            ? source.map((record) => record?.[this.keyField]).filter((key) => key !== null && key !== undefined)
            : [];

        // Header and total rows are always disabled: they are not records.
        const synthetic = this.rows.map((row) => row?.[this.keyField]).filter((key) => isSyntheticKey(key));
        if (!this.isSelectionFull) {
            return synthetic.length ? [...configured, ...synthetic] : configured;
        }

        // At the maximum, every row that is NOT already selected is disabled — on
        // every page, which is the part the datatable cannot do for itself. Its own
        // `max-row-selection` only sees the current page, so it grayed the remaining
        // checkboxes there and left them live everywhere else. Deselecting a row frees
        // a slot and these re-enable, because this is derived rather than stored.
        const selected = new Set(this._selectedKeys.map((key) => String(key)));
        const unselected = this.rows
            .map((row) => row?.[this.keyField])
            .filter((key) => key !== null && key !== undefined && !selected.has(String(key)));

        return [...configured, ...synthetic, ...unselected];
    }

    /** True when a maximum is set and the user has reached it. */
    get isSelectionFull() {
        if (this.selectionMode !== "Multiple") {
            return false;
        }
        const cap = Number(this.maxSelection);
        return Number.isFinite(cap) && cap > 0 && this._selectedKeys.length >= cap;
    }

    /**
     * Whether the toolbar row has anything in it.
     *
     * Note this makes Clear Selection reachable with the header switched off. It
     * was previously nested inside the header markup, so its own conditions could
     * all be met and the button still never rendered.
     */
    get showToolbar() {
        return Boolean(this.showHeader) || Boolean(this.showSearchBar) || this.hasHeaderActions;
    }

    /* ----- header actions ----- */

    get headerActionItems() {
        return this.memoized("headerActionItems", [this.headerActions], () => parseHeaderActions(this.headerActions));
    }

    get hasHeaderActions() {
        return this.headerActionItems.length > 0;
    }

    /** The ticked rows, removed ones excluded -- including any search, filters or paging hide. */
    get selectedRemainingRecords() {
        const keys = new Set(this._selectedKeys.map(String));
        return this.remainingRecords.filter((record) => keys.has(String(record?.[this.keyField])));
    }

    /** Each header action with its button state for the current selection. */
    get headerActionStates() {
        const count = this.selectedRemainingRecords.length;
        const busy = this._headerBusy || this._isRunningFlow;
        return this.headerActionItems.map((action) => {
            // A user-defined grid sends its rows to a Text variable as one JSON
            // array, so even a single variable takes them all.
            const effective = this.withDeclaredKinds(action);
            const exportable =
                action.type === "Export" ? this.exportRecords("All").length + this.exportRecords("Selected").length : 0;
            const state = headerActionState(effective, count, exportable);
            return {
                action,
                name: action.name,
                label: action.label,
                iconName: headerActionIcon(action),
                disabled: busy || state.disabled,
                title: state.reason || action.label
            };
        });
    }

    /**
     * The action with its collection flags taken from the flow's declared
     * variables once they are known -- the editor's stored flags can be stale.
     */
    withDeclaredKinds(action) {
        const declared = this._headerVariables[action.flowApiName] || [];
        const kind = (name, stored) => {
            const variable = declared.find((candidate) => candidate?.apiName === name);
            return variable ? Boolean(variable.isCollection) : Boolean(stored);
        };
        return {
            ...action,
            // A user-defined grid sends its rows to a Text variable as one JSON
            // array, so even a single variable takes them all.
            flowRecordIsCollection:
                (this.isUserDefinedObject && Boolean(action.flowRecordVariable)) ||
                kind(action.flowRecordVariable, action.flowRecordIsCollection),
            flowIdIsCollection: kind(action.flowIdVariable, action.flowIdIsCollection)
        };
    }

    get headerActionGroups() {
        return splitHeaderActions(this.headerActionStates, this.headerActionsVisibleCount);
    }

    get headerButtons() {
        return this.headerActionGroups.buttons;
    }

    get headerOverflow() {
        return this.headerActionGroups.overflow;
    }

    get hasHeaderOverflow() {
        return this.headerOverflow.length > 0;
    }

    handleHeaderActionClick(event) {
        this.runHeaderAction(event.currentTarget.dataset.action);
    }

    handleHeaderMenuSelect(event) {
        this.runHeaderAction(event.detail.value);
    }

    /** Runs a header action on the ticked rows, if its button is enabled. */
    runHeaderAction(name) {
        const state = this.headerActionStates.find((candidate) => candidate.name === name);
        if (!state || state.disabled) {
            return;
        }
        const records = this.selectedRemainingRecords;
        this._activeHeaderAction = state.action;
        this.publish("outputClickedActionName", state.action.name);

        if (state.action.type === "Next") {
            this._activeHeaderAction = null;
            this.navigateFromRow();
            return;
        }
        if (state.action.type === "RemoveSelected") {
            this._activeHeaderAction = null;
            this.removeRows(records.map((record) => record[this.keyField]));
            return;
        }
        if (state.action.type === "Export") {
            this._activeHeaderAction = null;
            this.openExport(state.action);
            return;
        }
        this.openHeaderFlow(records);
    }

    /* ----- export ----- */

    /**
     * What an export saves, in the grid's sort order and split into groups when
     * the grid is grouped. "All" is every matched row. "Selected" is the ticked
     * ones, including any a search, filter or page hides.
     */
    exportSource(which) {
        if (which !== "Selected") {
            return { rows: this.matchedRows, groups: this.groups };
        }
        return this.memoized(
            "selectedExportSource",
            // `matchedRows` and `groups` change with the sort and grouping settings.
            [this.cappedRows, this.matchedRows, this.groups, this._selectedKeys, this.isSelectable],
            () => {
                // View Only shows no ticks, though preselected rows are still held.
                const keys = new Set(this.isSelectable ? this._selectedKeys.map(String) : []);
                const rows = this.inSortOrder(this.cappedRows.filter((row) => keys.has(String(row?.[this.keyField]))));
                return { rows, groups: this.groupsOf(rows) };
            }
        );
    }

    /** The records an export saves, in order, less any that grouping hides. */
    exportRecords(which) {
        const { rows, groups } = this.exportSource(which);
        return groups ? groups.flatMap((group) => group.rows) : rows;
    }

    /** The rows an Excel file gets: every record, with every header and total row. */
    exportLayout(which) {
        const { rows, groups } = this.exportSource(which);
        return this.isGrouped ? layoutGroupedPage(groups, rows, this.groupLayoutOptions).rows : rows;
    }

    /** Asks what to export, then saves it. The header buttons wait while the file is built. */
    async openExport({ exportFormat, exportFileName }) {
        const formats = exportFormat === "Both" ? ["Excel", "CSV"] : [exportFormat === "CSV" ? "CSV" : "Excel"];
        const name = String(exportFileName ?? "").trim() || this.headerLabel;
        const picked = await FgridExportModal.open({
            size: "small",
            label: "Export Records",
            offersSelected: this.isSelectable,
            selectedCount: this.exportRecords("Selected").length,
            totalCount: this.exportRecords("All").length,
            formats,
            fileName: defaultFileName(name, this.userTimeZone)
        });
        if (!picked) {
            return;
        }
        const { rows, format, fileName } = picked;
        this._headerBusy = true;
        try {
            const { truncated } = await exportFile({
                host: this,
                format,
                offersCsv: formats.includes("CSV"),
                name: fileName,
                sheetName: this.headerLabel,
                columns: this.tableColumns,
                rows: format === "CSV" ? this.exportRecords(rows) : this.exportLayout(rows),
                timeZone: this.userTimeZone
            });
            if (truncated) {
                this.toast("warning", "Some text was too long for Excel and was cut short.");
            }
        } catch (error) {
            this.toast("error", error.message);
        } finally {
            this._headerBusy = false;
        }
    }

    /* ----- header ----- */

    get headerLabel() {
        return this.tableLabel || this._metadata?.objectInfo?.pluralLabel || "Records";
    }

    get headerIcon() {
        return this.tableIcon || this._metadata?.objectInfo?.iconName;
    }

    get hasHeaderIcon() {
        return Boolean(this.headerIcon);
    }

    /* ----- search and filters ----- */

    get searchTerm() {
        return this._searchTerm ?? (this.showSearchBar ? this.startingSearch || "" : "");
    }

    /** The filters in force: the columns' starting filters until someone changes one. */
    get activeFilters() {
        return this._filters ?? this.startingFilters;
    }

    /**
     * Each Filterable column's starting filter, keyed by the path it matches on.
     * Only a Filterable column's counts, so its pill can always be removed.
     */
    get startingFilters() {
        // Memoized: a fresh object per read would defeat matchedRows' memo.
        return this.memoized("startingFilters", [this.columns, this._columnConfig], () => {
            const filters = {};
            this.filterColumns.forEach((column) => {
                const filter = this._columnConfig?.[column.configKey]?.startingFilter;
                if (isFilterActive(filter)) {
                    filters[column.path] = filter;
                }
            });
            return filters;
        });
    }

    /**
     * Columns the admin marked filterable, each with the control it needs.
     *
     * A picklist filter offers the field's own values, so the options come from the
     * same describe the editable cell uses.
     */
    get filterColumns() {
        return this.columns
            .filter((column) => column.fieldName !== ROW_ACTION_NAME)
            .map((column) => ({
                // THREE distinct keys, and they really are different things:
                //   fieldName — what the datatable calls the column, and therefore
                //               what `onheaderaction` reports. A linked Name column
                //               reports the generated `Name__fgridUrl`.
                //   configKey — where the column's attributes are stored, always the
                //               real field path.
                //   path      — the row field matching runs against: a lookup's
                //               displayed name, not its stored Id.
                // Conflating any two of them breaks a different column type.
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
            .filter((entry) => this._columnConfig?.[entry.configKey]?.filter === true);
    }

    /** Filters that would actually narrow anything. */
    get activeFilterCount() {
        return Object.values(this.activeFilters).filter((filter) => isFilterActive(filter)).length;
    }

    /**
     * One pill per active filter, above the table.
     *
     * This is how a filter set from a column header menu stays visible after the
     * menu closes — without it the grid silently hides rows with nothing on screen
     * to explain why. Pills wrap onto further lines rather than growing sideways,
     * which is what makes this workable in a narrow Experience Cloud column.
     */
    get filterPills() {
        const byPath = new Map(this.filterColumns.map((column) => [column.path, column]));
        return Object.entries(this.activeFilters)
            .filter(([, filter]) => isFilterActive(filter))
            .map(([path, filter]) => ({
                path,
                label: describeFilter(byPath.get(path)?.label || path, filter)
            }));
    }

    /** Column descriptor whose filter editor is open. */
    get filterEditorColumn() {
        return this.filterColumns.find((column) => column.path === this._filterEditorPath) || null;
    }

    get isFilterEditorOpen() {
        return Boolean(this.filterEditorColumn);
    }

    get filterEditorFilter() {
        return this._filterEditorPath ? this.activeFilters[this._filterEditorPath] || null : null;
    }

    get hasActiveFilters() {
        return this.activeFilterCount > 0;
    }

    /* ----- pagination ----- */

    get showPaginationBar() {
        return this.isPaginated && this.hasRows;
    }

    /* Page facts handed to c/fgrid_pagination, which owns the summary text and the
       first/last disabled states itself. `pageSummary`, `isFirstPage` and
       `isLastPage` lived here for the old four-button bar and are gone with it. */

    get currentPage() {
        return this.pageState.page;
    }

    get totalPages() {
        return this.pageState.totalPages;
    }

    get totalRows() {
        return this.pageState.totalRows;
    }

    get firstRow() {
        return this.pageState.firstRow;
    }

    get lastRow() {
        return this.pageState.lastRow;
    }

    /* ----- row action flow ----- */

    get flowApiName() {
        return this.rowActionFlowApiName;
    }

    get flowModalHeader() {
        return this.rowActionFlowModalHeader || "Edit Record";
    }

    /**
     * Input variables for the launched flow.
     *
     * Both the record and its Id are offered because edit flows come in both
     * shapes: some take an SObject variable, others just take recordId and
     * re-query. Either name can be left blank to omit it.
     */
    /**
     * Input variables for the launched flow.
     *
     * Only what the admin explicitly mapped is sent. These used to default to
     * `record` and `recordId`, which meant a flow declaring neither was handed
     * both and failed with "the input variable does not exist in the active
     * version of the flow".
     */
    /** Names of input variables the configured flow declares. */
    get declaredInputNames() {
        return new Set(this.flowVariables.filter((variable) => variable?.isInput).map((variable) => variable.apiName));
    }

    /** True when the flow declares an input by this name. */
    acceptsInput(name) {
        // Before the variable list arrives, trust the configuration rather than
        // dropping inputs and launching the flow with nothing.
        return Boolean(name) && (!this.flowVariables.length || this.declaredInputNames.has(name));
    }

    /* A configured-but-undeclared input name used to raise a warning banner in the
     * grid, reading "<flow> does not declare an input variable named <name>, so it
     * was not sent." It is gone, along with `unmatchedInputNames`,
     * `hasUnmatchedInputNames` and `unmatchedInputMessage`.
     *
     * The banner told a SITE VISITOR about an admin's typo in the row action
     * settings -- an audience that cannot act on it and should not be shown the
     * internals of a flow's variable names. `acceptsInput` above still drops the
     * unmatched name, which is the part that matters: sending it fails the whole
     * interview.
     *
     * If this needs surfacing again, the place is design time -- Grid Studio or the
     * property editor, where the person who can fix it is looking.
     */

    /**
     * Input variables handed to `lightning-flow`.
     *
     * Deliberately a stored field rather than a computed getter. `lightning-flow`
     * treats a new `flowInputVariables` identity as a reason to restart the
     * interview, and a getter returns a fresh array on every render — so any
     * re-render while the modal was open restarted the flow, including the
     * re-render caused by publishing outputs when it finished.
     */

    /** Builds the input list once, when the flow is opened. */
    buildFlowInputs(record) {
        const variables = [];
        if (!record) {
            return variables;
        }
        if (this.acceptsInput(this.rowActionFlowRecordVariable)) {
            variables.push(this.recordInput(record));
        }
        const id = record.Id || record[this.keyField];
        if (id && this.acceptsInput(this.rowActionFlowIdVariable)) {
            variables.push({ name: this.rowActionFlowIdVariable, type: "String", value: id });
        }
        return variables;
    }

    /**
     * The row, shaped for whatever the launched flow actually declared.
     *
     * A user-defined row is not an SObject, and the Record Input Variable is a
     * free-text box, so an admin in that mode has no choice but to name a Text
     * variable — which was then handed over as type SObject and mismatched.
     *
     * The flow's own variable list already carries `dataType`, so ask it rather
     * than assuming. Text gets the row as JSON. This corrects the SObject mode
     * too, where naming a Text variable was silently broken in the same way.
     *
     * Before the variable list arrives there is nothing to ask, so fall back to
     * the source mode — the same "trust the configuration" stance `acceptsInput`
     * takes for the same reason.
     */
    recordInput(record) {
        const name = this.rowActionFlowRecordVariable;
        const declared = this.flowVariables.find((variable) => variable?.apiName === name);
        const wantsSObject = declared ? declared.dataType === SOBJECT_DATA_TYPE : !this.isUserDefinedObject;

        return wantsSObject
            ? { name, type: "SObject", value: record }
            : { name, type: "String", value: JSON.stringify(record) };
    }

    /* ------------------------------------------------------------------ *
     * Row-action outcomes
     * ------------------------------------------------------------------ */

    /**
     * Reports a row action's outcome as a toast.
     *
     * A record the action deleted on purpose used to be reported through the same
     * channel as four real failures -- no flow configured, the flow did not run,
     * it did not complete, it returned a record with no key -- which rendered it
     * as a warning with `role="alert"` and titled the row "This row's action did
     * not finish". The action had finished, and had done exactly what it was
     * asked to.
     *
     * Success and failure are now separate variants, and neither occupies layout
     * space in the grid.
     *
     * `message` is the whole toast. A blank one says nothing rather than showing
     * an empty toast.
     */
    toast(variant, message) {
        if (!message) {
            return;
        }
        this.elevateToastContainer();
        // And again for a while afterwards -- the platform rewrites the container's
        // z-index while a modal unmounts, which is what made the modal row action's
        // toast sink behind the site header.
        this.keepToastContainerElevated();
        // `lightning/toast`, NOT `lightning/platformShowToastEvent`.
        //
        // The platform event only surfaces where something is listening for it:
        // Lightning Experience and Aura-based Experience Cloud sites. Verified in
        // an org -- it worked in an Aura site and produced nothing at all in LWR,
        // which is the worse half, since a site user would get neither the success
        // confirmation nor the error.
        //
        // `Toast.show` creates its own page-level container when one does not
        // already exist, so it renders in LWR too. `label` is its title; there is
        // no `title` property.
        //
        // The message goes in `label`, and `message` is left unset, so the
        // toast is one line. Splitting it would reintroduce the title/detail shape
        // the wording change was meant to remove -- and `message` is dropped
        // entirely on small screens and in the mobile app, so it is the wrong slot
        // for the only text there is.
        //
        // NO RICH TEXT, and not for want of trying.
        //
        // A Flow text template in rich-text mode arrives as visible `<p><strong>`
        // tags. The docs say `label` renders through `lightning-formatted-rich-text`
        // "when you use `labelLinks`", so that was tried -- an empty `labelLinks`
        // array, and then a template containing a real link. Neither rendered the
        // markup. Whatever unlocks that renderer is not reachable from
        // `Toast.show`, so the properties are documented as plain text only.
        //
        // Merge fields in a text template DO work, because Flow resolves them
        // before the value ever reaches this component. That is the reason the
        // properties stay resource-capable rather than being narrowed to literals.
        //
        // `mode` is left unset ON PURPOSE. The platform's default depends on the
        // variant: a `success` toast with no links auto-dismisses after 4.8s, while
        // `error` stays until dismissed. That is the behavior we want in both
        // cases -- a confirmation should get out of the way, a failure should not.
        Toast.show({ label: message, variant }, this);
    }

    /**
     * Lifts the toast container above a site's sticky header, once.
     *
     * `ToastContainer.instance()` is the sanctioned handle -- it returns the
     * existing page-level container or creates one -- which is a great deal less
     * fragile than querying for platform DOM we do not own. It reaches the live
     * element: the container is inside `lightning-overlay-container`'s NATIVE
     * shadow root, so `document.querySelector` cannot see it, but this can.
     *
     * The `!==` guard is what makes the retry in `keepToastContainerElevated` free.
     */
    elevateToastContainer() {
        try {
            const container = ToastContainer.instance();
            if (container?.style && container.style.zIndex !== TOAST_Z_INDEX) {
                container.style.zIndex = TOAST_Z_INDEX;
            }
        } catch {
            // Never let presentation stop the message being reported.
        }
    }

    /**
     * Re-asserts the z-index for a while, because the platform undoes it.
     *
     * Unmounting `lightning-modal-base` rewrites the toast container's inline style
     * back to `z-index: 10000` roughly 180ms after we set it -- so the row action
     * that runs a screen flow in a modal showed its toast above the site header and
     * then watched it sink behind it, while the autolaunched actions were fine. See
     * TOAST_Z_INDEX for the trace.
     *
     * A window rather than a delay. Nothing rewrites the style after teardown, so
     * the last write wins and this only has to outlast the teardown -- it does not
     * have to know how long the teardown takes. That distinction matters: four
     * earlier fixes failed by fitting a single number to a single observation.
     *
     * `no-async-operation` guards against timers outliving a component and leaking.
     * This one is bounded, cleared on disconnect, and its callback touches only a
     * platform singleton -- never `this.template` or component state -- so a grid
     * unmounted mid-window is harmless.
     */
    keepToastContainerElevated() {
        this.stopElevatingToastContainer();
        const until = Date.now() + TOAST_ELEVATION_WINDOW_MS;
        // eslint-disable-next-line @lwc/lwc/no-async-operation
        this._toastElevationTimer = setInterval(() => {
            this.elevateToastContainer();
            if (Date.now() >= until) {
                this.stopElevatingToastContainer();
            }
        }, TOAST_ELEVATION_RETRY_MS);
    }

    stopElevatingToastContainer() {
        if (this._toastElevationTimer) {
            clearInterval(this._toastElevationTimer);
            this._toastElevationTimer = null;
        }
    }

    /**
     * `detail` is optional and only passed for the flow's own fault text.
     *
     * Called with nothing for every reason the grid authors itself, so those report
     * as the fixed error wording and nothing else.
     */
    reportFlowError(detail) {
        this._flowFailed = true;
        this._flowErrorDetail = detail || null;
        this.toast("error", flowOutcomeMessage("error"));
    }

    /**
     * Reported once the result has been folded in, so it cannot claim success for
     * a flow whose output could not be applied. Silent when anything failed, and
     * silent on cancel -- dismissing the modal resolves `undefined` and returns
     * before this, because nothing happened worth announcing.
     *
     * A deletion gets its own message, because "updated" is wrong for a row that
     * has gone. Still the success variant: the action did what it was asked to.
     */
    reportFlowSuccess() {
        if (this._flowFailed) {
            return;
        }
        this.toast("success", this._flowDeletedCount ? this.deletedMessage() : flowOutcomeMessage("success"));
    }

    /**
     * Salesforce's deletion wording for the record this action deleted, naming the
     * object and the record when the metadata gives both.
     */
    deletedMessage() {
        const info = this._metadata?.objectInfo || {};
        const record = this._lastDeletedRecord || this._flowRecord;
        const name = info.nameField ? record?.[info.nameField] : null;
        return flowOutcomeMessage("deleted", {
            count: this._flowDeletedCount,
            objectLabel: info.label,
            pluralLabel: info.pluralLabel,
            recordName: name
        });
    }

    get isRunningFlow() {
        return this._isRunningFlow;
    }

    /* ----- row removal ----- */

    get removalBlockedMessage() {
        return this._removalBlockedMessage;
    }

    get hasRemovalBlockedMessage() {
        return Boolean(this._removalBlockedMessage);
    }

    get hasUndoableRemovals() {
        return this._undoableRemovedKeys.length > 0;
    }

    get removedRowsMessage() {
        const count = this._undoableRemovedKeys.length;
        return `${count} ${count === 1 ? "row" : "rows"} removed.`;
    }

    get canRestoreAllRemoved() {
        return this._undoableRemovedKeys.length > 1;
    }

    /** Puts back the row removed last. */
    handleUndoRemove() {
        const size = this._removalBatchSizes[this._removalBatchSizes.length - 1] || 1;
        this._removalBatchSizes = this._removalBatchSizes.slice(0, -1);
        this.restoreRemoved(this._undoableRemovedKeys.slice(-size));
    }

    handleRestoreAllRemoved() {
        this._removalBatchSizes = [];
        this.restoreRemoved(this._undoableRemovedKeys);
    }

    /**
     * Returns removed rows to the grid and the remaining collection. A row
     * comes back with any edits it had, unselected, and it was still actioned:
     * the click happened.
     */
    restoreRemoved(keys) {
        const restored = new Set(keys);
        this._undoableRemovedKeys = this._undoableRemovedKeys.filter((key) => !restored.has(key));
        this._removedKeys = this._removedKeys.filter((key) => !restored.has(key));
        const parked = { ...this._parkedDrafts };
        const drafts = [];
        keys.forEach((key) => {
            if (parked[key]) {
                drafts.push(parked[key]);
                delete parked[key];
            }
        });
        this._parkedDrafts = parked;
        if (drafts.length) {
            this._draftValues = [...this._draftValues, ...drafts];
        }
        // Restoring frees room under the cap, so its warning no longer applies.
        this._removalBlockedMessage = null;
        this.publishRemoval();
        this.publishEdits();
    }

    /**
     * Announced as soon as the maximum is reached, not only when a click is refused.
     *
     * Every unselected row is disabled at that point, so without this the grid simply
     * stops responding with no stated reason — and the reason may be a selection on a
     * page the user cannot see.
     */
    get selectionBlockedMessage() {
        if (!this.isSelectionFull) {
            return null;
        }
        const cap = Number(this.maxSelection);
        return `Maximum of ${cap} ${cap === 1 ? "row" : "rows"} selected. Deselect a row to choose another.`;
    }

    get hasSelectionBlockedMessage() {
        return Boolean(this.selectionBlockedMessage);
    }

    get headerCounts() {
        const parts = [];
        if (this.showRecordCount) {
            // Records on the page; a grouped grid's header and total rows aren't items.
            // With every group collapsed, the matched records they hold.
            const total = this.pageState.allCollapsed
                ? this.pageState.recordCount
                : this.rows.filter((row) => !isSyntheticKey(row?.[this.keyField])).length;
            parts.push(`${total} ${total === 1 ? "item" : "items"}`);
        }
        if (this.showSelectedCount) {
            parts.push(`${this._selectedKeys.length} selected`);
        }
        return parts.join(" • ");
    }

    get hasHeaderCounts() {
        return Boolean(this.headerCounts);
    }

    /* ----- layout ----- */

    /**
     * Always emits a height, falling back to 30rem.
     *
     * Two reasons it cannot stay optional. Infinite scrolling needs a scroll boundary
     * or `loadmore` never fires, and a grid with no height renders every row at full
     * length — the DOM cost scroll mode exists to avoid. The 30rem was previously only
     * PLACEHOLDER text on the property, so the field looked populated while nothing
     * was enforced.
     *
     * NO `overflow` is emitted, deliberately. `lightning-datatable` scrolls itself
     * once its container has a definite height, so adding `overflow: auto` here
     * stacked a SECOND scroll container outside the first — and the outer one
     * reserved its own scrollbar gutter, which showed as dead space down the right
     * edge beyond the visible scrollbar.
     *
     * That also removed the point of the old `allowOverflow` property, which set
     * `overflow: visible` — the CSS default — on a wrapper that no longer declares
     * any overflow, and so did nothing. It could not have worked regardless: a
     * clipped dropdown is clipped by the datatable's OWN scroll container, inside its
     * shadow DOM, which our CSS cannot reach.
     */
    /** Three when a limit is wanted, otherwise nothing, which wraps without limit. */
    get wrappedLines() {
        return this.limitWrappedLines ? WRAPPED_LINE_CLAMP : undefined;
    }

    get wrapperStyle() {
        // Height only. Overriding `--slds-g-font-line-clamp` was tried and is dead
        // code: SLDS 2 hardcodes `-webkit-line-clamp: 3` with no variable to override.
        //
        // NO DEFAULT WHEN PAGINATED. The 30rem exists so `loadmore` has a scroll
        // boundary to fire against, which Paginate does not use -- and applying it
        // there forced every page to 30rem whatever it held, so ten short rows sat
        // above a slab of empty grid. It also made the help text false: "leave
        // blank to fit all rows" never fitted anything, it just used 30rem.
        //
        // An explicit height still wins in either mode, which is how an admin keeps
        // the foot of the screen from moving as row content varies.
        const height = this.tableHeight || (this.isPaginated ? null : DEFAULT_TABLE_HEIGHT);
        // The picked colors, as the custom properties the slot classes in
        // fgridFormatStyles.css read. They inherit from here into the
        // datatable's cells, which is the only way a free hex reaches one.
        const colors = colorVarsFor(colorSlotsFor(this._columnPaths, this._columnConfig));
        return [height ? `height: ${height};` : "", colors].filter(Boolean).join(" ");
    }

    /**
     * Names the table for assistive technology.
     *
     * The datatable has no accessible name of its own, so without this a screen
     * reader announces an unlabeled grid. Falls back to the object's plural label
     * when the admin has not set a table label.
     */
    get tableAriaLabel() {
        return this.tableLabel || this._metadata?.object?.pluralLabel || "Records";
    }

    /**
     * Row- and table-level errors in the shape the datatable expects.
     *
     * Previously every failure was a banner above the grid, which cannot say WHICH
     * row failed. A row-action flow knows exactly which record it was launched for,
     * so that failure belongs on the row.
     */
    get tableErrors() {
        const errors = {};
        // Same wording as the toast, deliberately, so a failure reads the same
        // however it surfaces.
        if (this._flowFailed && this._flowRecord) {
            const key = this._flowRecord[this.keyField];
            if (key !== null && key !== undefined) {
                errors.rows = {
                    [key]: {
                        title: flowOutcomeMessage("error"),
                        // Only the flow's own fault text ever gets a detail line.
                        messages: this._flowErrorDetail ? [this._flowErrorDetail] : []
                    }
                };
            }
        }
        if (this._metadataError) {
            errors.table = { title: "Column setup problem", messages: [this._metadataError] };
        }
        // Undefined when there is nothing wrong, rather than an empty object.
        //
        // Tidiness only. This was changed on the theory that an empty `errors`
        // object was switching on the datatable's own row number column -- the
        // indicator does live in that column, and Grid Studio, which passes no
        // `errors`, was unaffected. Deployed and measured: `showRowNumberColumn`
        // stayed true with `errors` undefined, so that theory was WRONG. Removing
        // the binding entirely did not change it either.
        //
        // Kept because `{}` is a poor way to say "nothing is wrong", and because
        // the datatable normalises either form to the same internal shape, so it
        // costs nothing. It is NOT the cause of anything.
        return errors.rows || errors.table ? errors : undefined;
    }

    /** Remembers a dragged width so a re-render does not undo it. */
    handleColumnResize(event) {
        const widths = event.detail?.columnWidths;
        if (!Array.isArray(widths) || !event.detail?.isUserTriggered) {
            return;
        }
        const next = { ...this._columnWidths };
        // The widths are the datatable's, so they index the columns it draws.
        this.tableColumns.forEach((column, index) => {
            if (Number.isFinite(widths[index]) && widths[index] > 0) {
                next[column.columnKey] = widths[index];
            }
        });
        this._columnWidths = next;
    }

    /**
     * Sends the table back to the top after a page change.
     *
     * Without it, moving to page two leaves the viewport where it was, so the user
     * lands mid-table on rows they have not seen the start of.
     */
    /** Parent names looked up for lookup columns, by Id. */
    _lookupNames = {};
    /** Ids already asked for, so each is looked up once. */
    _requestedLookupIds = new Set();
    /** The records and columns last scanned, so a re-render does not rescan. */
    _lookupScan = null;

    /**
     * Looks up the parent names a lookup column would otherwise show as Ids.
     *
     * Get Records stores a record's own fields only, so `Account.Name` is usually
     * missing on records from a flow. Only Ids without a name on the record are
     * asked for, once each, in one call. A failed lookup leaves the Id showing.
     */
    fetchMissingLookupNames() {
        if (this.isUserDefinedObject) {
            return;
        }
        const records = this.remainingRecords;
        const columns = this.columns;
        if (this._lookupScan?.records === records && this._lookupScan?.columns === columns) {
            return;
        }
        this._lookupScan = { records, columns };
        const lookups = (columns || []).filter(
            (column) => column.type === "fgridLookup" && column.fgridLookupRelationship
        );
        if (!lookups.length) {
            return;
        }
        const missing = new Set();
        records.forEach((record) =>
            lookups.forEach((column) => {
                const id = record?.[column.fieldName];
                if (!id || this._requestedLookupIds.has(String(id))) {
                    return;
                }
                if (record?.[column.fgridLookupRelationship]?.Name != null) {
                    return;
                }
                missing.add(String(id));
            })
        );
        if (!missing.size) {
            return;
        }
        const recordIds = [...missing];
        recordIds.forEach((id) => this._requestedLookupIds.add(id));
        getRecordNames({ recordIds })
            .then((names) => {
                if (names && Object.keys(names).length) {
                    this._lookupNames = { ...this._lookupNames, ...names };
                }
            })
            .catch(() => {
                // The Id keeps showing, as it did before the lookup existed.
            });
    }

    renderedCallback() {
        this.loadFormatStyles();
        this.fetchMissingLookupNames();

        // The starting outputs go out here, not from the setters: Flow does not
        // hear an event dispatched before the component is connected, and
        // isUserDefinedObject, which shapes them, may arrive after records.
        // Remaining Records starts as every row; the selection is whatever
        // Pre-Selected Records chose.
        if (!this._publishedOnLoad) {
            this._publishedOnLoad = true;
            this.publishRemoval();
            this.publishSelection();
        }

        if (this._scrolledForPage === this._page) {
            return;
        }
        this._scrolledForPage = this._page;
        this.template.querySelector("c-fgrid_custom-datatable")?.scrollToTop?.();
    }

    /**
     * Loads the conditional-formatting stylesheet, once per component.
     *
     * It has to be a GLOBAL stylesheet: `cellAttributes.class` lands inside
     * `lightning-datatable`'s shadow root, which this component's own CSS file
     * cannot reach. Measured both ways on a record page and in an LWR site --
     * component CSS unstyled, the static resource rendered. Every selector in
     * it is scoped under `c-fgrid_custom-datatable`, so nothing outside Flow
     * Grid is affected.
     *
     * A failure is swallowed on purpose. The stylesheet only adds color; a
     * grid with uncolored cells is still a working grid, and an error banner
     * about a stylesheet would tell a site visitor nothing they can act on.
     */
    loadFormatStyles() {
        if (this._formatStylesRequested) {
            return;
        }
        this._formatStylesRequested = true;
        this.loadFiscalYear();
        loadStyle(this, FGRID_FORMAT_STYLES).catch(() => {
            this._formatStylesFailed = true;
        });
    }

    /** Only the toast elevation window needs tearing down; nothing else here is
     *  asynchronous beyond a component's own lifetime. */
    disconnectedCallback() {
        this.stopElevatingToastContainer();
    }

    /** Shown once the user has interacted and a required selection is missing. */
    get validationMessage() {
        const required = this.requiredSelectionCount;
        if (!this._touched || required === 0 || this._selectedKeys.length >= required) {
            return null;
        }
        return required === 1
            ? "Select at least one row to continue."
            : `Select at least ${required} rows to continue.`;
    }

    get hasValidationMessage() {
        return Boolean(this.validationMessage);
    }

    /* ------------------------------------------------------------------ *
     * Handlers
     * ------------------------------------------------------------------ */

    handleRowSelection(event) {
        this._touched = true;
        // Header and total rows are not records and never count as selected.
        const selected = (event.detail.selectedRows || [])
            .map((row) => row?.[this.keyField])
            .filter((key) => !isSyntheticKey(key));

        // The datatable reports the rows IT is rendering, so its answer is
        // authoritative for the current page and silent about every other one.
        // Replacing the whole selection with it meant paging away deselected
        // everything the user had picked — and in scroll mode, so did scrolling past
        // it. Only the visible rows are reconciled; the rest are left alone.
        const visible = new Set(this.rows.map((row) => String(row?.[this.keyField])));
        const offPage = this._selectedKeys.filter((key) => !visible.has(String(key)));

        // Enforce Maximum Selection HERE, not through the datatable. It is handed
        // only the keys for rows it can see, so its own cap counts one page at a time:
        // three selected on page one left three more available on page two.
        //
        // Already-selected rows keep their place and only the newly ticked ones are
        // refused, so reaching the limit does not silently reshuffle what the user
        // already had.
        const cap = this.selectionMode === "Multiple" ? Number(this.maxSelection) : 0;
        const capped = Number.isFinite(cap) && cap > 0;
        let merged = [...offPage, ...selected];

        if (capped && merged.length > cap) {
            const previous = new Set(this._selectedKeys.map((key) => String(key)));
            const kept = [...offPage, ...selected.filter((key) => previous.has(String(key)))];
            const room = Math.max(cap - kept.length, 0);
            const added = selected.filter((key) => !previous.has(String(key))).slice(0, room);
            merged = [...kept, ...added];
        }

        this._selectedKeys = merged;
        this.publishSelection();
    }

    /**
     * Grows the rendered window.
     *
     * Synchronous, because the records are already in memory: there is nothing to
     * fetch, so no spinner and no async gap. `enableInfiniteLoading` turns itself off
     * once the window covers everything, which stops the datatable firing this again
     * at the bottom of a fully rendered list.
     */
    handleLoadMore() {
        if (!this.isScrolling) {
            return;
        }
        const total = this.pagedRecordCount;
        if (this._visibleCount >= total) {
            return;
        }
        this._visibleCount = Math.min(total, this._visibleCount + SCROLL_BATCH_SIZE);
    }

    /** Back to one batch. Anything that changes the result set must call this, or the
     *  window stays sized for results the user is no longer looking at. */
    resetVisibleRows() {
        this._visibleCount = SCROLL_BATCH_SIZE;
    }

    handleSearch(event) {
        this._searchTerm = event.target.value || "";
        this._page = 1;
        this.resetVisibleRows();
    }

    /**
     * Opens the filter editor for the column whose header menu was used.
     *
     * `onheaderaction` reports the column by its datatable fieldName, which is not
     * always what the filter is keyed on — a lookup filters on its displayed name,
     * a linked Name column on its underlying value — so the path is resolved
     * through the same descriptor list the pills use.
     */
    handleHeaderAction(event) {
        const { action, columnDefinition } = event.detail;

        if (action?.name === BLANKS_FIRST_ACTION_NAME) {
            // Keyed by the field the column SORTS on, which for a linked Name column
            // or a lookup is not the field the datatable reports.
            const sorted = this.columns.find((candidate) => candidate.fieldName === columnDefinition?.fieldName);
            const field = sorted?.fgridTextField || sorted?.fgridLinkFor || columnDefinition?.fieldName;
            if (!field) {
                return;
            }
            this._blanksFirst = this._blanksFirst.includes(field)
                ? this._blanksFirst.filter((candidate) => candidate !== field)
                : [...this._blanksFirst, field];
            return;
        }

        if (action?.name !== FILTER_ACTION_NAME) {
            return;
        }
        // Match on the datatable's own fieldName, which is what this event reports.
        // A linked Name column reports the generated `Name__fgridUrl`, which equals
        // neither its config key nor its match path — comparing against those left
        // the most prominent column in a grid unable to open its own filter.
        const name = columnDefinition?.fieldName;
        const column = this.filterColumns.find((candidate) => candidate.fieldName === name);
        this._filterEditorPath = column?.path || null;
    }

    handleFilterEditorClose() {
        this._filterEditorPath = null;
    }

    handleFilterSave(event) {
        this.applyFilter(event.detail.path, event.detail.filter);
        this._filterEditorPath = null;
    }

    handleFilterRemove(event) {
        this.applyFilter(event.detail.path, null);
        this._filterEditorPath = null;
    }

    /** Reopens a pill's editor, so a filter can be corrected rather than redone. */
    handleEditPill(event) {
        this._filterEditorPath = event.currentTarget.dataset.path;
    }

    handleRemovePill(event) {
        this.applyFilter(event.currentTarget.dataset.path, null);
    }

    /**
     * Stores one column's whole filter, whatever its shape.
     *
     * The panel owns the shape per kind, so this does not need to know whether the
     * payload is text, a value list, or a range. A null filter is removed outright
     * rather than left as an inert entry, which keeps the active count honest.
     */
    applyFilter(path, filter) {
        const next = { ...this.activeFilters };
        if (filter === null || filter === undefined) {
            delete next[path];
        } else {
            next[path] = filter;
        }
        this._filters = next;
        // Row one of the old page may no longer exist.
        this._page = 1;
        this.resetVisibleRows();
    }

    handleClearFilters() {
        this._filters = {};
        this._searchTerm = "";
        this._page = 1;
        this.resetVisibleRows();
    }

    /** Clamped rather than trusted: a stale click could name a page that no longer
     *  exists after a filter narrowed the results. */
    handlePageChange(event) {
        const requested = Number(event.detail?.page);
        if (!Number.isFinite(requested)) {
            return;
        }
        this._page = Math.min(Math.max(1, requested), this.pageState.totalPages);
    }

    /**
     * Applies a runtime page size.
     *
     * Resets to page one, because page 5 of 32 at ten rows is page 2 of 7 at fifty —
     * holding the number would land the user somewhere they did not ask for.
     */
    handleRowsPerPageChange(event) {
        const size = Number(event.detail?.value);
        if (!Number.isFinite(size) || size < 1) {
            return;
        }
        this._userRecordsPerPage = size;
        this._page = 1;
    }

    /**
     * Row action. `Remove` takes the row out of the grid and republishes the
     * removed and remaining collections.
     */
    handleRowAction(event) {
        // A header flow is open or running, and still reads its own settings. A
        // group header or total row is not a record and has no actions.
        if (this._headerBusy || isSyntheticKey(event.detail.row?.[this.keyField])) {
            return;
        }
        // A button or icon reports the column's own name; a menu item reports
        // the action's.
        const clicked = event.detail.action?.name;
        const action =
            clicked === ROW_ACTION_NAME
                ? this.rowActionItems[0]
                : this.rowActionItems.find((item) => item.name === clicked);
        if (!action) {
            return;
        }
        this._activeHeaderAction = null;
        this._activeActionName = action.name;
        this.publish("outputClickedActionName", action.name);
        const key = event.detail.row?.[this.keyField];
        // The grid's working copy, not the records the flow passed in: a launched
        // flow must see the row as the grid shows it. From the source it got the
        // pre-edit values, and finishing without a change handed those back,
        // which reverted the edit (seen by Chris 2026-12-26). A row a flow added
        // is only here, too.
        const record = this.allKnownRecords.find((candidate) => candidate?.[this.keyField] === key);
        if (!record) {
            return;
        }

        // Actioned means CLICKED, and nothing more. Published here, before either
        // branch, so it reports the row the user acted on regardless of what the
        // action then did — a canceled flow, a flow that changed nothing, or a
        // removal refused by the cap all still count. It used to wait for an outcome,
        // which made it a second, weaker "edited" rather than a record of intent.
        this.publishActioned(record);

        if (this.rowActionType === "Flow") {
            this.openRowActionFlow(record);
            return;
        }

        if (this.rowActionType === "Next") {
            this.navigateFromRow();
            return;
        }

        if (this.rowActionType === "Remove") {
            this.removeRows([key]);
        }
    }

    /**
     * Takes rows out of the grid as one undoable batch -- or none of them, when
     * they would pass Maximum Rows That Can Be Removed.
     */
    removeRows(keys) {
        // maxRemovedRows of 0 or blank means no limit.
        const cap = Number(this.maxRemovedRows);
        if (Number.isFinite(cap) && cap > 0 && this._removedKeys.length + keys.length > cap) {
            this._removalBlockedMessage = `You can only remove ${cap} ${cap === 1 ? "row" : "rows"} at once.`;
            return;
        }
        this._removalBlockedMessage = null;
        this._removedKeys = [...this._removedKeys, ...keys];
        this._undoableRemovedKeys = [...this._undoableRemovedKeys, ...keys];
        this._removalBatchSizes = [...this._removalBatchSizes, keys.length];
        const parked = { ...this._parkedDrafts };
        keys.forEach((key) => {
            const draft = this.takeDraft(key);
            if (draft) {
                parked[key] = draft;
            }
        });
        this._parkedDrafts = parked;
        // A removed row cannot stay selected, and the current page may no longer
        // exist once the result set shrinks.
        const removed = new Set(keys.map(String));
        this._selectedKeys = this._selectedKeys.filter((selected) => !removed.has(String(selected)));
        this.publishRemoval();
        // A removed row is not reported as edited (editedRecords), so the edited
        // output changes too; without this it kept the row until the next edit.
        this.publishEdits();
        this.publishSelection();
    }

    /**
     * The Go to Next Screen row action: the clicked row is already in Actioned
     * Record, so the flow moves on with it. On a last screen there is no Next,
     * only Finish, and finishing is what moving on means there.
     */
    navigateFromRow() {
        const actions = this.availableActions;
        if (this.canNavigateNext) {
            this.dispatchEvent(new FlowNavigationNextEvent());
        } else if (Array.isArray(actions) && actions.includes("FINISH")) {
            this.dispatchEvent(new FlowNavigationFinishEvent());
        }
    }

    /** Takes a row's unsaved edit out of the Save bar and returns it, if any. */
    takeDraft(key) {
        const draft = this._draftValues.find((candidate) => String(candidate?.[this.keyField]) === String(key));
        if (draft) {
            this._draftValues = this._draftValues.filter((candidate) => candidate !== draft);
        }
        return draft || null;
    }

    get isHeadlessFlowAction() {
        return this.rowActionFlowLaunchMode === "Headless";
    }

    /**
     * Launches the configured flow for a row.
     *
     * A screen flow renders in a modal. An autolaunched flow has no screens, so
     * showing a modal would mean an empty box: it runs server-side instead and
     * its outputs are folded straight back in.
     */
    async openRowActionFlow(record) {
        if (!this.rowActionFlowApiName) {
            // No detail: an admin pointed the action at nothing, which a site
            // visitor can neither read nor fix.
            this.reportFlowError();
            return;
        }
        this._flowFailed = false;
        this._flowErrorDetail = null;
        this._flowDeletedCount = 0;
        this._lastDeletedRecord = null;

        // Confirm the record is still there BEFORE launching.
        //
        // Without this the grid cannot tell a record the flow deleted from one that
        // was already gone when the action was clicked, because it only re-reads
        // afterwards. They are opposite outcomes -- one is the action succeeding,
        // the other is a stale row -- and they were being reported identically.
        //
        // It also stops a flow running against a record that no longer exists,
        // which is a better failure than whatever that flow would have done.
        //
        // The row is deliberately left in place. Removing it here would publish it
        // through `outputRemovedRecords`, telling the calling flow that this action
        // removed it -- and a Delete Records element fed from that would then fail
        // on an already-deleted id.
        // Set BEFORE the existence check, not after, so a refused launch still has
        // a row to attach its error to. The row error keys off `_flowRecord`, and
        // assigning it later meant the staleness reason was reported nowhere once
        // the toast stopped carrying diagnostics -- in precisely the case where
        // knowing WHICH row is stale matters most. Nothing treats a non-null
        // `_flowRecord` as "a flow is open"; the reads are the row error, the
        // flow's inputs, and the patch helpers, none of which run on this path.
        this._flowRecord = { ...record };

        if (!(await this.recordStillExists(record))) {
            // No detail: the fixed error wording, as for every grid-authored failure.
            this.reportFlowError();
            return;
        }

        if (this.isHeadlessFlowAction) {
            this.runHeadlessFlow(record);
            return;
        }

        // The modal closes itself and resolves with the outcome, so there is no
        // modal state to track here and no `statuschange` to relay. It also means
        // the flow is unmounted before its result is folded in, which
        // `lightning-flow` requires -- it restarts its interview if it finishes
        // while still on the page, which used to discard the edits.
        const outcome = await FgridFlowActionModal.open({
            size: String(this.rowActionFlowModalSize || "Medium").toLowerCase(),
            label: this.flowModalHeader,
            headerLabel: this.flowModalHeader,
            description: "Row action flow",
            flowApiName: this.rowActionFlowApiName,
            flowInputVariables: this.buildFlowInputs(this._flowRecord),
            // `disableClose` is the base class's own property, set through `open()`
            // as the docs prescribe. It DISABLES the close button rather than
            // hiding it, and also blocks Escape and `close()` -- see the notes in
            // fgrid_flowActionModal for why hiding it is not available to us.
            disableClose: this.rowActionFlowPreventClose
        });

        // Dismissed with the close button or Escape. Nothing happened, so nothing
        // is reported -- announcing a cancel would be noise.
        if (!outcome) {
            this._flowRecord = null;
            return;
        }
        if (outcome.status === "ERROR") {
            // No detail available anyway: `lightning-flow` reports only
            // `status: "ERROR"` for a screen flow, with no reason attached.
            this.reportFlowError();
            return;
        }
        await this.applyFlowResult(record, outcome.outputVariables);
        this.reportFlowSuccess();
        // Cleared only once the outcome has been reported.
        //
        // `_flowRecord` used to be nulled here as soon as `open()` resolved, which
        // looked harmless while the toast carried the diagnostic. It is not: the
        // row error needs it, so nulling it first meant "the flow did not complete"
        // and "returned a record with no key" were reported NOWHERE once the toast
        // stopped repeating them. Deliberately not in a `finally` -- the failing
        // paths above keep the record so their row error can render.
        if (!this._flowFailed) {
            this._flowRecord = null;
        }
    }

    /**
     * Re-reads one record by id.
     *
     * A read failure returns true rather than false: not being able to check is
     * not evidence that the record is gone, and refusing to run the action on a
     * transient Apex error would be worse than running it.
     */
    async recordStillExists(record) {
        const id = record?.Id || record?.[this.keyField];
        if (!id || this.isUserDefinedObject) {
            return true;
        }
        try {
            const fetched = await getRecordsByIds({
                objectApiName: this.objectApiName,
                fieldPaths: this._columnPaths,
                recordIds: [String(id)]
            });
            return Array.isArray(fetched) && fetched.length > 0;
        } catch {
            return true;
        }
    }

    /**
     * Launches a header action's flow on the ticked rows: in the modal for a
     * screen flow, in Apex for an autolaunched one. Afterward the rows come from
     * the flow's returned collection, or are re-read.
     */
    async openHeaderFlow(records) {
        this._flowRecord = null;
        if (!this.rowActionFlowApiName) {
            this.reportFlowError();
            return;
        }
        this._flowFailed = false;
        this._flowErrorDetail = null;
        this._flowDeletedCount = 0;
        this._lastDeletedRecord = null;
        this._headerBusy = true;
        try {
            // Its declared variables decide what each input gets.
            await this.headerVariablesFor(this.rowActionFlowApiName);
            let outputs;
            if (this.isHeadlessFlowAction) {
                this._isRunningFlow = true;
                const result = await runFlowForRecords({
                    flowApiName: this.rowActionFlowApiName,
                    objectApiName: this.isUserDefinedObject ? null : this.objectApiName,
                    recordsJson: JSON.stringify(records),
                    recordVariable: this.acceptsInput(this.rowActionFlowRecordVariable)
                        ? this.rowActionFlowRecordVariable
                        : null,
                    idVariable: this.acceptsInput(this.rowActionFlowIdVariable) ? this.rowActionFlowIdVariable : null,
                    recordIds: this.keysOf(records)
                });
                outputs = Object.entries(result || {}).map(([name, value]) => ({ name, value }));
            } else {
                const outcome = await FgridFlowActionModal.open({
                    size: String(this.rowActionFlowModalSize || "Medium").toLowerCase(),
                    label: this.flowModalHeader,
                    headerLabel: this.flowModalHeader,
                    description: "Header action flow",
                    flowApiName: this.rowActionFlowApiName,
                    flowInputVariables: this.buildHeaderFlowInputs(records),
                    disableClose: this.rowActionFlowPreventClose
                });
                if (!outcome) {
                    return;
                }
                if (outcome.status === "ERROR") {
                    this.reportFlowError();
                    return;
                }
                outputs = outcome.outputVariables;
            }
            const returned = this.readReturnedRecords(outputs);
            if (returned) {
                returned.forEach((record) => this.upsertRecord(record));
            }
            await this.reconcileRows(records, Boolean(returned));
            this.reportFlowSuccess();
        } catch (error) {
            this.reportFlowError(error?.body?.message);
        } finally {
            this._headerBusy = false;
            this._isRunningFlow = false;
            this._activeHeaderAction = null;
        }
    }

    /**
     * Header flow inputs. A collection variable gets every ticked row; a single
     * one gets a value only when exactly one row is ticked. A Text record
     * variable -- all a user-defined row can use -- gets them as one JSON array.
     */
    buildHeaderFlowInputs(records) {
        const inputs = [];
        const kindOf = (name, configured) => {
            const declared = this.flowVariables.find((variable) => variable?.apiName === name);
            return {
                isCollection: declared ? Boolean(declared.isCollection) : Boolean(configured),
                wantsSObject: declared ? declared.dataType === SOBJECT_DATA_TYPE : !this.isUserDefinedObject
            };
        };
        const action = this.activeRowAction || {};

        const recordName = this.rowActionFlowRecordVariable;
        if (this.acceptsInput(recordName)) {
            const kind = kindOf(recordName, action.flowRecordIsCollection);
            if (!kind.wantsSObject) {
                inputs.push({ name: recordName, type: "String", value: JSON.stringify(records) });
            } else if (kind.isCollection) {
                inputs.push({ name: recordName, type: "SObject", value: records });
            } else if (records.length === 1) {
                inputs.push({ name: recordName, type: "SObject", value: records[0] });
            }
        }

        const idName = this.rowActionFlowIdVariable;
        if (this.acceptsInput(idName)) {
            const ids = this.keysOf(records);
            if (kindOf(idName, action.flowIdIsCollection).isCollection) {
                inputs.push({ name: idName, type: "String", value: ids });
            } else if (ids.length === 1) {
                inputs.push({ name: idName, type: "String", value: ids[0] });
            }
        }
        return inputs;
    }

    /** Each row's Id, or its key when it has none -- what a header flow's Id variable gets. */
    keysOf(records) {
        return records
            .map((record) => record?.Id || record?.[this.keyField])
            .filter((id) => id !== undefined && id !== null && id !== "")
            .map(String);
    }

    /** The records a header flow handed back in its record variable, or null. */
    readReturnedRecords(outputVariables) {
        const name = this.rowActionFlowRecordVariable;
        const output = (Array.isArray(outputVariables) ? outputVariables : []).find(
            (candidate) => name && candidate?.name === name && candidate?.value
        );
        if (!output) {
            return null;
        }
        const value = output.value;
        const list = typeof value === "string" || Array.isArray(value) ? parseRecordJson(value) : [value];
        const records = list.filter((record) => record && typeof record === "object");
        return records.length ? records : null;
    }

    /** Runs an autolaunched flow and applies whatever it returns. */
    async runHeadlessFlow(record) {
        this._isRunningFlow = true;
        try {
            const outputs = await runFlow({
                flowApiName: this.rowActionFlowApiName,
                objectApiName: this.objectApiName,
                recordJson: JSON.stringify(record),
                recordVariable: this.acceptsInput(this.rowActionFlowRecordVariable)
                    ? this.rowActionFlowRecordVariable
                    : null,
                idVariable: this.acceptsInput(this.rowActionFlowIdVariable) ? this.rowActionFlowIdVariable : null,
                recordId: record?.Id || record?.[this.keyField]
            });

            // Apex returns a name-keyed map; the shared handler works on the
            // {name, value} shape lightning-flow emits.
            const asVariables = Object.entries(outputs || {}).map(([name, value]) => ({ name, value }));
            await this.applyFlowResult(record, asVariables);
            this.reportFlowSuccess();
        } catch (error) {
            // The ONE case that keeps a detail line. `error.body.message` is the
            // flow's own fault text, wrapped by FlowGridController -- the only
            // error message here the grid does not author. Undefined when Apex
            // sends none, which correctly leaves the row error title-only.
            this.reportFlowError(error?.body?.message);
        } finally {
            this._isRunningFlow = false;
            // Kept on failure so the row error can render -- the flow's own fault
            // message is the most useful diagnostic the grid ever gets, and the
            // `finally` was discarding the record it needs to be attached to.
            if (!this._flowFailed) {
                this._flowRecord = null;
            }
        }
    }

    /**
     * Folds a completed flow's result back into the grid.
     *
     * Shared by both launch paths so a screen flow and an autolaunched flow are
     * handled identically once they have finished.
     */
    async applyFlowResult(record, outputVariables) {
        // The actioned record was published on click, so nothing to report here.
        const patch = this.readFlowResult(outputVariables);
        if (patch) {
            this.upsertRecord(patch);
        }
        await this.reconcileRow(record, Boolean(patch));
    }

    /**
     * Re-reads the actioned row from the database and reconciles the grid.
     *
     * One query, three outcomes:
     *   gone                       - the flow deleted it, so remove the row and
     *                                report it through Removed Records
     *   returned, flow gave nothing - the flow changed the record without handing
     *                                it back, which is what happens when only the
     *                                Id was passed and the flow did its own DML.
     *                                The fetched values are the refresh.
     *   returned, flow gave a patch - trust the patch and ignore the fetch. The
     *                                patch may be an unsaved edit, and the
     *                                database would overwrite it with stale values.
     *
     * @param record the row the action ran on
     * @param hadPatch whether the flow returned usable data
     */
    async reconcileRow(record, hadPatch) {
        await this.reconcileRows([record], hadPatch);
    }

    /** `reconcileRow` for several rows, in one query. */
    async reconcileRows(records, hadPatch) {
        const idOf = (record) => record?.Id || record?.[this.keyField];
        const withIds = records.filter((record) => idOf(record));
        if (this.isUserDefinedObject || !this.objectApiName || !withIds.length) {
            return;
        }

        let fetched;
        try {
            fetched = await getRecordsByIds({
                objectApiName: this.objectApiName,
                fieldPaths: this._columnPaths,
                recordIds: withIds.map((record) => String(idOf(record)))
            });
        } catch {
            // Not being able to re-read is never a reason to drop or rewrite a row.
            return;
        }
        const list = Array.isArray(fetched) ? fetched : [];

        const deleted = [];
        withIds.forEach((record) => {
            // One row: whatever came back is it, as it always was.
            const current =
                withIds.length === 1
                    ? list[0]
                    : list.find((candidate) => String(candidate?.Id) === String(idOf(record)));
            if (current) {
                if (!hadPatch) {
                    this.upsertRecord({ ...current, [this.keyField]: record[this.keyField] });
                } else if (this.rowActionFlowSavesChanges) {
                    this.settleSavedEdits(record?.[this.keyField], current);
                }
                return;
            }
            const key = record?.[this.keyField];
            if (key === undefined || key === null || this._removedKeys.some((seen) => String(seen) === String(key))) {
                return;
            }
            deleted.push(record);
        });
        if (!deleted.length) {
            return;
        }

        const gone = new Set(deleted.map((record) => String(record[this.keyField])));
        this._removedKeys = [...this._removedKeys, ...deleted.map((record) => record[this.keyField])];
        this._selectedKeys = this._selectedKeys.filter((selected) => !gone.has(String(selected)));
        this._flowDeletedCount += deleted.length;
        this._lastDeletedRecord = deleted[deleted.length - 1];
        // Deleted in Salesforce, so an unsaved edit to it can never be saved.
        deleted.forEach((record) => this.takeDraft(record[this.keyField]));
        this.publishRemoval();
        this.publishEdits();
        this.publishSelection();
    }

    /**
     * Extracts the changed data from the flow's outputs.
     *
     * Accepts either shape, because edit flows are written both ways:
     *   - a whole record in the configured output variable, or
     *   - individual field values named after the grid's columns
     *
     * @returns {object|null} a record-shaped patch, or null when nothing usable
     *          came back
     */
    readFlowResult(outputVariables) {
        const outputs = Array.isArray(outputVariables) ? outputVariables : [];
        if (!outputs.length) {
            return null;
        }

        // The launched flow returns the edited record in the same variable it was
        // handed, which is how a Flow SObject variable marked for input and output
        // behaves.
        const recordName = this.rowActionFlowRecordVariable;
        const recordOutput = outputs.find((output) => recordName && output?.name === recordName && output?.value);
        if (recordOutput) {
            // Matched by name but unreadable — a malformed JSON string — falls
            // through to the field-level outputs below rather than losing the
            // result outright.
            const returned = readReturnedRecord(recordOutput.value);
            if (returned) {
                return returned;
            }
        }

        // Fall back to field-level outputs whose names match displayed columns.
        const byLowerName = new Map(this._columnPaths.map((path) => [path.toLowerCase(), path]));
        const patch = {};
        outputs.forEach((output) => {
            const path = byLowerName.get(String(output?.name || "").toLowerCase());
            if (path && output.value !== undefined) {
                patch[path] = output.value;
            }
        });
        if (!Object.keys(patch).length) {
            return null;
        }
        // Carry the key so the patch can be matched to its row.
        return { ...patch, [this.keyField]: this._flowRecord?.[this.keyField] };
    }

    /**
     * Upserts a record into the working collection, matched on keyField.
     *
     * Update when the key is already present, insert when it is not, which is
     * what "upsert by key" meant in the helper component this replaces.
     */
    upsertRecord(record) {
        const key = record?.[this.keyField] ?? this._flowRecord?.[this.keyField];
        if (key === undefined || key === null || key === "") {
            // No detail: a flow returning an unkeyed record is a flow-design
            // problem, and naming the key field tells a visitor nothing.
            this.reportFlowError();
            return;
        }

        const existing = this.allKnownRecords.find((candidate) => candidate?.[this.keyField] === key);
        if (!existing) {
            this._addedRecords = [...this._addedRecords, { ...record, [this.keyField]: key }];
        } else {
            // Measured against the BASELINE, never against allKnownRecords.
            //
            // allKnownRecords already has the pending edits applied, so comparing to it
            // asked "is this different from what I last typed" instead of "is this
            // different from what we started with". Editing a cell and then putting the
            // original value back therefore registered as another change and the record
            // stayed flagged as edited for good — visible immediately with auto-save,
            // where every keystroke commits.
            const baseline = this.baselineRecord(key);
            const merged = { ...(this._editsByKey[key] || {}) };
            Object.keys(record).forEach((field) => {
                // `attributes` is the SObject envelope Flow and Apex attach; it is
                // not a field and would otherwise register as an edit every time.
                if (field === this.keyField || field === "attributes") {
                    return;
                }
                merged[field] = record[field];
            });

            // Anything now equal to the baseline is no longer an edit, so it leaves the
            // pending set — and a record with nothing left drops out entirely rather
            // than lingering with a full set of unchanged values.
            const pending = {};
            Object.keys(merged).forEach((field) => {
                if (!sameValue(baseline?.[field], merged[field])) {
                    pending[field] = merged[field];
                }
            });

            const next = { ...this._editsByKey };
            if (Object.keys(pending).length) {
                next[key] = pending;
            } else {
                delete next[key];
            }
            this._editsByKey = next;
        }

        this.publishEdits();
        this.publishRemoval();
        this.publishSelection();
    }

    /* ------------------------------------------------------------------ *
     * Inline editing
     * ------------------------------------------------------------------ */

    /** Pending edits, handed back to the datatable so it can show its bar. */
    get draftValues() {
        return this._draftValues;
    }

    /**
     * Tracks in-progress edits so the datatable's Cancel/Save bar stays visible.
     *
     * The datatable would manage its own drafts if `draft-values` were never
     * bound, but then there is no way to clear them after a save — the bar would
     * sit there implying unsaved work that has already been applied.
     *
     * MERGE, NEVER REPLACE. `cellchange` reports only the cell that just changed,
     * not the accumulated draft set. Assigning it wholesale therefore threw away
     * every earlier edit the moment a second cell was touched — and because
     * `draft-values` is bound straight back to the table, the first cell visibly
     * reverted too. Drafts are merged per row so editing three cells leaves three
     * fields pending on one draft record.
     */
    handleCellChange(event) {
        const incoming = event.detail?.draftValues || [];
        if (!incoming.length) {
            return;
        }

        // Auto-save: commit and keep nothing pending, so the Cancel/Save buttons have
        // no reason to appear. Deliberately no undo — that is what Cancel was for, and
        // an admin choosing this has chosen immediacy over it.
        if (this.autoSaveEdits) {
            incoming.forEach((draft) => {
                const key = draft?.[this.keyField];
                if (key !== null && key !== undefined && key !== "") {
                    this.upsertRecord(this.normalizeDraft(draft));
                }
            });
            this._draftValues = [];
            return;
        }

        const merged = this._draftValues.map((draft) => ({ ...draft }));
        incoming.forEach((draft) => {
            const key = draft?.[this.keyField];
            const existing =
                key === null || key === undefined
                    ? undefined
                    : merged.find((candidate) => candidate[this.keyField] === key);
            if (existing) {
                Object.assign(existing, draft);
            } else {
                merged.push({ ...draft });
            }
        });
        this._draftValues = merged;
    }

    /**
     * Commits inline edits into the grid's working collection.
     *
     * Each draft arrives as `{ [keyField]: key, Field: value }`, which is the same
     * shape a row-action flow hands back, so `upsertRecord` does the work — it
     * already keeps only fields that genuinely differ and publishes the outputs.
     *
     * Nothing is written to the database here. Flow Grid never performs DML; the
     * calling flow commits `outputEditedRecords` if it wants the change persisted.
     */
    handleInlineSave(event) {
        const drafts = event.detail?.draftValues || [];
        drafts.forEach((draft) => {
            const key = draft?.[this.keyField];
            if (key !== null && key !== undefined && key !== "") {
                this.upsertRecord(this.normalizeDraft(draft));
            }
        });
        // Clearing drafts dismisses the bar; the edits now live in _editsByKey and
        // are rendered through allKnownRecords.
        this._draftValues = [];

        if (this.navigateNextOnSave && this.canNavigateNext) {
            this.dispatchEvent(new FlowNavigationNextEvent());
        }
    }

    /**
     * True when the screen this grid is on actually offers a Next action.
     *
     * `availableActions` is Flow's own list of the navigation the current screen
     * permits, and NEXT is absent on a flow's last screen -- where it is FINISH
     * instead. Dispatching FlowNavigationNextEvent there is a no-op the runtime
     * complains about, so the admin's "navigate next on save" setting would appear
     * to do nothing while also logging noise.
     *
     * Permissive when the list is empty. Flow populates it, but a grid rendered
     * outside a flow screen -- an App Builder page, a unit test -- has no list at
     * all, and refusing to navigate is the worse default: it would silently disable
     * a configured behavior rather than attempt it.
     */
    get canNavigateNext() {
        const actions = this.availableActions;
        return !Array.isArray(actions) || !actions.length || actions.includes("NEXT");
    }

    /** Discards pending edits without touching the working collection. */
    handleInlineCancel() {
        this._draftValues = [];
        // Including a removed row's, so Undo cannot bring back an edit canceled here.
        this._parkedDrafts = {};
    }

    /**
     * Moves a row action's already-saved changes out of the pending set.
     *
     * Only runs when the admin has said the launched flow does its own DML, and even
     * then it does not take their word for it: each pending field is compared against
     * the record as re-read from the database. A field that matches was genuinely
     * saved and moves to the display-only overlay; one that does not is still pending
     * and stays in Edited Records. So a flow that saves some fields and returns others
     * reports exactly the unsaved remainder rather than all or nothing.
     */
    settleSavedEdits(key, current) {
        const pending = this._editsByKey[key];
        if (!pending) {
            return;
        }
        const stillPending = {};
        const saved = {};
        Object.keys(pending).forEach((field) => {
            if (sameValue(current[field], pending[field])) {
                saved[field] = pending[field];
            } else {
                stillPending[field] = pending[field];
            }
        });
        if (!Object.keys(saved).length) {
            return;
        }

        const nextEdits = { ...this._editsByKey };
        if (Object.keys(stillPending).length) {
            nextEdits[key] = stillPending;
        } else {
            delete nextEdits[key];
        }
        this._editsByKey = nextEdits;
        this._savedByKey = { ...this._savedByKey, [key]: { ...(this._savedByKey[key] || {}), ...saved } };
        this.publishEdits();
    }

    /**
     * The record as it stood before any pending edit, for deciding what changed.
     *
     * Source or added record, with the display-only saved overlay applied — a value a
     * row-action flow has already committed to the database is part of what we started
     * with, not something still pending.
     */
    baselineRecord(key) {
        const source =
            this.sourceRecords.find((candidate) => candidate?.[this.keyField] === key) ||
            this._addedRecords.find((candidate) => candidate?.[this.keyField] === key);
        if (!source) {
            return null;
        }
        const saved = this._savedByKey[key];
        return saved ? { ...source, ...saved } : source;
    }

    /**
     * Converts a draft into the shape the record stores.
     *
     * A multi-select picklist is edited with a checkbox group, whose value is an
     * array, while Salesforce stores the field as a `;`-delimited string. Writing
     * the array straight through would put an array into a text field and make
     * every subsequent comparison report a change.
     *
     * Also drops the synthetic option-list and selected-array fields, which exist
     * only to feed the edit cell and are not fields on the record.
     */
    normalizeDraft(draft) {
        const fieldByColumnKey = this.fieldByColumnKey;
        const multiFields = new Set(
            this.columns.filter((column) => column.fgridIsMultiPicklist).map((column) => column.fieldName)
        );
        const normalized = {};
        Object.keys(draft).forEach((key) => {
            // The key field and anything without a columnKey pass through unchanged.
            const field = fieldByColumnKey.get(key) || key;
            if (field.endsWith(PICKLIST_SELECTED_SUFFIX)) {
                return;
            }
            if (multiFields.has(field)) {
                normalized[field] = joinMultiPicklist(draft[key]);
            } else {
                normalized[field] = draft[key];
            }
        });
        return normalized;
    }

    /**
     * The column the datatable should draw its arrow on, and which way.
     *
     * Deliberately NOT the `sortedBy` / `sortDirection` output properties, even
     * though they hold the same values. Those belong to Flow: it owns them, may
     * write them back on its own schedule, and an outputOnly property is not a
     * dependable place to keep view state. Binding the table to them meant the
     * table could not see its own current direction, so every click reported `asc`
     * and the sort would never invert.
     */
    get tableSortedBy() {
        return this._tableSortedBy;
    }

    get tableSortDirection() {
        return this._sortDirection;
    }

    handleSort(event) {
        const { fieldName, columnKey, sortDirection } = event.detail;

        // MATCH ON columnKey, NOT fieldName. Our columns carry a columnKey, and the
        // datatable then identifies them by it — the sort event reports both, and
        // `sorted-by` has to be echoed back as the columnKey or the table never
        // recognises the column as sorted. It then refuses to flip: the second click
        // produced no event at all, so a grid could only ever sort ascending.
        //
        // Exactly the trap inline editing hit, where drafts arrive keyed by columnKey
        // (see normalizeDraft). Any state the datatable keys per column belongs to
        // columnKey once columnKey exists.
        const column =
            this.columns.find((candidate) => candidate.columnKey === columnKey) ||
            this.columns.find((candidate) => candidate.fieldName === fieldName);

        // Sort on what the column SHOWS, not on what it stores. A link column would
        // otherwise order rows by record id via its generated URL, and a lookup by the
        // parent's Id rather than the parent's name.
        this._sortField = column?.fgridTextField || column?.fgridLinkFor || column?.fieldName || fieldName;
        this._sortDirection = sortDirection;
        this._tableSortedBy = columnKey || fieldName;

        // The flow gets the field an admin would recognize, never the generated URL
        // field a linked column sorts through.
        this.publish("sortedBy", this._sortField);
        this.publish("sortDirection", sortDirection);
        this.resetVisibleRows();
    }

    /* ------------------------------------------------------------------ *
     * Flow contract
     * ------------------------------------------------------------------ */

    /**
     * Flow calls this before advancing the screen.
     *
     * @returns {{isValid: boolean, errorMessage: string}} Flow validation result
     */
    @api
    validate() {
        const required = this.requiredSelectionCount;
        if (required > 0 && this._selectedKeys.length < required) {
            this._touched = true;
            return {
                isValid: false,
                errorMessage:
                    required === 1
                        ? "Select at least one row to continue."
                        : `Select at least ${required} rows to continue.`
            };
        }
        return { isValid: true };
    }

    /**
     * Applies `preSelectedRecords` to the grid, reactively.
     *
     * Upstream is authoritative: when the incoming preselection genuinely
     * changes, it replaces whatever the user had selected. Between real changes
     * the user's own selection is left alone.
     *
     * The guard is a content signature, not "is anything selected". The earlier
     * `if (this._selectedKeys.length) return` meant a user who deselected
     * everything had the preselection silently restored the next time the
     * collection was reassigned — their deliberate "select nothing" was
     * indistinguishable from "not seeded yet".
     *
     * Unset and empty differ. `undefined`/`null` means the flow has no opinion,
     * so the selection is untouched; `[]` is a deliberate instruction to
     * deselect everything.
     */
    applyPreSelection() {
        const source = this.isUserDefinedObject
            ? parseRecordJson(this.preSelectedRecordsJson)
            : this.preSelectedRecords;
        if (!Array.isArray(source)) {
            return;
        }

        const keys = source.map((record) => record?.[this.keyField]).filter(Boolean);
        const signature = keys.join("~");
        if (this._preSelectionSignature === signature) {
            return;
        }
        this._preSelectionSignature = signature;
        this._selectedKeys = keys;
        this.publishSelection();
    }

    /**
     * Drops unsaved inline edits, because the incoming collection changed.
     *
     * Only the unsaved overlay goes. Removals and additions are the grid's own
     * committed state, not pending user input, so they survive.
     *
     * Silent by design: the behavior is documented in the Records property's
     * help text rather than announced with a banner the user cannot act on.
     */
    discardUnsavedEdits() {
        const hadEdits = Object.keys(this._editsByKey).length > 0;
        this._draftValues = [];
        this._parkedDrafts = {};
        if (!hadEdits) {
            return;
        }
        this._editsByKey = {};
        // The display-only overlay goes too. A recalculated collection is a fresh read
        // that already carries anything the database holds, and keeping the overlay
        // would mask a value the source has since changed back.
        this._savedByKey = {};
        this.publishEdits();
    }

    /** Publishes every selection-derived output in one pass. */
    publishSelection() {
        const keys = new Set(this._selectedKeys);
        const selected = this.remainingRecords.filter((record) => keys.has(record?.[this.keyField]));

        this.publish("outputSelectedRecords", this.isUserDefinedObject ? [] : selected);
        this.publish("outputSelectedRecord", !this.isUserDefinedObject && selected.length === 1 ? selected[0] : null);
        this.publish("outputSelectedRecordsJson", selected.length ? JSON.stringify(selected) : null);
        this.publish("selectedCount", selected.length);
        this.publish("selectedRowKey", selected.length === 1 ? selected[0]?.[this.keyField] : null);
        const ids = selected.map((record) => record?.[this.keyField]).filter((key) => key != null && key !== "");
        this.publish("outputSelectedRecordIds", ids.map(String));
        this.publish("selectedRecordIdsForQuery", ids.length ? ids.map(quoteForSoql).join(",") : null);
    }

    /**
     * Rows in the grid, removed ones excluded. Sent with the removal outputs,
     * never from the records setter: that runs before the component is
     * connected, and Flow does not hear an event dispatched then.
     */
    publishRecordCount() {
        this.publish("recordCount", this.remainingRecords.length);
    }

    /**
     * Publishes the record the most recent row action was performed on.
     *
     * Deliberately publishes a NEW object each time rather than the record
     * reference. This output is the hook for the pop-up-screen-flow pattern: a
     * sibling component on the same screen watches it and launches a subflow for
     * the actioned record. Flow only propagates a reactive output when it sees a
     * change, so re-publishing the same reference after the user actions the same
     * row twice would silently do nothing the second time. The component this
     * replaces spreads the row for the same reason.
     *
     * The source record is published rather than the flattened datatable row, so
     * the output carries only real fields — the flattened row also holds the
     * generated link URLs, which are not fields on the object.
     */
    /**
     * Reports the row the most recent action ran on.
     *
     * Publishes a new object each time rather than the record reference: this
     * output is the hook for a sibling component reacting to a row action, and
     * Flow only propagates a reactive output when it sees a change, so reusing
     * the reference would silently do nothing on a repeat action.
     */
    publishActioned(record) {
        const snapshot = { ...record };
        this.publish("outputActionedRecord", this.isUserDefinedObject ? null : snapshot);
        this.publish("outputActionedRecordJson", JSON.stringify(snapshot));

        // The single output above answers "which row just now", and is overwritten by
        // the next click — useful for reacting on the same screen, useless for
        // reporting afterwards. The collection answers "which rows in total". Repeats
        // collapse because it records WHICH rows were actioned, not how many clicks.
        const key = record?.Id ?? record?.[this.keyField];
        if (key === undefined || key === null || key === "") {
            return;
        }
        const id = String(key);
        if (!this._actionedKeys.includes(id)) {
            this._actionedKeys = [...this._actionedKeys, id];
            this.publish("outputActionedRecordIds", this._actionedKeys);
        }
    }

    /** Publishes the edited-records outputs. */
    publishEdits() {
        const edited = this.editedRecords;
        this.publish("outputEditedRecords", this.isUserDefinedObject ? [] : edited);
        this.publish("outputEditedRecordsJson", edited.length ? JSON.stringify(edited) : null);
        const changed = this.changedFieldRecords(edited);
        this.publish("outputEditedFields", this.isUserDefinedObject ? [] : changed);
        this.publish("outputEditedFieldsJson", changed.length ? JSON.stringify(changed) : null);
        this.publish("editedCount", edited.length);
    }

    /**
     * The edited records cut down to what changed, plus what identifies them: the
     * Id, which Update Records needs, and the key when it is another field. Saving
     * these leaves every untouched field as the database has it, so the save
     * cannot undo someone else's change to it.
     */
    changedFieldRecords(edited) {
        const keyField = this.keyField;
        return edited.map((record) => {
            const identity = {};
            if (record?.Id !== undefined) {
                identity.Id = record.Id;
            }
            identity[keyField] = record?.[keyField];
            return { ...identity, ...this._editsByKey[String(record?.[keyField])] };
        });
    }

    /** Publishes both sides of the removal split. */
    publishRemoval() {
        const removed = new Set(this._removedKeys);
        const removedRecords = this.sourceRecords.filter((record) => removed.has(record?.[this.keyField]));
        const remaining = this.remainingRecords;
        this.publishRecordCount();

        this.publish("outputRemovedRecords", this.isUserDefinedObject ? [] : removedRecords);
        this.publish("outputRemainingRecords", this.isUserDefinedObject ? [] : remaining);
        this.publish("outputRemovedRecordsJson", removedRecords.length ? JSON.stringify(removedRecords) : null);
        this.publish("outputRemainingRecordsJson", remaining.length ? JSON.stringify(remaining) : null);
        this.publish("removedCount", removedRecords.length);
    }

    /** Assigns a Flow output and mirrors it locally so getters stay in step. */
    publish(name, value) {
        this[name] = value;
        this.dispatchEvent(new FlowAttributeChangeEvent(name, value));
    }
}

/**
 * Compares two field values the way an admin would judge "did this change".
 *
 * Blank forms are treated as equivalent: a flow that clears a field may return
 * an empty string where the record held null, and reporting that as an edit
 * would be noise. Objects are compared structurally.
 */
function sameValue(before, after) {
    const blank = (value) => value === null || value === undefined || value === "";
    if (blank(before) && blank(after)) {
        return true;
    }
    if (blank(before) !== blank(after)) {
        return false;
    }
    if (typeof before === "object" || typeof after === "object") {
        return JSON.stringify(before) === JSON.stringify(after);
    }
    return String(before) === String(after);
}

/**
 * Builds a content fingerprint for an incoming record collection.
 *
 * Exists so "the collection changed" can be judged by VALUE rather than by array
 * identity. Flow hands over a freshly-built array on virtually every re-render,
 * so an identity check would report a change constantly — and the consequence of
 * a false positive here is discarding a user's unsaved inline edits.
 *
 * Field names are sorted so a differently-ordered but identical record does not
 * read as a change, and `attributes` — the SObject envelope Apex and Flow attach
 * — is excluded for the same reason it is excluded from edit detection.
 */
function recordSignature(records, fields) {
    if (!Array.isArray(records) || !records.length) {
        return "0";
    }
    // `fields` arrives already sorted and de-duplicated, so there is no per-record
    // sort and the cost is records x COLUMNS rather than records x every field the
    // Get happened to retrieve.
    const names = Array.isArray(fields) && fields.length ? fields : null;
    const parts = records.map((record) => {
        if (!record || typeof record !== "object") {
            return String(record);
        }
        if (!names) {
            // No columns configured yet. Length alone still catches a collection
            // being swapped, and there is nothing on screen to protect.
            return "";
        }
        return names.map((field) => `${field}=${signatureValue(record[field])}`).join(",");
    });
    // The field list is part of the signature: reconfiguring columns changes what
    // "the same data" means, and a stale comparison across two different bases would
    // read as a change that never happened.
    return `${records.length}|${names ? names.join(",") : ""}:${parts.join("~")}`;
}

/** Renders one field value for a signature, collapsing blank forms. */
function signatureValue(value) {
    if (value === null || value === undefined) {
        return "";
    }
    return typeof value === "object" ? JSON.stringify(value) : String(value);
}

/**
 * Reads the row a launched flow handed back.
 *
 * A flow given an SObject variable returns an object; one given a Text variable
 * — which is all a user-defined row can use — returns the JSON string it was
 * sent. Without this the second case fell through to the field-level outputs,
 * which never match the record variable's name, so the edit was silently lost
 * despite the help text promising it would come back.
 */
function readReturnedRecord(value) {
    if (typeof value === "string") {
        const parsed = parseRecordJson(value);
        return parsed.length ? parsed[0] : null;
    }
    if (Array.isArray(value)) {
        return value[0] || null;
    }
    return value && typeof value === "object" ? value : null;
}

/**
 * Reads a serialized record collection supplied by a Flow.
 *
 * Returns an empty list rather than throwing: a malformed string is an admin
 * configuration problem, and the empty state reports it better than a crash.
 */
function parseRecordJson(raw) {
    if (Array.isArray(raw)) {
        return raw;
    }
    if (typeof raw !== "string" || !raw.trim()) {
        return [];
    }
    try {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
            return parsed;
        }
        return parsed && typeof parsed === "object" ? [parsed] : [];
    } catch {
        return [];
    }
}

/** Flattens an Apex or wire error into one readable sentence. */
function reduceError(error) {
    if (!error) {
        return null;
    }
    if (Array.isArray(error.body)) {
        return error.body.map((entry) => entry.message).join(", ");
    }
    return error.body?.message || error.message || "Unable to load field information.";
}

/**
 * A key as a SOQL string literal: quoted, with backslashes and quotes escaped,
 * so a key that is not an Id cannot break or extend the query it lands in.
 */
function quoteForSoql(key) {
    return `'${String(key).replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`;
}
