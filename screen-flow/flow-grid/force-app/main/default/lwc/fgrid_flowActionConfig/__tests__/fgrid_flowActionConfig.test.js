import { createElement } from "lwc";
import FgridFlowActionConfig from "c/fgrid_flowActionConfig";
import getFlows from "@salesforce/apex/FlowGridController.getFlows";

jest.mock(
    "@salesforce/apex/FlowGridController.getFlows",
    () => {
        // eslint-disable-next-line no-undef
        const { createApexTestWireAdapter } = require("@salesforce/wire-service-jest-util");
        return { default: createApexTestWireAdapter(jest.fn()) };
    },
    { virtual: true }
);

const FLOWS = [
    {
        apiName: "FlowGrid_Edit_Account",
        label: "Flow Grid Edit Account",
        launchMode: "Screen",
        activeVersionId: "301A",
        latestVersionId: "301B"
    }
];

async function mount(flowApiName, variables = {}) {
    const element = createElement("c-fgrid-flow-action-config", { is: FgridFlowActionConfig });
    element.flowApiName = flowApiName;
    Object.assign(element, variables);
    document.body.appendChild(element);
    getFlows.emit(FLOWS);
    await Promise.resolve();
    return element;
}

describe("c-fgrid-flow-action-config", () => {
    afterEach(() => {
        while (document.body.firstChild) {
            document.body.removeChild(document.body.firstChild);
        }
    });

    it("links to the chosen flow's latest version in Flow Builder, in a new tab", async () => {
        const element = await mount("FlowGrid_Edit_Account");
        const link = element.shadowRoot.querySelector("a.flowconfig__open");
        expect(link.getAttribute("href")).toBe("/builder_platform_interaction/flowBuilder.app?flowId=301B");
        expect(link.getAttribute("target")).toBe("_blank");
        expect(link.textContent.trim()).toBe("Open Referenced Flow");
    });

    it("offers no link before a flow is chosen", async () => {
        const element = await mount(null);
        expect(element.shadowRoot.querySelector("a.flowconfig__open")).toBeNull();
    });

    describe("the two variable names", () => {
        const required = (element) =>
            [...element.shadowRoot.querySelectorAll("lightning-input[data-property]")].map((input) => input.required);

        it("requires both, and reports it, while both are blank", async () => {
            const element = await mount("FlowGrid_Edit_Account");
            expect(required(element)).toEqual([true, true]);
            expect(element.validationMessage).toMatch(/Record Input Variable, a Record ID Input Variable, or both/);
        });

        it("requires neither once the record variable is filled in", async () => {
            const element = await mount("FlowGrid_Edit_Account", { recordVariable: "record" });
            expect(required(element)).toEqual([false, false]);
            expect(element.validationMessage).toBe("");
        });

        it("requires neither once the Id variable is filled in", async () => {
            const element = await mount("FlowGrid_Edit_Account", { idVariable: "recordId" });
            expect(required(element)).toEqual([false, false]);
            expect(element.validationMessage).toBe("");
        });

        it("treats a name of only spaces as blank", async () => {
            const element = await mount("FlowGrid_Edit_Account", { recordVariable: "   " });
            expect(element.validationMessage).not.toBe("");
        });

        it("asks for nothing before a flow is chosen", async () => {
            const element = await mount(null);
            expect(element.validationMessage).toBe("");
        });
    });

    describe("for header actions", () => {
        const help = (element, property) =>
            element.shadowRoot.querySelector(`lightning-input[data-property="${property}"]`).fieldLevelHelp;

        it("talks about the selected record(s), not a clicked row", async () => {
            const element = await mount("FlowGrid_Edit_Account", { forSelection: true });

            expect(help(element, "rowActionFlowRecordVariable")).toMatch(/^Passes the selected record\(s\)/);
            expect(help(element, "rowActionFlowIdVariable")).toMatch(/^Passes the selected record Id\(s\)/);
            expect(element.validationMessage).toBe(
                "Enter a Record Input Variable, a Record ID Input Variable, or both, so the launched flow knows which records are selected."
            );
        });

        it("keeps the row wording for row actions", async () => {
            const element = await mount("FlowGrid_Edit_Account");

            expect(help(element, "rowActionFlowRecordVariable")).toMatch(/^Passes the entire record/);
            expect(element.validationMessage).toMatch(/which row was clicked\.$/);
        });
    });
});
