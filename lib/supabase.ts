import { createClient } from '@supabase/supabase-js'

let rawUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://xqackyuxipcxvmliecow.supabase.co').trim()
if (!rawUrl.startsWith('http://') && !rawUrl.startsWith('https://')) {
  rawUrl = rawUrl.includes('.') ? `https://${rawUrl}` : `https://${rawUrl}.supabase.co`
}
const url = rawUrl
const anon = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '').trim() || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InhxYWNreXV4aXBjeHZtbGllY293Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODM4NzgwODMsImV4cCI6MjA5OTQ1NDA4M30.Xv316dO_8QrCpnIqTkcodq_wkuU93ESE8ZOJF5ajFSk'

export const supabase = createClient(url, anon)

/**
 * Utilitário para buscar TODOS os registros de uma tabela no Supabase,
 * superando o limite padrão de 1.000 linhas do PostgREST via paginação automática por chunks.
 */
export async function fetchAllChunks<T = any>(
  buildQuery: (supabaseClient: typeof supabase) => any,
  pageSize = 1000
): Promise<{ data: T[]; error: any }> {
  const firstRes = await buildQuery(supabase).range(0, pageSize - 1)
  if (firstRes.error) return { data: [], error: firstRes.error }
  const firstData = (firstRes.data as T[]) || []
  if (firstData.length < pageSize) return { data: firstData, error: null }

  const all: T[] = [...firstData]
  let page = 1
  const BATCH_CONCURRENCY = 3

  while (true) {
    const pages = Array.from({ length: BATCH_CONCURRENCY }, (_, idx) => page + idx)
    const results = await Promise.all(
      pages.map(p => buildQuery(supabase).range(p * pageSize, (p + 1) * pageSize - 1))
    )

    let done = false
    for (const res of results) {
      if (res.error) return { data: all, error: res.error }
      const chunk = (res.data as T[]) || []
      if (chunk.length > 0) all.push(...chunk)
      if (chunk.length < pageSize) {
        done = true
        break
      }
    }
    if (done) break
    page += BATCH_CONCURRENCY
  }

  return { data: all, error: null }
}
