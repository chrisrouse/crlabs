/**
 * Aura-enabled entry points for the Flow Grid runtime component.
 *
 * Deliberately thin: every describe decision lives in `FlowGridColumnService`,
 * so this class only validates input, delegates, and shapes the response. That
 * keeps the describe logic testable without an Aura context and keeps both
 * classes well inside the 500-line limit.
 *
 * Returns typed objects rather than a serialized JSON string. The component this
 * replaces returned `String` from every method because its inner wrapper classes
 * carried no `@AuraEnabled` annotations and so could not be serialized; the DTOs
 * in `FlowGridColumnService` are annotated, so the platform handles it.
 *
 * @see FlowGridColumnService
 */
public with sharing class FlowGridController {
    /** Bundle of everything the grid needs to build its columns in one call. */
    public class GridMetadata {
        @AuraEnabled
        public FlowGridColumnService.ObjectInfo objectInfo;
        @AuraEnabled
        public List<FlowGridColumnService.ColumnInfo> columns;
        /**
         * Running user's Salesforce timezone, e.g. `America/Los_Angeles`.
         *
         * A Datetime column has to render in the user's Salesforce timezone, not
         * whatever zone their computer happens to be set to. Passing it explicitly
         * to lightning-formatted-date-time removes the guess: the two zones differ
         * whenever someone travels, or runs a laptop on a different clock from
         * their Salesforce user record, and the cell would then disagree with every
         * other date in the org by the difference between them.
         */
        @AuraEnabled
        public String userTimeZone;
    }

    /**
     * Describes an object and its selected columns in a single round trip.
     *
     * Cacheable: field metadata does not change within a Flow interview, so the
     * component can wire this and let Lightning Data Service cache it.
     *
     * @param objectApiName API name of the grid's object
     * @param fieldPaths ordered column field paths, as persisted in the
     *        component's `columnFields` property (a JSON array of API names)
     * @return object facts plus one column entry per requested path
     *
     * @example
     * // In the LWC:
     * // import getGridMetadata from
     * //   '@salesforce/apex/FlowGridController.getGridMetadata';
     * // getGridMetadata({ objectApiName: 'Account',
     * //                   fieldPaths: ['Name', 'AnnualRevenue'] });
     */
    @AuraEnabled(cacheable=true)
    public static GridMetadata getGridMetadata(String objectApiName, List<String> fieldPaths) {
        // A wired Apex call fires even while its reactive parameters are still
        // undefined, so a blank object name is an ordinary not-ready state, not
        // an error. Report it the same way an unknown object is reported rather
        // than throwing and flashing an error banner on first render.
        if (String.isBlank(objectApiName)) {
            GridMetadata empty = new GridMetadata();
            empty.objectInfo = FlowGridColumnService.describeObject(objectApiName);
            empty.columns = new List<FlowGridColumnService.ColumnInfo>();
            empty.userTimeZone = UserInfo.getTimeZone().getID();
            return empty;
        }

        // No try/catch: FlowGridColumnService contains no throw and no catch, and
        // reports an unknown object or field as inaccessible rather than failing. An
        // unknown object, a dotted object name, a trailing dot, a doubled dot and a
        // four-level relationship path were all probed and all returned normally.
        GridMetadata metadata = new GridMetadata();
        metadata.objectInfo = FlowGridColumnService.describeObject(objectApiName);
        metadata.columns = FlowGridColumnService.describeColumns(objectApiName, fieldPaths);
        metadata.userTimeZone = UserInfo.getTimeZone().getID();
        return metadata;
    }

    /**
     * Sample records for the Grid Studio preview.
     *
     * Design-time only, so deliberately NOT cacheable: an admin adding a column
     * expects the preview to refresh, not to serve a stale sample.
     *
     * @param objectApiName API name of the object to sample
     * @param fieldPaths requested column paths; inaccessible ones are skipped
     * @param recordLimit desired row count, clamped by the service
     * @param sortOrders the Flow's sort, e.g. `Name ASC`; invalid entries are dropped
     * @param conditionsJson the Flow's literal record conditions; see
     *        FlowGridPreviewConditions. Invalid ones are dropped
     * @return real records, or an empty list when none can be queried, in which
     *         case the caller falls back to fabricated rows
     */
    @AuraEnabled
    public static List<SObject> getPreviewRecords(
        String objectApiName,
        List<String> fieldPaths,
        Integer recordLimit,
        List<String> sortOrders,
        String conditionsJson
    ) {
        if (String.isBlank(objectApiName)) {
            return new List<SObject>();
        }
        // No try/catch: queryPreviewRecords already catches around its own query and
        // returns an empty list, which the caller renders as fabricated rows. Nothing
        // can propagate to be translated.
        return FlowGridPreviewService.queryPreviewRecords(
            objectApiName,
            fieldPaths,
            recordLimit,
            sortOrders,
            conditionsJson
        );
    }

    /**
     * Active flows, for the row-action flow picker.
     *
     * Includes flows that cannot be launched, tagged with a null launch mode, so
     * the editor can explain the exclusions instead of silently hiding them.
     *
     * @return every active flow, ordered by label
     */
    @AuraEnabled(cacheable=true)
    public static List<FlowGridFlowService.FlowSummary> getFlows() {
        // Reachable, and verified: FlowDefinitionView throws System.QueryException for
        // a user without access to it, so the editor gets a reason instead of a raw
        // platform error.
        try {
            return FlowGridFlowService.listFlows();
        } catch (Exception error) {
            throw new AuraHandledException('Unable to list flows: ' + error.getMessage());
        }
    }

    /**
     * Runs an autolaunched flow for a row action and returns its outputs.
     *
     * Not cacheable: this performs work, and the same row may be actioned twice.
     *
     * @param flowApiName API name of the autolaunched flow
     * @param objectApiName object type of the record being passed
     * @param recordJson the clicked record, serialized
     * @param recordVariable flow input variable receiving the record
     * @param idVariable flow input variable receiving the record Id
     * @param recordId the clicked record's Id
     * @return the flow's output variables, keyed by API name
     */
    @AuraEnabled
    public static Map<String, Object> runFlow(
        String flowApiName,
        String objectApiName,
        String recordJson,
        String recordVariable,
        String idVariable,
        String recordId
    ) {
        try {
            return FlowGridFlowService.runFlow(
                flowApiName,
                objectApiName,
                recordJson,
                recordVariable,
                idVariable,
                recordId
            );
        } catch (Exception error) {
            throw new AuraHandledException('The flow ' + flowApiName + ' did not run: ' + error.getMessage());
        }
    }

    /**
     * Runs an autolaunched flow for a header action on the ticked rows and
     * returns its outputs.
     *
     * Not cacheable: this performs work.
     *
     * @param flowApiName API name of the autolaunched flow
     * @param objectApiName object type of the records; blank for a user-defined grid
     * @param recordsJson the ticked rows, as a JSON array
     * @param recordVariable flow input variable receiving the records
     * @param idVariable flow input variable receiving the record Ids
     * @param recordIds the rows' keys
     * @return the flow's output variables, keyed by API name
     */
    @AuraEnabled
    public static Map<String, Object> runFlowForRecords(
        String flowApiName,
        String objectApiName,
        String recordsJson,
        String recordVariable,
        String idVariable,
        List<String> recordIds
    ) {
        try {
            return FlowGridFlowService.runFlowForRecords(
                flowApiName,
                objectApiName,
                recordsJson,
                recordVariable,
                idVariable,
                recordIds
            );
        } catch (Exception error) {
            throw new AuraHandledException('The flow ' + flowApiName + ' did not run: ' + error.getMessage());
        }
    }

    /**
     * Fetches the current state of the given records.
     *
     * Called after a row action. A launched flow can update the record without
     * returning it, or delete it, and the grid holds only an in-memory copy — a
     * record that comes back supplies current values, one that does not has gone.
     *
     * Not cacheable: the whole point is to see what just changed.
     *
     * @param objectApiName API name of the object to query
     * @param fieldPaths column field paths to select
     * @param recordIds ids to look for
     * @return the records that still exist and are visible to the running user
     */
    @AuraEnabled
    public static List<SObject> getRecordsByIds(String objectApiName, List<String> fieldPaths, List<String> recordIds) {
        // Reachable BY DESIGN. fetchRecords deliberately lets a query failure
        // propagate, because an empty result there means "the record is gone" and the
        // grid acts on it. Not deterministically testable, so it stays uncovered.
        try {
            return FlowGridRecordService.fetchRecords(objectApiName, fieldPaths, recordIds);
        } catch (Exception error) {
            throw new AuraHandledException('Unable to refresh records: ' + error.getMessage());
        }
    }

    /**
     * The display name of each record, for lookup columns whose parent name the
     * flow did not query.
     *
     * Cacheable: a name shown in a lookup cell does not need to be live.
     *
     * @param recordIds the Ids to name
     * @return each readable record's name, keyed by its Id
     */
    @AuraEnabled(cacheable=true)
    public static Map<String, String> getRecordNames(List<String> recordIds) {
        try {
            return FlowGridRecordService.fetchRecordNames(recordIds);
        } catch (Exception error) {
            throw new AuraHandledException('Unable to read record names: ' + error.getMessage());
        }
    }

    /**
     * Variables declared by a flow, so the editor can map the grid's record and
     * Id onto the variables that flow actually has.
     *
     * @param flowApiName API name of the flow to inspect
     * @return its variables, or an empty list when there are none to report
     */
    @AuraEnabled(cacheable=true)
    public static List<FlowGridFlowService.FlowVariable> getFlowVariables(String flowApiName) {
        if (String.isBlank(flowApiName)) {
            return new List<FlowGridFlowService.FlowVariable>();
        }
        // Same as getFlows: the flow views throw for a user who cannot read them.
        try {
            return FlowGridFlowService.listFlowVariables(flowApiName);
        } catch (Exception error) {
            throw new AuraHandledException('Unable to read variables for ' + flowApiName + ': ' + error.getMessage());
        }
    }

    /**
     * The org's standard fiscal year, for grouping dates by Fiscal Quarter or
     * Fiscal Year.
     */
    public class FiscalYearInfo {
        /** Month the fiscal year starts, 1 (January) to 12. */
        @AuraEnabled
        public Integer startMonth;
        /** True when a fiscal year is named for the calendar year it starts in. */
        @AuraEnabled
        public Boolean nameByStartYear;
    }

    /**
     * Reads the org's fiscal year settings for the grid's date grouping.
     *
     * Cacheable: fiscal settings change only when an admin edits them in
     * Setup. Returns null when the org uses custom fiscal years, whose
     * irregular periods the grid doesn't support, or when the settings can't
     * be read; the grid then hides its fiscal grouping options.
     *
     * @return start month and naming rule, or null
     *
     * @example
     * // In the LWC:
     * // import getFiscalYearInfo from
     * //   '@salesforce/apex/FlowGridController.getFiscalYearInfo';
     * // const info = await getFiscalYearInfo(); // { startMonth: 2, nameByStartYear: false }
     */
    @AuraEnabled(cacheable=true)
    public static FiscalYearInfo getFiscalYearInfo() {
        try {
            if ([SELECT COUNT() FROM FiscalYearSettings WHERE IsStandardYear = FALSE WITH USER_MODE] > 0) {
                return null;
            }
            Organization org = [
                SELECT FiscalYearStartMonth, UsesStartDateAsFiscalYearName
                FROM Organization
                WITH USER_MODE
                LIMIT 1
            ];
            FiscalYearInfo info = new FiscalYearInfo();
            info.startMonth = org.FiscalYearStartMonth;
            info.nameByStartYear = org.UsesStartDateAsFiscalYearName;
            return info;
        } catch (QueryException error) {
            return null;
        }
    }
}
