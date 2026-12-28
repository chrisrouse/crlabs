/**
 * Renders one section of Flow Grid's configuration, from the descriptors in
 * `c/fgrid_propertySchema`.
 *
 * Rendered by both the narrow Flow Builder panel and the wide Grid Studio modal.
 * Neither owns a control definition, so the two surfaces cannot drift.
 *
 * This component is deliberately dumb: it renders values it is handed and emits
 * one normalized `propertychange` event. Deciding what a change means — moving a
 * generic type mapping, clearing dependents — stays in the editor.
 */
import { LightningElement, api } from "lwc";
import { retrievedFields } from "c/fgrid_recordSource";
import {
    resolveSection,
    DATA_TYPE_FOR,
    CONTROL,
    DIMENSION_UNITS,
    parseDimension,
    formatDimension
} from "c/fgrid_propertySchema";

export default class FgridPropertyControls extends LightningElement {
    /** Section descriptor from SECTIONS. */
    @api section;

    /** Flat map of property name to current value. */
    @api values = {};

    /** Flow `valueDataType` per property, for literal-or-reference pickers.
     *  Named `valueDataTypes`, not `dataTypes`: an @api named `dataTypes` maps to
     *  the `data-types` attribute, which collides with HTML dataset handling. The
     *  kit's own form avoids this the same way. */
    @api valueDataTypes = {};

    /** Object the field pickers resolve against. */
    @api objectApiName;

    /* Flow Builder context, forwarded to every kit picker. */
    @api builderContext;
    @api automaticOutputVariables;
    @api apiVersion;

    /** What option lists and visibility rules read beyond the values, such as
     *  the grid's groupable columns. Supplied by the Studio. */
    @api context;

    /**
     * What a field picker may offer, traced from the Records property.
     *
     * When the records come from a Get Records, only the fields it retrieves
     * are on the records, so only those are offered; and relationships never
     * are, since a Get Records does not return parent fields even when it
     * stores all fields. Any other source is left unrestricted, because it may
     * carry either. Uses the crlabs fork patch to the kit's field picker
     * (`available-fields`, and a `max-relationship-depth` of 0), recorded in
     * crlabs/flow-config-editor-kit/VENDOR.md.
     */
    get fieldScope() {
        return retrievedFields(this.values?.records, this.builderContext);
    }

    get pickerAvailableFields() {
        const { fields, fromGetRecords } = this.fieldScope;
        return fromGetRecords && fields ? JSON.stringify(fields) : "";
    }

    get pickerRelationshipDepth() {
        return this.fieldScope.fromGetRecords ? 0 : 5;
    }

    get controls() {
        if (!this.section) {
            return [];
        }
        return resolveSection(this.section, this.values || {}, this.context || {}).map((control) => ({
            ...control,
            dataType: this.valueDataTypes?.[control.property] ?? null
        }));
    }

    get hasControls() {
        return this.controls.length > 0;
    }

    get dimensionUnits() {
        return DIMENSION_UNITS;
    }

    /* ------------------------------------------------------------------ *
     * Handlers — each normalizes to one outbound event
     * ------------------------------------------------------------------ */

    handleCheckbox(event) {
        this.publish(event.target.dataset.property, event.target.checked, DATA_TYPE_FOR[CONTROL.CHECKBOX]);
    }

    /**
     * A whole number, or nothing.
     *
     * Blank clears the property rather than storing 0, because 0 and "not set" mean
     * different things here — a minimum of 0 is a deliberate "no minimum", while a
     * blank field is an unanswered question. Negatives and fractions are discarded;
     * the input's own `min` and `step` report them, and this makes sure a value that
     * slips past cannot reach the property.
     */
    handleInteger(event) {
        const raw = event.target.value;
        const property = event.target.dataset.property;
        if (raw === "" || raw === null || raw === undefined) {
            this.publish(property, null, DATA_TYPE_FOR[CONTROL.INTEGER]);
            return;
        }
        const parsed = Number(raw);
        if (!Number.isFinite(parsed) || parsed < 0) {
            return;
        }
        // Published as a STRING, matching what the kit's number input sends. Flow
        // stores a literal as text and declares the property as Integer, so it coerces
        // on the way into the component.
        this.publish(property, String(Math.trunc(parsed)), DATA_TYPE_FOR[CONTROL.INTEGER]);
    }

    /** A dual listbox reports the chosen values in order; saved as one JSON string.
     *  An empty list is never saved: the listbox shows its required error and the
     *  last list stays (Chris, 2026-12-28). */
    handleOrderedValues(event) {
        if (!event.detail.value?.length) {
            return;
        }
        this.publish(
            event.target.dataset.property,
            JSON.stringify(event.detail.value || []),
            DATA_TYPE_FOR[CONTROL.ORDERED_VALUES]
        );
    }

    handleSelect(event) {
        this.publish(event.target.dataset.property, event.detail.value, DATA_TYPE_FOR[CONTROL.SELECT]);
    }

    /** `c-flow-config-value-input` carries its own data type; the admin may have
     *  supplied a Flow reference instead of a literal. */
    handleValue(event) {
        const { name, newValue, newValueDataType } = event.detail;
        this.publish(name, newValue, newValueDataType);
    }

    /**
     * Number and unit are two inputs writing one string, so each reads the other
     * off the resolved control rather than off its sibling in the DOM.
     *
     * Clearing the number publishes null, which is what makes a blank Grid Height
     * mean "fit the rows" rather than "zero high".
     */
    handleDimensionNumber(event) {
        const property = event.target.dataset.property;
        const { unit } = this.dimensionFor(property);
        this.publish(property, formatDimension(event.target.value, unit), DATA_TYPE_FOR[CONTROL.DIMENSION]);
    }

    handleDimensionUnit(event) {
        const property = event.target.dataset.property;
        const { number } = this.dimensionFor(property);
        // Changing the unit with no number set stores nothing: "rem" alone is not
        // a length, and writing one would make a blank field look configured.
        this.publish(property, formatDimension(number, event.detail.value), DATA_TYPE_FOR[CONTROL.DIMENSION]);
    }

    dimensionFor(property) {
        return parseDimension(this.values?.[property]);
    }

    handleIcon(event) {
        this.publish(event.target.dataset.property, event.detail.value, DATA_TYPE_FOR[CONTROL.ICON]);
    }

    handleResource(event) {
        const { name, newValue, newValueDataType, resource } = event.detail;
        this.publish(name, newValue, newValueDataType || DATA_TYPE_FOR[CONTROL.RESOURCE], resource);
    }

    /** The row action list already emits the normalized shape; pass it straight on. */
    handleComponentChange(event) {
        event.stopPropagation();
        this.publish(event.detail.property, event.detail.value, event.detail.dataType || "String");
    }

    handleField(event) {
        const { name, newValue } = event.detail;
        this.publish(name, newValue, DATA_TYPE_FOR[CONTROL.FIELD]);
    }

    publish(property, value, dataType, resource = null) {
        this.dispatchEvent(
            new CustomEvent("propertychange", {
                detail: { property, value, dataType, resource }
            })
        );
    }

    /**
     * Lets the editor's inherited validate() reach controls that live in this
     * shadow root. Mirrors the pattern the kit's own form uses.
     */
    @api
    collectValidity(errorsByKey) {
        const found = [];
        this.template.querySelectorAll("[data-validatable]").forEach((control) => {
            const key = control.dataset.property;
            control.setCustomValidity?.(errorsByKey.get(key) || "");
            control.reportValidity?.();
            if (control.validationMessage && !errorsByKey.has(key)) {
                found.push({ key, errorString: control.validationMessage });
            }
        });
        return found;
    }
}
