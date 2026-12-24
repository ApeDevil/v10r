# Asset rights manifest: adoption guide

Read `src/lib/credits/asset-rights.ts` and the "asset rights" part of `src/lib/credits/registry.gate.test.ts`, which the card does not name: that is the check.

1. Walk the folder and compare it with the records, both ways: file without record, record without file. Nothing found, or no such folder: fail.
2. Collect the records of all owners first, then group by file: more than one is a problem, also when they agree.
3. The library's license test looks at the characters only; `Nope` passes. Compare with the SPDX list (npm `spdx-license-ids`), and allow
   `LicenseRef-` ids for public-domain works and single agreements. Match exactly: `CC BY 4.0` is a label, not an id.
4. `requiresAttribution` knows the Creative Commons licenses with BY only, all variants and versions. Licenses such as OFL, MIT or Apache also ask to keep
   a notice; decide what your page says about them.
5. The label for readers: `CC-BY-SA-4.0` becomes `CC BY-SA 4.0`, `CC0-1.0` becomes `CC0 1.0`; never show `LicenseRef-`.
6. An exemption is stale when its file is gone **or** has a record. The library checks this per folder only.
7. The library has no test for a second copy; it shows up as a file without a record. Look for names such as `CREDITS`, `LICENSE`, `ATTRIBUTION`, `NOTICE`
   at any depth, and report them as that, not also as "no record". An entry in the list of own files does not excuse one.
8. The check shows that a record exists and is well formed. It does not show that the use is allowed; say so where people read the result.

**Added from the retest, not tested again**

- The test file is on the card, but only as evidence, not as the code to take.
- Follow symbolic links or report them; a filter for plain files skips them without a word.
- Creative Commons ids may end in a country (`CC-BY-SA-2.0-UK`). SPDX has ids for some public-domain statements: `CC-PDDC`, `CC-PDM-1.0`.
- A name search also hits `license-plate.png`: leave out media files.
