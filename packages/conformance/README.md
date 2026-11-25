# Conformance

Shared vectors (`vectors/`) and trial fixtures (`fixtures/`) that keep the TypeScript, Kotlin and
Swift engines identical (ADR-02, OPS-04). CI runs every vector on all three platforms.

`vectors/settle-*.json` cover the soft-question settler (`apps/web/src/domain/engine/settle.ts`):
before the judge round, a runner settles what rules can (`settleVerdicts`), so settled qhashes
appear in `verdictsAfter` and never in `judgeBatches`. They use the `NCT990005xx-settle-*.json`
fixtures, whose soft questions carry the exact wording the settler must (or must not) read.

`hearth/` holds the Hearth family-circle vectors (format `hearth-1`): the privacy-ladder routing
choice (`ladder.json`), which family device may host a relayed batch (`hosts.json`), the strict parsers of what lives inside a circle ciphertext
(`envelope.json`), last-writer-wins merging (`lww.json`), pairing codes and the short
authentication string (`pairing.json`), and the cross-platform cryptography (`crypto.json`: key
ids, pairing keys, document ids, and boxes each platform must open). `direct.json` covers the
WebRTC fast path: the signalling messages (hello, offer, answer, bye) carried signed and sealed in
the circle inbox, the one-SHA-256-fingerprint SDP rule, who offers, signal freshness, the route
decision, and the data-channel frame (a mailbox item moved as it is), so iOS can join the same
protocol.

`crossroads/crossroads.json` covers Crossroads above the engine (the engine is in
`vectors/crossroads-*.json`): the comparison table's cell IDs and values, the template paragraph,
the Keep-doors-open brief JSON, the on-device narrative validator (cited sentences only, no advice
or prognosis in any app language, numbers only from the cited cells) and the Door Check hand-off
that opens Crossroads on the drug the patient checked. Generated from the web by
`apps/web/src/application/crossroads/conformance.test.ts` (`UPDATE_FIXTURES=1`).
