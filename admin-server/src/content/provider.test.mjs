import test from 'node:test'
import assert from 'node:assert/strict'
import { generateDraft, slugify } from './provider.ts'

test('slugify produces a stable ascii slug', () => {
  assert.equal(slugify('Dónde dormir en Tulum – Guía 2026'), 'donde-dormir-en-tulum-guia-2026')
})

test('local draft generator works with no credentials and is labelled as a mock', async () => {
  const saved = {
    baseUrl: process.env.CONTENT_AI_BASE_URL,
    apiKey: process.env.CONTENT_AI_API_KEY,
  }
  delete process.env.CONTENT_AI_BASE_URL
  delete process.env.CONTENT_AI_API_KEY
  try {
    const draft = await generateDraft({
      title: 'Where to stay in Tulum',
      description: 'A practical guide for first-time visitors.',
      targetKeyword: 'tulum stays',
      sources: [],
    })
    assert.equal(draft.provider, 'mock')
    assert.equal(draft.model, 'deterministic-local')
    assert.equal(draft.tokenUsage, 0)
    assert.equal(draft.estimatedCost, 0)
    assert.match(draft.body, /Where to stay in Tulum/)
    assert.match(draft.body, /mock draft/)
    assert.ok(draft.warnings.some((warning) => warning.includes('No approved research sources')))
  } finally {
    if (saved.baseUrl !== undefined) process.env.CONTENT_AI_BASE_URL = saved.baseUrl
    if (saved.apiKey !== undefined) process.env.CONTENT_AI_API_KEY = saved.apiKey
  }
})

test('only approved source domains contribute claims', async () => {
  const saved = {
    baseUrl: process.env.CONTENT_AI_BASE_URL,
    apiKey: process.env.CONTENT_AI_API_KEY,
  }
  delete process.env.CONTENT_AI_BASE_URL
  delete process.env.CONTENT_AI_API_KEY
  try {
    const withApproved = await generateDraft({
      title: 'Local guide',
      description: '',
      approvedSourceDomains: ['example.com'],
      sources: [
        { title: 'Approved', url: 'https://www.example.com/a', claimSummary: 'Verified detail' },
        { title: 'Not approved', url: 'https://other.test/b', claimSummary: 'Unverified detail' },
      ],
    })
    assert.match(withApproved.body, /Approved/)
    assert.match(withApproved.body, /Verified detail/)
    assert.doesNotMatch(withApproved.body, /Not approved/)
    assert.doesNotMatch(withApproved.body, /Unverified detail/)
  } finally {
    if (saved.baseUrl !== undefined) process.env.CONTENT_AI_BASE_URL = saved.baseUrl
    if (saved.apiKey !== undefined) process.env.CONTENT_AI_API_KEY = saved.apiKey
  }
})
