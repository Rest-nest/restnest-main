import { NextRequest } from 'next/server'
import { checkoutHandler } from '@/lib/checkout/http'
export const runtime = 'nodejs'
export async function GET(request: NextRequest) { return checkoutHandler(request, 'status') }
