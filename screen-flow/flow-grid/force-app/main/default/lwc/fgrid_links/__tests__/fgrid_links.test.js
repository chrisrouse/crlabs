import { linkTargetFor, retargetRichText, textParts } from "c/fgrid_links";

describe("c/fgrid_links", () => {
    it("maps the grid's setting to an anchor target", () => {
        expect(linkTargetFor(true)).toBe("_self");
        expect(linkTargetFor(false)).toBe("_blank");
    });

    it("splits text into words, line breaks and links as lightning-formatted-text does", () => {
        const parts = textParts("See https://status.salesforce.com for up-time.\nMail a@b.co", true, "_self");
        expect(parts.map((part) => (part.isLink ? `[${part.value}]` : part.isNewline ? "|" : part.value))).toEqual([
            "See ",
            "[https://status.salesforce.com]",
            " for up-time.",
            "|",
            "Mail ",
            "[a@b.co]"
        ]);
        expect(parts[1]).toEqual(expect.objectContaining({ href: "https://status.salesforce.com", target: "_self" }));
        expect(parts[5]).toEqual(expect.objectContaining({ href: "mailto:a@b.co", target: null }));
        expect(new Set(parts.map((part) => part.key)).size).toBe(parts.length);
    });

    it("links nothing when linkify is off, but keeps line breaks", () => {
        const parts = textParts("www.acme.com\nnext", false, "_self");
        expect(parts.some((part) => part.isLink)).toBe(false);
        expect(parts.filter((part) => part.isNewline)).toHaveLength(1);
        expect(textParts(null, true, "_self")).toEqual([]);
    });

    it("never links a javascript: address", () => {
        const script = ["javascript", "alert(1)"].join(":");
        expect(textParts(script, true, "_self").some((part) => part.isLink)).toBe(false);
    });

    it("leaves mail links and existing link text alone in rich text", () => {
        const html = '<p><a href="mailto:a@b.co">a@b.co</a> <a href="https://x.test">www.x.test</a></p>';
        expect(retargetRichText(html, true, "_self")).toBe(
            '<p><a href="mailto:a@b.co">a@b.co</a> <a href="https://x.test" target="_self" rel="noopener">www.x.test</a></p>'
        );
        expect(retargetRichText("", true, "_self")).toBe("");
        expect(retargetRichText(null, true, "_self")).toBeNull();
    });
});
