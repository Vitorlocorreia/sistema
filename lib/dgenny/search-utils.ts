export const UF_DDDS: Record<string, string[]> = {
  AC: ['68'],
  AL: ['82'],
  AP: ['96'],
  AM: ['92', '97'],
  BA: ['71', '73', '74', '75', '77'],
  CE: ['85', '88'],
  DF: ['61'],
  ES: ['27', '28'],
  GO: ['62', '64'],
  MA: ['98', '99'],
  MT: ['65', '66'],
  MS: ['67'],
  MG: ['31', '32', '33', '34', '35', '37', '38'],
  PA: ['91', '93', '94'],
  PB: ['83'],
  PR: ['41', '42', '43', '44', '45', '46'],
  PE: ['81', '87'],
  PI: ['86', '89'],
  RJ: ['21', '22', '24'],
  RN: ['84'],
  RS: ['51', '53', '54', '55'],
  RO: ['69'],
  RR: ['95'],
  SC: ['47', '48', '49'],
  SP: ['11', '12', '13', '14', '15', '16', '17', '18', '19'],
  SE: ['79'],
  TO: ['63']
}

const VALID_UFS = new Set(Object.keys(UF_DDDS))

const PE_CITY_CLUES: Array<{ pattern: RegExp; cityUf: string }> = [
  { pattern: /\bigarassu\b/i, cityUf: 'Igarassu, PE' },
  { pattern: /\bolinda\b/i, cityUf: 'Olinda, PE' },
  { pattern: /\bjaboat[aã]o\b/i, cityUf: 'Jaboatão dos Guararapes, PE' },
  { pattern: /\bpaulista\b/i, cityUf: 'Paulista, PE' },
  { pattern: /\bcabo de santo agostinho\b/i, cityUf: 'Cabo de Santo Agostinho, PE' },
  { pattern: /\bsuape\b/i, cityUf: 'Ipojuca, PE' },
  { pattern: /\bcamaragibe\b/i, cityUf: 'Camaragibe, PE' },
  { pattern: /\bcaruaru\b/i, cityUf: 'Caruaru, PE' },
  { pattern: /\bpetrolina\b/i, cityUf: 'Petrolina, PE' },
  { pattern: /\bgoiana\b/i, cityUf: 'Goiana, PE' },
  { pattern: /\brecife\b|\bcehab\b|\burb\b|\bsepe\b|\bbas[ií]lica\b|\bboa viagem\b|\bpina\b|\bimbiribeira\b|\bcamboa\b|\bagamenon|\baurora\b|\bhr\b/i, cityUf: 'Recife, PE' }
]

/**
 * Extrai a sigla UF (ex: "PE") de um texto de localidade ou endereço.
 */
export function extrairUF(texto?: string | null): string | null {
  if (!texto) return null
  const match = texto.match(
    /(?:^|[\s,\-/])(AC|AL|AP|AM|BA|CE|DF|ES|GO|MA|MT|MS|MG|PA|PB|PR|PE|PI|RJ|RN|RS|RO|RR|SC|SP|SE|TO)(?:$|[\s,\-/.0-9])/i
  )
  const uf = match?.[1]?.toUpperCase() || null
  return uf && VALID_UFS.has(uf) ? uf : null
}

/**
 * Verifica se o texto está no formato esperado "Cidade, UF" (ou "Cidade - UF" / "Cidade/UF").
 */
export function isFormatoCidadeUF(location?: string | null): boolean {
  if (!location) return false
  const clean = location.trim()
  if (clean.length < 5) return false
  return /^.+?[\s,\-/]+(AC|AL|AP|AM|BA|CE|DF|ES|GO|MA|MT|MS|MG|PA|PB|PR|PE|PI|RJ|RN|RS|RO|RR|SC|SP|SE|TO)\b/i.test(clean)
}

/**
 * Deriva "Cidade, UF" a partir do endereço/nome da obra, evitando enviar códigos internos como "URB LOTE 07" ou "CEHAB HR".
 */
export function inferirCidadeUfObra(
  obraNome?: string | null,
  obraEndereco?: string | null,
  obraManual?: string | null
): string {
  const fontes = [obraEndereco, obraManual, obraNome]
    .map(v => (v || '').trim())
    .filter(Boolean)

  for (const fonte of fontes) {
    const m = fonte.match(
      /([A-Za-zÀ-ÿ\s'.-]{3,40}?)\s*[,\-/]\s*(AC|AL|AP|AM|BA|CE|DF|ES|GO|MA|MT|MS|MG|PA|PB|PR|PE|PI|RJ|RN|RS|RO|RR|SC|SP|SE|TO)\b/i
    )
    if (m?.[1] && m?.[2]) {
      const cidade = m[1].split(/[,\-/]/).pop()?.replace(/^\d+\s*/, '').trim()
      if (cidade && cidade.length >= 3 && !/^(cep|rua|av|avenida|estrada|rodovia|lote)\b/i.test(cidade)) {
        return `${cidade}, ${m[2].toUpperCase()}`
      }
      const uf = m[2].toUpperCase()
      if (uf === 'PE') return 'Recife, PE'
    }
  }

  const combinado = fontes.join(' ')
  for (const clue of PE_CITY_CLUES) {
    if (clue.pattern.test(combinado)) {
      return clue.cityUf
    }
  }

  return ''
}

/**
 * Remove prefixos internos de solicitação/OC (ex: "SG-HR 0385/26 - ", "OC-TO 0167/26 - ") para melhorar o ranking semântico da dgenny.
 */
export function limparTermoBuscaSuprimento(titulo?: string | null): string {
  if (!titulo) return ''
  let clean = titulo.trim()
  clean = clean.replace(/^(?:SG|OC)[\s-]*(?:[A-Z]{1,4}[\s-]*)?\d+(?:[\s/\-.]+\d+)*(?:\s*-\s*|\s+)/i, '')
  clean = clean.replace(/\s+/g, ' ').trim()
  return clean || titulo.trim()
}

export interface AvaliacaoFornecedorRadar {
  supplierUF: string | null
  phoneDDD: string | null
  is0800: boolean
  foraDoEstado: boolean
  motivoAlerta: string | null
}

/**
 * Avalia se o fornecedor retornado pela dgenny pertence à UF pesquisada e possui telefone operacional válido.
 */
export function avaliarFornecedorRadar(
  supplier: { phone?: string | null; address?: string | null; distanceKm?: number | null },
  targetLocation?: string | null
): AvaliacaoFornecedorRadar {
  const digits = String(supplier.phone || '').replace(/\D/g, '')
  const localDigits = digits.startsWith('55') && digits.length >= 12 ? digits.slice(2) : digits
  const is0800 = localDigits.startsWith('0800') || localDigits.startsWith('800')
  const phoneDDD = !is0800 && localDigits.length >= 10 ? localDigits.slice(0, 2) : null

  const supplierUF = extrairUF(supplier.address)
  const targetUF = extrairUF(targetLocation)
  const targetDDDs = targetUF ? UF_DDDS[targetUF] || [] : []

  let foraDoEstado = false
  let motivoAlerta: string | null = null

  if (is0800) {
    motivoAlerta = 'Central 0800 (sem WhatsApp local)'
  } else if (targetUF && supplierUF && supplierUF !== targetUF) {
    foraDoEstado = true
    motivoAlerta = `Outro estado (${supplierUF})`
  } else if (targetUF && !supplierUF && phoneDDD && !targetDDDs.includes(phoneDDD)) {
    foraDoEstado = true
    motivoAlerta = `DDD ${phoneDDD} (fora de ${targetUF})`
  }

  return {
    supplierUF,
    phoneDDD,
    is0800,
    foraDoEstado,
    motivoAlerta
  }
}
