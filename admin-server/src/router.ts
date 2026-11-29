import type { IncomingMessage, ServerResponse } from 'node:http'
import { requireAdmin } from './admin.ts'
import {
  corsHeaders,
  errorBody,
  isOriginAllowed,
  readJson,
  sendJson,
  type HandlerInput,
  type HandlerResult,
} from './http.ts'
import { getArticle, listArticles, transitionArticle } from './routes/articles.ts'
import { generateDraftForTopic, generateWeekly } from './routes/generate.ts'
import { getSettings, updateSettings } from './routes/settings.ts'
import { createTopic, listTopics } from './routes/topics.ts'

type Route = (input: HandlerInput) => Promise<HandlerResult>

function matchRoute(method: string, pathname: string): { route: Route; params: Record<string, string> } | null {
  if (pathname === '/api/admin/content/topics') {
    if (method === 'GET') return { route: listTopics, params: {} }
    if (method === 'POST') return { route: createTopic, params: {} }
  }
  if (pathname === '/api/admin/content/articles') {
    if (method === 'GET') return { route: listArticles, params: {} }
  }
  if (pathname === '/api/admin/content/generate' && method === 'POST') {
    return { route: generateDraftForTopic, params: {} }
  }
  if (pathname === '/api/admin/content/generate-weekly' && method === 'POST') {
    return { route: generateWeekly, params: {} }
  }
  if (pathname === '/api/admin/content/settings') {
    if (method === 'GET') return { route: getSettings, params: {} }
    if (method === 'PUT') return { route: updateSettings, params: {} }
  }

  const transition = pathname.match(/^\/api\/admin\/content\/articles\/([^/]+)\/transition$/)
  if (transition && method === 'POST') {
    return { route: transitionArticle, params: { id: decodeURIComponent(transition[1]) } }
  }
  const article = pathname.match(/^\/api\/admin\/content\/articles\/([^/]+)$/)
  if (article && method === 'GET') {
    return { route: getArticle, params: { id: decodeURIComponent(article[1]) } }
  }
  return null
}

export async function handleRequest(request: IncomingMessage, response: ServerResponse): Promise<void> {
  const headers = corsHeaders(request.headers.origin)
  if (request.method === 'OPTIONS') {
    response.writeHead(isOriginAllowed(request.headers.origin) ? 204 : 403, headers)
    response.end()
    return
  }
  if (request.headers.origin && !isOriginAllowed(request.headers.origin)) {
    sendJson(response, 403, { error: 'Origin not allowed' })
    return
  }

  const host = request.headers.host || 'localhost'
  const url = new URL(request.url || '/', `http://${host}`)
  const matched = matchRoute(request.method || 'GET', url.pathname)
  if (!matched) {
    sendJson(response, 404, { error: 'Not found' }, headers)
    return
  }

  const auth = await requireAdmin(request)
  if (!auth.ok) {
    sendJson(response, auth.status, { error: auth.error }, headers)
    return
  }

  let body: Record<string, unknown> = {}
  if (request.method === 'POST' || request.method === 'PUT') {
    try {
      body = await readJson(request)
    } catch (error) {
      sendJson(response, 400, errorBody(error, 'Invalid JSON body'), headers)
      return
    }
  }

  try {
    const result = await matched.route({ auth, url, params: matched.params, body })
    sendJson(response, result.status ?? 200, result.body, headers)
  } catch (error) {
    console.error('Content engine request failed:', error)
    sendJson(response, 500, errorBody(error), headers)
  }
}
