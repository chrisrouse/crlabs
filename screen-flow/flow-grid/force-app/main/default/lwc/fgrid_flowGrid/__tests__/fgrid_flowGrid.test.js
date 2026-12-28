import { createElement } from "lwc";
import FgridFlowGrid from "c/fgrid_flowGrid";
import { MIN_COLUMN_WIDTH } from "c/fgrid_gridModel";
import getRecordsByIds from "@salesforce/apex/FlowGridController.getRecordsByIds";
import runFlow from "@salesforce/apex/FlowGridController.runFlow";
import Toast from "lightning/toast";
import ToastContainer from "lightning/toastContainer";
import { loadStyle } from "lightning/platformResourceLoader";
import FgridFlowActionModal from "c/fgrid_flowActionModal";

// The row action's flow now runs in a `lightning/modal`, which renders in the
// platform's overlay container rather than this grid's template -- so there is no
// `lightning-flow` here to drive, and `open()` resolves with the outcome instead of
// relaying `statuschange`. Mocking open() is the pattern the component's own docs
// prescribe for a parent's tests.
jest.mock("c/fgrid_flowActionModal");

/** Makes the next row action resolve with a given outcome, and records the props. */
function stubFlowModal(outcome) {
    const opened = [];
    FgridFlowActionModal.open = jest.fn((props) => {
        opened.push(props);
        return Promise.resolve(outcome);
    });
    return opened;
}

// An emittable wire, so a test can give the grid real column metadata. Without it
// describeByPath is empty, every picklist-dependent assertion passes vacuously, and
// the fan-out never renders.
jest.mock(
    "@salesforce/apex/FlowGridController.getGridMetadata",
    () => {
        // eslint-disable-next-line no-undef
        const { createApexTestWireAdapter } = require("@salesforce/wire-service-jest-util");
        return { default: createApexTestWireAdapter(jest.fn()) };
    },
    { virtual: true }
);
jest.mock("@salesforce/apex/FlowGridController.runFlow", () => ({ default: jest.fn() }), { virtual: true });
jest.mock("@salesforce/apex/FlowGridController.runFlowForRecords", () => ({ default: jest.fn() }), { virtual: true });
jest.mock("@salesforce/apex/FlowGridController.getRecordNames", () => ({ default: jest.fn() }), { virtual: true });
jest.mock("@salesforce/apex/FlowGridController.getRecordsByIds", () => ({ default: jest.fn() }), { virtual: true });
// An emittable wire so a test can declare what the launched flow's variables
// actually are. Left un-emitted it provisions nothing, which is the
// "trust the configuration" path the component takes before the list arrives.
jest.mock(
    "@salesforce/apex/FlowGridController.getFlowVariables",
    () => {
        // eslint-disable-next-line no-undef
        const { createApexTestWireAdapter } = require("@salesforce/wire-service-jest-util");
        return { default: createApexTestWireAdapter(jest.fn()) };
    },
    { virtual: true }
);

function build(props = {}) {
    const element = createElement("c-fgrid_flow-grid", { is: FgridFlowGrid });
    element.objectApiName = "Account";
    element.columnFields = '["Name","Industry"]';
    Object.assign(element, props);
    document.body.appendChild(element);
    return element;
}

/** The Row Actions property for these actions, as the property editor saves it. */
function actions(...list) {
    return JSON.stringify(list);
}

function records(count) {
    return Array.from({ length: count }, (_, i) => ({
        Id: `001x${String(i).padStart(12, "0")}`,
        Name: `Account ${i}`,
        Industry: i % 2 ? "Energy" : "Retail"
    }));
}

afterEach(() => {
    while (document.body.firstChild) {
        document.body.removeChild(document.body.firstChild);
    }
});

describe("column width floor", () => {
    it("floors column widths above the platform default", () => {
        // The datatable divides the available width between columns and clamps each
        // at this floor, scrolling horizontally once the floors stop fitting. So
        // columns still fill a wide container; the floor only bites when they
        // cannot. The platform's own default is 50px, narrow enough that a few
        // columns in a quick action collapse to about one word each.
        const element = build({ records: records(3) });

        expect(element.shadowRoot.querySelector("c-fgrid_custom-datatable").minColumnWidth).toBe(MIN_COLUMN_WIDTH);
        expect(MIN_COLUMN_WIDTH).toBeGreaterThan(50);
    });
});

describe("derived-value memoization", () => {
    // The row pipeline has eight template entry points and LWC does not cache
    // getters, so without memoization a single render rebuilt the rows for every
    // one of them. These tests pin both halves: that repeated reads reuse the work,
    // and — the part that would silently break the grid — that a real change still
    // invalidates it.
    it("reuses the same rows across repeated reads", () => {
        const element = build({ records: records(50) });
        const datatable = () => element.shadowRoot.querySelector("c-fgrid_custom-datatable");

        const first = datatable().data;
        expect(first).toHaveLength(50);
        // Same array instance, not merely an equal one.
        expect(datatable().data).toBe(first);
    });

    it("reuses the same column definitions across reads", () => {
        const element = build({ records: records(5) });
        const datatable = () => element.shadowRoot.querySelector("c-fgrid_custom-datatable");

        expect(datatable().columns).toBe(datatable().columns);
    });

    it("rebuilds rows when the record collection changes", async () => {
        const element = build({ records: records(5) });
        const before = element.shadowRoot.querySelector("c-fgrid_custom-datatable").data;

        element.records = records(9);
        await Promise.resolve();

        const after = element.shadowRoot.querySelector("c-fgrid_custom-datatable").data;
        expect(after).not.toBe(before);
        expect(after).toHaveLength(9);
    });

    it("rebuilds columns when the column configuration changes", async () => {
        const element = build({ records: records(3) });
        const before = element.shadowRoot.querySelector("c-fgrid_custom-datatable").columns;

        element.columnConfig = '{"Name":{"label":"Account"}}';
        await Promise.resolve();

        const after = element.shadowRoot.querySelector("c-fgrid_custom-datatable").columns;
        expect(after).not.toBe(before);
        expect(after[0].label).toBe("Account");
    });

    it("rebuilds columns when a column is added", async () => {
        const element = build({ records: records(3) });
        const before = element.shadowRoot.querySelector("c-fgrid_custom-datatable").columns.length;

        element.columnFields = '["Name","Industry","Rating"]';
        await Promise.resolve();

        expect(element.shadowRoot.querySelector("c-fgrid_custom-datatable").columns.length).toBe(before + 1);
    });
});

describe("row loading", () => {
    const datatable = (element) => element.shadowRoot.querySelector("c-fgrid_custom-datatable");

    it("renders a window rather than every row, by default", () => {
        const element = build({ records: records(300) });

        // Scroll is the default. Rendering all 300 was the old behavior and the
        // reason a large grid took seconds to become responsive.
        expect(datatable(element).data).toHaveLength(50);
        expect(datatable(element).enableInfiniteLoading).toBe(true);
    });

    it("grows the window on loadmore, and stops asking once exhausted", async () => {
        const element = build({ records: records(120) });

        datatable(element).dispatchEvent(new CustomEvent("loadmore"));
        await Promise.resolve();
        expect(datatable(element).data).toHaveLength(100);

        datatable(element).dispatchEvent(new CustomEvent("loadmore"));
        await Promise.resolve();
        expect(datatable(element).data).toHaveLength(120);
        // Nothing left to load, so the datatable should stop firing loadmore.
        expect(datatable(element).enableInfiniteLoading).toBe(false);
    });

    it("does not enable infinite loading when everything already fits", () => {
        const element = build({ records: records(10) });
        expect(datatable(element).enableInfiniteLoading).toBe(false);
    });

    it("pages instead of scrolling in Paginate mode", () => {
        const element = build({ records: records(300), rowLoading: "Paginate", recordsPerPage: 10 });

        expect(datatable(element).data).toHaveLength(10);
        expect(datatable(element).enableInfiniteLoading).toBe(false);
    });

    it("resets the window when a search narrows the results", async () => {
        const element = build({ records: records(300), showSearchBar: true });
        datatable(element).dispatchEvent(new CustomEvent("loadmore"));
        await Promise.resolve();
        expect(datatable(element).data).toHaveLength(100);

        // Word mode: "1" matches every name containing a 1 -- well over one batch
        // of the 300 -- so only a reset brings the window back to 50, not 100.
        const search = element.shadowRoot.querySelector(".grid__search lightning-input");
        search.value = "1";
        search.dispatchEvent(new CustomEvent("change"));
        await Promise.resolve();

        expect(datatable(element).data).toHaveLength(50);
        expect(datatable(element).data.every((row) => row.Name.includes("1"))).toBe(true);
    });

    it("resets the window when new records arrive", async () => {
        const element = build({ records: records(300) });
        datatable(element).dispatchEvent(new CustomEvent("loadmore"));
        await Promise.resolve();
        expect(datatable(element).data).toHaveLength(100);

        element.records = records(80);
        await Promise.resolve();

        expect(datatable(element).data).toHaveLength(50);
    });

    it("always applies a height, so the scroll container exists", () => {
        const element = build({ records: records(10) });
        expect(element.shadowRoot.querySelector("[class*='grid__wrapper']").style.height).toBe("30rem");
    });

    it("honors an explicit height", () => {
        const tall = build({ records: records(10), tableHeight: "50vh" });
        expect(tall.shadowRoot.querySelector("[class*='grid__wrapper']").style.height).toBe("50vh");
    });

    it("never emits overflow, so only the datatable scrolls", () => {
        // Two nested scroll containers each reserve a scrollbar gutter, which showed
        // as dead space down the right edge beyond the visible scrollbar.
        const element = build({ records: records(300) });
        expect(element.shadowRoot.querySelector("[class*='grid__wrapper']").style.overflow).toBe("");
    });
});

describe("draft accumulation across cells", () => {
    // `cellchange` reports only the cell that just changed. Replacing the draft set
    // with it discarded every earlier edit as soon as a second cell was touched, and
    // because draft-values is bound back to the table the first cell visibly
    // reverted — inline editing lost work on every move to the next field.
    function change(element, drafts) {
        element.shadowRoot
            .querySelector("c-fgrid_custom-datatable")
            .dispatchEvent(new CustomEvent("cellchange", { detail: { draftValues: drafts } }));
    }

    it("keeps an earlier field when a second field on the same row is edited", async () => {
        const element = build({ records: records(2) });
        await Promise.resolve();

        change(element, [{ Id: records(2)[0].Id, Name: "Edited name" }]);
        await Promise.resolve();
        change(element, [{ Id: records(2)[0].Id, Industry: "Banking" }]);
        await Promise.resolve();

        const table = element.shadowRoot.querySelector("c-fgrid_custom-datatable");
        expect(table.draftValues).toEqual([{ Id: records(2)[0].Id, Name: "Edited name", Industry: "Banking" }]);
    });

    it("keeps a separate draft per row", async () => {
        const element = build({ records: records(2) });
        await Promise.resolve();
        const [first, second] = records(2);

        change(element, [{ Id: first.Id, Name: "One" }]);
        await Promise.resolve();
        change(element, [{ Id: second.Id, Name: "Two" }]);
        await Promise.resolve();

        const table = element.shadowRoot.querySelector("c-fgrid_custom-datatable");
        expect(table.draftValues).toHaveLength(2);
    });

    it("ignores an empty cellchange rather than clearing the bar", async () => {
        const element = build({ records: records(1) });
        await Promise.resolve();

        change(element, [{ Id: records(1)[0].Id, Name: "Kept" }]);
        await Promise.resolve();
        change(element, []);
        await Promise.resolve();

        const table = element.shadowRoot.querySelector("c-fgrid_custom-datatable");
        expect(table.draftValues).toEqual([{ Id: records(1)[0].Id, Name: "Kept" }]);
    });
});

describe("navigateNextOnSave respects the screen's available actions", () => {
    // `navigateNextOnSave` dispatched FlowNavigationNextEvent unconditionally. On a
    // flow's LAST screen there is no NEXT -- it is FINISH -- so the event was a
    // no-op the runtime complains about: the admin's setting appeared to do nothing
    // while adding console noise. `availableActions` is Flow's own list of what the
    // current screen permits, and it is now consulted.
    //
    // This had no coverage at all before, in either direction.
    async function saveWith(props) {
        const element = build({ records: records(1), navigateNextOnSave: true, ...props });
        // The datatable has to exist before its `save` can be dispatched.
        await Promise.resolve();
        const fired = [];
        // `lightning__flownavigationnext`, not `flownavigationnext` -- the name
        // comes from FlowNavigationNextEventName in lightning/flowSupport.
        element.addEventListener("lightning__flownavigationnext", (event) => fired.push(event));
        element.shadowRoot
            .querySelector("c-fgrid_custom-datatable")
            .dispatchEvent(
                new CustomEvent("save", { detail: { draftValues: [{ Id: records(1)[0].Id, Name: "Edited" }] } })
            );
        await Promise.resolve();
        return fired;
    }

    it("navigates when the screen offers NEXT", async () => {
        expect(await saveWith({ availableActions: ["NEXT", "PAUSE"] })).toHaveLength(1);
    });

    it("does not navigate on a last screen, which offers FINISH instead", async () => {
        expect(await saveWith({ availableActions: ["FINISH", "PAUSE"] })).toHaveLength(0);
    });

    it("still navigates when Flow supplied no action list", async () => {
        // Permissive on an empty list. A grid outside a flow screen has no list at
        // all, and silently disabling a configured behavior is worse than trying.
        expect(await saveWith({})).toHaveLength(1);
        expect(await saveWith({ availableActions: [] })).toHaveLength(1);
    });

    it("does not navigate when the setting is off, whatever the actions say", async () => {
        expect(await saveWith({ navigateNextOnSave: false, availableActions: ["NEXT"] })).toHaveLength(0);
    });
});

describe("drafts keyed by columnKey", () => {
    // Columns carry a columnKey so a dragged width survives a rebuild, and the
    // datatable then reports drafts under it rather than under fieldName. Writing
    // the draft key straight onto the record created a phantom field — the edit was
    // detected as a change but the real field never received it, so the cell
    // appeared to clear on save.
    function save(element, drafts) {
        element.shadowRoot
            .querySelector("c-fgrid_custom-datatable")
            .dispatchEvent(new CustomEvent("save", { detail: { draftValues: drafts } }));
    }

    it("writes the edit to the real field, not to the columnKey", async () => {
        const element = build({ records: records(1) });
        await Promise.resolve();
        const table = element.shadowRoot.querySelector("c-fgrid_custom-datatable");
        const nameColumn = table.columns.find((column) => column.fieldName === "Name");
        expect(nameColumn.columnKey).not.toBe("Name");

        save(element, [{ Id: records(1)[0].Id, [nameColumn.columnKey]: "Renamed" }]);
        await Promise.resolve();

        const row = table.data.find((candidate) => candidate.Id === records(1)[0].Id);
        expect(row.Name).toBe("Renamed");
        expect(row[nameColumn.columnKey]).toBeUndefined();
    });

    it("still accepts a draft already keyed by fieldName", async () => {
        const element = build({ records: records(1) });
        await Promise.resolve();

        save(element, [{ Id: records(1)[0].Id, Name: "Direct" }]);
        await Promise.resolve();

        const table = element.shadowRoot.querySelector("c-fgrid_custom-datatable");
        const row = table.data.find((candidate) => candidate.Id === records(1)[0].Id);
        expect(row.Name).toBe("Direct");
    });
});

describe("actioned record reports the click", () => {
    // Actioned means clicked, and nothing more. It used to wait for an outcome —
    // a completed flow, or a removal the cap allowed — which made it a second,
    // weaker "edited" rather than a record of what the user acted on.
    function clickRowAction(element, row) {
        element.shadowRoot.querySelector("c-fgrid_custom-datatable").dispatchEvent(
            new CustomEvent("rowaction", {
                detail: { action: { name: "fgridRowAction" }, row }
            })
        );
    }

    it("reports a removal that the cap refused", async () => {
        const element = build({ records: records(3), rowActions: actions({ type: "Remove" }), maxRemovedRows: 1 });
        await Promise.resolve();
        const [first, second] = records(3);

        clickRowAction(element, first);
        await Promise.resolve();
        clickRowAction(element, second);
        await Promise.resolve();

        // The second removal is blocked, but the click still happened.
        expect(element.outputActionedRecord.Id).toBe(second.Id);
        expect(element.outputRemovedRecords).toHaveLength(1);
    });

    it("reports the row as soon as a flow action is launched", async () => {
        const element = build({
            records: records(2),
            rowActions: actions({ type: "Flow", flowApiName: "Some_Flow" })
        });
        await Promise.resolve();
        const [first] = records(2);

        clickRowAction(element, first);
        await Promise.resolve();

        // Published on click, so a canceled flow still leaves it reported.
        expect(element.outputActionedRecord.Id).toBe(first.Id);
    });
});

describe("row-action outcomes are toasts, not banners", () => {
    // A record the action deleted on purpose used to be reported through the same
    // channel as four real failures, which rendered it as a warning with
    // role="alert" and titled the row "This row's action did not finish". The
    // action had finished, and had done exactly what it was asked to. Success and
    // failure are now separate toast variants.
    const target = records(2)[0];

    /**
     * Spies on `Toast.show` rather than listening for `lightning__showtoast`.
     *
     * `lightning/toast` renders through its own page-level container instead of
     * relying on a platform listener -- which is the whole reason it works in LWR,
     * where `platformShowToastEvent` produced nothing.
     */
    function toasts() {
        const seen = [];
        Toast.show = jest.fn((config) => seen.push(config));
        return seen;
    }

    function clickAction(element, row = target) {
        element.shadowRoot.querySelector("c-fgrid_custom-datatable").dispatchEvent(
            new CustomEvent("rowaction", {
                detail: { action: { name: "fgridRowAction" }, row }
            })
        );
    }

    const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
    const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

    function build_() {
        return build({
            records: records(2),
            rowActions: actions({ type: "Flow", flowApiName: "Some_Flow", flowRecordVariable: "record" })
        });
    }

    it("asks the toast container to clear the SLDS toast layer before showing one", async () => {
        // An LWR theme header was measured at 100001, so the container has to clear
        // it. A toast is the topmost layer by definition -- SLDS puts it above its
        // own modals -- so being outranked by page chrome is a failure.
        //
        // WHAT THIS TEST CANNOT TELL YOU: the mock's `{ style: {} }` is a shape
        // invented here, so a pass proves only that the component asks -- never
        // that the platform honored it. Read `elevates again after showing` below
        // for the case a green version of this test hid for a whole day.
        const container = { style: {} };
        ToastContainer.instance = jest.fn(() => container);
        loadStyle.mockClear();
        getRecordsByIds.mockResolvedValue([]);
        const element = build_();
        toasts();

        clickAction(element);
        await settle();

        expect(ToastContainer.instance).toHaveBeenCalled();
        expect(container.style.zIndex).toBe("100002");
        // The toast z-index is NOT fixed with a stylesheet: an `!important` rule
        // against platform chrome would restyle a customer's whole site, and
        // belongs in the site's own CSS. That decision still stands.
        //
        // This used to assert loadStyle was never called at all. The component
        // now loads one stylesheet, for conditional cell formatting, whose
        // selectors are all scoped under our own tag -- a different thing, and
        // approved separately. So the assertion narrowed rather than went away:
        // no toast stylesheet, and nothing beyond the format one.
        const loaded = loadStyle.mock.calls.map((call) => String(call[1]));
        expect(loaded.every((href) => href.includes("fgridFormatStyles"))).toBe(true);
    });

    it("re-asserts the z-index after the platform rewrites it", async () => {
        // The bug this exists to catch: unmounting `lightning-modal-base` rewrites
        // the toast container's inline style back to 10000 about 180ms after we set
        // it, so the modal row action's toast appeared above the site header and
        // then sank behind it. Traced with a MutationObserver on
        // `lightning-overlay-container`'s shadow root -- one container, rewritten,
        // never replaced.
        //
        // Modelled by having the platform stomp the value once, shortly after the
        // toast. A single pre-`Toast.show` elevation loses to that; the retry window
        // wins because nothing rewrites it after teardown.
        //
        // REAL timers, not fake. `settle()` waits on a `setTimeout`, which never
        // fires while timers are mocked, so the fake-timer version of this test hung
        // until the 5s jest timeout and took the rest of the suite down with it.
        const container = { style: {} };
        ToastContainer.instance = jest.fn(() => container);
        getRecordsByIds.mockResolvedValue([]);
        const element = build_();
        toasts();

        clickAction(element);
        await settle();
        expect(container.style.zIndex).toBe("100002");

        // The platform undoes it, as it does when the modal unmounts.
        container.style.zIndex = "10000";
        await wait(150);

        expect(container.style.zIndex).toBe("100002");
    });

    it("stops re-asserting once the window closes", async () => {
        // Bounded on purpose. An unbounded interval would outlive every toast and
        // fight anything else that legitimately restyles the container. Waits out
        // the whole window, so this test is deliberately the slow one.
        const container = { style: {} };
        ToastContainer.instance = jest.fn(() => container);
        getRecordsByIds.mockResolvedValue([]);
        const element = build_();
        toasts();

        clickAction(element);
        await settle();
        await wait(1200);

        // Past the window, a rewrite is left alone -- the timer is gone.
        container.style.zIndex = "10000";
        await wait(150);

        expect(container.style.zIndex).toBe("10000");
    });

    it("still reports when the container cannot be reached", async () => {
        // Presentation must never stop the message. A platform that stops handing
        // back an element means a toast possibly behind a header, not a silent one.
        ToastContainer.instance = jest.fn(() => {
            throw new Error("no container");
        });
        getRecordsByIds.mockResolvedValue([]);
        const element = build_();
        const seen = toasts();

        clickAction(element);
        await settle();

        expect(seen).toHaveLength(1);
        expect(seen[0].variant).toBe("error");
    });

    it("refuses to launch, as an error, when the record is already gone", async () => {
        // Opposite outcomes: a stale row is a failure, a deleted one is a success.
        // Without checking first the grid cannot tell them apart, because it only
        // re-reads after the flow finishes.
        getRecordsByIds.mockResolvedValue([]);
        stubFlowModal(undefined);
        const element = build_();
        const seen = toasts();

        clickAction(element);
        await settle();

        expect(FgridFlowActionModal.open).not.toHaveBeenCalled();
        expect(seen).toHaveLength(1);
        expect(seen[0].variant).toBe("error");
        // The toast carries Salesforce's wording, not the diagnostic. "That record
        // no longer exists" was a developer's sentence; a site visitor could not act
        // on it and should not have had to read it.
        expect(seen[0].label).toBe("Your changes couldn't be saved.");
        expect(seen[0].message).toBeUndefined();
        // Same wording on the row, and no detail line -- the row error's title used
        // to be our own "This row's action did not finish".
        const rows = element.shadowRoot.querySelector("c-fgrid_custom-datatable").errors.rows;
        const rowError = rows[target.Id];
        expect(rowError.title).toBe("Your changes couldn't be saved.");
        expect(rowError.messages).toEqual([]);
    });

    it("leaves the stale row in the collection rather than reporting it removed", async () => {
        // Publishing it through outputRemovedRecords would tell the calling flow
        // that this action removed it, and a Delete Records element fed from that
        // would then fail on an already-deleted id.
        getRecordsByIds.mockResolvedValue([]);
        const element = build_();
        const removed = [];
        element.addEventListener("fgridattributechange", (event) => {
            if (event.detail?.attributeName === "outputRemovedRecords") {
                removed.push(event.detail.value);
            }
        });

        clickAction(element);
        await settle();

        expect(removed.flat().filter(Boolean)).toEqual([]);
        expect(element.shadowRoot.querySelector("c-fgrid_custom-datatable").data).toHaveLength(2);
    });

    it("hands the launched flow the row as edited, so finishing unchanged keeps the edit", async () => {
        getRecordsByIds.mockResolvedValue([{ ...target }]);
        const element = build_();
        await Promise.resolve();
        const table = () => element.shadowRoot.querySelector("c-fgrid_custom-datatable");
        table().dispatchEvent(
            new CustomEvent("save", { detail: { draftValues: [{ Id: target.Id, Name: "Edited" }] } })
        );
        await Promise.resolve();

        // The flow returns what it was given, as FlowGrid_Edit_Account does on Finish.
        const opened = [];
        FgridFlowActionModal.open = jest.fn((props) => {
            opened.push(props);
            const record = props.flowInputVariables.find((variable) => variable.name === "record").value;
            return Promise.resolve({
                status: "FINISHED",
                outputVariables: [{ name: "record", objectType: "Account", value: { ...record } }]
            });
        });
        clickAction(element);
        await settle();
        await settle();

        expect(opened[0].flowInputVariables.find((variable) => variable.name === "record").value.Name).toBe("Edited");
        expect(table().data.find((row) => row.Id === target.Id).Name).toBe("Edited");
        expect(element.outputEditedRecords.map((record) => record.Name)).toEqual(["Edited"]);
    });

    it("launches when the record is still there", async () => {
        getRecordsByIds.mockResolvedValue([{ ...target }]);
        const opened = stubFlowModal(undefined);
        const element = build_();

        clickAction(element);
        await settle();

        expect(opened).toHaveLength(1);
        expect(opened[0].flowApiName).toBe("Some_Flow");
        expect(opened[0].size).toBe("medium");
    });

    it("passes the close lock to the modal", async () => {
        // `disableClose` is the base class's own property, set through `open()` as
        // the docs prescribe. It disables the close button and blocks Escape and
        // `close()`; it does not hide the button, which is not available to us.
        getRecordsByIds.mockResolvedValue([{ ...target }]);
        const opened = stubFlowModal(undefined);
        const element = build({
            records: records(2),
            rowActions: actions({ type: "Flow", flowApiName: "Some_Flow", flowRecordVariable: "record" }),
            rowActionFlowPreventClose: true
        });

        clickAction(element);
        await settle();

        expect(opened[0].disableClose).toBe(true);
    });

    describe("the row is shaped for the variable the flow declared", () => {
        // eslint-disable-next-line no-undef
        const flowVariables = require("@salesforce/apex/FlowGridController.getFlowVariables").default;

        /** A user-defined grid whose row action launches a flow. */
        function buildUdo(props = {}) {
            return build({
                isUserDefinedObject: true,
                objectApiName: "User",
                columnFields: "Id, Name, Amount",
                recordsJson: '[{"Id":"1","Name":"Acme","Amount":5000}]',
                rowActions: actions({ type: "Flow", flowApiName: "Some_Flow", flowRecordVariable: "row" }),
                ...props
            });
        }

        it("sends JSON to a Text variable", async () => {
            // The Record Input Variable is free text, so a user-defined grid has no
            // choice but to name a Text variable. It used to be handed over as
            // type SObject regardless.
            const opened = stubFlowModal(undefined);
            const element = buildUdo();
            flowVariables.emit([{ apiName: "row", dataType: "String", isInput: true, isOutput: true }]);
            await settle();

            clickAction(element, { Id: "1", Name: "Acme", Amount: 5000 });
            await settle();

            const sent = opened[0].flowInputVariables.find((v) => v.name === "row");
            expect(sent.type).toBe("String");
            expect(JSON.parse(sent.value)).toMatchObject({ Id: "1", Name: "Acme" });
        });

        it("still sends the record itself to an SObject variable", async () => {
            getRecordsByIds.mockResolvedValue([{ ...target }]);
            const opened = stubFlowModal(undefined);
            const element = build_();
            flowVariables.emit([{ apiName: "record", dataType: "SObject", isInput: true, isOutput: true }]);
            await settle();

            clickAction(element);
            await settle();

            const sent = opened[0].flowInputVariables.find((v) => v.name === "record");
            expect(sent.type).toBe("SObject");
            expect(sent.value).toMatchObject({ Id: target.Id });
        });

        it("falls back to the source mode before the variable list arrives", async () => {
            const opened = stubFlowModal(undefined);
            const element = buildUdo();

            clickAction(element, { Id: "1", Name: "Acme", Amount: 5000 });
            await settle();

            expect(opened[0].flowInputVariables.find((v) => v.name === "row").type).toBe("String");
        });

        it("reads the edited row back out of a Text variable", async () => {
            // The help text promises the flow can hand the record back. Through a
            // Text variable that returns a JSON string, which used to match no
            // branch at all, so the edit was silently dropped.
            stubFlowModal({
                status: "FINISHED",
                outputVariables: [{ name: "row", value: '{"Id":"1","Name":"Acme Renamed","Amount":9000}' }]
            });
            const element = buildUdo();
            flowVariables.emit([{ apiName: "row", dataType: "String", isInput: true, isOutput: true }]);
            await settle();

            clickAction(element, { Id: "1", Name: "Acme", Amount: 5000 });
            await settle();

            const table = element.shadowRoot.querySelector("c-fgrid_custom-datatable");
            expect(table.data.find((r) => r.Id === "1").Name).toBe("Acme Renamed");
        });

        it("ignores a malformed string rather than losing the result", async () => {
            stubFlowModal({
                status: "FINISHED",
                outputVariables: [
                    { name: "row", value: "not json" },
                    { name: "Name", value: "From Field Output" }
                ]
            });
            const element = buildUdo();
            flowVariables.emit([{ apiName: "row", dataType: "String", isInput: true, isOutput: true }]);
            await settle();

            clickAction(element, { Id: "1", Name: "Acme", Amount: 5000 });
            await settle();

            // Falls through to the field-level outputs instead of dropping it.
            const table = element.shadowRoot.querySelector("c-fgrid_custom-datatable");
            expect(table.data.find((r) => r.Id === "1").Name).toBe("From Field Output");
        });
    });

    it("leaves the modal dismissible when the lock is off", async () => {
        getRecordsByIds.mockResolvedValue([{ ...target }]);
        const opened = stubFlowModal(undefined);
        const element = build_();

        clickAction(element);
        await settle();

        expect(opened[0].disableClose).toBe(false);
    });

    it("reports a deletion with the delete message, not the success message", async () => {
        // "Updated" is wrong for a row that has gone, so a deletion gets its own
        // wording -- still the success variant, because the action did
        // what it was asked to.
        getRecordsByIds.mockResolvedValueOnce([{ ...target }]).mockResolvedValue([]);
        stubFlowModal({ status: "FINISHED", outputVariables: [] });
        const element = build_();
        const seen = toasts();

        clickAction(element);
        await settle();
        await settle();

        expect(seen).toHaveLength(1);
        expect(seen[0].variant).toBe("success");
        // No metadata here, so no object label or record name to give.
        expect(seen[0].label).toBe("The record was deleted.");
    });

    it("names the object and the record it deleted, as Salesforce does", async () => {
        // eslint-disable-next-line no-undef
        const metadata = require("@salesforce/apex/FlowGridController.getGridMetadata").default;
        getRecordsByIds.mockResolvedValueOnce([{ ...target }]).mockResolvedValue([]);
        stubFlowModal({ status: "FINISHED", outputVariables: [] });
        const element = build_();
        metadata.emit({
            objectInfo: {
                apiName: "Account",
                isAccessible: true,
                label: "Account",
                pluralLabel: "Accounts",
                nameField: "Name"
            },
            columns: []
        });
        const seen = toasts();

        clickAction(element);
        await settle();
        await settle();

        expect(seen[0].label).toBe(`Account "${target.Name}" was deleted.`);
    });

    it("offers no Undo for a record the flow deleted", async () => {
        // It is gone from Salesforce; putting it back would show a row that does not exist.
        getRecordsByIds.mockResolvedValueOnce([{ ...target }]).mockResolvedValue([]);
        stubFlowModal({ status: "FINISHED", outputVariables: [] });
        const element = build_();

        clickAction(element);
        await settle();
        await settle();

        expect(element.removedCount).toBe(1);
        const labels = [...element.shadowRoot.querySelectorAll("lightning-button")].map((button) => button.label);
        expect(labels).not.toContain("Undo");
    });

    it("marks the failing row for every failure, not just the stale one", async () => {
        // `_flowRecord` was nulled as soon as `open()` resolved, and the row error
        // keys off it, so a flow ERROR marked no row at all. Still worth asserting
        // now the wording is shared: without the record the row error cannot render
        // however good the message is.
        getRecordsByIds.mockResolvedValue([{ ...target }]);
        stubFlowModal({ status: "ERROR" });
        const element = build_();

        clickAction(element);
        await settle();
        await settle();

        const rows = element.shadowRoot.querySelector("c-fgrid_custom-datatable").errors.rows;
        expect(rows[target.Id].title).toBe("Your changes couldn't be saved.");
        expect(rows[target.Id].messages).toEqual([]);
    });

    it("keeps the flow's own fault text as the one detail line", async () => {
        // The single exception to folding everything into the fixed error wording.
        // `error.body.message` is the flow's own fault, wrapped by
        // FlowGridController -- the one error here the grid does not author, and the
        // most useful thing it ever gets. It goes on the row, never in the toast.
        getRecordsByIds.mockResolvedValue([{ ...target }]);
        runFlow.mockRejectedValue({ body: { message: "The flow Delete_It did not run: DML failed." } });
        const element = build({
            records: records(2),
            rowActions: actions({
                type: "Flow",
                flowApiName: "Some_Flow",
                flowLaunchMode: "Headless",
                flowRecordVariable: "record"
            })
        });
        const seen = toasts();

        clickAction(element);
        await settle();
        await settle();

        expect(seen[0].label).toBe("Your changes couldn't be saved.");
        const rows = element.shadowRoot.querySelector("c-fgrid_custom-datatable").errors.rows;
        expect(rows[target.Id].title).toBe("Your changes couldn't be saved.");
        expect(rows[target.Id].messages).toEqual(["The flow Delete_It did not run: DML failed."]);
    });

    it("uses Salesforce's own wording for success", async () => {
        // Fixed, to match the platform's toasts; there are no message properties.
        getRecordsByIds.mockResolvedValue([{ ...target }]);
        stubFlowModal({ status: "FINISHED", outputVariables: [] });
        const element = build({
            records: records(2),
            rowActions: actions({ type: "Flow", flowApiName: "Some_Flow", flowRecordVariable: "record" })
        });
        const seen = toasts();

        clickAction(element);
        await settle();
        await settle();

        expect(seen).toHaveLength(1);
        expect(seen[0].label).toBe("Your changes are saved.");
    });

    it("sends no links and no mode, so rich text stays off and dismissal is the platform's", async () => {
        // Rich text is NOT supported. `labelLinks` is what the docs describe as
        // switching on `lightning-formatted-rich-text`; it was tried empty and with
        // a real link in the template, and neither rendered the markup, so nothing
        // here sets it. Leaving `mode` unset keeps the platform's variant-derived
        // dismissal: success auto-dismisses, error stays.
        getRecordsByIds.mockResolvedValue([{ ...target }]);
        stubFlowModal({ status: "FINISHED", outputVariables: [] });
        const element = build_();
        const seen = toasts();

        clickAction(element);
        await settle();
        await settle();

        expect(seen[0].labelLinks).toBeUndefined();
        expect(seen[0].mode).toBeUndefined();
        expect(Object.keys(seen[0]).sort()).toEqual(["label", "variant"]);
    });

    it("reports a flow that errored as an error, and stays silent on cancel", async () => {
        getRecordsByIds.mockResolvedValue([{ ...target }]);
        stubFlowModal({ status: "ERROR" });
        const element = build_();
        const seen = toasts();

        clickAction(element);
        await settle();

        expect(seen).toHaveLength(1);
        expect(seen[0].variant).toBe("error");

        // Dismissing resolves undefined. Nothing happened, so nothing is announced.
        stubFlowModal(undefined);
        clickAction(element);
        await settle();

        expect(seen.filter((toast) => toast.variant === "success")).toEqual([]);
    });
});

describe("a row-action flow that saves its own changes", () => {
    // When the launched flow does its own DML the change is not pending, so it must
    // not reach Edited Records — the calling flow would save it a second time. But
    // the cell still has to show it, because the collection the grid was handed is
    // now stale. Hence the display-only overlay.
    //
    // The grid re-reads the row after every flow action, so what the DATABASE returns
    // is the whole test: it is what decides saved from unsaved. An earlier version of
    // these tests left the mock returning undefined, which the grid correctly read as
    // "the record was deleted" — it asserted nothing about this feature.
    const target = records(2)[0];

    function build_(props, action = {}) {
        return build({
            records: records(2),
            rowActions: actions({ type: "Flow", flowApiName: "Some_Flow", flowRecordVariable: "record", ...action }),
            ...props
        });
    }

    /**
     * Runs the row action with the flow resolving a record.
     *
     * The flow lives in a `lightning/modal` now, so there is no `lightning-flow` in
     * this grid to dispatch `statuschange` on -- `open()` resolves the outcome. The
     * two settles cover the existence pre-check and the modal's promise.
     */
    async function runAction(element, flowReturns) {
        stubFlowModal({
            status: "FINISHED",
            outputVariables: [{ name: "record", value: flowReturns }]
        });
        element.shadowRoot.querySelector("c-fgrid_custom-datatable").dispatchEvent(
            new CustomEvent("rowaction", {
                detail: { action: { name: "fgridRowAction" }, row: target }
            })
        );
        await new Promise((resolve) => setTimeout(resolve, 0));
        await new Promise((resolve) => setTimeout(resolve, 0));
    }

    function rowFor(element) {
        const table = element.shadowRoot.querySelector("c-fgrid_custom-datatable");
        return table.data.find((candidate) => candidate.Id === target.Id);
    }

    it("keeps the change pending when the database shows it was not saved", async () => {
        getRecordsByIds.mockResolvedValue([{ ...target }]);
        const element = build_({}, { flowSavesChanges: true });
        await Promise.resolve();

        await runAction(element, { ...target, Industry: "Banking" });

        // The admin said the flow saves, but it demonstrably did not, so the grid does
        // not take their word for it.
        expect(element.editedCount).toBe(1);
        expect(rowFor(element).Industry).toBe("Banking");
    });

    it("drops the change when the database shows it was saved", async () => {
        getRecordsByIds.mockResolvedValue([{ ...target, Industry: "Banking" }]);
        const element = build_({}, { flowSavesChanges: true });
        await Promise.resolve();

        await runAction(element, { ...target, Industry: "Banking" });

        expect(element.editedCount).toBe(0);
        expect(element.outputEditedRecords).toEqual([]);
        // Still displayed, from the overlay rather than from the pending set.
        expect(rowFor(element).Industry).toBe("Banking");
    });

    it("reports only the unsaved remainder when a flow saves some fields", async () => {
        // All-or-nothing would be wrong in both directions here.
        getRecordsByIds.mockResolvedValue([{ ...target, Industry: "Banking" }]);
        const element = build_({}, { flowSavesChanges: true });
        await Promise.resolve();

        await runAction(element, { ...target, Industry: "Banking", Name: "Not Saved Yet" });

        expect(element.editedCount).toBe(1);
        const [edited] = element.outputEditedRecords;
        expect(edited.Name).toBe("Not Saved Yet");
    });

    it("leaves the change pending when the property is off", async () => {
        // Default behavior is unchanged: everything a flow returns is pending, even
        // if the database already agrees.
        getRecordsByIds.mockResolvedValue([{ ...target, Industry: "Banking" }]);
        const element = build_({});
        await Promise.resolve();

        await runAction(element, { ...target, Industry: "Banking" });

        expect(element.editedCount).toBe(1);
    });
});

describe("actioned record ids accumulate", () => {
    // Actioned Record holds only the most recent click, which is what makes it useful
    // for reacting on the same screen and useless for reporting afterwards. The
    // collection answers the other question: which rows were actioned in total.
    function clickRowAction(element, row) {
        element.shadowRoot.querySelector("c-fgrid_custom-datatable").dispatchEvent(
            new CustomEvent("rowaction", {
                detail: { action: { name: "fgridRowAction" }, row }
            })
        );
        return Promise.resolve();
    }

    it("collects one id per actioned row, in click order", async () => {
        const element = build({ records: records(3), rowActions: actions({ type: "Remove" }) });
        await Promise.resolve();
        const [first, second, third] = records(3);

        await clickRowAction(element, third);
        await clickRowAction(element, first);
        await clickRowAction(element, second);

        expect(element.outputActionedRecordIds).toEqual([third.Id, first.Id, second.Id]);
    });

    it("collapses a repeated action on the same row", async () => {
        // It records which rows were actioned, not how many times.
        const element = build({
            records: records(2),
            rowActions: actions({ type: "Flow", flowApiName: "Some_Flow" })
        });
        await Promise.resolve();
        const [first] = records(2);

        await clickRowAction(element, first);
        await clickRowAction(element, first);
        await clickRowAction(element, first);

        expect(element.outputActionedRecordIds).toEqual([first.Id]);
    });

    it("keeps the single output pointing at the most recent click", async () => {
        // Both outputs coexist; neither replaces the other.
        const element = build({ records: records(2), rowActions: actions({ type: "Remove" }) });
        await Promise.resolve();
        const [first, second] = records(2);

        await clickRowAction(element, first);
        await clickRowAction(element, second);

        expect(element.outputActionedRecord.Id).toBe(second.Id);
        expect(element.outputActionedRecordIds).toEqual([first.Id, second.Id]);
    });
});

describe("selection limits and control", () => {
    function table(element) {
        return element.shadowRoot.querySelector("c-fgrid_custom-datatable");
    }

    it("caps Single at one row regardless of the maximum", async () => {
        const element = build({ records: records(5), selectionMode: "Single", maxSelection: 4 });
        await Promise.resolve();

        expect(table(element).maxRowSelection).toBe(1);
    });

    it("applies the maximum only for Multiple, and leaves it open when blank", async () => {
        const capped = build({ records: records(5), selectionMode: "Multiple", maxSelection: 3 });
        await Promise.resolve();
        expect(table(capped).maxRowSelection).toBe(3);

        const open = build({ records: records(5), selectionMode: "Multiple" });
        await Promise.resolve();
        expect(table(open).maxRowSelection).toBeUndefined();
    });

    it("uses a checkbox for single selection only when asked", async () => {
        // The distinction is whether the selection can be undone: a radio cannot be
        // cleared once chosen, a checkbox can. That is why no Clear Selection button
        // is needed any more.
        const radio = build({ records: records(2), selectionMode: "Single" });
        await Promise.resolve();
        expect(table(radio).singleRowSelectionMode).toBeUndefined();

        const checkbox = build({
            records: records(2),
            selectionMode: "Single",
            singleSelectControl: "Checkbox"
        });
        await Promise.resolve();
        expect(table(checkbox).singleRowSelectionMode).toBe("checkbox");
    });

    it("requires the minimum before the screen will advance", async () => {
        const element = build({ records: records(5), selectionMode: "Multiple", minSelection: 2 });
        await Promise.resolve();

        const result = element.validate();
        expect(result.isValid).toBe(false);
        expect(result.errorMessage).toBe("Select at least 2 rows to continue.");
    });

    it("ignores the minimum for Single, where Require is the switch", async () => {
        const element = build({ records: records(5), selectionMode: "Single", minSelection: 3 });
        await Promise.resolve();

        expect(element.validate().isValid).toBe(true);
    });

    it("still requires one row for Single when Require is on", async () => {
        const element = build({ records: records(5), selectionMode: "Single", isRequired: true });
        await Promise.resolve();

        const result = element.validate();
        expect(result.isValid).toBe(false);
        expect(result.errorMessage).toBe("Select at least one row to continue.");
    });
});

describe("auto-saving edits", () => {
    // The Cancel and Save buttons do not appear because nothing is ever pending, not
    // because they are hidden. The bottom bar itself stays, which is where
    // table-level errors surface — the reference forbids suppressing it.
    function change(element, drafts) {
        element.shadowRoot
            .querySelector("c-fgrid_custom-datatable")
            .dispatchEvent(new CustomEvent("cellchange", { detail: { draftValues: drafts } }));
        return Promise.resolve();
    }

    it("commits on cell change and leaves nothing pending", async () => {
        const element = build({ records: records(2), autoSaveEdits: true });
        await Promise.resolve();
        const [first] = records(2);

        await change(element, [{ Id: first.Id, Name: "Saved immediately" }]);

        expect(element.editedCount).toBe(1);
        expect(element.shadowRoot.querySelector("c-fgrid_custom-datatable").draftValues).toEqual([]);
    });

    it("holds the edit as a draft when auto-save is off", async () => {
        const element = build({ records: records(2) });
        await Promise.resolve();
        const [first] = records(2);

        await change(element, [{ Id: first.Id, Name: "Pending" }]);

        expect(element.editedCount).toBe(0);
        expect(element.shadowRoot.querySelector("c-fgrid_custom-datatable").draftValues).toHaveLength(1);
    });

    it("still resolves a draft keyed by columnKey", async () => {
        // Auto-save takes its own path through the handler, so it needs the same
        // columnKey translation the Save path does.
        const element = build({ records: records(2), autoSaveEdits: true });
        await Promise.resolve();
        const table = element.shadowRoot.querySelector("c-fgrid_custom-datatable");
        const nameColumn = table.columns.find((column) => column.fieldName === "Name");
        const [first] = records(2);

        await change(element, [{ Id: first.Id, [nameColumn.columnKey]: "Renamed" }]);

        const row = element.shadowRoot
            .querySelector("c-fgrid_custom-datatable")
            .data.find((candidate) => candidate.Id === first.Id);
        expect(row.Name).toBe("Renamed");
    });
});

describe("editing a percent", () => {
    it("saves the whole percent the user typed, as a record page does", async () => {
        // The editor shows 67 for 67%, so the draft is 67 and must not be scaled.
        const element = build({
            records: [{ Id: "001x000000000000", Name: "Acme", Margin__c: 25 }],
            columnFields: '["Name","Margin__c"]',
            columnConfig: '{"Margin__c":{"type":"percent","editable":true}}',
            autoSaveEdits: true
        });
        await Promise.resolve();
        const table = element.shadowRoot.querySelector("c-fgrid_custom-datatable");
        const column = table.columns.find((candidate) => candidate.fieldName === "Margin__c");
        expect(table.data[0].Margin__c).toBe(25);

        table.dispatchEvent(
            new CustomEvent("cellchange", {
                detail: { draftValues: [{ Id: "001x000000000000", [column.columnKey]: "67" }] }
            })
        );
        await Promise.resolve();

        expect(element.outputEditedRecords[0].Margin__c).toBe("67");
    });
});

describe("sort state is keyed by columnKey", () => {
    // The datatable identifies a column by columnKey once one exists, and echoes it
    // back on the sort event. Feeding `sorted-by` the fieldName instead meant it never
    // recognized the column as sorted, refused to flip, and emitted nothing at all on
    // the second click — a grid that could only sort ascending.
    function sort(element, detail) {
        element.shadowRoot.querySelector("c-fgrid_custom-datatable").dispatchEvent(new CustomEvent("sort", { detail }));
        return Promise.resolve();
    }

    it("echoes the columnKey back as sorted-by", async () => {
        const element = build({ records: records(3) });
        await Promise.resolve();
        const table = element.shadowRoot.querySelector("c-fgrid_custom-datatable");
        const column = table.columns.find((candidate) => candidate.fieldName === "Name");

        await sort(element, { fieldName: "Name", columnKey: column.columnKey, sortDirection: "asc" });

        expect(table.sortedBy).toBe(column.columnKey);
        expect(table.sortedBy).not.toBe("Name");
    });

    it("accepts the flipped direction on a second sort", async () => {
        const element = build({ records: records(3) });
        await Promise.resolve();
        const table = element.shadowRoot.querySelector("c-fgrid_custom-datatable");
        const column = table.columns.find((candidate) => candidate.fieldName === "Name");

        await sort(element, { fieldName: "Name", columnKey: column.columnKey, sortDirection: "asc" });
        await sort(element, { fieldName: "Name", columnKey: column.columnKey, sortDirection: "desc" });

        expect(table.sortedDirection).toBe("desc");
        expect(table.data.map((row) => row.Name)).toEqual(["Account 2", "Account 1", "Account 0"]);
    });

    it("reports the real field to the flow, not the columnKey", async () => {
        const element = build({ records: records(3) });
        await Promise.resolve();
        const column = element.shadowRoot
            .querySelector("c-fgrid_custom-datatable")
            .columns.find((candidate) => candidate.fieldName === "Name");

        await sort(element, { fieldName: "Name", columnKey: column.columnKey, sortDirection: "asc" });

        expect(element.sortedBy).toBe("Name");
    });
});

describe("errors are undefined rather than empty when nothing is wrong", () => {
    // Tidiness, not a fix. This was changed on the theory that an empty `errors`
    // object switched on the datatable's own row number column. Measured in a
    // running flow afterwards: `showRowNumberColumn` was still true with `errors`
    // undefined, so the theory was wrong -- the cause was leaving
    // `show-row-number-column` unset. Pinned anyway because `{}` is a poor way to
    // say "nothing is wrong".
    const datatable = (element) => element.shadowRoot.querySelector("c-fgrid_custom-datatable");

    it("sends undefined, not an empty object, when nothing is wrong", async () => {
        const element = build({ records: records(3) });
        await Promise.resolve();

        expect(datatable(element).errors).toBeUndefined();
    });

    it("still sends a real error when there is one", async () => {
        getRecordsByIds.mockResolvedValue([]);
        const element = build({
            records: records(2),
            rowActions: actions({ type: "Flow", flowApiName: "Some_Flow", flowRecordVariable: "record" })
        });
        await Promise.resolve();

        datatable(element).dispatchEvent(
            new CustomEvent("rowaction", {
                detail: { action: { name: "fgridRowAction" }, row: records(2)[0] }
            })
        );
        await new Promise((resolve) => setTimeout(resolve, 0));

        expect(datatable(element).errors).toBeDefined();
        expect(datatable(element).errors.rows).toBeDefined();
    });
});

describe("grid height defaults only where a scroll boundary is needed", () => {
    // The 30rem default exists so `loadmore` has something to fire against. It was
    // applied unconditionally, so a paginated grid was forced to 30rem whatever it
    // held -- ten short rows above a slab of empty grid -- and the help text's
    // "leave blank to fit all rows" was simply false.
    const style = (element) => element.shadowRoot.querySelector(".grid__wrapper").getAttribute("style") || "";

    it("defaults to 30rem when rows load by scrolling", async () => {
        const element = build({ records: records(50) });
        await Promise.resolve();

        expect(style(element)).toContain("height: 30rem");
    });

    it("sets no height at all when paginated and nothing is configured", async () => {
        const element = build({ records: records(50), rowLoading: "Paginate", recordsPerPage: 10 });
        await Promise.resolve();

        expect(style(element)).not.toContain("height");
    });

    it("honors an explicit height in either mode", async () => {
        const scrolling = build({ records: records(50), tableHeight: "20rem" });
        await Promise.resolve();
        expect(style(scrolling)).toContain("height: 20rem");

        const paginated = build({
            records: records(50),
            rowLoading: "Paginate",
            recordsPerPage: 10,
            tableHeight: "20rem"
        });
        await Promise.resolve();
        expect(style(paginated)).toContain("height: 20rem");
    });
});

describe("row numbers continue across pages", () => {
    // The datatable numbers the rows it is HANDED, and in Paginate mode that is one
    // page at a time -- so without an offset, page two of ten-per-page showed rows
    // 11-20 numbered 1-10. Two different records both labeled "1" is worse than no
    // numbers at all.
    //
    // This matters more than it looks, because on an editable grid the platform
    // forces its row number column ON regardless of the setting -- see
    // `showRowNumbers`. The offset is what makes that forced column correct.
    const datatable = (element) => element.shadowRoot.querySelector("c-fgrid_custom-datatable");

    it("offsets by nothing on the first page", async () => {
        const element = build({
            records: records(30),
            rowLoading: "Paginate",
            recordsPerPage: 10,
            showRowNumbers: true
        });
        await Promise.resolve();

        expect(datatable(element).rowNumberOffset).toBe(0);
    });

    it("offsets by a page's worth on the second page", async () => {
        const element = build({
            records: records(30),
            rowLoading: "Paginate",
            recordsPerPage: 10,
            showRowNumbers: true
        });
        await Promise.resolve();

        element.shadowRoot
            .querySelector("c-fgrid_pagination")
            .dispatchEvent(new CustomEvent("pagechange", { detail: { page: 2 } }));
        await Promise.resolve();

        expect(datatable(element).rowNumberOffset).toBe(10);
    });

    it("offsets by nothing in scroll mode, where the window starts at the top", async () => {
        const element = build({ records: records(300), showRowNumbers: true });
        await Promise.resolve();

        expect(datatable(element).rowNumberOffset).toBe(0);
    });

    it("passes the setting through, for the read-only grids where it is honored", async () => {
        // Passed faithfully, but the PLATFORM overrides it upward: an editable
        // column forces `show-row-number-column` true and the docs say that cannot
        // be overridden. So this asserts what we send, not what renders -- the jest
        // stub does not model the override.
        const on = build({ records: records(3), showRowNumbers: true });
        await Promise.resolve();
        expect(datatable(on).showRowNumberColumn).toBe(true);

        const off = build({ records: records(3) });
        await Promise.resolve();
        expect(datatable(off).showRowNumberColumn).toBe(false);
    });
});

describe("selection Id outputs and the record count", () => {
    function selectRows(element, rows) {
        element.shadowRoot
            .querySelector("c-fgrid_custom-datatable")
            .dispatchEvent(new CustomEvent("rowselection", { detail: { selectedRows: rows } }));
        return Promise.resolve();
    }

    function clickRowAction(element, row) {
        element.shadowRoot.querySelector("c-fgrid_custom-datatable").dispatchEvent(
            new CustomEvent("rowaction", {
                detail: { action: { name: "fgridRowAction" }, row }
            })
        );
        return Promise.resolve();
    }

    it("reports the selected Ids as a collection and as a SOQL list", async () => {
        const all = records(3);
        const element = build({ records: all, selectionMode: "Multiple" });
        await Promise.resolve();

        await selectRows(element, [all[0], all[2]]);

        expect(element.outputSelectedRecordIds).toEqual([all[0].Id, all[2].Id]);
        expect(element.selectedRecordIdsForQuery).toBe(`'${all[0].Id}','${all[2].Id}'`);
    });

    it("clears both when nothing is selected", async () => {
        const all = records(2);
        const element = build({ records: all, selectionMode: "Multiple" });
        await Promise.resolve();
        await selectRows(element, [all[0]]);

        await selectRows(element, []);

        expect(element.outputSelectedRecordIds).toEqual([]);
        expect(element.selectedRecordIdsForQuery).toBeNull();
    });

    it("escapes a key that would break out of the SOQL string", async () => {
        const rows = [{ Id: "a'b\\c", Name: "Odd" }];
        const element = build({ records: rows, selectionMode: "Multiple" });
        await Promise.resolve();

        await selectRows(element, rows);

        expect(element.selectedRecordIdsForQuery).toBe("'a\\'b\\\\c'");
    });

    it("publishes every row as Remaining Records on load, before any removal", async () => {
        const all = records(3);
        const element = build({ records: all, rowActions: actions({ type: "Remove" }) });
        await Promise.resolve();

        expect(element.outputRemainingRecords.map((r) => r.Id)).toEqual(all.map((r) => r.Id));
        expect(JSON.parse(element.outputRemainingRecordsJson)).toHaveLength(3);
        expect(element.removedCount).toBe(0);
    });

    it("republishes Remaining Records when the incoming records change", async () => {
        const element = build({ records: records(3) });
        await Promise.resolve();

        element.records = records(5);
        await Promise.resolve();

        expect(element.outputRemainingRecords).toHaveLength(5);
    });

    it("leaves Remaining Records empty on load for a user-defined object, with the JSON filled", async () => {
        const element = build({
            isUserDefinedObject: true,
            columnFields: "Id, Name",
            recordsJson: '[{"Id":"1","Name":"Acme"},{"Id":"2","Name":"Globex"}]'
        });
        await Promise.resolve();

        expect(element.outputRemainingRecords).toEqual([]);
        expect(JSON.parse(element.outputRemainingRecordsJson)).toHaveLength(2);
    });

    it("sends Number of Records to Flow once it is on the page", async () => {
        // Flow only hears events dispatched after the component is connected;
        // anything the records setter sends before that is lost. Listening only
        // from connection on is what makes this test able to fail.
        const element = createElement("c-fgrid_flow-grid", { is: FgridFlowGrid });
        Object.assign(element, { objectApiName: "Account", columnFields: '["Name"]', records: records(3) });
        const sent = [];
        element.addEventListener("lightning__flowattributechange", (event) => {
            if (event.detail?.attributeName === "recordCount") sent.push(event.detail.value);
        });
        document.body.appendChild(element);
        await Promise.resolve();

        expect(sent).toEqual([3]);
    });

    it("sends a preselection to Flow once it is on the page", async () => {
        const all = records(3);
        const element = createElement("c-fgrid_flow-grid", { is: FgridFlowGrid });
        Object.assign(element, {
            objectApiName: "Account",
            columnFields: '["Name"]',
            selectionMode: "Multiple",
            preSelectedRecords: [all[0], all[2]],
            records: all
        });
        const sent = [];
        element.addEventListener("lightning__flowattributechange", (event) => {
            if (event.detail?.attributeName === "outputSelectedRecordIds") sent.push(event.detail.value);
        });
        document.body.appendChild(element);
        await Promise.resolve();

        expect(sent).toEqual([[all[0].Id, all[2].Id]]);
    });

    it("counts the rows on load, and again after a removal and its undo", async () => {
        const element = build({ records: records(3), rowActions: actions({ type: "Remove" }) });
        await Promise.resolve();
        expect(element.recordCount).toBe(3);

        await clickRowAction(element, records(3)[0]);
        expect(element.recordCount).toBe(2);

        const undo = [...element.shadowRoot.querySelectorAll("lightning-button")].find(
            (button) => button.label === "Undo"
        );
        undo.click();
        await Promise.resolve();
        expect(element.recordCount).toBe(3);
    });

    it("is not changed by a search", async () => {
        const element = build({ records: records(3), showSearchBar: true });
        await Promise.resolve();
        const search = element.shadowRoot.querySelector(".grid__search lightning-input");
        search.value = "Account 1";
        search.dispatchEvent(new CustomEvent("change"));
        await Promise.resolve();

        // The search did narrow the grid, so the count is what is being tested.
        expect(element.shadowRoot.querySelector("c-fgrid_custom-datatable").data).toHaveLength(1);
        expect(element.recordCount).toBe(3);
    });
});

describe("the Go to Next Screen row action", () => {
    async function clickWith(props) {
        const element = build({ records: records(2), rowActions: actions({ type: "Next" }), ...props });
        await Promise.resolve();
        const fired = { next: 0, finish: 0 };
        element.addEventListener("lightning__flownavigationnext", () => (fired.next += 1));
        element.addEventListener("lightning__flownavigationfinish", () => (fired.finish += 1));
        element.shadowRoot.querySelector("c-fgrid_custom-datatable").dispatchEvent(
            new CustomEvent("rowaction", {
                detail: { action: { name: "fgridRowAction" }, row: records(2)[1] }
            })
        );
        await Promise.resolve();
        return { element, fired };
    }

    it("puts the clicked row in Actioned Record and moves to the next screen", async () => {
        const { element, fired } = await clickWith({ availableActions: ["NEXT", "BACK"] });
        expect(element.outputActionedRecord.Id).toBe(records(2)[1].Id);
        expect(fired).toEqual({ next: 1, finish: 0 });
    });

    it("finishes the flow on its last screen, where there is no Next", async () => {
        const { fired } = await clickWith({ availableActions: ["FINISH", "BACK"] });
        expect(fired).toEqual({ next: 0, finish: 1 });
    });

    it("does nothing on a screen that offers neither", async () => {
        const { fired } = await clickWith({ availableActions: ["BACK"] });
        expect(fired).toEqual({ next: 0, finish: 0 });
    });
});

describe("selection survives paging", () => {
    // The datatable reports only the rows it is rendering. Treating that as the whole
    // selection meant paging away deselected everything the user had picked.
    function selectRows(element, rows) {
        element.shadowRoot
            .querySelector("c-fgrid_custom-datatable")
            .dispatchEvent(new CustomEvent("rowselection", { detail: { selectedRows: rows } }));
        return Promise.resolve();
    }

    function goToPage(element, page) {
        element.shadowRoot
            .querySelector("c-fgrid_pagination")
            .dispatchEvent(new CustomEvent("pagechange", { detail: { page } }));
        return Promise.resolve();
    }

    it("keeps a selection made on an earlier page", async () => {
        const all = records(4);
        const element = build({ records: all, rowLoading: "Paginate", recordsPerPage: 2 });
        await Promise.resolve();

        await selectRows(element, [all[0]]);
        expect(element.selectedCount).toBe(1);

        // Page two: the datatable reports nothing selected, because it can see
        // neither of the rows the user picked.
        await goToPage(element, 2);
        await selectRows(element, []);

        expect(element.selectedCount).toBe(1);
        expect(element.outputSelectedRecords.map((r) => r.Id)).toEqual([all[0].Id]);
    });

    it("accumulates selections across pages", async () => {
        const all = records(4);
        const element = build({ records: all, rowLoading: "Paginate", recordsPerPage: 2 });
        await Promise.resolve();

        await selectRows(element, [all[0]]);
        await goToPage(element, 2);
        await selectRows(element, [all[2]]);

        expect(element.selectedCount).toBe(2);
        expect(element.outputSelectedRecords.map((r) => r.Id).sort()).toEqual([all[0].Id, all[2].Id].sort());
    });

    it("still deselects a row on the page the user is looking at", async () => {
        const all = records(4);
        const element = build({ records: all, rowLoading: "Paginate", recordsPerPage: 2 });
        await Promise.resolve();

        await selectRows(element, [all[0], all[1]]);
        expect(element.selectedCount).toBe(2);

        await selectRows(element, [all[1]]);
        expect(element.selectedCount).toBe(1);
        expect(element.outputSelectedRecords.map((r) => r.Id)).toEqual([all[1].Id]);
    });
});

describe("selection is restored when a page comes back into view", () => {
    function selectRows(element, rows) {
        element.shadowRoot
            .querySelector("c-fgrid_custom-datatable")
            .dispatchEvent(new CustomEvent("rowselection", { detail: { selectedRows: rows } }));
        return Promise.resolve();
    }

    function goToPage(element, page) {
        element.shadowRoot
            .querySelector("c-fgrid_pagination")
            .dispatchEvent(new CustomEvent("pagechange", { detail: { page } }));
        return Promise.resolve();
    }

    function tableSelection(element) {
        return element.shadowRoot.querySelector("c-fgrid_custom-datatable").selectedRows;
    }

    it("ticks the row again on returning to its page", async () => {
        // The state was already right; the checkbox was not. The datatable rebuilds
        // its selection when data changes, so it has to be handed the prop again.
        const all = records(4);
        const element = build({ records: all, rowLoading: "Paginate", recordsPerPage: 2 });
        await Promise.resolve();

        await selectRows(element, [all[0]]);
        await goToPage(element, 2);
        await selectRows(element, []);
        await goToPage(element, 1);

        expect(tableSelection(element)).toEqual([all[0].Id]);
    });

    it("hands the table only the keys it can see", async () => {
        const all = records(4);
        const element = build({ records: all, rowLoading: "Paginate", recordsPerPage: 2 });
        await Promise.resolve();

        await selectRows(element, [all[0]]);
        await goToPage(element, 2);

        // Still selected overall, but nothing on this page to tick.
        expect(element.selectedCount).toBe(1);
        expect(tableSelection(element)).toEqual([]);
    });
});

describe("maximum selection across pages", () => {
    // The datatable is handed only the keys for rows it can see, so its own cap counts
    // one page at a time — three on page one left three more available on page two.
    function selectRows(element, rows) {
        element.shadowRoot
            .querySelector("c-fgrid_custom-datatable")
            .dispatchEvent(new CustomEvent("rowselection", { detail: { selectedRows: rows } }));
        return Promise.resolve();
    }

    function goToPage(element, page) {
        element.shadowRoot
            .querySelector("c-fgrid_pagination")
            .dispatchEvent(new CustomEvent("pagechange", { detail: { page } }));
        return Promise.resolve();
    }

    function build_(props) {
        return build({
            records: records(6),
            selectionMode: "Multiple",
            rowLoading: "Paginate",
            recordsPerPage: 3,
            maxSelection: 3,
            ...props
        });
    }

    it("counts selections made on other pages", async () => {
        const all = records(6);
        const element = build_({});
        await Promise.resolve();

        await selectRows(element, [all[0], all[1], all[2]]);
        expect(element.selectedCount).toBe(3);

        await goToPage(element, 2);
        await selectRows(element, [all[3]]);

        expect(element.selectedCount).toBe(3);
        expect(element.outputSelectedRecords.map((r) => r.Id)).toEqual([all[0].Id, all[1].Id, all[2].Id]);
    });

    it("disables every unselected row once the maximum is reached, on any page", async () => {
        // The datatable grays the remaining checkboxes on the page it can see and
        // leaves them live everywhere else, so the ceiling has to be applied through
        // disabled-rows.
        const all = records(6);
        const element = build_({});
        await Promise.resolve();

        await selectRows(element, [all[0], all[1], all[2]]);
        const table = element.shadowRoot.querySelector("c-fgrid_custom-datatable");
        expect(table.disabledRows).toEqual([]);

        await goToPage(element, 2);
        expect(element.shadowRoot.querySelector("c-fgrid_custom-datatable").disabledRows).toEqual([
            all[3].Id,
            all[4].Id,
            all[5].Id
        ]);
    });

    it("re-enables them when a row is deselected", async () => {
        const all = records(6);
        const element = build_({});
        await Promise.resolve();

        await selectRows(element, [all[0], all[1], all[2]]);
        await selectRows(element, [all[0], all[1]]);

        expect(element.shadowRoot.querySelector("c-fgrid_custom-datatable").disabledRows).toEqual([]);
    });

    it("says so as soon as the maximum is reached, not only when a click is refused", async () => {
        const all = records(6);
        const element = build_({});
        await Promise.resolve();

        await selectRows(element, [all[0], all[1], all[2]]);

        expect(element.shadowRoot.textContent).toContain("Maximum of 3 rows selected");
    });

    it("fills only the room that is left", async () => {
        const all = records(6);
        const element = build_({});
        await Promise.resolve();

        await selectRows(element, [all[0], all[1]]);
        await goToPage(element, 2);
        await selectRows(element, [all[3], all[4]]);

        // One slot left, so the first of the two newly ticked rows takes it.
        expect(element.selectedCount).toBe(3);
        expect(element.outputSelectedRecords.map((r) => r.Id)).toEqual([all[0].Id, all[1].Id, all[3].Id]);
    });

    it("clears the message once a selection succeeds", async () => {
        const all = records(6);
        const element = build_({});
        await Promise.resolve();

        await selectRows(element, [all[0], all[1], all[2]]);
        await goToPage(element, 2);
        await selectRows(element, [all[3]]);
        await goToPage(element, 1);
        await selectRows(element, [all[0]]);

        expect(element.shadowRoot.textContent).not.toContain("Maximum of 3 rows selected");
    });

    it("leaves an uncapped grid alone", async () => {
        const all = records(6);
        const element = build_({ maxSelection: undefined });
        await Promise.resolve();

        await selectRows(element, [all[0], all[1], all[2]]);
        await goToPage(element, 2);
        await selectRows(element, [all[3], all[4], all[5]]);

        expect(element.selectedCount).toBe(6);
    });
});

describe("wrapped line limit", () => {
    // SLDS 2 hardcodes the clamp: `.slds-line-clamp { -webkit-line-clamp: 3 }` in
    // slds-plus.css, with no var() to override. Confirmed in the inspector — the cell
    // carried `--lwc-lineClamp: 6` and nothing read it. So the count cannot be
    // honored and the setting is a switch: three lines, or all of them.
    function linesFor(props) {
        const element = build({ records: records(1), ...props });
        return element.shadowRoot.querySelector("c-fgrid_custom-datatable").wrapTextMaxLines;
    }

    it("sends three when the limit is on, as a number", async () => {
        // The TYPE is the assertion. This passed for weeks against the string "3",
        // while `lightning-datatable` logged `The attribute "wrapTextMaxLines" value
        // passed in is incorrect. "wrapTextMaxLines" value should be an integer > 0`
        // on every single page load. Invisible here because the clamp still applied:
        // the class does not depend on the value surviving validation.
        expect(linesFor({ limitWrappedLines: true })).toBe(3);
        expect(typeof linesFor({ limitWrappedLines: true })).toBe("number");
    });

    it("sends nothing when it is off, so the class is never applied", async () => {
        expect(linesFor({})).toBeUndefined();
        expect(linesFor({ limitWrappedLines: false })).toBeUndefined();
    });

    it("does not try to override the SLDS hook, which cannot work", async () => {
        const element = build({ records: records(1), limitWrappedLines: true });
        const style = element.shadowRoot.querySelector("[class*='grid__wrapper']").style;
        expect(style.getPropertyValue("--slds-g-font-line-clamp")).toBe("");
    });
});

describe("View Only requires nothing", () => {
    // Flow keeps a property it was given, and the editor only stops SHOWING min/max
    // and Require when the mode changes — so a grid switched from Multiple to View only
    // was still demanding rows the user had no way to pick.
    it("ignores a leftover minimum", async () => {
        const element = build({ records: records(4), selectionMode: "None", minSelection: 2 });
        await Promise.resolve();

        expect(element.validate().isValid).toBe(true);
    });

    it("ignores a leftover Require from Single", async () => {
        const element = build({ records: records(4), selectionMode: "None", isRequired: true });
        await Promise.resolve();

        expect(element.validate().isValid).toBe(true);
    });

    it("shows no validation message either", async () => {
        const element = build({ records: records(4), selectionMode: "None", minSelection: 3 });
        await Promise.resolve();

        expect(element.shadowRoot.textContent).not.toContain("Select at least");
    });

    it("still enforces the minimum once selection is turned back on", async () => {
        const element = build({ records: records(4), selectionMode: "Multiple", minSelection: 2 });
        await Promise.resolve();

        expect(element.validate().isValid).toBe(false);
    });
});

describe("reverting an edit un-counts it", () => {
    // The comparison used to run against allKnownRecords, which already has pending
    // edits applied — so it asked "is this different from what I last typed" rather
    // than "different from what we started with". Putting the original value back
    // counted as another change and the record stayed flagged for good.
    function change(element, drafts) {
        element.shadowRoot
            .querySelector("c-fgrid_custom-datatable")
            .dispatchEvent(new CustomEvent("cellchange", { detail: { draftValues: drafts } }));
        return Promise.resolve();
    }

    it("drops the record when every field is back to its original value", async () => {
        const all = records(2);
        const element = build({ records: all, autoSaveEdits: true });
        await Promise.resolve();

        await change(element, [{ Id: all[0].Id, Name: "Changed" }]);
        expect(element.editedCount).toBe(1);

        await change(element, [{ Id: all[0].Id, Name: all[0].Name }]);
        expect(element.editedCount).toBe(0);
        expect(element.outputEditedRecords).toEqual([]);
    });

    it("keeps the fields that are still different", async () => {
        const all = records(2);
        const element = build({ records: all, autoSaveEdits: true });
        await Promise.resolve();

        await change(element, [{ Id: all[0].Id, Name: "Changed", Industry: "Banking" }]);
        await change(element, [{ Id: all[0].Id, Name: all[0].Name }]);

        expect(element.editedCount).toBe(1);
        const [edited] = element.outputEditedRecords;
        expect(edited.Industry).toBe("Banking");
        expect(edited.Name).toBe(all[0].Name);
    });

    it("works the same on the Save path, not just auto-save", async () => {
        const all = records(2);
        const element = build({ records: all });
        await Promise.resolve();
        const table = element.shadowRoot.querySelector("c-fgrid_custom-datatable");

        table.dispatchEvent(new CustomEvent("save", { detail: { draftValues: [{ Id: all[0].Id, Name: "Changed" }] } }));
        await Promise.resolve();
        expect(element.editedCount).toBe(1);

        table.dispatchEvent(
            new CustomEvent("save", { detail: { draftValues: [{ Id: all[0].Id, Name: all[0].Name }] } })
        );
        await Promise.resolve();
        expect(element.editedCount).toBe(0);
    });

    it("still shows the reverted value in the grid", async () => {
        const all = records(2);
        const element = build({ records: all, autoSaveEdits: true });
        await Promise.resolve();

        await change(element, [{ Id: all[0].Id, Name: "Changed" }]);
        await change(element, [{ Id: all[0].Id, Name: all[0].Name }]);

        const row = element.shadowRoot
            .querySelector("c-fgrid_custom-datatable")
            .data.find((candidate) => candidate.Id === all[0].Id);
        expect(row.Name).toBe(all[0].Name);
    });
});

describe("change detection is scoped to the columns in use", () => {
    // The signature decides whether incoming data changed enough to discard unsaved
    // edits. Hashing every field a "store all fields" Get returned was
    // O(records x fields) with a sort per record, and it also threw away edits when a
    // field the grid never shows happened to change.
    function editFirst(element, all) {
        element.shadowRoot
            .querySelector("c-fgrid_custom-datatable")
            .dispatchEvent(new CustomEvent("save", { detail: { draftValues: [{ Id: all[0].Id, Name: "Edited" }] } }));
        return Promise.resolve();
    }

    it("keeps unsaved edits when an unshown field changes", async () => {
        const all = records(2).map((record) => ({ ...record, Rating: "Hot" }));
        const element = build({ records: all });
        await Promise.resolve();

        await editFirst(element, all);
        expect(element.editedCount).toBe(1);

        // Same rows, but a field the grid does not display has moved.
        element.records = all.map((record) => ({ ...record, Rating: "Cold" }));
        await Promise.resolve();

        expect(element.editedCount).toBe(1);
    });

    it("still discards them when a displayed field changes", async () => {
        const all = records(2);
        const element = build({ records: all });
        await Promise.resolve();

        await editFirst(element, all);
        expect(element.editedCount).toBe(1);

        element.records = all.map((record, index) => {
            return index === 1 ? { ...record, Industry: "Something else" } : record;
        });
        await Promise.resolve();

        expect(element.editedCount).toBe(0);
    });

    it("still discards them when the collection changes size", async () => {
        const all = records(3);
        const element = build({ records: all });
        await Promise.resolve();

        await editFirst(element, all);
        element.records = all.slice(0, 2);
        await Promise.resolve();

        expect(element.editedCount).toBe(0);
    });
});

describe("the conditional formatting stylesheet", () => {
    // It has to be a GLOBAL stylesheet -- component CSS cannot reach inside
    // lightning-datatable, measured both ways on a record page and in LWR.
    // See repro/datatable-cell-color/ and STATUS 2.3d.

    it("loads once, however many times the grid re-renders", async () => {
        loadStyle.mockClear();
        const element = build({ records: records(2) });
        await Promise.resolve();

        // Force more renders; the stylesheet must not be requested again.
        element.records = records(3);
        await Promise.resolve();
        element.records = records(4);
        await Promise.resolve();

        expect(loadStyle).toHaveBeenCalledTimes(1);
    });

    it("keeps rendering the grid when the stylesheet fails", async () => {
        // Color is the only thing lost. An error banner about a stylesheet
        // tells a site visitor nothing they can act on.
        loadStyle.mockClear();
        loadStyle.mockRejectedValueOnce(new Error("network"));
        const element = build({ records: records(2) });
        await Promise.resolve();
        await Promise.resolve();

        expect(element.shadowRoot.querySelector("c-fgrid_custom-datatable").data).toHaveLength(2);
    });
});

describe("a user-defined object never describes an SObject", () => {
    // eslint-disable-next-line no-undef
    const metadata = require("@salesforce/apex/FlowGridController.getGridMetadata").default;

    it("withholds the object from the describe wire", async () => {
        // The editor maps the generic type to a placeholder so Flow Builder will
        // save the screen, which means objectApiName CAN be set here while there
        // is no real object. Describing it would ask Apex for the JSON's own keys
        // on an object that has never heard of them.
        build({
            isUserDefinedObject: true,
            objectApiName: "User",
            columnFields: "Id, Name, Amount",
            recordsJson: '[{"Id":"1","Name":"Acme","Amount":5000}]'
        });
        await Promise.resolve();

        expect(metadata.getLastConfig().objectApiName).toBeUndefined();
    });

    it("still describes the object for an ordinary record collection", async () => {
        build({ records: records(2) });
        await Promise.resolve();

        expect(metadata.getLastConfig().objectApiName).toBe("Account");
    });

    it("renders the JSON rows with the hand-typed columns", async () => {
        const element = build({
            isUserDefinedObject: true,
            objectApiName: "User",
            columnFields: "Id, Name, Amount",
            recordsJson: '[{"Id":"1","Name":"Acme","Amount":5000},{"Id":"2","Name":"Globex","Amount":2500}]'
        });
        await Promise.resolve();

        const table = element.shadowRoot.querySelector("c-fgrid_custom-datatable");
        expect(table.data).toHaveLength(2);
        expect(table.columns.map((c) => c.fieldName)).toEqual(["Id", "Name", "Amount"]);
        expect(table.data[0].Name).toBe("Acme");
    });
});

describe("picklist record types are fetched once each", () => {
    // eslint-disable-next-line no-undef
    const metadata = require("@salesforce/apex/FlowGridController.getGridMetadata").default;

    /** Metadata with one editable picklist column, so the fan-out has a reason to run. */
    function emitPicklistMetadata(element) {
        metadata.emit({
            objectInfo: { apiName: "Account", isAccessible: true },
            columns: [
                {
                    fieldPath: "Industry",
                    label: "Industry",
                    dataType: "picklist",
                    displayType: "PICKLIST",
                    isAccessible: true,
                    isEditable: true,
                    picklistOptions: [{ label: "Energy", value: "Energy" }]
                }
            ]
        });
        return Promise.resolve().then(() => element);
    }

    // A wire adapter takes one recordTypeId and a component cannot loop wires, so the
    // parent renders one invisible child per DISTINCT record type. The cost scales
    // with record types, not with rows.
    function fetchers(element) {
        return [...element.shadowRoot.querySelectorAll("c-fgrid_picklist-values")].map((el) => el.recordTypeId);
    }

    const withTypes = (ids) =>
        ids.map((recordTypeId, index) => ({
            Id: `001x${index}`,
            Name: `Account ${index}`,
            Industry: "Energy",
            RecordTypeId: recordTypeId
        }));

    it("fetches nothing when filtering is off and no column is dependent", async () => {
        const element = build({ records: records(3) });
        await emitPicklistMetadata(element);

        expect(fetchers(element)).toEqual([]);
    });

    it("fetches exactly one record type for Global", async () => {
        const element = build({
            records: records(3),
            picklistRecordTypeMode: "Global",
            recordTypeId: "012AAA"
        });
        await emitPicklistMetadata(element);

        expect(fetchers(element)).toEqual(["012AAA"]);
    });

    it("de-duplicates record types for Per Row", async () => {
        // Six records, two record types: two fetches, not six. The cost scales with
        // record types, not rows, which is what makes 2000 records affordable.
        const element = build({
            records: withTypes(["012A", "012B", "012A", "012B", "012A", "012B"]),
            picklistRecordTypeMode: "PerRow"
        });
        await emitPicklistMetadata(element);

        expect(fetchers(element).sort()).toEqual(["012A", "012B"]);
    });

    it("falls back to the master record type for a record without one", async () => {
        const element = build({
            records: withTypes(["012A", undefined]),
            picklistRecordTypeMode: "PerRow"
        });
        await emitPicklistMetadata(element);

        expect(fetchers(element).sort()).toEqual(["012000000000000AAA", "012A"]);
    });
});

describe("the removal cap explains itself", () => {
    function removeRow(element, row) {
        element.shadowRoot.querySelector("c-fgrid_custom-datatable").dispatchEvent(
            new CustomEvent("rowaction", {
                detail: { action: { name: "fgridRowAction" }, row }
            })
        );
        return Promise.resolve();
    }

    it("says how many can go at once, once the cap is hit", async () => {
        const all = records(5);
        const element = build({ records: all, rowActions: actions({ type: "Remove" }), maxRemovedRows: 2 });
        await Promise.resolve();

        await removeRow(element, all[0]);
        await removeRow(element, all[1]);
        expect(element.shadowRoot.textContent).not.toContain("You can only remove");

        await removeRow(element, all[2]);
        expect(element.shadowRoot.textContent).toContain("You can only remove 2 rows at once.");
        expect(element.removedCount).toBe(2);
    });

    function buttonLabeled(element, label) {
        return [...element.shadowRoot.querySelectorAll("lightning-button")].find((button) => button.label === label);
    }

    it("puts the last removed row back with Undo, and all of them with Restore All", async () => {
        const all = records(4);
        const element = build({ records: all, rowActions: actions({ type: "Remove" }) });
        await Promise.resolve();
        const table = () => element.shadowRoot.querySelector("c-fgrid_custom-datatable");
        expect(buttonLabeled(element, "Undo")).toBeUndefined();

        await removeRow(element, all[0]);
        expect(element.shadowRoot.textContent).toContain("1 row removed.");
        expect(buttonLabeled(element, "Restore All")).toBeUndefined();
        await removeRow(element, all[1]);
        await removeRow(element, all[2]);
        expect(element.shadowRoot.textContent).toContain("3 rows removed.");

        buttonLabeled(element, "Undo").click();
        await Promise.resolve();
        expect(element.removedCount).toBe(2);
        expect(element.outputRemovedRecords.map((r) => r.Id)).toEqual([all[0].Id, all[1].Id]);
        expect(table().data.map((r) => r.Id)).toContain(all[2].Id);

        buttonLabeled(element, "Restore All").click();
        await Promise.resolve();
        expect(element.removedCount).toBe(0);
        expect(element.outputRemainingRecords).toHaveLength(4);
        expect(table().data).toHaveLength(4);
        expect(buttonLabeled(element, "Undo")).toBeUndefined();
    });

    it("sets a removed row's unsaved edit aside, and brings it back with Undo", async () => {
        const all = records(3);
        const element = build({ records: all, rowActions: actions({ type: "Remove" }) });
        await Promise.resolve();
        const table = () => element.shadowRoot.querySelector("c-fgrid_custom-datatable");
        const cellChange = (draftValues) => {
            table().dispatchEvent(new CustomEvent("cellchange", { detail: { draftValues } }));
            return Promise.resolve();
        };

        await cellChange([{ Id: all[0].Id, Name: "Edited" }]);
        await cellChange([{ Id: all[1].Id, Name: "Kept" }]);
        await removeRow(element, all[0]);
        // The Save bar holds only the row still in the grid.
        expect(table().draftValues).toEqual([{ Id: all[1].Id, Name: "Kept" }]);

        buttonLabeled(element, "Undo").click();
        await Promise.resolve();
        expect(table().draftValues).toEqual([
            { Id: all[1].Id, Name: "Kept" },
            { Id: all[0].Id, Name: "Edited" }
        ]);
    });

    it("does not bring back an edit Cancel discarded", async () => {
        const all = records(2);
        const element = build({ records: all, rowActions: actions({ type: "Remove" }) });
        await Promise.resolve();
        const table = () => element.shadowRoot.querySelector("c-fgrid_custom-datatable");

        table().dispatchEvent(
            new CustomEvent("cellchange", { detail: { draftValues: [{ Id: all[0].Id, Name: "Edited" }] } })
        );
        await removeRow(element, all[0]);
        table().dispatchEvent(new CustomEvent("cancel"));
        buttonLabeled(element, "Undo").click();
        await Promise.resolve();

        expect(table().draftValues).toEqual([]);
    });

    it("stops reporting a saved edit once its row is removed, and reports it again after Undo", async () => {
        const all = records(2);
        const element = build({ records: all, rowActions: actions({ type: "Remove" }) });
        await Promise.resolve();
        const table = () => element.shadowRoot.querySelector("c-fgrid_custom-datatable");

        table().dispatchEvent(
            new CustomEvent("save", { detail: { draftValues: [{ Id: all[0].Id, Name: "Edited" }] } })
        );
        await Promise.resolve();
        expect(element.editedCount).toBe(1);

        await removeRow(element, all[0]);
        expect(element.editedCount).toBe(0);
        expect(element.outputEditedRecords).toEqual([]);

        buttonLabeled(element, "Undo").click();
        await Promise.resolve();
        expect(element.editedCount).toBe(1);
        expect(element.outputEditedRecords[0].Name).toBe("Edited");
    });

    it("keeps Undo under the table, and keeps it when every row is gone", async () => {
        const all = records(2);
        const element = build({ records: all, rowActions: actions({ type: "Remove" }) });
        await Promise.resolve();

        await removeRow(element, all[0]);
        const wrapper = element.shadowRoot.querySelector(".grid__wrapper");
        const undo = buttonLabeled(element, "Undo");
        // After the table in document order, where the Cancel/Save bar appears.
        expect(wrapper.compareDocumentPosition(undo) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

        await removeRow(element, all[1]);
        expect(element.shadowRoot.textContent).toContain("No records to display.");
        buttonLabeled(element, "Restore All").click();
        await Promise.resolve();
        expect(element.shadowRoot.querySelector("c-fgrid_custom-datatable").data).toHaveLength(2);
    });

    it("clears the cap warning when Undo makes room", async () => {
        const all = records(3);
        const element = build({ records: all, rowActions: actions({ type: "Remove" }), maxRemovedRows: 1 });
        await Promise.resolve();

        await removeRow(element, all[0]);
        await removeRow(element, all[1]);
        expect(element.shadowRoot.textContent).toContain("You can only remove 1 row at once.");

        buttonLabeled(element, "Undo").click();
        await Promise.resolve();
        expect(element.shadowRoot.textContent).not.toContain("You can only remove");
        await removeRow(element, all[1]);
        expect(element.outputRemovedRecords.map((r) => r.Id)).toEqual([all[1].Id]);
    });

    it("uses the singular for a cap of one", async () => {
        const all = records(3);
        const element = build({ records: all, rowActions: actions({ type: "Remove" }), maxRemovedRows: 1 });
        await Promise.resolve();

        await removeRow(element, all[0]);
        await removeRow(element, all[1]);

        expect(element.shadowRoot.textContent).toContain("You can only remove 1 row at once.");
    });
});

describe("a Hidden column", () => {
    it("is not drawn, but its field is still on every row", async () => {
        const element = build({
            records: records(3),
            columnConfig: JSON.stringify({ Industry: { hidden: true } })
        });
        await Promise.resolve();
        const table = element.shadowRoot.querySelector("c-fgrid_custom-datatable");
        expect(table.columns.map((column) => column.fieldName)).toEqual(["Name"]);
        // Carried so search and formatting rules can still read it.
        expect(table.data[0].Industry).toBe("Retail");
    });
});

describe("match case is shown beside the search", () => {
    async function search(element, term) {
        const input = element.shadowRoot.querySelector(".grid__search lightning-input");
        input.value = term;
        input.dispatchEvent(new CustomEvent("change"));
        await Promise.resolve();
    }

    it("shows the Aa only while Match Case on Filters is on", () => {
        const on = build({ records: records(2), showSearchBar: true, matchCaseOnFilters: true });
        const off = build({ records: records(2), showSearchBar: true });
        expect(on.shadowRoot.querySelector("c-fgrid_match-case-indicator")).not.toBeNull();
        expect(off.shadowRoot.querySelector("c-fgrid_match-case-indicator")).toBeNull();
    });

    it("puts the Aa inside the search box, and hides it once something is typed", async () => {
        const element = build({ records: records(2), showSearchBar: true, matchCaseOnFilters: true });
        expect(element.shadowRoot.querySelector(".grid__search c-fgrid_match-case-indicator")).not.toBeNull();

        await search(element, "Acme");
        expect(element.shadowRoot.querySelector("c-fgrid_match-case-indicator")).toBeNull();

        await search(element, "");
        expect(element.shadowRoot.querySelector(".grid__search c-fgrid_match-case-indicator")).not.toBeNull();
    });

    it("says search is case-sensitive when a search finds nothing", async () => {
        const element = build({ records: records(2), showSearchBar: true, matchCaseOnFilters: true });
        await search(element, "account");

        const empty = element.shadowRoot.querySelector(".grid__empty");
        expect(empty.textContent).toContain("No records match your search or filters.");
        expect(element.shadowRoot.querySelector(".grid__match-case-note")).not.toBeNull();
    });

    it("finds the lowercase term, and says nothing about case, when Match Case is off", async () => {
        const element = build({ records: records(2), showSearchBar: true });
        await search(element, "account");

        expect(element.shadowRoot.querySelector(".grid__empty")).toBeNull();
        expect(element.shadowRoot.querySelector(".grid__match-case-note")).toBeNull();
    });
});

describe("a menu of row actions", () => {
    // eslint-disable-next-line no-undef
    const flowVariables = require("@salesforce/apex/FlowGridController.getFlowVariables").default;
    const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
    const [target] = records(2);

    const MENU = actions(
        { type: "Flow", label: "Edit Account", flowApiName: "Edit_Account", flowRecordVariable: "record" },
        { type: "Flow", label: "Change Owner", flowApiName: "Change_Owner", flowIdVariable: "recordId" },
        { type: "Remove" }
    );

    function buildMenu() {
        return build({ records: records(2), rowActions: MENU, rowActionDisplay: "Menu" });
    }

    function choose(element, name, row = target) {
        element.shadowRoot
            .querySelector("c-fgrid_custom-datatable")
            .dispatchEvent(new CustomEvent("rowaction", { detail: { action: { name }, row } }));
    }

    beforeEach(() => {
        getRecordsByIds.mockResolvedValue([{ ...target }]);
    });

    it("launches the flow of the item that was chosen, with that item's variables", async () => {
        const opened = stubFlowModal(undefined);
        const element = buildMenu();
        await settle();

        choose(element, "change_owner");
        await settle();

        expect(opened[0].flowApiName).toBe("Change_Owner");
        expect(opened[0].flowInputVariables).toEqual([{ name: "recordId", type: "String", value: target.Id }]);
        expect(element.outputClickedActionName).toBe("change_owner");
    });

    it("does not check a second flow's inputs against the first flow's variables", async () => {
        // The variable lookup follows the clicked action, and answers later. Until
        // it does, the list on hand belongs to the first flow, which declares no
        // recordId; checked against it, Change Owner's only input was dropped.
        const opened = stubFlowModal(undefined);
        const element = buildMenu();
        flowVariables.emit([{ apiName: "record", dataType: "SObject", isInput: true, isOutput: true }]);
        await settle();

        choose(element, "change_owner");
        await settle();

        expect(opened[0].flowInputVariables.map((v) => v.name)).toEqual(["recordId"]);
    });

    it("removes the row from a Remove item, and names the item", async () => {
        const element = buildMenu();
        await settle();

        choose(element, "remove_row");
        await settle();

        expect(element.outputRemovedRecords.map((r) => r.Id)).toEqual([target.Id]);
        expect(element.outputClickedActionName).toBe("remove_row");
    });

    it("ignores a name that is not one of its items", async () => {
        const opened = stubFlowModal(undefined);
        const element = buildMenu();
        await settle();

        choose(element, "no_such_action");
        await settle();

        expect(opened).toHaveLength(0);
        expect(element.outputActionedRecord).toBeUndefined();
        expect(element.outputClickedActionName).toBeUndefined();
    });

    it("runs the first action from the button and the others from the menu beside it", async () => {
        const element = build({
            records: records(2),
            rowActions: actions({ type: "Next", label: "Approve" }, { type: "Remove" }),
            rowActionDisplay: "ButtonMenu"
        });
        await settle();

        choose(element, "fgridRowAction");
        await settle();
        expect(element.outputClickedActionName).toBe("approve");

        choose(element, "remove_row");
        await settle();
        expect(element.outputClickedActionName).toBe("remove_row");
        expect(element.outputRemovedRecords.map((r) => r.Id)).toEqual([target.Id]);
    });

    it("names the one action of an icon or button too", async () => {
        const element = build({ records: records(2), rowActions: actions({ type: "Remove", name: "drop" }) });
        await settle();

        choose(element, "fgridRowAction");
        await settle();

        expect(element.outputClickedActionName).toBe("drop");
    });
});

describe("header actions", () => {
    // eslint-disable-next-line no-undef
    const runFlowForRecords = require("@salesforce/apex/FlowGridController.runFlowForRecords").default;
    const rows = records(5);
    const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
    const table = (element) => element.shadowRoot.querySelector("c-fgrid_custom-datatable");
    const buttons = (element) => [...element.shadowRoot.querySelectorAll("lightning-button.grid__header-action")];
    const button = (element, label) => buttons(element).find((candidate) => candidate.label === label);
    const menuItems = (element) => [...element.shadowRoot.querySelectorAll(".grid__header-more lightning-menu-item")];

    function toasts() {
        const seen = [];
        Toast.show = jest.fn((config) => seen.push(config));
        return seen;
    }

    async function tick(element, picked) {
        table(element).dispatchEvent(new CustomEvent("rowselection", { detail: { selectedRows: picked } }));
        await Promise.resolve();
    }

    async function click(element, label) {
        const target = button(element, label);
        if (target) {
            target.click();
        } else {
            const item = menuItems(element).find((candidate) => candidate.label === label);
            element.shadowRoot
                .querySelector(".grid__header-more")
                .dispatchEvent(new CustomEvent("select", { detail: { value: item.value } }));
        }
        await settle();
        await settle();
    }

    const massFlow = (extra = {}) => ({
        type: "Flow",
        label: "Change Owner",
        flowApiName: "Mass_Update",
        flowRecordVariable: "records",
        flowRecordIsCollection: true,
        flowIdVariable: "ids",
        flowIdIsCollection: true,
        ...extra
    });

    function build_(list, props = {}) {
        return build({ records: rows, selectionMode: "Multiple", headerActions: actions(...list), ...props });
    }

    // eslint-disable-next-line no-undef
    const getFlowVariables = require("@salesforce/apex/FlowGridController.getFlowVariables").default;

    beforeEach(() => {
        getRecordsByIds.mockReset();
        runFlowForRecords.mockReset();
        getFlowVariables.mockReset();
    });

    it("follows the flow's declared variables over a stale stored flag", async () => {
        // Stored as single, but the flow now takes a collection.
        getFlowVariables.mockResolvedValue([
            { apiName: "records", isInput: true, isCollection: true, dataType: "SObject" }
        ]);
        const opened = stubFlowModal({ status: "FINISHED", outputVariables: [] });
        getRecordsByIds.mockResolvedValue([rows[0], rows[1]]);
        const element = build_([massFlow({ flowRecordIsCollection: false, flowIdVariable: null })]);
        await settle();
        await tick(element, [rows[0], rows[1]]);

        expect(button(element, "Change Owner").disabled).toBe(false);
        await click(element, "Change Owner");

        expect(getFlowVariables).toHaveBeenCalledWith({ flowApiName: "Mass_Update" });
        expect(opened[0].flowInputVariables).toEqual([{ name: "records", type: "SObject", value: [rows[0], rows[1]] }]);
    });

    it("ignores row actions while a header flow is open, and lets go of it afterward", async () => {
        let finish;
        FgridFlowActionModal.open = jest.fn(
            () =>
                new Promise((resolve) => {
                    finish = resolve;
                })
        );
        getRecordsByIds.mockResolvedValue([rows[0]]);
        const element = build_([massFlow()], {
            rowActions: actions({ type: "Flow", flowApiName: "Row_Flow", flowRecordVariable: "record" })
        });
        await tick(element, [rows[0]]);
        await click(element, "Change Owner");

        const rowClick = () =>
            table(element).dispatchEvent(
                new CustomEvent("rowaction", { detail: { action: { name: "fgridRowAction" }, row: rows[1] } })
            );
        rowClick();
        await settle();
        expect(FgridFlowActionModal.open).toHaveBeenCalledTimes(1);
        expect(element.outputClickedActionName).toBe("change_owner");

        finish({ status: "FINISHED", outputVariables: [] });
        await settle();
        await settle();
        FgridFlowActionModal.open = jest.fn(() => Promise.resolve(undefined));
        rowClick();
        await settle();
        await settle();

        expect(FgridFlowActionModal.open).toHaveBeenCalledTimes(1);
        expect(FgridFlowActionModal.open.mock.calls[0][0].flowApiName).toBe("Row_Flow");
    });

    it("reads a user-defined grid's rows back from its Text variable", async () => {
        stubFlowModal({
            status: "FINISHED",
            outputVariables: [{ name: "rowsText", value: '[{"Id":"1","Name":"Acme Renamed"}]' }]
        });
        const element = build({
            isUserDefinedObject: true,
            columnFields: "Id, Name",
            recordsJson: '[{"Id":"1","Name":"Acme"},{"Id":"2","Name":"Globex"}]',
            selectionMode: "Multiple",
            headerActions: actions(massFlow({ flowRecordVariable: "rowsText", flowIdVariable: null }))
        });
        await tick(element, [{ Id: "1", Name: "Acme" }]);

        await click(element, "Change Owner");

        expect(table(element).data.map((row) => row.Name)).toEqual(["Acme Renamed", "Globex"]);
    });

    it("shows the buttons right of the search, in order, with the rest in a menu", async () => {
        const element = build_(
            [{ type: "Next" }, { type: "RemoveSelected" }, massFlow(), massFlow({ label: "Fourth" })],
            { showSearchBar: true, headerActionsVisibleCount: 2 }
        );
        await Promise.resolve();

        const group = element.shadowRoot.querySelector(".grid__toolbar-actions");
        const order = [...group.children].map((child) => child.className);
        expect(order.findIndex((name) => name.includes("grid__search"))).toBeLessThan(
            order.findIndex((name) => name.includes("grid__header-actions"))
        );
        expect(buttons(element).map((candidate) => candidate.label)).toEqual(["Next", "Remove Selected"]);
        expect(menuItems(element).map((item) => item.label)).toEqual(["Change Owner", "Fourth"]);
        expect(element.shadowRoot.querySelector(".grid__header-more").alternativeText).toBe("More Actions");
    });

    it("joins the buttons and the menu into one group, as a record page's actions are", async () => {
        const element = build_([{ type: "Next" }, { type: "RemoveSelected" }, massFlow()], {
            headerActionsVisibleCount: 2
        });
        await Promise.resolve();

        const list = element.shadowRoot.querySelector("ul.grid__header-actions");
        expect(list.classList).toContain("slds-button-group-list");
        const items = [...list.children];
        expect(items.map((item) => item.tagName)).toEqual(["LI", "LI", "LI"]);
        expect(items[0].querySelector("lightning-button").label).toBe("Next");
        expect(items[1].querySelector("lightning-button").label).toBe("Remove Selected");
        const more = items[2].querySelector("lightning-button-menu");
        expect(more.variant).toBe("border-filled");
        expect(items[2].classList).toContain("slds-button_last");
    });

    it("shows the toolbar for header actions even with the header and search off", async () => {
        const element = build_([{ type: "RemoveSelected" }]);
        await Promise.resolve();

        expect(button(element, "Remove Selected")).toBeTruthy();
    });

    it("enables each button by the ticked rows, and says why it is off", async () => {
        const element = build_([
            { type: "RemoveSelected" },
            massFlow({ label: "One Only", flowRecordIsCollection: false, flowIdVariable: null })
        ]);
        await Promise.resolve();

        expect(button(element, "Remove Selected").disabled).toBe(true);
        expect(button(element, "Remove Selected").title).toBe("Select at least one row.");

        await tick(element, [rows[0]]);
        expect(button(element, "Remove Selected").disabled).toBe(false);
        expect(button(element, "One Only").disabled).toBe(false);

        await tick(element, [rows[0], rows[1]]);
        expect(button(element, "One Only").disabled).toBe(true);
        expect(button(element, "One Only").title).toBe("Select one row.");
    });

    it("removes every ticked row, and Undo puts the whole batch back", async () => {
        const element = build_([{ type: "RemoveSelected" }]);
        await tick(element, [rows[0], rows[2]]);

        await click(element, "Remove Selected");

        expect(element.removedCount).toBe(2);
        expect(element.outputClickedActionName).toBe("remove_selected");
        expect(element.selectedCount).toBe(0);
        const undo = [...element.shadowRoot.querySelectorAll("lightning-button")].find((b) => b.label === "Undo");
        undo.click();
        await Promise.resolve();
        expect(element.removedCount).toBe(0);
    });

    it("removes nothing when the ticked rows would pass the removal cap", async () => {
        const element = build_([{ type: "RemoveSelected" }], { maxRemovedRows: 1 });
        await tick(element, [rows[0], rows[1]]);

        await click(element, "Remove Selected");

        expect(element.removedCount).toBe(0);
        expect(element.shadowRoot.textContent).toContain("You can only remove 1 row at once.");
    });

    it("goes to the next screen, and the selection rule still applies", async () => {
        const element = build_([{ type: "Next", requiresSelection: false }], {
            availableActions: ["NEXT"],
            minSelection: 1
        });
        const fired = [];
        element.addEventListener("lightning__flownavigationnext", (event) => fired.push(event));
        await Promise.resolve();

        await click(element, "Next");

        expect(fired).toHaveLength(1);
        expect(element.outputClickedActionName).toBe("next");
        // Flow validates before it moves on, exactly as for the Next button.
        expect(element.validate().isValid).toBe(false);
    });

    it("hands a screen flow every ticked row through its collection variables", async () => {
        const opened = stubFlowModal({ status: "FINISHED", outputVariables: [] });
        getRecordsByIds.mockResolvedValue([rows[0], rows[1]]);
        const element = build_([massFlow()]);
        await tick(element, [rows[0], rows[1]]);

        await click(element, "Change Owner");

        expect(opened).toHaveLength(1);
        expect(opened[0].flowApiName).toBe("Mass_Update");
        expect(opened[0].label).toBe("Edit Record");
        expect(opened[0].flowInputVariables).toEqual([
            { name: "records", type: "SObject", value: [rows[0], rows[1]] },
            { name: "ids", type: "String", value: [rows[0].Id, rows[1].Id] }
        ]);
    });

    it("fills a single variable when exactly one row is ticked", async () => {
        const opened = stubFlowModal({ status: "FINISHED", outputVariables: [] });
        getRecordsByIds.mockResolvedValue([rows[3]]);
        const element = build_([
            massFlow({ flowRecordVariable: "record", flowRecordIsCollection: false, flowIdVariable: null })
        ]);
        await tick(element, [rows[3]]);

        await click(element, "Change Owner");

        expect(opened[0].flowInputVariables).toEqual([{ name: "record", type: "SObject", value: rows[3] }]);
    });

    it("acts on ticked rows the search is hiding", async () => {
        const opened = stubFlowModal({ status: "FINISHED", outputVariables: [] });
        getRecordsByIds.mockResolvedValue([rows[0], rows[1]]);
        const element = build_([massFlow()], { showSearchBar: true });
        await tick(element, [rows[0], rows[1]]);
        const search = element.shadowRoot.querySelector(".grid__search lightning-input");
        search.value = "Account 4";
        search.dispatchEvent(new CustomEvent("change"));
        await Promise.resolve();
        expect(table(element).data.map((row) => row.Name)).toEqual(["Account 4"]);

        await click(element, "Change Owner");

        expect(opened[0].flowInputVariables[0].value.map((row) => row.Name)).toEqual(["Account 0", "Account 1"]);
    });

    it("runs an autolaunched flow on the ticked rows in Apex", async () => {
        runFlowForRecords.mockResolvedValue({});
        getRecordsByIds.mockResolvedValue([rows[0], rows[1]]);
        const element = build_([massFlow({ flowLaunchMode: "Headless" })]);
        await tick(element, [rows[0], rows[1]]);

        await click(element, "Change Owner");

        expect(runFlowForRecords).toHaveBeenCalledTimes(1);
        const args = runFlowForRecords.mock.calls[0][0];
        expect(args).toMatchObject({
            flowApiName: "Mass_Update",
            objectApiName: "Account",
            recordVariable: "records",
            idVariable: "ids"
        });
        expect(JSON.parse(args.recordsJson).map((row) => row.Id)).toEqual([rows[0].Id, rows[1].Id]);
    });

    it("sends the same keys to an autolaunched flow as to a screen flow", async () => {
        // A user-defined grid keyed on something other than Id: the modal already
        // sent these keys, and Apex used to find no Id and send nothing.
        runFlowForRecords.mockResolvedValue({});
        const element = build({
            isUserDefinedObject: true,
            keyField: "Code",
            columnFields: "Code, Name",
            recordsJson: '[{"Code":"A","Name":"Alpha"},{"Code":"B","Name":"Beta"}]',
            selectionMode: "Multiple",
            headerActions: actions(massFlow({ flowLaunchMode: "Headless", flowRecordVariable: null }))
        });
        await tick(element, [
            { Code: "A", Name: "Alpha" },
            { Code: "B", Name: "Beta" }
        ]);

        await click(element, "Change Owner");

        expect(runFlowForRecords.mock.calls[0][0].recordIds).toEqual(["A", "B"]);
    });

    it("re-reads the ticked rows afterward and reports one success", async () => {
        stubFlowModal({ status: "FINISHED", outputVariables: [] });
        getRecordsByIds.mockResolvedValue([
            { ...rows[0], Industry: "Banking" },
            { ...rows[1], Industry: "Banking" }
        ]);
        const element = build_([massFlow()]);
        const seen = toasts();
        await tick(element, [rows[0], rows[1]]);

        await click(element, "Change Owner");

        expect(getRecordsByIds).toHaveBeenCalledTimes(1);
        expect(getRecordsByIds.mock.calls[0][0].recordIds).toEqual([rows[0].Id, rows[1].Id]);
        const shown = table(element).data;
        expect(shown.find((row) => row.Id === rows[0].Id).Industry).toBe("Banking");
        expect(shown.find((row) => row.Id === rows[1].Id).Industry).toBe("Banking");
        expect(seen.map((toast) => toast.label)).toEqual(["Your changes are saved."]);
    });

    it("uses a returned collection instead, adding records the grid did not hold", async () => {
        stubFlowModal({
            status: "FINISHED",
            outputVariables: [
                {
                    name: "records",
                    value: [
                        { Id: rows[0].Id, Name: "Returned" },
                        { Id: "001x999999999999", Name: "Brand New" }
                    ]
                }
            ]
        });
        getRecordsByIds.mockResolvedValue([rows[0], rows[1]]);
        const element = build_([massFlow()]);
        await tick(element, [rows[0], rows[1]]);

        await click(element, "Change Owner");

        const names = table(element).data.map((row) => row.Name);
        expect(names).toContain("Returned");
        expect(names).toContain("Brand New");
    });

    it("counts the rows a header flow deleted", async () => {
        stubFlowModal({ status: "FINISHED", outputVariables: [] });
        getRecordsByIds.mockResolvedValue([]);
        const element = build_([massFlow()]);
        const seen = toasts();
        await tick(element, [rows[0], rows[1]]);

        await click(element, "Change Owner");

        expect(element.removedCount).toBe(2);
        expect(seen.map((toast) => toast.label)).toEqual(["2 records were deleted."]);
    });

    it("does not launch twice while its flow is still open", async () => {
        FgridFlowActionModal.open = jest.fn(() => new Promise(() => {}));
        const element = build_([massFlow()]);
        await tick(element, [rows[0]]);

        await click(element, "Change Owner");
        expect(button(element, "Change Owner").disabled).toBe(true);
        button(element, "Change Owner").click();
        await settle();

        expect(FgridFlowActionModal.open).toHaveBeenCalledTimes(1);
    });

    it("sends a user-defined grid's rows to a Text variable as one JSON array", async () => {
        const opened = stubFlowModal({ status: "FINISHED", outputVariables: [] });
        const element = build({
            isUserDefinedObject: true,
            columnFields: "Id, Name",
            recordsJson: '[{"Id":"1","Name":"Acme"},{"Id":"2","Name":"Globex"}]',
            selectionMode: "Multiple",
            headerActions: actions(
                massFlow({ flowRecordVariable: "rowsText", flowRecordIsCollection: false, flowIdVariable: null })
            )
        });
        await tick(element, [
            { Id: "1", Name: "Acme" },
            { Id: "2", Name: "Globex" }
        ]);
        // A Text variable takes the whole array, so two rows are allowed.
        expect(button(element, "Change Owner").disabled).toBe(false);

        await click(element, "Change Owner");

        expect(opened[0].flowInputVariables).toEqual([
            { name: "rowsText", type: "String", value: '[{"Id":"1","Name":"Acme"},{"Id":"2","Name":"Globex"}]' }
        ]);
    });
});

describe("lookup names the flow did not query", () => {
    // eslint-disable-next-line no-undef
    const metadata = require("@salesforce/apex/FlowGridController.getGridMetadata").default;
    // eslint-disable-next-line no-undef
    const getRecordNames = require("@salesforce/apex/FlowGridController.getRecordNames").default;
    const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
    const ACME = "001x00000000000AAA";
    const GLOBEX = "001x00000000000BBB";

    // Get Records stores the Contact's own fields only, so AccountId comes with no Account.Name.
    const contacts = [
        { Id: "003x1", Name: "Ann", AccountId: ACME },
        { Id: "003x2", Name: "Bob", AccountId: ACME },
        { Id: "003x3", Name: "Cy", AccountId: GLOBEX, Account: { Name: "Globex Corp" } },
        { Id: "003x4", Name: "Di", AccountId: null }
    ];

    async function buildWithLookup() {
        const element = build({ objectApiName: "Contact", columnFields: '["Name","AccountId"]', records: contacts });
        metadata.emit({
            objectInfo: { apiName: "Contact", isAccessible: true },
            columns: [
                { fieldPath: "Name", label: "Name", dataType: "string", displayType: "STRING", isAccessible: true },
                {
                    fieldPath: "AccountId",
                    label: "Account",
                    dataType: "reference",
                    displayType: "REFERENCE",
                    relationshipName: "Account",
                    referenceTo: "Account",
                    isAccessible: true
                }
            ]
        });
        await settle();
        await settle();
        return element;
    }

    beforeEach(() => getRecordNames.mockReset());

    it("looks up the missing names once and shows them", async () => {
        getRecordNames.mockResolvedValue({ [ACME]: "Acme" });
        const element = await buildWithLookup();

        expect(getRecordNames).toHaveBeenCalledTimes(1);
        // Only the Id with no name on the record, and only once for two rows.
        expect(getRecordNames.mock.calls[0][0]).toEqual({ recordIds: [ACME] });
        const table = element.shadowRoot.querySelector("c-fgrid_custom-datatable");
        const column = table.columns.find((candidate) => candidate.type === "fgridLookup");
        const label = column.typeAttributes.label.fieldName;
        expect(table.data.map((row) => row[label])).toEqual(["Acme", "Acme", "Globex Corp", ""]);
    });

    it("keeps showing the Id when the name cannot be read", async () => {
        getRecordNames.mockRejectedValue(new Error("no access"));
        const element = await buildWithLookup();

        const table = element.shadowRoot.querySelector("c-fgrid_custom-datatable");
        const column = table.columns.find((candidate) => candidate.type === "fgridLookup");
        expect(table.data[0][column.typeAttributes.label.fieldName]).toBe(ACME);
    });
});

describe("a user-defined grid's Records JSON changing on the screen", () => {
    // Records follows "incoming data is authoritative"; Records JSON had no setter,
    // so its grid showed the new rows while its outputs and edits stayed stale.
    const first = '[{"Id":"1","Name":"Acme"},{"Id":"2","Name":"Globex"}]';
    const build_ = () => build({ isUserDefinedObject: true, columnFields: "Id, Name", recordsJson: first });

    it("sends Remaining Records JSON again when the JSON changes", async () => {
        const element = build_();
        await Promise.resolve();
        expect(JSON.parse(element.outputRemainingRecordsJson)).toHaveLength(2);

        element.recordsJson = '[{"Id":"1","Name":"Acme"},{"Id":"2","Name":"Globex"},{"Id":"3","Name":"Initech"}]';
        await Promise.resolve();

        expect(JSON.parse(element.outputRemainingRecordsJson).map((row) => row.Name)).toEqual([
            "Acme",
            "Globex",
            "Initech"
        ]);
        expect(element.recordCount).toBe(3);
    });

    it("discards unsaved edits when the rows change, and keeps them when only the text does", async () => {
        const element = build_();
        await Promise.resolve();
        element.shadowRoot
            .querySelector("c-fgrid_custom-datatable")
            .dispatchEvent(new CustomEvent("save", { detail: { draftValues: [{ Id: "1", Name: "Edited" }] } }));
        await Promise.resolve();
        expect(element.editedCount).toBe(1);

        // Same rows, different spacing: not a change.
        element.recordsJson = '[ {"Id":"1", "Name":"Acme"}, {"Id":"2", "Name":"Globex"} ]';
        await Promise.resolve();
        expect(element.editedCount).toBe(1);

        element.recordsJson = '[{"Id":"1","Name":"Acme"}]';
        await Promise.resolve();
        expect(element.editedCount).toBe(0);
    });
});

describe("starting search, starting filters and empty-state messages", () => {
    const table = (element) => element.shadowRoot.querySelector("c-fgrid_custom-datatable");
    const names = (element) => table(element).data.map((row) => row.Name);
    const pills = (element) =>
        [...element.shadowRoot.querySelectorAll(".grid__pill-label")].map((pill) => pill.textContent.trim());
    const energyOnly = (extra = {}) =>
        JSON.stringify({
            Industry: { filter: true, startingFilter: { kind: "text", operator: "equals", value: "Energy" }, ...extra }
        });

    it("opens with the Starting Search in the box and the rows narrowed", async () => {
        const element = build({ records: records(3), showSearchBar: true, startingSearch: "Account 2" });
        await Promise.resolve();

        expect(element.shadowRoot.querySelector(".grid__search lightning-input").value).toBe("Account 2");
        expect(names(element)).toEqual(["Account 2"]);

        const input = element.shadowRoot.querySelector(".grid__search lightning-input");
        input.value = "";
        input.dispatchEvent(new CustomEvent("change"));
        await Promise.resolve();
        expect(names(element)).toEqual(["Account 0", "Account 1", "Account 2"]);
    });

    it("ignores the Starting Search while the search bar is hidden", async () => {
        const element = build({ records: records(3), startingSearch: "Account 2" });
        await Promise.resolve();
        expect(names(element)).toHaveLength(3);
    });

    it("opens with a column's starting filter applied, shown as a pill that can be removed", async () => {
        const element = build({ records: records(4), columnConfig: energyOnly() });
        await Promise.resolve();

        expect(names(element)).toEqual(["Account 1", "Account 3"]);
        expect(pills(element)).toEqual(["Industry equals Energy"]);

        element.shadowRoot.querySelector(".grid__pill lightning-button-icon").click();
        await Promise.resolve();
        expect(names(element)).toHaveLength(4);
        expect(pills(element)).toEqual([]);
    });

    it("keeps a cleared starting filter cleared", async () => {
        const element = build({ records: records(4), columnConfig: energyOnly() });
        await Promise.resolve();

        element.shadowRoot.querySelector(".grid__filter-pills lightning-button").click();
        await Promise.resolve();
        element.records = records(4);
        await Promise.resolve();

        expect(names(element)).toHaveLength(4);
    });

    it("ignores a starting filter on a column that is not Filterable", async () => {
        const element = build({ records: records(4), columnConfig: energyOnly({ filter: false }) });
        await Promise.resolve();
        expect(names(element)).toHaveLength(4);
        expect(pills(element)).toEqual([]);
    });

    it("shows the No Records Message for an empty collection, and today's text when blank", async () => {
        const custom = build({ records: [], noRecordsMessage: "No open cases for this account." });
        const plain = build({ records: [] });
        await Promise.resolve();

        expect(custom.shadowRoot.querySelector(".grid__empty").textContent).toContain(
            "No open cases for this account."
        );
        expect(custom.shadowRoot.querySelector(".grid__empty").textContent).not.toContain("No records to display.");
        expect(plain.shadowRoot.querySelector(".grid__empty").textContent).toContain("No records to display.");
    });

    it("shows the No Matches Message when search or filters hide every row", async () => {
        const element = build({
            records: records(2),
            showSearchBar: true,
            startingSearch: "zzz",
            noMatchesMessage: "Nothing in this view. Try another filter."
        });
        await Promise.resolve();

        const empty = element.shadowRoot.querySelector(".grid__empty").textContent;
        expect(empty).toContain("Nothing in this view. Try another filter.");
        expect(empty).not.toContain("No records match your search or filters.");
    });
});

describe("fields the user cannot read", () => {
    // eslint-disable-next-line no-undef
    const metadata = require("@salesforce/apex/FlowGridController.getGridMetadata").default;
    const table = (element) => element.shadowRoot.querySelector("c-fgrid_custom-datatable");

    async function withHiddenIndustry(props = {}) {
        const element = build({ records: records(2), showSearchBar: true, ...props });
        metadata.emit({
            objectInfo: { apiName: "Account", isAccessible: true },
            columns: [
                {
                    fieldPath: "Name",
                    label: "Account Name",
                    dataType: "string",
                    displayType: "STRING",
                    isAccessible: true
                },
                {
                    fieldPath: "Industry",
                    label: "Industry",
                    dataType: "picklist",
                    displayType: "PICKLIST",
                    isAccessible: false,
                    errorMessage: "You do not have access to Industry."
                }
            ]
        });
        await Promise.resolve();
        return element;
    }

    it("drops the column without a word, as Get Records drops the field", async () => {
        const element = await withHiddenIndustry();

        expect(table(element).columns.map((column) => column.fieldName)).not.toContain("Industry");
        expect(element.shadowRoot.querySelector(".slds-theme_warning")).toBeNull();
        expect(element.shadowRoot.textContent).not.toContain("You do not have access");
    });

    it("does not let a search find rows by the hidden value", async () => {
        const element = await withHiddenIndustry();
        const input = element.shadowRoot.querySelector(".grid__search lightning-input");
        input.value = "Energy";
        input.dispatchEvent(new CustomEvent("change"));
        await Promise.resolve();

        expect(element.shadowRoot.querySelector("c-fgrid_custom-datatable")).toBeNull();
    });

    it("ignores a starting filter on the hidden column", async () => {
        const element = await withHiddenIndustry({
            columnConfig: JSON.stringify({
                Industry: { filter: true, startingFilter: { kind: "text", operator: "equals", value: "Energy" } }
            })
        });

        expect(table(element).data).toHaveLength(2);
        expect(element.shadowRoot.querySelector(".grid__filter-pills")).toBeNull();
    });
});

describe("edited records with only the changed fields", () => {
    function save(element, drafts) {
        element.shadowRoot
            .querySelector("c-fgrid_custom-datatable")
            .dispatchEvent(new CustomEvent("save", { detail: { draftValues: drafts } }));
    }
    const nameKey = (element) =>
        element.shadowRoot.querySelector("c-fgrid_custom-datatable").columns.find((c) => c.fieldName === "Name")
            .columnKey;

    it("holds each edited record's Id and only the fields that changed", async () => {
        const rows = records(3);
        const element = build({ records: rows });
        await Promise.resolve();

        save(element, [{ Id: rows[1].Id, [nameKey(element)]: "Renamed" }]);
        await Promise.resolve();

        expect(element.outputEditedFields).toEqual([{ Id: rows[1].Id, Name: "Renamed" }]);
        expect(JSON.parse(element.outputEditedFieldsJson)).toEqual([{ Id: rows[1].Id, Name: "Renamed" }]);
        // The full-row output is unchanged.
        expect(element.outputEditedRecords[0]).toEqual({ ...rows[1], Name: "Renamed" });
    });

    it("carries the key field too when it is not the Id", async () => {
        const rows = records(2).map((row, index) => ({ ...row, Code__c: `C${index}` }));
        const element = build({ records: rows, keyField: "Code__c" });
        await Promise.resolve();

        save(element, [{ Code__c: "C0", [nameKey(element)]: "Renamed" }]);
        await Promise.resolve();

        expect(element.outputEditedFields).toEqual([{ Id: rows[0].Id, Code__c: "C0", Name: "Renamed" }]);
    });

    it("leaves out a record edited and then removed, as Edited Records does", async () => {
        const rows = records(2);
        const element = build({ records: rows, rowActions: actions({ type: "Remove", label: "Remove" }) });
        await Promise.resolve();
        save(element, [{ Id: rows[0].Id, [nameKey(element)]: "Renamed" }]);
        await Promise.resolve();
        expect(element.outputEditedFields).toHaveLength(1);

        const table = element.shadowRoot.querySelector("c-fgrid_custom-datatable");
        table.dispatchEvent(
            new CustomEvent("rowaction", {
                detail: { action: { name: "fgridRowAction" }, row: table.data.find((row) => row.Id === rows[0].Id) }
            })
        );
        await Promise.resolve();

        expect(element.outputEditedFields).toEqual([]);
        expect(element.outputEditedFieldsJson).toBeNull();
    });

    it("sends the JSON only, as the other outputs do, on a user-defined grid", async () => {
        const rows = [{ Code: "A", Name: "Alpha" }];
        const element = build({
            isUserDefinedObject: true,
            objectApiName: null,
            recordsJson: JSON.stringify(rows),
            keyField: "Code",
            columnFields: '["Code","Name"]'
        });
        await Promise.resolve();

        save(element, [{ Code: "A", [nameKey(element)]: "Renamed" }]);
        await Promise.resolve();

        expect(element.outputEditedFields).toEqual([]);
        expect(JSON.parse(element.outputEditedFieldsJson)).toEqual([{ Code: "A", Name: "Renamed" }]);
    });
});
