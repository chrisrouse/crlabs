/**
 * Tests for FlowGridPreviewConditions, and the preview query that uses it.
 */
@IsTest
private class FlowGridPreviewConditionsTest {
    @TestSetup
    static void makeData() {
        insert new List<Account>{
            new Account(Name = 'Edge Energy', Industry = 'Energy', NumberOfEmployees = 500),
            new Account(Name = 'Big Bank', Industry = 'Banking', NumberOfEmployees = 5000),
            new Account(Name = '100%_Natural', Industry = 'Agriculture'),
            new Account(Name = 'Blank Co')
        };
    }

    private static String whereOf(String groupsJson, Map<String, Object> binds) {
        return FlowGridPreviewConditions.whereClause('Account', groupsJson, binds);
    }

    private static String groupOf(String logic, List<List<String>> conditions) {
        List<Map<String, String>> rows = new List<Map<String, String>>();
        for (List<String> next : conditions) {
            rows.add(new Map<String, String>{ 'field' => next[0], 'operator' => next[1], 'value' => next[2] });
        }
        return JSON.serialize(new List<Object>{ new Map<String, Object>{ 'logic' => logic, 'conditions' => rows } });
    }

    @IsTest
    static void bindsEveryValueAndUsesDescribeSpelling() {
        Map<String, Object> binds = new Map<String, Object>();
        String result = whereOf(
            groupOf('and', new List<List<String>>{ new List<String>{ 'industry', 'EqualTo', 'Energy' } }),
            binds
        );
        Assert.areEqual(' WHERE (Industry = :fgridBind0)', result, 'Field from describe, value bound');
        Assert.areEqual('Energy', binds.get('fgridBind0'), 'The value travels as a bind, not as SOQL');
    }

    @IsTest
    static void typesValuesAndMapsNullChecks() {
        Map<String, Object> binds = new Map<String, Object>();
        String result = whereOf(
            groupOf(
                'and',
                new List<List<String>>{
                    new List<String>{ 'NumberOfEmployees', 'GreaterThanOrEqualTo', '500' },
                    new List<String>{ 'Industry', 'IsNull', 'false' },
                    new List<String>{ 'AnnualRevenue', 'IsNull', 'true' }
                }
            ),
            binds
        );
        Assert.areEqual(
            ' WHERE (NumberOfEmployees >= :fgridBind0 AND Industry != null AND AnnualRevenue = null)',
            result,
            'Comparisons and null checks'
        );
        Assert.areEqual(500, (Decimal) binds.get('fgridBind0'), 'A number field gets a number');
        Assert.areEqual(
            Date.newInstance(2026, 1, 2),
            FlowGridPreviewConditions.typedValue(Schema.DisplayType.DATE, '2026-01-02'),
            'Dates convert'
        );
        Assert.isNull(
            FlowGridPreviewConditions.typedValue(Schema.DisplayType.DOUBLE, 'lots'),
            'Text that is not a number does not convert'
        );
    }

    @IsTest
    static void escapesLikeWildcards() {
        Map<String, Object> binds = new Map<String, Object>();
        String result = whereOf(
            groupOf('and', new List<List<String>>{ new List<String>{ 'Name', 'StartsWith', '100%_' } }),
            binds
        );
        Assert.areEqual(' WHERE (Name LIKE :fgridBind0)', result, 'StartsWith is a LIKE');
        Assert.areEqual('100\\%\\_%', binds.get('fgridBind0'), 'Typed % and _ match literally');
    }

    @IsTest
    static void dropsBadConditionsFromAndButWholeOrGroups() {
        List<List<String>> mixed = new List<List<String>>{
            new List<String>{ 'Industry', 'EqualTo', 'Energy' },
            new List<String>{ 'Bogus__c', 'EqualTo', 'x' }
        };
        Map<String, Object> binds = new Map<String, Object>();
        Assert.areEqual(
            ' WHERE (Industry = :fgridBind0)',
            whereOf(groupOf('and', mixed), binds),
            'Dropping from AND only widens'
        );
        binds = new Map<String, Object>();
        Assert.areEqual('', whereOf(groupOf('or', mixed), binds), 'Dropping from OR could narrow, so the group goes');
        Assert.isTrue(binds.isEmpty(), 'A dropped group leaves no binds');
        Assert.areEqual('', whereOf(groupOf('1 OR 2', mixed), new Map<String, Object>()), 'So does custom logic');
    }

    @IsTest
    static void rebuildsCustomLogicAndRefusesAnythingElse() {
        List<List<String>> three = new List<List<String>>{
            new List<String>{ 'Industry', 'EqualTo', 'Energy' },
            new List<String>{ 'Industry', 'EqualTo', 'Banking' },
            new List<String>{ 'Name', 'Contains', 'Bank' }
        };
        Assert.areEqual(
            ' WHERE ((Industry = :fgridBind0) OR ( (Industry = :fgridBind1) AND NOT (Name LIKE :fgridBind2) ))',
            whereOf(groupOf('1 OR (2 AND NOT 3)', three), new Map<String, Object>()),
            'Numbers become their conditions'
        );
        for (String bad : new List<String>{ '1 OR 4', '1 OR (2', '1) OR (2', '1 OR 2; DELETE', '1 XOR 2' }) {
            Assert.areEqual('', whereOf(groupOf(bad, three), new Map<String, Object>()), 'Refused: ' + bad);
        }
    }

    @IsTest
    static void refusesOperatorsAndFieldsItCannotValidate() {
        List<List<String>> bad = new List<List<String>>{
            new List<String>{ 'Industry', 'Sideways', 'Energy' },
            new List<String>{ 'NumberOfEmployees', 'Contains', '5' },
            new List<String>{ 'Description', 'EqualTo', 'x' },
            new List<String>{ 'Owner.Name', 'EqualTo', 'x' },
            new List<String>{ 'Industry', 'IsNull', 'maybe' },
            new List<String>{ 'NumberOfEmployees', 'EqualTo', '1 OR Name != null' }
        };
        Assert.areEqual('', whereOf(groupOf('and', bad), new Map<String, Object>()), 'Nothing survives');
        Assert.areEqual('', whereOf('not json', new Map<String, Object>()), 'Unreadable input is ignored');
        Assert.areEqual(
            '',
            FlowGridPreviewConditions.whereClause('NoSuchObject__c', groupOf('and', bad), new Map<String, Object>()),
            'Unknown object'
        );
    }

    @IsTest
    static void previewQueryReturnsOnlyRecordsTheFlowWould() {
        String conditions = JSON.serialize(
            new List<Object>{
                new Map<String, Object>{
                    'logic' => 'and',
                    'conditions' => new List<Object>{
                        new Map<String, String>{ 'field' => 'Industry', 'operator' => 'IsNull', 'value' => 'false' }
                    }
                },
                new Map<String, Object>{
                    'logic' => 'or',
                    'conditions' => new List<Object>{
                        new Map<String, String>{ 'field' => 'Industry', 'operator' => 'EqualTo', 'value' => 'Energy' },
                        new Map<String, String>{ 'field' => 'Name', 'operator' => 'StartsWith', 'value' => '100%_' }
                    }
                }
            }
        );
        Test.startTest();
        List<SObject> sample = FlowGridPreviewService.queryPreviewRecords(
            'Account',
            new List<String>{ 'Name' },
            6,
            new List<String>{ 'Name ASC' },
            conditions
        );
        Test.stopTest();

        Assert.areEqual(2, sample.size(), 'Only the records matching both groups');
        Assert.areEqual('100%_Natural', sample[0].get('Name'), 'Literal wildcard match');
        Assert.areEqual('Edge Energy', sample[1].get('Name'), 'Energy match');
    }
}
