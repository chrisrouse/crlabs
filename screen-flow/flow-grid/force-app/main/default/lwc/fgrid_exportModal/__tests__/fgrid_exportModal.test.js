import FgridExportModal from "c/fgrid_exportModal";

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

async function open(props = {}) {
    const result = FgridExportModal.open({
        offersSelected: true,
        selectedCount: 2,
        totalCount: 173,
        formats: ["Excel", "CSV"],
        fileName: "Accounts 2026-12-28",
        ...props
    });
    const element = document.body.lastChild;
    await flush();
    return { element, result };
}
const radio = (element, value) => element.shadowRoot.querySelector(`input[value="${value}"]`);
const textOf = (element) =>
    [...element.shadowRoot.querySelectorAll(".slds-form-element__label")].map((label) => label.textContent.trim());
const nameInput = (element) => element.shadowRoot.querySelector("lightning-input");
const extension = (element) => element.shadowRoot.querySelector(".export__extension").textContent;
const press = (element, label) =>
    [...element.shadowRoot.querySelectorAll("lightning-button")].find((button) => button.label === label).click();

async function pick(element, value) {
    radio(element, value).click();
    await flush();
}
async function rename(element, value) {
    nameInput(element).value = value;
    nameInput(element).dispatchEvent(new CustomEvent("change"));
    await flush();
}

afterEach(() => {
    while (document.body.firstChild) {
        document.body.removeChild(document.body.firstChild);
    }
});

it("starts on the selected records and the first format, with counts", async () => {
    const { element, result } = await open();
    expect(textOf(element)).toEqual(expect.arrayContaining(["Selected records (2)", "All records (173)"]));
    expect(radio(element, "Selected").checked).toBe(true);
    expect(radio(element, "Excel").checked).toBe(true);
    expect(nameInput(element).value).toBe("Accounts 2026-12-28");
    press(element, "Download");
    await expect(result).resolves.toEqual({ rows: "Selected", format: "Excel", fileName: "Accounts 2026-12-28" });
});

it("starts on all records with none selected, and grays out Selected", async () => {
    const { element } = await open({ selectedCount: 0 });
    expect(radio(element, "All").checked).toBe(true);
    expect(radio(element, "Selected").disabled).toBe(true);
});

it("grays out All when the search matches nothing", async () => {
    const { element } = await open({ totalCount: 0 });
    expect(radio(element, "All").disabled).toBe(true);
    expect(radio(element, "Selected").disabled).toBe(false);
});

it("returns what the user picks and types", async () => {
    const { element, result } = await open();
    await pick(element, "All");
    expect(extension(element)).toBe(".xlsx");
    await pick(element, "CSV");
    expect(extension(element)).toBe(".csv");
    await rename(element, "Mine");
    press(element, "Download");
    await expect(result).resolves.toEqual({ rows: "All", format: "CSV", fileName: "Mine" });
});

it("asks nothing that has only one answer", async () => {
    const { element, result } = await open({ offersSelected: false, selectedCount: 1, formats: ["CSV"] });
    expect(element.shadowRoot.querySelectorAll('input[type="radio"]')).toHaveLength(0);
    press(element, "Download");
    await expect(result).resolves.toMatchObject({ rows: "All", format: "CSV" });
});

it("won't download without a file name", async () => {
    const { element } = await open();
    await rename(element, "   ");
    const download = [...element.shadowRoot.querySelectorAll("lightning-button")].at(-1);
    expect(download).toMatchObject({ label: "Download", disabled: true });
});

it("returns nothing when canceled", async () => {
    const { element, result } = await open();
    press(element, "Cancel");
    await expect(result).resolves.toBeUndefined();
});
