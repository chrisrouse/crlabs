/* Test helper: reads an .xlsx back without a spreadsheet library. */
/* global require, Buffer */
const { inflateRawSync } = require("zlib");

/** Every file in the zip, by path, as text. */
function unzip(buffer) {
    const data = Buffer.from(buffer);
    const files = {};
    let at = data.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6]));
    const count = data.readUInt16LE(at + 10);
    at = data.readUInt32LE(at + 16);
    for (let index = 0; index < count; index++) {
        const method = data.readUInt16LE(at + 10);
        const size = data.readUInt32LE(at + 20);
        const nameLength = data.readUInt16LE(at + 28);
        const name = data.toString("utf8", at + 46, at + 46 + nameLength);
        const local = data.readUInt32LE(at + 42);
        const start = local + 30 + data.readUInt16LE(local + 26) + data.readUInt16LE(local + 28);
        const body = data.subarray(start, start + size);
        files[name] = (method === 8 ? inflateRawSync(body) : body).toString("utf8");
        at += 46 + nameLength + data.readUInt16LE(at + 30) + data.readUInt16LE(at + 32);
    }
    return files;
}

/** Formats Excel numbers rather than spells out. */
const BUILT_IN = { 3: "#,##0", 4: "#,##0.00", 9: "0%", 10: "0.00%" };

const parse = (xml) => new DOMParser().parseFromString(xml, "text/xml");
const all = (node, tag) => [...node.getElementsByTagName(tag)];

/** The first sheet: its rows, with each cell's value, number format and boldness. */
export function readXlsx(buffer) {
    const files = unzip(buffer);
    const strings = files["xl/sharedStrings.xml"]
        ? all(parse(files["xl/sharedStrings.xml"]), "si").map((node) => node.textContent)
        : [];
    const styles = parse(files["xl/styles.xml"]);
    const formats = Object.fromEntries(
        all(styles, "numFmt").map((node) => [node.getAttribute("numFmtId"), node.getAttribute("formatCode")])
    );
    const bold = all(all(styles, "fonts")[0], "font").map((font) => all(font, "b").length > 0);
    const looks = all(all(styles, "cellXfs")[0], "xf").map((node) => ({
        format: formats[node.getAttribute("numFmtId")] ?? BUILT_IN[node.getAttribute("numFmtId")],
        bold: bold[Number(node.getAttribute("fontId") || 0)]
    }));
    const sheetXml = files["xl/worksheets/sheet1.xml"];
    const rows = all(parse(sheetXml), "row").map((row) => {
        const cells = {};
        all(row, "c").forEach((cell) => {
            const raw = all(cell, "v")[0]?.textContent ?? all(cell, "is")[0]?.textContent;
            if (raw === undefined) {
                return;
            }
            const type = cell.getAttribute("t");
            let value = Number(raw);
            if (type === "s") {
                value = strings[Number(raw)];
            } else if (type === "b") {
                value = raw === "1";
            } else if (type) {
                value = raw;
            }
            cells[cell.getAttribute("r").replace(/\d/g, "")] = {
                value,
                ...looks[Number(cell.getAttribute("s") || 0)]
            };
        });
        return { level: Number(row.getAttribute("outlineLevel") || 0), cells };
    });
    return { rows, sheetXml, workbookXml: files["xl/workbook.xml"] };
}
