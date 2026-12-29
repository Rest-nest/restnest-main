import { apiPost, workerOrigin } from './restnest-api'

// Configure owner enquiries independently of the public listings and booking data.
export function postOwnerEnquiry(body: unknown) {
  const origin = process.env.RESTNEST_CRM_API_ORIGIN?.trim().replace(/\/+$/, '') || workerOrigin
  if (!origin) throw new Error('Owner enquiry service is not configured')
  return apiPost<{ ok?: boolean; clientId?: string | null }>('/api/owner-enquiries', body, origin)
}
