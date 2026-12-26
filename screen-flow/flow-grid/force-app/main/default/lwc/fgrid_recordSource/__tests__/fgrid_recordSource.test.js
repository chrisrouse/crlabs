import { referenceName, retrievedFields, sourceConditions, sourceSortOrder } from "c/fgrid_recordSource";

const CONTEXT = {
    recordLookups: [
        { name: "Get_Accounts", label: "Get Accounts", object: "Account", storeOutputAutomatically: true },
        {
            name: "Get_Some_Contacts",
            label: "Get Some Contacts",
            object: "Contact",
            storeOutputAutomatically: true,
            queriedFields: ["Name", "Email"]
        },
        {
            name: "Get_Into_Var",
            object: "Lead",
            storeOutputAutomatically: false,
            outputReference: "leadRecords",
            queriedFields: [{ name: "Company" }]
        }
    ],
    collectionProcessors: [
        { name: "Filtered_Contacts", collectionReference: "{!Get_Some_Contacts}" },
        { name: "Sorted_Filtered", collectionReference: "{!Filtered_Contacts}" }
    ]
};

describe("where the grid's records come from", () => {
    it("reads a reference with or without its {! } wrapper", () => {
        expect(referenceName("{!Get_Accounts}")).toBe("Get_Accounts");
        expect(referenceName("Get_Accounts")).toBe("Get_Accounts");
        expect(referenceName(null)).toBe("");
    });

    it("offers every field when the Get Records stores all of them", () => {
        expect(retrievedFields("{!Get_Accounts}", CONTEXT)).toEqual({
            sourceLabel: "Get Accounts",
            fields: null,
            fromGetRecords: true
        });
    });

    it("offers only the chosen fields, plus the Id every query returns", () => {
        expect(retrievedFields("{!Get_Some_Contacts}", CONTEXT).fields).toEqual(["Id", "Name", "Email"]);
    });

    it("follows the variable a Get Records stores into, and field objects", () => {
        expect(retrievedFields("{!leadRecords}", CONTEXT).fields).toEqual(["Id", "Company"]);
    });

    it("follows Filter and Sort back to the Get Records they started from", () => {
        const source = retrievedFields("{!Sorted_Filtered}", CONTEXT);
        expect(source.fields).toEqual(["Id", "Name", "Email"]);
        expect(source.sourceLabel).toBe("Get Some Contacts");
    });

    it("assumes every field for a source it cannot see into", () => {
        // A loop or a plain collection variable: restricting would hide fields
        // the records may well have.
        expect(retrievedFields("{!someCollection}", CONTEXT)).toEqual({
            sourceLabel: "someCollection",
            fields: null,
            fromGetRecords: false
        });
        expect(retrievedFields("{!Get_Accounts}", undefined).fields).toBeNull();
        expect(retrievedFields("", CONTEXT)).toEqual({ sourceLabel: "", fields: null, fromGetRecords: false });
    });

    it("does not loop forever on a Filter that points at itself", () => {
        const circular = { collectionProcessors: [{ name: "Loop", collectionReference: "{!Loop}" }] };
        expect(retrievedFields("{!Loop}", circular).fields).toBeNull();
    });
});

describe("the order the grid's records arrive in", () => {
    const SORTED = {
        recordLookups: [
            { name: "Get_Accounts", label: "Get Accounts", sortField: "Name", sortOrder: "Desc" },
            { name: "Get_Unsorted", label: "Get Unsorted" },
            { name: "Get_Contacts", label: "Get Contacts", sortField: "LastName", sortOrder: "Asc" }
        ],
        collectionProcessors: [
            { name: "Only_Big", collectionReference: "{!Get_Accounts}" },
            { name: "Only_Recent", collectionReference: "{!Get_Contacts}" },
            // A Sort has no output: it re-orders Only_Recent in place.
            {
                name: "By_Revenue",
                label: "By Revenue",
                elementSubtype: "SortCollectionProcessor",
                collectionReference: "Only_Recent",
                sortOptions: [
                    { sortField: "AnnualRevenue", sortOrder: "Desc", doesPutEmptyStringAndNullFirst: false },
                    { sortField: "Name", sortOrder: "Asc" }
                ]
            }
        ]
    };

    it("reads a Get Records element's sort", () => {
        expect(sourceSortOrder("{!Get_Accounts}", SORTED)).toEqual({
            sourceLabel: "Get Accounts",
            sort: [{ field: "Name", direction: "DESC", nullsFirst: null }]
        });
    });

    it("passes through a Collection Filter, which keeps order", () => {
        expect(sourceSortOrder("{!Only_Big}", SORTED).sort).toEqual([
            { field: "Name", direction: "DESC", nullsFirst: null }
        ]);
    });

    it("applies a Collection Sort that re-orders the grid's collection in place, over the Get Records", () => {
        // As in the smoke flow: the grid is given the collection, never the Sort.
        expect(sourceSortOrder("{!Only_Recent}", SORTED)).toEqual({
            sourceLabel: "By Revenue",
            sort: [
                { field: "AnnualRevenue", direction: "DESC", nullsFirst: false },
                { field: "Name", direction: "ASC", nullsFirst: null }
            ]
        });
    });

    it("finds nothing for an unsorted Get Records, a plain variable, or no reference", () => {
        expect(sourceSortOrder("{!Get_Unsorted}", SORTED).sort).toEqual([]);
        // Sorting Only_Recent says nothing about the Get Contacts behind it.
        expect(sourceSortOrder("{!Get_Contacts}", SORTED).sort).toEqual([
            { field: "LastName", direction: "ASC", nullsFirst: null }
        ]);
        expect(sourceSortOrder("{!someVariable}", SORTED).sort).toEqual([]);
        expect(sourceSortOrder("", SORTED).sort).toEqual([]);
        expect(sourceSortOrder("{!Get_Accounts}", null).sort).toEqual([]);
    });
});

describe("sourceConditions", () => {
    // Shapes as the Flow metadata stores them: unused value keys are null.
    const value = (key, literal) => ({
        stringValue: null,
        numberValue: null,
        booleanValue: null,
        dateValue: null,
        dateTimeValue: null,
        elementReference: null,
        [key]: literal
    });
    const FILTERED = {
        recordLookups: [
            {
                name: "Get_Accounts",
                filterLogic: "and",
                filters: [
                    { field: "Percent_Test__c", operator: "IsNull", value: value("booleanValue", false) },
                    { field: "OwnerId", operator: "EqualTo", value: value("elementReference", "$User.Id") },
                    { field: "NumberOfEmployees", operator: "GreaterThan", value: value("numberValue", 50) }
                ]
            },
            {
                name: "Get_Either",
                filterLogic: "or",
                filters: [
                    { field: "Industry", operator: "EqualTo", value: value("stringValue", "Energy") },
                    { field: "OwnerId", operator: "EqualTo", value: value("elementReference", "$User.Id") }
                ]
            },
            {
                name: "Get_Custom",
                filterLogic: "1 OR (2 AND 3)",
                filters: [
                    { field: "Industry", operator: "EqualTo", value: value("stringValue", "Energy") },
                    { field: "Industry", operator: "EqualTo", value: "Banking" },
                    {
                        field: "CreatedDate",
                        operator: "GreaterThan",
                        value: value("dateTimeValue", "2026-01-01T00:00:00.000Z")
                    }
                ]
            }
        ],
        collectionProcessors: [
            {
                name: "energy",
                collectionReference: "Get_Accounts",
                conditionLogic: "and",
                conditions: [
                    {
                        leftValueReference: "currentItem_energy.Industry",
                        operator: "EqualTo",
                        rightValue: value("stringValue", "Energy")
                    }
                ]
            },
            { name: "byFormula", collectionReference: "Get_Accounts", formula: "{!currentItem.Name} != ''" }
        ]
    };

    it("sends a Get Records element's typed conditions and counts the variable one it leaves out", () => {
        expect(sourceConditions("{!Get_Accounts}", FILTERED)).toEqual({
            groups: [
                {
                    logic: "and",
                    conditions: [
                        { field: "Percent_Test__c", operator: "IsNull", value: "false" },
                        { field: "NumberOfEmployees", operator: "GreaterThan", value: "50" }
                    ]
                }
            ],
            skipped: 1
        });
    });

    it("leaves out a whole OR group with a variable, but keeps custom logic that is all typed", () => {
        expect(sourceConditions("{!Get_Either}", FILTERED)).toEqual({ groups: [], skipped: 2 });
        expect(sourceConditions("{!Get_Custom}", FILTERED).groups).toEqual([
            {
                logic: "1 or (2 and 3)",
                conditions: [
                    { field: "Industry", operator: "EqualTo", value: "Energy" },
                    { field: "Industry", operator: "EqualTo", value: "Banking" },
                    { field: "CreatedDate", operator: "GreaterThan", value: "2026-01-01T00:00:00.000Z" }
                ]
            }
        ]);
    });

    it("adds a Collection Filter's conditions to the Get Records behind it", () => {
        const { groups, skipped } = sourceConditions("{!energy}", FILTERED);
        expect(groups.map((group) => group.conditions.map((condition) => condition.field))).toEqual([
            ["Industry"],
            ["Percent_Test__c", "NumberOfEmployees"]
        ]);
        expect(skipped).toBe(1);
    });

    it("counts a formula filter as left out, and finds nothing without a source", () => {
        expect(sourceConditions("{!byFormula}", FILTERED).skipped).toBe(2);
        expect(sourceConditions("{!someVariable}", FILTERED)).toEqual({ groups: [], skipped: 0 });
        expect(sourceConditions("", null)).toEqual({ groups: [], skipped: 0 });
    });
});
