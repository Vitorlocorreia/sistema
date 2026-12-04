export interface AnaliseAntiFraude {
  isAntecipado: boolean
  isPixOuTed: boolean
  telefoneDivergente: boolean
  telefonesOficiais: string[]
  semCnpjCadastrado: boolean
  semDadosBancarios: boolean
  exigeConferencia: boolean
  alertas: string[]
}

export function normalizarDigitosTelefone(raw: string | null | undefined): string {
  if (!raw) return ''
  const d = String(raw).replace(/\D/g, '')
  if (!d) return ''
  return d.startsWith('55') && d.length >= 12 ? d.slice(2) : d
}

export function extrairTelefonesOficiais(telefoneCampo: string | null | undefined): string[] {
  if (!telefoneCampo) return []
  return String(telefoneCampo)
    .split(/\s*[\/|;]\s*/)
    .map(part => part.replace(/\([^)]*\)/g, '').trim())
    .map(normalizarDigitosTelefone)
    .filter(d => d.length >= 8)
}

export function isPagamentoAntecipado(
  condicao?: string | null,
  observacoes?: string | null
): boolean {
  const txt = `${condicao || ''} ${observacoes || ''}`
  return /\b(antecipad[oa]?|sinal|adiantamento|pr[ée][-\s]?pag[oa]?)\b/i.test(txt)
}

export function isFormaPixOuTed(forma?: string | null): boolean {
  return /\b(pix|ted|transfer[êe]ncia|dep[óo]sito)\b/i.test(forma || '')
}

export function analisarRiscoCompra(params: {
  valor?: number | null
  condicaoPagamento?: string | null
  formaPagamento?: string | null
  observacoes?: string | null
  vendedorTelefone?: string | null
  fornecedor?: {
    razao_social?: string | null
    nome_fantasia?: string | null
    cnpj?: string | null
    telefone?: string | null
    responsavel?: string | null
    pix?: string | null
    banco?: string | null
    conta?: string | null
  } | null
}): AnaliseAntiFraude {
  const { valor, condicaoPagamento, formaPagamento, observacoes, vendedorTelefone, fornecedor } = params
  const isAntecipado = isPagamentoAntecipado(condicaoPagamento, observacoes)
  const isPixOuTed = isFormaPixOuTed(formaPagamento)

  const telefonesOficiais = extrairTelefonesOficiais(fornecedor?.telefone)
  const telTratativa = normalizarDigitosTelefone(vendedorTelefone)

  const telefoneDivergente = Boolean(
    telTratativa.length >= 8 &&
    telefonesOficiais.length > 0 &&
    !telefonesOficiais.some(oficial =>
      oficial === telTratativa ||
      oficial.endsWith(telTratativa.slice(-8)) ||
      telTratativa.endsWith(oficial.slice(-8))
    )
  )

  const cnpjDigits = String(fornecedor?.cnpj || '').replace(/\D/g, '')
  const semCnpjCadastrado = Boolean(fornecedor && cnpjDigits.length < 11)
  const semDadosBancarios = Boolean(
    fornecedor && !fornecedor.pix && !fornecedor.conta && !fornecedor.banco
  )

  const alertas: string[] = []
  if (telefoneDivergente) {
    alertas.push(
      `TELEFONE DIVERGENTE: o telefone informado na tratativa (${vendedorTelefone}) é diferente do telefone oficial cadastrado no fornecedor (${fornecedor?.telefone}). Confirme ligando no número oficial!`
    )
  }
  if (isAntecipado && isPixOuTed) {
    alertas.push(
      'ALTO RISCO (ANTECIPADO VIA PIX/TRANSFERÊNCIA): golpe mais comum no setor. Confirme o CNPJ do recebedor no banco antes de pagar.'
    )
  } else if (isAntecipado) {
    alertas.push(
      'PAGAMENTO ANTECIPADO: o lançamento entrará automaticamente como BLOQUEADO no Financeiro até liberação da Diretoria.'
    )
  }
  if (semCnpjCadastrado) {
    alertas.push(
      'FORNECEDOR SEM CNPJ/CPF CADASTRADO: atualize o CNPJ oficial no cadastro do fornecedor antes de autorizar o pagamento.'
    )
  }
  if (semDadosBancarios && isPixOuTed) {
    alertas.push(
      'SEM PIX/CONTA OFICIAL CADASTRADA: nunca pague apenas por dados bancários de um PDF sem confirmar a titularidade/CNPJ oficial.'
    )
  }

  const valorNum = Number(valor || 0)
  const exigeConferencia = Boolean(
    isAntecipado ||
    isPixOuTed ||
    telefoneDivergente ||
    semCnpjCadastrado ||
    valorNum >= 10000
  )

  return {
    isAntecipado,
    isPixOuTed,
    telefoneDivergente,
    telefonesOficiais,
    semCnpjCadastrado,
    semDadosBancarios,
    exigeConferencia,
    alertas
  }
}
