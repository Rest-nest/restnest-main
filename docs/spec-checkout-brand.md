---
title: 'Align checkout preview with RestNest branding'
type: 'style'
created: '2026-10-25'
status: 'done'
route: 'one-shot'
---

# Align checkout preview with RestNest branding

## Intent

Use the existing gold #ac9576, dark #222933, Montserrat and Cormorant Garamond tokens. Match property booking panels with squared desktop borders, mobile corner rounding, consistent field/button spacing and a light gold summary. Preserve the mock checkout behavior.

## Review order

- `restnest-nextjs/src/components/CheckoutPayment.tsx`: gold buttons and numbered steps, shared input treatment, panel borders and spacing, light summary, readable dark text and focus indicators.
- `restnest-nextjs/src/components/CheckoutPreviewLink.tsx`: matching gold panel and keyboard focus treatment.
- `restnest-nextjs/src/app/booking/checkout/page.tsx`: existing white page background.

## Verification

- Targeted ESLint and TypeScript checks passed.
- Browser inspection confirmed gold rgb(172, 149, 118), existing font families and square desktop corners. Initial form and quote review inspected; final browser error log empty.
- Independent review identified insufficient gold-on-white focus contrast; replaced custom gold focus indicators with the brand dark token.
- Responsive corner/spacing classes reviewed in code; no mobile viewport test performed.
- No payment behavior, deployment or external writes changed.
