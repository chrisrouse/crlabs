/**
 * A date condition's value: a specific date, or a relative date as a list view
 * or report takes one ("Today", "Last 90 days").
 *
 * The value is one string, a `YYYY-MM-DD` date or a SOQL date literal such as
 * `TODAY` or `LAST_N_DAYS:90`, so a rule or filter stores it like any other
 * value. Emits `change` with `detail.value`, which is "" until the choice is
 * complete (a date picked, or a number given for "Last n days").
 */
import { LightningElement, api } from "lwc";
import { RELATIVE_DATES, parseRelativeDate } from "c/fgrid_gridModel";

const SPECIFIC = "SPECIFIC";

const OPTIONS = [
    { label: "Specific date", value: SPECIFIC },
    ...RELATIVE_DATES.map(({ label, value }) => ({ label, value }))
];

export default class FgridDateValue extends LightningElement {
    @api label = "Value";

    /** Passed to the first control, e.g. "label-hidden" in a compact row. */
    @api variant = "standard";

    /** Disables every control, e.g. for an operator that takes no value. */
    @api disabled = false;

    @api
    get value() {
        return this._value;
    }
    set value(next) {
        this._value = next ?? "";
        const relative = parseRelativeDate(this._value);
        if (relative) {
            this.mode = relative.option.value;
            this.count = relative.count ?? "";
            return;
        }
        // An incomplete "Last n days" emits "", which must not throw the choice
        // away while the admin is still typing the number.
        if (this._value === "" && this.mode !== SPECIFIC) {
            return;
        }
        this.mode = SPECIFIC;
        this.date = this._value;
    }

    _value = "";
    mode = SPECIFIC;
    date = "";
    count = "";
    options = OPTIONS;

    get isSpecific() {
        return this.mode === SPECIFIC;
    }

    get takesNumber() {
        return Boolean(RELATIVE_DATES.find((option) => option.value === this.mode)?.takesNumber);
    }

    // Each handler stops the inner control's own change event, which is
    // composed, so the parent hears only this component's value.
    handleMode(event) {
        event.stopPropagation();
        this.mode = event.detail.value;
        this.emit();
    }

    handleDate(event) {
        event.stopPropagation();
        this.date = event.target.value ?? "";
        this.emit();
    }

    handleCount(event) {
        event.stopPropagation();
        this.count = event.target.value ?? "";
        this.emit();
    }

    emit() {
        let value;
        if (this.isSpecific) {
            value = this.date || "";
        } else if (this.takesNumber) {
            const count = Number(this.count);
            value = Number.isInteger(count) && count > 0 ? `${this.mode}:${count}` : "";
        } else {
            value = this.mode;
        }
        this._value = value;
        this.dispatchEvent(new CustomEvent("change", { detail: { value } }));
    }
}
