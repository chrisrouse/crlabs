/**
 * Fetches a handful of real records so the Grid Studio preview shows the admin
 * their actual data instead of fabricated rows.
 *
 * Design-time only. The runtime never calls this — it renders the collection the
 * Flow already supplies. At design time there is no collection yet, only a Flow
 * reference such as `{!Get_Accounts}`, so the preview has to read a sample
 * itself.
 *
 * SECURITY. The field paths arrive from the property editor, so they are treated
 * as untrusted input: every path is resolved through `FlowGridColumnService` and
 * dropped unless it describes to an accessible field. Only validated paths reach
 * the query string, and the query runs in user mode, so a preview can never show
 * an admin data they could not query themselves.
 *
 * @see FlowGridColumnService
 * @see FlowGridController
 */
public with sharing class FlowGridPreviewService {
    /** Hard ceiling on preview rows, whatever the caller asks for. */
    @TestVisible
    private static final Integer MAX_PREVIEW_ROWS = 10;

    /** Rows returned when the caller does not specify. */
    private static final Integer DEFAULT_PREVIEW_ROWS = 6;

    /**
     * Queries a sample of records for the preview.
     *
     * @param objectApiName API name of the object to sample
     * @param fieldPaths requested column paths; inaccessible ones are skipped
     * @param recordLimit desired row count, clamped to 1..MAX_PREVIEW_ROWS
     * @return matching records, or an empty list when nothing can be queried
     *
     * @example
     * List<SObject> sample = FlowGridPreviewService.queryPreviewRecords(
     *     'Account', new List<String>{ 'Name', 'Industry' }, 6);
     */
    public static List<SObject> queryPreviewRecords(
        String objectApiName,
        List<String> fieldPaths,
        Integer recordLimit
    ) {
        return queryPreviewRecords(objectApiName, fieldPaths, recordLimit, null);
    }

    /**
     * Queries a sample of records in the order the Flow sorts them.
     *
     * The Studio reads the sort from the Get Records or Collection Sort element
     * behind the grid, so the preview shows the records the admin will actually
     * see first. See the overload below for the Flow's conditions.
     *
     * @param sortOrders entries like `Name ASC` or `CreatedDate DESC NULLS LAST`;
     *        untrusted, so each is validated by orderByClause and dropped if bad
     *
     * @example
     * List<SObject> sample = FlowGridPreviewService.queryPreviewRecords(
     *     'Account', new List<String>{ 'Name' }, 6, new List<String>{ 'Name DESC' });
     */
    public static List<SObject> queryPreviewRecords(
        String objectApiName,
        List<String> fieldPaths,
        Integer recordLimit,
        List<String> sortOrders
    ) {
        return queryPreviewRecords(objectApiName, fieldPaths, recordLimit, sortOrders, null);
    }

    /**
     * Queries a sample of records the Flow would return, in its order.
     *
     * @param conditionsJson the Flow's literal record conditions, as
     *        FlowGridPreviewConditions reads them; untrusted, validated there
     *
     * @example
     * List<SObject> sample = FlowGridPreviewService.queryPreviewRecords('Account',
     *     new List<String>{ 'Name' }, 6, null,
     *     '[{"logic":"and","conditions":[{"field":"Industry","operator":"EqualTo","value":"Energy"}]}]');
     */
    public static List<SObject> queryPreviewRecords(
        String objectApiName,
        List<String> fieldPaths,
        Integer recordLimit,
        List<String> sortOrders,
        String conditionsJson
    ) {
        if (String.isBlank(objectApiName) || fieldPaths == null || fieldPaths.isEmpty()) {
            return new List<SObject>();
        }
        // Same validation the runtime refresh uses, so a path that is unsafe in
        // one place cannot be safe in the other.
        List<String> safePaths = FlowGridRecordService.safePaths(objectApiName, fieldPaths);
        if (safePaths.size() < 2) {
            // Only Id survived, so there is nothing worth previewing.
            return new List<SObject>();
        }

        Integer rowLimit = clampLimit(recordLimit);
        Map<String, Object> binds = new Map<String, Object>();
        // objectApiName and every entry in safePaths have been validated against
        // describe above, so neither can carry SOQL injected by the caller; the
        // WHERE clause is rebuilt from describe too, its values bound.
        String soql =
            'SELECT ' +
            String.join(safePaths, ', ') +
            ' FROM ' +
            objectApiName.trim() +
            FlowGridPreviewConditions.whereClause(objectApiName.trim(), conditionsJson, binds) +
            orderByClause(objectApiName.trim(), sortOrders) +
            ' LIMIT ' +
            rowLimit;

        try {
            return Database.queryWithBinds(soql, binds, AccessLevel.USER_MODE);
        } catch (Exception error) {
            // A preview is a convenience. If the query cannot run, the caller
            // falls back to fabricated rows rather than failing the editor.
            return new List<SObject>();
        }
    }

    /**
     * ` ORDER BY ...` from the requested sort, or '' when nothing valid remains.
     *
     * Every identifier is replaced by describe's own spelling of a direct field
     * that is readable and sortable, and every keyword is matched exactly, so
     * nothing from the request reaches the query as written.
     */
    @TestVisible
    private static String orderByClause(String objectApiName, List<String> sortOrders) {
        if (sortOrders == null || sortOrders.isEmpty()) {
            return '';
        }
        Schema.SObjectType token = Schema.getGlobalDescribe().get(objectApiName);
        if (token == null) {
            return '';
        }
        Map<String, Schema.SObjectField> fields = token.getDescribe().fields.getMap();
        List<String> terms = new List<String>();
        for (String entry : sortOrders) {
            String term = orderByTerm(fields, entry);
            if (term != null) {
                terms.add(term);
            }
        }
        return terms.isEmpty() ? '' : ' ORDER BY ' + String.join(terms, ', ');
    }

    /** One validated `Field ASC|DESC [NULLS FIRST|LAST]`, or null. */
    private static String orderByTerm(Map<String, Schema.SObjectField> fields, String entry) {
        List<String> words = String.isBlank(entry) ? new List<String>() : entry.trim().split('\\s+');
        if (words.isEmpty() || words.size() > 4) {
            return null;
        }
        Schema.SObjectField field = fields.get(words[0].toLowerCase());
        if (field == null) {
            return null;
        }
        Schema.DescribeFieldResult describe = field.getDescribe();
        if (!describe.isAccessible() || !describe.isSortable()) {
            return null;
        }
        String direction = words.size() > 1 ? words[1].toUpperCase() : 'ASC';
        if (direction != 'ASC' && direction != 'DESC') {
            return null;
        }
        String term = describe.getName() + ' ' + direction;
        if (words.size() == 4 && words[2].toUpperCase() == 'NULLS') {
            // Not `nulls`: Apex reserves it.
            String nullPlacement = words[3].toUpperCase();
            if (nullPlacement != 'FIRST' && nullPlacement != 'LAST') {
                return null;
            }
            term += ' NULLS ' + nullPlacement;
        } else if (words.size() > 2) {
            return null;
        }
        return term;
    }

    /** Keeps the row count inside a sane range regardless of the request. */
    private static Integer clampLimit(Integer requested) {
        if (requested == null || requested <= 0) {
            return DEFAULT_PREVIEW_ROWS;
        }
        return Math.min(requested, MAX_PREVIEW_ROWS);
    }
}
