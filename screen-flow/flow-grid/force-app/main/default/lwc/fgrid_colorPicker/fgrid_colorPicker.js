/**
 * Color control for every color setting in the column panel.
 *
 * The field is the SLDS Color Picker blueprint's summary, in our own markup:
 * https://www.lightningdesignsystem.com/2e1ef8501/p/67c0e9-color-picker
 * A swatch button and a hex field. The button opens a selector holding the
 * shared Foundations picker (c-cr-color-picker: Spectrum, Palette and Saved
 * colors), with opacity hidden because a cell color is solid. Cancel
 * discards, Done commits.
 *
 * NOT lightning-input type="color". Its Default tab is commented out in the
 * shipped component ("Remove until raptor tabset is supported") and it takes
 * no palette. Measured in repro/datatable-custom-color/.
 *
 * The selector opens INLINE, in the page flow under the swatch, rather than
 * floating. A floating version was built and failed twice in the org where
 * it passed in Jest: `position: fixed` lands relative to the Studio modal,
 * which has a transform, and the outside-click test misread every press.
 * lightning-input avoids both with the private lightning/positionLibrary,
 * which we cannot import. Inline cannot detach, drift or clip, and matches the
 * icon picker's Browse panel in the same drawer.
 *
 * Only an invalid hex is flagged. Whether a color reads well on the grid is
 * the admin's call, by decision.
 *
 * Emits `colorchange` with `detail.value` as `#rrggbb`, lower case, or ""
 * when the admin empties the hex field. Set `required` where no color is not
 * an answer (a rule without one is dropped); then an empty field is flagged
 * and nothing is emitted. `required` stays here, not on the shared picker,
 * which always holds a color.
 */
import { LightningElement, api } from "lwc";
import { normalizeHex } from "c/fgrid_formatRules";

/** What the popover starts on when nothing is set: the blueprint's own. */
const FALLBACK_COLOR = "#5679c0";

/** The SLDS guidance's own wording for a bad value. */
const INVALID_MESSAGE = "Invalid color code. Please enter a hex code like #FFFFFF.";

const REQUIRED_MESSAGE = "Choose a color. A rule needs one to show.";

export default class FgridColorPicker extends LightningElement {
    @api label;
    @api fieldLevelHelp;
    @api required = false;

    @api
    get value() {
        return this._value;
    }
    set value(next) {
        this._value = normalizeHex(next) || "";
        this.summaryText = this._value;
        this.summaryError = "";
    }

    _value = "";

    /** What the summary field shows, which may be a half-typed value. */
    summaryText = "";
    summaryError = "";

    isOpen = false;

    /** The color being chosen in the popover, committed only by Done. */
    draft = FALLBACK_COLOR;

    /* ------------------------------------------------------------------ *
     * Summary
     * ------------------------------------------------------------------ */

    /**
     * The chosen color, or a struck-through empty swatch when there is none.
     * It used to show FALLBACK_COLOR, a blue that was neither in the hex field
     * nor on the cell. The fallback is still where the popover starts.
     */
    get summarySwatchStyle() {
        return this._value ? `background: ${this._value}` : "";
    }

    get summarySwatchClass() {
        return this._value ? "slds-swatch" : "slds-swatch fgridColorPicker__swatch_none";
    }

    get summaryAssistiveText() {
        return `Choose a color. Current color: ${this._value || "none"}`;
    }

    get summaryClass() {
        return `slds-form-element slds-color-picker__summary${this.summaryError ? " slds-has-error" : ""}`;
    }

    handleSummaryInput(event) {
        this.summaryText = event.target.value;
    }

    /** `change`, not `input`: a finished answer, so a half-typed value is not
     *  flagged while it is still being typed. */
    handleSummaryChange(event) {
        if (!String(event.target.value ?? "").trim()) {
            this.summaryError = this.required ? REQUIRED_MESSAGE : "";
            if (!this.required) {
                this.commit("");
            }
            return;
        }
        const color = normalizeHex(event.target.value);
        if (!color) {
            this.summaryError = INVALID_MESSAGE;
            return;
        }
        this.summaryError = "";
        this.commit(color);
    }

    handleToggle() {
        if (this.isOpen) {
            this.close(false);
        } else {
            this.open();
        }
    }

    /* ------------------------------------------------------------------ *
     * Popover lifecycle
     * ------------------------------------------------------------------ */

    open() {
        this.draft = this._value || FALLBACK_COLOR;
        this.isOpen = true;
        // Focus moves into the selector once it has rendered, so Escape closes it.
        Promise.resolve().then(() => this.template.querySelector("section")?.focus());
    }

    close(focusButton = true) {
        this.isOpen = false;
        if (focusButton) {
            this.template.querySelector(".slds-color-picker__summary-button")?.focus();
        }
    }

    handlePopoverKeydown(event) {
        if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            this.close();
        }
    }

    handleCancel() {
        this.close();
    }

    handleDone() {
        this.commit(this.draft);
        this.close();
    }

    commit(color) {
        this.summaryText = color;
        if (color === this._value) {
            return;
        }
        this._value = color;
        this.dispatchEvent(new CustomEvent("colorchange", { detail: { value: color } }));
    }

    /** The shared picker sends "#rrggbb" only, since its opacity is hidden. */
    handlePanelChange(event) {
        event.stopPropagation();
        this.draft = normalizeHex(event.detail.value) || this.draft;
    }
}
