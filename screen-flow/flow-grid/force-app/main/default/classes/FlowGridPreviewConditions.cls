/**
 * Turns the Flow's own record conditions into a WHERE clause for the Grid
 * Studio preview, so the sample holds records the Flow would actually return.
 *
 * The Studio reads the conditions from the Get Records and Collection Filter
 * elements behind the grid and sends only those compared with a typed value;
 * a condition on a Flow variable has no value at design time.
 *
 * SECURITY. Everything here arrives from the property editor and is untrusted.
 * Each field is replaced by describe's own spelling of a direct, readable,
 * filterable field; each operator is matched against a fixed list; each value
 * is converted to the field's type and passed as a bind variable; custom logic
 * is rebuilt token by token. Nothing from the request reaches the query as
 * written.
 *
 * Within an "and" group a condition that fails validation is dropped, which can
 * only widen the sample. In an "or" or custom-logic group dropping one could
 * narrow it wrongly, so the whole group is dropped instead.
 *
 * @see FlowGridPreviewService
 */
public with sharing class FlowGridPreviewConditions {
    private static final Map<String, String> COMPARISONS = new Map<String, String>{
        'equalto' => '=',
        'notequalto' => '!=',
        'greaterthan' => '>',
        'lessthan' => '<',
        'greaterthanorequalto' => '>=',
        'lessthanorequalto' => '<='
    };

    private static final Set<String> LIKE_OPERATORS = new Set<String>{ 'startswith', 'endswith', 'contains' };

    private static final Set<String> NULL_OPERATORS = new Set<String>{ 'isnull', 'isblank' };

    private static final Set<Schema.DisplayType> TEXT_TYPES = new Set<Schema.DisplayType>{
        Schema.DisplayType.STRING,
        Schema.DisplayType.EMAIL,
        Schema.DisplayType.PHONE,
        Schema.DisplayType.URL,
        Schema.DisplayType.PICKLIST,
        Schema.DisplayType.COMBOBOX,
        Schema.DisplayType.TEXTAREA
    };

    private static final Set<Schema.DisplayType> NUMBER_TYPES = new Set<Schema.DisplayType>{
        Schema.DisplayType.INTEGER,
        Schema.DisplayType.LONG,
        Schema.DisplayType.DOUBLE,
        Schema.DisplayType.CURRENCY,
        Schema.DisplayType.PERCENT
    };

    /** One group of conditions from one Flow element, joined by its logic. */
    public class ConditionGroup {
        /** `and`, `or`, or custom logic such as `1 AND (2 OR 3)`. */
        public String logic;
        public List<Condition> conditions;
    }

    /** One `field operator value` condition, value as text. */
    public class Condition {
        public String field;
        public String operator;
        public String value;
    }

    /**
     * ` WHERE ...` for the groups, ANDed together, or '' when none survive.
     *
     * @param objectApiName object the preview queries
     * @param groupsJson JSON list of ConditionGroup; blank or unreadable means none
     * @param binds filled with the bind variables the clause names
     * @return the clause, starting with a space
     *
     * @example
     * Map<String, Object> binds = new Map<String, Object>();
     * String clause = FlowGridPreviewConditions.whereClause('Account',
     *     '[{"logic":"and","conditions":[{"field":"Industry","operator":"EqualTo","value":"Energy"}]}]', binds);
     * // ' WHERE (Industry = :fgridBind0)', binds = { fgridBind0 => 'Energy' }
     */
    public static String whereClause(String objectApiName, String groupsJson, Map<String, Object> binds) {
        List<ConditionGroup> groups = parseGroups(groupsJson);
        Schema.SObjectType token = String.isBlank(objectApiName)
            ? null
            : Schema.getGlobalDescribe().get(objectApiName.trim());
        if (groups.isEmpty() || token == null) {
            return '';
        }
        Map<String, Schema.SObjectField> fields = token.getDescribe().fields.getMap();
        List<String> clauses = new List<String>();
        for (ConditionGroup next : groups) {
            String clause = groupClause(fields, next, binds);
            if (String.isNotBlank(clause)) {
                clauses.add('(' + clause + ')');
            }
        }
        return clauses.isEmpty() ? '' : ' WHERE ' + String.join(clauses, ' AND ');
    }

    private static List<ConditionGroup> parseGroups(String groupsJson) {
        if (String.isBlank(groupsJson)) {
            return new List<ConditionGroup>();
        }
        try {
            List<ConditionGroup> groups = (List<ConditionGroup>) JSON.deserialize(
                groupsJson,
                List<ConditionGroup>.class
            );
            return groups == null ? new List<ConditionGroup>() : groups;
        } catch (Exception error) {
            // The preview is a convenience; an unreadable request just goes unfiltered.
            return new List<ConditionGroup>();
        }
    }

    /** One group's expression, or null when it cannot be applied safely. */
    private static String groupClause(
        Map<String, Schema.SObjectField> fields,
        ConditionGroup source,
        Map<String, Object> binds
    ) {
        if (source == null || source.conditions == null || source.conditions.isEmpty()) {
            return null;
        }
        String logic = String.isBlank(source.logic) ? 'and' : source.logic.trim().toLowerCase();
        // Binds are added to a scratch map first, so a dropped group leaves none behind.
        Map<String, Object> groupBinds = new Map<String, Object>();
        List<String> expressions = new List<String>();
        for (Condition next : source.conditions) {
            expressions.add(conditionClause(fields, next, groupBinds, binds.size()));
        }

        String clause;
        if (logic == 'and') {
            List<String> valid = new List<String>();
            for (String expression : expressions) {
                if (expression != null) {
                    valid.add(expression);
                }
            }
            clause = valid.isEmpty() ? null : String.join(valid, ' AND ');
        } else if (expressions.contains(null)) {
            return null;
        } else if (logic == 'or') {
            clause = String.join(expressions, ' OR ');
        } else {
            clause = customLogic(logic, expressions);
        }
        if (clause != null) {
            binds.putAll(groupBinds);
        }
        return clause;
    }

    /**
     * `1 AND (2 OR NOT 3)` with each number replaced by its condition, or null
     * when the logic holds anything else, names a missing condition, or does
     * not balance.
     */
    private static String customLogic(String logic, List<String> expressions) {
        Matcher tokens = Pattern.compile('\\s*(\\(|\\)|\\d+|and|or|not)\\s*').matcher(logic);
        List<String> parts = new List<String>();
        Integer depth = 0;
        Integer consumed = 0;
        while (tokens.find()) {
            if (tokens.start() != consumed) {
                return null;
            }
            consumed = tokens.end();
            String token = tokens.group(1);
            if (token == '(') {
                depth++;
                parts.add('(');
            } else if (token == ')') {
                depth--;
                if (depth < 0) {
                    return null;
                }
                parts.add(')');
            } else if (token.isNumeric()) {
                Integer index = Integer.valueOf(token) - 1;
                if (index < 0 || index >= expressions.size()) {
                    return null;
                }
                parts.add('(' + expressions[index] + ')');
            } else {
                parts.add(token.toUpperCase());
            }
        }
        if (consumed != logic.length() || depth != 0 || parts.isEmpty()) {
            return null;
        }
        return String.join(parts, ' ');
    }

    /** One validated expression, its value bound, or null. */
    private static String conditionClause(
        Map<String, Schema.SObjectField> fields,
        Condition source,
        Map<String, Object> groupBinds,
        Integer bindOffset
    ) {
        if (source == null || String.isBlank(source.field) || String.isBlank(source.operator)) {
            return null;
        }
        Schema.SObjectField field = fields.get(source.field.trim().toLowerCase());
        if (field == null) {
            return null;
        }
        Schema.DescribeFieldResult describe = field.getDescribe();
        if (!describe.isAccessible() || !describe.isFilterable()) {
            return null;
        }
        String name = describe.getName();
        String operator = source.operator.trim().toLowerCase();
        String value = source.value;

        if (NULL_OPERATORS.contains(operator)) {
            if (value == 'true') {
                return name + ' = null';
            }
            return value == 'false' ? name + ' != null' : null;
        }
        if (value == null) {
            return null;
        }

        String bindName = 'fgridBind' + (bindOffset + groupBinds.size());
        if (LIKE_OPERATORS.contains(operator)) {
            if (!TEXT_TYPES.contains(describe.getType())) {
                return null;
            }
            String escaped = value.replace('\\', '\\\\').replace('%', '\\%').replace('_', '\\_');
            groupBinds.put(
                bindName,
                operator == 'startswith' ? escaped + '%' : operator == 'endswith' ? '%' + escaped : '%' + escaped + '%'
            );
            return name + ' LIKE :' + bindName;
        }

        String comparison = COMPARISONS.get(operator);
        Object typed = typedValue(describe.getType(), value);
        if (comparison == null || typed == null) {
            return null;
        }
        groupBinds.put(bindName, typed);
        return name + ' ' + comparison + ' :' + bindName;
    }

    /** The text converted to the field's type, or null when it does not convert. */
    @TestVisible
    private static Object typedValue(Schema.DisplayType type, String value) {
        try {
            if (type == Schema.DisplayType.BOOLEAN) {
                return value == 'true' ? true : value == 'false' ? false : null;
            }
            if (NUMBER_TYPES.contains(type)) {
                return Decimal.valueOf(value.trim());
            }
            if (type == Schema.DisplayType.DATE) {
                return Date.valueOf(value.trim().left(10));
            }
            if (type == Schema.DisplayType.DATETIME) {
                return (Datetime) JSON.deserialize('"' + value.trim() + '"', Datetime.class);
            }
        } catch (Exception error) {
            return null;
        }
        return value;
    }
}
