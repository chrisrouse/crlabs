import {
    SECTIONS,
    DEFAULTS,
    resolveSection,
    schemaProperties,
    CONTROL,
    EDITOR_MANAGED_PROPERTIES,
    DATA_TYPE_FOR,
    DEFAULTS_FROM,
    ROW_ACTION_TYPES,
    parseDimension,
    formatDimension
} from "c/fgrid_propertySchema";

function section(name) {
    return SECTIONS.find((s) => s.name === name);
}

function visible(name, values) {
    return resolveSection(section(name), values).map((c) => c.property);
}

describe("schema integrity", () => {
    it("declares no duplicate properties", () => {
        const names = schemaProperties();
        expect(new Set(names).size).toBe(names.length);
    });

    it("declares a control twice only to edit one property two ways", () => {
        // schemaProperties() dedupes, so it can no longer catch an accidental
        // second declaration. A property MAY have one control per mode --
        // columnFields and keyField do -- but nothing else should be repeated,
        // and the variants must be told apart by their visibility.
        const declared = SECTIONS.flatMap((s) => s.controls).map((c) => c.property);
        const repeated = [...new Set(declared.filter((p, i) => declared.indexOf(p) !== i))];
        expect(repeated.sort()).toEqual(["columnFields", "keyField"]);

        repeated.forEach((property) => {
            const variants = SECTIONS.flatMap((s) => s.controls).filter((c) => c.property === property);
            const predicates = variants.map((v) => (v.when || []).join("+"));
            expect(new Set(predicates).size).toBe(variants.length);
        });
    });

    it("gives every control a known type and a label", () => {
        const types = new Set(Object.values(CONTROL));
        SECTIONS.flatMap((s) => s.controls).forEach((control) => {
            expect(types.has(control.type)).toBe(true);
            expect(control.label).toBeTruthy();
        });
    });

    it("does not expose the editor-managed properties as controls", () => {
        // objectApiName is a mirror the editor maintains; columnConfig has its own grid.
        expect(schemaProperties()).not.toContain("objectApiName");
        expect(schemaProperties()).not.toContain("columnConfig");
    });

    it("references only defined predicates", () => {
        const controls = SECTIONS.flatMap((s) => s.controls);
        controls.forEach((control) => {
            (control.when || []).forEach((key) => {
                expect(resolveSection({ controls: [{ ...control, when: [key] }] }, {})).toBeInstanceOf(Array);
            });
        });
    });

    it("hands the grid height to the panel already split into a number and a unit", () => {
        // The control renders two inputs, so the split has to happen here rather
        // than in the panel: a free-text CSS box was what let "30 rem" and half a
        // calc() into the property in the first place.
        const height = (values) =>
            resolveSection(section("display"), { showHeader: true, ...values }).find(
                (c) => c.property === "tableHeight"
            );

        expect(height({ tableHeight: "24px" }).dimension).toEqual({ number: 24, unit: "px" });
        expect(height({}).dimension).toEqual({ number: null, unit: "rem" });
    });

    it("defaults only properties the editor actually writes", () => {
        const known = new Set([...schemaProperties(), ...EDITOR_MANAGED_PROPERTIES]);
        Object.keys(DEFAULTS).forEach((name) => expect(known.has(name)).toBe(true));
    });

    it("defaults each property in one place only", () => {
        const known = new Set([...schemaProperties(), ...EDITOR_MANAGED_PROPERTIES]);
        Object.keys(DEFAULTS_FROM).forEach((name) => {
            expect(known.has(name)).toBe(true);
            // A property with a resolver must not also sit in the flat map, or which
            // default applies depends on the order the editor happens to read them.
            expect(DEFAULTS[name]).toBeUndefined();
        });
    });

    it("offers red as a default only for the action that deletes", () => {
        // Decided by the first action, the one an Icon display shows.
        const color = (...types) => DEFAULTS_FROM.rowActionColor(() => JSON.stringify(types.map((type) => ({ type }))));
        expect(color("Remove")).toBe("Red");
        expect(color("Flow", "Remove")).toBe("Black");
        expect(color()).toBe("Black");
    });

    it("keeps editor-managed properties out of the declarative controls", () => {
        // Each of these is owned by a dedicated component, so a control for it
        // would fight that component for the same value.
        const controls = new Set(schemaProperties());
        EDITOR_MANAGED_PROPERTIES.forEach((name) => expect(controls.has(name)).toBe(false));
    });
});

describe("data source visibility", () => {
    it("shows record pickers for an SObject source", () => {
        expect(visible("source", { objectApiName: "Account" })).toEqual([
            "isUserDefinedObject",
            "records",
            "preSelectedRecords",
            "disabledRecords"
        ]);
    });

    it("keeps the unique identifier in Selection, not in the data source", () => {
        // It names the field a row is identified by, which is what selection is keyed
        // on, so it belongs beside the selection mode rather than beside the pickers.
        expect(visible("source", { objectApiName: "Account" })).not.toContain("keyField");
        expect(visible("rows", { objectApiName: "Account" })).toContain("keyField");
    });

    it("withholds the unique identifier until an object is known", () => {
        expect(visible("rows", {})).not.toContain("keyField");
    });

    it("swaps to JSON inputs for a user-defined source", () => {
        expect(visible("source", { isUserDefinedObject: true })).toEqual([
            "isUserDefinedObject",
            "recordsJson",
            "preSelectedRecordsJson",
            "disabledRecordsJson"
        ]);
    });

    it("offers columns and a key for a user-defined source too", () => {
        // Both were gated on hasObject, which a user-defined object never sets, so
        // the mode could be turned on and then never finished: no way to name a
        // column, and validation refusing the save for want of one.
        const udo = { isUserDefinedObject: true };
        expect(visible("columns", udo)).toEqual(["columnFields"]);
        expect(visible("rows", udo)).toContain("keyField");
    });

    it("types those two by hand, since there is no object to describe", () => {
        const udo = { isUserDefinedObject: true };
        const columns = resolveSection(section("columns"), udo);
        expect(columns[0].type).toBe(CONTROL.TEXT);
        const key = resolveSection(section("rows"), udo).find((c) => c.property === "keyField");
        expect(key.type).toBe(CONTROL.TEXT);
    });

    it("never shows both variants of a control at once", () => {
        // Switching an already-configured grid to a user-defined object leaves
        // objectApiName behind, which would satisfy the SObject variant as well.
        const stale = { isUserDefinedObject: true, objectApiName: "Account" };
        expect(visible("columns", stale)).toEqual(["columnFields"]);
        expect(visible("rows", stale).filter((p) => p === "keyField")).toHaveLength(1);
    });

    it("no longer offers a second box for the same JSON", () => {
        // Removed 2026-09-19. It only chose which String property to read, so it
        // duplicated Records (JSON) under a name promising something else.
        const everything = SECTIONS.flatMap((s) => s.controls).map((c) => c.property);
        expect(everything).not.toContain("isSerializedRecordData");
        expect(everything).not.toContain("serializedRecordData");
    });
});

describe("conditional sections", () => {
    it("hides the column picker until an object is known", () => {
        expect(visible("columns", {})).toEqual([]);
        expect(visible("columns", { objectApiName: "Account" })).toEqual(["columnFields"]);
    });

    it("offers a Starting Search only while the search bar shows, as text that can be a resource", () => {
        expect(visible("find", {})).not.toContain("startingSearch");
        expect(visible("find", { showSearchBar: true })).toContain("startingSearch");
        const control = section("find").controls.find((c) => c.property === "startingSearch");
        expect(control.type).toBe(CONTROL.TEXT);
        expect(visible("find", { showSearchBar: true }).indexOf("startingSearch")).toBe(1);
    });

    it("offers both empty-state messages in Table Display, always", () => {
        expect(visible("display", {})).toEqual(expect.arrayContaining(["noRecordsMessage", "noMatchesMessage"]));
        const types = section("display")
            .controls.filter((c) => ["noRecordsMessage", "noMatchesMessage"].includes(c.property))
            .map((c) => c.type);
        expect(types).toEqual([CONTROL.TEXT, CONTROL.TEXT]);
    });

    it("shows header details only when the header is on", () => {
        expect(visible("display", {})).not.toContain("tableLabel");
        expect(visible("display", { showHeader: true })).toContain("tableIcon");
    });

    it("hides selection options when nothing is selectable", () => {
        expect(visible("rows", { selectionMode: "None" })).toEqual(["selectionMode"]);
    });

    it("offers min and max only for Multiple", () => {
        const multiple = visible("rows", { selectionMode: "Multiple" });
        expect(multiple).toContain("minSelection");
        expect(multiple).toContain("maxSelection");
        expect(visible("rows", { selectionMode: "Single" })).not.toContain("minSelection");
    });

    it("offers the required switch and the control choice only for Single", () => {
        // For Multiple, a Minimum of 1 says the same thing as Require, and two
        // controls meaning one thing is how a panel gets confusing.
        const single = visible("rows", { selectionMode: "Single" });
        expect(single).toContain("isRequired");
        expect(single).toContain("singleSelectControl");
        expect(visible("rows", { selectionMode: "Multiple" })).not.toContain("isRequired");
    });

    it("shows page settings only when pagination is on", () => {
        expect(visible("pagination", {})).toEqual(["rowLoading", "maxNumberOfRows"]);
        // Page size and First/Last only mean something in Paginate mode.
        expect(visible("pagination", { rowLoading: "Paginate" })).toContain("recordsPerPage");
        expect(visible("pagination", { rowLoading: "Scroll" })).not.toContain("recordsPerPage");
    });
});

describe("row action visibility", () => {
    const actions = (...list) => JSON.stringify(list);

    it("shows only the display and the list when there is no action", () => {
        expect(visible("rowaction", {})).toEqual(["rowActionDisplay", "rowActions"]);
    });

    it("offers Icon, Button, Menu, and the two that combine them", () => {
        const display = SECTIONS.find((s) => s.name === "rowaction").controls[0];
        expect(display.property).toBe("rowActionDisplay");
        expect(display.options.map((o) => o.value)).toEqual(["Icon", "Button", "Menu", "IconMenu", "ButtonMenu"]);
    });

    it("offers Remove, Flow and Next, and no None", () => {
        expect(ROW_ACTION_TYPES.map((t) => t.value)).toEqual(["Remove", "Flow", "Next"]);
    });

    it("shows the icon color for the icon display", () => {
        const shown = visible("rowaction", { rowActions: actions({ type: "Remove" }), rowActionDisplay: "Icon" });
        expect(shown).toContain("rowActionColor");
        expect(shown).not.toContain("rowActionButtonVariant");
    });

    it("shows button properties for the button display", () => {
        const shown = visible("rowaction", { rowActions: actions({ type: "Remove" }), rowActionDisplay: "Button" });
        expect(shown).toContain("rowActionButtonVariant");
        expect(shown).not.toContain("rowActionColor");
    });

    it("shows the icon color for Icon and Menu, and the button style for Button and Menu", () => {
        const iconMenu = visible("rowaction", {
            rowActions: actions({ type: "Remove" }),
            rowActionDisplay: "IconMenu"
        });
        expect(iconMenu).toContain("rowActionColor");
        expect(iconMenu).not.toContain("rowActionButtonVariant");

        const buttonMenu = visible("rowaction", {
            rowActions: actions({ type: "Remove" }),
            rowActionDisplay: "ButtonMenu"
        });
        expect(buttonMenu).toContain("rowActionButtonVariant");
        expect(buttonMenu).not.toContain("rowActionColor");
    });

    it("offers a menu position only where the menu is separate from the icon or button", () => {
        const shown = (display) =>
            visible("rowaction", { rowActions: actions({ type: "Remove" }), rowActionDisplay: display });
        expect(shown("IconMenu")).toContain("rowActionMenuPosition");
        expect(shown("ButtonMenu")).toContain("rowActionMenuPosition");
        expect(shown("Menu")).not.toContain("rowActionMenuPosition");
        expect(shown("Icon")).not.toContain("rowActionMenuPosition");
    });

    it("shows an unset menu position as the action column's side, which is where the grid puts it", () => {
        const resolve = (values) => DEFAULTS_FROM.rowActionMenuPosition((name) => values[name]);
        expect(resolve({ rowActionPosition: "Right" })).toBe("Right");
    });

    it("shows neither for a menu, which has no icon color or button style", () => {
        const shown = visible("rowaction", { rowActions: actions({ type: "Remove" }), rowActionDisplay: "Menu" });
        expect(shown).toContain("rowActionPosition");
        expect(shown).not.toContain("rowActionColor");
        expect(shown).not.toContain("rowActionButtonVariant");
    });

    it("shows nothing more for a saved Standard action", () => {
        // Standard only reported the clicked row, which the selected-record
        // outputs already do.
        expect(visible("rowaction", { rowActions: actions({ type: "Standard" }) })).toEqual([
            "rowActionDisplay",
            "rowActions"
        ]);
    });

    it("shows the removal cap when any action removes", () => {
        expect(visible("rowaction", { rowActions: actions({ type: "Next" }) })).not.toContain("maxRemovedRows");
        expect(
            visible("rowaction", {
                rowActions: actions({ type: "Next" }, { type: "Remove" }),
                rowActionDisplay: "Menu"
            })
        ).toContain("maxRemovedRows");
    });

    it("offers no message settings, and the modal ones only for a screen flow", () => {
        // The outcome wording is fixed to Salesforce's own; there is nothing to set.
        const unchosen = visible("rowaction", { rowActions: actions({ type: "Flow" }) });
        expect(unchosen.filter((name) => /Message$/.test(name))).toEqual([]);
        expect(unchosen).not.toContain("rowActionFlowModalHeader");

        const headless = visible("rowaction", {
            rowActions: actions({ type: "Flow", flowApiName: "A", flowLaunchMode: "Headless" })
        });
        expect(headless.filter((name) => /Message$/.test(name))).toEqual([]);
        expect(headless).not.toContain("rowActionFlowModalHeader");

        const screen = visible("rowaction", {
            rowActions: actions(
                { type: "Flow", flowApiName: "A", flowLaunchMode: "Headless" },
                { type: "Flow", flowApiName: "B" }
            ),
            rowActionDisplay: "Menu"
        });
        expect(screen).toContain("rowActionFlowModalHeader");
    });
});

describe("disabled state", () => {
    it("keeps same-tab links enabled when the name field is not linked", () => {
        // It once applied to the Name link alone; URL fields and lookups use it too.
        const [, sameTab] = resolveSection(section("formatting"), { hideNameFieldLink: true });
        expect(sameTab.property).toBe("openLinkInSameTab");
        expect(sameTab.disabled).toBe(false);
    });

    it("leaves controls enabled by default", () => {
        resolveSection(section("find"), {}).forEach((control) => expect(control.disabled).toBe(false));
    });
});

describe("control stamping", () => {
    it("marks exactly one type flag per control", () => {
        resolveSection(section("source"), { objectApiName: "Account" }).forEach((control) => {
            const flags = [
                control.isCheckbox,
                control.isSelect,
                control.isText,
                control.isNumber,
                control.isIcon,
                control.isResource,
                control.isField,
                control.isFields
            ].filter(Boolean);
            expect(flags).toHaveLength(1);
        });
    });

    it("carries the current value onto each control", () => {
        const [userDefined] = resolveSection(section("source"), { isUserDefinedObject: true });
        expect(userDefined.value).toBe(true);
    });
});

describe("dynamic placeholders", () => {
    it("returns null where no placeholder is declared", () => {
        const tableIcon = resolveSection(section("display"), { showHeader: true }).find(
            (c) => c.property === "tableIcon"
        );
        expect(tableIcon.placeholder).toBeNull();
    });
});

describe("control presentation", () => {
    it("renders the selection mode as a radio group", () => {
        // Few options, and the choice steers the rest of the section, so all three
        // stay readable instead of hiding behind a closed combobox.
        const mode = resolveSection(section("rows"), {}).find((c) => c.property === "selectionMode");
        expect(mode.isRadio).toBe(true);
        expect(mode.isSelect).toBe(false);
    });

    it("pairs minimum and maximum selection on one line", () => {
        const controls = resolveSection(section("rows"), { selectionMode: "Multiple" });
        const min = controls.find((c) => c.property === "minSelection");
        const max = controls.find((c) => c.property === "maxSelection");

        expect(min.cssClass).toContain("control_inline");
        expect(max.cssClass).toContain("control_inline");
    });

    it("leaves an unpaired control on its own line", () => {
        const mode = resolveSection(section("rows"), {}).find((c) => c.property === "selectionMode");
        expect(mode.cssClass).toBe("control");
    });
});

describe("integer controls", () => {
    function selection(values) {
        return resolveSection(section("rows"), values);
    }

    it("uses a plain integer input, not the resource-capable one", () => {
        // A Flow reference here could not be checked against the minimum, and a
        // formula for "how many rows may I pick" is not a thing anyone wants.
        const min = selection({ selectionMode: "Multiple" }).find((c) => c.property === "minSelection");
        expect(min.isInteger).toBe(true);
        expect(min.isNumber).toBe(false);
    });

    it("carries no help text on either field", () => {
        const controls = selection({ selectionMode: "Multiple" });
        expect(controls.find((c) => c.property === "minSelection").help).toBeUndefined();
        expect(controls.find((c) => c.property === "maxSelection").help).toBeUndefined();
    });

    it("floors the minimum at zero", () => {
        expect(selection({ selectionMode: "Multiple" }).find((c) => c.property === "minSelection").min).toBe(0);
    });

    it("never lets the maximum fall below the minimum", () => {
        const withMin = selection({ selectionMode: "Multiple", minSelection: 4 });
        expect(withMin.find((c) => c.property === "maxSelection").min).toBe(4);
    });

    it("falls back to one when no minimum is set", () => {
        // A maximum of 0 would mean the user may select nothing at all.
        for (const values of [{ selectionMode: "Multiple" }, { selectionMode: "Multiple", minSelection: null }]) {
            expect(resolveSection(section("rows"), values).find((c) => c.property === "maxSelection").min).toBe(1);
        }
    });
});

describe("integer values are typed for Flow", () => {
    it("sends Number, never Integer", () => {
        // Flow's value data types are String, Number, Boolean, Date, DateTime and
        // reference. "Integer" is a property type in js-meta.xml and not one of them:
        // sending it made Flow Builder fail to build the element on save.
        expect(DATA_TYPE_FOR[CONTROL.INTEGER]).toBe("Number");
        expect(Object.values(DATA_TYPE_FOR)).not.toContain("Integer");
    });
});

describe("the wrapped line limit is a switch", () => {
    it("offers a checkbox, because a count cannot be honored", () => {
        const controls = resolveSection(section("display"), {});
        expect(controls.find((c) => c.property === "limitWrappedLines").isCheckbox).toBe(true);
        // The deprecated property is unread and must not reappear in the editor.
        expect(controls.find((c) => c.property === "wrapTextMaxLines")).toBeUndefined();
    });
});

describe("dimensions", () => {
    it("reads a stored length back into its two fields", () => {
        expect(parseDimension("30rem")).toEqual({ number: 30, unit: "rem" });
        expect(parseDimension(" 12.5 PX ")).toEqual({ number: 12.5, unit: "px" });
    });

    it("shows an empty number for anything it cannot split", () => {
        // calc() was supported before this control existed, so a saved flow can
        // still hold one. It surfaces as a blank field rather than as a broken
        // number, and is only overwritten once the admin types something.
        ["calc(100vh - 4rem)", "", null, undefined, "30", "auto"].forEach((value) =>
            expect(parseDimension(value)).toEqual({ number: null, unit: "rem" })
        );
    });

    it("composes the pair back into one CSS length", () => {
        expect(formatDimension(30, "rem")).toBe("30rem");
        expect(formatDimension("24", "px")).toBe("24px");
    });

    it("clears the property when the number is cleared", () => {
        // Blank has a meaning of its own here -- fit the rows -- so an empty
        // number field must not become "0rem" or a bare unit.
        [null, undefined, ""].forEach((value) => expect(formatDimension(value, "rem")).toBeNull());
    });
});

describe("header actions section", () => {
    const actions = (...list) => JSON.stringify(list);

    it("shows Visible Header Actions only once there is a header action", () => {
        expect(visible("headeractions", {})).toEqual(["headerActions"]);
        expect(visible("headeractions", { headerActions: actions({ type: "Next" }) })).toEqual([
            "headerActions",
            "headerActionsVisibleCount"
        ]);
    });

    it("offers the removal cap and the modal settings to a grid with only header actions", () => {
        const remover = visible("rowaction", { headerActions: actions({ type: "RemoveSelected" }) });
        expect(remover).toContain("maxRemovedRows");

        const screenFlow = visible("rowaction", { headerActions: actions({ type: "Flow", flowApiName: "A" }) });
        expect(screenFlow).toContain("rowActionFlowModalHeader");
        expect(screenFlow).toContain("rowActionFlowPreventClose");

        const headless = visible("rowaction", {
            headerActions: actions({ type: "Flow", flowApiName: "A", flowLaunchMode: "Headless" })
        });
        expect(headless).not.toContain("rowActionFlowModalHeader");
    });

    it("edits header actions with the list in its header kind, three buttons by default", () => {
        const [list] = resolveSection(section("headeractions"), {});
        expect(list.isRowActions).toBe(true);
        expect(list.kind).toBe("header");
        expect(list.label).toBe("Header Actions");
        expect(DEFAULTS.headerActionsVisibleCount).toBe(3);
    });
});
