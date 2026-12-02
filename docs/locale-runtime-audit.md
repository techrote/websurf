# Default collation is part of the replay runtime

The v4 simulation uses `String.localeCompare` to resolve equal-time terminal hits and to order equal-time trigger events. Course object IDs reject Unicode, but their accepted ASCII alphabet still includes upper and lower case. That is enough for default locale to affect physics.

`node tools/locale-trigger-audit.mjs` launches isolated children with six `LANG`/`LC_ALL` settings. Each child uses the same Node executable, ICU version, validated course JSON, launch settings and input. The original before-fix report is preserved in `docs/evidence/locale-trigger-audit.json`. The current command writes a separate `docs/evidence/locale-identity-audit.json`, asserting both the old collision and the repaired identity partition.

The course has two coincident authored portals named `a` and `A`, with different destinations. At both 66 and 100 Hz:

| Default collation | Resolved case order | Selected portal | Arrival x |
| --- | --- | --- | --- |
| en-US | Lowercase first | `object:a` | -1000 |
| da-DK | Uppercase first | `object:A` | +1000 |

The same difference reverses coincident split event ordering. A Turkish locale also changes the order of accepted `i` and `I`. Unicode `ä` is rejected by normal document validation; the reproduction does not bypass that validator.

At the time of the audit, identity settings used the browser user agent alone as `numericRuntime`. The fixture supplies the same constant user-agent string in every child and demonstrates identical legacy identity keys despite the different selected destination. This is an identity omission, not evidence that a verified replay can silently pass with the wrong result: the existing exact replay verification still detects divergent state and events.

The implemented compatibility repair is centralized in `makeRunIdentity`: before hashing settings it calls `withTriggerCollation(settings)` from `runtime-identity.mjs`. This retains all supplied settings, including `numericRuntime`, and replaces a reserved `triggerCollation` field with the actual seven values from `new Intl.Collator().resolvedOptions()`. Callers cannot spoof that field. All Node and browser identity callers receive the same repair without separate changes at live-play, race, theatre, collection and demonstration call sites.

The resolved locale, usage, sensitivity, punctuation, collation, numeric and case-order fields separate the observed cases. The post-fix audit confirms that legacy keys collide and new keys differ at both supported rates while the actual v4 portal outcomes remain unchanged. Five focused tests also cover absent runtime settings, spoofed descriptors, repeated same-locale identity and persistence of legacy PB summaries.

### Existing records

This intentionally changes the settings hash, including for an owner whose locale has not changed. Existing PBs remain stored under their original keys; they are not deleted or silently re-keyed. They do not count as current compatible PBs or race targets. A new verified run establishes a PB under the current identity. Exact replay verification and explicit runtime compatibility checks remain required; a saved old summary is not proof that its replay belongs to the new partition.

This preserves current v4 movement semantics. Replacing `localeCompare` with codepoint ordering would instead change the winner of existing coincident triggers; that requires a deliberate physics revision and a migration decision. It is unnecessary for the narrower identity repair.

Resolved collation is not a proof of identical ICU implementation or portable floating-point results. Browser/runtime partitioning remains conservative, and exact replay verification remains authoritative. This Node audit does not qualify a physical browser GPU or subjective movement feel.
