import { LightningElement, api } from "lwc";

/** Raised on a chevron click; c/fgrid_customDatatable passes it on as `grouptoggle`. */
export const GROUP_TOGGLE_EVENT = "fgridgrouptoggle";

/**
 * The label cell of a grouped grid's header and grand-total rows.
 *
 * A group header shows a chevron that collapses and expands the group, then
 * "Value (count)". The grand total shows its label alone. A record row shows
 * nothing: this column only labels the rows that aren't records.
 *
 * Its own component because a datatable cell template has no script to
 * handle a click; the event is composed so it crosses the datatable's shadow.
 */
export default class FgridGroupToggleCell extends LightningElement {
    /** "group", "total", or blank on a record row. */
    @api rowKind;
    /** Shown text, count included: "Prospecting (2)". */
    @api label;
    /** The group's value without its count, for the button's spoken name. */
    @api groupName;
    @api groupKey;
    @api collapsed = false;
    /** The record a lookup group's label links to (Link Lookup Headers), and where it opens. */
    @api url;
    @api target;
    /** False drops the chevron (Allow Collapsing off). Unset reads as on:
     *  LWC requires a Boolean @api to default false. */
    @api collapsible;
    /** The group has no records (Show Groups With No Records), so nothing to collapse. */
    @api empty = false;

    get showsChevron() {
        return this.collapsible !== false && !this.empty;
    }

    /** Holds the chevron's place, so the label lines up with the other groups'. */
    get showsSpacer() {
        return this.collapsible !== false && this.empty;
    }

    get isGroup() {
        return this.rowKind === "group";
    }

    get isTotal() {
        return this.rowKind === "total";
    }

    get iconName() {
        return this.collapsed ? "utility:chevronright" : "utility:chevrondown";
    }

    get buttonLabel() {
        return `${this.collapsed ? "Expand" : "Collapse"} ${this.groupName ?? ""}`.trim();
    }

    get ariaExpanded() {
        return this.collapsed ? "false" : "true";
    }

    handleToggle() {
        this.dispatchEvent(
            new CustomEvent(GROUP_TOGGLE_EVENT, {
                detail: { groupKey: this.groupKey },
                bubbles: true,
                composed: true
            })
        );
    }
}
