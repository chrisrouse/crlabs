import { api } from "lwc";
import LightningModal from "lightning/modal";

/**
 * The larger view of an Image column's picture, opened by clicking its
 * thumbnail (c/fgrid_imageCell). The image fits the window; Open Original shows
 * it at full size in a new tab.
 */
export default class FgridImagePreview extends LightningModal {
    /** The picture's address, already checked by imageOf in c/fgrid_gridModel. */
    @api url;
    @api alt;
    @api headerLabel;

    handleClose() {
        this.close();
    }
}
