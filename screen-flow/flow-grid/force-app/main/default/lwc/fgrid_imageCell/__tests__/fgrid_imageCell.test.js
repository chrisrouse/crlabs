import { createElement } from "lwc";
import FgridImageCell from "c/fgrid_imageCell";
import FgridImagePreview from "c/fgrid_imagePreview";

function mount(props = {}) {
    const element = createElement("c-fgrid-image-cell", { is: FgridImageCell });
    Object.assign(element, { url: "/resource/Logo", alt: "Acme", label: "Logo", size: "medium", ...props });
    document.body.appendChild(element);
    return element;
}

describe("c-fgrid-image-cell", () => {
    afterEach(() => {
        jest.restoreAllMocks();
        while (document.body.firstChild) {
            document.body.removeChild(document.body.firstChild);
        }
    });

    it("draws the picture at the column's size, named by its alt text", () => {
        const element = mount({ size: "large" });
        const img = element.shadowRoot.querySelector("img");
        expect(img.getAttribute("src")).toBe("/resource/Logo");
        expect(img.alt).toBe("Acme");
        expect(img.className).toContain("thumb_large");
    });

    it("falls back to the column label, then Image, for the alt text", () => {
        expect(mount({ alt: null }).shadowRoot.querySelector("img").alt).toBe("Logo");
        expect(mount({ alt: null, label: null }).shadowRoot.querySelector("img").alt).toBe("Image");
    });

    it("draws nothing without an address", () => {
        const element = mount({ url: null });
        expect(element.shadowRoot.querySelector("img")).toBeNull();
        expect(element.shadowRoot.querySelector(".unavailable")).toBeNull();
    });

    it("shows Image unavailable when the picture fails to load", async () => {
        const element = mount();
        element.shadowRoot.querySelector("img").dispatchEvent(new CustomEvent("error"));
        await Promise.resolve();
        expect(element.shadowRoot.querySelector("img")).toBeNull();
        expect(element.shadowRoot.querySelector(".unavailable").textContent).toContain("Image unavailable");
    });

    it("tries again when the address changes", async () => {
        const element = mount();
        element.shadowRoot.querySelector("img").dispatchEvent(new CustomEvent("error"));
        await Promise.resolve();
        element.url = "/resource/Other";
        await Promise.resolve();
        expect(element.shadowRoot.querySelector("img").getAttribute("src")).toBe("/resource/Other");
    });

    it("opens the larger preview when clicked", () => {
        const open = jest.spyOn(FgridImagePreview, "open").mockResolvedValue(undefined);
        const element = mount();
        element.shadowRoot.querySelector("button").click();
        expect(open).toHaveBeenCalledWith(
            expect.objectContaining({ url: "/resource/Logo", alt: "Acme", size: "large" })
        );
    });
});
