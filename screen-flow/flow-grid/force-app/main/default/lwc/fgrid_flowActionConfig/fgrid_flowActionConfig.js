/**
 * Configures the Flow row action: which flow to launch, and what to call the
 * variables it should receive.
 *
 * The flow itself is picked from a list of active, non-template, launchable
 * flows. The two variable names are typed.
 *
 * There is no separate "read the result from" mapping: the launched flow returns
 * its edited record in the same variable it was handed, which is how a Flow
 * SObject variable marked for both input and output behaves.
 *
 * Variable names were briefly discovered from the flow and offered as dropdowns.
 * That read well but accumulated scaffolding around the mechanism rather than the
 * task — a refresh button, version-mismatch warnings, stale-mapping flags — so it
 * was cut back to plain text. The grid produces exactly two values a flow can
 * receive, the row's record and the row's Id, and naming the target variable is
 * all the mapping this needs.
 *
 * Discovery still runs at RUNTIME, in `c/fgrid_flowGrid`, to drop names the flow
 * does not declare. That is not for convenience: the mapping properties carry
 * platform defaults that cannot be removed, so without it a flow declaring
 * neither variable is handed both and fails.
 */
import { LightningElement, api, wire } from "lwc";
import getFlows from "@salesforce/apex/FlowGridController.getFlows";

const MISSING_VARIABLE_MESSAGE =
    "Enter a Record Input Variable, a Record ID Input Variable, or both, so the launched flow knows which row was clicked.";
const MISSING_SELECTION_VARIABLE_MESSAGE =
    "Enter a Record Input Variable, a Record ID Input Variable, or both, so the launched flow knows which records are selected.";

const RECORD_HELP =
    "Passes the entire record into the launched flow — enter the variable's API name, or leave blank to omit it. Mark the variable available for output as well if the flow should hand the edited record back, including unsaved changes; input only means the grid re-reads the row from the database instead. With a user-defined object, declare it as a Text variable: the row is sent as JSON, and JSON is what the flow should return.";
const SELECTION_RECORD_HELP =
    "Passes the selected record(s) into the launched flow — enter the variable's API name, or leave blank to omit it. A collection variable gets every selected record; a single record variable gets one only when exactly one is selected. Mark it available for output as well if the flow should hand the edited records back; input only means the grid re-reads them from the database instead. With a user-defined object, declare it as a Text variable: the selected records are sent as one JSON array, and JSON is what the flow should return.";
const ID_HELP =
    "Passes the record Id into the launched flow — enter the variable's API name, or leave blank to omit it. Input only is enough, since nothing is read back from it. Suits a flow that re-queries or updates the record itself.";
const SELECTION_ID_HELP =
    "Passes the selected record Id(s) into the launched flow — enter the variable's API name, or leave blank to omit it. A Text collection gets every selected Id; a single Text variable gets one only when exactly one record is selected. Input only is enough, since nothing is read back from it.";

export default class FgridFlowActionConfig extends LightningElement {
    @api label = "Flow to launch";
    @api help;
    @api required = false;

    @api flowApiName;
    @api recordVariable;
    @api idVariable;
    /** True for a header action, which launches its flow for the selected records. */
    @api forSelection = false;

    get recordVariableHelp() {
        return this.forSelection ? SELECTION_RECORD_HELP : RECORD_HELP;
    }

    get idVariableHelp() {
        return this.forSelection ? SELECTION_ID_HELP : ID_HELP;
    }

    _flows = [];
    _flowsError;

    @wire(getFlows)
    wiredFlows({ data, error }) {
        if (data) {
            this._flows = data;
            this._flowsError = undefined;
        } else if (error) {
            this._flows = [];
            this._flowsError = "Could not load the list of flows.";
        }
    }

    /* ------------------------------------------------------------------ *
     * Flow selection
     * ------------------------------------------------------------------ */

    get flowOptions() {
        return this._flows
            .filter((flow) => flow.launchMode)
            .map((flow) => ({ label: flow.label || flow.apiName, value: flow.apiName }));
    }

    get hasFlows() {
        return this.flowOptions.length > 0;
    }

    get selectedFlow() {
        return this._flows.find((flow) => flow.apiName === this.flowApiName) || null;
    }

    get hasFlowSelected() {
        return Boolean(this.flowApiName);
    }

    /**
     * Flow Builder on the chosen flow's latest version, as a native screen
     * action's Open Referenced Flow opens it. Relative, so it works in any org;
     * null until the flow list has loaded the version Id.
     */
    get flowBuilderUrl() {
        const versionId = this.selectedFlow?.latestVersionId;
        return versionId
            ? `/builder_platform_interaction/flowBuilder.app?flowId=${encodeURIComponent(versionId)}`
            : null;
    }

    /**
     * Either name will do, but one is needed: with neither, the launched flow is
     * never told which row was clicked. So both are required while both are
     * blank, and neither once one is filled in.
     */
    get variablesRequired() {
        return this.hasFlowSelected && !this.normalize(this.recordVariable) && !this.normalize(this.idVariable);
    }

    /**
     * Read by c-fgrid_property-controls, whose validity sweep blocks saving the
     * screen while this is set. Empty when the configuration is complete.
     */
    @api
    get validationMessage() {
        if (!this.variablesRequired) {
            return "";
        }
        return this.forSelection ? MISSING_SELECTION_VARIABLE_MESSAGE : MISSING_VARIABLE_MESSAGE;
    }

    /** Shows the required markers' error on the two fields, as Flow Builder validates. */
    @api
    reportValidity() {
        const inputs = [...this.template.querySelectorAll("lightning-input[data-property]")];
        return inputs.map((input) => input.reportValidity()).every(Boolean);
    }

    get isHeadlessFlow() {
        return this.selectedFlow?.launchMode === "Headless";
    }

    get launchModeNote() {
        if (!this.selectedFlow?.launchMode) {
            return null;
        }
        return this.isHeadlessFlow
            ? "Autolaunched: runs immediately with no screen. Its outputs are read back into the grid."
            : "Screen flow: opens in a modal for the user to complete.";
    }

    get hasLaunchModeNote() {
        return Boolean(this.launchModeNote);
    }

    get errorMessage() {
        return this._flowsError;
    }

    get hasError() {
        return Boolean(this._flowsError);
    }

    /* ------------------------------------------------------------------ *
     * Handlers
     * ------------------------------------------------------------------ */

    handleFlowChange(event) {
        const value = event.detail.value;
        const chosen = this._flows.find((flow) => flow.apiName === value);
        this.publish("rowActionFlowApiName", value || null);
        // Stored so the runtime picks its launch path without another lookup.
        this.publish("rowActionFlowLaunchMode", chosen?.launchMode || null);
        // The previous names referred to a different flow's variables.
        this.publish("rowActionFlowRecordVariable", null);
        this.publish("rowActionFlowIdVariable", null);
    }

    handleVariableChange(event) {
        this.publish(event.target.dataset.property, this.normalize(event.target.value));
    }

    normalize(value) {
        const trimmed = String(value ?? "").trim();
        return trimmed === "" ? null : trimmed;
    }

    publish(property, value) {
        this.dispatchEvent(
            new CustomEvent("propertychange", {
                detail: { property, value, dataType: "String" }
            })
        );
    }
}
