import { NextRequest } from 'next/server'
import { checkoutHandler } from '@/lib/checkout/http'
export const runtime = 'nodejs'
export async function POST(request: NextRequest) { return checkoutHandler(request, 'confirm') }
