---
title: 'Rebuild /management on the owner review, on brand tokens, with breathing images'
type: 'feature'
created: '2026-12-14'
status: 'done'
route: 'one-shot'
---

# Rebuild /management on the owner review, on brand tokens, with breathing images

## Intent

**Problem:** the owner review at `https://restnest-owner-review.shervz.chatgpt.site/` was revised after #99 rebuilt `/management` from an earlier draft, so the live page carried superseded copy. On top of that, `/management` was the only public marketing page still styled with Tailwind's cool grays (`gray-200`, `text-gray-600`) instead of the warm brand values the rest of the product uses, and its two large photographs were static.

**Approach:** take the review's text verbatim rather than paraphrasing it, converge the page onto the tokens already present in six other files, and animate the images with CSS keyframes instead of a JS tween. Three files: `ManagementPageClient.tsx` (copy, tokens, heading constants), `globals.css` (Ken Burns keyframes, the descender guard), `page.tsx` (metadata fallback wording).

## Suggested Review Order

- The heading tokens, so the rest of the file reads as intent rather than 190 characters of class string per heading.
  [ManagementPageClient.tsx:196](../restnest-nextjs/src/app/management/ManagementPageClient.tsx#L196)
- The sample figures, which are the review's numbers exactly — including U+2212 for negatives, not a hyphen.
  [ManagementPageClient.tsx:60](../restnest-nextjs/src/app/management/ManagementPageClient.tsx#L60)
- The two animated images: `.ken-burns` on the hero and `.ken-burns ken-burns-reverse` on the statement image, both inside `overflow: hidden` boxes.
  [ManagementPageClient.tsx:593](../restnest-nextjs/src/app/management/ManagementPageClient.tsx#L593)
- The keyframes themselves, and why `scale` never drops below 1.
  [globals.css:164](../restnest-nextjs/src/app/globals.css#L164)
- The descender guard, which is the one line here that only a browser would have caught.
  [globals.css:215](../restnest-nextjs/src/app/globals.css#L215)

## Notes

**Copy was diffed, not eyeballed.** The check worth repeating: strip `<style>`, `<script>`, `<head>` and comments from the review, split what remains on tags, normalise whitespace, and test every resulting block of ≥3 characters for presence in the same treatment of the live staging HTML. That is **149 checked / 146 present**. The 3 misses are the whole of the intentional divergence — the review's form is a `mailto:` draft stub and says so under the submit button, while this page posts to the Worker inquiry endpoint and swaps to a "Request received" panel; and the review's footer link is sentence-case "Privacy policy" where `Footer.tsx` says "Privacy Policy" on every page of the real site. A shared component outranks a prototype.

**Why CSS and not GSAP.** The page already loads GSAP for the SplitType heading reveal, so a tween was available. It is still the wrong tool here: a 26-second infinite pan driven from the main thread is exactly the work the compositor does for free, and a CSS animation pauses when the tab is backgrounded. Only `transform` is animated, so no layout or paint runs per frame. Every keyframe keeps `scale ≥ 1.03` while translating by at most 1.5 %, which is what guarantees the image can never slide far enough to expose an edge of its box — a Ken Burns that reveals its own frame is worse than a static image. `.ken-burns-reverse` overrides only `animation-name`, `duration` and a negative `delay`, so the hero and the statement image are never in the same phase.

**The descender trap.** SplitType wraps each word in an `overflow: hidden` box so characters can slide up into view. A display heading at `leading-[1.06]` is tighter than Cormorant Garamond's own descender box, so the mask cuts the tail off "p", "y" and "g" — visible in "Local expertise for your vacation rental." at every viewport. `.management-heading .word` adds `padding-bottom: .14em` and cancels it with `margin-bottom: -.14em`: the mask grows downward without changing the visual line spacing. Asserted as 7 headings / 0 clipped word boxes.

**Capturing this page is a timing problem.** `.reveal-text` starts at `opacity: 0` and the reveal is driven by JS after a dynamic `import()`, with a 900 ms fallback timer per heading. A screenshot taken before roughly 2 s shows headings that are mid-slide or invisible, which reads as a broken layout and is not one. Every audit below waited for the reveals to settle, and reports `hidden` as a count of `.fadeIn`/`.reveal-text` elements lacking `.visible`.

| width | docHeight | horizontal overflow | broken images | unsettled reveals | console errors | page errors |
|---|---|---|---|---|---|---|
| 1440 | 6,026 px | none (1430/1430) | 0 | 0 of 7 | 0 | 0 |
| 768 | 7,885 px | none (758/758) | 0 | 0 of 7 | 0 | 0 |
| 390 | 9,166 px | none (390/390) | 0 | 0 of 7 | 0 | 0 |

**What is deliberately not fixed here.** At 768 px the shared footer's `info@restnest.ca` link runs 8 px past its own box and the `RESTNEST` wordmark 6 px past its wrapper. The same probe on `/` reports the same two offenders at the same amounts, so it predates this work and lives in `Footer.tsx`; no viewport scrolls horizontally, so it is cosmetic. Recorded in `KNOWN_ISSUES.md` rather than widened into this commit.

**The `<title>` you see on staging is not the one in `page.tsx`.** `buildMetadataFromSEO` prefers the D1 `seo_settings` row, and that row still holds `meta_title = 'Luxury Property Management BC | RestNest Rentals'`. The code fallback now reads *"Vacation Rental Management in Whistler & Kelowna | RestNest"*; making the served head match is a data write and is tracked in `KNOWN_ISSUES.md` under `#100`.

Confirmed against the served document rather than inferred: `http://127.0.0.1:3001/management` is 101,106 B and carries the new body (h1 *"Local expertise for your vacation rental."*, 3 `ken-burns` class occurrences) with the row's legacy `<title>`, `description`, `keywords` and `og:title` — the new page and the old head in one file. `scripts/update-management-seo.sh` is the write path, and its `META_TITLE` / `META_DESCRIPTION` / `KEYWORDS` / `OG_IMAGE_URL` defaults were retargeted to the fallback object above word for word, so the operator-side operation is one command and a token; it deliberately never writes `canonical_url`, which keeps D-014's relative path intact.
