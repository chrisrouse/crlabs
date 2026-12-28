/**
 * Edits the Row Actions property: the list of actions a row offers.
 *
 * Each action has a type, a label, a name returned in Clicked Action Name, an
 * optional icon, and for a flow its own flow and input variables. The list is
 * stored as one JSON string, so a menu can hold any number of actions, each
 * pointed at a different flow.
 *
 * Settings that apply to every action -- the column's position and look, and
 * the modal and message wording shared by every flow -- stay ordinary
 * properties, edited beside this list.
 *
 * Emits the same `propertychange` shape as `c/fgrid_flowActionConfig`, whose
 * flow picker it embeds, so `c/fgrid_propertyControls` passes it straight on.
 */
import { LightningElement, api, wire } from "lwc";
import getFlowVariables from "@salesforce/apex/FlowGridController.getFlowVariables";
import {
    parseRowActions,
    parseHeaderActions,
    HEADER_ACTION_DEFAULT_LABELS,
    EXPORT_FORMATS,
    actionNameFrom,
    MENU_DISPLAYS,
    ROW_ACTION_DEFAULT_ICONS,
    ROW_ACTION_DEFAULT_LABELS
} from "c/fgrid_gridModel";
import { ROW_ACTION_TYPES, HEADER_ACTION_TYPES } from "c/fgrid_propertySchema";

const DRAG_TYPE = "application/x-fgrid-row-action";

/** The flow picker's property names, and where each lands on an action. */
const FLOW_FIELDS = {
    rowActionFlowApiName: "flowApiName",
    rowActionFlowLaunchMode: "flowLaunchMode",
    rowActionFlowRecordVariable: "flowRecordVariable",
    rowActionFlowIdVariable: "flowIdVariable"
};

const TYPE_LABELS = Object.fromEntries(
    [...ROW_ACTION_TYPES, ...HEADER_ACTION_TYPES].map((type) => [type.value, type.label])
);

/** Where each flow variable's collection flag is stored on an action. */
const COLLECTION_FLAGS = { flowRecordVariable: "flowRecordIsCollection", flowIdVariable: "flowIdIsCollection" };

export default class FgridRowActionList extends LightningElement {
    @api label = "Row Actions";

    /**
     * "row" for Row Actions; "header" for Header Actions, which act on the ticked
     * rows, take any number of actions, and record whether each flow variable
     * takes a collection.
     */
    @api
    get kind() {
        return this._kind;
    }
    set kind(next) {
        this._kind = next === "header" ? "header" : "row";
        this._items = this.parse(this._value);
    }
    _kind = "row";

    /** Row Action Display. Icon and Button show one action; a display with a menu shows them all. */
    @api display = "Icon";

    @api
    get value() {
        return this._value;
    }
    set value(next) {
        this._value = next;
        // Our own publish coming back: keep the list as it is, so an action
        // being edited stays open and in place.
        if (next === this._published) {
            return;
        }
        this._items = this.parse(next);
        this._editingIndex = null;
    }

    get isHeader() {
        return this._kind === "header";
    }

    parse(value) {
        return this.isHeader ? parseHeaderActions(value) : parseRowActions(value);
    }

    get defaultLabels() {
        return this.isHeader ? HEADER_ACTION_DEFAULT_LABELS : ROW_ACTION_DEFAULT_LABELS;
    }

    /** The icon a type falls back to; Remove Selected borrows Remove's. */
    defaultIcon(type) {
        return ROW_ACTION_DEFAULT_ICONS[type === "RemoveSelected" ? "Remove" : type];
    }

    get emptyText() {
        return this.isHeader
            ? "No header actions. Add one to act on the selected record(s)."
            : "No row actions. Add one to show it on each row.";
    }

    get flowHelp() {
        return this.isHeader
            ? "Select an active flow to run for the selected record(s)."
            : "Select an active flow to run for the clicked row.";
    }

    /* ----- the edited flow's variables, for a header action's collection flags ----- */

    get editingFlowApiName() {
        const item = this._items[this._editingIndex];
        return this.isHeader && item?.type === "Flow" && item.flowApiName ? item.flowApiName : undefined;
    }

    _variables = { for: null, list: [] };

    @wire(getFlowVariables, { flowApiName: "$editingFlowApiName" })
    wiredVariables({ data }) {
        if (!data) {
            return;
        }
        this._variables = { for: this.editingFlowApiName, list: data };
        this.syncCollectionFlags();
    }

    /** Stores each mapped variable's collection flag on the action being edited. */
    syncCollectionFlags() {
        const item = this._items[this._editingIndex];
        if (!this.isHeader || !item || item.flowApiName !== this._variables.for) {
            return;
        }
        const next = { ...item };
        Object.entries(COLLECTION_FLAGS).forEach(([variableField, flag]) => {
            const declared = this._variables.list.find((variable) => variable?.apiName === item[variableField]);
            if (declared?.isCollection) {
                next[flag] = true;
            } else {
                delete next[flag];
            }
        });
        if (
            Object.keys(COLLECTION_FLAGS).every(
                (field) => Boolean(next[COLLECTION_FLAGS[field]]) === Boolean(item[COLLECTION_FLAGS[field]])
            )
        ) {
            return;
        }
        this.updateEditing(() => next);
    }

    /** A note under each mapped variable on what it takes. */
    get variableNotes() {
        const item = this._items[this._editingIndex];
        if (!this.isHeader || item?.type !== "Flow" || item.flowApiName !== this._variables.for) {
            return [];
        }
        return Object.entries(COLLECTION_FLAGS)
            .filter(([variableField]) => item[variableField])
            .map(([variableField, flag]) => ({
                key: variableField,
                text: `${item[variableField]}: ${
                    item[flag]
                        ? "Takes a collection, so it gets every selected record."
                        : "Takes one record, so this button works only when one record is selected."
                }`
            }));
    }

    _value;
    _published;
    _items = [];
    _editingIndex = null;
    dropIndex = null;
    dropAfter = false;

    /* ------------------------------------------------------------------ *
     * The list
     * ------------------------------------------------------------------ */

    /** Any display with a menu, which is where a second action goes. */
    get allowsMany() {
        return this.isHeader || MENU_DISPLAYS.includes(this.display);
    }

    /** Icon and Menu, or Button and Menu: the first action is on the row, the rest in the menu. */
    get isCombined() {
        return !this.isHeader && (this.display === "IconMenu" || this.display === "ButtonMenu");
    }

    /** True when this action is drawn as an icon, so a blank icon falls back to the type's. */
    showsAsIcon(index) {
        if (this.isHeader) {
            return false;
        }
        const display = this.display || "Icon";
        return (display === "Icon" || display === "IconMenu") && index === 0;
    }

    get hasItems() {
        return this._items.length > 0;
    }

    get rows() {
        return this._items.map((item, index) => {
            const flow = item.type === "Flow" && item.flowApiName ? ` · ${item.flowApiName}` : "";
            let place = "";
            if (this.isCombined) {
                place = index === 0 ? " · On the row" : " · In the menu";
            }
            let rowClass = "actrow";
            if (this.dropIndex === index) {
                rowClass += this.dropAfter ? " actrow_drop-after" : " actrow_drop-before";
            }
            if (this._editingIndex === index) {
                rowClass += " actrow_editing";
            }
            return {
                key: `${index}-${item.name}`,
                index,
                label: item.label,
                meta: `${TYPE_LABELS[item.type]}${flow}${place}`,
                iconName: item.iconName || this.defaultIcon(item.type),
                rowClass,
                editTitle: `Edit ${item.label}. Drag, or press Alt and an arrow key, to move it.`,
                deleteLabel: `Delete ${item.label}`
            };
        });
    }

    /** Icon and Button can only show one, so a second has nowhere to go. */
    get addDisabled() {
        return !this.allowsMany && this._items.length >= 1;
    }

    get addHelp() {
        return this.addDisabled ? "Choose a display with a menu under Display as to offer more than one action." : null;
    }

    /* ------------------------------------------------------------------ *
     * The action being edited
     * ------------------------------------------------------------------ */

    get editing() {
        const item = this._items[this._editingIndex];
        if (!item) {
            return null;
        }
        return {
            ...item,
            isFlow: item.type === "Flow",
            isNext: this.isHeader && item.type === "Next",
            isExport: item.type === "Export",
            exportFormat: item.exportFormat || "Excel",
            requiresSelection: item.requiresSelection !== false,
            // Export's button falls back to its icon, where other header actions show none.
            iconPlaceholder:
                item.type === "Export" || this.showsAsIcon(this._editingIndex)
                    ? this.defaultIcon(item.type)
                    : "No icon",
            flowSavesChanges: Boolean(item.flowSavesChanges)
        };
    }

    get typeOptions() {
        return this.isHeader ? HEADER_ACTION_TYPES : ROW_ACTION_TYPES;
    }

    get exportFormatOptions() {
        return EXPORT_FORMATS;
    }

    /* ------------------------------------------------------------------ *
     * Validation, read by c-fgrid_property-controls
     * ------------------------------------------------------------------ */

    @api
    get validationMessage() {
        if (!this.allowsMany && this._items.length > 1) {
            return "Icon and Button show one action. Choose a display with a menu under Display as, or delete all but one action.";
        }
        const names = new Set();
        for (const item of this._items) {
            if (names.has(item.name)) {
                return `Two actions are named "${item.name}". Give each a different name.`;
            }
            names.add(item.name);
            if (item.type === "Flow" && !item.flowApiName) {
                return `Choose a flow for "${item.label}".`;
            }
            if (item.type === "Flow" && !item.flowRecordVariable && !item.flowIdVariable) {
                return `Enter a Record Input Variable, a Record ID Input Variable, or both for "${item.label}", so its flow knows ${
                    this.isHeader ? "which records are selected" : "which row was clicked"
                }.`;
            }
        }
        return "";
    }

    get hasValidationMessage() {
        return Boolean(this.validationMessage);
    }

    @api
    reportValidity() {
        const inner = [...this.template.querySelectorAll("[data-reportable]")];
        inner.forEach((control) => control.reportValidity?.());
        return !this.validationMessage;
    }

    /* ------------------------------------------------------------------ *
     * Handlers
     * ------------------------------------------------------------------ */

    handleAdd() {
        const type = this.isHeader ? "RemoveSelected" : "Remove";
        const label = this.defaultLabels[type];
        this._items = [...this._items, { type, label, name: this.uniqueName(actionNameFrom(label)) }];
        this._editingIndex = this._items.length - 1;
        this.publish();
    }

    handleEdit(event) {
        const index = Number(event.currentTarget.dataset.index);
        this._editingIndex = this._editingIndex === index ? null : index;
    }

    handleDone() {
        this._editingIndex = null;
    }

    handleDelete(event) {
        const index = Number(event.currentTarget.dataset.index);
        this._items = this._items.filter((_, at) => at !== index);
        if (this._editingIndex === index) {
            this._editingIndex = null;
        } else if (this._editingIndex > index) {
            this._editingIndex -= 1;
        }
        this.publish();
    }

    /**
     * A new type brings its own default label, unless the admin already wrote
     * one. A flow's settings go when the action stops being a flow, and an
     * export's when it stops being an export.
     */
    handleType(event) {
        const type = event.detail.value;
        this.updateEditing((item) => {
            const next = { ...item, type };
            if (item.label === this.defaultLabels[item.type]) {
                next.label = this.defaultLabels[type];
                next.name = this.followLabel(item, next.label);
            }
            if (type !== "Flow") {
                Object.values(FLOW_FIELDS).forEach((field) => delete next[field]);
                Object.values(COLLECTION_FLAGS).forEach((flag) => delete next[flag]);
                delete next.flowSavesChanges;
            }
            if (type !== "Next") {
                delete next.requiresSelection;
            }
            if (type !== "Export") {
                delete next.exportFormat;
                delete next.exportFileName;
            }
            return next;
        });
    }

    /** The name follows the label until the admin types a name of their own. */
    handleLabel(event) {
        const label = event.target.value;
        this.updateEditing((item) => ({ ...item, label, name: this.followLabel(item, label) }));
    }

    handleName(event) {
        const name = String(event.target.value ?? "").trim();
        this.updateEditing((item) => ({ ...item, name: name || actionNameFrom(item.label) }));
    }

    handleIcon(event) {
        const iconName = event.detail.value || null;
        this.updateEditing((item) => ({ ...item, iconName }));
    }

    handleFlowConfig(event) {
        event.stopPropagation();
        const field = FLOW_FIELDS[event.detail.property];
        if (!field) {
            return;
        }
        this.updateEditing((item) => ({ ...item, [field]: event.detail.value || null }));
        this.syncCollectionFlags();
    }

    handleRequiresSelection(event) {
        const checked = event.target.checked;
        this.updateEditing((item) => ({ ...item, requiresSelection: checked }));
    }

    handleExportFormat(event) {
        const exportFormat = event.detail.value;
        this.updateEditing((item) => ({ ...item, exportFormat }));
    }

    handleExportFileName(event) {
        const exportFileName = event.target.value;
        this.updateEditing((item) => ({ ...item, exportFileName }));
    }

    handleSavesChanges(event) {
        const checked = event.target.checked;
        this.updateEditing((item) => ({ ...item, flowSavesChanges: checked }));
    }

    /* ----- reordering: by drag, or Alt with an arrow key ----- */

    handleDragStart(event) {
        event.dataTransfer.setData(DRAG_TYPE, event.currentTarget.dataset.index);
        event.dataTransfer.effectAllowed = "move";
    }

    handleDragOver(event) {
        if (![...(event.dataTransfer?.types || [])].includes(DRAG_TYPE)) {
            return;
        }
        event.preventDefault();
        event.dataTransfer.dropEffect = "move";
        const rect = event.currentTarget.getBoundingClientRect();
        this.dropIndex = Number(event.currentTarget.dataset.index);
        this.dropAfter = event.clientY > rect.top + rect.height / 2;
    }

    handleDragLeave(event) {
        if (!event.currentTarget.contains(event.relatedTarget)) {
            this.dropIndex = null;
        }
    }

    handleDrop(event) {
        event.preventDefault();
        const from = Number(event.dataTransfer.getData(DRAG_TYPE));
        const target = Number(event.currentTarget.dataset.index);
        const after = this.dropAfter;
        this.dropIndex = null;
        if (!Number.isInteger(from) || from === target) {
            return;
        }
        const moving = this._items[from];
        const rest = this._items.filter((_, at) => at !== from);
        const at = rest.indexOf(this._items[target]) + (after ? 1 : 0);
        rest.splice(at, 0, moving);
        this.moveTo(rest);
    }

    handleDragEnd() {
        this.dropIndex = null;
    }

    handleRowKeydown(event) {
        if (!event.altKey || (event.key !== "ArrowUp" && event.key !== "ArrowDown")) {
            return;
        }
        event.preventDefault();
        const from = Number(event.currentTarget.dataset.index);
        const to = from + (event.key === "ArrowUp" ? -1 : 1);
        if (to < 0 || to >= this._items.length) {
            return;
        }
        const next = [...this._items];
        [next[from], next[to]] = [next[to], next[from]];
        this.moveTo(next);
        // Focus follows the action to its new place once the list re-renders.
        Promise.resolve().then(() => this.template.querySelector(`.actrow__main[data-index="${to}"]`)?.focus());
    }

    /* ------------------------------------------------------------------ *
     * Helpers
     * ------------------------------------------------------------------ */

    /** Reorders, keeping the action being edited open wherever it lands. */
    moveTo(items) {
        const editing = this._items[this._editingIndex];
        this._items = items;
        this._editingIndex = editing ? items.indexOf(editing) : null;
        this.publish();
    }

    updateEditing(change) {
        const index = this._editingIndex;
        if (!this._items[index]) {
            return;
        }
        this._items = this._items.map((item, at) => (at === index ? change(item) : item));
        this.publish();
    }

    /** The name made from the label, while the name is still the one made from the old label. */
    followLabel(item, label) {
        const madeFromLabel = !item.name || item.name === actionNameFrom(item.label);
        return madeFromLabel ? this.uniqueName(actionNameFrom(label) || item.name, item) : item.name;
    }

    uniqueName(base, except) {
        const taken = new Set(this._items.filter((item) => item !== except).map((item) => item.name));
        let name = base || "action";
        for (let suffix = 2; taken.has(name); suffix++) {
            name = `${base}_${suffix}`;
        }
        return name;
    }

    publish() {
        const value = this._items.length ? JSON.stringify(this._items.map(withoutBlanks)) : null;
        this._published = value;
        this._value = value;
        this.dispatchEvent(
            new CustomEvent("propertychange", {
                detail: { property: this.isHeader ? "headerActions" : "rowActions", value, dataType: "String" }
            })
        );
    }
}

/** Drops unset settings, so the stored JSON holds only what was chosen. */
function withoutBlanks(item) {
    return Object.fromEntries(
        Object.entries(item).filter(
            // Requires Selected Rows defaults on, so its false is the one worth keeping.
            ([key, value]) =>
                value !== null &&
                value !== undefined &&
                value !== "" &&
                (value !== false || key === "requiresSelection")
        )
    );
}
