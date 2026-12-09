---
'@myanlex/application': minor
'@myanlex/sdk': minor
---

Add batch versions of every language operation. The application gains
`batchDetect`, `batchNormalize`, `batchConvert` (each item carries its own
`from`, `to` and `validateSource`), `batchValidateOrthography`, `batchTokenize`
and `batchSegmentWords`; the HTTP SDK gains the matching `batchDetect`,
`batchNormalize`, `batchConvert`, `batchValidateOrthography`, `batchTokenize`
and `batchSegment` for the new `/v1/batch/*` routes. Each item succeeds or fails
on its own, under the existing batch limits.
