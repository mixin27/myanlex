---
'@myanlex/types': minor
'@myanlex/core': minor
'@myanlex/application': minor
'@myanlex/sdk': minor
---

Add Burmese numbers and Gregorian dates from the CLDR `my` data. Core exports
`formatBurmeseNumber`, `parseBurmeseNumber` and `isBurmeseNumberValue` (profile
`burmese-numbers-v1`), and `formatBurmeseDate`, `parseBurmeseDate` and
`isIsoCalendarDate` (profile `burmese-gregorian-dates-v1`). The application
gains `formatNumber`, `parseNumber`, `formatDate` and `parseDate`, and the SDK
methods of the same names call the new `/v1/numbers/*` and `/v1/dates/*` routes.
Parsing returns `value: null` for text that is not a number or date.
