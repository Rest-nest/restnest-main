---
title: 'Keep property titles stable during hydration'
type: 'bugfix'
created: '2026-10-25'
status: 'done'
route: 'one-shot'
---

# Keep property titles stable during hydration

## Intent

**Problem:** The global route animation effect could add `visible` to a server-rendered property title before its streamed route completed hydration, causing an attribute mismatch. Property routes already select minimal animation mode.

**Approach:** Remove the unnecessary `reveal-text` opt-in from the property H1. Its title renders visible in HTML and is no longer selected for imperative animation mutations. Preserve typography, spacing and booking behavior.

## Suggested Review Order

- Keep the title outside the global DOM animation selector.
  [page.tsx:300](../restnest-nextjs/src/app/properties/%5Bslug%5D/page.tsx#L300)
- Existing property animation mode explains why this title needs no reveal effect.
  [RouteAnimations.tsx:32](../restnest-nextjs/src/components/RouteAnimations.tsx#L32)

## Verification

- Opened Catbird House in the local browser: title visible with computed opacity 1; no `reveal-text` or `visible` class on the H1.
- Browser error log contained no hydration errors during the verified load.
- Independent review found no concrete regression.
- TypeScript and lint on the changed page passed. Full lint still reports the same 29 existing errors and four warnings in other files.
