# RestNest brand guidelines — the operational subset

> Condensed from the RestNest Brand Strategy by Blanc Page Supply (90 pages, six
> documents) into the rules the content engine enforces. The full source lives at
> `/root/scratch/rn-brand-strategy.pdf` on the VPS (sha256
> `0133db0e53b4a299a120fd88633b232b09c87a65332b9fa08d8ce20105d9c73b`).
>
> Everything here is enforced in code, not just documented:
> `worker/src/content-automation.mjs` (prompt rules, validation warnings, cover brief)
> and `scripts/content-runner/` (the optional image-generation step). The prompt rules
> are versioned with `PROMPT_VERSION`; a change to any rule in this file must bump it,
> or an already-drafted topic will never regenerate under the new rules.

## The platform

RestNest is **a private hospitality collection rooted in British Columbia**. The
platform is **Private British Columbia** — a curated collection of exceptional
properties, local expertise, and seamless care in Kelowna, Whistler and the Sunshine
Coast. Not a global platform, not an Airbnb alternative.

"Beyond Luxury" is retired as a headline claim. The brand never announces how good it
is; it shows it.

## The voice in one sentence

RestNest writes the way a trusted insider speaks, with warmth, precision, and a quiet
confidence that never needs to announce itself.

The reference set: Aman, Soho House, Monocle, NetJets, The Nightfall Group — they
describe rather than declare, trust the reader, and add only what the thing itself
cannot communicate.

## The five tonal qualities

| Quality | Do | Don't |
| --- | --- | --- |
| **Restrained** | One precise detail carries the weight of five vague adjectives | Stack modifiers, repeat the point, use words that fit any luxury property anywhere |
| **Specific** | Name the place, the moment, the specific thing | Generic destination language ("nestled among the mountains", "steps from world-class dining") |
| **Warm** | A person with local knowledge and real interest in the guest | Corporate warmth ("we are committed to ensuring your satisfaction"), hollow hospitality phrases |
| **Confident** | State facts; short sentences, active voice, declarative | Hedge ("we believe", "we strive to", "we hope you'll find") |
| **Sensory but economical** | One or two physical details, then stop | Purple prose; describing the feeling of luxury in the abstract |

## What the voice never does

- Never exclamation points. Enthusiasm comes through specificity and warmth, not punctuation.
- Never apologises or over-qualifies ("We're sorry for any inconvenience").
- Never writes about itself in the third person in guest-facing copy.
- Never over-explains the concierge offering. Name what's available; let the behaviour prove the claim.

## Words and phrases that are default moves (replace, don't use)

world-class · unparalleled · unforgettable · luxury (stacked as an adjective on
everything) · stunning · breathtaking · nestled · boasting / boasts ·
state-of-the-art · "we are committed to" · "we strive to" · "our team of dedicated
professionals" · truly exceptional · one-of-a-kind · "elevate your experience" ·
"elevate your stay" · delve · tapestry · seamless · "curated escape" · "discover the
magic" · nestles · "it is important to note" · "whether you're" · "look no further" ·
"in conclusion"

They are not categorically banned, but they are default moves that require replacing
with something more specific and owned.

## The test (applied to every piece of copy)

1. **Could a booking platform have written this?** If yes, rewrite it.
2. Does it sound like a person who knows this place and these guests? If not, make it more specific.
3. Is there a word that could be cut without losing the meaning? Cut it.
4. Does it sell too hard? Pull back — the brand earns trust through restraint, not pressure.

## Two registers

Articles and all guest-facing Journal content use the **guest register**: slightly
warmer, more sensory, more experiential. The guest is being invited into something.
Sentences can be a touch more evocative; details more atmospheric. (The homeowner
register — more grounded, direct, partnership-oriented — applies to Management-page
and homeowner communications only.)

## The Journal

Not a blog. **Editorial destination content**, written in the RestNest voice, that
introduces guests to the private side of each BC market: destination guides, seasonal
itineraries, and local knowledge pieces that build trust and SEO simultaneously.

## Visual identity (what generated images must obey)

### Palette

- Warm off-black `#1A1814` (primary dark — dark timber, dark water, alpine shadow)
- Linen cream `#F4EFE6` (primary light — morning light on a BC lake)
- Stone grey `#B8AFA5` and dark stone `#5C5855` (supporting neutrals)
- Accent directions: muted slate blue-green (water), warm stone/greige (landscape),
  dusty sage/forest, warm vineyard terracotta. One accent, used with restraint.
- **Gold `#C9A14A` is retired.** No gold, rose gold or champagne; no jewel tones that
  read as generic hotel luxury (emerald, sapphire, burgundy).

### Photography art direction (three categories)

- **Property and architecture.** Specific, compositionally considered, atmospherically
  lit. Shows what words cannot: the scale of a window against the lake, light through
  a room at a particular hour, the grain of a material. **No wide-angle distortion.**
- **Destination and landscape.** Atmospheric and specific, seen from ground level —
  **not drone tourism shots from altitude**. Kelowna: vineyard light, lake warmth, the
  gold-green of the Okanagan. Whistler: alpine scale, snow, blue-white of high
  elevation, old timber. Sunshine Coast: coastal softness, the grey-green inlet, the
  muted PNW palette.
- **Lifestyle and presence.** People suggested, never shown as tourism subjects: a
  hand on a wine glass, feet by a fire, the back of a figure at a view. **No posed
  guests.**

### Colour and treatment

Consistent grade: **warm, slightly pulled-back saturation. Natural light. No HDR. No
heavy contrast filters.** Avoid golden-hour clichés; BC light is interesting at dawn,
at overcast midday, at the hour before dusk when the lake goes silver.

### What photography must avoid

No staged lifestyle shots with visibly posing guests · no wide-angle distortion on
interiors · no aerial drone photography as a primary image (one orientation shot per
property at most, never the hero) · **no stock photography in any guest-facing
application** · nothing that could belong to a different property in a different
place.

### Typography (for any typeset surfaces)

Editorial display serif with genuine character (not a font-library luxury default) +
humanist body sans. Two weights per family maximum. Generous tracking on uppercase
display type, tight on body. Clear but quiet hierarchy.

## Where these rules are enforced

- `worker/src/content-automation.mjs` — the generation prompt (tone rules, banned
  phrases, platform line, the test), `validateDraft` brand-voice warnings, and
  `buildCoverBrief` (art direction + destination palettes for generated covers).
  `PROMPT_VERSION` bumps whenever the prompt rules change.
- `scripts/content-runner/runner-core.mjs` + `run-drafts.mjs` — the optional,
  env-gated image-generation step (`IMAGE_API_URL` / `IMAGE_API_KEY` /
  `IMAGE_MODEL` / `IMAGE_SIZE`; disabled when unset). Generated covers are uploaded
  to R2 through `POST /admin/content/covers` (runner token), and the Worker accepts a
  reported cover only when its URL lives on the configured media host — otherwise the
  property-photography fallback (`selectCoverImage`) stays in force.
- Covers and art are **inputs to human review**, like the drafts themselves: ADR-004
  means automation never approves and never publishes.

## Generated imagery policy

Generated covers are permitted as Journal cover art when the provider's terms give
RestNest rights to the output, and they must follow the art direction above (no gold
`#C9A14A`, no text/watermarks, ground-level, no posed people, no drone, no
golden-hour cliché, no HDR). A generated cover is recorded with `license_status =
'generated'` and the provider name in the attribution, so the reviewer can overrule
it. Stock photography is never acceptable in guest-facing applications; the R2
property-photography fallback is always the safe default.
