# Analytics & AI Content Engine — Product Requirements Document

**Version:** 1.0.0  
**Date:** 2026-11-27  
**Status:** Approved requirements baseline

## 1. Confirmed decisions

- Publishing mode: **approval required**.
- Weekly generation target: **five article drafts**.
- Analytics integrations: **GA4, Google Search Console, Meta Pixel and first-party tracking**.
- First-party tracking is foundational.
- No AI-generated article may publish without explicit authorized human approval.

## 2. Business objective

Create a unified platform that connects acquisition, content, visitor behavior, property discovery, inquiries, bookings and revenue. Add an AI editorial engine that can research and prepare five quality drafts per week for human review.

## 3. Analytics modules

Admin navigation:
- Overview.
- Website Traffic.
- Acquisition.
- Properties.
- Bookings.
- Revenue.
- Content Performance.
- Campaigns.
- Reports.
- Settings.

### Executive overview
Display visitors, sessions, page views, inquiries, confirmed bookings, booking conversion, booking value, average booking value, occupancy and organic traffic. Include comparison periods, filters and metric definitions.

### Traffic
Track visitors, sessions, page views, landing/exit pages, referrers, sources, campaigns, device, browser, geography at appropriate aggregation, returning visitors and engagement.

### Acquisition
Group organic search, paid search, paid social, organic social, direct, referral, email and other. Capture UTM source, medium, campaign, content and term where consent allows.

### Property analytics
Views, unique visitors, gallery interactions, availability searches, booking clicks, inquiries, confirmed bookings, booking value, conversion, traffic source and search performance.

### Booking funnel
Visitor → property discovery → property detail → availability search → booking initiation → booking submission → verified booking confirmation. Show drop-off and conversion by property, source and device. A click or thank-you page is not a confirmed booking.

### Financial analytics
Report gross booking value, recognized revenue where defined, expenses, owner payouts and net financial results. Preserve source accounting definitions. Analytics must not mutate the ledger.

### Campaign analytics
Traffic, sessions, property views, inquiries, bookings, conversion, attributed booking value, cost per inquiry when spend exists and ROAS only when spend/revenue are comparable.

## 4. Integrations

### GA4
- Measurement ID and authorized Data API credentials.
- Reporting synchronization.
- Event mapping.
- Consent-aware browser tracking.
- Do not send direct identifiers or guest PII.

Events may include `page_view`, `view_item_list`, `view_item`, `search`, `check_availability`, `begin_checkout`, `generate_lead` and `purchase`, with semantics validated against the actual journey.

### Google Search Console
- OAuth or appropriately secured API access.
- Daily sync.
- Clicks, impressions, CTR, average position, queries, pages, devices and countries.
- Historical backfill within API availability.
- Clearly show freshness and limitations; do not claim real-time rankings.

### Meta Pixel
- Browser events: PageView, ViewContent, Search, Lead, InitiateCheckout and Purchase where applicable.
- Deduplicate browser/server events using event IDs.
- Optional Conversions API only when configured and compliant.
- Respect consent.

### First-party tracking
- Event API.
- Validation.
- Consent.
- Session attribution.
- Deduplication.
- Bot filtering.
- Processing and aggregation.
- Retention.
- Reporting.
- No covert fingerprinting.

## 5. Event taxonomy

| Event | Trigger | Properties |
|---|---|---|
| `page_view` | Page rendered | URL, title, referrer |
| `property_view` | Property detail opened | Property ID |
| `property_gallery_view` | Gallery interaction | Property ID |
| `search` | Search submitted | Validated filters |
| `availability_search` | Dates submitted | Property ID, dates, guest count |
| `booking_click` | Booking CTA clicked | Property ID |
| `booking_started` | Booking flow begins | Property ID |
| `inquiry_started` | Inquiry form opened | Form ID |
| `inquiry_submitted` | Inquiry stored | Inquiry ID |
| `booking_confirmed` | Verified booking | Booking ID, value, currency |
| `content_view` | Article viewed | Article ID, category |
| `content_cta_click` | Article CTA clicked | Article ID, destination |

Version the schema. Avoid personal data in event properties.

## 6. Analytics dashboard behavior

- Date presets and custom ranges.
- Property, destination, source and campaign filters.
- Comparison with previous period.
- Metric explanations.
- Visualizations.
- CSV export.
- Daily/weekly/monthly reporting.
- Scheduled reports where authorized.
- Integration freshness and error status.

## 7. AI Content Engine

### Content categories
Destination Guides, Luxury Travel, Local Experiences, Food and Restaurants, Property Spotlights, Seasonal Travel, Travel Tips, Events and Activities, Travel Planning and Local Culture.

### Topic discovery
Use Search Console queries, existing content performance, property destinations, experiences, seasonal opportunities, approved keyword research and manual ideas. Proposals include title, audience, intent, target/supporting keywords, destination, properties, category, date and rationale.

Do not invent search volume or keyword difficulty.

### Research
Research before writing. Store source title, URL, publisher, retrieval date, claim summary and verification status. Prioritize official and primary sources. Flag unverified claims. Never invent restaurants, addresses, opening hours, prices, events, attractions, restrictions, distances, amenities or availability. Do not copy competitor articles.

### Article output
Each draft includes:
- SEO title and H1.
- Unique slug.
- Excerpt and introduction.
- Structured H2/H3 body.
- Conclusion and CTA.
- Category and tags.
- Meta title and description.
- Canonical URL.
- Open Graph fields.
- Target and supporting keywords.
- Internal links and related properties/articles.
- Featured image, alt text, caption and rights/attribution.
- Author and AI generation metadata.
- Research references.
- Review state and history.

Brand voice: premium, editorial, informative, sophisticated, welcoming and commercially relevant. Avoid filler, repetitive structures and keyword stuffing.

### Quality validation
Check completeness, factual claims, sources, duplication, links, SEO, brand voice, grammar/readability, image rights and sensitive claims. Quality scores are editorial indicators, not proof of truth. Critical factual failures block ready-for-review status.

## 8. Publishing workflow

Weekly target: plan and generate five article drafts.

Pipeline:
1. Plan topics.
2. Research.
3. Generate.
4. Create SEO metadata.
5. Suggest internal links.
6. Select/generate licensed imagery.
7. Validate.
8. Save draft.
9. Notify reviewer.
10. Await explicit approval.
11. Publish immediately or schedule only after approval.
12. Verify publication and record results.

If approval is not given, the article remains unpublished. Five drafts/week is a target, not permission to publish low-quality content.

## 9. Admin UI

Content Engine navigation:
- Overview.
- Editorial Calendar.
- Topic Ideas.
- Research.
- AI Drafts.
- Review Queue.
- Published Articles.
- Automation Settings.
- AI Configuration.
- Performance.

Overview metrics: planned, generated, awaiting approval, approved, scheduled, published, failed and warnings.

Calendar: month/week/list views, drag-and-drop scheduling, filters and topic assignment.

Review queue: title, category, keyword, word count, quality report, research sources, image, generation date, planned date and warnings. Actions: preview, edit, regenerate, approve, reject, schedule and publish now if authorized.

Editor: headings, paragraphs, lists, links, images, captions, quotes, tables, SEO metadata, internal links and preview. Preserve edits and revision history.

## 10. Configuration

Configurable settings:
- Weekly target (default 5).
- Destinations and categories.
- Keywords.
- Brand voice.
- Word count.
- Language.
- Editorial schedule.
- Research sources.
- Image settings.
- AI provider/model.
- Token/cost limits.
- Retry limits.
- Approval requirement.

Approval must remain enabled by default and cannot be silently disabled by automation. Secrets belong in encrypted provider secret storage.

## 11. Content performance intelligence

For each article, display Search Console impressions/clicks/CTR/position, visitors, sessions, engagement, property clicks, inquiries, bookings and attributed booking value.

Recommend:
- Improve titles for high impressions/low CTR.
- Improve internal links for high traffic/low property engagement.
- Expand successful destination topics.
- Create content around evidenced search queries.
- Adjust calendar for supported seasonal trends.

Recommendations require evidence. AI cannot silently rewrite or republish existing content.

## 12. Acceptance

Analytics:
- Four integrations work or documented external configuration blockers exist.
- First-party tracking works independently.
- Core events validate and deduplicate.
- Booking and financial values reconcile.
- Dashboards, filters and exports work.
- Consent is enforced.
- Failures are visible.

Content:
- Five drafts can be planned weekly.
- Research is stored.
- Generation and validation work.
- Approval is mandatory.
- Revisions and scheduling work.
- Publication is idempotent.
- SEO and sitemap updates work.
- Media rights are recorded.
- Analytics and cost tracking work.
- Failures are retryable and observable.
