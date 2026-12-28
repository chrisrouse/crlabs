import { api } from "lwc";
import LightningModal from "lightning/modal";

/**
 * Asks what to export. Closes with `{ rows: "Selected"|"All", format, fileName }`,
 * or with nothing when canceled. A question with one answer isn't asked.
 */
export default class FgridExportModal extends LightningModal {
    /** Whether the grid lets the user select rows at all. */
    @api offersSelected = false;
    @api selectedCount = 0;
    @api totalCount = 0;
    /** "Excel", "CSV" or both; the first is the starting choice. */
    @api formats = [];
    /** The starting file name, without its extension. */
    @api fileName;

    _rows;
    _format;
    _name;

    get currentRows() {
        return this._rows ?? (this.offersSelected && this.selectedCount ? "Selected" : "All");
    }

    get currentFormat() {
        return this._format ?? this.formats[0];
    }

    get currentName() {
        return this._name ?? this.fileName;
    }

    get questions() {
        const rows = this.offersSelected
            ? [
                  this.recordsOption("Selected", "Selected records", this.selectedCount),
                  this.recordsOption("All", "All records", this.totalCount)
              ]
            : [];
        const formats = this.formats.map((format) => ({
            value: format,
            label: format,
            checked: format === this.currentFormat,
            disabled: false
        }));
        return [
            { name: "rows", label: "Records", options: rows },
            { name: "format", label: "File Format", options: formats }
        ].filter((question) => question.options.length > 1);
    }

    recordsOption(value, label, count) {
        return { value, label: `${label} (${count})`, checked: value === this.currentRows, disabled: !count };
    }

    get extension() {
        return this.currentFormat === "CSV" ? ".csv" : ".xlsx";
    }

    get nameMissing() {
        return !String(this.currentName ?? "").trim();
    }

    handlePick(event) {
        const { name, value } = event.target;
        if (name === "rows") {
            this._rows = value;
        } else {
            this._format = value;
        }
    }

    handleName(event) {
        this._name = event.target.value;
    }

    handleCancel() {
        this.close();
    }

    handleDownload() {
        this.close({ rows: this.currentRows, format: this.currentFormat, fileName: this.currentName });
    }
}
