import { NextRequest, NextResponse } from 'next/server'
import { dgenny } from '@/lib/dgenny/client'

export const maxDuration = 300

export async function POST(req: NextRequest) {
  try {
    const body = await req.json()
    const { type, location, limit, page, excludePhones, includeNearbyCities, correlationId } = body

    if (!type || !location) {
      return NextResponse.json(
        { ok: false, message: 'Os campos "type" (material/serviço) e "location" (Cidade, UF) são obrigatórios.' },
        { status: 400 }
      )
    }

    const parsedLimit = Math.min(30, Math.max(1, Number(limit) || 15))
    const parsedPage = page ? Math.min(5, Math.max(1, Number(page))) : undefined

    const result = await dgenny.searchSuppliers({
      type: String(type).trim(),
      location: String(location).trim(),
      limit: parsedLimit,
      ...(parsedPage ? { page: parsedPage } : {}),
      excludePhones: Array.isArray(excludePhones) ? excludePhones.slice(0, 500) : [],
      includeNearbyCities: Boolean(includeNearbyCities),
      correlationId: typeof correlationId === 'string' && correlationId.trim()
        ? correlationId.trim().slice(0, 120)
        : undefined
    })

    return NextResponse.json(result)
  } catch (error: any) {
    return NextResponse.json(
      { ok: false, error: error.dgennyError || 'search_error', message: error.message },
      { status: error.status || 500 }
    )
  }
}
