/**
 * Runtime record lookups the grid needs after a row action.
 *
 * Separate from FlowGridColumnService (describe) and FlowGridPreviewService
 * (design-time sampling) because this runs during a live interview and answers a
 * different question: what does this row look like now?
 *
 * A launched flow may update the record without returning it, or delete it
 * outright. Either way the grid cannot see it, because it holds an in-memory
 * copy. One query answers both: a record that comes back supplies current values,
 * and one that does not has gone.
 *
 * SECURITY. Field paths originate in the property editor, so they are validated
 * through FlowGridColumnService and dropped unless they describe to an accessible
 * field. Only validated identifiers reach the query string, and it runs in user
 * mode — a record the running user cannot see is therefore reported as missing,
 * which is the conservative answer for a grid about to stop displaying it.
 *
 * ERRORS PROPAGATE. Because a missing record is meaningful, a failure to query must
 * not look like one. Query exceptions are left to reach the caller, which leaves the
 * row exactly as it was.
 *
 * @see FlowGridController
 */
public with sharing class FlowGridRecordService {
    /**
     * Fetches the current state of the given records.
     *
     * @param objectApiName API name of the object to query
     * @param fieldPaths column field paths to select; inaccessible ones are
     *        skipped, and Id is always included
     * @param recordIds ids to look for
     * @return the records that exist and are visible to the running user
     *
     * @example
     * List<SObject> rows = FlowGridRecordService.fetchRecords(
     *     'Account', new List<String>{ 'Name', 'Industry' },
     *     new List<String>{ '001...' });
     */
    public static List<SObject> fetchRecords(String objectApiName, List<String> fieldPaths, List<String> recordIds) {
        List<SObject> records = new List<SObject>();
        Set<Id> ids = toIdSet(recordIds);
        if (String.isBlank(objectApiName) || ids.isEmpty()) {
            return records;
        }

        Schema.SObjectType token = Schema.getGlobalDescribe().get(objectApiName.trim());
        if (token == null || !token.getDescribe().isAccessible()) {
            return records;
        }

        List<String> selectList = safePaths(objectApiName, fieldPaths);
        // objectApiName and every entry in selectList have been validated against
        // describe, so neither can carry SOQL injected by the caller.
        String soql =
            'SELECT ' +
            String.join(selectList, ', ') +
            ' FROM ' +
            token.getDescribe().getName() +
            ' WHERE Id IN :ids';

        // DELIBERATELY UNCAUGHT. An empty result already means something here — the
        // record is gone, so the grid removes the row and reports it through
        // outputRemovedRecords. Returning empty on a query failure would make a
        // transient error indistinguishable from a deletion, and the caller would act
        // on it: the row disappears, the user is told the record no longer exists, and
        // a flow wired to delete outputRemovedRecords would delete a live record.
        //
        // The component already handles a thrown error correctly, leaving the row
        // untouched (see reconcileRow). Swallowing here defeated that guard.
        return Database.queryWithBinds(soql, new Map<String, Object>{ 'ids' => ids }, AccessLevel.USER_MODE);
    }

    /**
     * Field paths that describe to a readable field, with Id always first.
     *
     * Shared with FlowGridPreviewService so both the design-time sample and the
     * runtime refresh validate identifiers the same way.
     *
     * @param objectApiName API name of the object the paths are rooted in
     * @param fieldPaths requested paths
     * @return validated select list, never empty — Id alone if nothing else passes
     */
    public static List<String> safePaths(String objectApiName, List<String> fieldPaths) {
        List<String> selectList = new List<String>{ 'Id' };
        if (String.isBlank(objectApiName) || fieldPaths == null || fieldPaths.isEmpty()) {
            return selectList;
        }

        Set<String> seen = new Set<String>{ 'id' };
        for (
            FlowGridColumnService.ColumnInfo column : FlowGridColumnService.describeColumns(objectApiName, fieldPaths)
        ) {
            if (column.isAccessible != true || String.isBlank(column.fieldPath)) {
                continue;
            }
            String path = column.fieldPath.trim();
            if (seen.add(path.toLowerCase())) {
                selectList.add(path);
            }
        }
        return selectList;
    }

    /** Filters a list of strings down to the ones that are valid ids. */
    /**
     * The display name of each record, by Id, read from each object's own name
     * field -- Name for most, CaseNumber for Case, and so on.
     *
     * For lookup columns: Flow's Get Records stores a record's own fields only, so
     * the parent's name is usually missing and the grid would show the Id.
     *
     * One query per object type among the Ids, which is a handful at most -- a
     * grid has few lookup columns -- and stops short of the query limit. An
     * object the user cannot read is skipped, so its cells keep showing the Id.
     *
     * @param recordIds the Ids to name; anything that is not an Id is ignored
     * @return each readable record's name, keyed by its Id
     *
     * @example
     * Map<String, String> names = FlowGridRecordService.fetchRecordNames(
     *     new List<String>{ '001...' });
     */
    public static Map<String, String> fetchRecordNames(List<String> recordIds) {
        Map<String, String> names = new Map<String, String>();
        Map<Schema.SObjectType, Set<Id>> idsByType = new Map<Schema.SObjectType, Set<Id>>();
        for (Id recordId : toIdSet(recordIds)) {
            Schema.SObjectType type = recordId.getSObjectType();
            if (!idsByType.containsKey(type)) {
                idsByType.put(type, new Set<Id>());
            }
            idsByType.get(type).add(recordId);
        }

        for (Schema.SObjectType type : idsByType.keySet()) {
            String nameField = nameFieldOf(type);
            if (nameField == null || Limits.getQueries() >= Limits.getLimitQueries() - 1) {
                continue;
            }
            // The object and field names come from describe, never from the caller.
            String soql = 'SELECT Id, ' + nameField + ' FROM ' + type.getDescribe().getName() + ' WHERE Id IN :ids';
            try {
                for (
                    SObject record : Database.queryWithBinds(
                        soql,
                        new Map<String, Object>{ 'ids' => idsByType.get(type) },
                        AccessLevel.USER_MODE
                    )
                ) {
                    names.put(record.Id, String.valueOf(record.get(nameField)));
                }
            } catch (Exception unreadable) {
                // No access to the object or its name field: those cells keep the Id.
                continue;
            }
        }
        return names;
    }

    /** The object's name field, or null when it has none the user can read. */
    private static String nameFieldOf(Schema.SObjectType type) {
        Schema.DescribeSObjectResult describe = type.getDescribe();
        if (!describe.isAccessible()) {
            return null;
        }
        for (Schema.SObjectField field : describe.fields.getMap().values()) {
            Schema.DescribeFieldResult fieldDescribe = field.getDescribe();
            if (fieldDescribe.isNameField() && fieldDescribe.isAccessible()) {
                return fieldDescribe.getName();
            }
        }
        return null;
    }

    private static Set<Id> toIdSet(List<String> recordIds) {
        Set<Id> ids = new Set<Id>();
        for (String candidate : recordIds == null ? new List<String>() : recordIds) {
            if (String.isBlank(candidate)) {
                continue;
            }
            try {
                ids.add((Id) candidate);
            } catch (Exception ignored) {
                // Not an Id, so it cannot match a record.
            }
        }
        return ids;
    }
}
