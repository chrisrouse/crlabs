import { LightningElement, api } from "lwc";
import FgridImagePreview from "c/fgrid_imagePreview";

const SIZE_CLASSES = {
    small: "thumb thumb_small",
    medium: "thumb thumb_medium",
    large: "thumb thumb_large"
};

/**
 * An Image column's cell: the picture as a thumbnail, which opens a larger
 * preview when clicked.
 *
 * `url` arrives already extracted and checked (imageOf in c/fgrid_gridModel),
 * so a blank or unsafe value is null and the cell stays empty. A picture that
 * fails to load shows "Image unavailable" instead of the browser's broken-image
 * icon. Images from outside Salesforce load only if their site is listed in
 * Setup > Trusted URLs with image access; otherwise they fail the same way.
 */
export default class FgridImageCell extends LightningElement {
    @api alt;
    @api label;
    @api size;

    failed = false;

    _url = null;

    @api
    get url() {
        return this._url;
    }
    set url(value) {
        this._url = value || null;
        // A new picture gets a fresh chance to load.
        this.failed = false;
    }

    get hasUrl() {
        return Boolean(this._url);
    }

    get imageClass() {
        return SIZE_CLASSES[this.size] || SIZE_CLASSES.medium;
    }

    /** What a screen reader and the hover text call the picture. */
    get altText() {
        return this.alt || this.label || "Image";
    }

    get openTitle() {
        return `View ${this.altText}`;
    }

    handleError() {
        this.failed = true;
    }

    handleOpen() {
        FgridImagePreview.open({
            size: "large",
            label: this.altText,
            headerLabel: this.altText,
            url: this._url,
            alt: this.altText
        });
    }
}
