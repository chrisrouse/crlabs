/* The grid and the real file builder together: nothing between them is mocked. */
import { createElement } from "lwc";
import { loadScript } from "lightning/platformResourceLoader";
import FgridFlowGrid from "c/fgrid_flowGrid";
import { readXlsx } from "../../fgrid_export/__tests__/readXlsx";

jest.mock(
    "@salesforce/apex/FlowGridController.getGridMetadata",
    () => {
        // eslint-disable-next-line no-undef
        const { createApexTestWireAdapter } = require("@salesforce/wire-service-jest-util");
        return { default: createApexTestWireAdapter(jest.fn()) };
    },
    { virtual: true }
);
// eslint-disable-next-line no-undef
const writeXlsxFile = require("../../../staticresources/fgridWriteExcelFile.js");

const record = (number, Industry, Amount) => ({ Id: `001x${number}`, Name: `Account ${number}`, Industry, Amount });

it("the Excel file matches the grouped grid", async () => {
    loadScript.mockImplementation(async () => {
        window.writeXlsxFile = writeXlsxFile;
    });
    const parts = [];
    const RealBlob = global.Blob;
    global.Blob = class extends RealBlob {
        constructor(content, options) {
            super(content, options);
            parts.push(content[0]);
        }
    };
    const saved = new Promise((resolve) => {
        URL.createObjectURL = () => "blob:x";
        jest.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(resolve);
    });

    const element = createElement("c-fgrid_flow-grid", { is: FgridFlowGrid });
    Object.assign(element, {
        objectApiName: "Account",
        columnFields: '["Name","Industry","Amount"]',
        records: [record(1, "Retail", 10.5), record(2, "Energy", 20), record(3, "Retail", 30), record(4, null, 5)],
        groupByField: "Industry",
        columnConfig: JSON.stringify({ Amount: { type: "currency", total: "Sum" } }),
        headerActions: JSON.stringify([{ type: "Export" }])
    });
    document.body.appendChild(element);
    element.shadowRoot.querySelector("lightning-button.grid__header-action").click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    const dialog = document.body.lastChild;
    [...dialog.shadowRoot.querySelectorAll("lightning-button")].find(({ label }) => label === "Download").click();
    await saved;
    global.Blob = RealBlob;

    const grid = element.shadowRoot.querySelector("c-fgrid_custom-datatable");
    const amount = grid.columns.find((column) => column.fgridField === "Amount");
    const onScreen = grid.data.map((row) => {
        return row.fgridRowKind
            ? [row.fgridGroupLabel, undefined, undefined, row[`fgridTotal__${amount.columnKey}`]]
            : [undefined, row.Name, row.Industry ?? undefined, row.Amount];
    });
    expect(onScreen).toHaveLength(8);

    const { rows } = readXlsx(parts.at(-1));
    const inFile = rows.map(({ cells }) => ["A", "B", "C", "D"].map((letter) => cells[letter]?.value));
    expect(inFile[0]).toEqual(["Group", ...grid.columns.slice(1).map((column) => column.label)]);
    expect(inFile.slice(1)).toEqual(onScreen);
});
