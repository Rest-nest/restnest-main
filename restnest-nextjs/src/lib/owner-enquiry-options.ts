// Option lists shared by the /owners form and its API route.
//
// These mirror the canonical pipeline option arrays (cities, property types,
// situations, goals, timings) that the Worker validates against in
// validateOwnerEnquiry. They are duplicated here because the Next.js site
// cannot import from the Worker; keep them in sync with pipeline.json.

export const CITY_OPTIONS = [
  'Vancouver',
  'Whistler',
  'Kelowna',
  'Sunshine Coast',
  'Other',
] as const

export const PROPERTY_TYPE_OPTIONS = [
  'Detached home / estate',
  'Townhouse',
  'Condo / apartment',
  'Other',
] as const

export const SITUATION_OPTIONS = [
  'Personal use / not currently rented',
  'I manage the rentals myself',
  'Another manager handles the rentals',
  'Occupied under a longer-term tenancy',
  'Purchasing or preparing the property',
  'Other',
] as const

export const GOAL_OPTIONS = [
  'Balance income with personal use',
  'Maximize net rental income',
  'Cover ownership costs',
  'Protect and maintain the home',
  'Delegate the rental work',
  'Explore the potential',
] as const

export const TIMING_OPTIONS = [
  'As soon as practical',
  'Within 1–3 months',
  'Within 3–6 months',
  'More than 6 months away',
  'Exploring / not sure',
] as const

// The bedroom select mirrors the management form's range (Studio + 1–20).
export const BEDROOM_OPTIONS = ['Studio', ...Array.from({ length: 20 }, (_, i) => String(i + 1))] as const

export type CityOption = (typeof CITY_OPTIONS)[number]
export type PropertyTypeOption = (typeof PROPERTY_TYPE_OPTIONS)[number]
export type SituationOption = (typeof SITUATION_OPTIONS)[number]
export type GoalOption = (typeof GOAL_OPTIONS)[number]
export type TimingOption = (typeof TIMING_OPTIONS)[number]
export type BedroomOption = (typeof BEDROOM_OPTIONS)[number]