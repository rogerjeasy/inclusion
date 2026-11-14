import Foundation
import Testing
@testable import InclusionDomain

@Suite struct JSONParserTests {
    @Test func acceptsWhatJSONParseAccepts() throws {
        #expect(try JSONValue.parse(" \t\r\n[1, -0.5e2, 0, true, false, null, \"a\\\"b\\/\\n\"] ") == [1, -50, 0, true, false, nil, "a\"b/\n"])
        #expect(try JSONValue.parse("54.0") == .number(54))
        #expect(try JSONValue.parse("1e400") == .number(.infinity))
        #expect(try JSONValue.parse(#"{"a":1,"a":2}"#) == ["a": 2])
        #expect(try JSONValue.parse("\"\\" + "u00e9\\" + "uD83D\\" + "uDE00\"") == .string("é\u{1F600}"))
        // A lone surrogate cannot live in a Swift string; it never equals a label or a verdict.
        #expect(try JSONValue.parse("\"\\" + "uD800x\"") == .string("\u{FFFD}x"))
        #expect(try JSONValue.parse("\"\u{1F600}\"") == .string("\u{1F600}"))
    }

    @Test(arguments: [
        "", "[1,]", "{\"a\":1,}", "[01]", "[1.]", "[.5]", "[+1]", "[-]", "[1e]", "NaN", "Infinity", "'a'", "[\"\t\"]",
        "{a:1}", "[1] [2]", "\u{FEFF}[]", "[\"\\x\"]", "[\"\\" + "u12\"]", "tru", "nul", "/* c */ []", "[\u{A0}]",
        "{\"a\" 1}", "[1 2]",
    ])
    func rejectsWhatJSONParseRejects(_ text: String) {
        #expect(throws: JSONSyntaxError.self) { try JSONValue.parse(text) }
    }

    @Test func survivesDeepNestingWithoutExhaustingTheStack() throws {
        let depth = 100_000
        let deep = String(repeating: "[", count: depth) + String(repeating: "]", count: depth)
        #expect(try JSONValue.parse(deep).arrayValue?.count == 1)
        let deepObjects = String(repeating: "{\"a\":", count: depth) + "1" + String(repeating: "}", count: depth)
        #expect(try JSONValue.parse(deepObjects).objectValue != nil)
        #expect(throws: JSONSyntaxError.self) { try JSONValue.parse(String(repeating: "[", count: depth)) }
        #expect(throws: JSONSyntaxError.self) {
            try JSONValue.parse(String(repeating: "[", count: depth) + "1," + String(repeating: "]", count: depth))
        }
    }

    @Test func decodesBooleansAndNumbersAsDistinctValues() throws {
        let v = try JSONDecoder().decode(JSONValue.self, from: Data("[1, true, 0, false, 54.0, null]".utf8))
        #expect(v == [1, true, 0, false, 54, nil])
    }
}
