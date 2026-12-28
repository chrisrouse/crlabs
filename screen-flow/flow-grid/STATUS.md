# Flow Grid — status and what's left

Lives in the crlabs repo at `screen-flow/flow-grid/` since 2026-11-05; work happens on
the `screen-flow/flow-grid` branch. Everything below is deployed to the **Preview Org**
(`chris-b4pw@force.com`). Paths written `flowgrid/...` further down are from the old
repo and now sit under `screen-flow/flow-grid/`.

Local checks: **859 Jest tests** (2026-12-27), FlowGridFlowServiceTest, FlowGridControllerTest and FlowGridRecordServiceTest 44/44 in the org (coverage 91%, 94% and 93%), ESLint and Prettier clean, full-package deploy
succeeds. The SLDS linter (2.0.0) reports **0 errors and 55 warnings** (2026-12-26),
down from 227. Every hardcoded color now goes through a hook, with the old value as
the fallback (the filter dialog's #080707 backdrop has no hook and stays). Choices,
picked by Chris from the side-by-side preview (`docs/flowgrid-color-preview.html`,
local only): semantic hooks for text, dividers (`border-1`, a bit darker than the old
#e5e5e5) and error text (`error-1`, the SLDS 2 pink-red); `info-base-*` for the filter
pills so they stay pale blue; `warning-base-90` for the preview banner border so it
stays soft. **Colors deployed 2026-12-26, CONFIRMED BY CHRIS IN THE ORG 2026-12-26.** What remains: 55
layout values with no hook (100%, fixed rem widths, 1px offsets), left by decision.
**The 10 SLDS class overrides are gone (deployed 2026-12-26, color picker
CONFIRMED UNCHANGED BY CHRIS 2026-12-26):** the color picker keeps every blueprint class and carries a `fgridColorPicker__*`
class beside each one it styles, and its CSS targets only ours. The one `--slds-c-`
custom property, `--slds-c-listbox-option-spacing-inline-start`, was removed: it exists
in neither the SLDS stylesheet nor the base component source, so it never did
anything (see 3.1).

---

## 1. Browser testing — most of it is done

This section opened as "nothing has been tested in a browser". That is long out of
date: every feature has now been exercised at least once in the org, and several were
fixed as a direct result. What remains is listed in §1.6, which is the honest short list
— the unticked boxes below it are a mix of genuinely open items and ones verified in
passing without being recorded.

Test in this order — later items depend on earlier ones working.

### 1.1 Design time — the property editor

Open the smoke flow — now tracked at `force-app/main/default/flows/FlowGrid_Smoke_Test.flow-meta.xml`, see §2.14 — and click the Flow Grid element:
`/builder_platform_interaction/flowBuilder.app?flowDefId=300Ws00001Ef2jeIAB`

- [x] The custom editor loads (ten accordion sections, not a flat list of inputs) (reported passing by Chris 2026-12-26: "I think all the first-pass items are passing")
- [x] **Kit picker popovers position correctly** — anchored, and they now stay
      attached while a pane or the panel scrolls. Fixed and verified 2026-09-06;
      see §1.6 and upstream PR RebbePod/flow-config-editor-kit#25.
- [x] **Checkbox persistence.** Verified 2026-08-25, after four attempts — see §4.
      A Boolean that must default ON has to be stored AND labelled negatively;
      Flow Builder silently drops a `false` input parameter.
- [x] Row Action → **Run a flow** → the flow picker appears directly beneath it,
      and the rest of the section stays hidden until a flow is chosen (reported passing by Chris 2026-12-26: "I think all the first-pass items are passing")
- [x] The flow list has no `Screen —` / `Autolaunched —` prefixes, no template
      flows, and reasonable left padding (see §3.1) (reported passing by Chris 2026-12-26: "I think all the first-pass items are passing")
- [x] Pick a flow, then type the variable names. Blank means "do not send". (reported passing by Chris 2026-12-26: "I think all the first-pass items are passing")
- [x] **At least one row action variable is required** — built and deployed
      2026-12-26, CONFIRMED BY CHRIS 2026-12-26. Chris asked after Set_Rating "did not update":
      its Record Input Variable was blank, cleared by choosing the flow. While both
      Record Input Variable and Record ID Input Variable are blank, both show as
      required and the editor's validity sweep reports "Enter a Record Input
      Variable, a Record ID Input Variable, or both, ...", which blocks Done.
      Filling either clears both. **Check:** pick a flow, leave both blank, click
      Done; then fill one and Done goes through.
- [x] Type a name the flow does not declare, run the action, and confirm the grid
      reports the dropped name rather than failing the interview or going quiet
      (confirmed by Chris 2026-12-26)

### 1.2 Design time — Grid Studio

- [x] **Open Grid Studio** renders the two-pane modal — verified 2026-09-05
- [x] ~~Preview banner is green and says "Live preview using real records"~~
      OBSOLETE: since 2026-12-23 the banner shows only over fabricated rows or
      when Flow conditions could not be applied (2.3n).
- [x] Column attributes table edits round-trip (reported passing by Chris 2026-12-26: "I think all the first-pass items are passing")
- [x] **No canvas bleed-through** and no double-shade — fixed by moving to the
      platform modal, §3.2. Verified 2026-09-05 including with a component selected
      on the canvas, which was the original trigger.
- [x] **Collapsible settings pane** — chevron hides the left pane so the preview
      takes the full width. Verified 2026-09-05.
- [x] **Preview Size** at Large, Medium and Small narrows the simulated grid.
      Verified 2026-09-05.
- [x] **Filter dialog opens inside the Studio** with a single dim rather than three
      compounding. Verified 2026-09-05.
- [x] **Panes scroll independently**, so opening several settings sections does not
      drag the preview off screen. Verified 2026-09-05.
- [x] **Preview table renders at full width on open**, with no narrow-then-snap.
      Verified 2026-09-05.

### 1.3 Runtime — Debug the smoke flow

- [x] Grid renders 314 Accounts with real labels, currency formatting on
      Annual Revenue, and the Name field as a record link (reported passing by Chris 2026-12-26: "I think all the first-pass items are passing")
- [x] Search, column filters (Name and Industry), Clear Filters (reported passing by Chris 2026-12-26: "I think all the first-pass items are passing")
- [x] **Pagination verified 2026-08-27**, including changing rows per page in both
      directions and switching pages. Selection survives all of it, and scroll mode
      too.
- [x] **Sorting verified 2026-08-27**, including the linked Name column: it orders by
      name rather than by the generated URL, inverts on a second click, and reports
      `Name` to the flow rather than `Name__fgridUrl`. Inverting needed the columnKey
      fix in §1.4a — before it, a grid could only sort ascending.
- [x] **Show Blanks First** verified the same day. A header-menu action on any sortable
      column; blanks group at one end rather than sorting, so reversing does not
      scatter them.
- [x] **Selection verified 2026-08-27**, and it survives paging, changing rows per
      page in either direction, and scrolling. Two bugs were fixed to get there, and
      the second only appeared once the first was gone:

      1. `handleRowSelection` replaced the whole selection with what the datatable
         reported, and the datatable only knows the rows it renders — so paging away
         discarded everything picked elsewhere. Only the visible rows are reconciled
         now.
      2. The count was then right while the CHECKBOX was not. `selected-rows` returned
         the full key set, whose array identity does not change when the page does, so
         the datatable — having rebuilt its selection for the new data — was never
         handed the prop again. It is now filtered to the visible rows and memoized on
         `rows`, so the identity changes with the page.

      **Maximum selection across pages — confirmed broken, then fixed 2026-08-27.** It
      did allow three more on page two. The cap is now enforced in
      `handleRowSelection` rather than delegated to the datatable, which is handed
      only the keys for rows it can see and therefore counts one page at a time.

      Already-selected rows keep their place and only newly ticked ones are refused,
      so hitting the limit does not reshuffle what the user already had.

      **Then closed the door properly.** Refusing a click after the fact meant the
      checkbox ticked and un-ticked, and on the current page the datatable greyed the
      remaining boxes while leaving them live on every other page — the same ceiling
      behaving two different ways. At the maximum, every unselected row now goes into
      `disabled-rows`, which is the platform's own mechanism for "cannot change this
      row's selection" and works on any page. Deselecting frees a slot and they
      re-enable, because `disabledRows` is derived rather than stored.

      The message is derived too, so it appears the moment the maximum is reached
      rather than only when a click is refused: the rows stop responding at that point,
      and the reason may be a selection on a page the user cannot see.

### 1.4 Runtime — the Flow row action (the headline feature)

- [x] Click the row action: the modal opens and `FlowGrid_Edit_Account` renders.
      **Verified 2026-08-25.** This was the load-bearing assumption of the whole
      native row action — `lightning-flow` does work nested inside a running Flow
      screen.
- [x] Change the name, Finish: the modal closes and the grid shows the new value.
      **Verified 2026-08-25**, after fixing `event.detail.status` (the handler was
      reading `flowStatus`, so it never closed and the interview restarted,
      discarding the edits).
- [x] `outputEditedRecords` / `editedCount` reflect it in the debug panel —
      CONFIRMED BY CHRIS 2026-12-26
- [x] Cancel the modal instead: confirm nothing changes and no edit is recorded (Chris, 2026-12-26)
- [x] Finish without changing anything: confirm it does **not** appear in (Chris, 2026-12-26)
      `outputEditedRecords` (the value-comparison path)
- [x] **Point the row action at an autolaunched flow.** Verified 2026-08-27 against
      the new `FlowGrid_Set_Rating` sample: no modal, and the table updated. Both row
      action launch modes are now confirmed working. This also exposed §2.3b — the
      change was reported as a pending edit even when the flow had saved it itself.
- [x] **Deleted record:** have the launched flow delete the record, then confirm
      the row leaves the grid and lands in `outputRemovedRecords` (confirmed by
      Chris 2026-12-26, with FlowGrid_Delete_Account)

### 1.4a Runtime — inline editing

- [x] **Single-select picklist edits and commits.** Verified 2026-08-25.
- [x] **Multi-select picklist edits and commits**, array joined back to the stored
      `A;B` form. Verified 2026-08-25. Together these confirm `data-inputable="true"`
      is the commit path for a custom edit cell — see §2.1.
- [x] **Standard-type columns edit and commit.** Date, Datetime and Time verified
      2026-08-27 against a debug payload. Two defects found and fixed on the way; both
      are recorded below because both would be easy to reintroduce.

  **Drafts are keyed by `columnKey`, not `fieldName`.** This is the important one.
  Columns carry `columnKey: fieldName__index` so a dragged width survives a rebuild
  (§2.9), and the datatable then reports every inline edit under that key. Editing
  `Date_Test__c` arrived as `Date_Test__c__3` and `upsertRecord` wrote it verbatim,
  creating a phantom field. The failure is deceptive: the record genuinely differed,
  so a change was detected and Save was enabled, but the real field never received
  the value and the cell fell back to empty. Detected and discarded.

  `normalizeDraft` resolves each draft key through a columnKey-to-fieldName map. Do
  NOT remove that map when touching resize logic — the two features are coupled only
  through `columnKey`, and nothing else connects them.

  **The same trap caught SORTING on 2026-08-27.** Once a column carries a `columnKey`,
  the datatable identifies it by that everywhere, and `sorted-by` has to be echoed back
  as the columnKey. Feeding it the fieldName meant the table never recognised the
  column as sorted, so it refused to flip — the second click emitted NO event at all
  and a grid could only ever sort ascending. Found by console probe after three wrong
  guesses from static reading; the event detail carries both `fieldName` and
  `columnKey`, which is what gave it away.

  **The rule: any per-column state the datatable round-trips belongs to `columnKey`,
  not `fieldName`, once `columnKey` exists.** That is drafts, sort, and column widths
  so far. Check `handleHeaderAction` if a fourth turns up — it still matches on
  fieldName, which happens to work today.

  **`cellchange` reports only the cell that just changed**, not the accumulated draft
  set. Assigning `event.detail.draftValues` wholesale discarded every earlier edit as
  soon as a second cell was touched, and because `draft-values` is bound back to the
  table the first cell visibly reverted too. Drafts merge per row.
- [x] **`outputEditedRecords` drives a real database write.** Verified 2026-08-27,
      end to end: edited Date Test to Oct 6 2026, Save, then an Update Records element
      fed by `outputEditedRecords` ("Use the IDs and all field values from a record
      collection"). SOQL confirms `Date_Test__c = 2026-10-06` stored. The full records
      the output carries — CreatedDate, SystemModstamp, BillingAddress and the rest —
      did NOT cause a non-updateable-field error, so no sparse-record change is needed.

  **The Flow debug panel lies about Date fields.** It rendered the stored
  `2026-10-06` as "October 5, 2026 at 8:00 PM", parsing a date-only value as midnight
  UTC and formatting it in a UTC-4 user zone. Exactly the shift the
  lightning-formatted-date-time doc warns of, but in Flow's own debug UI — the value
  never had a time to shift. Trust the JSON payload or SOQL, not the formatted debug
  display, and do not "fix" a shift that only appears there.
- [x] **A cell edited back to its original value does not register.** Fixed and
      verified 2026-08-27. The comparison ran against `allKnownRecords`, which already
      has pending edits applied, so it asked "is this different from what I last typed"
      rather than "different from what we started with" — putting the original value
      back counted as another change and the record stayed flagged for good. Now
      measured against a baseline of the source record plus the saved overlay, and a
      record with nothing left differing drops out of `_editsByKey` entirely.

      Surfaced by auto-save, where every cell exit commits, but the Save path had it
      too.
- [x] **`editedCount` reflects inline edits.** Verified 2026-08-27 alongside the
      revert fix, which turns on that count being right.
- [x] **Cancel discards without touching the working collection.** Verified
      2026-08-27, including the layered case that actually proves it:
      null -> edit -> Save -> edit again -> Cancel restores the **saved** value, not
      the original null. Cancel reverts to whatever `_editsByKey` last committed
      rather than to the source record, which is the distinction that would have
      silently thrown away a committed edit had it been wrong.
- [x] **`navigateNextOnSave` advances the screen on Save.** Verified 2026-08-27.
- [x] **`autoSaveEdits` commits without buttons and does NOT advance.** Verified the
      same day. The two are mutually exclusive by design — auto-save leaves nothing
      pending, so there is no Save event for Navigate Next to react to, and the editor
      greys it out while auto-save is on.
- [x] **Inverted by decision 2026-08-27, not tested.** A stored value that is no longer
      active is NOT offered — matching a record page, where changing away from it is
      one-way unless the user cancels. See the picklist section.
- [x] **`suppressBottomBar` REMOVED 2026-08-27** rather than tested. Two reasons, and
      the second is decisive. It was probably broken: `onsave` is the only path that
      calls `upsertRecord`, so hiding the Save button would have left every edit as a
      draft that never reached `outputEditedRecords`, and the help text promised the
      opposite ("edits apply as soon as the user leaves the cell"). And the reference
      forbids it outright — "The table-level errors require the table bottom bar to be
      present. Don't include the attribute `suppress-bottom-bar`" — so the setting
      silently disabled the error reporting `tableErrors` exists to provide.
      `navigateNextOnSave` also fired from the same handler, so hiding the bar broke
      that too: one checkbox quietly disabling three things.

      **Replaced by `autoSaveEdits` the same day**, which keeps the useful half. Each
      edit commits as the user leaves the cell, so nothing is ever pending and the
      Cancel and Save buttons never appear — not hidden, simply unnecessary. The bar
      itself remains, so table-level errors keep somewhere to go. Labelled "Hide the
      Cancel/Save Buttons" because that is what an admin sees happen; the help text
      carries the part the label cannot, that there is no undo.

      `navigateNextOnSave` is greyed while it is on, for the same reason as before:
      no Save event to react to. Auto-save takes its own path through
      `handleCellChange`, so it needs the same columnKey translation the Save path
      does — covered by a test, because that bug was expensive the first time.
- [x] Recalculate the incoming collection mid-edit and confirm unsaved edits are
      discarded — the §2.6 rule. Reported passed by Chris 2026-12-26 with the rest
      of inline editing ("I think all of these have passed")

### 1.4b Runtime — disabled rows

- [x] **Disabled records greys the matching rows and blocks selection.** Verified
      2026-08-26 with a Collection Filter output (`Status`-style filter on Industry =
      Energy) wired to Disabled records: rows 6, 9 and 10 rendered with greyed radio
      buttons while row 5 stayed selectable.
      This verifies the kit patch end to end as well — the Collection Filter output is
      not merely visible in the picker, it is consumed as a real input at runtime.
- [x] **Answered by the reference, 2026-08-27: it does NOT.** "Use the `disabled-rows`
      attribute to prevent users from changing the **selection status** of specified
      rows." Selection only — a disabled row can still be inline-edited and its row
      action still fires. An earlier note here guessed otherwise from the phrase
      "cannot modify"; that was wrong. See the decision below.

#### Disabled rows stay editable and actionable — DECIDED 2026-08-27

Two options were proposed and both declined: "Prevent editing disabled records" and
"Prevent row actions on disabled records".

The row-action half was clean — `button` and `button-icon` both accept `disabled` as a
typeAttribute, which resolves per row via `{ fieldName }`, so the control would render
greyed and genuinely refuse the click.

The editing half was not. `editable` is per COLUMN with no per-row override, so the
pencil would still appear on a disabled row and the only enforcement point is the
commit: drop the draft and flag the row through `errors`. That is "you may start the
edit and it will be refused", not "you cannot start it". Declined on that basis rather
than shipping half a guarantee, and the row-action option went with it rather than
leaving a partial story.

Reinstating either means accepting that ceiling; the platform is unlikely to move.

### 1.5 Runtime — Remove row action

- [x] **Remove verified end to end, 2026-08-27.** `rowActionType` set to Remove, the
      row taken out of the grid, and `outputRemovedRecords` fed to a Delete Records
      element — the record was deleted. Several rows removed and deleted in one pass
      works too. That is the second output collection proven to drive real DML, after
      `outputEditedRecords` and Update Records.
  **A failed delete leaves the grid out of step.** The Remove action takes the row out
  of the collection immediately; the DML happens later, in the calling flow. If the
  delete fails — a closed-won opportunity blocking an Account cascade, a delete-time
  validation rule, a trigger — the row is gone from the grid while the record still
  exists. Observed 2026-08-27 with DELETE_FAILED.

  Nothing to fix in the component: there is no API that answers "can I delete this",
  and reimplementing Salesforce's cascade rules would be wrong and permanently stale.
  Worth knowing the alternatives, in increasing effort:

  1. A fault path on Delete Records, showing `{!$Flow.FaultMessage}`. Minimum viable.
  2. Loop and delete one at a time, each with a fault path — Flow DML is all-or-nothing
     per element, so one bad record currently blocks the whole batch ("We couldn't
     delete any records").
  3. **Use a Flow row action rather than Remove.** Point it at an autolaunched flow that
     deletes with a fault path. The grid re-reads the row afterwards: gone means the row
     leaves, still there means it stays. Per-row outcome, and no window where the grid
     and the database disagree — removal FOLLOWS the re-read instead of preceding it.

- [x] **The removal cap is verified, 2026-08-27**, including across pages. Exceeding
      Maximum Rows Removable refuses the extra removal and shows "You can only remove N
      rows at once."

      It counts across pages for a reason worth contrasting with selection: removals
      live in `_removedKeys`, our own state, and were never delegated to the datatable.
      The selection cap WAS delegated, and the datatable only sees the rows it renders
      — which is exactly why it counted one page at a time until it was moved into
      `handleRowSelection`. Same feature, two paths, and only the delegated one broke.
- [x] **`outputRemainingRecords` verified, 2026-08-27** — it updates as rows are marked
      for removal, not only at Save, so a downstream element always sees the complement
      of what was removed.

---

### 1.6 What is actually left to test

Everything else in §1 has either been verified or closed by decision. These have not:

**Design time**

- [x] **Kit picker popovers stay attached to their field — FIXED 2026-09-06.** Both
      halves, verified in the browser: the Studio's panes and the narrow property
      panel.

      What the phrase meant, since it said nothing on its own. The kit's resource,
      object and field pickers do not render their dropdown inline. They render it
      `position: fixed` at coordinates they compute themselves, and reposition from a
      capture-phase `scroll` listener bound to `window`. `scroll` is not composed, so
      it cannot cross a shadow boundary — neither our own scrolling panes nor Flow
      Builder's property panel, whose scroller sits inside Flow Builder's shadow root,
      can be observed that way. Confirmed by console: a capture-phase `scroll`
      listener on `document` logs nothing at all while that panel scrolls. So the
      handler never ran and the popover stayed where it was drawn.

      **`position: fixed` is not the kit's mistake.** Measured across four contexts in
      Flow Builder, `lightning-base-combobox` uses `absolute; top: 100%` in the
      toolbar, the canvas and Component Visibility, but switches to `fixed` with
      computed pixels inside a `lightning-accordion-section` — which is exactly where
      our controls live. The kit makes the same choice Salesforce does. Only the
      update trigger was wrong.

      **Native does track its field**, including following it out of view rather than
      clamping, so this brings our pickers in line with the platform rather than ahead
      of it.

      **The fix**: a per-frame anchor check in `fgrid_flowGridEditor` and
      `fgrid_flowGridStudio`. One probe rect per animation frame; when it moves,
      re-dispatch a `scroll` on `window` and let the kit recompute from its own
      anchor. It covers a scroll wherever it happens, plus transforms, animations and
      layout shifts, and never reaches outside the component — so the question of
      whether traversing into Flow Builder's DOM is permitted under Lightning Web
      Security never arises. A single probe is enough because everything in a scroller
      moves together and the kit only needs telling THAT something moved.

      Rejected on the way: an ancestor-scroll walk (needs cross-shadow traversal,
      catches only the scrollers found at open time, blind to transforms) and inline
      rendering (a 440px browsing UI clips to about two rows in a 12rem container, and
      native is not inline here either).

      **This belongs upstream, and is a workaround until it lands. PR submitted
      2026-09-06: RebbePod/flow-config-editor-kit#25.** Every consumer of the kit needs
      this otherwise. The upstream version reuses the controller's existing
      `run`/`schedule` machinery rather than adding a loop, re-entrancy guarded so a
      synchronous `requestAnimationFrame` shim cannot recurse unboundedly — their
      shared `pickerTestUtils` invokes rAF synchronously, which caught that. It also
      updates `docs/ARCHITECTURE.md` and two of their tests, since an open picker now
      occupies animation frames and a shared frame queue no longer identifies which
      controller scheduled one. Verified with their own gates: `npm run verify` (19
      suites, 194 tests, coverage thresholds) and `sf project deploy validate` against
      the Preview Org, 21 components and 9 Apex tests, deploy `0AfWs00001c04GXKAY`.

      **WHEN IT MERGES**: re-pin `vendor/flow-config-editor-kit` in `VENDOR.md`, refresh
      the skill's docs with `check-upstream.sh --update`, and then DELETE the
      consumer-side watcher from `fgrid_flowGridEditor` and `fgrid_flowGridStudio`
      along with its tests. Keeping both would mean two mechanisms doing the same job.

      A standalone reproduction is at `repro/picker-popover-scroll/` — offered in the PR
      as available on request rather than linked, since this repo is private.

      Two smaller divergences from native are noted there too, worth raising alongside:
      the kit's `z-index: 1000000` against native's 7000/9101 — the likely reason the
      popover paints over Flow Builder canvas chrome that native dropdowns sit within —
      and its 440px height against native's seven-item cap.

- [x] **Flow variable mapping.** Blank means "do not send"; a name the flow does not
      declare should be reported rather than failing the interview or going quiet.
      Confirmed by Chris 2026-12-26.
- [x] ~~**Preview banner** reads "Live preview using real records" and is green.~~
      OBSOLETE, see 1.2.

**Runtime — the row action**

- [x] **Cancel the modal**: nothing changes and no edit is recorded. (Chris, 2026-12-26)
- [x] **Finish without changing anything**: the record does NOT appear in
      `outputEditedRecords`. This is the value-comparison path, shared with inline
      editing where it is now verified.
- [x] **A launched flow that DELETES its record — VERIFIED 2026-09-06.** The row
      leaves the grid, the count drops, and the id lands in `outputRemovedRecords`.
      The reconcile path works.

      Reporting it did not. It came through `_flowError`, the same channel as four
      real failures, so a successful deletion rendered as a warning with
      `role="alert"` and titled the row "This row's action did not finish". And the
      grid could not tell it from a row that was ALREADY stale when clicked, because
      it only re-read afterwards — opposite outcomes reported identically.

      Both fixed: the record is checked BEFORE launching, so a missing one is an
      error and the flow does not run; outcomes are toasts, success or error, silent
      on cancel. See the toast notes below.

**Row actions as a list, with a Menu display — built and deployed 2026-12-27, NOT YET CONFIRMED**

Chris chose one list for every display (option B) over keeping the single-action
properties beside a new list, because nothing outside the Preview Org uses Flow
Grid, and properties can never be removed once it ships in a managed package.

- **What moved.** `rowActions` (JSON, edited by the new `c/fgrid_rowActionList`)
  holds each action's type, label, name, icon, and for Flow its flow, launch mode,
  variables and "saves its own changes". Ten properties are gone: `rowActionType`,
  `rowActionLabel`, `rowActionIcon`, `rowActionButtonLabel`, `rowActionButtonIcon`,
  `rowActionFlowApiName`, `rowActionFlowLaunchMode`, `rowActionFlowRecordVariable`,
  `rowActionFlowIdVariable`, `rowActionFlowSavesChanges`.
- **What stayed shared.** Display (now Icon, Button or **Menu**), position, icon
  color, button variant and icon position, Maximum Rows That Can Be Removed, and,
  by Chris's choice, Modal Header, Modal Size and Prevent Closing. (The three
  message settings were removed later the same day; see Header actions below.)
- **Icon and Button show one action**; the editor refuses a second (Add is
  disabled, and Done is blocked if Display is switched back with several). **Menu**
  uses lightning-datatable's own row menu: an item can carry an icon and be
  disabled, but its text cannot be colored.
- **Icon and Menu, Button and Menu** (added the same day, at Chris's request): the
  first action shows on the row as an icon or button, the rest go in a menu beside
  it. **Menu Column Position** (`rowActionMenuPosition`, shown only for these two)
  puts the menu on either side, separately from Action Column Position; blank
  follows the action column. On the same side, the menu takes the table's edge.
  With only one action there is no empty menu. Grid Studio's drag-a-field-in now
  counts every action column ahead of the fields; it assumed at most one. The list marks each action "On the row" or
  "In the menu", so dragging an action to the top is how it goes on the row.
- **New output: Clicked Action Name** (`outputClickedActionName`), named for both
  row and future header actions. Names come from the label until edited, and are
  kept unique.
- **Several flows in one menu.** The variable lookup follows the clicked action. A
  list belonging to a different flow is treated as not yet loaded, so a second
  flow's inputs are never dropped for not appearing in the first flow's list (a
  test proves it fails without that check).
- **Smoke flow migrated.** The org had an unsaved-to-git Draft v61 (Remove action,
  preselection from `energy`, limit 50, new display text). It was retrieved,
  converted to one Remove entry keeping `utility:priority`, and redeployed. Getting
  there took deactivating the flow and deleting v60 and v61, so it is now **v1,
  Active**. Salesforce refuses to remove a component property a flow version uses,
  and refuses a meta property the component code does not declare, so there was no
  in-between deploy.
- **Header actions**: built later the same day; see the next section.

- [x] (confirmed by Chris 2026-12-27) **Check:** the smoke flow still shows the green priority icon, and removing a
      row works as before.
- [x] (confirmed by Chris 2026-12-27) **Check:** in Flow Builder, the Row Action section shows Display as, the Row
      Actions list, and the shared settings; Add Action, Edit, delete, drag and
      Alt+arrow reorder work; a Flow action shows today's flow picker.
- [x] (confirmed 2026-12-27) **Check:** Icon and Menu, and Button and Menu: the first action is on the row
      in its icon color or button style, the rest in the ▾; try the four combinations
      of Action Column Position and Menu Column Position.
- [x] (confirmed by Chris 2026-12-27) **Check:** Menu with two flows and a Remove: each item runs its own flow with
      its own variables, Remove removes, and Clicked Action Name shows the item.

**Header actions, and Salesforce's own outcome messages — built and deployed 2026-12-27, CONFIRMED BY CHRIS 2026-12-27**

Plan: `docs/superpowers/plans/2026-12-27-header-actions.md`.

- **Messages are fixed now.** Success, Error and Deleted Record Message are gone, at
  Chris's request to match Salesforce: "Your changes are saved.", "Your changes
  couldn't be saved.", `Account "Acme" was deleted.` (object label and the record's
  Name field), `3 Accounts were deleted.`, and "The record was deleted." / "N records
  were deleted." when there is no label or name. The smoke flow did not reference
  them, so the deploy went through without touching it.
- **Header Actions** (`headerActions`, JSON from the same list editor in a header
  kind) sit right of the search. **Visible Header Actions** (`headerActionsVisibleCount`,
  default 3) show as buttons; the rest go in a "More Actions" menu. The toolbar row
  shows whenever there is a header action, even with the header and search off.
  Types: **Run a Flow**, **Go to Next Screen** (with **Requires Selected Rows**, on by
  default) and **Remove Selected**. Clicks fill Clicked Action Name; they do not set
  Actioned Record.
- **Which rows.** Every ticked row the grid still holds, including ones the search,
  a filter or paging hides. Removed rows are excluded.
- **Enablement.** Remove Selected needs a ticked row. A flow whose mapped variables
  are all single records needs exactly one; any collection variable takes them all.
  A disabled button's tooltip says "Select one row." or "Select at least one row."
  While a header flow is open or running, every header button is disabled.
- **Flow inputs.** A collection variable gets every ticked row (records, or Ids as
  Text); a single one gets a value only when one row is ticked. A user-defined grid
  sends the rows to a Text variable as one JSON array. The editor records whether
  each variable is a collection when the action is opened, and shows a note under
  each: "Takes a collection, so it gets every ticked row." or "Takes one record, so
  this button works only when one row is ticked." At run time the flow's declared
  variables win over the stored flag.
- **Autolaunched flows** run through the new `FlowGridController.runFlowForRecords`,
  which fills each variable by its declared kind.
- **Afterward.** A returned collection in the record variable is upserted (records
  the grid did not hold are added); otherwise the ticked rows are re-read in one
  query. Rows that no longer exist are removed and reported as deleted. One message
  covers the whole action.
- **Remove Selected** removes all of them or, past Maximum Rows That Can Be Removed,
  none. **Undo now puts back a whole removal batch**, so after Remove Selected it
  restores every row it took; a single row removal is unchanged.
- **Grid Studio** shows the buttons and menu in its preview, inert.
- **After review, same day.** Maximum Rows That Can Be Removed and the modal
  settings now also show for a grid whose only remover or screen flow is a header
  action. Row actions are ignored while a header flow is open or running. The grid
  looks up each header flow's own variables, so the button rules and inputs follow
  the flow even when the editor's stored flags are stale.
- **Header actions look like a record page's actions** (Chris, 2026-12-27, with
  screenshots of the Account action ribbon). They were separate buttons with gaps,
  and a long label wrapped onto two lines. Now one `slds-button-group-list`, the
  ribbon's own markup: an `li` per neutral `lightning-button`, the overflow
  `lightning-button-menu` (`border-filled`) as the last segment. The group keeps
  its width, so labels stay on one line. Same in the Studio preview.
  **Confirmed by Chris 2026-12-27:** joined, one line each, menu attached.
- **Header-mode copy** (Chris, same day): the flow picker's variable help and its
  validation, the list's notes and its empty text all say "selected record(s)"
  rather than "clicked row".

- [x] (confirmed by Chris 2026-12-27) **Check:** a row Flow action's toasts read "Your changes are saved." and, when
      the flow deletes the record, `Account "<name>" was deleted.`; the three message
      fields are gone from the Row Action section (re-add the element if Flow Builder
      still shows them).
- [x] (confirmed by Chris 2026-12-27, "header actions all work") **Check:** in Flow Builder, the new Header Actions section: Add Action starts
      with Remove Selected, types are the three above, Requires Selected Rows shows for
      Go to Next Screen, and a Flow action shows the collection note under each mapped
      variable. Visible Header Actions appears once there is an action.
- [x] (confirmed by Chris 2026-12-27, "header actions all work") **Check:** at run time, buttons right of the search, the rest in More Actions;
      disabled with the tooltip until rows are ticked; Remove Selected and Undo.
- [x] (confirmed by Chris 2026-12-27, "header actions all work") **Check:** a mass update flow (for example Change Owner taking a record
      collection) updates every ticked row, including one hidden by the search, and
      the grid shows the new values; one success message.
- [x] (Chris 2026-12-27: it works, and changes nothing for what we built) **Check:** whether lightning-datatable's own mass inline edit (tick rows, edit
      Status on one, "Update N selected items") already covers simple status changes.

**Follow-ups Chris chose, 2026-12-27 — built, deployed and CONFIRMED BY CHRIS 2026-12-27**

- **Header flow Ids are the same in both launch paths.** The grid now sends the
  keys (each row's Id, or its key when it has none) to `runFlowForRecords`, so an
  autolaunched header flow on a user-defined grid keyed on, say, a code gets the
  same values a screen flow does. Apex no longer reads `Id` itself.
- **Lookup columns show the parent's name even when the flow did not query it.**
  Get Records stores a record's own fields only, so `AccountId` came with no
  `Account.Name` and the cell showed the Id. The grid now asks the new
  `FlowGridController.getRecordNames` for just the Ids without a name, once each.
  It reads each object's own name field (CaseNumber for Case), one query per object
  type, in user mode. An object the user cannot read keeps showing the Id.
- **Records JSON is treated like Records.** On a user-defined grid, a real change
  to the rows (not just the text's spacing) now discards unsaved edits and sends
  Remaining Records JSON and Number of Records again.
- **Clip/Wrap at run time already works** (Chris, 2026-12-27): the datatable's own
  column menu offers it unless Hide Column Header Actions is ticked. §2.5 gap 5 is
  closed.
- **Lookup column headers stay as the field label** ("Parent Account ID", "Owner
  ID"): Chris, 2026-12-27, "header names don't matter". Not changing them.
- **Currency conversion is on hold** until a multi-currency org is available. The
  Preview Org is not multi-currency, and turning it on cannot be undone.

- [x] (confirmed by Chris 2026-12-27 on an Account grid: Parent Account and Owner show names) **Check:** a Contact grid from Get Records with an Account lookup column
      shows account names, not Ids.
- [x] (confirmed by Chris 2026-12-27 with the org-only test flow FlowGrid_Header_Ids_Test, "Mark Hot": every ticked row turned Hot, one correct success toast) **Check:** an autolaunched header flow with a Text collection Id variable gets
      every selected Id.

**Changed-fields output, and unreadable fields, 2026-12-27 — built and deployed, NOT YET CONFIRMED**

- **Edited Records (Changed Fields Only)** (`outputEditedFields`, and
  `outputEditedFieldsJson`), Avonni item 7. Each edited record holds its Id, its
  key when the key is another field, and only the fields that changed. Saved
  with Update Records, every untouched field stays as the database has it, so the
  save cannot overwrite another user's change to it. Built from the same edits as
  Edited Records, so inline edits and row-action changes both count, and a record
  edited then removed is left out. The full-row Edited Records is unchanged. A
  user-defined grid gets the JSON only, as with the other outputs.
- **A field the running user cannot read is left out at run time, without a
  word** (Chris: "don't show the field if a user doesn't have access. no messages
  or other indications"). It used to stay in the grid under a yellow warning,
  showing whatever values the flow supplied, which a flow in system context does
  supply. Now the column is dropped before the table, search, filters and
  starting filters see it; the warning is gone. Avonni item 8 (hide a column by a
  Boolean) is not needed on that basis. The builder is untouched. A formatting
  rule that tests an unreadable field is skipped whole (Chris, same day), even
  when its other conditions are readable, so no color can reflect the hidden
  value. Note too that a misconfigured column (a
  field that no longer exists) is now silently absent at run time, as the Apex
  flags it the same way.

- [x] (confirmed by Chris 2026-12-27: set as the collection in Update Records,
      "works as expected") **Check:** edit two fields on one row and one on another, then show
      `{!FlowGrid.outputEditedFields}` on the next screen (or Debug): Id plus the
      changed fields only.
- [ ] **Check:** a field CLEARED in the grid saves as blank through Update Records
      with this output (an explicit empty value, not yet verified).
- [ ] **Check:** a user without read access to one of the grid's fields (a
      permission set without it) sees the grid without that column and no
      message.

**Starting search, starting filters and empty-state messages, 2026-12-27 — built and deployed, CONFIRMED BY CHRIS IN THE ORG 2026-12-28**

From the Avonni comparison (items 3 and 4), Chris chose search AND filters, and
both messages.

- **Starting Search** (`startingSearch`, text, can be a Flow resource), in Search,
  Filter & Sort, shown only while Show a Search Bar is on. The grid opens with it
  in the box and the rows narrowed; once the user types or clears, theirs wins.
  Ignored while the search bar is hidden, so rows never narrow invisibly.
- **Starting Filter**, per column, in the column panel under Filterable: a summary
  ("Industry equals Energy"), Set/Edit Starting Filter and Clear. Set opens the
  Studio preview's own filter editor (same operators, picklist values, relative
  dates), and Save writes `startingFilter` into that column's settings. Turning
  Filterable off drops it. At run time the starting filters apply until the user
  changes, removes or clears a filter, and show as the usual pills. Only
  Filterable columns count, so a pill can always be removed. The Studio preview
  opens the same way. A starting filter's value is fixed text, not a Flow
  resource, by decision (Flow Builder cannot fill a resource inside the column
  settings); Starting Search covers the resource case.
- **No Records Message** and **No Matches Message** (`noRecordsMessage`,
  `noMatchesMessage`, text, can be Flow resources), in Table Display. Blank keeps
  "No records to display." and "No records match your search or filters." The
  Studio preview shows the No Matches Message too (Chris expected it there);
  it never shows No Records, since an empty sample gets made-up rows instead.
- In the preview, a Starting Search set to a Flow resource searches for the
  resource's name, since there is no value to resolve at design time.

- [x] **Check:** Starting Search, on a screen with the search bar: the box opens
      filled and the rows narrowed; clearing it shows every row.
- [x] **Check:** a Starting Filter set in the Studio (try a picklist, "is one of"
      two values): the summary shows under Filterable, the preview opens filtered,
      and at run time the pill is there and removable; Clear all clears it.
- [x] **Check:** both messages, custom and blank. **No Matches Message confirmed
      in the Studio preview by Chris 2026-12-27**, after Flow Builder's cached
      property list caught up with the new properties.

**Search box, 2026-12-27**

- **The Aa sits inside the search box** (Chris, 2026-12-27): at the box's right
  end, shown only while the box is empty, so it reads like part of the
  placeholder and goes once something is typed (where the clear button appears).
  Its tooltip and the "case-sensitive" note under an empty result are unchanged.
  Same in the Studio preview. **Confirmed by Chris 2026-12-27.**

**Color picker on the shared Foundations picker, 2026-12-27 — built and deployed**

- **The column panel's color picker uses the shared Foundations picker.**
  `fgrid_colorPicker` keeps its field (label, swatch button, hex box, the
  invalid and required messages) and its inline selector with Cancel and Done.
  Inside the selector, the old Default/Custom tabs and the 28 blueprint swatches
  are gone; it now holds `c-cr-color-picker` (Spectrum, Palette, Saved colors)
  with opacity hidden, since cell colors are solid. The shared picker gained four
  options for this, all off by default so Search Bar and Accordion are unchanged:
  `hide-opacity`, `hide-palette`, `hide-spectrum`, `hide-saved`. With one panel
  left it drops its tab bar. The selector is 18rem wide, up from 14rem, to fit
  the Hex, R, G and B fields. Flow Grid's picker tests went from 16 to 12.

- [x] **Check:** a column color and a rule color in the Studio: the selector opens
      under the swatch with Spectrum, Palette and Saved, no opacity; Done sets the
      color, Cancel and Escape do not; it fits the drawer without clipping.
      **Confirmed by Chris 2026-12-27 on a rule color:** Spectrum, Palette and Saved
      showing, no opacity, fits the drawer, Done sets the color, saved colors work.
      Cancel and Escape confirmed too ("picker is correct", 2026-12-27).
- [x] **The shared picker's other flags, confirmed by Chris 2026-12-27** with a
      temporary build (removed again, not committed): `hide-spectrum` showed the
      Palette alone with no tab bar; `hide-palette` with `hide-saved` showed the
      Spectrum alone with no tab bar and no Saved row.
- [x] (confirmed by Chris 2026-12-27) **Check:** the Search Bar and Accordion appearance editors still show the
      opacity slider and both tabs.

**From the Avonni Data Table comparison, 2026-12-26 — built and deployed, NOT YET CONFIRMED**

- [x] (confirmed 2026-12-26) **Selected Record Ids** (`outputSelectedRecordIds`, Text collection) and
      **Selected Record Ids (SOQL List)** (`selectedRecordIdsForQuery`, `'a','b'`,
      quotes and backslashes escaped, blank when nothing is selected). Published
      with the other selection outputs. **Check:** select two rows, show both on
      the screen or in Debug; use the collection with a Get Records "In" filter.
- [x] **Pre-Selected Records reach the selection outputs on load** (confirmed
      2026-12-27). The org showed "3 selected" in the header
      but blank selection outputs: the setters sent them before the component was
      connected, the same loss as Number of Records. Now also sent on first
      render. **Check:** a screen with Pre-Selected Records shows Selected Record
      Ids filled before anyone clicks.
- [x] (confirmed 2026-12-26) **Number of Records** (`recordCount`): rows in the grid, removed rows
      excluded, flow-added rows included, search and filters ignored. Published on
      load and on every removal, Undo and row-action add. **Check:** it shows the
      loaded count, drops on Remove, comes back on Undo.
      **Fixed 2026-12-26 after the org showed it blank:** the records setter sent
      it before the component was connected, so Flow never heard it, and a
      "publish only on change" guard then skipped the first-render send because
      the local copy already matched. Now sent with the removal outputs on first
      render, unguarded. The new test listens only from connection on.
- [x] **Remaining Records on load** (confirmed 2026-12-26). It used to be published only after a removal,
      so a flow that never removed a row got nothing. Now published on first render
      (not in the records setter: Is User-Defined Object shapes the output and may
      arrive after records), and again when the incoming Records change. **Check:**
      show `{!FlowGrid.outputRemainingRecords}` on the next screen without removing
      anything — it holds every row. A change to Records JSON now republishes it
      too (built 2026-12-27; see the follow-ups above).
- [x] (confirmed 2026-12-26) **Go to Next Screen row action** (`rowActionType` = `Next`, forward icon,
      "Next"). The click goes to Actioned Record, then the screen advances; on a
      last screen it finishes the flow instead. A Required selection still blocks
      it, as Next would. **Check:** pick it in Row Action, click a row's action, and
      the next screen shows `{!FlowGrid.outputActionedRecord.Name}`.

**Runtime — data**

- [x] **Recalculate the incoming collection mid-edit** — reported passed by Chris
      2026-12-26 ("I think all of these have passed"). Confirm unsaved edits are
      discarded — the §2.6 rule. Now narrowed to the columns in use, so a change to an
      unshown field should NOT discard them.
- [x] **Rule value box disabled for "is blank" / "is not blank"** — built and
      deployed 2026-12-26, CONFIRMED BY CHRIS 2026-12-26. Chris asked for it disabled, not
      hidden, so the condition row keeps its shape. Covers the text box and the
      date value (both of its controls). A value typed before switching to a
      blank operator is kept in the config but ignored by the match. **Check:**
      pick "is blank" on a text, number and date condition; the value greys out
      and switching back re-enables it.
- [x] **Percent fields**, display and edit. §2.5 gap 6. **Rebuilt 2026-12-26,
      deployed to the Preview Org; CONFIRMED BY CHRIS 2026-12-26** (editing and
      saving, then "percent is right" for the rest of the check list). Chris: a record page
      edits 67% as 67, the grid's editor showed 0.67. Percent columns now render
      as our own `fgridPercent` type (`percent-fixed` in both the display and the
      `lightning-input` editor), so the row holds the stored 67 and nothing is
      divided on the way in or multiplied on the way out. `percentToFraction` /
      `fractionToPercent` are gone. Right-aligned unless an alignment is set;
      editor step 0.01 unless one is set. **Found on the way, pre-existing:** a
      runtime column filter compared the fraction, so "Percent greater than 50"
      missed a 75% row; it now sees 75. Studio sample rows
      are whole percents (11, 22, ...). **Check:** Percent Test shows 42% on Flow
      Grid Link Test, edits as 42, saving 67 stores 67%, a blank stays blank, a
      filter of greater than 50 keeps the right rows, and the column is
      right-aligned.

**Row numbers cannot be turned off on an editable grid — settled 2026-09-10**

From the `lightning-datatable` documentation, under Handle Errors:

> To show errors for a column, you must make the column editable. When there's an
> editable column, `lightning-datatable` sets the `show-row-number-column`
> attribute to true to show the row errors in the number column. **You can't
> override this setting.**

The row error icon lives in the row number column, so any editable column takes
that column whether asked or not. Flow Grid's runtime grid has editable columns,
so **Show Row Numbers has no effect there** — the column is always on. Grid Studio
is unaffected because its preview builds columns with `forceReadOnly: true`.

`showRowNumbers` is still passed through, because it does decide the column on a
read-only grid.

**Confirmed by experiment, not only by the documentation:** with editing removed
from every column, Show Row Numbers off does hide the column. Turn editing back on
for any column and it returns. So the doc sentence is exactly right and there is
nothing further to look for.

**Everything tried before finding that sentence, so none of it is repeated:**

| Attempt | Result |
| --- | --- |
| Blamed a stale bundle, twice | Wrong. A `BUILD_MARKER` in a temporary diagnostic proved current code was running |
| `errors` returning `{}` rather than undefined | Wrong. Changed it, column stayed |
| Removed the `errors` attribute entirely | Wrong. Column stayed |
| Bound `show-row-number-column` to a constant `false` | Ignored, exactly as documented |
| Omitted the attribute | Property still read `true` |
| Removed `row-number-offset` | Not the cause either |
| Replaced it with a row number column of our own | Rendered fine and un-clipped, but the forced column appeared alongside it, so there were two |

The custom column is reverted. It worked, but it cannot solve the problem while
the platform's column is also forced on, and two number columns is worse than one.

**The clipping is a separate, still-open platform defect.** The forced column is
sized one digit short of its largest number, so a ten-row grid clips at 10. See
repro/datatable-row-number-clip. Nothing in our code affects it.

**The lesson, since it cost the most time in this project so far:** the answer was
one sentence in the component's own documentation, in a section about errors rather
than about row numbers. Six deploys of instrumentation and five wrong theories
preceded reading it. When a platform attribute does not behave as set, search the
whole component doc for the attribute NAME before theorising about causes.

**Row-action outcome wording — decided 2026-09-07**

- Three properties carry every message a site visitor reads:
  `rowActionFlowSuccessMessage`, `rowActionFlowErrorMessage`,
  `rowActionFlowDeleteMessage`. Each is the WHOLE toast, in `label` with `message`
  left unset — required, not stylistic, because small screens and the mobile app
  drop `message` and keep only `label`. Blank suppresses.
- The error message is ALSO the row error's title, replacing our own "This row's
  action did not finish". Every reason the grid authors itself now reports as that
  one string; only the flow's own fault text, wrapped by
  [FlowGridController.cls:155](force-app/main/default/classes/FlowGridController.cls),
  still gets a detail line, because it is the one message we cannot write better.
  So a blank error message silences the row error too.
- Lost deliberately: "Refresh to update the grid" for a stale row. It was the one
  actionable sentence in the set; an admin who wants it puts it in their message.
- `mode` is left unset on `Toast.show`. The platform derives it from the variant:
  `success` with no links auto-dismisses after 4.8s, `error` stays until closed,
  which is the behaviour we want in both cases. There is no `pester` mode and no
  fixed default — both were things I claimed and neither is true.
- **Defaults must be listed in `DEFAULTS` in fgrid_propertySchema as well as in the
  `@api` initialisers and js-meta.xml.** The `@api` default only affects the runtime;
  that map is what seeds the editor's fields. Omitting them showed three empty boxes
  whose help text says a blank hides the message — the panel implying "no toast"
  while the component would have shown one. A test guards it, and the rule
  generalises: any property where BLANK is a meaningful setting has to be seeded.

**Preventing dismissal mid-flow — added 2026-09-07**

- `rowActionFlowPreventClose`, off by default, screen-flow actions only. For a flow
  that gathers input across several screens, where dismissing half way through
  discards everything typed.
- **Two mechanisms, because one is not enough.** `disableClose` — the base class's
  property, passed through `open()` — blocks Escape and `close()` and sets
  `disabled` on the close button. It does NOT hide it: measured in the site,
  `display: flex` and `opacity: 1`, so the X was drawn at full strength and did
  nothing when clicked. Users found that more confusing than either extreme.
  `renderedCallback` therefore also sets `display: none` on it.
- **Hiding it needs platform DOM we do not own, and there is no alternative.** The
  button is in `lightning-modal-base`'s NATIVE shadow root:
  `document.querySelectorAll(".slds-modal__close").length` is 0 with a modal open,
  so neither our CSS nor the site's can select it, and no styling hook covers
  visibility. Custom properties DO cross that boundary — which is how site branding
  recolours the X, and why it looked enabled rather than dimmed — but cannot express
  `display`. The path used is one hop and not a search: this component is slotted
  into the container, so `host.getRootNode()` is its shadow root and the button is a
  sibling of the slot.
- Both are kept rather than replacing one with the other: if LWS blocks the
  traversal or the platform renames `data-close-button`, the button returns
  **disabled**, so a stray click still cannot discard a half-finished flow.
- `disableClose` blocks `close()` too, so every close routes through
  `closeWithOutcome`, which releases the lock first. Setting the lock and calling
  `close()` directly would trap the user with no way out at all, including the flow
  succeeding. A test asserts `open()` still resolves while locked; remove the
  release and it never settles.
- The trade, stated in the help text: with the lock on, only the flow finishing or
  faulting closes the modal. A flow with a screen that has no path onward leaves the
  user stuck until they reload. Use it only where every branch reaches an end.
- **"No declarative route" was mistaken for "no route" here**, and written into the
  code as settled fact before being tested. CSS was correctly ruled out; the
  imperative path was never tried until the third time it was asked for.
- [x] Verified in the LWR site, locked and unlocked.

**Row-action toasts — decided 2026-09-06**

- Uses `lightning/toast`, NOT `lightning/platformShowToastEvent`. The platform event
  only surfaces where something listens for it: measured in an org, it worked in an
  Aura site and produced **nothing at all** in LWR — the worse half, since a site
  user got neither the confirmation nor the error. `Toast.show` brings its own
  page-level container, so it renders in LWR too. Its title property is `label`.
- The container is lifted to `z-index: 100002` via `ToastContainer.instance()`, the
  sanctioned handle. An LWR theme's sticky header measured 100001. Bisected from
  both sides: with the container at 10000, a header at 10000 lost and 10001 won. A
  high value is defensible for a toast in a way it is not for a popover; SLDS puts
  toasts above its own modals. **Tuned to an observed theme: if another site's
  chrome goes higher, move to `bottom-center` rather than raising it again.**
- **Re-asserted for a 1s window after every toast, at 50ms intervals — 2026-09-07.**
  The write always landed; the platform kept undoing it.

  The modal row action's toast appeared above the site header and then **sank behind
  it**, while the two autolaunched actions were fine. That "briefly correct, then
  sinks" detail is what cracked it — it meant our value was being applied and then
  overwritten, not failing to apply.

  Traced with a `MutationObserver` on `lightning-overlay-container`'s shadow root,
  following each mutation's `oldValue` for `lightning-toast-container`. The element
  id was stable throughout, so it is **rewritten, never replaced**:

  | ms | `oldValue` | what happened |
  |---|---|---|
  | 2459 | `10000` | modal opens; we set 100002 |
  | 2459 | `100002` | platform rewrites to 10000 |
  | 4500 | `10000` | our `toast()` elevation sets 100002 |
  | 4679 | `100002` | platform rewrites to 10000, same batch as `lightning-modal-base` being REMOVED |

  Nothing rewrites it after teardown, so a late write sticks. Note `open()`'s promise
  resolved at ~4500 while the modal was not removed until ~4679 — awaiting the modal
  is not enough.

  **A window, not a delay.** The measured gap was ~180ms, but tuning one
  `setTimeout` to it would repeat the mistake behind four failed fixes: fitting a
  number to a single observation. Correctness here needs only that the platform
  stops eventually. The `!==` guard makes redundant passes free, and on the
  autolaunched paths every pass is redundant. Cleared in `disconnectedCallback`.

  **Four earlier attempts, all measured and all reverted:**

  1. Elevate before `Toast.show` only — the platform overwrote it 180ms later.
  2. Elevate again on the next animation frame — one frame is ~16ms, far too early.
  3. Elevate a host found via `document.querySelector` — returns nothing, because the
     container is inside a **native** shadow root. Reachable via
     `overlay.shadowRoot.querySelectorAll(...)` from the console, and via
     `ToastContainer.instance()` from code, but never from a document query.
  4. Elevate before `open()` so the container pre-dates the overlay — still rewritten.

  **Also rejected:**

  - *`toastPosition: "bottom-center"`* — worked, reverted. It dodged the header, but
    a confirmation at the bottom of a long site page is easy to miss.
  - *A `loadStyle` static resource injecting `lightning-toast-container { z-index:
    1000001 !important }`* — rejected on packaging grounds, and probably would not
    have worked anyway: a document stylesheet cannot cross into a native shadow
    root. The hand test that appeared to prove it was almost certainly DevTools
    injecting into the right shadow context for the selected element. **Do not
    recommend site CSS for this**; it was recorded as the fallback for several hours
    and was likely never viable.
  - *Raising the number.* It was never too low.

- **Five wrong diagnoses preceded the answer, from three repeated mistakes.**

  *Reasoning about the failing case without a control.* Broken by noticing the
  autolaunched actions worked and only the modal path did not. **Compare a working
  path against a broken one before theorising.**

  *Treating the jest stubs as platform documentation.* A round went to concluding
  `instance()` returns a style-less component instance, because `sfdx-lwc-jest`'s
  hand-written stub exposes only `containerPosition`, `maxToasts`, `toastPosition`
  and `close()`. The real one returns the live element with a usable `style`.

  *Reading a negative result as proof of impossibility.* `querySelectorAll` returning
  0 was taken as "unreachable from JS", which killed the whole approach for several
  rounds. It only ever meant "not reachable *that way*" — `instance()` had been
  reaching it the entire time, as the 100002 rows above show.

  And underneath all three: the original unit test asserted `container.style.zIndex`
  against a `{ style: {} }` mock invented to match the code, so it stayed green
  throughout. **A mock invented to match the code under test proves nothing about the
  platform.** Both current tests were checked against the mutation they guard — one
  fails when the retry call is removed, the other when the window is made unbounded.
- Verified: an Aura site shows a SINGLE toast, which mattered because `Toast.show`
  also dispatches a ShowToastEvent that an Aura site listens for, so it could have
  rendered twice.
- [x] **Confirmed in the LWR site, 2026-09-07.** The modal row action's toast now
      stays above the site header instead of sinking behind it. All three row-action
      paths clear the header.
- Verified: an Aura site shows a SINGLE toast, which mattered because `Toast.show`
  also dispatches a ShowToastEvent that an Aura site listens for, so it could have
  rendered twice.
- [x] **Re-verify in the LWR site** — CONFIRMED BY CHRIS 2026-12-26 ("toasts...
      all good"). 1000001 on the host was first confirmed by hand in DevTools.
- [x] **Lightning Experience / Flow Builder debug** — CONFIRMED BY CHRIS 2026-12-26
      with the LWR recheck: no duplicate toast.

## 2. Not built yet

### 2.1 Inline editing — Stage A built, Stage B outstanding

Split once the docs made clear that `lightning-datatable` already provides inline
editing *and* the Cancel/Save bar for every standard type. The subclass is only
needed for picklists, so it is no longer a prerequisite for the feature.

**Stage A — done 2026-08-25, not yet browser-tested.** Standard types, on the
stock `lightning-datatable`:

- `draft-values` bound, with `oncellchange` / `onsave` / `oncancel`
- `onsave` routes each draft through `upsertRecord`, which already keeps only
  genuinely-differing fields and publishes `outputEditedRecords` / `editedCount`
- `navigateNextOnSave` dispatches `FlowNavigationNextEvent`
- **The Cancel/Save bar is always present.** It was once hardcoded off, then briefly
  bound to a `suppressBottomBar` property, which was removed on 2026-08-27: the bar
  carries table-level errors, and the reference says not to suppress it
- a column is editable only when its column config sets `edit`. There is no
  grid-level switch, and `defaultEditable` is deliberately not passed at runtime

No DML, consistent with the rest of the component: the calling flow commits
`outputEditedRecords` if it wants the change persisted.

**Stage B — built and verified in Flow debug 2026-08-25.** `fgrid_customDatatable`
extends `LightningDatatable` and registers two custom types:

- `fgridPicklist` — `lightning-combobox` edit template
- `fgridMultiPicklist` — scroll-capped `lightning-checkbox-group`. Chosen over a
  dual listbox: one list, multi-select, no ctrl-click to discover, and two stacked
  boxes plus move buttons do not fit an inline-edit panel

Both grids use the subclass now, the runtime one and the Studio preview — a column
config enabling edit on a picklist emits a custom cell type, which a plain
`lightning-datatable` cannot render.

Design points worth keeping:

- **A custom type is used only when the column is editable.** A read-only picklist
  is indistinguishable from text, so it stays `text` and avoids our render path.
- **Options are addressed per row**, via `typeAttributes: { options: { fieldName } }`,
  not passed per column. That is what allows a row holding a value no longer in the
  active list to keep it as a selectable, preselected option instead of losing it
  on save. Rows with in-range values all share one array instance, so only
  genuinely stale rows allocate.
- **`--None--` is baked into that per-row list** when `allowNoneToBeChosen` is on,
  rather than being a separate flag the template has to interpret. Never offered
  for multi-select, where clearing every box already says "no value".
- **Multi-select converts on the way out.** The checkbox group's value is an array;
  the field stores `A;B`. `normalizeDraft` joins it and also strips the synthetic
  `__fgridOptions` / `__fgridSelected` row fields, which are not record fields and
  would otherwise be published as edits.

**The undocumented bit, now confirmed.** Salesforce documents what an edit template
*receives* (`editedValue`, `columnLabel`, `required`, `typeAttributes`) and that the
control needs `data-inputable="true"` for accessibility — but never documents how a
custom edit cell reports its value *back*, deferring vaguely to the standard
`draft-values`/`onsave` path.

`data-inputable="true"` **is** the mechanism: the inline-edit machinery reads the
committed value off the element carrying it. Verified in Flow debug 2026-08-25 —
both single-select (`lightning-combobox`) and multi-select
(`lightning-checkbox-group`) commit through it, including the array-to-`;`-string
conversion in `normalizeDraft`.

So the attribute is load-bearing, not decorative. Removing it from either edit
template breaks committing, and the failure would look like "the edit silently
does nothing" rather than an error.

Still unused: `recordTypeId` and `showAllPicklistValues`. Both are accepted
properties that nothing reads, so a picklist restricted by record type currently
offers values the user may not be allowed to pick — see §2.5.

**Stage C — editable lookups, built 2026-08-25, not yet browser-tested.** A third
custom type, `fgridLookup`, with `lightning-record-picker` as its editor: it
searches one object and yields a recordId, which is exactly what the field stores,
so the draft needs no conversion.

Display follows the standard datatable's two **Display Options**, per column, both
defaulting on:

- **Show record name** — display `Account.Name` instead of the raw Id. Read
  straight off the record, so it depends on the Flow having queried the
  relationship; falls back to the Id rather than an empty cell when it hasn't.
- **Link to record** — make the text a link. The platform's own pattern settles the
  click question: the text navigates, the datatable's edit pencil edits.

Both live in the per-row **Advanced** block of the Studio's column table, shown
only on lookup rows. They are stored inverted — `false` persists, `true` clears the
key — so the saved config carries only explicit opt-outs.

**Polymorphic lookups are refused.** `OwnerId`, `WhoId`, `WhatId` and friends return
several targets from `getReferenceTo()`, and a record picker searches one object.
Apex reports `isPolymorphic` and withholds `referenceTo`; `buildColumns` then forces
the column read-only *even if the column config asked for editing*, and the editor
explains why instead of appearing to ignore the setting.

**Discovery worth remembering:** Apex's `NON_EDITABLE_TYPES` only sets the DEFAULT.
`buildColumns` resolves editability as `attributes.edit ?? (isEditable && defaultEditable)`,
so an explicit `edit` in a column's config overrides it. That is how multi-select
picklists worked before Stage B existed — and it meant a lookup could already be
forced into a free-text box for an 18-character Id. MULTIPICKLIST and REFERENCE have
both been removed from that set now that real editors exist.

**Search, sort and filter follow the displayed name**, not the stored Id. Columns
can carry `fgridTextField` naming the row field that holds the text on screen;
`searchablePaths`, `handleSort` and `filterInputs` all prefer it. This generalises
what `fgridLinkFor` already did for a linked Name column, whose own fieldName holds
a generated URL.

One subtlety in `filterInputs`: the column config is keyed by the real field path
while matching runs against the display field, so it now tracks `configKey` and
`path` separately. Collapsing them back into one value would silently disable
filtering on every lookup column.

This did NOT need the broader label rework. A lookup's display text is already
materialised per row, so pointing at it was a three-line change. Picklists are
different — they display the stored value, so display and search already agree, and
nothing needs doing there.

### 2.2a `fgrid_flowGrid` test coverage — CLOSED 2026-08-27

This section used to say the runtime grid had no Jest tests at all, and that every
runtime behaviour rested on browser testing. That is no longer true: it now carries the
largest suite in the project, covering draft handling and the columnKey translation,
selection across pages and its cap, sorting and blanks-first, auto-save and reverting an
edit, the change signature, wrapped lines, the picklist fan-out, and validation.

The §2.6 signature path called out here as the riskiest uncovered code is covered, and
was narrowed to the columns in use while it was.

### 2.2 Apex test coverage — CLEARED 2026-08-27

| Class | Was | Now |
| --- | --- | --- |
| `FlowGridColumnService` | 94% | 88% |
| `FlowGridController` | 23% | **95%** |
| `FlowGridFlowService` | 0% | **93%** |
| `FlowGridPreviewService` | 0% | **89%** |
| `FlowGridRecordService` | 0% | **100%** |

59 Apex tests, 100% pass. Every class is at or above the org's 80% floor, so this no
longer blocks packaging. Three new test classes:
`FlowGridFlowServiceTest`, `FlowGridPreviewServiceTest`, `FlowGridRecordServiceTest`.

**`FlowGridFlowService` was the awkward one, as predicted.** Its inputs are metadata,
not data — a test cannot insert a flow. Resolved by splitting the problem:
`resolveLaunchMode` carries the branching that actually matters (which flows Flow Grid
can launch), so it was made `@TestVisible` and is exercised directly and
deterministically across all four process/trigger combinations. The query methods are
called for real and asserted on their contract, then skipped when the org has no
suitable flow — the pattern `FlowGridColumnServiceTest` already used for FLS.

One trap worth recording: the first version of the variables test picked the first
active flow it found, which declared no variables, so the mapping loop never ran and
the test passed while covering nothing. It now searches for a flow that actually
declares variables. **A test that passes is not evidence that it tested anything.**

#### Unreachable code was removed rather than tolerated — 2026-08-27

The first pass left ten uncovered `catch` blocks in the controller and called them
"unreachable by design". Leaving unreachable code is not a design; it also contradicts
the standing rule against error handling for impossible scenarios. So each one was
probed with a throwaway test class to establish reachability with evidence, then either
deleted or covered.

**Probe results, all measured rather than reasoned:**

| Path | Finding | Action |
| --- | --- | --- |
| `getGridMetadata` | `FlowGridColumnService` has no `throw` and no `catch`. A trailing dot, leading dot, doubled dot, four-level path, unknown relationship and dotted object name were all probed: every one returned normally. | catch DELETED |
| `getPreviewRecords` | The service catches around its own query and returns empty. Nothing can escape. | catch DELETED |
| `getFlows` | Throws `System.QueryException` for a minimum-access user. | kept, now COVERED |
| `getFlowVariables` | Same — `System.QueryException`. | kept, now COVERED |
| `getRecordsByIds` | Reachable by design since `fetchRecords` stopped swallowing. | kept, uncovered |
| `runFlow` | Reachable — an unknown flow cannot start. | already covered |

Result: `FlowGridController` 80% -> **95%**, with only lines 180-181 uncovered, and
those are the one catch that has to exist — `fetchRecords` deliberately propagates so
the grid does not mistake a query failure for a deletion. Not deterministically
testable, and correct to keep.

**`FlowGridFlowService` 185, 189-191, 194** stay uncovered: `interview.start()` and the
output-reading loop need an active AUTOLAUNCHED flow to invoke, and the org's
row-action flow is a screen flow, which `Flow.Interview` cannot run. Shipping a
test-only flow to reach five lines is the wrong trade. **The headless row-action path
therefore has no automated coverage at all** — see §1.4, still unchecked in the browser.

**`FlowGridPreviewService` 62, 65** stay too: that swallow is the correct one. A
preview is a convenience, an empty result unambiguously means "fall back to fabricated
rows", and the consequence is cosmetic. It is also precisely why the controller's
wrapper around it was dead.

Org-wide coverage reads 19%, which is unrelated: this dev org holds the vendored kit
and other unofficialSF classes. Per-class is what packaging enforces.

### 2.3 Variable mapping is text, by choice

Variable names are typed rather than picked. Discovery-backed dropdowns were built
and then cut: they read well, but the scaffolding around the mechanism — refresh
button, version-mismatch warnings, stale-mapping flags — outgrew the task, which
is only ever "name two variables".

Discovery still runs at runtime to drop names the flow does not declare, because
the mapping properties carry platform defaults that cannot be removed. See §4.

If this ever wants to become the Screen Action-style list — enumerate the flow's
inputs, toggle each, Missing badges — that needs discovery back in the editor.
`FlowGridController.getFlowVariables` is still there and tested by hand.

### 2.3b A row action that saves its own changes — added 2026-08-27

**The problem, found in the browser.** A headless row action pointed at a flow that
performs its own DML still reported the change through `outputEditedRecords`, so the
calling flow would have saved it a second time. Whether a row-action change is pending
depends entirely on what the launched flow did, and only its author knows.

**The decision: an admin property that gates a verification, not a suppression.**
`rowActionFlowSavesChanges` ("The launched flow saves its own changes") is off by
default, so nothing changed for existing configurations. When it is on, the grid does
NOT simply discard the change — it compares each changed field against the record as
re-read from the database (a query `reconcileRow` already performs) and moves only the
fields that genuinely match. A flow that saves two fields and returns three reports
exactly the one that is still unsaved.

Boolean note: this one defaults OFF, so it needs no negative label or inversion — the
§4 trap only bites a Boolean that must default ON.

**Two overlays now, and the distinction matters.** `_editsByKey` is what the calling
flow should save; `_savedByKey` is what the user sees. A change confirmed present in
the database moves to the second, because the cell must still show it — the collection
the grid was handed is stale by then. `allKnownRecords` applies saved first and pending
second, so a later inline edit of the same field wins. Both are cleared when the source
collection is recalculated (the §2.6 rule).

**Test note worth keeping.** The first version of these tests left the
`getRecordsByIds` mock returning undefined, which the grid correctly read as "the
record was deleted". They passed while asserting nothing about the feature. What the
database returns IS the test here. Second time today that a green test proved nothing —
see also §2.2 on the flow-variables loop.

### 2.3a Actioned Record means CLICKED — decided 2026-08-27

`outputActionedRecord` is a SINGLE record ({T}), not a collection. The collection and
`markActionedRows` both went in `5b92d6a5`; if Flow Builder still offers a collection,
that is a stale component definition in the flow, not the current metadata.

It now publishes on **click**, before either row-action branch, and reports the row
the user acted on regardless of what the action then did: a cancelled flow, a flow
that changed nothing, and a removal refused by the cap all still report. Previously it
waited for an outcome, which made it a second, weaker "edited" — and left the
genuinely useful case (the user clicked, then backed out) reporting nothing at all.
**Reaffirmed by Chris 2026-12-26:** asked whether opening an action and
changing nothing should still count, and chose to keep it. "Did anything
change" is Edited Records / Edited Count.

The distinction that matters: **Edited Records is what changed. Actioned Record is
what the user clicked.** They answer different questions and neither substitutes for
the other.

**A collection was added alongside it, 2026-08-27.** `outputActionedRecordIds`
(`String[]`) accumulates the key of every actioned row, in click order, with repeats
collapsed — it records WHICH rows were actioned, not how many clicks. The single
`outputActionedRecord` was deliberately kept: it holds only the most recent click,
which is what makes it useful for reacting to on the same screen and useless for
reporting afterwards. Two questions, two outputs, neither replacing the other.

### 2.3c Row actions on a user-defined object — 2026-09-19

Background reading for the whole user-defined mode, added 2026-09-26: the
baseline author's [article](https://ericsplayground.wordpress.com/how-to-use-an-apex-defined-object-with-my-datatable-flow-component/)
and [sample repo](https://github.com/ericrsmith35/Apex-Defined-Example). It is
the clearest statement of what the mode is for, and see 2.5 for why it closes
the Apex-defined work item rather than opening it.


Row actions work in this mode. Two things behave differently, both correctly, and
both worth knowing before someone reports them as bugs.

**The record variable is shaped from the flow's own declaration.** A user-defined
row is not an SObject, and Record Input Variable is a free-text box, so an admin
here has no choice but to name a Text variable — which was then handed over as
`type: "SObject"` and mismatched. `recordInput` now reads `dataType` off the
flow's variable list and sends JSON to a Text variable, the record to an SObject
variable. This corrected the SObject mode too, where naming a Text variable was
silently broken the same way. Before the variable list arrives there is nothing
to ask, so it falls back to the source mode — the same "trust the configuration"
stance `acceptsInput` takes.

`readReturnedRecord` closes the return leg: a flow handing the row back through a
Text variable returns a JSON string, which previously matched no branch and was
silently dropped despite the help text promising otherwise. A malformed string
falls through to the field-level outputs rather than losing the result.

**Deliberately unchanged:**

- `outputActionedRecord` (typed) stays null — there is no SObject to publish.
  `Actioned Record (JSON)` carries it. Same for selected, edited, removed and
  remaining.
- `recordStillExists` and `reconcileRow` both return early, so there is no
  staleness detection and no post-action database refresh. Correct: there is no
  record to re-read. A flow that wants the row updated must return it.

### 2.3d Conditional cell formatting — DESIGNED 2026-09-19, BUILT SINCE (`fgrid_formatRules`; this section is the design record)

Declarative per-column formatting rules: when a condition matches, colour the
cell and optionally add an icon. Replaces the Cell Attributes JSON box, which is
the thing an admin currently cannot use.

Everything below was measured with `repro/datatable-cell-colour/`, over two
rounds and six surfaces. **Read that README before touching this** — nearly
every assumption we started with turned out to be wrong.

#### Why the current mechanism does not work

To colour a cell today an admin types `{"class": {"fieldName": "Helper__c"}}`
into Cell Attributes. That needs four undocumented things known at once, and
then still fails: `buildRows` copies only the key, `Id` and the DISPLAYED column
paths into a row, so the helper field is not there unless it is itself a visible
column. The datatable cannot hide a column. So the escape hatch is a dead end
for the use case it exists for.

#### What we measured

1. **Component CSS cannot reach inside `lightning-datatable`. A static resource
   loaded with `loadStyle` can** — verified on a record page AND in an LWR site.
   Round 1 concluded the opposite and was wrong: it tested component CSS. The
   component we replace ships exactly such a stylesheet, headed "style sheet to
   bypass shadow dom", and uses it for datatable hover rules.
2. **`slds-theme_*` is unusable.** It is an SLDS 1 construct and rendered five
   different ways across Flow debug, SLDS 1, SLDS 2 light, SLDS 2 dark and LWR —
   `slds-theme_warning` loses its background entirely under SLDS 2 light,
   `slds-theme_inverse` inverts in dark mode, `slds-theme_info` is invisible in
   LWR. It also bundles a text colour that cannot be separated from the
   background.
3. **It breaks on hover, and that was the real bug.** The theme class sets a
   background and a text colour; the datatable's row hover repaints the
   background and the white text survives on top of it. Captured on
   `slds-theme_inverse`: white on light grey, value gone. Rows given a hover
   rule held; rows without one broke. Nothing to do with branding sets.
4. **SLDS 2 global styling hooks are the answer.** They come in guaranteed pairs
   — `--slds-g-color-<x>-container-1` for the background and
   `--slds-g-color-on-<x>-1` documented as the text colour for it — each with
   its own light and dark value. That is the contrast guarantee `slds-theme_*`
   never had. They also restore blue, which the theme set could not reach.
5. **The icon follows the cell's text colour.** `cellAttributes` has no
   `iconColor` (confirmed against the component reference), and
   `--slds-c-icon-color-foreground` set on our host did not reach the
   datatable's icons. So there is no separate icon colour control, and none
   would make sense.
6. **Type formatting survives.** Currency stayed `$25,000.00`, right-aligned,
   under every class.

#### The design

Flow Grid ships its own classes in a static resource, coloured from SLDS 2 hooks
with SLDS 1 fallbacks, each with a matching hover rule, every selector scoped
under `c-fgrid_flow-grid`:

```css
c-fgrid_flow-grid .fgridFormat_error,
c-fgrid_flow-grid .slds-table tbody tr:hover > td .fgridFormat_error {
    background-color: var(--slds-g-color-error-container-1, #fddde3);
    color: var(--slds-g-color-on-error-1, #b60554);
}
```

Palette: Error, Warning, Success, Accent (blue), Neutral. **Do not use
`--slds-g-color-disabled-container-1` for the neutral** — it is near-illegible
grey-on-grey in LWR, correctly, because those tokens are for disabled UI that is
meant to recede. Try `--slds-g-color-surface-container-2` with
`--slds-g-color-on-surface-1`.

Controls are named semantically — **Success, never Green**. A control labelled
Green renders teal under SLDS 2 dark and pale mint under SLDS 2 light. For the
same reason Grid Studio's preview must render live rather than draw a fixed
swatch: a static swatch would be wrong on four surfaces out of five.

Rule grammar mirrors Salesforce's own conditional formatting, so it is familiar
and so importing rulesets stays mechanical if that ever becomes worthwhile:
ordered rules, first match wins, each with conditions of field + operator +
value and an All / Any / Custom / Always selector matching `booleanFilter`.
Conditions may test **any column, not only the one being formatted** — that is
what native does, confirmed from its editor.

#### Build order — none of it started

1. **The static resource.** Five semantic classes plus text-only variants, each
   with its hover rule.
2. **The rule model** on `columnConfig`. Reuse `FILTER_OPERATOR` and
   `operatorsFor` — the filter row already has the whole operator vocabulary,
   tested.
3. **Evaluation** in `buildRows`, writing a synthetic `<field>__fgridFormat`
   value per row; `buildColumns` points `cellAttributes.class` at it. Includes
   extending the paths list so a rule can test a column that is not displayed.
4. **The editor** — per-column Formatting Rules in Grid Studio, live preview.

1–3 are the engine and are Jest-testable. 4 needs a deploy to judge.

#### Hover — DECIDED by Chris 2026-09-26: revert the text, keep the highlight

> **REVERSED by Chris 2026-12-23 -- CONFIRMED BY CHRIS IN THE ORG.** Hover
> (and focus) now keep a filled cell's color and shade it: each
> `fgridColor_N` slot republishes its pair as `--fgrid-cell-bg` /
> `--fgrid-cell-on`, and the one hover rule re-applies them with a 6%
> dark layer on top, `!important` against the platform's scoped hover
> rule. Still one rule for every color, so the per-variant cost that
> ruled this out in September no longer applies. What follows is the
> history.

A formatted cell loses its colour under the cursor. Cause, measured and then
confirmed independently in a competitor's component: `cellAttributes.class`
lands on the `td`, and the row-hover rule `tr:hover > td` outranks a single
class, so the platform repaints the background to
`$color-background-row-hover` (`#f3f3f3`, `--lwc-colorBackgroundRowHover`)
while the class's text colour survives on top. White on `#f3f3f3`.

Two fixes were on the table. Re-asserting background and text at higher
specificity keeps the cell's colour under the cursor — proven on the probe, but
a rule per variant. **Chris chose the other: let the hover background win and
revert only the text to the default.** A hovered formatted cell then looks like
any hovered cell, which makes the active row clearer, and the contrast problem
cannot occur because no coloured text survives onto the hover background.

I raised that this removes the visual signal at the moment the user points at
the row; Chris's judgement is that the clearer row highlight is worth more.
Proceeding on that.

It is also the simpler build. Every formatted cell carries a shared
`fgridFormat` marker alongside its variant class, so the whole feature needs
ONE hover rule rather than one per colour — nothing to enumerate, nothing to
update when a variant is added, and no dependence on which colours happen to be
light or dark:

```css
c-fgrid_flow-grid .slds-table tbody tr:hover > td .fgridFormat {
    color: var(--slds-g-color-on-surface-2, #2e2e2e);
}
```

The `var()` is load-bearing: in dark mode the hover background is dark, so the
"default" text colour has to come from the hook rather than a literal.

**Not taken, but worth knowing.** A badge or pill — colour on an element INSIDE
the cell — is immune to this by construction, because hover repaints the `td`
and never touches a nested span. That is why Avonni's badge style keeps its
colour while its cell style does not. If a Badge display option is ever wanted
alongside Fill, it needs no hover handling at all.

#### Reverses the `loadStyle` rejection — approved by Chris 2026-09-26

§1.4's toast work records `loadStyle` as rejected: "a distributed package should
not restyle a customer's whole site." That was about an `!important` rule
fighting platform chrome. Here every selector is scoped under our own tag, so
nothing outside the component can be affected. The objection stands for the
toast case and does not apply to this one.

Raised with Chris as a flagged reversal rather than assumed, and approved. The
earlier entry stands for what it covers; shipping a static resource for scoped
cell styling is now a sanctioned exception, not an inference drawn here.

### 2.3f Gauges are percent-only — DECIDED by Chris 2026-09-26

Progress Bar, and Ring and Circle when they are built, are offered on PERCENT
fields and nowhere else.

A "Value at 100%" input was built first, mirroring Avonni's Total, so a field on
any other scale could drive a gauge -- SLDS progress components are hard-wired
0-100. It was removed deliberately. A gauge means a percentage; if the value is
not already one, the column is the wrong tool.

What that rules out: a Number field holding 0-5 or 0-5000 cannot show a bar. The
workaround is a formula field returning a percent, which is clearer anyway,
since the alternative was an admin maintaining a Total that has to stay in step
with the data.

The value is therefore taken as-is and only clamped to 0-100. Note this is NOT
the same as the datatable's own `percent` type, which wants a fraction. (Since
2026-12-26 a Percent column does not use that type either; see §1.6.) A
Salesforce Percent field stores 25 for 25%, which is already what a gauge wants.
There is a test saying so.

> **Design mockups deleted 2026-09-27.** Everything that was in `flowgrid/design/`
> (the column-attributes, pagination, progress and Studio layout mockups) was
> removed. References to those files below are historical; the files are in git
> history at `eba68e8f`. `left-column.html` was never committed and is gone.

### 2.3p Export — BUILT AND DEPLOYED 2026-12-28, CONFIRMED BY CHRIS IN THE ORG 2026-12-28

A Header Action type, Export, that saves the grid as CSV or Excel in the browser. No Apex.
`c/fgrid_export` builds the files; Excel uses `write-excel-file` 4.1.24 (MIT) from the static
resource `fgridWriteExcelFile`, loaded on the first Excel export.

- **Export opens a window** (`c/fgrid_exportModal`): Selected or All records with counts, the
  format when the admin allows both, and the file name. Selected includes ticked rows a search,
  filter or page hides; All is every row left after search and filters. Unsaved edits are not
  included.
- **Columns:** the ones showing, less images and row actions.
- **CSV** holds records only. **Excel** keeps group headers, subtotals and the grand total, with
  collapsible groups. A total's prefix ("Avg") is in the number format, so the cell stays a number.
- **Both formats download as `application/octet-stream`.** Lightning Web Security rejects
  `createObjectURL` for the xlsx and `text/csv` types. Proven in the org with a test component.
- **CSV text that could run as a formula gets a leading `'`.** Phone numbers and numbers don't.

- **Known limit:** a phone number such as `+1-555-010-1000` in a double-clicked CSV can show as a
  sum in Excel. Excel files are exact.

#### Org checks

- [x] Both files download, and open with no warning
- [x] The Excel file matches a grouped grid: headers, subtotals, grand total, and groups collapse
- [x] Currency, percent, date, date/time and checkbox columns read correctly in both files
- [x] The window's counts match the grid, and Selected and All each export the right rows
- [x] File Format set to Both offers Excel and CSV in the window; one format asks nothing
- [x] The file name can be changed, and the extension follows the format
- [x] Export works from More Actions
- [x] With no matching records the button is disabled and says why
- [x] With the grid in a flow inside the row action window, the export window opens on top, Escape
      closes only it, and the file downloads (checked in a browser 2026-12-28)
- [ ] The same from a quick action on a record page, and in an Experience Cloud site

### 2.3o Group By and Totals — BUILT AND DEPLOYED 2026-12-28, CONFIRMED BY CHRIS IN THE ORG 2026-12-28

Avonni item 9. Spec and plan: `docs/superpowers/specs/2026-12-27-group-by-totals-design.md`
and `docs/superpowers/plans/2026-12-27-group-by-totals.md` (both uncommitted, as docs/ is).
Jest: 965 passing across 29 suites. Apex: `FlowGridControllerTest` passes, FlowGridController at 91%.

#### What it does

- **Group By** (Studio, Grouping and Totals section): one picklist, text, lookup,
  checkbox, date or date/time column, hidden or not. Groups are collapsible
  header rows labelled "Value (count)", expanded unless **Start Groups
  Collapsed** is on. A grand-total row, "Grand Total (count)", ends every page,
  so it is always at the bottom of what the user sees (as Avonni's table does);
  it totals every matched record. **Show Grand Total** turns it off (on by
  default: unset reads as on, since LWC Booleans must default to false).
- **Group order:**
  - picklist: picklist order, then values outside the picklist A to Z, then blanks ("-");
  - text: A to Z, ignoring case;
  - lookups: grouped by Id, labelled by name;
  - checkbox: True first;
  - dates: oldest first.
- **Group Dates By:** the report builder's nine options, Day by default. Fiscal
  Quarter and Fiscal Year use the org's standard fiscal year
  (`FlowGridController.getFiscalYearInfo`); they're hidden when the org uses
  custom fiscal years. A saved fiscal choice the org can't support groups by Day.
- **Total** (Studio column panel, currency, number and percent columns): Sum,
  Average, Count, Min or Max, shown on each header row and the grand total with
  the prefix Sum / Avg / Count / Min / Max. Blanks are ignored; a group whose values are all blank totals zero, as a report shows $0 (Chris, 2026-12-28). A total covers
  all of the group's matched rows, even when the group is collapsed or runs
  across pages.
- **Paging:** Records Per Page counts records. Header rows ride on top, a
  continued group repeats its header, and a collapsed group's records take no
  slots. Scroll mode loads by record count too.
- **Selection and editing:** header and total rows have no checkbox, can't be
  selected or edited, and show no row actions. The checkbox is hidden and the
  gray band drawn across the row-number and checkbox cells by the static
  resource, keyed on the row's `data-row-key-value`. Select All leaves out collapsed
  groups' records. An edit regroups only once it's saved.
- **Known limits (accepted):** header rows take row numbers. The label and
  chevron sit in a leading group column. Only one level of grouping.

#### Rulings made while building

- Week labels: weeks start Sunday, and week 1 is the week holding Jan 1, so Dec 27 2026 is "Week 1 2027".
- Lookup groups with the same name keep first-seen order between themselves.
- `withGrouping` is its own step on the final column list, run by both the runtime and the Studio.
- Cell classes are per column (`fgridCellClass__{columnKey}`); a fixed column color moves to `fgridDataClass`.
- Totals render through typeAttributes field references; the chevron is a child component, `fgrid_groupToggleCell`.
- Final review fixes: decimal edits on totalled columns, number filters on totalled columns, selector-safe group row keys, the Studio drop position when grouped, Start Groups Collapsed after a search, and a toggled group staying on screen across pages.
- With every group collapsed, the header and footer show the matched count ("50 items", "1–50 of 50"), not "No rows" (Chris, 2026-12-28).
- A resized group column keeps its width. Grouping by number or currency values is out for now (Chris, 2026-12-28).
- The chevron's focus ring has room to draw, and the cell's own focus box gives way while the chevron has focus.
- "N items" in the header counts records, not header or total rows (found in the org).
- Grouping and Totals appears in the Studio only, not the side panel, which has no describe to list columns by type.
- The Studio preview draws groups and totals; its chevrons don't respond, like its row action.
- `getFiscalYearInfo`'s QueryException fallback has no Apex test.

#### Org checks

Chris confirmed Group By in the org on 2026-12-28. The list below is what was set out to check; individual items were not reported one by one.

Test flow: FlowGrid_Smoke_Test v4 (Group By = Industry, Percent Test total = Average).
Open it as `/flow/FlowGrid_Smoke_Test/301Ws00006G8niQIAR`; the plain URL runs Active v1.

- [ ] Picklist, text, lookup, checkbox and date grouping
- [ ] Each Group Dates By option, labels checked against a report grouped on the same field (week numbering especially)
- [ ] Fiscal Quarter and Fiscal Year
- [ ] Collapse and expand
- [ ] Start Groups Collapsed
- [ ] Sum, Average, Count, Min and Max, on header rows and the grand total
- [ ] Paginate and Scroll
- [ ] Selecting and editing in a grouped grid, including Enter on a header cell
- [ ] No row actions on header rows
- [ ] Studio: the Grouping and Totals controls, the Total control, and the grouped preview
- [ ] Show Grand Total off removes the row; the grand total ends every page
- [ ] The chevron can be reached and pressed from the keyboard
- [ ] An ungrouped grid looks and behaves as before

#### Grouping options — BUILT AND DEPLOYED 2026-12-28, CONFIRMED BY CHRIS IN THE ORG 2026-12-28

Closes the gaps against Avonni's grouping and subtotal tutorials. All of these are in the Studio's Grouping and Totals section; the runtime reads them as `@api` properties.

- **Group Order**: Ascending (default), Descending, or Custom. Descending keeps the blank group last.
- **Custom Group Order**: picklist columns only. A dual listbox, Hidden on the left and "Shown, in Order" on the right, saved as a JSON array. Unset shows every value, in picklist order.
- **Label for Ungrouped Records**: the header of the group of records with no value; "-" when unset. Offered only while Show Ungrouped Records is on.
- **Show Ungrouped Records**: on by default; off leaves those records out, as a filter would. Was Hide Blank Group (Chris, 2026-12-28).
- **Show Group Counts**: on by default; off drops "(N)" from the headers.
- **Allow Collapsing**: on by default; off removes the chevron, draws every group expanded, and hides Start Groups Collapsed.
- **Show Groups With No Records**: picklist columns only; a header for every picklist value, even ones with no records.
- **Link Lookup Headers**: lookup columns only; the header label links to the record, opening per Open Links in the Same Tab. The Studio preview never links.
- **Treat Blanks as Zero** (column panel, under Total): shown for Average and Count; counts records with no value as zero in that column's total.

Rulings:
- Custom with no saved list, or a malformed one, reads as Ascending, so the groups never all disappear.
- A hidden value (Custom) and a hidden blank group work as filters: their records leave the totals, the grand total and the counts, including the all-collapsed count.
- An empty group has no records to total; its totals read 0. It has no chevron, since there is nothing to collapse; its label still lines up with the others.
- Follow-up fixes, CONFIRMED BY CHRIS IN THE ORG 2026-12-28: Group Order reads Ascending in the Studio when Custom was saved on a picklist and Group By moved to another column type; the page bar goes when Show Ungrouped Records is off and hides every matched record; no chevron on empty groups; Treat Blanks as Zero is dropped when the Total stops being Average or Count.
- A Custom list naming none of the current picklist's values (saved for another Group By column) reads as no list (final review fix).
- A lookup's blank group header is never linked (final review fix).
- Custom Group Order needs at least one shown value: moving every value to Hidden shows "Show at least one value." and saves nothing (Chris, 2026-12-28).
- With Show Groups With No Records on, a search that matches nothing, or an empty collection, shows the empty-state message, not empty headers (Chris, 2026-12-28).

Jest: 1020 passing.

Chris confirmed the grouping options in the org on 2026-12-28. The list below is what was set out to check; individual items were not reported one by one.

Org checks (FlowGrid_Smoke_Test v4, `/flow/FlowGrid_Smoke_Test/301Ws00006GCVVBIA5`):
- [ ] Descending
- [ ] Custom order, and hiding a value
- [ ] Label for Ungrouped Records, and Show Ungrouped Records off
- [ ] Show Group Counts off
- [ ] Allow Collapsing off
- [ ] Show Groups With No Records
- [ ] Link Lookup Headers, opening per Open Links in the Same Tab
- [ ] Treat Blanks as Zero
- [ ] A lookup's blank group header is not a link
- [ ] Custom saved on one picklist, then Group By moved to another: groups show A to Z
- [ ] Moving every Custom value to Hidden shows the required error
- [ ] Show Groups With No Records with a search that matches nothing shows "No records match"

### 2.3n Image columns, and a Studio preview that sorts and searches — BUILT AND DEPLOYED 2026-11-11

Built in a session that was deployed but never committed or written up;
recorded 2026-12-23.

#### Image column type — CONFIRMED BY CHRIS IN THE ORG 2026-12-23

- **Image** (`fgridImage`) is in the Type list for URL and String fields. It is
  read-only and draws a thumbnail (`fgrid_imageCell`) that opens a larger
  preview in a modal (`fgrid_imagePreview`).
- **An `IMAGE()` formula becomes Image on its own** unless the admin chose a
  type. As text it would print raw `<img>` markup. Apex sends `isHtmlFormula`
  (calculated + HTML-formatted) in the describe.
- **A URL field still defaults to URL** (a link); Image has to be chosen.
  Kept on purpose: most URL fields point at web pages.
- **Image Size**: Small 32px / Medium 64px (default) / Large 120px. This is
  the most height a picture gets: a smaller image keeps its own size, width
  follows its shape, and it never grows past the column (`max-width: 100%`).
- `imageOf` in `fgrid_gridModel` pulls `src` and `alt` out of an `<img>` tag,
  trims the `src=" "` a blank formula returns, and keeps only `http(s)://`
  and paths on the org. `javascript:` and `data:` are dropped. Search,
  filters and sort read the address (`<field>__fgridImageUrl`).
- A picture that fails to load shows an image icon and "Image unavailable",
  not the browser's broken-image icon.
- **Confirmed in the org:** an `IMAGE()` formula on a static resource and on
  picsum.photos both draw at Medium; a missing resource shows Image
  unavailable; both thumbnails open the modal; a URL column's link opens the
  image; setting Type to Image on the URL field draws the picture instead of
  the link. Chris: "image functionality all appears to be right."
- Not addressed: the sort arrow still shows, sorting by address; the URL
  cell's link text breaks mid-word (standard url cell, not ours).

Test setup in `screen-flow/flow-grid/test/force-app/`, which is outside every
package directory, so deploy it with `--source-dir`. It holds three Account
fields (`Image_URL__c` URL, `Image_Formula__c` = `IMAGE(Image_URL__c, Name)`,
`Picsum_Image__c`), `FGridTest_ImageFields_Write`, CSP trusted sites for
picsum.photos and its Fastly host, and three SVG static resources (Square,
Wide 480×120, Tall).

#### Preview sorts as the Flow does — GET RECORDS SORT CONFIRMED BY CHRIS 2026-12-23

**Seen in the org 2026-12-23:** a Get Records sorted by CreatedDate ascending
shows "sorted by CreatedDate (ascending), from Get Accounts" in the banner, so
the builderContext guess holds for Get Records. The row order proves nothing:
all six sample Accounts share one CreatedDate. Chris could not pick another
Sort By field in that Get Records; that limit is Flow Builder's own panel, not
ours. A Collection Sort was confirmed 2026-12-26 (see below). **A sort that
visibly reorders the sample: CONFIRMED BY CHRIS 2026-12-26** ("sorting works
in the studio").

**No banner over real records -- DECIDED by Chris 2026-12-23, DEPLOYED, NOT
YET SEEN IN THE ORG.** Setting Records to a Collection Filter's output kept
"sorted by CreatedDate (ascending), from Get Accounts", which is correct (a
filter keeps order), but the banner's "real records from this object" also
suggested the Flow's filters were applied, and they never are. Its real-record
and loading messages told the admin little, so it now appears only over
fabricated rows (no object yet, or no records found), where made-up values
would otherwise pass for data. The sort is still applied, just not described.
Preview Size now sits right on its own (`margin-left: auto`). This supersedes
the same day's decision to show the sort field's API name in the banner.

- `sourceSortOrder` in `fgrid_recordSource` follows the same chain as
  `retrievedFields`. The sorting element closest to the grid decides: a
  Collection Sort beats the Get Records before it, and a Collection Filter
  passes the order through.
- **A Collection Sort is not a resource -- FIXED, CONFIRMED BY CHRIS
  2026-12-26.** Chris set Records to the smoke flow's Sort Accounts and Flow
  refused to activate: "The input parameter "Records" can accept multiple
  values, so the assigned value must be a flow variable with the
  isCollection property set to true" and "The type ... doesn't match". The
  retrieved metadata shows why: a Sort has no output variable, only
  `collectionReference` (Get_Accounts), which it re-orders in place. The kit
  picker offered it anyway (`collectFlowResources` treated Filter and Sort
  alike); it now offers only Filters (fork patch, see the kit's VENDOR.md).
  `sourceSortOrder` used to read a Sort only when the grid pointed at it,
  which Flow forbids; it now applies a Sort whose `collectionReference` is a
  collection on the chain, so Records = Get Accounts with Sort Accounts
  sorting it previews in the Sort's order. Not done: the Sort's `limit` (3
  in the smoke flow), so the preview still shows more rows than the runtime
  would; and where in the flow the Sort runs is not checked. To check: in
  the smoke flow, set Records back to Get Accounts; Sort Accounts should be
  gone from the picker, and the Studio preview should sort by Industry.
- The Studio sends it as `Name DESC NULLS LAST` to `getPreviewRecords`.
  `FlowGridPreviewService.orderByClause` rebuilds each entry from describe's
  own field name (readable, sortable, direct fields only) and exact keywords,
  dropping anything else. The sort is part of the preview signature, so
  changing it in the Flow reloads the sample.
- The banner said the order until 2026-12-23; see below.
- **Unmeasured:** how Flow Builder puts `sortField`/`sortOrder` and
  `sortOptions` into `builderContext` is a guess. Check in the org that a
  Get Records sort and a Collection Sort both show in the banner and reorder
  the sample.

**The first sample had no sort -- FIXED, CONFIRMED BY CHRIS IN THE ORG
2026-12-23.** Chris: setting any column's color changed the preview's rows. An
Apex debug log showed the sample query on opening the Studio ran with no
ORDER BY, and the one after the color change with the Flow's sort
(`CreatedDate DESC` by then). `open()` assigns `values` before
`builderContext`, and the `values` setter fetched at once, before the sort
could be read. With no ORDER BY the org happened to return the oldest
records, which passed for an ascending sort, so the 2026-12-23 "confirmed"
above was luck. Any later change then refetched in the real order. Now the
first fetch waits for `connectedCallback`, when every prop is set, and a
`builderContext` change refetches. The Jest suite had set builderContext
before values, the opposite of the editor; the new test uses open()'s order.

#### Preview search works — CONFIRMED BY CHRIS IN THE ORG 2026-12-23

Chris searched "E" and "e": both match once Match Case is off. With it on,
search is case-sensitive by design (see the Match Case indicator below).

The preview's search box was disabled. It now runs the runtime's own
`searchRows` over the sample rows, with Match Case and Search Whole Phrase,
before the preview filters.

#### Match Case is shown beside the search — CONFIRMED BY CHRIS IN THE ORG 2026-12-23

Chris searched "edge" in the preview and found nothing: Match Case on Filters
was on, and it makes the SEARCH case-sensitive too (as in the original
datatable, which this is carried over from). Working as designed, but nothing
on screen said so. Decided by Chris 2026-12-23: keep the setting's behavior,
and add:

- **An "Aa" indicator** beside the search box while Match Case on Filters is
  on, in the runtime grid and the Studio preview: `fgrid_matchCaseIndicator`,
  focusable, with the SLDS tooltip on hover or focus ("Search and filters are
  case-sensitive: “edge” does not find “Edge”.").
- **The same sentence under "No records match"** in the runtime grid's empty
  state. The preview had no empty state at all (a blank table), so it now
  draws "No sample records match your search or filters." over the empty
  body, keeping the headers so a filter can still be undone from them.

Rejected: placeholder text, always-visible help text. Not changed: the two
placeholders still differ ("Search records..." at runtime, "Search…" in the
preview).

**Checked in the org (confirmed):** the Aa sits beside the search, and its tooltip opens on
hover and on Tab, points at it, and is not clipped by the grid or the
Studio pane; a lowercase search shows both notes; with the setting off,
neither the Aa nor the case sentence appears.

#### Bold / ALL CAPS now drawn — BOLD CONFIRMED BY CHRIS IN THE ORG 2026-12-23

Emphasis (None / Bold / ALL CAPS / Bold and caps) was saved on rules and on a
per-column color since 2.3h and never rendered. `emphasisClassFor` in
`fgrid_formatRules` maps it to `fgridEmphasisBold` / `fgridEmphasisCaps`,
styled in the fgridFormatStyles static resource on the cell and everything in
it. A matched rule's class now carries its color AND its emphasis; a
per-column Emphasis applies with or without a color. Gauges are left alone
(no text to embolden). A rule with Emphasis but no color is still dropped by
`parseFormatRules`, as before -- the editor cannot make one: new rules start
with a color and the picker cannot clear it. A test reads the stylesheet so
the classes and the CSS cannot drift apart.

**Check in the org:** Bold and ALL CAPS on a rule, only on matching rows;
the same on Per column with no color set; on a link column and a
currency column (values in their own elements). If bold does not show, the
datatable's scoped styles are winning and the rules need `!important`.

#### Color picker with no color showed a blue swatch — FIXED, CONFIRMED BY CHRIS IN THE ORG 2026-12-23

Chris: in Per column with nothing picked, the swatch was blue, the field
read `#FFFFFF`, and the cell was uncolored -- three answers. The swatch was
`FALLBACK_COLOR` (`#5679c0`, the blueprint's start) and `#FFFFFF` was the
placeholder. Now an empty value shows a white swatch struck through
(`fgridColorPicker__swatch_none`) and the placeholder reads None. The
popover still opens on the fallback. It looked unfixed at first: the browser
kept the old picker while the grid's Bold change, from the same deploy, showed
at once. A reload fixed it. Note: Done with nothing chosen still saves the
fallback color; left as is.

**Clearing the hex reverts to None -- CONFIRMED BY CHRIS IN THE ORG
2026-12-23.** Deleting the hex used to flag "Invalid color code" and keep the old
color. Now an empty field emits `colorchange` with "", which Per column
already treats as no color. Rule pickers pass `required` (with the SLDS
asterisk): a rule without a color is dropped by `parseFormatRules`, so
clearing one would have deleted the whole rule. There an empty field says
"Choose a color. A rule needs one to show." and keeps the color.

#### Preview applies the Flow's conditions — CONFIRMED BY CHRIS IN THE ORG 2026-12-23

Chris: a Get Records limited to Percent Test "Is Null = False" still showed
Accounts with no Percent Test in the preview. The preview only ever sent the
sort. Now `sourceConditions` in `fgrid_recordSource` follows the same chain
as the sort and collects the Get Records `filters` / `filterLogic` and each
Collection Filter's `conditions` / `conditionLogic` (the left side
`currentItem_X.Field` read as `Field`). The Studio sends them as
`conditionsJson` to `getPreviewRecords`, and they are part of the preview
signature.

- Only conditions compared with a typed value are sent. One on a variable
  (`elementReference`, `{!...}`) has no value at design time. Leaving it out of
  an "and" group only widens the sample. In "or" or custom logic it could
  narrow it wrongly, so that whole group is left out. A formula Collection
  Filter is left out too. When anything was left out, a banner over the real
  records says so. With conditions and no matching records, the fabricated-rows
  banner says "No records match the Flow's conditions".
- New `FlowGridPreviewConditions` (Apex, added to `FlowGrid_Apex_Execute`)
  builds the WHERE clause. It uses describe's field names (direct, readable,
  filterable fields only), a fixed operator list (EqualTo, NotEqualTo, the four
  comparisons, StartsWith/EndsWith/Contains as LIKE on text fields with `%` and
  `_` escaped, IsNull/IsBlank as `= null` / `!= null`), values converted to the
  field's type and bound (`Database.queryWithBinds`, user mode), and custom
  logic rebuilt token by token (numbers, AND, OR, NOT, balanced parentheses).
  Apex applies the same rule: in an "and" group it drops a condition that does
  not validate; in any other group it drops the whole group.
- **Unmeasured:** the filter shapes in builderContext are read as the Flow
  metadata stores them, as the sort was. The deployed test flow's Get Accounts
  has `Percent_Test__c IsNull {booleanValue: false}`. **Check:** the preview
  shows only Accounts with a Percent Test, and setting Records to the `energy`
  Collection Filter shows only Energy Accounts.

- **"Filters are case-sensitive." shows on text filters only -- FIXED,
  CONFIRMED BY CHRIS 2026-12-26.** Chris's screenshot showed it on a date
  filter. Match Case changes only text filters (matchesTextFilter), so the
  note now hides on picklist, date, number and checkbox columns
  (`showMatchCaseNote`).

- **Open Referenced Flow -- BUILT and CONFIRMED BY CHRIS 2026-12-26.**
  Chris asked for a quick way from the row action settings to the flow
  itself, as a native screen action's menu offers. A link under the flow
  picker opens Flow Builder on the flow's latest version in a new tab
  (`/builder_platform_interaction/flowBuilder.app?flowId=<latestVersionId>`,
  relative; the version Id was already in `getFlows`). The address is Flow
  Builder's own, not a documented API; it opened the right flow.

- **A launched flow gets the row as edited -- FIXED, CONFIRMED BY CHRIS
  2026-12-26.** Chris: an Account Name change from FlowGrid_Edit_Account
  came back to the grid, but opening the action again passed the OLD name in.
  `handleRowAction` looked the row up in `sourceRecords`, the records as the
  Flow supplied them, so the launched flow never saw an edit. Worse than
  confusing: finishing without a change handed the old value back, which
  matched the baseline and silently reverted the edit. A row a flow had added
  (`_addedRecords`) was not found at all, so its action did nothing. It now
  reads `allKnownRecords`, the working copy with saved and pending edits.

- **A row action's result is not a pending edit -- DECIDED by Chris
  2026-12-26.** Asked whether a flow's changes should go through the
  Save/Cancel bar like an inline edit: no, they stay as they are, applied at
  once like a saved inline edit. Finish is the confirmation and closing the
  modal is the cancel; with Launched Flow Saves Changes the record is already
  saved, so Cancel could not undo it; a flow can change fields that are not
  columns, which the datatable's drafts cannot show; auto-save already skips
  the bar. Undo for headless results (as for Remove) was offered and not
  taken.

- **Headless row action (FlowGrid_Set_Rating) CONFIRMED BY CHRIS
  2026-12-26.** First run did nothing: Record Input Variable was blank,
  because choosing a different flow clears both variable fields
  (fgrid_flowActionConfig), so the flow got no record and its output was
  ignored. Setting `record` fixed it (Rating Cold -> Hot). **Open:** that
  failed silently, and likely with the success toast. Offered: a hint in the
  settings panel when the chosen flow has an input/output record variable of
  the grid's object, and/or a message when a flow finishes with nothing
  usable returned. Not yet decided.

- **Row action test flows, Preview Org 2026-12-26.** FlowGrid_Edit_Account
  (screen; Name and Industry, returns `record`, no DML) and
  FlowGrid_Set_Rating (autolaunched; Rating = Hot) ship in the package as
  examples. Added for the delete case, test-only in `test/`:
  FlowGrid_Delete_Account (screen; confirm, then Delete Records on `record`)
  and a throwaway Account "Flow Grid Delete Me" (001Ws00006FvUKFIA3, with a
  Website so the smoke flow's Get Accounts returns it). Recreate the Account
  after each delete test.
  **Delete CONFIRMED BY CHRIS 2026-12-26** ("testing the Delete record
  worked"); the throwaway Account is now deleted. Also seen: run on
  Burlington Textiles, the delete was refused (DELETE_FAILED, the Account
  has Cases 00001019 and 00001020; reproduced in a rolled-back transaction)
  and the grid showed the error toast and row error and kept the row, as it
  should. The toast has no reason: a screen flow's fault reaches the grid
  only as status ERROR, so the detail line exists for headless flows alone.
  A Fault path showing `{!$Flow.FaultMessage}` is the flow's job; Chris
  declined adding one to the test flow.

- **Undo for removed rows -- DECIDED and CONFIRMED BY CHRIS 2026-12-26.** Remove took a row out at once with no way back short of restarting
  the flow. Chris chose Undo over a confirmation prompt (which would cost a
  click every time, and lightning/confirm is not documented for LWR). A line
  reads "N rows removed." with Undo (the last one) and, from two rows,
  Restore All. It sits directly under the table, where the datatable's
  Cancel/Save bar appears, so everything a user might take back is in one
  place (Chris's choice over the header count or above the table; Undo cannot
  go inside that bar, which the datatable draws). Pagination moved out of the
  rows branch with it, so the line stays when every row is removed. A restored row comes back with its edits, unselected,
  and still actioned. Restoring clears the cap warning. A record a row action
  flow deleted is never offered: it is gone from Salesforce
  (`_undoableRemovedKeys` holds only the Remove action's rows).
  **Found on the way, pre-existing -- FIXED, CONFIRMED BY CHRIS 2026-12-26:** removing an edited row did not republish `outputEditedRecords`, so
  it stayed reported as edited until the next edit, though `editedRecords`
  itself leaves removed rows out. Chris then hit the unsaved half: edit a
  row, remove it, and the Save bar still held the edit for a row no longer in
  the grid. Now Remove sets a row's unsaved edit aside (`_parkedDrafts`) and
  republishes the edited output; Undo puts both back. Cancel and a
  recalculated collection discard the set-aside edits too, so Undo cannot
  bring back an edit already thrown away. A record a launched flow deleted
  has its unsaved edit dropped for good.

- **Edit pencil reads on a filled cell -- FIXED, CONFIRMED BY CHRIS
  2026-12-26.** Chris saw the datatable's blue pencil on a red "Hot" cell and
  asked whether it could invert itself. It now takes the cell's own black or
  white (`--fgrid-cell-on`, from fgrid_formatRules `textColorFor`), the same
  choice the text makes, in fgridFormatStyles.css. Text-only rules keep the
  default pencil, since their cell stays white.
- **Read-only lock reads on a filled cell -- FIXED, CONFIRMED BY CHRIS
  2026-12-26.** Next, a gray lock on purple. The lock is drawn outside the edit
  button, so the pencil rule missed it; the rule now selects the hint class
  both icons share (`.fgridFormat .slds-button__icon_hint`).
- **Checkbox conditional formatting CONFIRMED BY CHRIS 2026-12-26**
  ("checkbox coloring works"), on Checkbox Test.
- **Checkbox test field, Preview Org 2026-12-26.** Account `Checkbox_Test__c`
  (Checkbox Test, unchecked by default) with permission set
  `FGridTest_CheckboxField_Write` (read and edit), assigned to Chris; both in
  `test/`. Checked on five of the smoke flow's Accounts: Abbott, Kessler and
  Haley; Burlington Textiles; Edge Communications; Flow Grid Link Test;
  United Oil & Gas Corp. For checkbox columns, filters, rules (2.3h) and
  editing. Not yet on the smoke flow.

#### Dates filter as a list view does — DECIDED by Chris 2026-12-23, CONFIRMED BY CHRIS IN THE ORG 2026-12-26 ("date filters seem to be working")

Chris: date conditions should work the way Salesforce's own date filters do.
A list view's Date field offers just the six comparison operators, and reports
and SOQL put the relative part in the value ("Close Date equals THIS YEAR").
Of the three models offered (report-style values, a longer operator list,
typed SOQL literals), Chris chose report style, with a common subset of
values rather than all of them.

- Date operators are now equals, not equal to, less/greater (or equal), and
  is (not) blank, in both the column filter and color rules. The value is a
  date or a relative date, chosen in `c/fgrid_dateValue`: a combobox with
  "Specific date" (a date box) and Today, Yesterday, Tomorrow, Last/This/Next
  week, month, quarter and year, Last n days, Next n days and n days ago (a
  number box). The value is stored as the SOQL literal: `TODAY`,
  `LAST_N_DAYS:90`.
- `resolveDateValue` gives the days a value covers, by SOQL's definitions
  (calendar quarters; NEXT_N_DAYS starts tomorrow; N_DAYS_AGO is one day).
  The operators work on the range as SOQL does: "less than THIS MONTH" is
  before its first day, "greater than" is after its last day, "not equal" is
  outside it.
- Saved rules and filters with the old operators (is today, is this week, is
  in the last 30 days, is this year) are read as "equals" Today / This week /
  Last 30 days / This year by `normalizeFilter`. Nothing is rewritten until
  the admin edits the rule.
- **Check:** a rule "Date Test equals Last 30 days" and "less than This
  month"; the column filter with a relative value; a rule saved earlier with
  "is today" now shows "equals Today".

#### Relative dates follow SOQL — DEPLOYED 2026-12-23; the operators are superseded by the section above

Chris: a color rule "Is Today" colored every dated row. Rules carry no
`from`/`to` (the runtime filter editor resolves those when applied), and
`matchesDateFilter` treated a missing bound as "no limit". It now resolves the
range when there is none. While there, the presets now match SOQL date
literals, as Chris asked:

- "Today" is the user's day in their Salesforce time zone
  (`@salesforce/i18n/timeZone`), not the UTC date.
- "This week" starts on the locale's first day (`@salesforce/i18n/firstDayOfWeek`,
  1 = Sunday, as `lightning-calendar` reads it), not always Sunday.
- "Last 30 days" is `LAST_N_DAYS:30`: today and the 30 days before it, 31 days
  (was 30).
- A Datetime counts as the day it falls on in the user's time zone, not its UTC
  date. A Date field is compared as written.
- On an LWR site `timeZone` follows the browser, not the user's settings
  (Salesforce's own note on `@salesforce/i18n`).

### 2.3l Handoff 2026-09-27

Everything through 2.3k is committed on `feature/flow-grid` and deployed to
Preview Org. Most of it is now confirmed in the org; one item is left (below).

#### 1. Verify in the org

**Confirmed by Chris in the org, 2026-09-27:**
- All three drags (preview headers, Columns list rows, Fields tab into the
  preview or the list).
- Hidden columns: not drawn, and still searchable.
- The Fields tab and the Configure Columns picker both offer only what the
  Get Records retrieves, in Flow Builder's panel and in the Studio (the kit
  field-picker patch works).

**Number rules checked by Chris 2026-12-23:** "Annual Revenue less than
300,000,000" matched nothing until the commas were removed. The rule's value
box is text, so it stores what was typed, and `Number("300,000,000")` is NaN.
Number conditions now read thousands separators (`numberFrom`): only a
well-formed grouping such as `300,000,000` or `1,234.5`; `1.234,5` (decimal
comma) is still not read. Confirmed by Chris in the org 2026-12-23.
Then `$300,000,000` failed the same way: any currency symbol (`\p{Sc}`) and
a trailing `%` are now dropped too. **Found on the way, pre-existing:
percent rules matched almost every row.** A percent column's value becomes
a fraction for the datatable (25 -> 0.25) before rules run, so "less than
50" compared 0.75 with 50. Rules now read the stored percent. Percent
CONFIRMED BY CHRIS IN THE ORG 2026-12-23; currency symbols and names
CONFIRMED BY CHRIS 2026-12-26 (checked earlier, reported then). Kept the box as text rather
than `type="number"` so already-saved values with commas keep showing.
**All rule condition kinds confirmed:** date, checkbox and picklist by Chris 2026-12-26 (2.3h).
Formerly: rule conditions now compare by kind (2.3h). Number,
date, picklist and checkbox rules that silently never matched before should
now match. Existing flows may change behavior -- intended, but worth seeing.

#### 2. Text vs Long Text is now automatic -- BUILT, see 2.3m; check it in the org

#### 3. "Turn URLs into links" -- DECIDED by Chris 2026-12-23: opt-in, and HYPERLINK() fixed

Reviewed field type by field type 2026-12-23. Stays opt-in everywhere. The
checkbox already appears on Text, Text Area, Long Text and Rich Text (all
describe as `text`) and each honors it; its help text now says so. URL, Email
and Phone are links already, and get the checkbox when shown as Text.

**HYPERLINK() formulas were broken -- FIXED, CONFIRMED BY CHRIS IN THE ORG
2026-12-23** (Record Link, Website Link, Search URL Formula with links on, and
Website, defaults and copy/paste). Salesforce marks IMAGE() and HYPERLINK() formulas alike as HTML,
and every HTML formula became an Image column, so a link formula showed no
picture and no link. Measured with anonymous Apex: the value is
`<a href="https://www.salesforce.com" target="_blank">Label</a>`, and
`HYPERLINK("/" & Id, ...)` gives `href="/001..."`.

- `FlowGridColumnService` adds `isLinkFormula` (an HTML formula whose text
  calls `HYPERLINK(`) and reports it as `url`, so the panel says URL.
- `buildColumns` makes it a read-only standard `url` cell: label, address and
  target come from the tag (`linkOf`), filled into `__fgridLinkLabel`,
  `__fgridUrl` and `__fgridLinkTarget`. `fgridLinkFor` keeps sort, search,
  settings and refresh on the real field, as for a linked Name; search and
  sort read the label. `lightning-formatted-url` puts `https://` before any
  address without `http(s)://`, `ftp` or `/`, so `www.burlington.com` works
  and nothing else can run as a link. Choosing Text shows the raw markup.
- **Test data, Preview Org (in `test/force-app`):** Account formulas
  `Website_Link__c` = `HYPERLINK(Website, Name)`, `Record_Link__c` =
  `HYPERLINK("/" & Id, "Open " & Name, "_self")`, `Search_URL_Formula__c`
  (a text formula returning a URL), read via `FGridTest_LinkFields_Read`
  (assigned to Chris). Account **Flow Grid Link Test** (`001Ws00006FctxXIAR`)
  holds a URL in each case: Site (Text), Text Area, Long Text, Rich Text
  (author link plus a bare URL), Description and Website, plus emails and a
  bare `acme.dev` that should not link. Burlington Textiles' Website
  `www.burlington.com` covers a link with no scheme. Account has no email
  field, so email is covered only inside text.
- **Links were hyphenated when wrapped -- FIXED, CONFIRMED BY CHRIS
  2026-12-23.** The datatable sets `slds-hyphenate` on wrapped cells, so a
  Website showed `www.burling-ton.com`. `fgridFormatStyles.css` now sets
  `hyphens: manual` on links, URL and email cells inside it; they still wrap.
- **URL fields show as a record page shows them -- DECIDED by Chris
  2026-12-23, CONFIRMED BY CHRIS 2026-12-26.** The stored value is the text
  (`www.burlington.com`, not the corrected `https://www.burlington.com`), the
  link still goes to the corrected address, and it opens in a new tab unless
  Open Links in the Same Tab is on (the grid setting only Name links honored
  before; the datatable's own default was the same tab).
- **Open Links in the Same Tab covers every link the grid makes -- DECIDED
  by Chris 2026-12-23, CONFIRMED BY CHRIS 2026-12-26.** It is one grid-level
  setting (Links & Formatting), off by default, so links open a new tab. Name,
  URL and now lookup links follow it (`fgridLookup` took `_blank` hardcoded;
  it now takes a `target` type attribute). It is no longer grayed out when
  Do Not Link the Name Field is on, which made sense only while it covered the
  Name link alone; the `nameFieldNotLinked` predicate went with it.
- **...and every other link too -- DECIDED by Chris 2026-12-26 ("all links
  to behave consistently"), CONFIRMED BY CHRIS 2026-12-26** ("link settings
  all seem to work properly now"). Chris clicked a link in
  Account Description with the setting on and got a new tab: Salesforce's
  lightning-formatted-text and lightning-formatted-rich-text write
  `target="_blank"` into every link they find, with no option to change it
  (formattedText.html, utils/linkTextNodes.js in lightning-base-components).
  Now:
  - Text: `fgrid_longTextCell` draws the parts itself through the new
    `c/fgrid_links` `textParts`, using Salesforce's URL and email patterns
    copied verbatim (lightning/utils is not importable). A read-only text
    column with Turn URLs into Links on takes that cell (`fgridLongText`)
    instead of the standard `text` type. An editable text column with no
    describe (a user-defined object) still uses the standard type, so its
    links still open a new tab.
  - Rich Text: buildRows makes a copy (`__fgridRichHtml`) through
    `retargetRichText` (DOMParser): bare addresses linked when the setting is
    on, every web link's target set, and the component's own linking off.
    Its sanitizer keeps `target`.
  - HYPERLINK(): the formula's third argument is ignored; the setting decides
    (Record Link's `_self` no longer matters). `linkOf` no longer returns a
    target, and `LINK_TARGET_SUFFIX` is gone.
  - Emails get no target: they open the mail app.
  The datatable's `url` cells (Name, URL, HYPERLINK) honor the target too,
  though their click goes through Salesforce's navigation service. Help text
  now reads "Applies to every link in the grid: …".
- **Link test data, Preview Org 2026-12-23.** The five Accounts with a Percent
  Test (what the smoke flow's Get Accounts returns) had empty Website and Site,
  now filled one case each: Abbott `https://www.salesforce.com/` / Site with a
  full URL; Bahringer `http://example.com` / an email; Adams `www.example.org`
  / bare `salesforce.com`; Abshire-Rosenbaum `example.net/path?q=1` /
  `acme.dev` (should not link); Abernathy `javascript:alert(1)` (must not run)
  / no link. Flow Grid Link Test got Percent Test 42 so it shows too. To undo,
  clear Website and Site on the five and Percent Test on the test Account.
- **Turn URLs into Links CONFIRMED BY CHRIS IN THE ORG 2026-12-23**, on the
  text fields of the Flow Grid Link Test Account, Rich Text included. The
  smoke flow's v59 was edited for it (Get Accounts filtered to Website not
  blank, 19 records; Site, Text Area, Long Text and Rich Text columns, links
  on for all but Rich Text). The repo's copy was synced from the org's v60
  (Chris's draft, Open Links in the Same Tab on) 2026-12-26, with its status
  kept Active so a deploy still gives a runnable smoke test.

#### 4. Also still open

- ~~The kit field-picker patch is local only; contribute it upstream?~~
  CLOSED 2026-11-09: the kit is now a maintained fork inside CRLabs
  Foundations, separate from upstream, so the patch is simply part of it.
- ~~`emphasis` (Bold / ALL CAPS) is saved but never rendered.~~ Drawn
  since 2026-12-23, see 2.3n.
- ~~Relative date operators in rules are never resolved (match every row).~~
  FIXED 2026-12-23, see 2.3n.
- ~~`config/` at the repo root is untracked and was never looked at.~~ That was
  the old repo. In crlabs, `config/` holds only `project-scratch-def.json` and is
  tracked (checked 2026-12-26).

### 2.3m Text, Long Text and Rich Text chosen by the field — BUILT AND DEPLOYED 2026-09-28, CONFIRMED BY CHRIS 2026-12-26

Decided 2026-09-28 (all as recommended): Rich Text is formatted and
read-only; the Type list offers one Text entry; Text Area (255) gets the
multi-line editor too. Encrypted fields are still out of scope.

- **Long Text is gone from the Type list.** Text Area and Long Text Area
  offer only Text; a String offers Text, Email, Phone, URL. A saved
  `fgridLongText` reads as `text` (`migrateColumn` in `fgrid_gridModel`, on
  every read, beside the color migration). That also closes the gap where
  Long Text on a 255-character String gave an uncapped textarea.
- **`isLongText` now means any non-rich TEXTAREA** (Apex dropped the
  `!isSortable()` test), so Text Area (255) edits in the textarea, capped at
  its length, instead of flattening line breaks on one line.
- **Rich Text** (`isRichText`, new in the describe) renders through
  `lightning-formatted-rich-text` in the new `fgridRichText` cell
  (`richTextDisplay.html`, no edit template). Search, filters and sort read
  `<field>__fgridRichText`, the words without markup (`plainTextOf`), via
  `fgridTextField` like lookups do.
- **Check in the org:** a Text Area (255) and a Long Text Area both edit in
  a textarea and keep line breaks on save; a Rich Text column shows
  formatting, not tags, and a search for a tag name matches nothing; an old
  column saved as Long Text on a Text field loads as Text.
- **Hover text** (Chris, 2026-09-28: Rich Text had none, and with three-line
  wrapping nothing else shows the rest): the Rich Text cell's `title` is the
  plain text, one line per paragraph or list item.
- **Turn URLs into links stays opt-in everywhere**, decided 2026-09-28 over
  always linking text areas as record pages do. The editable Long Text cell
  now renders through `lightning-formatted-text` and honors it (it ignored
  it), and Rich Text sets `disable-linkify` unless it is on; links the author
  made are kept. What gets linked is the platform's own rule
  (`lightning/utils` `urlRegexString`): anything with `http(s)://` or
  `ftp://`, emails, and bare domains only on its built-in list of ~280
  endings (.com/.org/.net/.edu/.gov, every country code, a few older
  ones) -- so bare `acme.dev` does not link, `https://acme.dev` does.
- **Not handled:** formatting rules on a Rich Text column still test the raw
  HTML.

#### The last column sits under the vertical scroll bar -- FIXED, CONFIRMED BY CHRIS IN THE ORG 2026-09-28

Every last body cell, not just Rich Text. The cause is the datatable's (npm
source): table and inner `scrollerY` both get `width: <scrollerX width>px`,
the bar is drawn inside `scrollerY`, and its `overflow-x: hidden` clips the
last ~15px. Nothing in the datatable re-fits for it; its width observer
watches a 100%-wide div the bar does not resize.

We already padded the last body cell (0.5rem + 17px, in the static
resource, since eba68e8f) -- **but the rule never won**: the datatable's own
`td { padding: 0.25rem 0.5rem }`, compiled for synthetic shadow with its
scoping attributes, out-ranks it and its shorthand resets the end padding.
Now `!important`. What Chris saw as the native table re-fitting was a
Salesforce-built table (column type `customRichText`) padding its last
column the same way, via an inline `padding-right: 1.2rem` from
`cellAttributes.style` -- undocumented, and inline beats the scoped rule.

Rich Text also overflowed on its own: a `<pre>` code block does not wrap and
widened the whole cell, so every paragraph laid out past the edge. The cell's
`pre` now wraps and its images are capped at the column width. Both
confirmed in the org 2026-09-28.

#### Body cells top-aligned, pencil at the top -- DEPLOYED 2026-09-28, CONFIRMED BY CHRIS 2026-12-26

Found when editing a long Text Area / Long Text "stopped working": the
editor was opening off screen. The datatable anchors the inline edit panel
to the cell's top-left corner (private `startPanelPositioning`, not
configurable), while the pencil sat halfway down a tall cell. Cells were
vertically centered -- nothing sets vertical-align, so the browser default
applies, as in Flow's own data table.

Decided with Chris: top-align every body cell (cleaner, and a single-line
row looks the same) and pin the pencil to the top of the content
(`align-self: flex-start !important`; what centers it is not in the npm
source). The pencil, first line and editor now share a row. Rejected:
shifting the panel to the pencil through the private
`getPositionedElement()`. If cells still center, the `vertical-align` rule
needs `!important` too.

**Still failing on very long cells -- CAUSE FOUND 2026-11-09.** Not the
off-screen anchor: the positioning library (`autoFlip`, `checkFlipPossibility`
in positionLibrary/direction.js) measures the room below from the cell's
BOTTOM edge, clipped part included, and flips the panel to bottom-aligned when
there is none. Any tall cell ending near the grid's bottom opens its editor at
its own bottom edge, often below the table. Not configurable. The edit trace
was removed.

**Replaced by editing in place -- BUILT 2026-11-09, CONFIRMED BY CHRIS IN THE
ORG.** Long Text only, a rough first version; a second type follows
once this is judged in the org. `fgrid_customDatatable` intercepts the
datatable's private `privateeditcell` (capture phase, pencil and Enter both)
for `fgridLongText` columns and asks `fgrid_longTextCell` -- found through the
`fgrid_longTextEditors` registry, keyed by row key + `columnKey` -- to swap
its text for a text box. A commit is re-sent as `cellchange`, keyed by
`columnKey` like the datatable's own drafts, so Save/Cancel and auto-save are
unchanged. Escape cancels, Ctrl/Cmd+Enter or clicking away commits, the undo
arrow reverts. The static resource lifts the Wrapped Lines clamp while a cell
is editing. If the registry has no cell, the old panel still opens.
**Confirmed by Chris in the org 2026-11-09:** opens in place, Cmd/Ctrl+A stays
in the box. Width and hyphenation fixed after (static resource, cell CSS).

**Plain Text added 2026-11-09 (Chris: Long Text and Text only; Email, Phone,
URL, Rich Text and every non-text type keep the datatable's editor).** An
editable column on a STRING field shown as Text becomes `fgridText`: the same
cell with `singleLine`, a one-line input where Enter commits. Set late in
buildColumns like `fgridLongText`, so filters, rules and the Studio still see
`text`. No describe (user-defined object) stays native. CONFIRMED BY CHRIS IN
THE ORG 2026-11-09, along with saving, keys, Wrapped Lines and width below.

Check in the org: keys stay in the box (arrows, Enter); focus survives; the
yellow edited highlight and Save bar appear; the clamp lifts. Known gaps:
focus is not returned to the cell after commit; two grids showing the same
record and column would both open.

`repro/datatable-scrollbar-fit/` (deployed to Preview Org) measures the
overlap and the last cell's padding; no longer needed unless the fix fails.

### 2.3k Reordering columns, and Hidden columns — CONFIRMED BY CHRIS IN THE ORG 2026-09-27 (all three drags and Hidden; see 2.3l)

- **Drag to reorder, three ways**, all carrying the same payload (the field):
  a preview header, a row in the Columns list, or a field from the Fields
  tab. Dropping a field already in the grid moves it. The Columns list also
  moves the focused row with Alt+Up / Alt+Down.
- **Preview headers are made draggable by `fgrid_customDatatable`** itself,
  after each render, only when `reorderable-columns` is set (the Studio only).
  Its header cells are in its shadow root; `buildColumns` now stamps each
  column with `fgridField` so a cell knows its field. **Unverifiable in Jest**
  -- the datatable stub draws no header -- so check it in the org. The
  preview sets `resize-column-disabled`, since a resize drag would fight it.
- **Hidden** (per column, in its settings): not drawn, but still searched,
  still on every row for formatting rules, and still in Filters if
  Filterable. `buildColumns` keeps the column with `fgridHidden`; the grid and
  the preview hand the datatable `visibleColumns(...)`, memoized so widths do
  not reset. Column-resize widths now index the drawn columns. The list shows
  a Hidden column muted, and preview drops land around it correctly.

### 2.3j Studio left panel: Fields and Data — FIELDS TAB AND FIELD SCOPE CONFIRMED BY CHRIS 2026-09-27 (see 2.3l); DATA TAB CONFIRMED BY CHRIS 2026-12-26

Flow Builder's left palette shape (15rem, tabset), from `design/left-column.html`.
**Fields** lists what the records carry, click to add or remove a column;
**Data** holds Data Source and Configure Rows, moved from the right panel,
which keeps Table and Columns. Collapse hides both side panels.

- **Only retrieved fields are offered** (`c/fgrid_recordSource`): the Records
  reference is followed to its Get Records (by name, or by the variable it
  stores into, through Filter/Sort), and if that element chose fields, only
  those plus Id are listed. All fields otherwise, including any source it
  cannot see into (a loop, a plain variable).
- **A column the records will not carry is flagged** in the Fields tab: a
  field the Get Records did not choose, or any relationship path, which a Get
  Records never returns. It renders EMPTY, not an error -- the grid shows
  the records as Flow hands them and re-fetches only one row after a row
  action (`getRecordsByIds`). Only judged when traced to a Get Records.
- **`queriedFields` verified 2026-09-27**: a Get Records choosing Id,
  AccountNumber, Percent_Test__c and Name listed exactly those four.
- **Drag a field into the preview** to place it between two columns; dragging
  one already in use moves it. `fgrid_customDatatable.getColumnEdges()`
  reports the header cells, since they are in its shadow root.
- **Configure Columns now offers only what the records carry** (Studio and
  Flow Builder panel alike), via a LOCAL fork patch to the kit's field picker:
  `available-fields` and a `max-relationship-depth` of 0. Recorded in
  `crlabs/flow-config-editor-kit/VENDOR.md`. Upstream is no longer a question:
  since 2026-11-09 the kit is a maintained fork in CRLabs Foundations. The single field pickers (e.g.
  Unique Identifier) get the same restriction.

### 2.3i Grid Studio layout C — ROUND ONE BUILT AND DEPLOYED 2026-09-27, CONFIRMED BY CHRIS 2026-12-26

Designed in `design/studio-layout-mockup.html` (options A/B/C, C chosen) and
`design/studio-layout-c.html` (C developed). Layout only, plus All Columns.

- **The inspector is Flow Builder's own properties panel** (SLDS Panel,
  docked right, `lightning-tabset` with tab icons and Flow's error
  indicator): medium 20rem, resizable to x-large 40rem, as Flow's is. This
  replaced the 24rem custom pane. Its CSS forces `display: flex` and
  `overflow: hidden`, because `.slds-panel_docked` hides without
  `.slds-is-open` and `.slds-panel` would scroll the header away.
- **Preview in the middle, the inspector on the right** with Data
  (Data Source, Configure Rows), Table (every other section) and Columns
  (Configure Columns, then the column list). A section the Studio does not
  know goes to Table. The collapse button now hides the inspector.
- **Columns tab: a list, then one column drilled in.** Rows show label,
  field · type and E/F/S/W chips only. The detail leads with label, width,
  alignment and the four flags (what the old table row held), then the old
  drawer unchanged. ‹ › step between columns.
- **Rules edit one at a time**, and conditions stack for the width.
- **All Columns menu** (informed by Avonni's All Columns Settings): the four
  flags, each all / some / none with a count; a click turns it on for all
  unless all have it. Edit skips gauges and describe read-only fields and
  says so. Positioned inside the component, never fixed.
- **Errors above the tabs**, each linked to the tab and section that fix it
  (via the schema's property → section map); a tab with one shows Flow's
  error indicator.
- **The Studio is a fixed `calc(90vh - 9rem)` tall, edge to edge**: a -1rem
  margin cancels lightning-modal-body's padding so the panel meets the header
  and footer as Flow's does. Measured at ~94% of the window, as Flow's screen
  editor is. Tabs carry no icons: three with icons overflow 20rem into More.

Dropped by decision: the "what changed" labels and rule swatches in the list,
and clicking a preview header to open a column.

### 2.3h Picked colors replace the named palette — IN USE IN THE ORG, CHECKED BY CHRIS 2026-12-23

Every color setting (per-column, each rule, a gauge's fill) is now
`c-fgrid_colorPicker`: the full SLDS Color Picker blueprint in our own markup,
with the presets INSIDE the popover on a Default tab and the gradient, hue and
Hex/RGB fields on a Custom tab. `lightning-input type="color"` was tried first
and dropped: its Default tab is commented out in the shipped component and it
takes no palette, so presets could only sit outside it. Ours opens INLINE
under the swatch: a floating version drifted off its button in the Studio
modal (a transformed ancestor re-bases `position: fixed`) and misread every
inside press as outside, both passing in Jest. lightning-input floats via the
private `lightning/positionLibrary`, which we cannot import. Chosen by the
user over the named palette; picked colors do NOT follow dark mode, and only an
invalid hex is flagged — contrast is the admin's call, by decision.

- **How a hex reaches a cell.** `cellAttributes` takes no style. Each distinct
  color gets a slot; `fgridColor_N` / `fgridColorText_N` in the static resource
  read `--fgrid-color-N`, which the grid and the Studio preview set on the
  datatable's wrapper. Measured first: `repro/datatable-custom-color/` round a.
  Cap `MAX_COLOR_SLOTS` = 40, guarded by a test against the CSS.
- **Gauges take the color on their fill**, inline, and a rule recolors the fill
  for matching rows instead of painting the cell. The gauge Theme is gone; its
  color is the Color section's Per column.
- **Old configs migrate on read** in `parseColumnConfig` (`style`,
  `columnStyle`, `progressTheme` → the hex each used to render), and are
  rewritten when the panel next saves.
- **Fixed on the way: rule conditions compared everything as text.** The panel
  stores no `kind`, so "less than 30" was "contains 30". `buildColumns` now
  infers the kind from the tested field and converts picklist and checkbox
  values.
- **Studio preview now loads fgridFormatStyles.** It never did, so it showed no
  rule colors and no circle sizing unless the grid had loaded it first.

Seen in the org 2026-12-23: per-column and rule colors, number, percent and
date rules, the empty swatch, clearing to None, and hover shading over
colored cells (2.3n).
Not verified: round b of the repro (links and check marks taking the text
color), and whether the color popover clips inside the Studio modal.
Known gaps: `design/progress-*-demo.html` still show the old themes. Fixed
since: relative-date rules (2.3n, now list-view date values) and `emphasis`
(drawn since 2026-12-23).

### 2.3g Progress Ring and Progress Circle — BUILT AND DEPLOYED 2026-09-27, CONFIRMED BY CHRIS 2026-12-26

Built to the plan below and deployed to Preview Org; verified by reading the
source back through Tooling. Jest (532) and eslint pass. **Not yet checked on a
real grid** — the look was verified only in `design/progress-ring-demo.html`.
Hard-refresh first (trap 4).

What the build settled, beyond the plan:

- **Fill versus drain is resolved**, from `lightning-progress-ring`'s own source
  (npm `lightning-base-components`): fill uses sweep `0` with y negated, drain
  sweep `1` with y as-is. Drain at 88% gives the blueprint's `0.73 -0.68`.
- **100% is a two-half-arc path**, not a `<circle>`, so the template has no branch.
- **Theme is Circle only.** The ring's color is its variant; offering both would
  leave "which one won" to guess.
- **The progress head is Ring only.** Its size is the blueprint's, which is wrong
  on a resized circle. Its travel radius is computed, not measured: 0.7 medium,
  0.7632 large (see `RING_HEAD_RADIUS`).
- **Hide Icon also drops the complete style**, which without its check is a solid
  green disc.
- **Circle sizes are 2rem to 5rem**, smaller than Avonni's page-sized steps.
  Thickness is a share of the diameter. "Value Hidden" is the existing
  Show the value checkbox rather than a second variant list.
- The structural typeAttributes test never listed `fgridProgressBar`; it now
  covers the bar, ring and circle.

The original plan follows.

#### Already decided, do not relitigate

- **Percent fields only** (2.3f). No "Value at 100%", no scaling. The value is
  taken as-is and clamped to 0-100.
- **Not editable.** No `editTemplate`, and `buildColumns` sets
  `column.editable = false`, as the bar does.
- **ONE renderer serves both.** The SLDS ring blueprint is already SVG, and
  Avonni's Circle is that ring with a configurable diameter, stroke width and a
  value in the middle. Write `progressRingDisplay.html` once and register
  `fgridProgressRing` and `fgridProgressCircle` against it, differing only in
  which type attributes apply.
- **Theme reuses the conditional-formatting palette** — the same
  `PROGRESS_THEMES` the bar uses, so Success means one green everywhere.
- **Hide Icon is ours to offer.** `lightning-progress-ring` ties the icon to the
  variant and gives no way to suppress it. Owning the markup means we choose,
  which turns Avonni's option into something we can actually do.

#### The blueprint, with the arc maths

https://v1.lightningdesignsystem.com/components/progress-ring/

`viewBox="-1 -1 2 2"` — a unit circle, -1 to 1 on both axes.

At 100%, a plain circle:

```html
<circle class="slds-progress-ring__path" cx="0" cy="0" r="1"></circle>
```

Below 100%, an arc path. SLDS states the formulas:

```
d = "M 1 0 A 1 1 0 {isLong} 1 {arcX} {arcY} L 0 0"

isLong = 1 when the fill is over 50%, else 0
arcX   = Math.cos(2 * Math.PI * fillPercent)
arcY   = Math.sin(2 * Math.PI * fillPercent)
```

Verified against the blueprint's own 88% example, which renders
`d="M 1 0 A 1 1 0 1 1 0.73 -0.68 L 0 0"` — cos(2π × 0.88) = 0.729,
sin(2π × 0.88) = -0.684.

Classes: `slds-progress-ring`, `__progress` (carries the ARIA), `__path`,
`__progress-head`, `__content`. Variant modifiers `_active-step`, `_warning`,
`_expired`, `_complete`. Size `_large`.

ARIA goes on `.slds-progress-ring__progress`, per the blueprint: `role`,
`aria-valuemin="0"`, `aria-valuemax="100"`, `aria-valuenow={fill}`,
`aria-label`.

**Unresolved:** how fill versus drain is expressed. The 88% example is labelled
"Partially Drained" and uses sweep flag `1`. Determine empirically rather than
guessing — likely the angle's sign or the sweep flag.

#### Vocabulary to offer

`lightning-progress-ring`'s own values, for familiarity:

- Ring variant: `base`, `active-step`, `warning`, `expired`, `base-autocomplete`
- Ring size: `medium`, `large` — only two
- Direction: `fill` (clockwise), `drain` (counterclockwise)

Avonni's Circle adds, and these are worth copying: Label (short text after the
value inside the circle), Variant of Standard or Value Hidden, Size and
Thickness on five steps each (X-Small to X-Large), Direction.

#### Where the code goes

| File | Change |
| --- | --- |
| `fgrid_customDatatable/progressRingDisplay.html` | new; the SVG blueprint |
| `fgrid_customDatatable/fgrid_customDatatable.js` | two `customTypes` keys, one template |
| `fgrid_columnTypes.js` | two `COLUMN_TYPES` entries; add both to `PERCENT`; extend `isProgress`; size and thickness scales |
| `fgrid_gridModel.js` | arc `d`, and the ring's own row fields, beside the bar's block |
| `fgridFormatStyles.css` | ring fill colors from the same hooks as `fgridProgressFill_*` |
| `fgrid_columnConfig` | a ring group in the drawer; reuse `isProgressGroup` or split it |
| `flowgrid/design/` | extend `progress-bar-demo.html`, or a sibling |

#### Four traps in this codebase, each of which has already bitten

1. **`buildColumns` has TWO attribute bags initialised at different points, and
   neither is attached when empty.** `cellAttributes` is attached early;
   `typeAttributes` is declared later and attached at the end. Put ring writes
   beside the bar's block, in the `typeAttributes` region. Getting this wrong
   cost three separate fixes, once caught only by `no-use-before-define`.
2. **Every `typeAttributes.x` a template binds MUST be declared** in the
   `customTypes` entry. The datatable drops undeclared ones silently, so the
   template renders `undefined` — which is how a badge lost both its styling and
   its color. There is a structural test guarding this; it will fail if you
   forget.
3. **One root element per `for:each`.** Two, with one conditional, left both
   drawers rendered at once with no error.
4. **Hard-refresh after deploying the static resource.** `cacheControl: Public`,
   so the browser serves the old CSS and the fix looks like it did not land.

#### Do not use `lightning-progress-ring`

Same reason as the bar: no slots, so nowhere to put a value or a label, and the
variant cannot carry a theme. Rendering the blueprint is the established
approach here — see also the memory note that guessed styling hooks fail
silently and the blueprint should be rendered directly.

### 2.3e Native Conditional Field Formatting — INVESTIGATED AND DECLINED 2026-09-19

Whether Flow Grid could read the rulesets an admin already defines in Setup
(Dynamic Forms conditional formatting) rather than making them redefine
everything. Measured in the org; the answer is no, for a reason that will not
change on its own.

**The data is good.** `UiFormatSpecificationSet` is object- and field-scoped
rather than welded to a Lightning page, and the condition grammar is closed and
simple — `criteria[]` of `leftValue` / `operator` / `rightValue` plus a
`booleanFilter`, with `{!Record.Field}` on the left. No formula engine needed.

**It is unreachable from Apex.** Measured three ways:

```
plain SOQL         -> sObject type 'UiFormatSpecificationSet' is not supported.
Apex describe      -> Schema.getGlobalDescribe() does not contain it
Apex Metadata API  -> Metadata.MetadataType.values() is exactly three types:
                      OmniInteractionAccessConfig, CustomMetadata, Layout
```

It lives in the Tooling API, which Salesforce does not project into Apex. Reading
it at runtime therefore needs an HTTP callout with a Named Credential —
`UserInfo.getSessionId()` is rejected for API callouts from a Lightning context.

**And it only draws an icon.** `FormatType` is a picklist whose complete set of
values is `['ICON']`, on both the set and the specification. It cannot colour or
shade anything, so it was never an alternative source for the cell formatting in
2.3d — only for the icon half.

**Declined**: a Named Credential dependency plus a Tooling callout, to import
rules that can only place an icon, while we build our own engine for the colour
regardless. Revisit if `FormatType` ever gains a background or text value — the
grammar in 2.3d is deliberately shaped like theirs so that mapping would be
mechanical.

Worth knowing: its six colours are a fixed palette stored as names, not a hex
picker — Gray `#747474`, Blue `#0176D3`, Green `#2E844A`, Orange `#DD7A01`, Red
`#BA0517`, Purple `#9050E9`. Being fixed hex, they presumably do not adapt to
dark mode, which is an argument for our hook-based approach over copying theirs.

### 2.4 Resource-capable Boolean properties — DROPPED 2026-08-25

Every checkbox in the editor stores a literal, so none can be bound to
`$GlobalConstant.True` or a Flow formula the way the platform's own Boolean
properties can. This was logged as work because `markActionedRows` needed it —
and that property has since been deleted, so the item lost its only concrete
justification.

Dropped by decision. The limitation is real but nothing currently needs it.
Reinstate if a property turns up that has to take a Flow reference; the shape of
the fix is a control type using the kit's literal-or-resource input, plus runtime
handling for a value that may arrive as either.

---

## 2.5 Parity gaps against the original datatable

Reviewed 2026-08-25 against the baseline's `datatable.js-meta.xml` and its README
release notes. The unofficialsf.com feature page returns 403 to automated
fetching, so the repo was used as the source — it is the authoritative one anyway.

**Property parity is complete.** All 83 non-legacy baseline properties have a
counterpart among Flow Grid's 81. Every gap below is behavioural.

Nothing here is scheduled. Deferred by decision, not oversight.

### Bug

- **CLOSED, by decision: Flex was redundant and is ignored** (see the comment in
  `buildColumns`: an empty Width already means "share the space"). Originally:
  **`flex` does nothing.** `fgrid_columnConfig` offers a Flex checkbox per column
  and `buildColumns` never reads it — 11 of the 12 offered attributes are
  consumed. The baseline treated fixed-versus-floating column width as a real
  feature. Small fix.

### Missing behaviour, roughly by risk

0. **Record-type-aware picklist values — BUILT 2026-08-27, see 2.13.** Originally:
   **not implemented.** `recordTypeId` and
   `showAllPicklistValues` are accepted properties that nothing reads.
   `FlowGridColumnService.picklistOptionsOf` returns every *active* value on the
   field, org-wide, so an editable picklist on an object with record types offers
   values the user is not allowed to pick — and saving one produces a validation
   failure at DML time, away from the grid. Fixing it means decoding `validFor`
   bitmaps in Apex; `getPicklistValues` from `uiObjectInfoApi` is the cleaner tool
   but needs one wire per field, which does not work for N dynamic columns.
   Dependent picklists (a controlling field filtering the options) are a separate,
   larger piece and explicitly out of scope.

1. **Timezone offset on Date and Time — REASSESSED 2026-08-27. Mostly not a gap, and
   porting the baseline's fix would have made it worse.**

   This was carried for weeks as the highest-risk gap, on the grounds that the
   baseline adjusts dates by the running user's offset, pins to noon to dodge DST,
   stores `YYYY-MM-DD`, and reapplies the offset on edit — while Flow Grid did none
   of it. The conclusion was wrong, because the two designs are not comparable.

   **The baseline's offsets compensate for its own conversion.** It turns a Date into
   a timestamp on input (`Date.parse(value + "T12:00:00.000Z")` minus the user's
   offset) and therefore has to undo that on output. It even tried `date-local` and
   backed out — the code is still there, commented, at `datatable.js:1311-1314`, with
   a later note about handling `date-local` "like regular date". Flow Grid never does
   that conversion, so there is nothing to compensate for.

   **`date-local` is the platform's own answer.** The component reference describes it
   as `lightning-formatted-date-time` with `day`/`month`/`year` and **no timezone
   conversion**, and the `lightning-formatted-date-time` docs say plainly: "When using
   the component to display a date only, without time, include `time-zone="UTC"` to
   ensure the correct date displays in all time zones." Our Apex already maps
   `DATE → date-local` and `DATETIME → date`, which is exactly that split.

   **Time needs nothing either.** `lightning-formatted-time` documents that "time is
   always displayed in Universal Time" and that offsets are ignored — `14:30+05:00` is
   treated as `14:30` — which is the correct reading of a wall-clock time of day.

   **What is genuinely still unverified:** editing a DATETIME. That column is type
   `date`, which DOES convert to the user's zone for display, so an edit has to return
   to UTC. Worth testing rather than assuming, and it is a much narrower question than
   the gap this entry used to describe. A DATE column, on `date-local`, should
   round-trip untouched.

   Do NOT port the baseline's offset arithmetic without first proving a defect. It
   would introduce the shift it was written to cancel.

   **Implemented 2026-08-27, once the docs settled what the types actually do**
   (`fgrid_gridModel.js`, buildColumns):

   - A DATETIME column now defaults to `year`/`month`/`day`/`hour`/`minute`
     typeAttributes. Without them the component uses a medium **date** format, so a
     Datetime displayed as "Apr 18, 2024" and its time was simply invisible — visible
     in the Created Date column of the org. Defaults, not overrides: an admin's own
     `typeAttribs` still win.
   - A DATE column given `typeAttribs` switches from `date-local` to `date` with
     `timeZone: "UTC"` forced (unless the admin set a timezone deliberately).
     `date-local` **ignores typeAttributes entirely**, so custom formatting has to move
     to `date` — and plain `date` converts a date-only value into the running user's
     zone, which is the one case where the wrong day really can show. Pinning to UTC is
     what the reference prescribes for a date-only value.
   - A plain DATE column stays on `date-local` with no typeAttributes at all. That is
     the no-conversion path and it is the default, so the common case is untouched.

   Five tests in `fgrid_gridModel.test.js` ("date and datetime formatting") cover both
   defaults, both admin overrides, and the UTC pin.

   **VERIFIED 2026-08-27 — the gap is closed.** All three types were edited and saved
   against a debug payload:

   - DATE — saved `"2026-09-03"`, displayed `Sep 3, 2026`. Untouched, as `date-local`
     promises.
   - DATETIME — saved `"2026-09-02T19:45:00.000Z"`, displayed `03:45 PM` in a UTC-4
     user zone. The edit went in as local wall-clock time and came back out as correct
     UTC, with no arithmetic on our side.
   - TIME — saved `"01:00:00.000"`, displayed `1:00:00 AM`.

   This settles it: the offset arithmetic this entry once demanded would have
   introduced a shift into a round-trip that is already correct. Leave it alone.
2. **Multi-currency conversion — accepted and ignored.** `suppressCurrencyConversion`
   exists as a property but nothing implements conversion. The baseline converts
   currency values to the user's currency and supports currency rollup and formula
   fields in multi-currency orgs. Only matters if the target org is multi-currency.
3. ~~**Lookup fields are not links.**~~ **CLOSED 2026-08-25.** Lookup columns now
   show the related record's name and link to it, both as per-column Display
   Options matching the standard datatable, and are editable through a record
   picker. See §2.1 Stage C. Remaining caveat: the name is read off the record, so
   a Flow that never queried the relationship still shows the Id.
4. **Rich text — BUILT 2026-09-28, see 2.3m (check in the org still open).** Originally:
   **Rich text renders as escaped markup.** The baseline ships a dedicated rich
   text cell type; Flow Grid maps TEXTAREA to `text`.
5. **CLOSED 2026-12-27: it already works** through the datatable's own column menu.
   Originally: **No runtime Clip/Wrap per column.** The baseline lets the user toggle
   wrap/clip from the column header menu at runtime. Flow Grid has only the
   design-time `wrap` attribute.
6. **Percent fields untested.** The baseline documents `.25 = 25%` and locale
   handling, and had repeated bugs here. Display maps PERCENT to the datatable's
   `percent` type, which expects a fraction, so it is probably correct but
   unverified. Editing is where the baseline struggled — relevant when inline
   editing is built.

### Open questions

- **Apex-defined types — CLOSED 2026-09-26. There is nothing to build.** Twice
  reassessed; this entry supersedes both. The author's own article and sample
  repo describe the whole intended workflow, and it needs no component change.

  Sources: [How to Use an Apex-Defined Object with the Datatable Flow
  Component](https://ericsplayground.wordpress.com/how-to-use-an-apex-defined-object-with-my-datatable-flow-component/)
  and [ericrsmith35/Apex-Defined-Example](https://github.com/ericrsmith35/Apex-Defined-Example).

  **The baseline takes a String, confirmed by its author.** "The Datatable
  component expects a serialized string of the object's records and fields." Its
  inputs are `tableDataString` and `preSelectedRowsString`, both `type="String"`,
  with matching `*String` outputs and no Apex-typed property anywhere in its
  metadata. Its CPE labels the flag "Input data is Apex-Defined" while the
  property is named `isUserDefinedObject` — one feature, two names.

  **The bridge is a translator action.** `TranslateApexDefinedRecords` is an
  `@InvocableMethod` converting an Apex-Defined collection to a serialized
  string and back, in one call. Its invocable variables are typed
  `List<SampleClassDescriptor>`, and the article ships it as "a template for
  your own Apex actions" rather than as a packaged one.

  **Could we ship a generic one instead? Partly measured 2026-09-26, then
  parked.** A fully generic version is impossible — the compiler rejects both
  candidates outright:

  ```
  @InvocableVariable public Object x;        -> "InvocableVariable fields do not
                                                 support type of Object"
  @InvocableVariable public List<Object> x;  -> same, for List<Object>
  ```

  But `List<FgridRowBase>`, where `FgridRowBase` is a virtual Apex class we
  ship, **does compile**. So an inheritance-based translator is not ruled out at
  the Apex level, which an earlier version of this entry wrongly implied.

  Two unknowns stopped it, both needing a real deploy and a hand-wired Flow:

  1. Whether **Flow** offers a `List<YourDescriptor>` variable for a parameter
     declared `List<FgridRowBase>`. Flow matches Apex-defined variables by class
     name and may not honour Apex inheritance.
  2. Whether the child's own fields survive Flow's marshalling. If it
     materialises them as base instances, every added field is dropped and the
     output string contains only `fgridKey` — failing silently, which is the
     worst shape.

  Parked rather than resolved, on the judgement that even a working version asks
  the consumer to **extend our class**, coupling their data model to this
  package and burning their single inheritance slot, against a ten-line template
  that depends on nothing. Revisit only if the documentation route proves
  insufficient in practice.

  **So the work item was never a component feature.** There is no
  `apex://SomeClass[]` property to add — that names one class at design time, and
  there is no generic Apex-defined type the way `{T[]}` is generic over SObjects.
  What a consumer needs is a descriptor class and a ten-line translator, both of
  which are theirs to write because both name their type. Flow Grid's obligation
  is documentation, not code. Removed from the build queue; it is no longer
  sequenced after inline editing because it is not sequenced at all.

  **Correction to a claim made here on 2026-09-19:** that Flow cannot serialize
  to JSON, so every user-defined use case has an Apex action behind it. Wrong.
  The article notes "even without an Apex-Defined Class, you can build a String
  in your Flow formatted as above", and the sample flow does exactly that — a
  plain Assignment putting a JSON literal into a Text variable, feeding a second
  datatable with no Apex involved. The Apex action is needed only to convert a
  *live* Apex-Defined collection; hand-built or static JSON needs nothing.

  **The article's configuration steps match what 2.3c unhooked**, which is
  independent confirmation those were the right gaps: "there is no Column Wizard
  so you will have to list your Column Field names manually", "for a User Defined
  object, you need to specify the Column Type of data for each field... can be
  left blank if all of the columns are text fields", and "you are required to
  provide the name of the datatable's Key Field". Flow Grid now offers all three
  in the panel. Column Scales for currency, number and percent is already
  `scale` in `columnConfig`.

  Flow Grid is at parity on the input and ahead on the output, already shipping
  JSON mirrors for selected, edited, removed, remaining and actioned.
- **Filters: header actions or a filter row?** The baseline puts Set Filter and
  Clear Filter in each column's header menu. Flow Grid uses a filter row above the
  table — simpler and more discoverable, but a different mental model for anyone
  migrating.
- **Reactive `preSelectedRecords` — DECIDED 2026-08-25: make it reactive.**
  Resolved into the wider "incoming data is authoritative" rule. See §2.6.

### Deliberately not carried over

- **Clipboard copy of attribute strings** — a wizard convenience for the 13
  delimited column strings. Obsolete now that column config is JSON.
- **The `YYYY-MM-DD` search format note** — the baseline had to document it. Flow
  Grid substring-matches raw values and dates arrive as ISO strings, so the same
  format works incidentally. No action, but the constraint is the same.

---

## 2.14 Studio workspace and column widths — 2026-09-05

The Studio modal migration is §3.2. Everything else from that day:

### Collapsible settings pane, and Preview Size

A chevron leading the banner row hides the left pane so the preview and the column
attribute grid can use the full modal width. A **Preview Size** combobox — Large,
Medium, Small — narrows the simulated grid, mirroring Flow Builder's own Preview Size
control so an admin does not learn a second idiom. It frames the whole simulated grid,
toolbar and filter pills and pagination included, because all of it reflows.

Neither is a Flow property. Both are view preferences for one sitting, and the grid's
runtime width comes from wherever the flow is embedded. Persisting the collapsed pane
would mean an admin's next visit opened with no settings visible.

The Medium and Small widths (`40rem`, `20rem`) are **ours**, not the platform's. SLDS 2
defines modal widths as viewport fractions inside `slds-plus.css`, which a component
stylesheet cannot read, and Flow Builder publishes no widths. Measured in the org:
`medium` 39% of viewport, `large` 89%. Large is deliberately unconstrained — the preview
already sits inside a large modal, so pinning it to a fraction would make the default
narrower than its own pane. One `PREVIEW_SIZES` constant if they need adjusting.

The panes scroll independently again via `max-height: calc(85vh - 11rem)` on
`.studio__content`. That clamp is what makes each pane's `overflow-y: auto` engage; it
was dropped during the modal migration on the reasoning that `lightning-modal-body`
owns the height, and without it the panes grew to their content and the whole modal
body scrolled. The height has to be a viewport fraction because the modal body is in
another shadow root and sizes itself with a `max-height`, so `height: 100%` would not
resolve against it. The `rem` subtraction models the platform chrome, which is absolute
rather than proportional, so it degrades in the right direction on a short viewport. If
there is dead space below the panes, raise the `85vh`; if a second scrollbar appears
beside a pane's own, lower it.

### Column widths — `min-column-width`, not `column-widths-mode`

**Negative result, recorded so nobody repeats it.** `column-widths-mode="auto"` does
**not** stop columns collapsing in a narrow container. It reallocates the *available*
width by content rather than letting columns claim their natural width and overflow, so
a narrow container still squeezes. Tried in the preview at Medium and Small, both by
switching after render and by mounting in `auto` from the start; no improvement either
way. Turning per-column Wrap off made no difference either. The premise was also wrong
to begin with: there was no "auto-fit" setting in play, because no width attributes were
set at all — the collapse was the datatable's plain default.

The only lever is `min-column-width`, whose platform default of 50px is precisely what
the columns were collapsing to. `MIN_COLUMN_WIDTH = 100` in `fgrid_gridModel`, bound on
both the runtime grid and the Studio preview so a narrow preview degrades by the runtime
rule and cannot flatter it. The default mode already fills the container, so columns
still expand when there is room; the floor only bites when there is not, and then the
table scrolls.

The trade is real and was accepted knowingly: a wide grid that previously squeezed to
fit will now scroll horizontally. A scrollbar is legible and a 50px column is not.

### Toolbar: shrink, then wrap

The header title and the search collided at narrow widths. The search is now the elastic
element — `flex: 1 1 20rem` with an `11rem` floor — so it gives up width first; past that
the row wraps and the search takes its own line. Wrapping rather than truncating, for the
reason the filter pills already state: horizontal space is the scarce resource in an
Experience Cloud column, vertical space is not.

The Studio's preview toolbar was missing the `flex: 1 1 auto; min-width: 0` that the
runtime grid's title block always had — its title was a bare `<div>` — so the preview
degraded *worse* than the runtime it is meant to predict. `min-width: 0` is the
load-bearing part: a flex item's automatic minimum is its min-content width, so without
it the title refuses to yield and shoves the search out of the row.

### Preview table renders once, after the first sample

The Studio sometimes opened with a narrow table that snapped wider a moment later. The
datatable fixes its column widths on the render that creates it and does not revisit
them, and it was being created with fabricated rows while the modal was still animating
in — `lightning/modal` scales as it opens, and a transform skews
`getBoundingClientRect` without changing layout width. Real records then forced a second
render, which recomputed wider. The grid box now holds a spinner until the first sample
resolves, keeping its configured height so nothing jumps vertically. Only the first load
is gated; a later refetch keeps the existing table on screen rather than flickering.

The animation timing is inference, not measurement — `getBoundingClientRect`
mid-animation is not observable from a test. What is established is that the table
rendered pre-load and re-rendered on arrival, which is enough to explain a recompute.

### Title Style — SHIPPED AND REMOVED THE SAME DAY

A picklist of H1–H6 plus Body, setting the header title's size and heading level. Removed
within the hour: seven sizes for a header title is the kind of choice SLDS exists to
remove, and the only thing it could reliably produce was grids inconsistent with each
other. The header is back to `<h2 class="slds-text-heading_small">`, byte-identical to
before the attempt.

Three things worth keeping from it:

1. **SLDS resets native headings globally** — `h1,h2,h3,h4,h5,h6 { font-weight: inherit;
   font-size: 1em }`. A bare heading tag has no size of its own and the platform will not
   style it. What styles the rich text component's `h1..h6` is a scoped opt-in class,
   `.slds-rich-text-editor__output`, which restores a ladder for its own subtree only:
   h1 1.5rem, h2 1.125rem/700, h3 1.125rem, h4 0.875rem/700, h5 0.875rem, h6 0.75rem/700.
   That class belongs to a component blueprint, not to us.
2. **The canonical answer for this header, if it is ever restyled**, is
   `.slds-card__header-title` — 1rem at weight 700, themeable org-wide through
   `--slds-c-card-heading-font-size` and `--slds-c-card-heading-font-weight`. It was not
   adopted only because it would make the title bold, a visual change nobody asked for.
   The original `slds-text-heading_small` got the size right (1rem) by accident: it was
   written in the first Flow Grid commit with no recorded reasoning, and the datatable
   this replaced never rendered a visible title at all — `tableLabel` was only ever an
   `aria-label` on the table element.
3. **`--slds-g-font-scale-*` is the real typography surface**, verified against the SLDS
   hook index rather than inferred: neg-2 0.625rem, neg-1 0.75rem, 1 0.875rem, 2 1rem,
   3 1.25rem, 4 1.5rem, 5 1.75rem, 6 2rem. `--slds-g-font-size-N` does **not** exist;
   only `--slds-g-font-size-base` and that ladder. Weights are `--slds-g-font-weight-1`
   through `-7` for 100–700. **`design/pagination-mockup.html` claims to use "verified
   global styling hooks" and its fallbacks are wrong** — it has `font-scale-2, 1.125rem`
   when the value is 1rem, and `font-scale-1, 1rem` when it is 0.875rem. That file loads
   SLDS 1 from unpkg, where none of those hooks are defined, so only the fallbacks ever
   applied and nobody noticed. Do not trust that comment.

### Shipping a property is close to irreversible — hit twice now

Removing `titleStyle` failed on deploy:

> The targetConfig is missing a property that's referenced in these flow versions:
> 'Flow Grid Smoke Test-8'. Add this property to the targetConfig: 'titleStyle'

A **saved flow version pins a `targetConfig` property permanently**, and a declared
property needs a matching `@api` or the component cannot be set. This is the second time
the trap has been hit. The interim fix is to keep the property declared but out of
`fgrid_propertySchema`, so nothing writes it and the editor does not show it.

Dropping it for real required deleting the flow version that referenced it. All eight
versions were checked individually first — only v8 did, matching the error.
`FlowGrid_Smoke_Test` is now **tracked in the project** at
`flowgrid/force-app/main/default/flows/`, retrieved before the delete; note
`sf project retrieve` put it in the *default* package directory, not `flowgrid/`, so it
had to be moved. Redeploying the cleaned copy **replaced the remaining draft rather than
creating a new version**, so the smoke test kept v8's configuration minus the property.

**The lesson: be slower to add a property than to add behaviour.** A setting can only be
withdrawn cleanly before anyone saves a flow with it.

## 2.13 Record-type and dependent picklists — 2026-08-27

Two properties had been declared, offered in the editor, and documented in the code as
"accepted and inert" since the beginning. Both are now real, and they were built
together because **dependent picklists force the same machinery anyway**: narrowing by a
controlling field is inherently per row, and the data for both arrives in one payload.

### What an admin sees

```
Filter Picklists by Record Type   ( ) Do Not Filter  ( ) Globally  ( ) Per Row
Record Type Id                    <- Globally only
Dependent Picklist Icon           <- default utility:hierarchy
```

`showAllPicklistValues` is gone from the editor: "Do Not Filter" says the same thing
explicitly. It survived as a deprecated shim until 2026-12-26, when it was removed
with `wrapTextMaxLines`.

### How it works

- **Apex names the pairing.** `DescribeFieldResult.getController()` reports each
  picklist's controlling field. Only Apex knows this; the UI API payload carries the
  dependency DATA but never says which field is the controller.
- **One wire per distinct record type**, through `c/fgrid_picklistValues` — a component
  that renders nothing and exists only because a wire adapter takes one id and a
  component cannot loop wires.
- **Record types come off the RECORDS, not the rows.** `RecordTypeId` is rarely a
  displayed column, and a Get Records set to store all fields already carries it. If
  the Get did not retrieve it, filtering is skipped rather than firing a 2000-id query
  to go and get it.
- **Dependent picklists work with filtering OFF.** `validFor` lives in the same payload,
  so one fetch against the master record type happens whenever any column is dependent.
  The mode governs record-type filtering only, which is what its label promises.
- **A locked cell.** A dependent picklist whose controlling value is blank offers
  nothing, and an empty list disables the combobox with "Set Type first". Salesforce
  shows an empty dropdown and leaves the user guessing.
- **An UNSAVED controlling value counts.** A record page narrows the dependent picklist
  the moment the controlling one is chosen, not when it is saved. Committed edits
  already reach `buildRows` through `allKnownRecords`, but a draft sitting in the
  Cancel/Save bar does not, so the context reads it from `draftFieldValues` and it wins
  over the stored value. Clearing the controller in a draft locks the cell again.

  Drafts arrive keyed by `columnKey`, so this path needs the same translation the save
  path does — both now share one `fieldByColumnKey` getter rather than building the map
  twice.

  The rows memo only depends on drafts when a dependent column exists, so a grid
  without one does not rebuild every row on every cell edit.

### Why 2000 records is affordable

The costs scale with **record types**, not rows:

| Dimension | Scales with | At 2000 records |
| --- | --- | --- |
| Wire calls | distinct record types | 1-5 |
| Option lists built | record types x fields x controlling values | a few dozen |
| Per row | one Map lookup | trivial |

Option lists are cached by `recordTypeId|field|controllingValue`, and rows resolving the
same way share ONE array instance — which matters twice, because identical identity is
also what stops the datatable treating every row as changed on re-render.

Prerequisite, left to the admin by decision: the controlling field must be in the
collection. We cannot check every scenario, and a dependent picklist with no
controlling value simply locks.

### Verified in a browser — 2026-08-27

Working against a real object. That covers the structurally novel part: the fan-out
children do resolve their wires inside a running Flow screen, and `validFor` arrives in
the shape assumed from the reference.

## 2.12 `disableColumnResize` removed — 2026-08-27

Unlike `allowOverflow` (§2.11) this property WORKED — it is a documented pass-through
to `resize-column-disabled`. Removing it was a product decision, not dead-code
cleanup, and reverting is five lines.

The reasoning: it only ever removes capability from the end user. A dragged width is
per-session and non-destructive, nothing in the grid depends on resizing being
off, and the reference notes the table keeps adapting to container width even when the
attribute is set — so it never protected a layout, it only stopped a drag.

Resizing itself stays, along with the `_columnWidths` persistence that makes a dragged
width survive a rebuild (§2.9). If a case for locking columns turns up — a touch
layout where drag handles interfere is the most plausible — this is the property to
reinstate.

### Selection reworked to match the native panel — 2026-08-27

| Control | Property | Shown when |
| --- | --- | --- |
| Row selection mode | `selectionMode` | always — Multiple / Single / **View only** |
| Minimum selection | `minSelection` *(new)* | Multiple |
| Maximum selection | `maxSelection` *(new)* | Multiple |
| Require user to make a selection | `isRequired` | **Single only** |
| Selection control | `singleSelectControl` *(new)* | Single — Radio button / Checkbox |
| Unique identifier | `keyField` | moved here from the data source |

**A stored value outlives the mode that set it.** Flow keeps any property it was given,
and the editor only stops SHOWING a control when the mode changes — it does not clear
the value. So a grid switched from Multiple to View only was still demanding
`minSelection` rows the user had no way to pick, and the screen could not be advanced
at all. `requiredSelectionCount` now returns 0 whenever the grid is not selectable.

Worth generalising: any control gated by `when:` can leave a value behind. The RUNTIME
has to gate on the same condition, not just the editor.

**Verified in the org 2026-08-27 — all three modes.** Multiple: selecting one record
at a time across several pages stops at the maximum with every remaining row disabled;
a maximum below the minimum is refused by the input's floor; a minimum forces a
selection before the screen will advance. Single: radio and checkbox both work, and
the checkbox can be unticked. View only: no selection column at all.

`maxRowSelection` was a derived getter (1 for Single, unlimited otherwise); it now
honours `maxSelection` for Multiple. `validate()` and the inline message understand a
minimum, so Multiple can demand N rows rather than just one.

**`isRequired` is Single-only now.** For Multiple, a Minimum of 1 says exactly the same
thing, and two controls meaning one thing is how a panel gets confusing.

**The Clear Selection button is gone entirely**, and with it
`hideClearSelectionButton`. The reasoning, arrived at by working backwards from where
it was needed:

- **Multiple** — the datatable's own header checkbox selects and clears all. The button
  was redundant.
- **Single** — a radio CANNOT be cleared once chosen, in the datatable or in plain HTML,
  and it lives in the shadow DOM so no handler can intercept the click. The button was
  the only escape. But `single-row-selection-mode="checkbox"` is the platform's own
  answer to that, which is what the Selection control now exposes.

So every mode is clearable by native means and no bespoke selection UI remains. An
admin who picks Radio and wants clearing has no way — the same position the native
datatable takes.

**Presentation, after seeing it in the panel.** Row selection mode renders as a RADIO
group rather than a combobox — few options, and the choice steers the rest of the
section, so all three stay readable instead of hiding behind a closed picker. Minimum
and Maximum sit side by side, because they are one setting expressed as two numbers.

Minimum and Maximum are `CONTROL.INTEGER`, a third editor addition: a plain number
input that does NOT go through the kit's value input, so it cannot take a Flow
resource. Deliberate — a bound formula could not be checked against the minimum, and
"how many rows may I pick" is not a question a formula answers. Whole numbers only, no
negatives, blank clears rather than storing 0 (a minimum of 0 is a deliberate "no
minimum"; blank is an unanswered question). `minFrom` reads the floor off another
property, so **Maximum can never be set below Minimum** — a maximum under the minimum
could never be satisfied.

Both needed additions to the editor: a `CONTROL.RADIO` type, and an `inline` flag on a
descriptor that halves its width. The controls are now laid out in a flex row rather
than as stacked divs, so `inline` is a schema decision rather than a CSS special case
— reusable for the next natural pair.

**The default stayed Multiple.** It was briefly changed to Single, then changed back:
the native table starts on Multiple, and matching it is worth more than a preference.

**A reversal worth naming.** `singleSelectAsCheckbox` was removed earlier the same day
as redundant with Clear Selection. That was wrong: the two were alternative answers to
one problem, not a workaround and a fix. It returns as `singleSelectControl`, a
Radio/Checkbox choice rather than a Boolean.

**And a test that asserted a bug.** "Offers Clear Selection only for single-row
selection" pinned the editor hiding a switch for a button the runtime showed in every
mode. Third time today a green test proved nothing — see also the flow-variables loop
and the `getRecordsByIds` mock.

### Width has no helper actions — decided 2026-08-27

Two were built and both removed the same hour. Recorded so neither is proposed again
without a reason that survives the objections below.

**Capture-on-drag** offered to write the widths dragged in the Studio preview into
Width. It wrote a width for EVERY column rather than the one dragged — my diff compared
each resize against a previous-widths snapshot that started empty, so on the first drag
everything differed from `undefined`. That bug was trivial to fix and is not why it
went: dragging a divider gives no signal about whether the LEFT or the RIGHT column is
being resized, so capture would be guessing at intent however the diff behaved.

**Reset to auto** cleared every Width in one click. It worked and was tested, but a
button in the header earns its place only if clearing eight fields by hand is a real
chore, and it is not — the fields are right there and "Reset all attributes" already
exists above the table.

Width is a plain number field: type a value, clear it for auto. Nothing else.

### Wrapped Lines is a switch — SLDS 2 hardcodes the clamp

**The mechanism, from the Styles panel** (`slds-plus.css:28408`):

```css
.slds-line-clamp {
  overflow: hidden;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;      /* a literal. no var(), no styling hook */
  text-overflow: ellipsis;
  white-space: pre-line;
}
```

The datatable takes `wrap-text-max-lines` and writes it on the cell wrapper as
`--lwc-lineClamp`, alongside that class:

```html
<div class="slds-hyphenate slds-line-clamp" style="--lwc-lineClamp: 6">
```

**Nothing reads `--lwc-lineClamp`.** SLDS 2 clamps at a hardcoded three, so the count
cannot be honoured by any means available to a consumer — and the class exists only
because the attribute is set at all. The two achievable states are therefore three
lines, or unlimited. Hence a checkbox, **Limit Wrapped Text to Three Lines**, and the
runtime sends the literal `"3"` or nothing.

Worth knowing this is a platform-wide break: `wrap-text-max-lines` does not work in any
SLDS 2 org, for any component.

#### Four wrong turns, and the ordering that would have avoided them

1. Passed a NUMBER where the reference asks for "a string value representing a number".
   A real defect, fixed — but fixing it changed nothing visible, which was the moment to
   measure rather than theorise again.
2. Concluded three was a platform floor and converted the control to a switch. Right
   answer, no evidence.
3. Reverted it when the reference was re-read: "to show a number of lines", three only
   as its example. Correct reasoning, wrong conclusion.
4. Overrode `--slds-g-font-line-clamp`, the SLDS 2 styling hook, on the assumption that
   the clamp read a variable. It does not. Dead code, now removed.

**The ordering that works, and it is three steps:** confirm the value is stored (Tooling
API), confirm it reaches the element (inspector), then **read the RULE, not the computed
value**. Step three names the mechanism. A filter on "clamp" in the Computed panel
showed only the custom properties and no `-webkit-line-clamp`, which was itself the
clue that the property was not where it was assumed to be.

#### DONE 2026-12-26 — the `wrapTextMaxLines` and `showAllPicklistValues` shims are removed

Every saved FlowGrid_Smoke_Test version (v45-v60) held `wrapTextMaxLines`; none held
`showAllPicklistValues`, since Flow Builder never stores a `false`. The repo flow, minus
`wrapTextMaxLines`, was deployed Active (it overwrote draft v60), v45-v59 were deleted
through the Tooling API, and the property, its `@api` and `showAllPicklistValues` were
dropped together. The deploy without them succeeding is the proof that nothing still
references them. The smoke flow now has one version, v60, Active.

### Text wrapping — one per-column checkbox, 2026-08-27

`Wrap` in Column attributes now controls that column's cells AND its header. The
grid-level "Wrap column headers" combobox is gone; `wrap-table-header` is hardcoded to
`by-column`.

**Why it collapses to one control.** The reference: "`by-column` wraps the header for
columns that have the Wrap text setting enabled and clips the header for columns that
have the Clip text setting enabled." There is exactly ONE per-column wrap flag
(`wrapText`), so separate "Wrap Header" and "Wrap Column" checkboxes would both write
to the same property. Header wrapping IS per-column — it just cannot be set
independently of the cells.

`wrap-text-max-lines` is table-level, so **Wrapped lines stays a grid setting**, not a
column one. It is clamped to 1-10 in the component rather than with `min`/`max` on the
input, because the editor routes a number through the kit's value input, which also
accepts a Flow resource — the value can arrive from a formula that no markup
constrains. Blank or unusable leaves the attribute unset, which wraps without
truncating. Headers always wrap in full; the limit is cells only.

**Also tidied:** a custom Label is capped at 255 characters and the Field and Label
columns were narrowed — the label input alone had been taking about a third of the row.
The cap was briefly 40, on the assumption that field labels are limited to 40; some
objects allow up to 255, so the component does not second-guess it. Whether a header
that long looks right is the admin's call.

Column attributes now read: Field, Label, Width, Align, Edit, Filter, Wrap.

### Column widths — simplified to one control, 2026-08-27

**A column's Width is now the only width setting.** `auto` (blank, the default) or a
number. Removed on the way here: the per-column `flex` checkbox, the grid-level "Size
columns to their content", and its Minimum/Maximum column width fields.

**What each state does**

- **`auto`** — the column shares the available space with the other auto columns, and
  reflows as they are pinned or the window resizes. This is what `flex` was asking for.
- **a number** — `initialWidth`, the admin's chosen width. Honoured exactly once there
  is nothing left to compress.

Verified in the org: adding widths one column at a time narrowed the remaining auto
columns, the last one stopped at the platform's 50px floor and began to overflow, and
once every column had a value the widths were exact and the table overflowed as
expected. Acceptable at every step, and all of it with content sizing OFF — the
configuration that turned out to be the good one.

**Why the global setting went.** It decided what `auto` MEANT — equal share versus
fit-to-content — which is a third dimension on top of a control that already reads
`auto` or a number. It was off by default, the default behaviour is the desirable one,
and content sizing shipped looking broken: it sizes a column to its DATA, so
`Account Rating` and `Employees` truncated their own headers at the 50px minimum.

**What was lost, knowingly.** Fit-to-content sizing. A per-column Width cannot
reproduce it — an admin now types a number instead of having the table measure. Judged
worth it: typing `100` is more predictable than hoping the measurement agrees with you,
and content sizing was never verified inside a Flow screen SECTION, which is the flex
container the reference says is unsupported.

**Min/max had a visibility bug worth recording.** `min-column-width` applies in fixed
mode too, but the editor only showed the fields when content sizing was on. They were
hidden in the mode where the attribute was still in effect. No behaviour impact, because
nothing was sent when hidden and the platform default of 50px applied — which is exactly
the floor observed in testing.

**Still true and unchanged:** after a manual resize the table can end up narrower than
its container, leaving dead space on the right. That is `lightning-datatable`'s own
behaviour inside its shadow DOM and is not reachable from here.

### The 300-record slowdown

Several seconds before a 300-record grid would respond. Two independent causes.

**Repeated recomputation.** LWC does not memoize getters, and the row pipeline is a
deep chain with eight template entry points — `rows`, `hasRows`, `isFilteredEmpty`,
`showPaginationBar`, `pageSummary`, `isFirstPage`, `isLastPage`, `headerCounts` —
each re-entering from the top. That meant `buildRows` running about nine times per
render over 300 records, `buildColumns` more than ten, each rebuilding
`describeByPath` from scratch. Now memoized per level, keyed on dependency identity,
which works because every mutable piece of state here is replaced rather than mutated.

The `columns` dependency list is long and explicit on purpose: a missing entry would
serve stale columns after a property-panel edit. That is the failure mode memoization
invites, so if a column setting stops taking effect, look there first.

Also hoisted a per-row allocation: `picklistCellOptions` built a `Set` of known
values for every row to answer a per-column question — 300 rows across two picklists
was 600 Sets per pass, times nine passes.

**Rendering every row.** `showPagination` defaulted to false, and with it off the grid
handed the datatable every matched row. The default configuration therefore rendered
300 rows of DOM. Replaced by `rowLoading`.

### Row loading: Scroll or Paginate

`rowLoading` — Scroll (default) or Paginate. There is deliberately no third
"render everything" mode: the standard datatable has none, and it was the old default.

Scroll renders 50 rows and grows by 50 on `loadmore`, synchronously — the records are
already in memory, so it is a rendering window, not a fetch. `enableInfiniteLoading`
switches off once the window covers everything. The window resets on search, filter,
clear, sort, and a genuinely new collection.

**Infinite loading would NOT have fixed the original slowness** and on its own is
slower: it is designed for server-side paging, and all 300 records are already in the
browser. What it fixes is the DOM cost of rendering everything.

`rowLoading` has no default in the contract — it lives in the runtime getter, per §4.
`showPagination` and `showFirstLastButtons` are deprecated and no longer read; both
remain declared only because a referenced property cannot be removed.

### Pagination controls

`c/fgrid_pagination`. SLDS ships no pagination blueprint — verified — and its
button-group blueprint explicitly excludes navigation, so this is the hierarchy's
"custom with hooks" tier: a `nav` landmark with list semantics, every value from a
verified `--slds-g-*` hook so org branding carries through. Zero SLDS linter
violations.

Truncation and page sizes are pure functions in `fgrid_gridModel`, testable without a
DOM:

- **Window of four** consecutive pages, leaning one before and two after — an even
  window cannot centre the current page. Page 1 and the last page are always shown.
- **No truncation at eight pages or fewer.** Not taste: the widest truncated form is
  eight slots (first, ellipsis, four window pages, ellipsis, last), so below nine
  pages truncating hides pages and saves nothing.
- **No ellipsis that hides nothing** — at page 2 the window already follows page 1.
- **Rows per page: 10, 25, 50, 100.** Stops short of list views' 200 because 200 rows
  is the DOM cost scroll mode exists to avoid. Options above `maxNumberOfRows` are
  dropped, since each would yield a single page. The admin's configured size is
  inserted if it is not a step, so a configured 15 stays representable rather than
  silently snapping to another value. Off by default via `showRowsPerPage`.

Numbers are centred with three grid tracks, not flexbox: with flex they drifted as
the summary text changed length between "1–10 of 314" and "311–314 of 314".

### Grid height — DECIDED 2026-08-27: stays fixed

`tableHeight` now always applies, defaulting to 30rem; it was previously only
PLACEHOLDER text, so the field looked populated while nothing was enforced.

Fixed rather than `max-height`, by decision: a stable layout on a page is worth more
than the blank space below a short page. `max-height` would remove the dead space but
move the footer as page contents differ in height. Do not revisit without a reason.

**No `overflow` is emitted.** `lightning-datatable` scrolls itself once its container
has a definite height, so adding `overflow: auto` stacked a second scroll container
outside the first, and the outer one reserved its own scrollbar gutter — visible as
dead space down the right edge beyond the scrollbar. Removing it also dissolved the
conflict with `allowOverflow` — and, unnoticed at the time, made that property a
no-op, since it set `overflow: visible` (the CSS default) on a wrapper that no longer
declares any overflow. `allowOverflow` was removed 2026-08-27; see §2.11.

---

## 2.9 Reviewed against the lightning-datatable reference — 2026-08-26

Read the component reference against what was built. Three defects found and fixed,
`flex` finally implemented, wrapping realigned, and the unused attributes wired.

### Defects fixed

- **Date editing: REVERSED 2026-08-27. Dates ARE editable.**
  On 2026-08-26 DATE/DATETIME/TIME were added to `NON_EDITABLE_TYPES` on the strength
  of a line in the component reference: *"Inline editing is not supported for date and
  location fields."* That line is wrong, or at least stale — the date picker opens, the
  edit commits, and the grid shows the new value. Removed again.

  The lesson is the mistake, not the line: a documentation statement was treated as
  authoritative over testable behaviour, and a working feature was blocked as a
  result. Where the two disagree, test.

  **Audit fields need no list of their own.** Verified by describe in the org rather
  than assumed: `CreatedDate`, `LastModifiedDate`, `SystemModstamp`, `CreatedById`,
  `LastModifiedById` and `Id` all report `isUpdateable() == false`, which `isEditable`
  already honours — and since the veto below, a config tick cannot override that.
  The same check exposed `SLAExpirationDate__c` as `updateable=true` but blocked by
  the DATE entry, which is what proved the entry wrong.

  **CAUTION — functional but not yet safe.** Flow Grid still does not apply the
  running user's timezone offset (§2.5 gap 1), which is exactly where the component
  this replaces had repeated bugs. An edited date near midnight can save a day out.
  That gap matters more now that date editing is reachable.

- **A column config could override the describe and force a broken editor.**
  Fixed 2026-08-27. Adding types to that set only
  moves the DEFAULT — `buildColumns` resolved editability as
  `attributes.edit ?? (isEditable && defaultEditable)`, so an explicit tick still
  overrode it and still produced a broken cell. Found when a record Id column
  rendered a working text box over an 18-character key.

  The config now OPTS IN and the describe can VETO: `resolveEditable` refuses any
  field Salesforce reports as non-editable, whatever the column config says. That
  covers record Ids, formulas, auto-numbers, compound Address and Location fields,
  polymorphic lookups, and the date types. Absent a describe — a user-defined object,
  or the Studio preview before Apex answers — the config is still trusted, because
  there is nothing to check it against.

  The override existed only because MULTIPICKLIST and REFERENCE were once in that set
  and needed forcing past. Both have real editors now, so nothing legitimately needs
  to overrule the describe.
- **The `errors` attribute was unused.** Every failure was a banner above the grid,
  which cannot say WHICH row failed. `tableErrors` now attributes a failed row-action
  flow to its own row, and a describe failure to the table.
- **No `aria-label` on the datatable.** A screen reader announced an unlabelled grid.
  Now named from `tableLabel`, falling back to the object's plural label.

### `flex` REMOVED — 2026-08-27

Implemented earlier in the session on a misreading, then removed the same day once the
original component's release notes surfaced. Worth keeping the whole arc, because the
mistake was subtle and cost several rounds of browser testing.

**What Flex means, from the original author's v4.1.0 notes:**

> "When selected, all flexed columns' widths will evenly expand or contract to fill the
> available space... more control over columns that you specifically want to be narrow
> or wide while allowing the other columns to find the best fit."

So **Flex on = this column has no width of its own, share the space. Flex off = keep my
specific width.** The baseline implements exactly that — `setWidth` does
`flex_checked ? 0 : sizes[colNum]` and assigns `initialWidth` in both cases, never
`fixedWidth`. Flex and Width are two expressions of one idea.

**Why it is redundant here.** The baseline's Config Mode wizard MEASURES and stores a
width for every column, so it needed a per-column way to say "not this one". Our editor
never populates Width — it is blank, showing a placeholder of `auto`, unless an admin
types a number. An empty Width field already says everything Flex said.

**What the misreading cost.** Flex was implemented as `initialWidth` when on and
`fixedWidth` when off — resizable versus locked. Two things were wrong:

1. It invented a locked, non-reflowing column the original never had. `fixedWidth` is
   exact and refuses to reflow, so narrowing the window past the sum of the pinned
   columns forces horizontal overflow. Observed in the org.
2. It was a silent regression, recorded here at the time without the consequence being
   noticed: "a width set before this shipped was resizable and is now locked."

**Now:** a Width is ALWAYS `initialWidth` — a starting width that still expands and
contracts with the window or parent container. `fixedWidth` is not used anywhere. A
stored `flex` value is ignored, so old column configs need no migration.

**Lesson.** Three separate accounts of this attribute were given before the right one:
that it matched the reference's resizable/locked model, then that it was about container
reflow, then the correct one. All three were derived from OUR code and the platform
reference. The answer was in the original component's release notes the whole time —
read the source component's own documentation before reinterpreting one of its
attributes.

### Wrapping is on by default

Clipping hides data behind an ellipsis; wrapping reads better. `wrapText` is now
`attributes.wrap !== false`, so the config stores only explicit opt-outs.

Two things this had to respect:

- **Not every type can wrap.** The reference excludes `action`, `boolean`, `button`,
  `button-icon`, `date-local` and row numbers. `wrapText` is not set on those at all,
  so Wrap no longer appears to do something it cannot. DATE maps to `date-local`.
- **Our own custom cells were forcing a clip.** The picklist, multi-picklist and
  lookup display templates each wrapped their value in `slds-truncate`, which
  overrode whatever the standard cell layout wanted. Removed.

It also closes parity gap §2.5.5 for free: the datatable supplies Wrap text / Clip
text in the header menu natively, so runtime per-column control was never missing —
only `hideHeaderActions` suppresses it.

### Long text — editable via a textarea cell, 2026-08-27

`Description` came back from describe as `updateable=true` but `ourIsEditable=false`:
blocked by a rule refusing every non-sortable `TEXTAREA`. Third instance of the same
mistake in two days — refusing a field the platform allows.

Half-right, though. The datatable has no `textarea` cell type, so simply unblocking
it would give a SINGLE-LINE input over a 32,000-character field, flattening every
newline and saving it back that way. Silent data loss on a field whose purpose is
multi-line content.

`fgridLongText` is a fourth custom cell type: `lightning-textarea` as the edit
template, `maxLength` from the field's own describe rather than a guess. Applied only
when the column is editable, like the picklist cells — read-only it is
indistinguishable from text.

**Time renders through `lightning-formatted-time`.** An earlier version of this cell
hand-rolled `Intl.DateTimeFormat` on the belief that no such component existed. It
does. Its documented behaviour — locale formatting, always UTC, offsets ignored — is
exactly what a Time field needs, so the helper, its row field and its tests were all
deleted rather than maintained.

**Rich text stays read-only.** `isHtmlFormatted()` separates the two: Long Text Area
and Rich Text both present as non-sortable `TEXTAREA`, but rich text stores HTML and a
plain textarea would show and re-save raw markup. Blocked until §2.5 gap 4 has a real
editor.

**On the three SLDS warnings this raised.** 22rem, 6rem and an existing 12rem have no
hook equivalent. Rather than keep literals or delete the constraints, each was nudged
to the nearest step on the SLDS sizing scale — 20rem, 5rem, 10rem. Deleting a
constraint to satisfy the linter is what previously let the rows per page control
stretch across an entire grid track; the scale exists so sizes stay consistent, and
using it is better than either extreme.

### Attributes now wired

`column-widths-mode` (with min/max), `resize-column-disabled`, `wrap-table-header`,
`wrap-text-max-lines`, `single-row-selection-mode`, `errors`, `aria-label`,
`displayReadOnlyIcon`, `columnKey`, `step`, `linkify`, plus `onresize` and
`scrollToTop()`.

Two worth calling out:

- **`onresize` now persists dragged widths.** `columns` is rebuilt on every render,
  which resets the datatable's internal width state, so a resize was previously lost
  the moment anything else changed — paging, sorting, a filter. Dragged widths are
  kept by `columnKey` and re-applied as `initialWidth`, dropping any `fixedWidth` so
  a column the user has already dragged stays draggable.
- **`scrollToTop()` fires after a page change.** Moving to page two used to leave the
  viewport mid-table.
- **`wrapTextMaxLines` is table-level, not per column.** It had been offered as a
  per-column `otherAttribs` example, where it did nothing.

### Deliberately not done

- **`disabled-rows` — BUILT 2026-08-26** as a **Disabled records** collection input,
  sitting under Pre-selected records and mirroring it (with a JSON variant for the
  user-defined-object mode). Briefly declined, then reinstated once the real use case
  was named: `Status = Pending`. The Flow decides what unavailable means and passes
  the collection; SLDS greys the rows.

  This is the case the earlier decline got wrong. Filtering ineligible records out
  upstream hides them, and a user then wonders where a record went; greying it says
  why it is not on offer. Rows are matched by the key field, so no new plumbing.

  Unlike `preSelectedRecords` this needs no accessor: it is not user-mutable, so
  there is no local state for an incoming value to fight over. Worth knowing from the
  reference: a row that is both disabled and preselected still counts toward the
  selection limit.
- **`enable-infinite-loading`** is an alternative to pagination, not an addition;
  adopting it means choosing between the two.
- **Column-level `iconName`** (a header icon, distinct from `cellAttributes.iconName`
  which decorates every cell) is left alone by decision — revisit alongside column
  properties. Note this corrects an earlier claim in §2.8 that the datatable has no
  header-icon API: it does, and a filtered-column header marker is therefore
  possible. Pills remain the chosen reporting mechanism.
- Our column config's "Column icon" maps to `cellAttributes.iconName`, so it marks
  every CELL, not the header. The label implies otherwise. Unresolved.

---

## 2.8 Filters: header menu, operators, and pills

Rebuilt twice on 2026-08-25. The first attempt was a collapsible panel holding one
control per filterable column; it was rejected as a design and is gone
(`fgrid_filterPanel` deleted from the repo and the org). What shipped follows list
views and report builder instead.

**Entry point: the column's own header menu.** `column.actions` adds a "Filter…"
item and `onheaderaction` reports which column it came from. Native, costs no
horizontal space — which is the binding constraint in an Experience Cloud column —
and it is the only per-column affordance `lightning-datatable` actually offers.
There is no header-icon API; taking over the header would mean rebuilding column
resizing and the sort affordance by hand.

**Editor: `c/fgrid_filterEditor`, a narrow modal.** Operator plus Value — no Field
picker, because the column you opened the menu on IS the field. A popover anchored
to a header cell is not something the datatable supports, and hand-positioning one
inside a scrolling table lands in the same stacking trap as §3.2.

**Reporting: pills above the table.** This is the half of the feature that was
missing before. Each active filter renders as `Industry is one of Apparel ×`; the
label reopens its editor, the × removes it, and Clear all removes everything. Pills
wrap onto further lines rather than growing sideways. Without them a filter set from
a header menu is invisible the moment the menu closes.

Operators by kind, from `operatorsFor`:

| Kind | Fields | Operators |
| --- | --- | --- |
| text | text, email, phone, url, lookup | equals, not equal to, contains, does not contain, starts with |
| picklist | picklist, multi-select | is one of, is none of |
| number | Currency, Number, Percent | equals, not equal to, <, >, ≤, ≥ |
| date | Date, Datetime | the six comparisons, plus is today / this week / last 30 days / this year |
| boolean | Checkbox | equals True or False |

Plus **is blank / is not blank on every kind except boolean** — a Salesforce
checkbox is never null, so an "is blank" there could never match, and offering it
would be a lie. That is the one deliberate departure from "blanks on every type".

Decisions worth keeping:

- **One filter per column.** The header action edits that column's single filter and
  each column contributes at most one pill.
- **Picklist values combine with OR** ("is one of"); different columns combine with
  AND. `is none of` inverts the whole match, so a row holding any excluded value is
  dropped.
- **Dates compare on the date part only**, so a Datetime at 23:45 still counts as
  that day. A raw string comparison pushes it into the next one — there is a test
  pinning exactly this.
- **Relative dates are operators**, not a separate control, and they carry the
  `{ from, to }` they resolved to when chosen. `filterRows` therefore never consults
  the clock and the range cannot shift under the user mid-session. `resolveDatePreset`
  takes `today` as an argument so it is testable without freezing time.
- **Blankness is judged before type handling**, so every kind agrees on what empty
  means, and every value-bearing operator excludes blank rows — including negated
  ones, where "not equal to X" on an empty field would otherwise match.
- **Apply is disabled** rather than saving a filter with no value.
- **A bare string is still accepted** as a `contains` text filter, so a value stored
  before filters carried operators keeps working.

**Filtering and editing on the same column was never a real limitation** here. That
was an artifact of the old table putting filters in the header menu *in place of*
other actions; they are independent column attributes in Flow Grid.

**The Studio preview filters for real** (2026-08-26). It gets `filterActions: true`,
its own `_previewFilters`, the same `fgrid_filterEditor`, and its own pill bar.

Filtering is offered in the preview even though editing is not, and the asymmetry is
deliberate: filtering needs no writable data, it is the only way an admin can confirm
from the preview which columns they actually marked filterable, and the preview holds
real sample records so the result is the real behaviour rather than dead chrome. The
search box stays inert because searching a six-row sample demonstrates nothing.

The column descriptors are built the same way as the runtime's — including the
`fieldName` / `configKey` / `path` distinction — so the operators and value controls
an admin sees in the Studio are the ones that appear at runtime.

---

## 2.7 Search: word mode vs phrase mode

New property `searchEachWord`, added 2026-08-25. Default ON, shown under Search
only when a search bar is enabled.

**Word mode (on).** The term is split on whitespace and every word must appear in
at least one searchable field, in any column and in any order.

**Phrase mode (off).** The whole term must appear within a single column — the
behaviour before this existed.

The reason word mode is the default: a Contact grid showing FirstName and LastName
as separate columns can never find "Chris Smith" in phrase mode, because that
string is in no single field. Word mode finds it, and a single Full Name column
still matches too, since both words are found within that one field.

A single-word search is identical in both modes. Word mode's tradeoff is that words
may match across different columns, so "Chris Smith" also matches a row whose
FirstName is Chris and whose Company is "Smith Ltd" — normal for a search box, and
the filter row still gives per-column precision. That is what the setting is for.

Pinned by tests in `fgrid_gridModel.test.js`: both modes, both name shapes, word
order, blank terms, and that single-word behaviour did not change.

**Note on the property name.** The stored property is `searchWholePhrase`, not
`searchEachWord`, and it defaults false. Word mode has to be the *absence* of a
stored value, because Flow Builder drops a `false` Boolean and a defaults-on setting
therefore cannot be stored positively — see §4. The editor still shows one positive
checkbox labelled "Search across columns" and inverts it.

---

## 2.6 Incoming data is authoritative — DECIDED 2026-08-25

Agreed rule, wider than the `preSelectedRecords` question that prompted it:

> The record collection feeding the table comes from somewhere upstream. If that
> collection changes, the table updates. **Unsaved changes in the table are
> discarded.** No on-screen warning — the behaviour is documented in the help text
> of the input property.

So on a genuine change to the incoming collection: rebuild the rows, reapply the
preselection over whatever the user had selected, and drop the unsaved inline-edit
overlay (`_editsByKey`). Upstream wins.

**"Genuine" means the content differs, not the array identity.** This is the one
place the implementation must not take the rule literally. Flow reassigns
collection arrays on virtually every re-render, so keying off identity would
discard a user's in-progress edits on unrelated screen activity — which is the
opposite of the intent. Compare a content signature.

Empty vs unset are different: `[]` for `preSelectedRecords` is a deliberate
instruction to deselect everything; `undefined`/`null` means "no opinion, leave
the selection alone", so a flow that ignores the property never disturbs it.

**Bug this also fixes.** `applyPreSelection` currently guards with
`if (this._selectedKeys.length) return` — that asks "is anything selected right
now", not "have I seeded already". A user who deselects everything gets the
preselection silently restored the next time the collection is reassigned. The
signature check replaces that guard.

Sequenced with inline editing, because the overlay being discarded is the thing
inline editing builds.

---

## 3. Known issues

### 3.1 Combobox option padding

The flow picker's dropdown has a left gutter that `lightning-combobox` reserves
for its selected-check icon, inside its shadow DOM. A styling hook
(`--slds-c-listbox-option-spacing-inline-start`) was set but does not exist, and was
removed 2026-12-26. Chris passed the padding as reasonable in the first-pass check.
If it ever needs to change, the fix is a custom listbox rather than
`lightning-combobox`.

### 3.2 Grid Studio modal — canvas bleed-through — FIXED 2026-09-05

**The cause was never CSS. It was where the modal lived in the DOM.**

Flow Builder wraps the property panel in transformed ancestors. A transform creates
both a containing block for `position: fixed` and a new stacking context, so a
z-index on anything *inside* the property editor is scoped to that ancestor and
cannot outrank the canvas beside it. The Studio was hand-rolled `slds-modal` markup
rendered in the editor's own subtree, so it was always inside that trap.

Three attempts failed, and all three were aimed at the wrong thing: an explicit
`z-index`, host elevation via the kit's `setPopoverHostActive`, and an opaque
backdrop. The measurement that made this confusing still stands — the Studio
resolved to `z-index: 1000000` and the canvas highlight to `5`, both in the same
stacking context, so the modal *should* have won outright. It did not, and what bled
was the canvas chip **and** the connector lines.

**What settled it.** A reduced repro reproduced the bleed with **every custom style
removed** — which exonerated the ~190-line stylesheet
completely — and then did **not** bleed once rebuilt on the platform's own SLDS 2
`lightning/modal`, at either `medium` or `large`. A large native modal is wider than
the panel and still did not bleed, which also killed the "it overlaps the canvas
column" theory that had been the documented fallback.

**The fix.** `fgrid_flowGridStudio` extends `LightningModal` and is opened with
`FgridFlowGridStudio.open({ size: "large" })`. The platform renders it in its own
overlay container, outside those transformed ancestors. Deleted along the way: the
`z-index`, the opaque background, the `92vw` width override, the hand-rolled chrome
and its close button, and **both** host elevations (the Studio's and the editor's).

`size="large"` is not a downgrade. SLDS 2 modal sizes are viewport-relative, and
`large` measured at 89% of the viewport against the old 92% — about 90px on a wide
monitor.

**Consequences worth knowing.**

- **Relays are callbacks, not events.** A modal's events do not reach the component
  that opened it, so handlers are passed into `open()`. They are named `notify*`
  rather than `on*`: LWC reserves `on*` property names for event handlers and rejects
  them on `@api`, which is the same rule that makes an `on*` key in `open()` bind an
  event. Invoking passed functions directly also sidesteps the documented requirement
  that modal *events* need LWS enabled — a real distribution risk otherwise.
- **The Studio hands itself to the editor** through `notifyReady`, because `open()`
  returns a promise rather than an instance and the modal cannot be reached with
  `querySelector`. That handle is what keeps `values` flowing down as the editor
  commits and keeps `collectValidity()` reachable during validation.
- **`sfdx-lwc-jest` 7.9.0 ships no `lightning/modal` stub**, despite the component's
  docs describing shorthand selectors for one. It stubs `modalBody`, `modalFooter` and
  `modalHeader` but not the base class. There is a local stub at
  `flowgrid/test/jest-mocks/lightning/modal.js` and a `moduleNameMapper` entry; delete
  both if a later release adds it. Note the stub keeps its pending resolvers in module
  scope, because LWC bridges only `@api` members between a host element and its
  instance — anything else assigned to the host is invisible to `close()`.
- **LWC freezes component prototypes**, so `close()` cannot be spied. Test it through
  the real contract instead: `open()` mounts it and `this.close()` resolves the
  promise.
- **The nested filter dialog compounds dims.** It carries its own 60% wash, which over
  the platform backdrop and Flow Builder's dim underneath went nearly black by the
  third layer. It now takes a `suppressBackdrop` flag, set only by the Studio. The dim
  stays on by default because the runtime grid opens the same dialog straight onto a
  flow screen. It cannot become a `lightning/modal` itself: that component is
  documented for Lightning Experience and standalone apps, and this one has to work in
  an Experience Cloud site.
- **The platform's modal container carries no transform** — established incidentally,
  since the nested dialog's `position: fixed` still resolves against the viewport
  inside it.

**The repro has been deleted — 2026-09-06.** Its purpose was to prove the platform
modal fixes this, and the Studio has run on it since with no bleed, so it was carrying
no further information. Removed from the org and the repo; recoverable from git history
if the question ever reopens. Deleting the `bleedRepro` bundle also required removing
its component from the smoke-test flow and deleting the three flow versions that still
referenced it — Salesforce refuses to delete a bundle any flow version mentions.

No support ticket was filed. Flow Builder's canvas out-painting a `z-index: 1000000`
element in its own stacking context is still arguably a platform defect, but it stopped
blocking us the moment the Studio moved to `lightning/modal`, and reporting it would
have been a courtesy rather than a need.

---

## 4. Things that will bite during testing

- **Deploying an LWC while Flow Builder is open produces a phantom "Something went
  wrong".** The open page keeps the module graph it loaded. If a deploy adds a new
  component or changes another's exports, the next re-render that touches them
  fails and Flow Builder's error boundary fires — with the generic "check your
  component configuration for invalid values" message, which points at the wrong
  thing entirely. It survives until a hard refresh, and it is not a defect.
  Observed 2026-08-25 while selecting a multi-select picklist field, right after
  `fgrid_customDatatable` was deployed for the first time. Hard-refresh after every
  deploy before trusting an error.

  **The same cache also hides changes that DID deploy.** Twice on 2026-08-27 a change
  looked unapplied — a relabelled button, then the whole Title Case sweep — and both
  times the org already had it. Before debugging a change that "did not work", confirm
  what is actually deployed:

  ```
  sf data query --use-tooling-api --query "SELECT FilePath, LastModifiedDate FROM \
    LightningComponentResource WHERE LightningComponentBundle.DeveloperName = '<bundle>'"
  ```

  Add `Source` to the SELECT and grep it for the new string. Note that
  `sf project retrieve start --output-dir` silently retrieved NOTHING in this project
  on both attempts, so the Tooling API query is the reliable check.

- **`FlowGrid_Smoke_Test` is no longer in the repo.** Removed 2026-08-27. It was only
  ever a snapshot for version control, never a deployable artifact: it contains the
  ORIGINAL datatable element for side-by-side comparison, whose `official` parameter
  fails validation on the way back in, so it broke any whole-package deploy.

  ```
  official (Screen Component) - The value in "official" is either missing or
  contains multiple fields. Enter a single value.
  ```

  The flow still exists and is maintained IN THE ORG, which is where it is edited and
  where §1.1 and §1.3 expect to find it. Nothing was deleted from the org — only the
  stale file. `flowgrid/force-app` now deploys as a whole.
- **A draft flow cannot be launched.** The row-action picker only lists active
  flows for this reason. `FlowGrid_Edit_Account` is deployed Active.
- **Relationship columns need the Flow to query them.** Flow's "automatically
  store all fields" covers direct fields only, so `Owner.Alias` renders blank
  unless the Get Records element selected it explicitly. Not a grid bug.
- **Autolaunched flows run in system context** by default, ignoring the running
  user's object and field permissions. That is the flow's own configuration, and
  a row action makes it easy to hand a user a button that does more than their
  profile allows.
- **Contract changes are blocked by flows that use the component.** An output
  property cannot be deleted, and an input default cannot be changed, while any
  flow version references the component — including inactive drafts, and versions
  accumulate. `sf project deploy` with a destructive manifest fails on Flow and
  FlowDefinition with "insufficient access rights on cross-reference id"; deleting
  each version by id through the Tooling API works:
  `sf data delete record --use-tooling-api -s Flow -i <versionId>`. Version ids
  come from `SELECT Id, VersionNumber, Definition.DeveloperName FROM Flow`.
  Also note LWC requires every property in `targetConfigs` to have a matching
  `@api`, so the contract and the JS have to change together.
- **Flow Builder does not persist a `false` Boolean input parameter. It drops it.**
  The most expensive thing in this file: four attempts, three wrong diagnoses.
  Verified, not inferred — reading a saved flow's element with
  `SELECT Metadata FROM Flow` via the Tooling API showed only
  `showHeader/showSearchBar/showRecordCount/showSelectedCount/showPagination`, all
  `true`, and **no `false` anywhere in the flow**. Confirmed fixed 2026-08-25.

  The consequence: **a setting that must default ON cannot be stored positively.**
  The editor writes `false`, nothing is stored, and on reopen the absence reads back
  as the default — so the checkbox is uncheckable. No editor-side fix can help;
  removing `default="true"` from the contract does not help either.

  Why it looked like one broken checkbox: every other Boolean defaults **false**, so
  for them "not stored" and "false" render identically. They were equally
  unpersisted, just invisibly. `showBorder` was simply the only defaults-on Boolean
  in the Table Display section.

  **The fix is to store the negative.** `hideBorder`, `hideNameFieldLink`,
  `hideNoneOption` and `searchWholePhrase` replaced their positive counterparts on
  2026-08-25. The editor keeps the positive label and inverts on read and write via
  `invert: true` in `fgrid_propertySchema`, so nothing changed for the admin. This is
  the same reason `hideHeaderActions` and `suppressCurrencyConversion` were already
  framed negatively — the pattern was there, it just was not understood as load-bearing.

  **Rule for any new Boolean: if it should default ON, name it negatively, and give
  it a negative LABEL too.**

  That second half was learned the hard way. Renaming the properties was necessary
  but not sufficient: the first version kept positive labels ("Show a border around
  the grid") and inverted for display with an `invert: true` flag in the schema. It
  did not work, and it re-created the original bug — `dataset.invert` is a string,
  so when the attribute did not render, `inverted` evaluated false and unchecking
  published `false` all over again. The inversion layer was deleted.

  The shape that works is the plainest one, identical to `showRecordCount`:
  `Boolean` with `default="false"` in the contract, `@api hideX = false` at runtime,
  a plain checkbox descriptor, no `DEFAULTS` entry, and a label that states the
  negative. No display translation anywhere. `hideHeaderActions` and
  `suppressCurrencyConversion` had always been this shape, which is why they always
  worked.

  Accepted consequence: a defaults-on setting cannot show a positive label. Current
  labels are "Do not link the Name field", "Hide --None-- in editable picklists" and
  "Limit search to a single column", all confirmed 2026-08-26.
- **The grid draws no border of its own.** `showBorder`/`hideBorder` and its CSS were
  removed entirely on 2026-08-26: the standard datatable does not offer it, and SLDS
  handles the table's own edges. The property left a faint outline visible at the
  grid's corners. Removing it from `targetConfigs` deployed cleanly with the smoke
  test flow in place, because no flow had ever stored the property — no flow version
  deletion was needed.
- **Property defaults cannot be removed once a flow references them.** Salesforce
  refuses to drop a default that an existing flow version uses — an empty string
  counts as removal, and flow versions are immutable. The removals above deployed
  cleanly only because no flow referenced those properties at the time. If this
  bites, delete the blocking flow versions by id through the Tooling API (see
  below).
- **The grid re-reads the actioned row after every flow action.** One query does
  three jobs: a record that has gone means the flow deleted it, a record returned
  when the flow handed nothing back supplies the refresh, and a record returned
  when the flow *did* hand something back is ignored — the flow's version may be
  an unsaved edit, and the database would overwrite it with stale values. This is
  what lets a flow take only the record Id, do its own DML, and still have the
  table reflect it.
- **Nothing is saved unless a flow does DML.** A screen or autolaunched flow's
  SObject variable is an in-memory value: editing `record.Name` changes the
  variable, not the database. Only a record-triggered before-save flow persists
  `$Record` implicitly. Flow Grid never writes either — it updates its working
  collection and publishes it — so an edit shows in the grid and vanishes on
  reload unless something commits it. Either give the launched flow its own
  Update Records, or add one to the calling flow fed from `outputEditedRecords`
  (only what changed) or `outputRemainingRecords` (the whole working set with
  edits applied). Do not do both, or the record is updated twice.
- **`fToggleChange` is not needed.** The grid owns its collection, so there is no
  reactive round-trip to force and no custom checkbox field required on your
  objects. The one real gap is DML the flow performs without returning the
  record — the grid cannot see database writes. Either have the flow return the
  record, or ask for a refetch-after-flow option.
- **Jest worker segfaults** intermittently on Node 24. `--runInBand` is reliable;
  the kit pins Node >= 22.12 if it becomes noisy.

---

## 5. Where things live

```
flowgrid/force-app/main/default/
  classes/     FlowGridController + Column/Preview/Flow/Record services
  flows/       FlowGrid_Edit_Account (screen), FlowGrid_Set_Rating (autolaunched)
  lwc/
    fgrid_flowGrid           runtime grid
    fgrid_flowGridEditor     the CPE, only writer to Flow Builder
    fgrid_flowGridStudio     two-pane modal with live preview
    fgrid_propertySchema     every control defined once
    fgrid_propertyControls   renders a section; used by panel and Studio
    fgrid_flowActionConfig   flow + variable discovery
    fgrid_columnConfig       per-column attributes
    fgrid_iconPicker         SLDS icon picker
    fgrid_gridModel          columns, rows, sort/search/filter/paginate
  permissionsets/            FlowGrid_Apex_Execute
vendor/flow-config-editor-kit/   pinned at 6443e41, unmodified
```

`npm run verify` runs Prettier, ESLint and Jest.
