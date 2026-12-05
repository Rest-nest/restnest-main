#!/usr/bin/env node
// Why did the Worker call a Hermes answer "not valid JSON"? The queue cannot say:
// it stores only the rejection reason, never the text. This script asks the same
// proxy, with the same prompt builder from worker/src/content-automation.mjs, and
// reports what parseDraft actually saw — the JSON.parse error, the offset it
// failed at, and the characters around it.
//
//   node scripts/content-runner/probe-draft-format.mjs                 # 2 drafts
//   node scripts/content-runner/probe-draft-format.mjs --runs=5 --save-dir=/tmp/drafts
//
// It touches no database, no queue and no credential file, and it publishes
// nothing. Only the Worker decides what is legal; this just makes the answer
// visible.

import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import { buildGenerationPayload, parseDraft, PROMPT_VERSION } from '../../worker/src/content-automation.mjs'
import { contentFromResponse, flattenMessages, DEFAULT_HERMES_URL, DEFAULT_HERMES_MODEL } from './runner-core.mjs'

// The same brief scripts/qa-first-draft.sh files, so a rejected answer here is
// the same answer the queue rejected.
const TOPIC = {
  id: 'probe',
  title: 'Booking a longer stay in B.C.: what the written agreement should settle',
  description: 'A guest-facing guide to booking a month or more in British Columbia. Explain, for a traveller rather than a lawyer, what a written agreement should settle up front: the term, what is included, how repairs and upkeep are divided, and how a dispute gets resolved. Use only the approved research sources for anything about rights, responsibilities or process. Do not state prices, dates, forms, fees or hotline numbers. Do not describe RestNest properties, availability or reviews. Roughly 320 words, Markdown headings, plain language.',
  target_keyword: 'long stay rental British Columbia',
  supporting_keywords: JSON.stringify([
    'extended stay rental BC',
    'written tenancy agreement',
    'month to month stay',
    'tenant responsibilities',
    'maintenance and repairs',
  ]),
  search_intent: 'informational',
  destination: 'British Columbia',
  category: null,
}

const SOURCES = [
  {
    source_url: 'https://www2.gov.bc.ca/gov/content/housing-tenancy/residential-tenancies/starting-a-tenancy',
    source_title: 'Start a new tenancy - Province of British Columbia',
    publisher: 'Province of British Columbia',
    claim_summary: 'Landlords must prepare a written agreement for every tenancy, and the page lists what a tenancy agreement covers and how a landlord may screen applicants.',
    verification_status: 'verified',
  },
  {
    source_url: 'https://www2.gov.bc.ca/gov/content/housing-tenancy/residential-tenancies/during-a-tenancy',
    source_title: 'During a tenancy - Province of British Columbia',
    publisher: 'Province of British Columbia',
    claim_summary: 'Once a tenancy is underway the landlord is responsible for most repairs, the tenant handles basic upkeep and must report maintenance needs, and landlord access to the unit is limited to defined situations.',
    verification_status: 'verified',
  },
]

// Migration 0008's seeded row, which is what staging and the simulation both had.
const SETTINGS = {
  preferred_word_count: 320,
  default_language: 'en',
  brand_voice: 'Warm, precise, locally informed; no unverified claims.',
  image_license: 'Unverified — do not publish without review.',
  approved_source_domains: JSON.stringify(['gov.bc.ca']),
}

function arg(name, fallback) {
  const hit = process.argv.find((entry) => entry.startsWith(`--${name}=`))
  return hit ? hit.slice(name.length + 3) : fallback
}

/**
 * Replays parseDraft's two candidates, but keeps the failure detail the Worker
 * throws away: which candidate died, with what message, and what the text looked
 * like at the offset where JSON.parse gave up.
 */
function diagnose(raw) {
  const cleaned = String(raw).trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim()
  const start = cleaned.indexOf('{')
  const end = cleaned.lastIndexOf('}')
  const candidates = [cleaned]
  if (start >= 0 && end > start) candidates.push(cleaned.slice(start, end + 1))

  const report = {
    wrapped_in_fence: /^```/i.test(String(raw).trim()),
    opens_with_brace: cleaned.startsWith('{'),
    quote_count: (cleaned.match(/"/g) || []).length,
    heading_lines: (cleaned.match(/^#{1,6} /gm) || []).length,
    literal_newlines_in_strings: 0,
    candidates: [],
  }

  candidates.forEach((candidate, index) => {
    try {
      const parsed = JSON.parse(candidate)
      const title = typeof parsed?.title === 'string' ? parsed.title : ''
      const body = typeof parsed?.body === 'string' ? parsed.body : ''
      report.candidates.push({ index, parsed: true, keys: Object.keys(parsed).join(','), title, words: body.split(/\s+/).filter(Boolean).length })
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      const at = Number(/position (\d+)/.exec(message)?.[1] ?? -1)
      report.candidates.push({
        index,
        parsed: false,
        message,
        at,
        around: at >= 0 ? candidate.slice(Math.max(0, at - 70), at + 70).replace(/\n/g, '\\n') : candidate.slice(0, 120).replace(/\n/g, '\\n'),
      })
    }
  })
  return report
}

async function callHermes({ url, model, payload, timeoutMs }) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        model,
        messages: payload.messages,
        temperature: payload.temperature,
        max_tokens: payload.max_tokens,
        stream: false,
      }),
      signal: controller.signal,
    })
    if (!response.ok) throw new Error(`proxy answered ${response.status} ${(await response.text()).slice(0, 200)}`)
    const json = await response.json()
    return { text: contentFromResponse(json).trim(), finish: json?.choices?.[0]?.finish_reason ?? '?', usage: json?.usage ?? {} }
  } finally {
    clearTimeout(timer)
  }
}

async function main() {
  const url = arg('url', process.env.RUNNER_HERMES_URL || DEFAULT_HERMES_URL)
  const model = arg('model', process.env.RUNNER_HERMES_MODEL || DEFAULT_HERMES_MODEL)
  const runs = Math.min(8, Math.max(1, Number(arg('runs', 2))))
  const expectChars = Number(arg('expect-chars', 0))
  const saveDir = arg('save-dir', '')
  const timeoutMs = Math.min(600_000, Math.max(10_000, Number(arg('timeout-ms', 420_000))))

  const payload = buildGenerationPayload({ topic: TOPIC, settings: SETTINGS, sources: SOURCES, model })
  const briefChars = flattenMessages(payload.messages).length

  console.log(`prompt_version=${PROMPT_VERSION} brief_chars=${briefChars} model=${model} url=${url}`)
  if (expectChars) console.log(briefChars === expectChars ? `brief matches the logged runner brief (${expectChars})` : `BRIEF MISMATCH: expected ${expectChars}, built ${briefChars}`)
  if (saveDir) mkdirSync(saveDir, { recursive: true })

  let accepted = 0
  for (let run = 1; run <= runs; run += 1) {
    console.log(`\n--- run ${run}/${runs} ---`)
    let result
    try {
      result = await callHermes({ url, model, payload, timeoutMs })
    } catch (error) {
      console.log(`  call failed: ${error instanceof Error ? error.message : String(error)}`)
      continue
    }
    const verdict = parseDraft(result.text)
    const words = (result.text.match(/\S+/g) || []).length
    console.log(`  chars=${result.text.length} words=${words} finish=${result.finish} tokens=${result.usage.total_tokens ?? '?'} verdict=${verdict.ok ? 'ACCEPTED' : 'REJECTED: ' + verdict.error}`)
    if (verdict.ok) {
      accepted += 1
      console.log(`  title="${verdict.draft.title}"`)
    } else {
      const detail = diagnose(result.text)
      console.log(`  fence=${detail.wrapped_in_fence} starts_with_brace=${detail.opens_with_brace} headings=${detail.heading_lines} quotes=${detail.quote_count}`)
      for (const candidate of detail.candidates) {
        if (candidate.parsed) console.log(`  candidate ${candidate.index}: parses, keys=${candidate.keys}, title="${candidate.title}", body_words=${candidate.words}`)
        else console.log(`  candidate ${candidate.index}: ${candidate.message}\n    around: ${candidate.around}`)
      }
      if (saveDir) {
        const file = join(saveDir, `rejected-${run}.txt`)
        writeFileSync(file, result.text)
        console.log(`  raw saved to ${file}`)
      }
    }
    if (!saveDir) console.log(`  head: ${JSON.stringify(result.text.slice(0, 160))}`)
  }

  console.log(`\nsummary: ${accepted}/${runs} accepted by parseDraft`)
  process.exit(accepted === runs ? 0 : 1)
}

main().catch((error) => {
  console.error(`probe failed: ${error instanceof Error ? error.stack ?? error.message : String(error)}`)
  process.exit(1)
})
