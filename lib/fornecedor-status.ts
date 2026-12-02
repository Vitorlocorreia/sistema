import { supabase } from '@/lib/supabase'

const BLOQUEADO_REGEX = /^\[BLOQUEADO(?::\s*([^\]]*))?\]\s*/i

export function isFornecedorBloqueado(f: any | null | undefined): boolean {
  if (!f) return false
  if (f.bloqueado === true) return true
  return BLOQUEADO_REGEX.test(String(f.categoria || ''))
}

export function getMotivoBloqueioFornecedor(f: any | null | undefined): string {
  if (!f) return ''
  if (f.motivo_bloqueio) return String(f.motivo_bloqueio).trim()
  const m = String(f.categoria || '').match(BLOQUEADO_REGEX)
  return m && m[1] ? m[1].trim() : ''
}

export function getCategoriaLimpaFornecedor(f: any | null | undefined): string {
  if (!f) return ''
  const raw = typeof f === 'string' ? f : String(f.categoria || '')
  return raw.replace(BLOQUEADO_REGEX, '').trim()
}

export function codificarCategoriaComBloqueio(
  categoriaLimpa: string | null | undefined,
  bloqueado: boolean,
  motivo?: string | null
): string | null {
  const cat = getCategoriaLimpaFornecedor(categoriaLimpa || '')
  if (!bloqueado) return cat || null
  const cleanMotivo = (motivo || '').replace(/[\[\]]/g, '').trim()
  const prefix = cleanMotivo ? `[BLOQUEADO: ${cleanMotivo}]` : '[BLOQUEADO]'
  return cat ? `${prefix} ${cat}` : prefix
}

export async function alternarBloqueioFornecedor(
  fornecedor: any,
  bloquear: boolean,
  motivo?: string
): Promise<{ ok: boolean; error?: string; novaCategoria: string | null }> {
  const novaCategoria = codificarCategoriaComBloqueio(fornecedor?.categoria, bloquear, motivo)

  const { error: errNative } = await supabase
    .from('fornecedores')
    .update({
      bloqueado: bloquear,
      motivo_bloqueio: bloquear ? (motivo || '').trim() || null : null,
      categoria: novaCategoria
    } as any)
    .eq('id', fornecedor.id)

  if (!errNative) {
    return { ok: true, novaCategoria }
  }

  const { error: errFallback } = await supabase
    .from('fornecedores')
    .update({ categoria: novaCategoria })
    .eq('id', fornecedor.id)

  if (errFallback) {
    return { ok: false, error: errFallback.message, novaCategoria }
  }
  return { ok: true, novaCategoria }
}
