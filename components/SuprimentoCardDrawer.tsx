'use client'

import React, { useState, useEffect, useRef } from 'react'
import {
  X,
  User,
  Clock,
  CheckSquare,
  Paperclip,
  MessageSquare,
  History,
  Send,
  UploadCloud,
  FileText,
  Trash2,
  Plus,
  AlertTriangle,
  Building2,
  Calendar,
  DollarSign,
  ChevronRight,
  ExternalLink,
  Edit2,
  Check,
  PackageCheck,
  ShieldCheck,
  Share2,
  Bot,
  Printer,
  Copy,
  CheckCheck,
  Archive,
  ArchiveRestore
} from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { DateInput } from '@/components/DateInput'
import { C } from '@/lib/tokens'
import { toast } from '@/components/Toast'
import { DgennyCotacaoTab } from '@/components/DgennyCotacaoTab'
import { isFornecedorBloqueado, getMotivoBloqueioFornecedor, alternarBloqueioFornecedor } from '@/lib/fornecedor-status'
import { analisarRiscoCompra } from '@/lib/antifraude'
import { SuprimentoContratoTab } from '@/components/SuprimentoContratoTab'

export interface ItemChecklist {
  id: string
  descricao: string
  qtd_pedida: number
  qtd_entregue: number
  unidade: string
  status: 'pendente' | 'comprado' | 'parcial' | 'entregue'
  valor_unitario?: number | null
  valor_total?: number | null
}

function parseNumeroBR(val: string | number | null | undefined): number {
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0
  if (!val) return 0
  const str = String(val).replace(/R\$/gi, '').replace(/\s/g, '').trim()
  let normalized = str
  if (str.includes(',')) {
    normalized = str.replace(/\./g, '').replace(',', '.')
  } else if (/^\d{1,3}(\.\d{3})+$/.test(str)) {
    normalized = str.replace(/\./g, '')
  }
  const n = parseFloat(normalized)
  return Number.isFinite(n) ? n : 0
}

function extrairPrecoDeDescricao(desc: string | null | undefined): number | null {
  if (!desc) return null
  const m = desc.match(/R\$\s*(\d+(?:\.\d{3})*(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)/i)
  if (!m || !m[1]) return null
  const val = parseNumeroBR(m[1])
  return val > 0 ? val : null
}

export function isVictorAjame(colab: any): boolean {
  if (!colab) return false
  const id = String(colab.id || '').trim()
  const email = String(colab.email || '').trim().toLowerCase()
  const nome = String(colab.nome || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
  if (id === '980dd3b9-eaad-43c9-9b01-01aa23fb000c') return true
  if (email === 'ajamenet@gmail.com' || email === 'victor@jwasa.com.br') return true
  if (nome === 'victor ajame' || nome === 'victor wiziack ajame') return true
  return false
}

function formatarTelefoneBR(raw: string | null | undefined): string {
  if (!raw) return ''
  const d = String(raw).replace(/\D/g, '')
  if (!d) return String(raw).trim()
  const local = d.startsWith('55') && d.length >= 12 ? d.slice(2) : d
  if (local.length === 11) return `(${local.slice(0, 2)}) ${local.slice(2, 7)}-${local.slice(7)}`
  if (local.length === 10) return `(${local.slice(0, 2)}) ${local.slice(2, 6)}-${local.slice(6)}`
  return String(raw).trim()
}

function formatBRL(val: number): string {
  return `R$ ${val.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

function resolverPrecoItemOC(
  chk: ItemChecklist,
  totalItens: number,
  valorTotalCard?: number | null
): { unitario: number | null; subtotal: number | null } {
  const qtd = parseNumeroBR(chk.qtd_pedida)
  if (chk.valor_total && chk.valor_total > 0) {
    const subExato = Math.round(Number(chk.valor_total) * 100) / 100
    const unitExato =
      chk.valor_unitario && chk.valor_unitario > 0
        ? Number(chk.valor_unitario)
        : qtd > 0
        ? Math.round((subExato / qtd) * 100) / 100
        : subExato
    return { unitario: unitExato, subtotal: subExato }
  }
  if (chk.valor_unitario && chk.valor_unitario > 0) {
    const subCalc = Math.round(Number(chk.valor_unitario) * qtd * 100) / 100
    return { unitario: Number(chk.valor_unitario), subtotal: subCalc }
  }
  const precoNaDesc = extrairPrecoDeDescricao(chk.descricao)
  if (precoNaDesc && precoNaDesc > 0) {
    const subDesc = Math.round(precoNaDesc * (qtd || 1) * 100) / 100
    return { unitario: precoNaDesc, subtotal: subDesc }
  }
  if (totalItens === 1 && valorTotalCard && valorTotalCard > 0 && qtd > 0) {
    return { unitario: valorTotalCard / qtd, subtotal: Math.round(valorTotalCard * 100) / 100 }
  }
  return { unitario: null, subtotal: null }
}

export interface MensagemChat {
  id: string
  autor_id: string
  autor_nome: string
  mensagem: string
  data: string
  anexo_url?: string
}

export interface AtividadeHistorico {
  id: string
  data: string
  autor_nome: string
  acao: string
  detalhe: string
  de?: string
  para?: string
}

export interface AnexoItem {
  id: string
  nome: string
  url: string
  tamanho?: string
  autor: string
  data: string
}

export interface ColaboradorOption {
  id: string
  nome: string
  cargo: string
  email: string
}

interface SuprimentoCardDrawerProps {
  item: any | null
  isOpen: boolean
  onClose: () => void
  onUpdateItem: (updated: any) => void
  colaboradores: ColaboradorOption[]
  obras: Array<{ id: string; nome: string; endereco?: string | null; cliente?: string | null }>
  empresas?: Array<{ id: string; razao_social: string; nome_fantasia?: string | null }>
  fornecedores: Array<{
    id: string
    razao_social: string
    nome_fantasia?: string | null
    telefone?: string | null
    cnpj?: string | null
    responsavel?: string | null
    endereco?: string | null
    categoria?: string | null
    bloqueado?: boolean | null
    motivo_bloqueio?: string | null
  }>
  colaboradorAtivo: any
  contaVinculada?: any
  initialTab?: 'checklist' | 'dgenny' | 'contrato' | 'anexos' | 'chat' | 'historico'
  onAbrirLancamentoFinanceiro?: (item: any) => void
}

export function SuprimentoCardDrawer({
  item,
  isOpen,
  onClose,
  onUpdateItem,
  colaboradores,
  obras,
  empresas = [],
  fornecedores,
  colaboradorAtivo,
  contaVinculada,
  initialTab,
  onAbrirLancamentoFinanceiro
}: SuprimentoCardDrawerProps) {
  // Detecção de Tipo de Demanda para abrir tab de Contrato por padrão se for serviço/locação
  const isContratoInicial = item?.tipo_demanda === 'servico' || item?.tipo_demanda === 'locacao' || item?.dados_contrato?.tipo_demanda === 'servico' || item?.dados_contrato?.tipo_demanda === 'locacao' || (item?.titulo || '').toLowerCase().includes('serviço') || (item?.titulo || '').toLowerCase().includes('locaç')

  // Aba ativa: 'checklist' | 'dgenny' | 'contrato' | 'anexos' | 'chat' | 'historico'
  const [tabAtiva, setTabAtiva] = useState<'checklist' | 'dgenny' | 'contrato' | 'anexos' | 'chat' | 'historico'>(
    initialTab || (isContratoInicial ? 'contrato' : 'checklist')
  )

  useEffect(() => {
    if (isOpen) {
      if (initialTab) {
        setTabAtiva(initialTab)
      } else if (isContratoInicial) {
        setTabAtiva('contrato')
      }
    }
  }, [isOpen, initialTab, item?.id, isContratoInicial])

  // Modo de Edição Completa da Ficha
  const [modoEdicaoCompleta, setModoEdicaoCompleta] = useState(false)
  const [formEdicao, setFormEdicao] = useState({
    codigo: '',
    titulo: '',
    tipo_demanda: 'material',
    status: 'Solicitado',
    solicitante: '',
    responsavel_id: '',
    responsavel_nome: '',
    proximo_responsavel_id: '',
    proximo_responsavel_nome: '',
    obra_id: '',
    obra_nome_manual: '',
    usar_obra_manual: false,
    fornecedor: '',
    valor: '',
    quantidade: '',
    unidade: 'un',
    prioridade: 'media',
    data_previsao_entrega: '',
    data_vencimento: '',
    condicao_pagamento: '',
    forma_pagamento: '',
    tipo_frete: '',
    observacoes_oc: '',
    vendedor_nome: '',
    vendedor_telefone: ''
  })

  // Estados de edição inline
  const [editandoTitulo, setEditandoTitulo] = useState(false)
  const [novoTitulo, setNovoTitulo] = useState('')
  const [editandoCodigo, setEditandoCodigo] = useState(false)
  const [novoCodigo, setNovoCodigo] = useState('')
  const [editandoSolicitante, setEditandoSolicitante] = useState(false)
  const [novoSolicitante, setNovoSolicitante] = useState('')
  const [editandoValor, setEditandoValor] = useState(false)
  const [novoValor, setNovoValor] = useState('')
  const [editandoQtd, setEditandoQtd] = useState(false)
  const [novaQtd, setNovaQtd] = useState('')
  const [novaUnidade, setNovaUnidade] = useState('un')
  const [editandoFornecedor, setEditandoFornecedor] = useState(false)
  const [novoFornecedor, setNovoFornecedor] = useState('')
  const [editandoObraManual, setEditandoObraManual] = useState(false)
  const [novaObraManual, setNovaObraManual] = useState('')
  const [editandoCondicao, setEditandoCondicao] = useState(false)
  const [novaCondicao, setNovaCondicao] = useState('')
  const [editandoObsOC, setEditandoObsOC] = useState(false)
  const [novaObsOC, setNovaObsOC] = useState('')
  const [editandoInstrucoesOC, setEditandoInstrucoesOC] = useState(false)
  const [novaInstrucoesOC, setNovaInstrucoesOC] = useState('')
  const [editandoVendedorOC, setEditandoVendedorOC] = useState(false)
  const [novoVendedorNome, setNovoVendedorNome] = useState('')
  const [novoVendedorTelefone, setNovoVendedorTelefone] = useState('')
  const [salvando, setSalvando] = useState(false)

  // Chat
  const [novaMensagem, setNovaMensagem] = useState('')
  const [enviandoMsg, setEnviandoMsg] = useState(false)
  const chatEndRef = useRef<HTMLDivElement>(null)

  // Checklist
  const [novoItemDesc, setNovoItemDesc] = useState('')
  const [novoItemQtd, setNovoItemQtd] = useState('')
  const [novoItemUnidade, setNovoItemUnidade] = useState('un')
  const [editandoChecklistId, setEditandoChecklistId] = useState<string | null>(null)
  const [editChecklistDesc, setEditChecklistDesc] = useState('')
  const [editChecklistQtd, setEditChecklistQtd] = useState('')
  const [novoItemValorUnit, setNovoItemValorUnit] = useState('')
  const [novoItemValorTotal, setNovoItemValorTotal] = useState('')
  const [editChecklistUnidade, setEditChecklistUnidade] = useState('un')
  const [editChecklistValorUnit, setEditChecklistValorUnit] = useState('')
  const [editChecklistValorTotal, setEditChecklistValorTotal] = useState('')
  const [editSubtotalManual, setEditSubtotalManual] = useState(false)

  // Nota de Auditoria / Parecer de Segurança
  const [novaNotaAuditoria, setNovaNotaAuditoria] = useState('')
  const [salvandoNotaAuditoria, setSalvandoNotaAuditoria] = useState(false)

  // Upload anexo
  const [fazendoUpload, setFazendoUpload] = useState(false)

  // Exportação Ordem de Compra (OC)
  const [modalExportarOC, setModalExportarOC] = useState(false)
  const [copiadoWhats, setCopiadoWhats] = useState(false)
  const [sincronizandoDgennyOC, setSincronizandoDgennyOC] = useState(false)
  const [modoLayout, setModoLayout] = useState<'centralizado' | 'lateral'>('centralizado')
  const [fichaExpandida, setFichaExpandida] = useState<boolean>(true)

  const prevItemIdRef = useRef<string | null>(null)

  useEffect(() => {
    if (!isOpen) {
      prevItemIdRef.current = null
      return
    }

    if (item) {
      const isDifferentCard = item.id !== prevItemIdRef.current
      prevItemIdRef.current = item.id

      if (isDifferentCard) {
        // Novo card aberto: redefine estados de edição e sincroniza dados
        setNovoTitulo(item.titulo || '')
        setEditandoTitulo(false)
        setNovoCodigo(item.codigo || '')
        setEditandoCodigo(false)
        setNovoSolicitante(item.solicitante || '')
        setEditandoSolicitante(false)
        setNovoValor(item.valor !== null && item.valor !== undefined ? String(item.valor) : '')
        setEditandoValor(false)
        setNovaQtd(item.quantidade || '')
        setNovaUnidade(item.unidade || 'un')
        setEditandoQtd(false)
        setNovoFornecedor(item.fornecedor || '')
        setEditandoFornecedor(false)
        setNovaObraManual(item.obra_nome_manual || '')
        setEditandoObraManual(false)
        setNovaCondicao(item.condicao_pagamento || '')
        setEditandoCondicao(false)
        setNovaObsOC(item.observacoes_oc || '')
        setEditandoObsOC(false)
        setNovaInstrucoesOC(item.dados_contrato?.instrucoes_entrega || '')
        setEditandoInstrucoesOC(false)
        setNovoVendedorNome(item.dados_contrato?.vendedor_nome || '')
        setNovoVendedorTelefone(item.dados_contrato?.vendedor_telefone || '')
        setEditandoVendedorOC(false)
        setEditandoChecklistId(null)
        setModoEdicaoCompleta(false)

        setFormEdicao({
          codigo: item.codigo || '',
          titulo: item.titulo || '',
          tipo_demanda: item.tipo_demanda || item.dados_contrato?.tipo_demanda || 'material',
          status: item.status || 'Solicitado',
          solicitante: item.solicitante || '',
          responsavel_id: item.responsavel_id || '',
          responsavel_nome: item.responsavel_nome || '',
          proximo_responsavel_id: item.proximo_responsavel_id || '',
          proximo_responsavel_nome: item.proximo_responsavel_nome || '',
          obra_id: item.obra_id || '',
          obra_nome_manual: item.obra_nome_manual || '',
          usar_obra_manual: Boolean(item.obra_nome_manual),
          fornecedor: item.fornecedor || '',
          valor: item.valor !== null && item.valor !== undefined ? String(item.valor) : '',
          quantidade: item.quantidade || '',
          unidade: item.unidade || 'un',
          prioridade: item.prioridade || 'media',
          data_previsao_entrega: item.data_previsao_entrega || '',
          data_vencimento: item.data_vencimento || '',
          condicao_pagamento: item.condicao_pagamento || '',
          forma_pagamento: item.forma_pagamento || '',
          tipo_frete: item.tipo_frete || '',
          observacoes_oc: item.observacoes_oc || '',
          vendedor_nome: item.dados_contrato?.vendedor_nome || '',
          vendedor_telefone: item.dados_contrato?.vendedor_telefone || ''
        })
      } else {
        // Mesmo card sendo atualizado em segundo plano (background sync / salvamento)
        // Não fecha nem reseta campos que o usuário está digitando ativamente
        if (!editandoTitulo) setNovoTitulo(item.titulo || '')
        if (!editandoCodigo) setNovoCodigo(item.codigo || '')
        if (!editandoSolicitante) setNovoSolicitante(item.solicitante || '')
        if (!editandoValor) setNovoValor(item.valor !== null && item.valor !== undefined ? String(item.valor) : '')
        if (!editandoQtd) {
          setNovaQtd(item.quantidade || '')
          setNovaUnidade(item.unidade || 'un')
        }
        if (!editandoFornecedor) setNovoFornecedor(item.fornecedor || '')
        if (!editandoObraManual) setNovaObraManual(item.obra_nome_manual || '')
        if (!editandoCondicao) setNovaCondicao(item.condicao_pagamento || '')
        if (!editandoObsOC) setNovaObsOC(item.observacoes_oc || '')
        if (!editandoInstrucoesOC) setNovaInstrucoesOC(item.dados_contrato?.instrucoes_entrega || '')
        if (!editandoVendedorOC) {
          setNovoVendedorNome(item.dados_contrato?.vendedor_nome || '')
          setNovoVendedorTelefone(item.dados_contrato?.vendedor_telefone || '')
        }
        if (!modoEdicaoCompleta) {
          setFormEdicao({
            codigo: item.codigo || '',
            titulo: item.titulo || '',
            tipo_demanda: item.tipo_demanda || item.dados_contrato?.tipo_demanda || 'material',
            status: item.status || 'Solicitado',
            solicitante: item.solicitante || '',
            responsavel_id: item.responsavel_id || '',
            responsavel_nome: item.responsavel_nome || '',
            proximo_responsavel_id: item.proximo_responsavel_id || '',
            proximo_responsavel_nome: item.proximo_responsavel_nome || '',
            obra_id: item.obra_id || '',
            obra_nome_manual: item.obra_nome_manual || '',
            usar_obra_manual: Boolean(item.obra_nome_manual),
            fornecedor: item.fornecedor || '',
            valor: item.valor !== null && item.valor !== undefined ? String(item.valor) : '',
            quantidade: item.quantidade || '',
            unidade: item.unidade || 'un',
            prioridade: item.prioridade || 'media',
            data_previsao_entrega: item.data_previsao_entrega || '',
            data_vencimento: item.data_vencimento || '',
            condicao_pagamento: item.condicao_pagamento || '',
            forma_pagamento: item.forma_pagamento || '',
            tipo_frete: item.tipo_frete || '',
            observacoes_oc: item.observacoes_oc || '',
            vendedor_nome: item.dados_contrato?.vendedor_nome || '',
            vendedor_telefone: item.dados_contrato?.vendedor_telefone || ''
          })
        }
      }
    }
  }, [
    item,
    isOpen,
    editandoTitulo,
    editandoCodigo,
    editandoSolicitante,
    editandoValor,
    editandoQtd,
    editandoFornecedor,
    editandoObraManual,
    editandoCondicao,
    editandoObsOC,
    modoEdicaoCompleta
  ])

  useEffect(() => {
    if (tabAtiva === 'chat') {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' })
    }
  }, [tabAtiva, item?.chat_mensagens])

  // Sincronização automática de preços da cotação Dgenny ao abrir a Ordem de Compra
  useEffect(() => {
    if (!modalExportarOC || !item) return
    const listaAtual: ItemChecklist[] = Array.isArray(item.itens_checklist) ? item.itens_checklist : []
    const precisaPrecosItens = listaAtual.some(c => !(c.valor_unitario && Number(c.valor_unitario) > 0))
    const precisaValorTotal = !(parseNumeroBR(item.valor) > 0)
    const precisaVendedor = !(item.dados_contrato?.vendedor_telefone || item.dados_contrato?.vendedor_nome)
    if (!precisaPrecosItens && !precisaValorTotal && !precisaVendedor) return

    const hist = Array.isArray(item.historico_atividades) ? item.historico_atividades : []
    const actDgenny = hist.find((a: any) => a.dgenny_quotation_id)
    let cancelled = false

    async function sincronizarDgennyParaOC() {
      setSincronizandoDgennyOC(true)
      try {
        let qId: string | null = actDgenny?.dgenny_quotation_id || null
        if (!qId) {
          const listRes = await fetch('/api/dgenny/quotations')
          const listData = await listRes.json()
          if (listData?.ok && Array.isArray(listData.items)) {
            const cod = (item.codigo || '').trim().toLowerCase()
            const tit = (item.titulo || '').trim().toLowerCase()
            const matchedQ = listData.items.find((q: any) => {
              const qName = (q.name || '').toLowerCase()
              if (cod && cod.length >= 4 && qName.includes(cod)) return true
              if (tit && tit.length >= 6 && (qName.includes(tit) || tit.includes(qName))) return true
              return false
            })
            if (matchedQ?.id) qId = matchedQ.id
          }
        }
        if (!qId || cancelled) return

        const res = await fetch(`/api/dgenny/quotations/${qId}`)
        const data = await res.json()
        if (!data?.ok || cancelled) return

        const compSuppliers: any[] = Array.isArray(data.comparison?.suppliers) ? data.comparison.suppliers : []
        const compItems: any[] = Array.isArray(data.comparison?.items) ? data.comparison.items : []
        const qSuppliers: any[] = Array.isArray(data.quotation?.suppliers) ? data.quotation.suppliers : []
        const fornCard = (item.fornecedor || '').trim().toLowerCase()

        const winnerId: string | null =
          qSuppliers.find((s: any) => s.winner)?.supplierId ||
          (fornCard ? compSuppliers.find((s: any) => String(s.name || '').trim().toLowerCase() === fornCard)?.supplierId : null) ||
          (fornCard ? compSuppliers.find((s: any) => {
            const sn = String(s.name || '').trim().toLowerCase()
            return sn && (sn.includes(fornCard) || fornCard.includes(sn))
          })?.supplierId : null) ||
          data.comparison?.bestTotalSupplierId ||
          null

        if (!winnerId) return

        let mudouLista = false
        const novaLista = listaAtual.map((chk, idx) => {
          if (chk.valor_unitario && Number(chk.valor_unitario) > 0) return chk
          const descNorm = String(chk.descricao || '').trim().toLowerCase()
          const matchedComp =
            compItems.find((ci: any) => String(ci.description || '').trim().toLowerCase() === descNorm) ||
            compItems.find((ci: any) => {
              const cd = String(ci.description || '').trim().toLowerCase()
              return cd && descNorm && (cd.includes(descNorm) || descNorm.includes(cd))
            }) ||
            compItems[idx]

          const offer = matchedComp?.offers?.find((o: any) => o.supplierId === winnerId)
          if (!offer) return chk
          const unitVal = parseNumeroBR(offer.unitPrice)
          const totalVal = parseNumeroBR(offer.total)
          const qtd = Number(chk.qtd_pedida || offer.quantity || 1)
          const precoFinal = unitVal > 0 ? unitVal : (totalVal > 0 && qtd > 0 ? totalVal / qtd : 0)
          if (precoFinal > 0) {
            mudouLista = true
            return { ...chk, valor_unitario: Number(precoFinal.toFixed(2)) }
          }
          return chk
        })

        const winnerCompSup = compSuppliers.find((s: any) => s.supplierId === winnerId)
        const totalDgenny = parseNumeroBR(winnerCompSup?.total)
        const somaItens = novaLista.reduce((acc, c) => acc + (Number(c.valor_unitario || 0) * Number(c.qtd_pedida || 0)), 0)
        const novoValorTotal = precisaValorTotal ? (totalDgenny > 0 ? totalDgenny : somaItens > 0 ? Number(somaItens.toFixed(2)) : null) : null

        const negsList: any[] = Array.isArray(data.negotiations) ? data.negotiations : []
        const winnerNeg = negsList.find((ng: any) => ng.supplierId === winnerId)
        const winnerQSup = qSuppliers.find((qs: any) => qs.supplierId === winnerId)
        const vendNomeDgenny = winnerQSup?.contactName || winnerNeg?.contactName || null
        const vendTelDgenny = formatarTelefoneBR(winnerNeg?.phone || winnerQSup?.phone || '') || null
        const achouVendedor = precisaVendedor && Boolean(vendNomeDgenny || vendTelDgenny)

        if (!mudouLista && !novoValorTotal && !achouVendedor) return

        const updates: Record<string, any> = {}
        if (mudouLista) updates.itens_checklist = novaLista
        if (novoValorTotal && novoValorTotal > 0) updates.valor = novoValorTotal
        if (achouVendedor) {
          updates.dados_contrato = {
            ...(item.dados_contrato || {}),
            vendedor_nome: item.dados_contrato?.vendedor_nome || vendNomeDgenny,
            vendedor_telefone: item.dados_contrato?.vendedor_telefone || vendTelDgenny
          }
        }

        const { data: updatedRow, error } = await supabase
          .from('suprimentos')
          .update(updates)
          .eq('id', item.id)
          .select()
          .single()

        if (!error && updatedRow && !cancelled) {
          onUpdateItem(updatedRow)
          toast('Preços dos itens sincronizados automaticamente da cotação dgenny.', 'success')
        }
      } catch {
        // Silencioso para não bloquear a visualização da OC
      } finally {
        if (!cancelled) setSincronizandoDgennyOC(false)
      }
    }

    sincronizarDgennyParaOC()
    return () => {
      cancelled = true
    }
  }, [modalExportarOC, item?.id])

  if (!isOpen || !item) return null

  const autorAtual = colaboradorAtivo?.nome || 'Usuário do Sistema'
  const podeAprovarPedido = isVictorAjame(colaboradorAtivo)
  const estaEmEtapaPreAprovacao = item.status === 'Solicitado' || item.status === 'Em Cotação' || item.status === 'Aprovação'

  // Helper para registrar atividades no histórico
  async function registrarMexida(acao: string, detalhe: string, de?: string, para?: string, updatePayload: any = {}) {
    const novaAtividade: AtividadeHistorico = {
      id: 'act-' + Date.now() + '-' + Math.random().toString(36).substr(2, 4),
      data: new Date().toISOString(),
      autor_nome: autorAtual,
      acao,
      detalhe,
      de,
      para
    }

    const historicoAtual: AtividadeHistorico[] = Array.isArray(item.historico_atividades) ? item.historico_atividades : []
    const novoHistorico = [novaAtividade, ...historicoAtual]

    const fullPayload = {
      ...updatePayload,
      historico_atividades: novoHistorico
    }

    const { error } = await supabase.from('suprimentos').update(fullPayload).eq('id', item.id)
    if (error) {
      if (error?.message?.includes('suprimentos_status_check')) {
        toast('Restrição no banco de dados: Execute o script migracao_status_arquivado_suprimentos.sql no SQL Editor do Supabase para permitir o status "Arquivado".', 'error')
      } else {
        toast('Erro ao registrar histórico: ' + error.message, 'error')
      }
      return false
    }

    const updated = { ...item, ...fullPayload }
    onUpdateItem(updated)
    return true
  }

  // 1. TRANSFERÊNCIA DE RESPONSÁVEL
  async function handleTransferirResponsavel(novoColabId: string) {
    if (!novoColabId) return
    const novoColab = colaboradores.find(c => c.id === novoColabId)
    if (!novoColab) return

    const antigoNome = item.responsavel_nome || 'Não atribuído'
    if (novoColab.nome === antigoNome) return

    setSalvando(true)
    try {
      const detalhe = `Transferiu a responsabilidade de ${antigoNome} para ${novoColab.nome}`

      // Registrar mexida e atualizar suprimento
      const ok = await registrarMexida(
        'transferencia_responsavel',
        detalhe,
        antigoNome,
        novoColab.nome,
        {
          responsavel_id: novoColab.id,
          responsavel_nome: novoColab.nome
        }
      )

      if (ok) {
        // Disparar notificação interna para o novo responsável
        await supabase.from('notificacoes').insert({
          destinatario_id: novoColab.id,
          remetente_id: colaboradorAtivo?.id || null,
          remetente_nome: autorAtual,
          tipo: 'transferencia_responsavel',
          titulo: 'Demanda de Suprimentos Atribuída',
          mensagem: `${autorAtual} transferiu a demanda "${item.titulo}" para você.`,
          link: `/suprimentos?cardId=${item.id}`,
          lida: false
        })

        toast(`Demanda atribuída a ${novoColab.nome}! Notificação enviada.`, 'success')
      }
    } catch (err: any) {
      toast('Erro ao transferir: ' + err.message, 'error')
    } finally {
      setSalvando(false)
    }
  }

  // 1.1 ATUALIZAR PRÓXIMO RESPONSÁVEL
  async function handleTransferirProximoResponsavel(novoColabId: string) {
    const novoColab = colaboradores.find(c => c.id === novoColabId)
    const novoNome = novoColab ? novoColab.nome : null
    const antigoNome = item.proximo_responsavel_nome || 'Nenhum'
    if (novoNome === antigoNome) return

    setSalvando(true)
    try {
      const detalhe = novoColab
        ? `Definiu o próximo responsável como ${novoColab.nome}`
        : `Removeu o próximo responsável (era ${antigoNome})`

      const ok = await registrarMexida(
        'proximo_responsavel',
        detalhe,
        antigoNome,
        novoNome || 'Nenhum',
        {
          proximo_responsavel_id: novoColab?.id || null,
          proximo_responsavel_nome: novoNome
        }
      )

      if (ok && novoColab) {
        await supabase.from('notificacoes').insert({
          destinatario_id: novoColab.id,
          remetente_id: colaboradorAtivo?.id || null,
          remetente_nome: autorAtual,
          tipo: 'transferencia_responsavel',
          titulo: 'Próximo Passo em Suprimentos',
          mensagem: `${autorAtual} definiu você como próximo responsável pela demanda "${item.titulo}".`,
          link: `/suprimentos?cardId=${item.id}`,
          lida: false
        })

        toast(`Próximo responsável definido como ${novoColab.nome}!`, 'success')
      }
    } catch (err: any) {
      toast('Erro ao atualizar próximo responsável: ' + err.message, 'error')
    } finally {
      setSalvando(false)
    }
  }

  // 1.15 MUDAR TIPO DE DEMANDA (MATERIAL / SERVIÇO / LOCAÇÃO)
  async function handleMudarTipoDemanda(novoTipo: 'material' | 'servico' | 'locacao') {
    const antigoTipo = item.tipo_demanda || item.dados_contrato?.tipo_demanda || 'material'
    if (novoTipo === antigoTipo) return
    setSalvando(true)
    try {
      const ok = await registrarMexida(
        'mudanca_tipo_demanda',
        `Alterou a categoria da demanda de "${antigoTipo}" para "${novoTipo}"`,
        antigoTipo,
        novoTipo,
        {
          tipo_demanda: novoTipo,
          dados_contrato: {
            ...(item.dados_contrato || {}),
            tipo_demanda: novoTipo
          }
        }
      )
      if (ok) {
        toast(`Demanda alterada para ${novoTipo === 'material' ? 'Material' : novoTipo === 'servico' ? 'Serviço' : 'Locação'}!`, 'success')
      }
    } finally {
      setSalvando(false)
    }
  }

  async function sincronizarCodigoNoFinanceiro(novoCodigoStr: string | null) {
    if (!contaVinculada?.id || !item?.id) return
    try {
      const codigoFinal = novoCodigoStr?.trim() || `OC-${item.id.slice(0, 6).toUpperCase()}`
      const { data: contaAtual } = await supabase
        .from('contas')
        .select('id, descricao')
        .eq('id', contaVinculada.id)
        .single()
      if (!contaAtual?.descricao) return

      const novaDesc = /^\[[^\]]+\]\s*/.test(contaAtual.descricao)
        ? contaAtual.descricao.replace(/^\[[^\]]+\]\s*/, `[${codigoFinal}] `)
        : `[${codigoFinal}] ${contaAtual.descricao}`

      if (novaDesc !== contaAtual.descricao) {
        await supabase.from('contas').update({ descricao: novaDesc }).eq('id', contaVinculada.id)
      }
    } catch {}
  }

  // 1.2 ATUALIZAR CÓDIGO DO CARTÃO
  async function handleSalvarCodigo() {
    if (novoCodigo.trim() === (item.codigo || '')) {
      setEditandoCodigo(false)
      return
    }

    setSalvando(true)
    try {
      const antigo = item.codigo || 'Sem código'
      const novo = novoCodigo.trim()
      const ok = await registrarMexida(
        'edicao_codigo',
        `Alterou o código do cartão de "${antigo}" para "${novo}"`,
        antigo,
        novo,
        { codigo: novo || null }
      )
      if (ok) {
        await sincronizarCodigoNoFinanceiro(novo || null)
        setEditandoCodigo(false)
        toast('Código do cartão atualizado com sucesso.', 'success')
      }
    } finally {
      setSalvando(false)
    }
  }

  // 2. ATUALIZAR TÍTULO
  async function handleSalvarTitulo() {
    if (!novoTitulo.trim() || novoTitulo.trim() === item.titulo) {
      setEditandoTitulo(false)
      return
    }

    setSalvando(true)
    try {
      const antigo = item.titulo
      const novo = novoTitulo.trim()
      const ok = await registrarMexida(
        'edicao_titulo',
        `Alterou o título de "${antigo}" para "${novo}"`,
        antigo,
        novo,
        { titulo: novo }
      )
      if (ok) {
        setEditandoTitulo(false)
        toast('Título atualizado com sucesso.', 'success')
      }
    } finally {
      setSalvando(false)
    }
  }

  // 3. ATUALIZAR PROPRIEDADES RÁPIDAS (Obra, Prioridade, Previsão, Status)
  async function handleAtualizarPropriedade(campo: string, valor: any, rotulo: string) {
    if (item[campo] === valor) return
    if (
      campo === 'status' &&
      estaEmEtapaPreAprovacao &&
      (valor === 'Em Trânsito' || valor === 'Entregue') &&
      !podeAprovarPedido
    ) {
      toast('Acesso restrito: Somente o login de Victor Ajame pode aprovar pedidos para a Coluna 4.', 'error')
      return
    }
    setSalvando(true)
    try {
      const antigo = item[campo] || 'Vazio'
      const ok = await registrarMexida(
        `edicao_${campo}`,
        `Alterou ${rotulo} para "${valor}"`,
        String(antigo),
        String(valor),
        { [campo]: valor }
      )
      if (ok) {
        toast(`${rotulo} atualizado.`, 'success')
      }
    } finally {
      setSalvando(false)
    }
  }

  // 3.1 SALVAR SOLICITANTE
  async function handleSalvarSolicitante(valorNovo: string) {
    const limpo = valorNovo.trim()
    const antigo = item.solicitante || 'Não informado'
    if (limpo === antigo) {
      setEditandoSolicitante(false)
      return
    }

    setSalvando(true)
    try {
      const ok = await registrarMexida(
        'edicao_solicitante',
        `Alterou o solicitante de "${antigo}" para "${limpo || 'Não informado'}"`,
        antigo,
        limpo || 'Não informado',
        { solicitante: limpo || null }
      )
      if (ok) {
        setEditandoSolicitante(false)
        toast('Solicitante atualizado com sucesso.', 'success')
      }
    } finally {
      setSalvando(false)
    }
  }

  // 3.2 SALVAR VALOR TOTAL
  async function handleSalvarValor(valorTexto: string) {
    const valorNum = parseNumeroBR(valorTexto)
    const antigoNum = item.valor || 0
    if (valorNum === antigoNum) {
      setEditandoValor(false)
      return
    }

    setSalvando(true)
    try {
      const antigoFmt = antigoNum ? `R$ ${antigoNum.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}` : 'Em cotação'
      const novoFmt = valorNum ? `R$ ${valorNum.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}` : 'Em cotação'
      const ok = await registrarMexida(
        'edicao_valor',
        `Alterou o valor total do pedido de "${antigoFmt}" para "${novoFmt}"`,
        antigoFmt,
        novoFmt,
        { valor: valorNum || null }
      )
      if (ok) {
        setEditandoValor(false)
        toast('Valor total atualizado com sucesso.', 'success')
      }
    } finally {
      setSalvando(false)
    }
  }

  // 3.3 SALVAR QUANTIDADE E UNIDADE
  async function handleSalvarQtd(qtd: string, un: string) {
    const limpoQtd = qtd.trim()
    const limpoUn = un.trim() || 'un'
    const antigoQtd = `${item.quantidade || ''} ${item.unidade || ''}`.trim() || 'Vazio'
    const novoQtd = `${limpoQtd} ${limpoUn}`.trim() || 'Vazio'

    if (limpoQtd === (item.quantidade || '') && limpoUn === (item.unidade || 'un')) {
      setEditandoQtd(false)
      return
    }

    setSalvando(true)
    try {
      const ok = await registrarMexida(
        'edicao_quantidade',
        `Alterou a quantidade/unidade de "${antigoQtd}" para "${novoQtd}"`,
        antigoQtd,
        novoQtd,
        { quantidade: limpoQtd || null, unidade: limpoUn }
      )
      if (ok) {
        setEditandoQtd(false)
        toast('Quantidade e unidade atualizadas com sucesso.', 'success')
      }
    } finally {
      setSalvando(false)
    }
  }

  // 3.4 SALVAR FORNECEDOR
  async function handleSalvarFornecedor(fornNovo: string) {
    const limpo = fornNovo.trim()
    if (limpo) {
      const fMatch = fornecedores.find(
        f =>
          (f.nome_fantasia && f.nome_fantasia.toLowerCase() === limpo.toLowerCase()) ||
          (f.razao_social && f.razao_social.toLowerCase() === limpo.toLowerCase())
      )
      if (fMatch && isFornecedorBloqueado(fMatch)) {
        toast(`Fornecedor "${limpo}" está BLOQUEADO (${getMotivoBloqueioFornecedor(fMatch) || 'Restrição cadastral'}) e não pode ser vinculado!`, 'error')
        return
      }
    }
    const antigo = item.fornecedor || 'A definir'
    if (limpo === antigo) {
      setEditandoFornecedor(false)
      return
    }

    setSalvando(true)
    try {
      const ok = await registrarMexida(
        'edicao_fornecedor',
        `Alterou o fornecedor de "${antigo}" para "${limpo || 'A definir'}"`,
        antigo,
        limpo || 'A definir',
        { fornecedor: limpo || null }
      )
      if (ok) {
        setEditandoFornecedor(false)
        toast('Fornecedor atualizado com sucesso.', 'success')
      }
    } finally {
      setSalvando(false)
    }
  }

  // 3.5 SALVAR OBRA MANUAL
  async function handleSalvarObraManual(obraManualNova: string) {
    const limpo = obraManualNova.trim()
    const antigo = item.obra_nome_manual || 'Não informada'
    if (limpo === antigo) {
      setEditandoObraManual(false)
      return
    }

    setSalvando(true)
    try {
      const ok = await registrarMexida(
        'edicao_obra_manual',
        `Alterou o destino da obra manual de "${antigo}" para "${limpo || 'Geral'}"`,
        antigo,
        limpo || 'Geral',
        { obra_id: null, obra_nome_manual: limpo || null }
      )
      if (ok) {
        setEditandoObraManual(false)
        toast('Destino da obra manual atualizado com sucesso.', 'success')
      }
    } finally {
      setSalvando(false)
    }
  }

  // 3.6 SALVAR EDIÇÃO COMPLETA DA FICHA (AUDITORIA CONSOLIDADA)
  async function handleSalvarEdicaoCompleta() {
    setSalvando(true)
    try {
      const mudancas: string[] = []

      // 1. Título
      const limpoTitulo = formEdicao.titulo.trim() || item.titulo
      if (limpoTitulo !== item.titulo) {
        mudancas.push(`Título: "${item.titulo}" ➔ "${limpoTitulo}"`)
      }

      // 2. Código
      const limpoCodigo = formEdicao.codigo.trim() || null
      if (limpoCodigo !== (item.codigo || null)) {
        mudancas.push(`Código: "${item.codigo || 'Sem código'}" ➔ "${limpoCodigo || 'Sem código'}"`)
      }

      // 3. Status (Trava de alçada: somente Victor Ajame pode aprovar para Coluna 4 / 5)
      if (
        estaEmEtapaPreAprovacao &&
        (formEdicao.status === 'Em Trânsito' || formEdicao.status === 'Entregue') &&
        !podeAprovarPedido
      ) {
        toast('Acesso restrito: Somente o login de Victor Ajame pode aprovar pedidos para a Coluna 4.', 'error')
        setSalvando(false)
        return
      }
      if (formEdicao.status !== item.status) {
        mudancas.push(`Etapa da Esteira: "${item.status}" ➔ "${formEdicao.status}"`)
      }

      // 3.5 Tipo de Demanda / Esteira (Grupo)
      const antigoTipoDemanda = item.tipo_demanda || item.dados_contrato?.tipo_demanda || 'material'
      const novoTipoDemanda = formEdicao.tipo_demanda || 'material'
      if (novoTipoDemanda !== antigoTipoDemanda) {
        mudancas.push(`Grupo / Esteira: "${antigoTipoDemanda}" ➔ "${novoTipoDemanda}"`)
      }

      // 4. Solicitante
      const limpoSolicitante = formEdicao.solicitante.trim() || null
      if (limpoSolicitante !== (item.solicitante || null)) {
        mudancas.push(`Solicitante: "${item.solicitante || 'Não informado'}" ➔ "${limpoSolicitante || 'Não informado'}"`)
      }

      // 5. Responsável
      let novoRespNome = item.responsavel_nome
      let novoRespId = item.responsavel_id
      if (formEdicao.responsavel_id !== item.responsavel_id) {
        const colabMatch = colaboradores.find(c => c.id === formEdicao.responsavel_id)
        novoRespId = formEdicao.responsavel_id || null
        novoRespNome = colabMatch ? colabMatch.nome : null
        mudancas.push(`Responsável: "${item.responsavel_nome || 'Nenhum'}" ➔ "${novoRespNome || 'Nenhum'}"`)
      }

      // 6. Próximo Responsável
      let novoProxNome = item.proximo_responsavel_nome
      let novoProxId = item.proximo_responsavel_id
      if (formEdicao.proximo_responsavel_id !== item.proximo_responsavel_id) {
        const colabMatch = colaboradores.find(c => c.id === formEdicao.proximo_responsavel_id)
        novoProxId = formEdicao.proximo_responsavel_id || null
        novoProxNome = colabMatch ? colabMatch.nome : null
        mudancas.push(`Próximo Responsável: "${item.proximo_responsavel_nome || 'Nenhum'}" ➔ "${novoProxNome || 'Nenhum'}"`)
      }

      // 7. Obra
      const novaObraId = formEdicao.usar_obra_manual ? null : (formEdicao.obra_id || null)
      const novaObraManualVal = formEdicao.usar_obra_manual ? (formEdicao.obra_nome_manual.trim() || null) : null
      if (novaObraId !== item.obra_id || novaObraManualVal !== item.obra_nome_manual) {
        const obraAntigaNome = item.obra_nome_manual ? `Manual: ${item.obra_nome_manual}` : (obras.find(o => o.id === item.obra_id)?.nome || 'Sem Obra')
        const obraNovaNome = novaObraManualVal ? `Manual: ${novaObraManualVal}` : (obras.find(o => o.id === novaObraId)?.nome || 'Sem Obra')
        mudancas.push(`Obra: "${obraAntigaNome}" ➔ "${obraNovaNome}"`)
      }

      // 8. Fornecedor
      const limpoFornecedor = formEdicao.fornecedor.trim() || null
      if (limpoFornecedor) {
        const fMatchEd = fornecedores.find(
          f =>
            (f.nome_fantasia && f.nome_fantasia.toLowerCase() === limpoFornecedor.toLowerCase()) ||
            (f.razao_social && f.razao_social.toLowerCase() === limpoFornecedor.toLowerCase())
        )
        if (fMatchEd && isFornecedorBloqueado(fMatchEd)) {
          toast(`Fornecedor "${limpoFornecedor}" está BLOQUEADO e não pode ser selecionado.`, 'error')
          setSalvando(false)
          return
        }
      }
      if (limpoFornecedor !== (item.fornecedor || null)) {
        mudancas.push(`Fornecedor: "${item.fornecedor || 'A definir'}" ➔ "${limpoFornecedor || 'A definir'}"`)
      }

      // 9. Valor
      const valorLimpo = formEdicao.valor ? (parseNumeroBR(formEdicao.valor) || null) : null
      if (valorLimpo !== (item.valor || null)) {
        const vAntigo = item.valor ? `R$ ${item.valor.toFixed(2)}` : 'Em cotação'
        const vNovo = valorLimpo ? `R$ ${valorLimpo.toFixed(2)}` : 'Em cotação'
        mudancas.push(`Valor Total: "${vAntigo}" ➔ "${vNovo}"`)
      }

      // 10. Quantidade e Unidade
      const limpoQtd = formEdicao.quantidade.trim() || null
      const limpoUn = formEdicao.unidade.trim() || 'un'
      if (limpoQtd !== item.quantidade || limpoUn !== item.unidade) {
        mudancas.push(`Qtd/Unidade: "${item.quantidade || ''} ${item.unidade || ''}" ➔ "${limpoQtd || ''} ${limpoUn}"`)
      }

      // 11. Prioridade
      if (formEdicao.prioridade !== item.prioridade) {
        mudancas.push(`Prioridade: "${item.prioridade}" ➔ "${formEdicao.prioridade}"`)
      }

      // 12. Previsão de Entrega
      const limpaPrevisao = formEdicao.data_previsao_entrega || null
      if (limpaPrevisao !== (item.data_previsao_entrega || null)) {
        mudancas.push(`Previsão Entrega: "${item.data_previsao_entrega || 'Não definida'}" ➔ "${limpaPrevisao || 'Não definida'}"`)
      }

      // 13. Data de Vencimento
      const limpoVencimento = formEdicao.data_vencimento || null
      if (limpoVencimento !== (item.data_vencimento || null)) {
        mudancas.push(`Vencimento: "${item.data_vencimento || 'Não definido'}" ➔ "${limpoVencimento || 'Não definido'}"`)
      }

      // 14. Condição de Pagamento
      const limpaCondicao = formEdicao.condicao_pagamento.trim() || null
      if (limpaCondicao !== (item.condicao_pagamento || null)) {
        mudancas.push(`Condição de Pagamento: "${item.condicao_pagamento || 'Não informada'}" ➔ "${limpaCondicao || 'Não informada'}"`)
      }

      // 15. Forma de Pagamento
      const limpaForma = formEdicao.forma_pagamento.trim() || null
      if (limpaForma !== (item.forma_pagamento || null)) {
        mudancas.push(`Forma de Pagamento: "${item.forma_pagamento || 'Não informada'}" ➔ "${limpaForma || 'Não informada'}"`)
      }

      // 16. Tipo de Frete
      const limpoFrete = formEdicao.tipo_frete.trim() || null
      if (limpoFrete !== (item.tipo_frete || null)) {
        mudancas.push(`Frete: "${item.tipo_frete || 'Não informado'}" ➔ "${limpoFrete || 'Não informado'}"`)
      }

      // 17. Observações / Condições na OC
      const limpaObsOC = formEdicao.observacoes_oc.trim() || null
      if (limpaObsOC !== (item.observacoes_oc || null)) {
        mudancas.push(`Observações da OC: "${item.observacoes_oc || 'Vazio'}" ➔ "${limpaObsOC || 'Vazio'}"`)
      }

      // 18. Vendedor e Telefone da Tratativa
      const limpoVendNome = (formEdicao.vendedor_nome || '').trim() || null
      const limpoVendTel = (formEdicao.vendedor_telefone || '').trim() || null
      if (limpoVendNome !== (item.dados_contrato?.vendedor_nome || null)) {
        mudancas.push(`Vendedor (Tratativa): "${item.dados_contrato?.vendedor_nome || 'Vazio'}" ➔ "${limpoVendNome || 'Vazio'}"`)
      }
      if (limpoVendTel !== (item.dados_contrato?.vendedor_telefone || null)) {
        mudancas.push(`Telefone do Vendedor: "${item.dados_contrato?.vendedor_telefone || 'Vazio'}" ➔ "${limpoVendTel || 'Vazio'}"`)
      }

      if (mudancas.length === 0) {
        setModoEdicaoCompleta(false)
        toast('Nenhuma alteração detectada.', 'info')
        return
      }

      const detalheAuditoria = `Edição geral da ficha realizada por ${autorAtual}: ` + mudancas.join('; ')
      const updatePayload = {
        titulo: limpoTitulo,
        codigo: limpoCodigo,
        tipo_demanda: novoTipoDemanda,
        status: formEdicao.status,
        solicitante: limpoSolicitante,
        responsavel_id: novoRespId,
        responsavel_nome: novoRespNome,
        proximo_responsavel_id: novoProxId,
        proximo_responsavel_nome: novoProxNome,
        obra_id: novaObraId,
        obra_nome_manual: novaObraManualVal,
        fornecedor: limpoFornecedor,
        valor: valorLimpo,
        quantidade: limpoQtd,
        unidade: limpoUn,
        prioridade: formEdicao.prioridade,
        data_previsao_entrega: limpaPrevisao,
        data_vencimento: limpoVencimento,
        condicao_pagamento: limpaCondicao,
        forma_pagamento: limpaForma,
        tipo_frete: limpoFrete,
        observacoes_oc: limpaObsOC,
        dados_contrato: {
          ...(item.dados_contrato || {}),
          tipo_demanda: novoTipoDemanda,
          vendedor_nome: limpoVendNome,
          vendedor_telefone: limpoVendTel
        }
      }

      const ok = await registrarMexida('edicao_geral_ficha', detalheAuditoria, undefined, undefined, updatePayload)
      if (ok) {
        if (limpoCodigo !== (item.codigo || null)) {
          await sincronizarCodigoNoFinanceiro(limpoCodigo)
        }
        setModoEdicaoCompleta(false)
        toast('Ficha do pedido e log de auditoria salvos com sucesso.', 'success')
      }
    } finally {
      setSalvando(false)
    }
  }

  // 3.7 EDIÇÃO DE ITEM EXISTENTE DO CHECKLIST
  function iniciarEdicaoChecklist(chk: ItemChecklist) {
    setEditandoChecklistId(chk.id)
    setEditChecklistDesc(chk.descricao)
    setEditChecklistQtd(String(chk.qtd_pedida).replace('.', ','))
    setEditChecklistUnidade(chk.unidade || 'un')
    setEditChecklistValorUnit(
      chk.valor_unitario && chk.valor_unitario > 0
        ? String(chk.valor_unitario).replace('.', ',')
        : ''
    )
    const tinhaSubExato = Boolean(chk.valor_total && chk.valor_total > 0)
    setEditSubtotalManual(tinhaSubExato)
    setEditChecklistValorTotal(
      tinhaSubExato
        ? Number(chk.valor_total).toFixed(2).replace('.', ',')
        : chk.valor_unitario && chk.valor_unitario > 0
        ? (Math.round(Number(chk.valor_unitario) * parseNumeroBR(chk.qtd_pedida) * 100) / 100).toFixed(2).replace('.', ',')
        : ''
    )
  }

  async function handleSalvarEdicaoItemChecklist(chkId: string) {
    const listaAtual: ItemChecklist[] = Array.isArray(item.itens_checklist) ? item.itens_checklist : []
    const itemTarget = listaAtual.find(i => i.id === chkId)
    if (!itemTarget) return

    const qtdNum = parseNumeroBR(editChecklistQtd) || parseNumeroBR(itemTarget.qtd_pedida) || 1
    const novaDesc = editChecklistDesc.trim() || itemTarget.descricao
    const novaUn = editChecklistUnidade.trim() || itemTarget.unidade
    const valorUnitNum = parseNumeroBR(editChecklistValorUnit)
    const valorTotalNum = parseNumeroBR(editChecklistValorTotal)
    const subCalculadoPadrao = valorUnitNum > 0 ? Math.round(valorUnitNum * qtdNum * 100) / 100 : 0
    const novoValorTotal =
      editSubtotalManual && valorTotalNum > 0 && Math.abs(valorTotalNum - subCalculadoPadrao) >= 0.01
        ? Math.round(valorTotalNum * 100) / 100
        : (valorUnitNum <= 0 && valorTotalNum > 0 ? Math.round(valorTotalNum * 100) / 100 : null)
    const novoValorUnit =
      valorUnitNum > 0
        ? valorUnitNum
        : novoValorTotal && qtdNum > 0
        ? Math.round((novoValorTotal / qtdNum) * 100) / 100
        : null

    const novaLista = listaAtual.map(i => {
      if (i.id === chkId) {
        const novoStatus: ItemChecklist['status'] =
          i.qtd_entregue >= qtdNum ? 'entregue' : i.qtd_entregue > 0 ? 'parcial' : 'pendente'
        return {
          ...i,
          descricao: novaDesc,
          qtd_pedida: qtdNum,
          unidade: novaUn,
          valor_unitario: novoValorUnit,
          valor_total: novoValorTotal,
          status: novoStatus
        }
      }
      return i
    })

    const somaItens = novaLista.reduce((acc, c) => acc + (resolverPrecoItemOC(c, novaLista.length, null).subtotal || 0), 0)
    const extraUpdates: Record<string, any> = { itens_checklist: novaLista }
    if ((!item.valor || Number(item.valor) <= 0) && somaItens > 0) {
      extraUpdates.valor = Number(somaItens.toFixed(2))
    }

    const precoStr = novoValorUnit ? ` · ${formatBRL(novoValorUnit)}/${novaUn}` : ''
    const detalhe = `Editou item do checklist de "${itemTarget.descricao}" (${itemTarget.qtd_pedida} ${itemTarget.unidade}) para "${novaDesc}" (${qtdNum} ${novaUn}${precoStr})`
    const ok = await registrarMexida(
      'checklist_edicao',
      detalhe,
      `${itemTarget.descricao} (${itemTarget.qtd_pedida} ${itemTarget.unidade})`,
      `${novaDesc} (${qtdNum} ${novaUn}${precoStr})`,
      extraUpdates
    )
    if (ok) {
      setEditandoChecklistId(null)
      toast('Item do checklist atualizado com sucesso.', 'success')
    }
  }

  // 3.8 NOTA FORMAL DE AUDITORIA NO HISTÓRICO
  async function handleAdicionarNotaAuditoria(e: React.FormEvent) {
    e.preventDefault()
    if (!novaNotaAuditoria.trim() || salvandoNotaAuditoria) return

    setSalvandoNotaAuditoria(true)
    try {
      const notaTexto = novaNotaAuditoria.trim()
      const ok = await registrarMexida(
        'nota_auditoria',
        `Nota de auditoria registrada por ${autorAtual}: "${notaTexto}"`,
        undefined,
        notaTexto
      )
      if (ok) {
        setNovaNotaAuditoria('')
        toast('Nota de auditoria registrada com sucesso no histórico.', 'success')
      }
    } finally {
      setSalvandoNotaAuditoria(false)
    }
  }

  // 4. CHECKLIST: ADICIONAR ITEM
  async function handleAdicionarItemChecklist(e: React.FormEvent) {
    e.preventDefault()
    if (!novoItemDesc.trim()) return

    const qtdNum = parseNumeroBR(novoItemQtd) || 1
    const valorUnitNum = parseNumeroBR(novoItemValorUnit)
    const valorTotalNum = parseNumeroBR(novoItemValorTotal)
    const subCalcPadrao = valorUnitNum > 0 ? Math.round(valorUnitNum * qtdNum * 100) / 100 : 0
    const valorTotalFinal =
      valorTotalNum > 0 && (valorUnitNum <= 0 || Math.abs(valorTotalNum - subCalcPadrao) >= 0.01)
        ? Math.round(valorTotalNum * 100) / 100
        : null
    const valorUnitFinal =
      valorUnitNum > 0
        ? valorUnitNum
        : valorTotalFinal && qtdNum > 0
        ? Math.round((valorTotalFinal / qtdNum) * 100) / 100
        : null

    const novoCheck: ItemChecklist = {
      id: 'chk-' + Date.now(),
      descricao: novoItemDesc.trim(),
      qtd_pedida: qtdNum,
      qtd_entregue: 0,
      unidade: novoItemUnidade.trim() || 'un',
      valor_unitario: valorUnitFinal,
      valor_total: valorTotalFinal,
      status: 'pendente'
    }

    const listaAtual: ItemChecklist[] = Array.isArray(item.itens_checklist) ? item.itens_checklist : []
    const novaLista = [...listaAtual, novoCheck]

    const somaItens = novaLista.reduce((acc, c) => acc + (resolverPrecoItemOC(c, novaLista.length, null).subtotal || 0), 0)
    const extraUpdates: Record<string, any> = { itens_checklist: novaLista }
    if ((!item.valor || Number(item.valor) <= 0) && somaItens > 0) {
      extraUpdates.valor = Number(somaItens.toFixed(2))
    }

    const ok = await registrarMexida(
      'checklist_adicionar',
      `Adicionou item ao pedido: "${novoCheck.descricao}" (${novoCheck.qtd_pedida} ${novoCheck.unidade}${novoCheck.valor_unitario ? ` · ${formatBRL(novoCheck.valor_unitario)}` : ''})`,
      undefined,
      novoCheck.descricao,
      extraUpdates
    )

    if (ok) {
      setNovoItemDesc('')
      setNovoItemQtd('')
      setNovoItemValorUnit('')
      setNovoItemValorTotal('')
      toast('Item adicionado ao pedido.', 'success')
    }
  }

  // 5. CHECKLIST: ATUALIZAR QTD ENTREGUE / STATUS
  async function handleAtualizarQtdItem(itemId: string, novaQtdEntregue: number) {
    const listaAtual: ItemChecklist[] = Array.isArray(item.itens_checklist) ? item.itens_checklist : []
    const itemTarget = listaAtual.find(i => i.id === itemId)
    if (!itemTarget) return

    const cleanQtd = Math.max(0, novaQtdEntregue)
    const novoStatus: ItemChecklist['status'] =
      cleanQtd >= itemTarget.qtd_pedida ? 'entregue' : cleanQtd > 0 ? 'parcial' : 'pendente'

    const novaLista = listaAtual.map(i => {
      if (i.id === itemId) {
        return { ...i, qtd_entregue: cleanQtd, status: novoStatus }
      }
      return i
    })

    await registrarMexida(
      'checklist_entrega',
      `Atualizou conferência de "${itemTarget.descricao}": ${cleanQtd}/${itemTarget.qtd_pedida} ${itemTarget.unidade} (${novoStatus.toUpperCase()})`,
      `${itemTarget.qtd_entregue}`,
      `${cleanQtd}`,
      { itens_checklist: novaLista }
    )
  }

  // 5.1 CHECKLIST: ALTERAR STATUS DO ITEM (Pendente, Comprado, Parcial, Entregue)
  async function handleMudarStatusItemChecklist(itemId: string, novoStatus: ItemChecklist['status']) {
    const listaAtual: ItemChecklist[] = Array.isArray(item.itens_checklist) ? item.itens_checklist : []
    const itemTarget = listaAtual.find(i => i.id === itemId)
    if (!itemTarget || itemTarget.status === novoStatus) return

    let novaQtdEntregue = itemTarget.qtd_entregue
    if (novoStatus === 'entregue') {
      novaQtdEntregue = itemTarget.qtd_pedida
    } else if (novoStatus === 'pendente' || novoStatus === 'comprado') {
      if (itemTarget.status === 'entregue') {
        novaQtdEntregue = 0
      }
    }

    const novaLista = listaAtual.map(i => {
      if (i.id === itemId) {
        return { ...i, status: novoStatus, qtd_entregue: novaQtdEntregue }
      }
      return i
    })

    const ok = await registrarMexida(
      'checklist_status',
      `Alterou status de "${itemTarget.descricao}" de ${itemTarget.status.toUpperCase()} para ${novoStatus.toUpperCase()}`,
      itemTarget.status,
      novoStatus,
      { itens_checklist: novaLista }
    )
    if (ok) {
      toast(`Status do item alterado para ${novoStatus.toUpperCase()}.`, 'success')
    }
  }

  // 5.2 CHECKLIST: MARCAR TODOS OS ITENS COMO COMPRADOS
  async function handleMarcarTodosComprados() {
    const listaAtual: ItemChecklist[] = Array.isArray(item.itens_checklist) ? item.itens_checklist : []
    if (listaAtual.length === 0) return

    const novaLista = listaAtual.map(i => {
      if (i.status === 'entregue') return i
      return { ...i, status: 'comprado' as const }
    })

    const ok = await registrarMexida(
      'checklist_status_lote',
      'Marcou todos os itens do pedido como COMPRADOS',
      undefined,
      'Todos comprados',
      { itens_checklist: novaLista }
    )
    if (ok) {
      toast('Todos os itens foram marcados como COMPRADOS.', 'success')
    }
  }

  // Helper para extrair condição de pagamento efetiva (do card ou da conta vinculada)
  const condicaoExtraidaDaConta = (() => {
    if (!contaVinculada?.observacoes) return ''
    const m = contaVinculada.observacoes.match(/Condi[çc][ãa]o:\s*([^\n|]+)/i)
    return m && m[1] ? m[1].trim() : ''
  })()
  const condicaoCompraEfetiva = item.condicao_pagamento || condicaoExtraidaDaConta || ''
  const numOCAtual = item.codigo || ('OC-' + item.id.slice(0, 8).toUpperCase())
  const instrucoesEntregaPadrao = `O material deve ser entregue acompanhado de Nota Fiscal com indicação do número desta Ordem de Compra (${numOCAtual}). Horário de recebimento em canteiro das 07:30 às 17:00.`
  const instrucoesEntregaSalva = (item.dados_contrato?.instrucoes_entrega || '').trim()
  const instrucoesEntregaEfetiva = instrucoesEntregaSalva || instrucoesEntregaPadrao

  const fornecedorCadastradoMatch = fornecedores.find(
    f =>
      (f.nome_fantasia && item.fornecedor && f.nome_fantasia.toLowerCase() === item.fornecedor.toLowerCase()) ||
      (f.razao_social && item.fornecedor && f.razao_social.toLowerCase() === item.fornecedor.toLowerCase())
  )
  const vendedorNomeSalvo = (item.dados_contrato?.vendedor_nome || '').trim()
  const vendedorTelefoneSalvo = (item.dados_contrato?.vendedor_telefone || '').trim()
  const vendedorNomeEfetivo = vendedorNomeSalvo || (fornecedorCadastradoMatch?.responsavel || '').trim()
  const vendedorTelefoneEfetivo = vendedorTelefoneSalvo || formatarTelefoneBR(fornecedorCadastradoMatch?.telefone || '')

  async function handleSalvarVendedorOC(nome: string, telefone: string) {
    const limpoNome = (nome || '').trim() || null
    const limpoTel = (telefone || '').trim() || null
    const novosDadosContrato = {
      ...(item.dados_contrato || {}),
      vendedor_nome: limpoNome,
      vendedor_telefone: limpoTel
    }
    const ok = await registrarMexida(
      'edicao_vendedor_oc',
      `Atualizou dados do vendedor da tratativa na OC: Nome: "${limpoNome || 'Não informado'}" · Tel: "${limpoTel || 'Não informado'}"`,
      `${vendedorNomeSalvo || '—'} / ${vendedorTelefoneSalvo || '—'}`,
      `${limpoNome || '—'} / ${limpoTel || '—'}`,
      { dados_contrato: novosDadosContrato }
    )
    if (ok) {
      setEditandoVendedorOC(false)
      toast('Dados do vendedor salvos na Ordem de Compra!', 'success')
    }
  }

  async function handleSalvarInstrucoesOC(textoNovo: string | null) {
    const limpo = (textoNovo || '').trim()
    const novosDadosContrato = {
      ...(item.dados_contrato || {}),
      instrucoes_entrega: limpo || null
    }
    const ok = await registrarMexida(
      'edicao_instrucoes_oc',
      limpo
        ? `Atualizou as Instruções de Entrega da OC para: "${limpo}"`
        : 'Restaurou as Instruções de Entrega da OC para o texto padrão',
      instrucoesEntregaSalva || 'Padrão',
      limpo || 'Padrão',
      { dados_contrato: novosDadosContrato }
    )
    if (ok) {
      setEditandoInstrucoesOC(false)
      toast('Instruções de entrega da OC atualizadas!', 'success')
    }
  }
  const valorCardEfetivo =
    parseNumeroBR(item.valor) > 0
      ? parseNumeroBR(item.valor)
      : parseNumeroBR(contaVinculada?.valor) > 0
      ? parseNumeroBR(contaVinculada?.valor)
      : null

    // 5.2.1 IMPRESSÃO / SALVAR EM PDF (Gera janela limpa A4 independente de tema escuro ou layout)
  function handleImprimirOC() {
    const el = document.getElementById('area-ordem-compra')
    if (!el) {
      window.print()
      return
    }

    const clone = el.cloneNode(true) as HTMLElement
    clone.querySelectorAll('style, script, .no-print').forEach(s => s.remove())

    const numOC = item.codigo || ('OC-' + item.id.slice(0, 8).toUpperCase())
    const win = window.open('', '_blank')

    if (!win) {
      window.print()
      return
    }

    win.document.open()
    win.document.write(`
      <!DOCTYPE html>
      <html lang="pt-BR">
        <head>
          <meta charset="utf-8" />
          <title>Ordem de Compra - ${numOC} - JWA S.A.</title>
          <style>
            @page {
              size: A4 portrait;
              margin: 10mm 12mm 10mm 12mm;
            }
            * {
              box-sizing: border-box;
              -webkit-print-color-adjust: exact !important;
              print-color-adjust: exact !important;
            }
            html, body {
              margin: 0;
              padding: 0;
              background: #FFFFFF !important;
              color: #111827 !important;
              font-family: Arial, Helvetica, sans-serif;
              font-size: 11px;
              width: 100%;
            }
            table {
              width: 100%;
              border-collapse: collapse;
            }
            .no-print {
              display: none !important;
            }
            .bloco-assinatura-oc {
              page-break-inside: avoid !important;
              break-inside: avoid !important;
            }
          </style>
        </head>
        <body>
          <div class="no-print" style="padding: 10px 18px; background: #0F172A; color: #F8FAFC; display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid #334155; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;">
            <span style="font-size: 12px; font-weight: 700;">📄 Ordem de Compra — ${numOC} (JWA Engenharia & Construção)</span>
            <div style="display: flex; gap: 8px;">
              <button onclick="window.print()" style="background: #16A34A; color: #FFF; border: none; border-radius: 4px; padding: 6px 14px; font-size: 12px; font-weight: 700; cursor: pointer;">
                🖨️ Imprimir / Salvar PDF
              </button>
              <button onclick="window.close()" style="background: #334155; color: #FFF; border: none; border-radius: 4px; padding: 6px 12px; font-size: 12px; cursor: pointer;">
                Fechar
              </button>
            </div>
          </div>

          <div style="padding: 24px 30px;">
            ${clone.innerHTML}
          </div>

          <script>
            window.onload = function() {
              setTimeout(function() {
                window.focus();
                window.print();
              }, 250);
            };
          </script>
        </body>
      </html>
    `)
    win.document.close()
  }

  // 5.3 EXPORTAÇÃO: FORMATAR E COPIAR ORDEM DE COMPRA PARA WHATSAPP
  function handleCopiarOCWhatsApp() {
    const numOC = item.codigo || ('OC-' + item.id.slice(0, 8).toUpperCase())
    const obraNomeFinal = item.obra_nome_manual || obras.find(o => o.id === item.obra_id)?.nome || 'Não informada'
    const previsao = item.data_previsao_entrega ? new Date(item.data_previsao_entrega + 'T00:00:00').toLocaleDateString('pt-BR') : 'A combinar'
    const vencimento = item.data_vencimento ? new Date(item.data_vencimento + 'T00:00:00').toLocaleDateString('pt-BR') : 'A combinar'
    const listaAtual: ItemChecklist[] = Array.isArray(item.itens_checklist) ? item.itens_checklist : []

    let texto = `*ORDEM DE COMPRA: ${numOC}*\n`
    texto += `Data de Emissao: ${new Date().toLocaleDateString('pt-BR')}\n`
    texto += `Obra / Destino: ${obraNomeFinal}\n`
    if (item.fornecedor) texto += `Fornecedor: ${item.fornecedor}\n`
    if (vendedorNomeEfetivo || vendedorTelefoneEfetivo) {
      texto += `Vendedor / Tratativa: ${vendedorNomeEfetivo || 'Não informado'}${vendedorTelefoneEfetivo ? ` (Tel/WhatsApp: ${vendedorTelefoneEfetivo})` : ''}\n`
    }
    texto += `Previsao de Entrega: ${previsao}\n`
    texto += `Condicao de Pagamento: ${condicaoCompraEfetiva || 'Conforme negociado'}\n`
    if (item.forma_pagamento) texto += `Forma de Pagamento: ${item.forma_pagamento}\n`
    if (item.tipo_frete) texto += `Frete / Entrega: ${item.tipo_frete}\n`
    texto += `Vencimento Previsto: ${vencimento}\n`
    if (item.observacoes_oc) texto += `Observacoes da Compra: ${item.observacoes_oc}\n`
    if (instrucoesEntregaSalva) texto += `Instrucoes de Entrega: ${instrucoesEntregaSalva}\n`
    if (item.solicitante) texto += `Solicitante: ${item.solicitante}\n`
    if (item.responsavel_nome) texto += `Responsavel: ${item.responsavel_nome}\n`
    texto += `\n*ITENS SOLICITADOS:*\n`

    const somaItensWhats = listaAtual.reduce((acc, c) => acc + (resolverPrecoItemOC(c, listaAtual.length, null).subtotal || 0), 0)
    const valorTotalWhats = valorCardEfetivo && valorCardEfetivo > 0 ? valorCardEfetivo : somaItensWhats

    if (listaAtual.length > 0) {
      listaAtual.forEach((chk, idx) => {
        const { unitario, subtotal } = resolverPrecoItemOC(chk, listaAtual.length, valorCardEfetivo)
        const precoTxt = unitario !== null && subtotal !== null
          ? ` | Unit: ${formatBRL(unitario)} | Subtotal: ${formatBRL(subtotal)}`
          : ''
        texto += `${idx + 1}. ${chk.descricao} - ${Number(parseNumeroBR(chk.qtd_pedida)).toLocaleString('pt-BR', { maximumFractionDigits: 4 })} ${chk.unidade}${precoTxt}\n`
      })
    } else {
      const qtdFallback = parseNumeroBR(item.quantidade) || 1
      const precoTxt = valorCardEfetivo && valorCardEfetivo > 0
        ? ` | Unit: ${formatBRL(valorCardEfetivo / qtdFallback)} | Subtotal: ${formatBRL(valorCardEfetivo)}`
        : ''
      texto += `1. ${item.titulo} - ${item.quantidade || '1'} ${item.unidade || 'un'}${precoTxt}\n`
    }

    if (valorTotalWhats > 0) {
      texto += `\n*Valor Total:* ${formatBRL(valorTotalWhats)}\n`
    }

    texto += `\n🏢 *DADOS PARA FATURAMENTO (NF / BOLETO):*\n`
    texto += `RAZÃO SOCIAL: JWA S.A.\n`
    texto += `CNPJ: 37.995.880/0001-93\n`
    texto += `INSCRIÇÃO ESTADUAL: 129.424.849.110\n`
    texto += `ENDEREÇO: RUA SERRA DE BOTUCATU Nº 878 – SALA 1503 - VLA GOMES CARDIM – SÃO PAULO – SP – CEP: 03.317-000\n`

    const aprovAct = (Array.isArray(item.historico_atividades) ? item.historico_atividades : []).find(
      (a: any) => a.acao === 'aprovacao_compra' || a.acao === 'aprovacao_sem_financeiro' || a.acao === 'aprovacao_compra_diretoria' || a.acao === 'assinatura_exportacao_oc'
    )
    const nomeAssinante = aprovAct?.autor_nome || autorAtual
    texto += `\n✍️ *Assinado/Emitido digitalmente por:* ${nomeAssinante} (Emitido por: ${autorAtual} em ${new Date().toLocaleString('pt-BR')})`
    texto += `\nJWA Engenharia & Construcao`

    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(texto)
      setCopiadoWhats(true)
      toast('Ordem de Compra copiada para envio via WhatsApp.', 'success')
      setTimeout(() => setCopiadoWhats(false), 3000)
    }
  }

  // 6. CHECKLIST: REMOVER ITEM
  async function handleRemoverItemChecklist(itemId: string) {
    const listaAtual: ItemChecklist[] = Array.isArray(item.itens_checklist) ? item.itens_checklist : []
    const itemTarget = listaAtual.find(i => i.id === itemId)
    const novaLista = listaAtual.filter(i => i.id !== itemId)

    await registrarMexida(
      'checklist_remover',
      `Removeu item do pedido: "${itemTarget?.descricao || 'Item'}"`,
      itemTarget?.descricao,
      undefined,
      { itens_checklist: novaLista }
    )
    toast('Item removido.', 'success')
  }

  // 7. ANEXOS: UPLOAD DE NOVO ARQUIVO
  async function handleUploadAnexo(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return

    setFazendoUpload(true)
    try {
      const safeName = file.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9._-]/g, '-').toLowerCase()
      const path = `suprimentos/anexos/${item.id}-${Date.now()}-${safeName}`
      const { error: upErr } = await supabase.storage.from('comprovantes').upload(path, file, { upsert: true })
      if (upErr) throw upErr

      const { data: pubData } = supabase.storage.from('comprovantes').getPublicUrl(path)
      const novoAnexo: AnexoItem = {
        id: 'att-' + Date.now(),
        nome: file.name,
        url: pubData.publicUrl,
        tamanho: (file.size / 1024).toFixed(1) + ' KB',
        autor: autorAtual,
        data: new Date().toISOString()
      }

      const listaAtual: AnexoItem[] = Array.isArray(item.anexos) ? item.anexos : []
      const novaLista = [novoAnexo, ...listaAtual]

      const ok = await registrarMexida(
        'anexo_adicionar',
        `Anexou o arquivo "${novoAnexo.nome}" (${novoAnexo.tamanho})`,
        undefined,
        novoAnexo.nome,
        { anexos: novaLista }
      )

      if (ok) {
        toast('Anexo incluído com sucesso!', 'success')
      }
    } catch (err: any) {
      toast('Erro no upload: ' + err.message, 'error')
    } finally {
      setFazendoUpload(false)
      e.target.value = ''
    }
  }

  // 8. ANEXOS: EXCLUIR ANEXO
  async function handleRemoverAnexo(anexoId: string) {
    const listaAtual: AnexoItem[] = Array.isArray(item.anexos) ? item.anexos : []
    const target = listaAtual.find(a => a.id === anexoId)
    const novaLista = listaAtual.filter(a => a.id !== anexoId)

    await registrarMexida(
      'anexo_remover',
      `Removeu o anexo "${target?.nome || 'Arquivo'}"`,
      target?.nome,
      undefined,
      { anexos: novaLista }
    )
    toast('Anexo removido.', 'success')
  }

  // 9. CHAT: ENVIAR MENSAGEM
  async function handleEnviarMensagem(e: React.FormEvent) {
    e.preventDefault()
    if (!novaMensagem.trim() || enviandoMsg) return

    setEnviandoMsg(true)
    try {
      const msgTexto = novaMensagem.trim()
      const novaMsg: MensagemChat = {
        id: 'msg-' + Date.now(),
        autor_id: colaboradorAtivo?.id || 'anon',
        autor_nome: autorAtual,
        mensagem: msgTexto,
        data: new Date().toISOString()
      }

      const chatAtual: MensagemChat[] = Array.isArray(item.chat_mensagens) ? item.chat_mensagens : []
      const novoChat = [...chatAtual, novaMsg]

      const ok = await registrarMexida(
        'chat_mensagem',
        `Enviou mensagem no chat: "${msgTexto.slice(0, 40)}${msgTexto.length > 40 ? '...' : ''}"`,
        undefined,
        undefined,
        { chat_mensagens: novoChat }
      )

      if (ok) {
        setNovaMensagem('')

        // Se o autor não for o responsável, notifica o responsável
        if (item.responsavel_id && item.responsavel_id !== colaboradorAtivo?.id) {
          await supabase.from('notificacoes').insert({
            destinatario_id: item.responsavel_id,
            remetente_id: colaboradorAtivo?.id || null,
            remetente_nome: autorAtual,
            tipo: 'chat_mencao',
            titulo: `Mensagem em: ${item.titulo}`,
            mensagem: `${autorAtual}: "${msgTexto.slice(0, 70)}"`,
            link: `/suprimentos?cardId=${item.id}`,
            lida: false
          })
        }
      }
    } finally {
      setEnviandoMsg(false)
    }
  }

  // Totais do checklist
  const itensChecklist: ItemChecklist[] = Array.isArray(item.itens_checklist) ? item.itens_checklist : []
  const totalItens = itensChecklist.length
  const itensConcluidos = itensChecklist.filter(i => i.status === 'entregue').length
  const itensComprados = itensChecklist.filter(i => i.status === 'comprado').length
  const itensParciais = itensChecklist.filter(i => i.status === 'parcial').length
  const itensPendentes = itensChecklist.filter(i => i.status === 'pendente').length
  const historicoList: AtividadeHistorico[] = Array.isArray(item.historico_atividades) ? item.historico_atividades : []
  const anexosList: AnexoItem[] = Array.isArray(item.anexos) ? item.anexos : []
  const chatList: MensagemChat[] = Array.isArray(item.chat_mensagens) ? item.chat_mensagens : []

  return (
    <>
      <div
        className="no-print"
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: 9999,
          display: 'flex',
          justifyContent: modoLayout === 'centralizado' ? 'center' : 'flex-end',
          alignItems: modoLayout === 'centralizado' ? 'center' : 'stretch',
          padding: modoLayout === 'centralizado' ? '12px' : 0,
          background: 'rgba(0, 0, 0, 0.72)',
          backdropFilter: 'blur(4px)',
          animation: 'fadeIn 0.15s ease'
        }}
        onClick={onClose}
      >
      <div
        style={{
          width: modoLayout === 'centralizado' ? 'min(1140px, 96vw)' : (tabAtiva === 'dgenny' || tabAtiva === 'contrato' ? 960 : 720),
          maxWidth: '96vw',
          height: modoLayout === 'centralizado' ? 'min(92vh, 920px)' : '100%',
          borderRadius: modoLayout === 'centralizado' ? 12 : 0,
          border: modoLayout === 'centralizado' ? `1px solid ${C.border}` : 'none',
          borderLeft: `1px solid ${C.border}`,
          transition: 'all 0.2s ease',
          background: C.bgPanel,
          display: 'flex',
          flexDirection: 'column',
          boxShadow: modoLayout === 'centralizado' ? '0 25px 60px rgba(0, 0, 0, 0.65)' : '-10px 0 35px rgba(0, 0, 0, 0.5)',
          overflow: 'hidden'
        }}
        onClick={e => e.stopPropagation()}
      >
        {/* ─── 1. TOPO COMPACTO FIXO: CÓDIGO, ETAPA, TÍTULO E AÇÕES ────────────── */}
        <div
          style={{
            padding: '12px 18px',
            borderBottom: `1px solid ${C.border}`,
            background: C.bgCard,
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
            flexShrink: 0
          }}
        >
          {/* LINHA 1: Código + Etapa na esquerda | Ações principais na direita */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              {editandoCodigo ? (
                <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                  <input
                    value={novoCodigo}
                    onChange={e => setNovoCodigo(e.target.value)}
                    placeholder="Ex: SG-BC 0069/26"
                    autoFocus
                    style={{
                      fontSize: 10,
                      fontWeight: 800,
                      fontFamily: 'monospace',
                      background: C.bgPanel,
                      border: `1px solid ${C.amber}`,
                      color: C.ink,
                      padding: '2px 6px',
                      borderRadius: 4,
                      outline: 'none'
                    }}
                    onKeyDown={e => {
                      if (e.key === 'Enter') handleSalvarCodigo()
                      if (e.key === 'Escape') setEditandoCodigo(false)
                    }}
                  />
                  <button
                    onClick={handleSalvarCodigo}
                    disabled={salvando}
                    style={{ background: C.amber, color: '#0A0A0A', border: 'none', borderRadius: 3, padding: '2px 6px', cursor: 'pointer', fontWeight: 800, fontSize: 10 }}
                  >
                    <Check size={11} />
                  </button>
                  <button
                    onClick={() => setEditandoCodigo(false)}
                    style={{ background: 'transparent', color: C.inkSoft, border: `1px solid ${C.border}`, borderRadius: 3, padding: '2px 4px', cursor: 'pointer' }}
                  >
                    <X size={11} />
                  </button>
                </div>
              ) : (
                <span
                  onClick={() => { setNovoCodigo(item.codigo || ''); setEditandoCodigo(true); }}
                  title="Clique para editar o código / identificador"
                  style={{
                    fontSize: 10,
                    fontWeight: 800,
                    fontFamily: 'monospace',
                    textTransform: 'uppercase',
                    letterSpacing: 1,
                    background: 'rgba(245, 158, 11, 0.15)',
                    color: C.amber,
                    border: '1px solid rgba(245, 158, 11, 0.3)',
                    padding: '3px 8px',
                    borderRadius: 4,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    whiteSpace: 'nowrap'
                  }}
                >
                  {item.codigo ? item.codigo : `OC-${item.id.slice(0, 6).toUpperCase()}`}
                  <Edit2 size={9} style={{ opacity: 0.7 }} />
                </span>
              )}

              <select
                value={item.status}
                onChange={e => handleAtualizarPropriedade('status', e.target.value, 'Etapa da Esteira')}
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  background: C.bgWhite,
                  color: C.ink,
                  border: `1px solid ${C.border}`,
                  borderRadius: 4,
                  padding: '4px 8px',
                  outline: 'none',
                  cursor: 'pointer',
                  whiteSpace: 'nowrap'
                }}
              >
                <option value="Solicitado">1. Solicitado</option>
                <option value="Em Cotação">2. Em Cotação</option>
                <option value="Aprovação">3. Aguardando Aprovação</option>
                <option value="Em Trânsito" disabled={estaEmEtapaPreAprovacao && !podeAprovarPedido}>
                  4. Em Trânsito {estaEmEtapaPreAprovacao && !podeAprovarPedido ? '🔒 (Victor Ajame)' : ''}
                </option>
                <option value="Entregue" disabled={estaEmEtapaPreAprovacao && !podeAprovarPedido}>
                  5. Entregue no Canteiro {estaEmEtapaPreAprovacao && !podeAprovarPedido ? '🔒 (Victor Ajame)' : ''}
                </option>
                <option value="Arquivado">6. Arquivado (Finalizado)</option>
              </select>
            </div>

            {/* Ações da direita: Exportar OC, Editar Ficha Completa, Fechar */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
              <button
                type="button"
                onClick={async () => {
                  setModalExportarOC(true)
                  // Registra automaticamente no histórico quem exportou/assinou digitalmente a OC pelo login
                  const numOC = item.codigo || ('OC-' + item.id.slice(0, 8).toUpperCase())
                  const emailOuCargo = colaboradorAtivo?.email || colaboradorAtivo?.cargo || 'Login autenticado'
                  await registrarMexida(
                    'assinatura_exportacao_oc',
                    `Emitiu e assinou digitalmente a Ordem de Compra (${numOC}) pelo login ${autorAtual} (${emailOuCargo})`
                  )
                }}
                style={{
                  border: `1px solid ${C.border}`,
                  background: 'rgba(255, 255, 255, 0.05)',
                  color: C.ink,
                  fontSize: 10.5,
                  fontWeight: 800,
                  padding: '4px 9px',
                  borderRadius: 4,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                  transition: 'all 0.15s ease'
                }}
                title="Visualizar e exportar Ordem de Compra oficial (PDF / WhatsApp)"
              >
                <Printer size={11} />
                <span>Exportar OC</span>
              </button>

              <button
                type="button"
                onClick={() => setModoEdicaoCompleta(!modoEdicaoCompleta)}
                style={{
                  border: `1px solid ${modoEdicaoCompleta ? C.amber : C.border}`,
                  background: modoEdicaoCompleta ? 'rgba(245, 158, 11, 0.15)' : 'rgba(255, 255, 255, 0.05)',
                  color: modoEdicaoCompleta ? C.amber : C.ink,
                  fontSize: 10.5,
                  fontWeight: 800,
                  padding: '4px 9px',
                  borderRadius: 4,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                  transition: 'all 0.15s ease'
                }}
                title="Editar todos os dados da ficha de uma só vez com auditoria"
              >
                <Edit2 size={11} />
                <span>{modoEdicaoCompleta ? 'Fechar Edição' : 'Editar Ficha Completa'}</span>
              </button>

              <button
                type="button"
                onClick={() => setFichaExpandida(prev => !prev)}
                style={{
                  border: `1px solid ${C.border}`,
                  background: fichaExpandida ? 'rgba(255, 255, 255, 0.05)' : 'rgba(245, 158, 11, 0.14)',
                  color: fichaExpandida ? C.inkSoft : C.amber,
                  fontSize: 10.5,
                  fontWeight: 800,
                  padding: '4px 9px',
                  borderRadius: 4,
                  cursor: 'pointer',
                  whiteSpace: 'nowrap'
                }}
                title={fichaExpandida ? 'Recolher ficha de dados para dar mais espaço às abas' : 'Expandir ficha de dados do pedido'}
              >
                {fichaExpandida ? '▴ Ocultar Ficha' : '▾ Ver Ficha'}
              </button>

              <button
                type="button"
                onClick={() => setModoLayout(prev => (prev === 'centralizado' ? 'lateral' : 'centralizado'))}
                style={{
                  border: `1px solid ${C.border}`,
                  background: 'rgba(255, 255, 255, 0.05)',
                  color: C.inkSoft,
                  fontSize: 10.5,
                  fontWeight: 800,
                  padding: '4px 9px',
                  borderRadius: 4,
                  cursor: 'pointer',
                  whiteSpace: 'nowrap'
                }}
                title="Alternar entre janela centralizada ampla e gaveta lateral"
              >
                {modoLayout === 'centralizado' ? '⇥ Lateral' : '⤢ Centralizar'}
              </button>

              <button
                onClick={onClose}
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: C.inkSoft,
                  cursor: 'pointer',
                  padding: 4,
                  borderRadius: 4,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center'
                }}
                title="Fechar janela (Esc)"
              >
                <X size={18} />
              </button>
            </div>
          </div>

          {/* LINHA 2: Título Editável */}
          <div>
            {editandoTitulo ? (
              <div style={{ display: 'flex', gap: 6, marginTop: 2 }}>
                <input
                  value={novoTitulo}
                  onChange={e => setNovoTitulo(e.target.value)}
                  autoFocus
                  style={{
                    flex: 1,
                    background: C.bgPanel,
                    border: `1px solid ${C.amber}`,
                    color: C.ink,
                    fontSize: 14,
                    fontWeight: 700,
                    padding: '4px 8px',
                    borderRadius: 4,
                    outline: 'none'
                  }}
                  onKeyDown={e => {
                    if (e.key === 'Enter') handleSalvarTitulo()
                    if (e.key === 'Escape') setEditandoTitulo(false)
                  }}
                />
                <button
                  onClick={handleSalvarTitulo}
                  disabled={salvando}
                  style={{ background: C.amber, color: '#0A0A0A', border: 'none', borderRadius: 4, padding: '4px 8px', cursor: 'pointer', fontWeight: 800 }}
                >
                  <Check size={14} />
                </button>
                <button
                  onClick={() => setEditandoTitulo(false)}
                  style={{ background: 'transparent', color: C.inkSoft, border: `1px solid ${C.border}`, borderRadius: 4, padding: '4px 8px', cursor: 'pointer' }}
                >
                  <X size={14} />
                </button>
              </div>
            ) : (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800, color: C.ink }}>
                  {item.titulo}
                </h3>
                <button
                  onClick={() => { setNovoTitulo(item.titulo); setEditandoTitulo(true); }}
                  title="Editar título do pedido"
                  style={{ background: 'none', border: 'none', color: C.inkSoft, cursor: 'pointer', padding: 2 }}
                >
                  <Edit2 size={13} />
                </button>
              </div>
            )}
          </div>

          {/* LINHA 3: Seletor Dedicado de Grupo / Esteira (Espaçoso, sem quebras indesejadas) */}
          {(() => {
            const tipoAtual = item.tipo_demanda || item.dados_contrato?.tipo_demanda || 'material'
            return (
              <div style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: 8,
                background: 'rgba(255, 255, 255, 0.02)',
                border: `1px solid ${C.border}`,
                borderRadius: 6,
                padding: '6px 10px'
              }}>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontSize: 10, fontWeight: 800, textTransform: 'uppercase', color: C.inkSoft, letterSpacing: '0.04em', whiteSpace: 'nowrap' }}>
                    Grupo / Esteira:
                  </span>
                  <div style={{ display: 'inline-flex', alignItems: 'center', background: C.bgPanel, border: `1px solid ${C.border}`, borderRadius: 5, padding: 2, gap: 2 }}>
                    <button
                      type="button"
                      onClick={() => handleMudarTipoDemanda('material')}
                      disabled={salvando}
                      style={{
                        border: 'none',
                        background: tipoAtual === 'material' ? C.amber : 'transparent',
                        color: tipoAtual === 'material' ? '#0A0A0A' : C.inkSoft,
                        padding: '4px 10px',
                        borderRadius: 3,
                        fontSize: 10.5,
                        fontWeight: 800,
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5,
                        whiteSpace: 'nowrap',
                        transition: 'all 0.15s ease'
                      }}
                      title="Mover este cartão para o grupo: Materiais & Insumos"
                    >
                      <span>📦</span>
                      <span>Material</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleMudarTipoDemanda('servico')}
                      disabled={salvando}
                      style={{
                        border: 'none',
                        background: tipoAtual === 'servico' ? C.amber : 'transparent',
                        color: tipoAtual === 'servico' ? '#0A0A0A' : C.inkSoft,
                        padding: '4px 10px',
                        borderRadius: 3,
                        fontSize: 10.5,
                        fontWeight: 800,
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5,
                        whiteSpace: 'nowrap',
                        transition: 'all 0.15s ease'
                      }}
                      title="Mover este cartão para o grupo: Contratação de Serviços"
                    >
                      <span>🛠️</span>
                      <span>Serviço</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleMudarTipoDemanda('locacao')}
                      disabled={salvando}
                      style={{
                        border: 'none',
                        background: tipoAtual === 'locacao' ? C.amber : 'transparent',
                        color: tipoAtual === 'locacao' ? '#0A0A0A' : C.inkSoft,
                        padding: '4px 10px',
                        borderRadius: 3,
                        fontSize: 10.5,
                        fontWeight: 800,
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5,
                        whiteSpace: 'nowrap',
                        transition: 'all 0.15s ease'
                      }}
                      title="Mover este cartão para o grupo: Locações de Equipamentos"
                    >
                      <span>🚜</span>
                      <span>Locação</span>
                    </button>
                  </div>
                </div>

                <div style={{ fontSize: 10, color: C.inkSoft, whiteSpace: 'nowrap' }}>
                  {tipoAtual === 'material' && '📦 Compras & Materiais Físicos'}
                  {tipoAtual === 'servico' && '🛠️ Contratos & Empreiteiros'}
                  {tipoAtual === 'locacao' && '🚜 Locação & Maquinários'}
                </div>
              </div>
            )
          })()}
        </div>

        {/* ─── 2. ABAS DE NAVEGAÇÃO DA GAVETA ─────────────────────────────────── */}
        <div style={{ display: 'flex', borderBottom: `1px solid ${C.border}`, background: C.bgCard, padding: '0 16px', overflowX: 'auto', flexShrink: 0, whiteSpace: 'nowrap' }}>
          {/* ABA DE CONTRATO & ACOMPANHAMENTO MENSAL */}
          <button
            onClick={() => setTabAtiva('contrato')}
            style={{
              padding: '10px 14px',
              fontSize: 12,
              fontWeight: tabAtiva === 'contrato' ? 800 : 600,
              color: tabAtiva === 'contrato' ? C.amber : C.inkSoft,
              borderBottom: `2px solid ${tabAtiva === 'contrato' ? C.amber : 'transparent'}`,
              background: isContratoInicial ? 'rgba(245, 158, 11, 0.05)' : 'none',
              borderTop: 'none',
              borderLeft: 'none',
              borderRight: 'none',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: 6
            }}
          >
            <Calendar size={13} color={tabAtiva === 'contrato' ? C.amber : undefined} />
            <span>Acompanhamento Mensal</span>
            <span style={{
              fontSize: 9.5,
              fontWeight: 900,
              padding: '1px 5px',
              borderRadius: 4,
              background: item?.contrato_encerrado ? 'rgba(100, 116, 139, 0.25)' : C.amber,
              color: item?.contrato_encerrado ? '#94A3B8' : '#0A0A0A'
            }}>
              {item?.contrato_encerrado ? 'Encerrado' : 'Mensal'}
            </span>
          </button>

          <button
            onClick={() => setTabAtiva('checklist')}
            style={{
              padding: '10px 14px',
              fontSize: 12,
              fontWeight: tabAtiva === 'checklist' ? 800 : 600,
              color: tabAtiva === 'checklist' ? C.amber : C.inkSoft,
              borderBottom: `2px solid ${tabAtiva === 'checklist' ? C.amber : 'transparent'}`,
              background: 'none',
              borderTop: 'none',
              borderLeft: 'none',
              borderRight: 'none',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: 6
            }}
          >
            <CheckSquare size={13} />
            Checklist ({itensConcluidos}/{totalItens})
          </button>

          <button
            onClick={() => setTabAtiva('dgenny')}
            style={{
              padding: '10px 14px',
              fontSize: 12,
              fontWeight: tabAtiva === 'dgenny' ? 800 : 600,
              color: tabAtiva === 'dgenny' ? C.amber : C.inkSoft,
              borderBottom: `2px solid ${tabAtiva === 'dgenny' ? C.amber : 'transparent'}`,
              background: 'none',
              borderTop: 'none',
              borderLeft: 'none',
              borderRight: 'none',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: 6
            }}
          >
            <Bot size={13} />
            Cotação IA (WhatsApp)
          </button>

          <button
            onClick={() => setTabAtiva('anexos')}
            style={{
              padding: '10px 14px',
              fontSize: 12,
              fontWeight: tabAtiva === 'anexos' ? 800 : 600,
              color: tabAtiva === 'anexos' ? C.amber : C.inkSoft,
              borderBottom: `2px solid ${tabAtiva === 'anexos' ? C.amber : 'transparent'}`,
              background: 'none',
              borderTop: 'none',
              borderLeft: 'none',
              borderRight: 'none',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: 6
            }}
          >
            <Paperclip size={13} />
            Anexos ({anexosList.length})
          </button>

          <button
            onClick={() => setTabAtiva('chat')}
            style={{
              padding: '10px 14px',
              fontSize: 12,
              fontWeight: tabAtiva === 'chat' ? 800 : 600,
              color: tabAtiva === 'chat' ? C.amber : C.inkSoft,
              borderBottom: `2px solid ${tabAtiva === 'chat' ? C.amber : 'transparent'}`,
              background: 'none',
              borderTop: 'none',
              borderLeft: 'none',
              borderRight: 'none',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: 6
            }}
          >
            <MessageSquare size={13} />
            Chat do Card ({chatList.length})
          </button>

          <button
            onClick={() => setTabAtiva('historico')}
            style={{
              padding: '10px 14px',
              fontSize: 12,
              fontWeight: tabAtiva === 'historico' ? 800 : 600,
              color: tabAtiva === 'historico' ? C.amber : C.inkSoft,
              borderBottom: `2px solid ${tabAtiva === 'historico' ? C.amber : 'transparent'}`,
              background: 'none',
              borderTop: 'none',
              borderLeft: 'none',
              borderRight: 'none',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: 6
            }}
          >
            <History size={13} />
            Histórico ({historicoList.length})
          </button>
        </div>

        {/* ─── 3. CORPO ROLÁVEL UNIFICADO (FICHA RETRÁTIL + CONTEÚDO DA ABA) ──── */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '14px 20px', display: 'flex', flexDirection: 'column', gap: 14 }}>
          {/* Bloco Retrátil da Ficha Técnica & Alertas */}
          <div style={{ background: C.bgCard, border: `1px solid ${C.border}`, borderRadius: 8, overflow: 'hidden', flexShrink: 0 }}>
            <div
              onClick={() => setFichaExpandida(prev => !prev)}
              style={{
                padding: '8px 14px',
                background: 'rgba(255, 255, 255, 0.02)',
                borderBottom: (fichaExpandida || modoEdicaoCompleta) ? `1px solid ${C.border}` : 'none',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: 8,
                cursor: 'pointer'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', fontSize: 11 }}>
                <span style={{ fontWeight: 800, color: C.amber, textTransform: 'uppercase', fontSize: 10, letterSpacing: '0.04em' }}>
                  📋 Ficha do Pedido
                </span>
                <span style={{ color: C.inkSoft }}>
                  Obra: <strong style={{ color: C.ink }}>{item.obra_nome_manual || obras.find(o => o.id === item.obra_id)?.nome || 'Sem obra'}</strong>
                </span>
                <span style={{ color: C.inkSoft }}>
                  · Fornecedor: <strong style={{ color: C.ink }}>{item.fornecedor || 'A definir'}</strong>
                </span>
                <span style={{ color: C.inkSoft }}>
                  · Valor: <strong style={{ color: '#10B981', fontFamily: 'monospace' }}>{valorCardEfetivo ? formatBRL(valorCardEfetivo) : 'Em cotação'}</strong>
                </span>
              </div>
              <span style={{ fontSize: 10.5, fontWeight: 800, color: C.amber }}>
                {(fichaExpandida || modoEdicaoCompleta) ? '▴ Recolher detalhes' : '▾ Expandir detalhes'}
              </span>
            </div>

            {(fichaExpandida || modoEdicaoCompleta) && (
              <div style={{ padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: 10 }}>

          {/* ─── PAINEL DE EDIÇÃO COMPLETA DA FICHA OU VISUALIZAÇÃO PADRÃO ──── */}
          {modoEdicaoCompleta ? (
            <div style={{
              background: 'rgba(245, 158, 11, 0.04)',
              border: `1.5px solid ${C.amber}`,
              borderRadius: 8,
              padding: 14,
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
              boxShadow: '0 4px 16px rgba(0,0,0,0.3)'
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: `1px solid ${C.border}`, paddingBottom: 6 }}>
                <span style={{ fontSize: 11, fontWeight: 900, color: C.amber, textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: 5 }}>
                  <ShieldCheck size={13} /> Edição Geral da Ficha (Auditoria Ativa)
                </span>
                <span style={{ fontSize: 10, color: C.inkSoft }}>
                  Responsável pela alteração: <strong style={{ color: C.ink }}>{autorAtual}</strong>
                </span>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, fontSize: 11 }}>
                {/* Título */}
                <div style={{ gridColumn: '1 / -1' }}>
                  <label style={{ fontSize: 9.5, fontWeight: 700, color: C.inkSoft, textTransform: 'uppercase', display: 'block', marginBottom: 2 }}>Título / Material Solicitado</label>
                  <input
                    value={formEdicao.titulo}
                    onChange={e => setFormEdicao(prev => ({ ...prev, titulo: e.target.value }))}
                    style={{ width: '100%', background: C.bgPanel, border: `1px solid ${C.border}`, color: C.ink, fontSize: 12, fontWeight: 700, padding: '6px 8px', borderRadius: 4, outline: 'none' }}
                  />
                </div>

                {/* Código */}
                <div>
                  <label style={{ fontSize: 9.5, fontWeight: 700, color: C.inkSoft, textTransform: 'uppercase', display: 'block', marginBottom: 2 }}>Código / Identificador do Cartão</label>
                  <input
                    value={formEdicao.codigo}
                    onChange={e => setFormEdicao(prev => ({ ...prev, codigo: e.target.value }))}
                    placeholder="Ex: SG-BC 0069/26"
                    style={{ width: '100%', background: C.bgPanel, border: `1px solid ${C.border}`, color: C.ink, fontSize: 11.5, fontFamily: 'monospace', padding: '6px 8px', borderRadius: 4, outline: 'none' }}
                  />
                </div>

                {/* Status da Esteira */}
                <div>
                  <label style={{ fontSize: 9.5, fontWeight: 700, color: C.inkSoft, textTransform: 'uppercase', display: 'block', marginBottom: 2 }}>Etapa da Esteira</label>
                  <select
                    value={formEdicao.status}
                    onChange={e => setFormEdicao(prev => ({ ...prev, status: e.target.value as any }))}
                    style={{ width: '100%', background: C.bgPanel, border: `1px solid ${C.border}`, color: C.ink, fontSize: 11.5, padding: '6px 8px', borderRadius: 4, outline: 'none' }}
                  >
                    <option value="Solicitado">1. Solicitado</option>
                    <option value="Em Cotação">2. Em Cotação</option>
                    <option value="Aprovação">3. Aguardando Aprovação</option>
                    <option value="Em Trânsito" disabled={estaEmEtapaPreAprovacao && !podeAprovarPedido}>
                      4. Em Trânsito {estaEmEtapaPreAprovacao && !podeAprovarPedido ? '🔒 (Victor Ajame)' : ''}
                    </option>
                    <option value="Entregue" disabled={estaEmEtapaPreAprovacao && !podeAprovarPedido}>
                      5. Entregue no Canteiro {estaEmEtapaPreAprovacao && !podeAprovarPedido ? '🔒 (Victor Ajame)' : ''}
                    </option>
                  <option value="Arquivado">6. Arquivado (Finalizado)</option>
                  </select>
                </div>

                {/* Grupo / Esteira */}
                <div>
                  <label style={{ fontSize: 9.5, fontWeight: 700, color: C.inkSoft, textTransform: 'uppercase', display: 'block', marginBottom: 2 }}>Grupo / Esteira</label>
                  <select
                    value={formEdicao.tipo_demanda || 'material'}
                    onChange={e => setFormEdicao(prev => ({ ...prev, tipo_demanda: e.target.value as any }))}
                    style={{ width: '100%', background: C.bgPanel, border: `1px solid ${C.border}`, color: C.ink, fontSize: 11.5, padding: '6px 8px', borderRadius: 4, outline: 'none' }}
                  >
                    <option value="material">📦 Materiais & Insumos</option>
                    <option value="servico">🛠️ Contratação de Serviços</option>
                    <option value="locacao">🚜 Locações de Equipamentos</option>
                  </select>
                </div>

                {/* Solicitante */}
                <div>
                  <label style={{ fontSize: 9.5, fontWeight: 700, color: C.inkSoft, textTransform: 'uppercase', display: 'block', marginBottom: 2 }}>Solicitante</label>
                  <input
                    value={formEdicao.solicitante}
                    onChange={e => setFormEdicao(prev => ({ ...prev, solicitante: e.target.value }))}
                    placeholder="Nome de quem solicitou"
                    style={{ width: '100%', background: C.bgPanel, border: `1px solid ${C.border}`, color: C.ink, fontSize: 11.5, padding: '6px 8px', borderRadius: 4, outline: 'none' }}
                  />
                </div>

                {/* Prioridade */}
                <div>
                  <label style={{ fontSize: 9.5, fontWeight: 700, color: C.inkSoft, textTransform: 'uppercase', display: 'block', marginBottom: 2 }}>Prioridade</label>
                  <select
                    value={formEdicao.prioridade}
                    onChange={e => setFormEdicao(prev => ({ ...prev, prioridade: e.target.value as any }))}
                    style={{ width: '100%', background: C.bgPanel, border: `1px solid ${C.border}`, color: C.ink, fontSize: 11.5, padding: '6px 8px', borderRadius: 4, outline: 'none' }}
                  >
                    <option value="baixa">Baixa</option>
                    <option value="media">Média</option>
                    <option value="alta">Alta</option>
                    <option value="urgente">⚡ Urgente</option>
                  </select>
                </div>

                {/* Responsável Atual (Engenheiro) */}
                <div>
                  <label style={{ fontSize: 9.5, fontWeight: 700, color: C.inkSoft, textTransform: 'uppercase', display: 'block', marginBottom: 2 }}>Responsável Atual (Engenheiro)</label>
                  <select
                    value={formEdicao.responsavel_id}
                    onChange={e => {
                      const val = e.target.value
                      const match = colaboradores.find(c => c.id === val)
                      setFormEdicao(prev => ({
                        ...prev,
                        responsavel_id: val,
                        responsavel_nome: match ? match.nome : ''
                      }))
                    }}
                    style={{ width: '100%', background: C.bgPanel, border: `1px solid ${C.border}`, color: C.ink, fontSize: 11.5, padding: '6px 8px', borderRadius: 4, outline: 'none' }}
                  >
                    <option value="">Não atribuído</option>
                    {colaboradores.map(c => (
                      <option key={c.id} value={c.id}>{c.nome} ({c.cargo})</option>
                    ))}
                  </select>
                </div>

                {/* Próximo Responsável */}
                <div>
                  <label style={{ fontSize: 9.5, fontWeight: 700, color: '#3B82F6', textTransform: 'uppercase', display: 'block', marginBottom: 2 }}>Próximo Responsável (Próximo Passo)</label>
                  <select
                    value={formEdicao.proximo_responsavel_id}
                    onChange={e => {
                      const val = e.target.value
                      const match = colaboradores.find(c => c.id === val)
                      setFormEdicao(prev => ({
                        ...prev,
                        proximo_responsavel_id: val,
                        proximo_responsavel_nome: match ? match.nome : ''
                      }))
                    }}
                    style={{ width: '100%', background: C.bgPanel, border: '1px solid rgba(59, 130, 246, 0.4)', color: C.ink, fontSize: 11.5, padding: '6px 8px', borderRadius: 4, outline: 'none' }}
                  >
                    <option value="">Nenhum definido</option>
                    {colaboradores.map(c => (
                      <option key={c.id} value={c.id}>{c.nome} ({c.cargo})</option>
                    ))}
                  </select>
                </div>

                {/* Obra / Destino */}
                <div style={{ gridColumn: '1 / -1' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 2 }}>
                    <label style={{ fontSize: 9.5, fontWeight: 700, color: C.inkSoft, textTransform: 'uppercase' }}>Obra / Destino</label>
                    <button
                      type="button"
                      onClick={() => setFormEdicao(prev => ({ ...prev, usar_obra_manual: !prev.usar_obra_manual }))}
                      style={{ border: 'none', background: 'transparent', color: C.amber, fontSize: 9.5, cursor: 'pointer', textDecoration: 'underline' }}
                    >
                      {formEdicao.usar_obra_manual ? 'Escolher da lista de obras' : 'Digitar destino manual (Outros)'}
                    </button>
                  </div>
                  {formEdicao.usar_obra_manual ? (
                    <input
                      value={formEdicao.obra_nome_manual}
                      onChange={e => setFormEdicao(prev => ({ ...prev, obra_nome_manual: e.target.value }))}
                      placeholder="Nome do local / obra personalizada (Ex: Galpão Anexo)"
                      style={{ width: '100%', background: C.bgPanel, border: `1px solid ${C.border}`, color: C.ink, fontSize: 11.5, padding: '6px 8px', borderRadius: 4, outline: 'none' }}
                    />
                  ) : (
                    <select
                      value={formEdicao.obra_id}
                      onChange={e => setFormEdicao(prev => ({ ...prev, obra_id: e.target.value }))}
                      style={{ width: '100%', background: C.bgPanel, border: `1px solid ${C.border}`, color: C.ink, fontSize: 11.5, padding: '6px 8px', borderRadius: 4, outline: 'none' }}
                    >
                      <option value="">🏢 Geral / Sede</option>
                      {obras.map(o => (
                        <option key={o.id} value={o.id}>{o.nome}</option>
                      ))}
                    </select>
                  )}
                </div>

                {/* Fornecedor */}
                <div>
                  <label style={{ fontSize: 9.5, fontWeight: 700, color: C.inkSoft, textTransform: 'uppercase', display: 'block', marginBottom: 2 }}>Fornecedor</label>
                  <input
                    value={formEdicao.fornecedor}
                    onChange={e => setFormEdicao(prev => ({ ...prev, fornecedor: e.target.value }))}
                    list="fornecedores-drawer-list"
                    placeholder="Nome do fornecedor"
                    style={{ width: '100%', background: C.bgPanel, border: `1px solid ${C.border}`, color: C.ink, fontSize: 11.5, padding: '6px 8px', borderRadius: 4, outline: 'none' }}
                  />
                  <datalist id="fornecedores-drawer-list">
                    {fornecedores.filter(f => !isFornecedorBloqueado(f)).map(f => (
                      <option key={f.id} value={f.nome_fantasia || f.razao_social} />
                    ))}
                  </datalist>
                </div>

                {/* Vendedor da Tratativa */}
                <div>
                  <label style={{ fontSize: 9.5, fontWeight: 700, color: C.inkSoft, textTransform: 'uppercase', display: 'block', marginBottom: 2 }}>Vendedor (Tratativa)</label>
                  <input
                    value={formEdicao.vendedor_nome}
                    onChange={e => setFormEdicao(prev => ({ ...prev, vendedor_nome: e.target.value }))}
                    placeholder="Nome do vendedor"
                    style={{ width: '100%', background: C.bgPanel, border: `1px solid ${C.border}`, color: C.ink, fontSize: 11.5, padding: '6px 8px', borderRadius: 4, outline: 'none' }}
                  />
                </div>

                {/* Telefone do Vendedor */}
                <div>
                  <label style={{ fontSize: 9.5, fontWeight: 700, color: C.inkSoft, textTransform: 'uppercase', display: 'block', marginBottom: 2 }}>Tel / WhatsApp Vendedor</label>
                  <input
                    value={formEdicao.vendedor_telefone}
                    onChange={e => setFormEdicao(prev => ({ ...prev, vendedor_telefone: e.target.value }))}
                    placeholder="(81) 99999-9999"
                    style={{ width: '100%', background: C.bgPanel, border: `1px solid ${C.border}`, color: C.ink, fontSize: 11.5, padding: '6px 8px', borderRadius: 4, outline: 'none' }}
                  />
                </div>

                {/* Valor Total */}
                <div>
                  <label style={{ fontSize: 9.5, fontWeight: 700, color: C.inkSoft, textTransform: 'uppercase', display: 'block', marginBottom: 2 }}>Valor Total (R$)</label>
                  <input
                    value={formEdicao.valor}
                    onChange={e => setFormEdicao(prev => ({ ...prev, valor: e.target.value }))}
                    placeholder="0,00"
                    style={{ width: '100%', background: C.bgPanel, border: `1px solid ${C.border}`, color: '#10B981', fontWeight: 800, fontFamily: 'monospace', fontSize: 12, padding: '6px 8px', borderRadius: 4, outline: 'none' }}
                  />
                </div>

                {/* Quantidade e Unidade */}
                <div>
                  <label style={{ fontSize: 9.5, fontWeight: 700, color: C.inkSoft, textTransform: 'uppercase', display: 'block', marginBottom: 2 }}>Quantidade Geral</label>
                  <input
                    value={formEdicao.quantidade}
                    onChange={e => setFormEdicao(prev => ({ ...prev, quantidade: e.target.value }))}
                    placeholder="Ex: 50"
                    style={{ width: '100%', background: C.bgPanel, border: `1px solid ${C.border}`, color: C.ink, fontSize: 11.5, padding: '6px 8px', borderRadius: 4, outline: 'none' }}
                  />
                </div>

                <div>
                  <label style={{ fontSize: 9.5, fontWeight: 700, color: C.inkSoft, textTransform: 'uppercase', display: 'block', marginBottom: 2 }}>Unidade de Medida</label>
                  <select
                    value={formEdicao.unidade}
                    onChange={e => setFormEdicao(prev => ({ ...prev, unidade: e.target.value }))}
                    style={{ width: '100%', background: C.bgPanel, border: `1px solid ${C.border}`, color: C.ink, fontSize: 11.5, padding: '6px 8px', borderRadius: 4, outline: 'none' }}
                  >
                    <option value="un">un (Unidade)</option>
                    <option value="saco">saco (Sacos)</option>
                    <option value="barra">barra (Barras)</option>
                    <option value="m">m (Metros)</option>
                    <option value="m²">m² (Metro Quad.)</option>
                    <option value="m³">m³ (Metro Cúb.)</option>
                    <option value="kg">kg (Quilograma)</option>
                    <option value="litro">litro (Litros)</option>
                    <option value="caixa">caixa (Caixas)</option>
                    <option value="rolo">rolo (Rolos)</option>
                    <option value="peça">peça (Peças)</option>
                  </select>
                </div>

                {/* Previsão de Entrega */}
                <div>
                  <label style={{ fontSize: 9.5, fontWeight: 700, color: C.inkSoft, textTransform: 'uppercase', display: 'block', marginBottom: 2 }}>Previsão de Entrega</label>
                  <DateInput
                    value={formEdicao.data_previsao_entrega}
                    onChange={val => setFormEdicao(prev => ({ ...prev, data_previsao_entrega: val }))}
                    style={{ width: '100%', background: C.bgPanel, border: `1px solid ${C.border}`, color: C.ink, fontSize: 11, padding: '6px 8px', borderRadius: 4, outline: 'none' }}
                  />
                </div>

                {/* Vencimento Financeiro */}
                <div>
                  <label style={{ fontSize: 9.5, fontWeight: 700, color: C.inkSoft, textTransform: 'uppercase', display: 'block', marginBottom: 2 }}>Vencimento Financeiro</label>
                  <DateInput
                    value={formEdicao.data_vencimento}
                    onChange={val => setFormEdicao(prev => ({ ...prev, data_vencimento: val }))}
                    style={{ width: '100%', background: C.bgPanel, border: `1px solid ${C.border}`, color: C.ink, fontSize: 11, padding: '6px 8px', borderRadius: 4, outline: 'none' }}
                  />
                </div>

                {/* Condição de Pagamento / Compra */}
                <div style={{ gridColumn: '1 / -1' }}>
                  <label style={{ fontSize: 9.5, fontWeight: 800, color: C.amber, textTransform: 'uppercase', display: 'block', marginBottom: 2 }}>
                    💳 Condição de Pagamento / Prazo Acordado (Sai na OC)
                  </label>
                  <input
                    value={formEdicao.condicao_pagamento}
                    onChange={e => setFormEdicao(prev => ({ ...prev, condicao_pagamento: e.target.value }))}
                    placeholder="Ex: 28 dias, 50% sinal + 50% na entrega, 30/60/90 dias, À vista..."
                    style={{ width: '100%', background: C.bgPanel, border: `1px solid ${C.amber}66`, color: C.ink, fontSize: 11.5, fontWeight: 700, padding: '6px 8px', borderRadius: 4, outline: 'none' }}
                  />
                </div>

                {/* Forma de Pagamento & Frete */}
                <div>
                  <label style={{ fontSize: 9.5, fontWeight: 700, color: C.inkSoft, textTransform: 'uppercase', display: 'block', marginBottom: 2 }}>Forma de Pagamento</label>
                  <select
                    value={formEdicao.forma_pagamento}
                    onChange={e => setFormEdicao(prev => ({ ...prev, forma_pagamento: e.target.value }))}
                    style={{ width: '100%', background: C.bgPanel, border: `1px solid ${C.border}`, color: C.ink, fontSize: 11.5, padding: '6px 8px', borderRadius: 4, outline: 'none' }}
                  >
                    <option value="">A definir</option>
                    <option value="Boleto Faturado">Boleto Faturado</option>
                    <option value="PIX">PIX</option>
                    <option value="Transferência / TED">Transferência / TED</option>
                    <option value="Cartão Corporativo">Cartão Corporativo</option>
                    <option value="Dinheiro / Espécie">Dinheiro / Espécie</option>
                    <option value="Depósito Bancário">Depósito Bancário</option>
                  </select>
                </div>

                <div>
                  <label style={{ fontSize: 9.5, fontWeight: 700, color: C.inkSoft, textTransform: 'uppercase', display: 'block', marginBottom: 2 }}>Modalidade de Frete</label>
                  <select
                    value={formEdicao.tipo_frete}
                    onChange={e => setFormEdicao(prev => ({ ...prev, tipo_frete: e.target.value }))}
                    style={{ width: '100%', background: C.bgPanel, border: `1px solid ${C.border}`, color: C.ink, fontSize: 11.5, padding: '6px 8px', borderRadius: 4, outline: 'none' }}
                  >
                    <option value="">A combinar</option>
                    <option value="CIF (Entrega na Obra pelo Fornecedor)">CIF (Entrega na Obra pelo Fornecedor)</option>
                    <option value="FOB (Retira / Frete por conta da Obra)">FOB (Retira / Frete por conta da Obra)</option>
                    <option value="Incluso no Valor">Incluso no Valor</option>
                    <option value="Sem Frete">Sem Frete</option>
                  </select>
                </div>

                {/* Observações / Condições Especiais para a OC */}
                <div style={{ gridColumn: '1 / -1' }}>
                  <label style={{ fontSize: 9.5, fontWeight: 700, color: C.inkSoft, textTransform: 'uppercase', display: 'block', marginBottom: 2 }}>
                    Observações / Condições Comerciais Específicas (Impresso na OC)
                  </label>
                  <input
                    value={formEdicao.observacoes_oc}
                    onChange={e => setFormEdicao(prev => ({ ...prev, observacoes_oc: e.target.value }))}
                    placeholder="Ex: Entregar aos cuidados do Eng. Felipe; Faturar para CNPJ da Matriz; Desconto de 5% negociado..."
                    style={{ width: '100%', background: C.bgPanel, border: `1px solid ${C.border}`, color: C.ink, fontSize: 11.5, padding: '6px 8px', borderRadius: 4, outline: 'none' }}
                  />
                </div>
              </div>

              {/* Botões do Formulário Completo */}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, paddingTop: 6, borderTop: `1px solid ${C.border}` }}>
                <button
                  type="button"
                  onClick={() => setModoEdicaoCompleta(false)}
                  style={{ border: `1px solid ${C.border}`, background: 'transparent', color: C.inkSoft, padding: '6px 12px', borderRadius: 4, fontSize: 11, cursor: 'pointer' }}
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={salvando}
                  onClick={handleSalvarEdicaoCompleta}
                  style={{ border: 'none', background: C.amber, color: '#0A0A0A', padding: '6px 16px', borderRadius: 4, fontSize: 11, fontWeight: 900, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 5 }}
                >
                  <Check size={12} />
                  {salvando ? 'Salvando Auditoria...' : 'Salvar Alterações da Ficha'}
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* ─── BARRA DE TRANSFERÊNCIA DE RESPONSÁVEL (ENGENHEIRO) ──────────── */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  background: C.bgPanel,
                  border: `1px solid ${C.border}`,
                  borderRadius: 6,
                  padding: '8px 12px',
                  gap: 12
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <div
                    style={{
                      width: 28,
                      height: 28,
                      borderRadius: 14,
                      background: item.responsavel_nome ? C.amber : 'rgba(156, 163, 175, 0.2)',
                      color: item.responsavel_nome ? '#0A0A0A' : C.inkSoft,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontWeight: 900,
                      fontSize: 11
                    }}
                  >
                    {item.responsavel_nome ? item.responsavel_nome.charAt(0).toUpperCase() : <User size={13} />}
                  </div>
                  <div>
                    <span style={{ fontSize: 9.5, color: C.inkSoft, textTransform: 'uppercase', fontWeight: 700, display: 'block' }}>
                      Responsável pela Demanda (Engenheiro)
                    </span>
                    <strong style={{ fontSize: 12, color: C.ink }}>
                      {item.responsavel_nome || 'Nenhum responsável atribuído'}
                    </strong>
                  </div>
                </div>

                {/* Dropdown de Transferência */}
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Share2 size={12} color={C.amber} />
                  <select
                    aria-label="Transferir responsável"
                    id="drawer-select-responsavel"
                    value={item.responsavel_id || ''}
                    onChange={e => handleTransferirResponsavel(e.target.value)}
                    disabled={salvando}
                    style={{
                      background: C.bgWhite,
                      color: C.ink,
                      border: `1px solid ${C.border}`,
                      borderRadius: 4,
                      padding: '4px 8px',
                      fontSize: 11,
                      outline: 'none',
                      cursor: 'pointer',
                      maxWidth: 180
                    }}
                  >
                    <option value="">Transferir para...</option>
                    {colaboradores.map(c => (
                      <option key={c.id} value={c.id}>
                        {c.nome} ({c.cargo})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* ─── BARRA DO PRÓXIMO RESPONSÁVEL (QUEM EXECUTARÁ O PRÓXIMO PASSO) ── */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  background: 'rgba(59, 130, 246, 0.05)',
                  border: '1px solid rgba(59, 130, 246, 0.25)',
                  borderRadius: 6,
                  padding: '8px 12px',
                  gap: 12
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <div
                    style={{
                      width: 28,
                      height: 28,
                      borderRadius: 14,
                      background: item.proximo_responsavel_nome ? '#3B82F6' : 'rgba(59, 130, 246, 0.2)',
                      color: item.proximo_responsavel_nome ? '#FFFFFF' : '#3B82F6',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontWeight: 900,
                      fontSize: 11
                    }}
                  >
                    {item.proximo_responsavel_nome ? item.proximo_responsavel_nome.charAt(0).toUpperCase() : '➡️'}
                  </div>
                  <div>
                    <span style={{ fontSize: 9.5, color: '#3B82F6', textTransform: 'uppercase', fontWeight: 800, display: 'block' }}>
                      Próximo Responsável (Próximo Passo)
                    </span>
                    <strong style={{ fontSize: 12, color: C.ink }}>
                      {item.proximo_responsavel_nome || 'Nenhum definido'}
                    </strong>
                  </div>
                </div>

                {/* Dropdown de Próximo Responsável */}
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <select
                    aria-label="Definir próximo responsável"
                    value={item.proximo_responsavel_id || ''}
                    onChange={e => handleTransferirProximoResponsavel(e.target.value)}
                    disabled={salvando}
                    style={{
                      background: C.bgWhite,
                      color: C.ink,
                      border: '1px solid rgba(59, 130, 246, 0.4)',
                      borderRadius: 4,
                      padding: '4px 8px',
                      fontSize: 11,
                      outline: 'none',
                      cursor: 'pointer',
                      maxWidth: 180
                    }}
                  >
                    <option value="">Definir próximo...</option>
                    {colaboradores.map(c => (
                      <option key={c.id} value={c.id}>
                        {c.nome} ({c.cargo})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* ─── GRID DE PROPRIEDADES RÁPIDAS (TOTALMENTE EDITÁVEL) ─────────────── */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: 8, fontSize: 11 }}>
                {/* 1. Obra ou Obra Manual */}
                <div style={{ background: C.bgPanel, border: `1px solid ${C.border}`, borderRadius: 4, padding: '6px 8px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 2 }}>
                    <span style={{ fontSize: 9, color: C.inkSoft, textTransform: 'uppercase', fontWeight: 700 }}>Obra / Destino</span>
                    <button
                      type="button"
                      onClick={() => setEditandoObraManual(!editandoObraManual)}
                      title="Alternar entre obra cadastrada ou manual"
                      style={{ border: 'none', background: 'transparent', color: C.inkSoft, cursor: 'pointer', padding: 0 }}
                    >
                      <Edit2 size={9} />
                    </button>
                  </div>
                  {editandoObraManual ? (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 3 }}>
                      <input
                        value={novaObraManual}
                        onChange={e => setNovaObraManual(e.target.value)}
                        placeholder="Nome manual..."
                        style={{ width: '100%', background: C.bgWhite, border: `1px solid ${C.amber}`, color: C.ink, fontSize: 10.5, padding: '2px 4px', borderRadius: 3 }}
                        onKeyDown={e => {
                          if (e.key === 'Enter') handleSalvarObraManual(novaObraManual)
                          if (e.key === 'Escape') setEditandoObraManual(false)
                        }}
                      />
                      <button onClick={() => handleSalvarObraManual(novaObraManual)} style={{ background: C.amber, border: 'none', borderRadius: 3, padding: '2px 4px', cursor: 'pointer' }}>
                        <Check size={10} color="#000" />
                      </button>
                      <button onClick={() => setEditandoObraManual(false)} style={{ background: 'transparent', border: `1px solid ${C.border}`, color: C.inkSoft, borderRadius: 3, padding: '2px 4px', cursor: 'pointer' }}>
                        <X size={10} />
                      </button>
                    </div>
                  ) : item.obra_nome_manual ? (
                    <div
                      onClick={() => { setNovaObraManual(item.obra_nome_manual || ''); setEditandoObraManual(true); }}
                      style={{ color: C.amber, fontSize: 11, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', cursor: 'pointer' }}
                      title="Clique para editar obra manual"
                    >
                      📍 {item.obra_nome_manual}
                    </div>
                  ) : (
                    <select
                      value={item.obra_id || ''}
                      onChange={e => {
                        if (e.target.value === '__manual__') {
                          setNovaObraManual('')
                          setEditandoObraManual(true)
                        } else {
                          handleAtualizarPropriedade('obra_id', e.target.value || null, 'Obra')
                        }
                      }}
                      style={{ width: '100%', background: 'transparent', border: 'none', color: C.ink, fontSize: 11, fontWeight: 600, outline: 'none', cursor: 'pointer', padding: 0 }}
                    >
                      <option value="">🏢 Sem Obra</option>
                      {obras.map(o => <option key={o.id} value={o.id}>{o.nome}</option>)}
                      <option value="__manual__">📍 Outros (Digitar manual...)</option>
                    </select>
                  )}
                </div>

                {/* 2. Solicitante */}
                <div style={{ background: C.bgPanel, border: `1px solid ${C.border}`, borderRadius: 4, padding: '6px 8px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 2 }}>
                    <span style={{ fontSize: 9, color: C.inkSoft, textTransform: 'uppercase', fontWeight: 700 }}>Solicitante</span>
                    <button
                      type="button"
                      onClick={() => { setNovoSolicitante(item.solicitante || ''); setEditandoSolicitante(!editandoSolicitante); }}
                      title="Editar solicitante do pedido"
                      style={{ border: 'none', background: 'transparent', color: C.inkSoft, cursor: 'pointer', padding: 0 }}
                    >
                      <Edit2 size={9} />
                    </button>
                  </div>
                  {editandoSolicitante ? (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 3 }}>
                      <input
                        value={novoSolicitante}
                        onChange={e => setNovoSolicitante(e.target.value)}
                        placeholder="Nome do solicitante"
                        autoFocus
                        style={{ width: '100%', background: C.bgWhite, border: `1px solid ${C.amber}`, color: C.ink, fontSize: 10.5, padding: '2px 4px', borderRadius: 3 }}
                        onKeyDown={e => {
                          if (e.key === 'Enter') handleSalvarSolicitante(novoSolicitante)
                          if (e.key === 'Escape') setEditandoSolicitante(false)
                        }}
                      />
                      <button onClick={() => handleSalvarSolicitante(novoSolicitante)} style={{ background: C.amber, border: 'none', borderRadius: 3, padding: '2px 4px', cursor: 'pointer' }}>
                        <Check size={10} color="#000" />
                      </button>
                      <button onClick={() => setEditandoSolicitante(false)} style={{ background: 'transparent', border: `1px solid ${C.border}`, color: C.inkSoft, borderRadius: 3, padding: '2px 4px', cursor: 'pointer' }}>
                        <X size={10} />
                      </button>
                    </div>
                  ) : (
                    <div
                      onClick={() => { setNovoSolicitante(item.solicitante || ''); setEditandoSolicitante(true); }}
                      style={{ color: C.ink, fontSize: 11, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', cursor: 'pointer' }}
                      title="Clique para editar solicitante"
                    >
                      👤 {item.solicitante || 'Clique p/ definir'}
                    </div>
                  )}
                </div>

                {/* 3. Fornecedor */}
                <div style={{ background: C.bgPanel, border: `1px solid ${C.border}`, borderRadius: 4, padding: '6px 8px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 2 }}>
                    <span style={{ fontSize: 9, color: C.inkSoft, textTransform: 'uppercase', fontWeight: 700 }}>Fornecedor</span>
                    <button
                      type="button"
                      onClick={() => { setNovoFornecedor(item.fornecedor || ''); setEditandoFornecedor(!editandoFornecedor); }}
                      title="Editar fornecedor"
                      style={{ border: 'none', background: 'transparent', color: C.inkSoft, cursor: 'pointer', padding: 0 }}
                    >
                      <Edit2 size={9} />
                    </button>
                  </div>
                  {editandoFornecedor ? (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 3 }}>
                      <input
                        value={novoFornecedor}
                        onChange={e => setNovoFornecedor(e.target.value)}
                        placeholder="Nome fornecedor..."
                        list="fornecedores-quick-list"
                        autoFocus
                        style={{ width: '100%', background: C.bgWhite, border: `1px solid ${C.amber}`, color: C.ink, fontSize: 10.5, padding: '2px 4px', borderRadius: 3 }}
                        onKeyDown={e => {
                          if (e.key === 'Enter') handleSalvarFornecedor(novoFornecedor)
                          if (e.key === 'Escape') setEditandoFornecedor(false)
                        }}
                      />
                      <datalist id="fornecedores-quick-list">
                        {fornecedores.map(f => (
                          <option key={f.id} value={f.nome_fantasia || f.razao_social} />
                        ))}
                      </datalist>
                      <button onClick={() => handleSalvarFornecedor(novoFornecedor)} style={{ background: C.amber, border: 'none', borderRadius: 3, padding: '2px 4px', cursor: 'pointer' }}>
                        <Check size={10} color="#000" />
                      </button>
                      <button onClick={() => setEditandoFornecedor(false)} style={{ background: 'transparent', border: `1px solid ${C.border}`, color: C.inkSoft, borderRadius: 3, padding: '2px 4px', cursor: 'pointer' }}>
                        <X size={10} />
                      </button>
                    </div>
                  ) : (
                    <div
                      onClick={() => { setNovoFornecedor(item.fornecedor || ''); setEditandoFornecedor(true); }}
                      style={{ color: item.fornecedor ? C.ink : C.inkSoft, fontSize: 11, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', cursor: 'pointer' }}
                      title="Clique para editar fornecedor"
                    >
                      🏬 {item.fornecedor || 'Clique p/ definir'}
                    </div>
                  )}
                </div>

                {/* 4. Valor Total */}
                <div style={{ background: C.bgPanel, border: `1px solid ${C.border}`, borderRadius: 4, padding: '6px 8px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 2 }}>
                    <span style={{ fontSize: 9, color: C.inkSoft, textTransform: 'uppercase', fontWeight: 700 }}>Valor Total</span>
                    <button
                      type="button"
                      onClick={() => { setNovoValor(item.valor ? String(item.valor) : ''); setEditandoValor(!editandoValor); }}
                      title="Editar valor total"
                      style={{ border: 'none', background: 'transparent', color: C.inkSoft, cursor: 'pointer', padding: 0 }}
                    >
                      <Edit2 size={9} />
                    </button>
                  </div>
                  {editandoValor ? (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 3 }}>
                      <input
                        value={novoValor}
                        onChange={e => setNovoValor(e.target.value)}
                        placeholder="0,00"
                        autoFocus
                        style={{ width: '100%', background: C.bgWhite, border: `1px solid ${C.amber}`, color: '#10B981', fontFamily: 'monospace', fontWeight: 800, fontSize: 11, padding: '2px 4px', borderRadius: 3 }}
                        onKeyDown={e => {
                          if (e.key === 'Enter') handleSalvarValor(novoValor)
                          if (e.key === 'Escape') setEditandoValor(false)
                        }}
                      />
                      <button onClick={() => handleSalvarValor(novoValor)} style={{ background: C.amber, border: 'none', borderRadius: 3, padding: '2px 4px', cursor: 'pointer' }}>
                        <Check size={10} color="#000" />
                      </button>
                      <button onClick={() => setEditandoValor(false)} style={{ background: 'transparent', border: `1px solid ${C.border}`, color: C.inkSoft, borderRadius: 3, padding: '2px 4px', cursor: 'pointer' }}>
                        <X size={10} />
                      </button>
                    </div>
                  ) : (
                    <div
                      onClick={() => { setNovoValor(item.valor ? String(item.valor) : ''); setEditandoValor(true); }}
                      style={{ color: '#10B981', fontWeight: 800, fontFamily: 'monospace', fontSize: 11.5, cursor: 'pointer' }}
                      title="Clique para editar valor"
                    >
                      {item.valor ? `R$ ${item.valor.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}` : 'Clique p/ cotar'}
                    </div>
                  )}
                </div>

                {/* 5. Quantidade e Materiais do Pedido */}
                <div style={{ background: C.bgPanel, border: `1px solid ${C.border}`, borderRadius: 4, padding: '6px 8px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 2 }}>
                    <span style={{ fontSize: 9, color: C.inkSoft, textTransform: 'uppercase', fontWeight: 700 }}>
                      {itensChecklist.length > 0 ? 'Materiais no Pedido' : 'Quantidade Geral'}
                    </span>
                    {itensChecklist.length === 0 && (
                      <button
                        type="button"
                        onClick={() => { setNovaQtd(item.quantidade || ''); setNovaUnidade(item.unidade || 'un'); setEditandoQtd(!editandoQtd); }}
                        title="Editar quantidade e unidade avulsa"
                        style={{ border: 'none', background: 'transparent', color: C.inkSoft, cursor: 'pointer', padding: 0 }}
                      >
                        <Edit2 size={9} />
                      </button>
                    )}
                  </div>
                  {itensChecklist.length > 0 ? (
                    <div
                      onClick={() => setTabAtiva('checklist')}
                      style={{ color: C.amber, fontSize: 11, fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4 }}
                      title="Ver lista de materiais na aba de itens"
                    >
                      <CheckSquare size={12} />
                      <span>{itensChecklist.length} material(is) no pedido</span>
                    </div>
                  ) : editandoQtd ? (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 3 }}>
                      <input
                        value={novaQtd}
                        onChange={e => setNovaQtd(e.target.value)}
                        placeholder="Qtd"
                        style={{ width: 45, background: C.bgWhite, border: `1px solid ${C.amber}`, color: C.ink, fontSize: 10.5, padding: '2px 4px', borderRadius: 3 }}
                      />
                      <input
                        value={novaUnidade}
                        onChange={e => setNovaUnidade(e.target.value)}
                        placeholder="Un"
                        style={{ width: 40, background: C.bgWhite, border: `1px solid ${C.amber}`, color: C.ink, fontSize: 10.5, padding: '2px 4px', borderRadius: 3 }}
                      />
                      <button onClick={() => handleSalvarQtd(novaQtd, novaUnidade)} style={{ background: C.amber, border: 'none', borderRadius: 3, padding: '2px 4px', cursor: 'pointer' }}>
                        <Check size={10} color="#000" />
                      </button>
                      <button onClick={() => setEditandoQtd(false)} style={{ background: 'transparent', border: `1px solid ${C.border}`, color: C.inkSoft, borderRadius: 3, padding: '2px 4px', cursor: 'pointer' }}>
                        <X size={10} />
                      </button>
                    </div>
                  ) : (
                    <div
                      onClick={() => { setNovaQtd(item.quantidade || ''); setNovaUnidade(item.unidade || 'un'); setEditandoQtd(true); }}
                      style={{ color: C.ink, fontSize: 11, fontWeight: 700, cursor: 'pointer' }}
                      title="Clique para editar quantidade"
                    >
                      {item.quantidade || item.unidade ? `${item.quantidade || ''} ${item.unidade || ''}` : 'Clique p/ definir'}
                    </div>
                  )}
                </div>

                {/* 6. Prioridade */}
                <div style={{ background: C.bgPanel, border: `1px solid ${C.border}`, borderRadius: 4, padding: '6px 8px' }}>
                  <span style={{ fontSize: 9, color: C.inkSoft, textTransform: 'uppercase', fontWeight: 700, display: 'block', marginBottom: 2 }}>Prioridade</span>
                  <select
                    value={item.prioridade || 'media'}
                    onChange={e => handleAtualizarPropriedade('prioridade', e.target.value, 'Prioridade')}
                    style={{ width: '100%', background: 'transparent', border: 'none', color: C.ink, fontSize: 11, fontWeight: 700, outline: 'none', cursor: 'pointer', padding: 0, textTransform: 'capitalize' }}
                  >
                    <option value="baixa">Baixa</option>
                    <option value="media">Média</option>
                    <option value="alta">Alta</option>
                    <option value="urgente">⚡ Urgente</option>
                  </select>
                </div>

                {/* 7. Previsão de Entrega */}
                <div style={{ background: C.bgPanel, border: `1px solid ${C.border}`, borderRadius: 4, padding: '6px 8px' }}>
                  <span style={{ fontSize: 9, color: C.inkSoft, textTransform: 'uppercase', fontWeight: 700, display: 'block', marginBottom: 2 }}>Previsão Entrega</span>
                  <DateInput
                    value={item.data_previsao_entrega || ''}
                    onChange={val => handleAtualizarPropriedade('data_previsao_entrega', val, 'Previsão de Entrega')}
                    style={{ width: '100%', background: 'transparent', border: 'none', color: C.ink, fontSize: 10.5, outline: 'none', cursor: 'pointer', padding: 0 }}
                  />
                </div>

                {/* 8. Vencimento Financeiro */}
                <div style={{ background: C.bgPanel, border: `1px solid ${C.border}`, borderRadius: 4, padding: '6px 8px' }}>
                  <span style={{ fontSize: 9, color: C.inkSoft, textTransform: 'uppercase', fontWeight: 700, display: 'block', marginBottom: 2 }}>Vencimento Fin.</span>
                  <DateInput
                    value={item.data_vencimento || ''}
                    onChange={val => handleAtualizarPropriedade('data_vencimento', val, 'Vencimento Financeiro')}
                    style={{ width: '100%', background: 'transparent', border: 'none', color: C.ink, fontSize: 10.5, outline: 'none', cursor: 'pointer', padding: 0 }}
                  />
                </div>

                {/* 9. Condição de Pagamento / Compra */}
                <div style={{ background: C.bgPanel, border: `1px solid ${condicaoCompraEfetiva ? 'rgba(245, 158, 11, 0.35)' : C.border}`, borderRadius: 4, padding: '6px 8px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 2 }}>
                    <span style={{ fontSize: 9, color: C.amber, textTransform: 'uppercase', fontWeight: 800 }}>Condição Pagto</span>
                    <button
                      type="button"
                      onClick={() => { setNovaCondicao(condicaoCompraEfetiva); setEditandoCondicao(!editandoCondicao); }}
                      title="Editar condição de pagamento"
                      style={{ border: 'none', background: 'transparent', color: C.inkSoft, cursor: 'pointer', padding: 0 }}
                    >
                      <Edit2 size={9} />
                    </button>
                  </div>
                  {editandoCondicao ? (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 3 }}>
                      <input
                        value={novaCondicao}
                        onChange={e => setNovaCondicao(e.target.value)}
                        placeholder="Ex: 28 dias, PIX..."
                        autoFocus
                        style={{ width: '100%', background: C.bgWhite, border: `1px solid ${C.amber}`, color: C.ink, fontSize: 10.5, padding: '2px 4px', borderRadius: 3 }}
                        onKeyDown={e => {
                          if (e.key === 'Enter') {
                            handleAtualizarPropriedade('condicao_pagamento', novaCondicao.trim() || null, 'Condição de Pagamento')
                            setEditandoCondicao(false)
                          }
                          if (e.key === 'Escape') setEditandoCondicao(false)
                        }}
                      />
                      <button
                        onClick={() => {
                          handleAtualizarPropriedade('condicao_pagamento', novaCondicao.trim() || null, 'Condição de Pagamento')
                          setEditandoCondicao(false)
                        }}
                        style={{ background: C.amber, border: 'none', borderRadius: 3, padding: '2px 4px', cursor: 'pointer' }}
                      >
                        <Check size={10} color="#000" />
                      </button>
                    </div>
                  ) : (
                    <div
                      onClick={() => { setNovaCondicao(condicaoCompraEfetiva); setEditandoCondicao(true); }}
                      style={{ color: condicaoCompraEfetiva ? C.ink : C.inkSoft, fontSize: 10.5, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', cursor: 'pointer' }}
                      title={condicaoCompraEfetiva || 'Clique para informar a condição de pagamento (Ex: 28 dias, Sinal + 30dd)'}
                    >
                      💳 {condicaoCompraEfetiva || 'Clique p/ definir'}
                    </div>
                  )}
                </div>

                {/* 10. Forma de Pagamento */}
                <div style={{ background: C.bgPanel, border: `1px solid ${C.border}`, borderRadius: 4, padding: '6px 8px' }}>
                  <span style={{ fontSize: 9, color: C.inkSoft, textTransform: 'uppercase', fontWeight: 700, display: 'block', marginBottom: 2 }}>Forma Pagto</span>
                  <select
                    value={item.forma_pagamento || ''}
                    onChange={e => handleAtualizarPropriedade('forma_pagamento', e.target.value || null, 'Forma de Pagamento')}
                    style={{ width: '100%', background: 'transparent', border: 'none', color: item.forma_pagamento ? C.ink : C.inkSoft, fontSize: 10.5, fontWeight: 700, outline: 'none', cursor: 'pointer', padding: 0 }}
                  >
                    <option value="">A definir</option>
                    <option value="Boleto Faturado">Boleto Faturado</option>
                    <option value="PIX">PIX</option>
                    <option value="Transferência / TED">Transferência / TED</option>
                    <option value="Cartão Corporativo">Cartão Corporativo</option>
                    <option value="Dinheiro / Espécie">Dinheiro / Espécie</option>
                    <option value="Depósito Bancário">Depósito Bancário</option>
                  </select>
                </div>

                {/* 11. Modalidade de Frete */}
                <div style={{ background: C.bgPanel, border: `1px solid ${C.border}`, borderRadius: 4, padding: '6px 8px' }}>
                  <span style={{ fontSize: 9, color: C.inkSoft, textTransform: 'uppercase', fontWeight: 700, display: 'block', marginBottom: 2 }}>Frete / Entrega</span>
                  <select
                    value={item.tipo_frete || ''}
                    onChange={e => handleAtualizarPropriedade('tipo_frete', e.target.value || null, 'Modalidade de Frete')}
                    style={{ width: '100%', background: 'transparent', border: 'none', color: item.tipo_frete ? C.ink : C.inkSoft, fontSize: 10.5, fontWeight: 700, outline: 'none', cursor: 'pointer', padding: 0 }}
                  >
                    <option value="">A combinar</option>
                    <option value="CIF (Entrega na Obra)">CIF (Entrega na Obra)</option>
                    <option value="FOB (Retira / Obra paga)">FOB (Retira / Obra paga)</option>
                    <option value="Incluso no Valor">Incluso no Valor</option>
                    <option value="Sem Frete">Sem Frete</option>
                  </select>
                </div>
              </div>

              {/* Barra Rápida de Condições Comerciais / Observações que saem na OC */}
              <div style={{
                background: C.bgPanel,
                border: `1px solid ${item.observacoes_oc || condicaoCompraEfetiva ? 'rgba(245, 158, 11, 0.3)' : C.border}`,
                borderRadius: 5,
                padding: '6px 10px',
                fontSize: 11
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontSize: 9.5, fontWeight: 800, color: C.amber, textTransform: 'uppercase' }}>
                    📋 Condições de Compra / Observações p/ Ordem de Compra (OC):
                  </span>
                  <button
                    type="button"
                    onClick={() => { setNovaObsOC(item.observacoes_oc || ''); setEditandoObsOC(!editandoObsOC); }}
                    style={{ border: 'none', background: 'transparent', color: C.amber, fontSize: 10, fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 3 }}
                  >
                    <Edit2 size={10} /> {editandoObsOC ? 'Fechar' : 'Editar Condições OC'}
                  </button>
                </div>
                {editandoObsOC ? (
                  <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
                    <input
                      value={novaObsOC}
                      onChange={e => setNovaObsOC(e.target.value)}
                      placeholder="Ex: 25% sinal + 50% entrega + 25% 30 dias; Faturar p/ CNPJ Matriz; Entregar c/ NF..."
                      autoFocus
                      style={{ flex: 1, background: C.bgWhite, border: `1px solid ${C.amber}`, color: C.ink, fontSize: 11, padding: '4px 8px', borderRadius: 4, outline: 'none' }}
                      onKeyDown={e => {
                        if (e.key === 'Enter') {
                          handleAtualizarPropriedade('observacoes_oc', novaObsOC.trim() || null, 'Condições / Observações da OC')
                          setEditandoObsOC(false)
                        }
                        if (e.key === 'Escape') setEditandoObsOC(false)
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => {
                        handleAtualizarPropriedade('observacoes_oc', novaObsOC.trim() || null, 'Condições / Observações da OC')
                        setEditandoObsOC(false)
                      }}
                      style={{ background: C.amber, color: '#0A0A0A', border: 'none', borderRadius: 4, padding: '4px 10px', fontSize: 10.5, fontWeight: 900, cursor: 'pointer' }}
                    >
                      Salvar
                    </button>
                  </div>
                ) : (
                  <div
                    onClick={() => { setNovaObsOC(item.observacoes_oc || ''); setEditandoObsOC(true); }}
                    style={{ marginTop: 2, color: item.observacoes_oc ? C.ink : C.inkSoft, fontSize: 11, cursor: 'pointer' }}
                  >
                    {item.observacoes_oc
                      ? item.observacoes_oc
                      : condicaoCompraEfetiva
                        ? `Condição: ${condicaoCompraEfetiva}${item.forma_pagamento ? ' · Forma: ' + item.forma_pagamento : ''}${item.tipo_frete ? ' · Frete: ' + item.tipo_frete : ''} (Clique para detalhar observações da OC)`
                        : 'Clique para adicionar condições comerciais, parcelamento, dados de faturamento ou instruções para a Ordem de Compra...'}
                  </div>
                )}
              </div>

              {/* Barra Rápida de Vendedor & Telefone da Tratativa (Sai na OC) */}
              <div style={{
                background: C.bgPanel,
                border: `1px solid ${(vendedorNomeEfetivo || vendedorTelefoneEfetivo) ? 'rgba(59, 130, 246, 0.35)' : C.border}`,
                borderRadius: 5,
                padding: '6px 10px',
                fontSize: 11
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontSize: 9.5, fontWeight: 800, color: '#60A5FA', textTransform: 'uppercase' }}>
                    👤 Vendedor / Contato da Tratativa (Sai na OC):
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setNovoVendedorNome(vendedorNomeEfetivo)
                      setNovoVendedorTelefone(vendedorTelefoneEfetivo)
                      setEditandoVendedorOC(!editandoVendedorOC)
                    }}
                    style={{ border: 'none', background: 'transparent', color: '#60A5FA', fontSize: 10, fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 3 }}
                  >
                    <Edit2 size={10} /> {editandoVendedorOC ? 'Fechar' : 'Informar / Editar Vendedor'}
                  </button>
                </div>
                {editandoVendedorOC ? (
                  <div style={{ display: 'flex', gap: 6, marginTop: 4, flexWrap: 'wrap' }}>
                    <input
                      value={novoVendedorNome}
                      onChange={e => setNovoVendedorNome(e.target.value)}
                      placeholder="Nome do vendedor (ex: Carlos Silva)"
                      autoFocus
                      style={{ flex: 1, minWidth: 160, background: C.bgWhite, border: '1px solid #60A5FA', color: C.ink, fontSize: 11, padding: '4px 8px', borderRadius: 4, outline: 'none' }}
                    />
                    <input
                      value={novoVendedorTelefone}
                      onChange={e => setNovoVendedorTelefone(e.target.value)}
                      placeholder="Telefone / WhatsApp (ex: (81) 99999-9999)"
                      style={{ flex: 1, minWidth: 160, background: C.bgWhite, border: '1px solid #60A5FA', color: C.ink, fontSize: 11, padding: '4px 8px', borderRadius: 4, outline: 'none' }}
                      onKeyDown={e => {
                        if (e.key === 'Enter') handleSalvarVendedorOC(novoVendedorNome, novoVendedorTelefone)
                        if (e.key === 'Escape') setEditandoVendedorOC(false)
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => handleSalvarVendedorOC(novoVendedorNome, novoVendedorTelefone)}
                      style={{ background: '#3B82F6', color: '#FFFFFF', border: 'none', borderRadius: 4, padding: '4px 10px', fontSize: 10.5, fontWeight: 900, cursor: 'pointer' }}
                    >
                      Salvar
                    </button>
                  </div>
                ) : (
                  <div
                    onClick={() => {
                      setNovoVendedorNome(vendedorNomeEfetivo)
                      setNovoVendedorTelefone(vendedorTelefoneEfetivo)
                      setEditandoVendedorOC(true)
                    }}
                    style={{ marginTop: 2, color: (vendedorNomeEfetivo || vendedorTelefoneEfetivo) ? C.ink : C.inkSoft, fontSize: 11, cursor: 'pointer' }}
                  >
                    {vendedorNomeEfetivo || vendedorTelefoneEfetivo
                      ? `Vendedor: ${vendedorNomeEfetivo || 'Não informado'} · Tel/WhatsApp: ${vendedorTelefoneEfetivo || 'Não informado'}`
                      : 'Clique para informar o nome e o telefone/WhatsApp do vendedor com quem está sendo feita a tratativa...'}
                  </div>
                )}
              </div>

              {/* Barra Rápida de Instruções de Entrega da OC */}
              <div style={{
                background: C.bgPanel,
                border: `1px solid ${instrucoesEntregaSalva ? 'rgba(245, 158, 11, 0.3)' : C.border}`,
                borderRadius: 5,
                padding: '6px 10px',
                fontSize: 11
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontSize: 9.5, fontWeight: 800, color: C.amber, textTransform: 'uppercase' }}>
                    🚚 Instruções de Entrega na Ordem de Compra (OC):
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setNovaInstrucoesOC(instrucoesEntregaEfetiva)
                      setEditandoInstrucoesOC(!editandoInstrucoesOC)
                    }}
                    style={{ border: 'none', background: 'transparent', color: C.amber, fontSize: 10, fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 3 }}
                  >
                    <Edit2 size={10} /> {editandoInstrucoesOC ? 'Fechar' : 'Editar Instruções de Entrega'}
                  </button>
                </div>
                {editandoInstrucoesOC ? (
                  <div style={{ display: 'flex', gap: 6, marginTop: 4, flexWrap: 'wrap' }}>
                    <input
                      value={novaInstrucoesOC}
                      onChange={e => setNovaInstrucoesOC(e.target.value)}
                      placeholder="Instruções de entrega e horário de recebimento na obra..."
                      autoFocus
                      style={{ flex: 1, minWidth: 220, background: C.bgWhite, border: `1px solid ${C.amber}`, color: C.ink, fontSize: 11, padding: '4px 8px', borderRadius: 4, outline: 'none' }}
                      onKeyDown={e => {
                        if (e.key === 'Enter') handleSalvarInstrucoesOC(novaInstrucoesOC)
                        if (e.key === 'Escape') setEditandoInstrucoesOC(false)
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => handleSalvarInstrucoesOC(novaInstrucoesOC)}
                      style={{ background: C.amber, color: '#0A0A0A', border: 'none', borderRadius: 4, padding: '4px 10px', fontSize: 10.5, fontWeight: 900, cursor: 'pointer' }}
                    >
                      Salvar
                    </button>
                    {instrucoesEntregaSalva && (
                      <button
                        type="button"
                        onClick={() => handleSalvarInstrucoesOC(null)}
                        style={{ background: 'transparent', color: C.inkSoft, border: `1px solid ${C.border}`, borderRadius: 4, padding: '4px 8px', fontSize: 10, fontWeight: 700, cursor: 'pointer' }}
                      >
                        Restaurar Padrão
                      </button>
                    )}
                  </div>
                ) : (
                  <div
                    onClick={() => {
                      setNovaInstrucoesOC(instrucoesEntregaEfetiva)
                      setEditandoInstrucoesOC(true)
                    }}
                    style={{ marginTop: 2, color: instrucoesEntregaSalva ? C.ink : C.inkSoft, fontSize: 11, cursor: 'pointer' }}
                    title="Clique para personalizar as instruções de entrega desta OC"
                  >
                    {instrucoesEntregaEfetiva}
                  </div>
                )}
              </div>

              {/* Alerta Anti-Fraude (Divergência de Telefone, Antecipado/PIX, Sem CNPJ) */}
              {(() => {
                const riscoCard = analisarRiscoCompra({
                  valor: valorCardEfetivo,
                  condicaoPagamento: condicaoCompraEfetiva,
                  formaPagamento: item.forma_pagamento,
                  observacoes: item.observacoes_oc,
                  vendedorTelefone: vendedorTelefoneSalvo,
                  fornecedor: fornecedorCadastradoMatch
                })
                if (riscoCard.alertas.length === 0) return null
                return (
                  <div style={{
                    background: 'rgba(239, 68, 68, 0.1)',
                    border: '1.5px solid rgba(239, 68, 68, 0.45)',
                    borderRadius: 6,
                    padding: '9px 12px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 4,
                    fontSize: 10.5,
                    color: '#FCA5A5'
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 900, color: '#EF4444', textTransform: 'uppercase', fontSize: 10 }}>
                      <ShieldCheck size={14} color="#EF4444" />
                      <span>🚨 Alertas de Conferência Anti-Fraude</span>
                    </div>
                    {riscoCard.alertas.map((msg, idx) => (
                      <div key={idx} style={{ lineHeight: 1.35, fontWeight: 600 }}>• {msg}</div>
                    ))}
                  </div>
                )
              })()}

              {/* Alerta de Fornecedor Bloqueado */}
              {fornecedorCadastradoMatch && isFornecedorBloqueado(fornecedorCadastradoMatch) && (
                <div style={{
                  background: 'rgba(239, 68, 68, 0.12)',
                  border: '1px solid rgba(239, 68, 68, 0.45)',
                  borderRadius: 6,
                  padding: '8px 12px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  fontSize: 11,
                  color: '#F87171'
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <AlertTriangle size={15} color="#EF4444" />
                    <div>
                      <strong style={{ color: '#EF4444', display: 'block', textTransform: 'uppercase', fontSize: 10 }}>
                        🚫 Atenção: Fornecedor Bloqueado no Sistema
                      </strong>
                      <span>
                        {getMotivoBloqueioFornecedor(fornecedorCadastradoMatch)
                          ? `Motivo: ${getMotivoBloqueioFornecedor(fornecedorCadastradoMatch)}`
                          : 'Este fornecedor possui restrição ativa e não deve receber novas compras ou lançamentos.'}
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {/* Alerta e Sincronização de Valor com Financeiro */}
              {contaVinculada && item.valor && Math.abs(contaVinculada.valor - item.valor) > 0.01 && (
                <div style={{
                  marginTop: 10,
                  background: 'rgba(239, 68, 68, 0.08)',
                  border: '1px solid rgba(239, 68, 68, 0.35)',
                  borderRadius: 6,
                  padding: '8px 12px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 11, color: '#EF4444' }}>
                    <AlertTriangle size={15} />
                    <div>
                      <span style={{ fontWeight: 800, display: 'block' }}>Divergência com Financeiro Detectada</span>
                      <span style={{ color: C.inkSoft }}>
                        Financeiro: <strong>R$ {contaVinculada.valor?.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</strong> | Suprimentos: <strong>R$ {item.valor?.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</strong>
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleSalvarValor(String(contaVinculada.valor))}
                    style={{
                      background: '#EF4444',
                      color: '#FFFFFF',
                      border: 'none',
                      borderRadius: 4,
                      padding: '5px 10px',
                      fontSize: 10.5,
                      fontWeight: 800,
                      cursor: 'pointer',
                      whiteSpace: 'nowrap'
                    }}
                    title="Atualizar valor no Suprimentos para igualar ao Financeiro"
                  >
                    Sincronizar Valor
                  </button>
                </div>
              )}
            </>
          )}

        {/* Alerta de Lançamento Financeiro Pendente (Em Trânsito) */}
        {!contaVinculada && (item.status === 'Em Trânsito' || item.status === 'Entregue') && onAbrirLancamentoFinanceiro && (
          <div style={{
            background: 'rgba(245, 158, 11, 0.08)',
            borderBottom: `1px solid ${C.amber}44`,
            padding: '8px 20px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10
          }}>
            <div style={{ fontSize: 11, color: C.ink }}>
              <strong style={{ color: C.amber }}>💳 Programação Financeira Pendente:</strong>
              <span style={{ color: C.inkSoft, marginLeft: 6 }}>Este pedido ainda não possui conta a pagar no Financeiro.</span>
            </div>
            <button
              type="button"
              onClick={() => onAbrirLancamentoFinanceiro(item)}
              style={{
                background: C.amber,
                color: '#0A0A0A',
                border: 'none',
                borderRadius: 4,
                padding: '4px 10px',
                fontSize: 10.5,
                fontWeight: 900,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4
              }}
            >
              <DollarSign size={11} />
              <span>Lançamento</span>
            </button>
          </div>
        )}

        {/* Banner de Ação Rápida: Arquivamento / Desarquivamento */}
        {item.status === 'Entregue' && (
          <div style={{
            background: 'rgba(100, 116, 139, 0.08)',
            borderBottom: `1px solid rgba(100, 116, 139, 0.25)`,
            padding: '8px 20px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10
          }}>
            <div style={{ fontSize: 11, color: C.ink }}>
              <strong style={{ color: '#94A3B8' }}>📦 Pedido Recebido na Obra:</strong>
              <span style={{ color: C.inkSoft, marginLeft: 6 }}>Este pedido já foi finalizado. Você pode arquivá-lo para manter a esteira limpa.</span>
            </div>
            <button
              type="button"
              onClick={() => handleAtualizarPropriedade('status', 'Arquivado', 'Etapa da Esteira')}
              style={{
                background: '#64748B',
                color: '#FFFFFF',
                border: 'none',
                borderRadius: 4,
                padding: '4px 10px',
                fontSize: 10.5,
                fontWeight: 900,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4
              }}
              title="Mover este pedido para a etapa de Arquivados"
            >
              <Archive size={11} />
              <span>Arquivar Pedido</span>
            </button>
          </div>
        )}

        {item.status === 'Arquivado' && (
          <div style={{
            background: 'rgba(100, 116, 139, 0.12)',
            borderBottom: `1px solid rgba(100, 116, 139, 0.3)`,
            padding: '8px 20px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10
          }}>
            <div style={{ fontSize: 11, color: C.ink }}>
              <strong style={{ color: '#94A3B8' }}>📦 Pedido Arquivado:</strong>
              <span style={{ color: C.inkSoft, marginLeft: 6 }}>Este pedido está no histórico arquivado de suprimentos.</span>
            </div>
            <button
              type="button"
              onClick={() => handleAtualizarPropriedade('status', 'Entregue', 'Etapa da Esteira')}
              style={{
                background: 'rgba(16, 185, 129, 0.15)',
                color: '#10B981',
                border: '1px solid rgba(16, 185, 129, 0.3)',
                borderRadius: 4,
                padding: '4px 10px',
                fontSize: 10.5,
                fontWeight: 800,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4
              }}
              title="Retornar pedido para Entregue no canteiro"
            >
              <ArchiveRestore size={11} />
              <span>Desarquivar (Reabrir)</span>
            </button>
          </div>
        )}


              </div>
            )}
          </div>

          {/* ════ ABA: CONTRATO & ACOMPANHAMENTO MENSAL ═══════════════ */}
          {tabAtiva === 'contrato' && (
            <SuprimentoContratoTab
              item={item}
              empresas={empresas}
              fornecedores={fornecedores}
              obras={obras}
              colaboradorAtivo={colaboradorAtivo}
              onUpdateItem={onUpdateItem}
              onRegistrarMexida={registrarMexida}
            />
          )}

          {/* ════ ABA 1: CHECKLIST DE ITENS & CONFERÊNCIA PARCIAL ═══════════════ */}
          {tabAtiva === 'checklist' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                <div>
                  <span style={{ fontSize: 11, fontWeight: 700, color: C.inkSoft, textTransform: 'uppercase', display: 'block' }}>
                    Itens do Pedido & Quantidades Entregues
                  </span>
                  <div style={{ fontSize: 10.5, color: C.inkSoft, marginTop: 2 }}>
                    {totalItens === 0 ? 'Nenhum item cadastrado' : (
                      <>
                        <strong style={{ color: '#10B981' }}>{itensConcluidos}</strong> entregues · <strong style={{ color: '#3B82F6' }}>{itensComprados}</strong> comprados · <strong style={{ color: C.inkSoft }}>{itensPendentes}</strong> pendentes
                      </>
                    )}
                  </div>
                </div>

                {itensChecklist.length > 0 && itensPendentes > 0 && (
                  <button
                    type="button"
                    onClick={handleMarcarTodosComprados}
                    style={{
                      background: 'rgba(59, 130, 246, 0.12)',
                      border: '1px solid rgba(59, 130, 246, 0.3)',
                      color: '#3B82F6',
                      borderRadius: 4,
                      padding: '4px 8px',
                      fontSize: 10.5,
                      fontWeight: 800,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4
                    }}
                    title="Marcar todos os itens pendentes deste pedido como comprados"
                  >
                    <CheckCheck size={12} />
                    <span>Marcar todos como Comprados</span>
                  </button>
                )}
              </div>

              {/* Lista de Itens */}
              {itensChecklist.length === 0 ? (
                <div style={{ padding: '24px 16px', textAlign: 'center', color: C.inkSoft, background: C.bgCard, border: `1px dashed ${C.border}`, borderRadius: 6, fontSize: 12 }}>
                  Nenhum item específico cadastrado. Adicione abaixo os materiais para conferência de canteiro.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {itensChecklist.map(chk => (
                    <div
                      key={chk.id}
                      style={{
                        background: C.bgCard,
                        border: `1px solid ${
                          chk.status === 'entregue'
                            ? 'rgba(16, 185, 129, 0.4)'
                            : chk.status === 'comprado'
                            ? 'rgba(59, 130, 246, 0.4)'
                            : chk.status === 'parcial'
                            ? 'rgba(245, 158, 11, 0.4)'
                            : C.border
                        }`,
                        borderRadius: 6,
                        padding: '10px 12px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 10
                      }}
                    >
                      {editandoChecklistId === chk.id ? (
                        <div style={{ display: 'flex', flex: 1, alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                          <input
                            value={editChecklistDesc}
                            onChange={e => setEditChecklistDesc(e.target.value)}
                            placeholder="Descrição do material..."
                            autoFocus
                            style={{ flex: 1, minWidth: 140, background: C.bgPanel, border: `1px solid ${C.amber}`, color: C.ink, fontSize: 12, padding: '4px 8px', borderRadius: 4, outline: 'none' }}
                          />
                          <input
                            type="text"
                            inputMode="decimal"
                            value={editChecklistQtd}
                            onChange={e => {
                              const novaQ = e.target.value
                              setEditChecklistQtd(novaQ)
                              if (!editSubtotalManual) {
                                const qN = parseNumeroBR(novaQ)
                                const uN = parseNumeroBR(editChecklistValorUnit)
                                setEditChecklistValorTotal(qN > 0 && uN > 0 ? (Math.round(qN * uN * 100) / 100).toFixed(2).replace('.', ',') : '')
                              }
                            }}
                            placeholder="Qtd (ex: 17,76)"
                            title="Quantidade (aceita casas decimais com vírgula ou ponto)"
                            style={{ width: 74, background: C.bgPanel, border: `1px solid ${C.amber}`, color: C.ink, fontSize: 12, padding: '4px 6px', borderRadius: 4, textAlign: 'center', outline: 'none' }}
                          />
                          <select
                            value={editChecklistUnidade}
                            onChange={e => setEditChecklistUnidade(e.target.value)}
                            style={{ background: C.bgPanel, border: `1px solid ${C.amber}`, color: C.ink, fontSize: 11, padding: '4px 6px', borderRadius: 4, outline: 'none' }}
                          >
                            <option value="un">un</option>
                            <option value="saco">saco</option>
                            <option value="barra">barra</option>
                            <option value="m">m</option>
                            <option value="m²">m²</option>
                            <option value="m³">m³</option>
                            <option value="kg">kg</option>
                            <option value="litro">litro</option>
                            <option value="caixa">caixa</option>
                            <option value="rolo">rolo</option>
                            <option value="peça">peça</option>
                          </select>
                          <input
                            type="text"
                            inputMode="decimal"
                            value={editChecklistValorUnit}
                            onChange={e => {
                              const novoU = e.target.value
                              setEditChecklistValorUnit(novoU)
                              if (!editSubtotalManual) {
                                const qN = parseNumeroBR(editChecklistQtd)
                                const uN = parseNumeroBR(novoU)
                                setEditChecklistValorTotal(qN > 0 && uN > 0 ? (Math.round(qN * uN * 100) / 100).toFixed(2).replace('.', ',') : '')
                              }
                            }}
                            placeholder="R$ Unit."
                            title="Preço unitário do item (ex: 5,60)"
                            style={{ width: 80, background: C.bgPanel, border: `1px solid ${C.amber}`, color: C.ink, fontSize: 12, padding: '4px 6px', borderRadius: 4, textAlign: 'right', outline: 'none' }}
                          />
                          <input
                            type="text"
                            inputMode="decimal"
                            value={editChecklistValorTotal}
                            onChange={e => {
                              setEditSubtotalManual(Boolean(e.target.value.trim()))
                              setEditChecklistValorTotal(e.target.value)
                            }}
                            placeholder="R$ Subtotal"
                            title="Subtotal exato do item na cotação/NF (ajuste se houver arredondamento de casas decimais do fornecedor)"
                            style={{ width: 92, background: C.bgPanel, border: '1px solid rgba(16, 185, 129, 0.55)', color: '#10B981', fontSize: 12, fontWeight: 700, padding: '4px 6px', borderRadius: 4, textAlign: 'right', outline: 'none' }}
                          />
                          <button
                            type="button"
                            onClick={() => handleSalvarEdicaoItemChecklist(chk.id)}
                            style={{ background: C.amber, border: 'none', borderRadius: 4, padding: '4px 8px', color: '#0A0A0A', cursor: 'pointer', fontWeight: 800 }}
                            title="Salvar alterações no item"
                          >
                            <Check size={13} />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditandoChecklistId(null)}
                            style={{ background: 'transparent', border: `1px solid ${C.border}`, borderRadius: 4, padding: '4px 6px', color: C.inkSoft, cursor: 'pointer' }}
                            title="Cancelar edição"
                          >
                            <X size={13} />
                          </button>
                        </div>
                      ) : (
                        <>
                          {/* Checkbox rápido */}
                          <button
                            onClick={() => handleAtualizarQtdItem(chk.id, chk.status === 'entregue' ? 0 : chk.qtd_pedida)}
                            style={{
                              width: 20,
                              height: 20,
                              borderRadius: 4,
                              border: `1.5px solid ${chk.status === 'entregue' ? '#10B981' : chk.status === 'comprado' ? '#3B82F6' : chk.status === 'parcial' ? C.amber : C.inkSoft}`,
                              background: chk.status === 'entregue' ? '#10B981' : chk.status === 'comprado' ? 'rgba(59, 130, 246, 0.15)' : chk.status === 'parcial' ? 'rgba(245, 158, 11, 0.15)' : 'transparent',
                              color: '#0A0A0A',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              cursor: 'pointer',
                              flexShrink: 0
                            }}
                          >
                            {chk.status === 'entregue' && <Check size={13} color="#FFF" />}
                            {chk.status === 'comprado' && <div style={{ width: 6, height: 6, background: '#3B82F6', borderRadius: 1 }} />}
                            {chk.status === 'parcial' && <div style={{ width: 6, height: 6, background: C.amber, borderRadius: 1 }} />}
                          </button>

                          {/* Descrição */}
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ fontSize: 13, fontWeight: 700, color: C.ink, textDecoration: chk.status === 'entregue' ? 'line-through' : 'none', opacity: chk.status === 'entregue' ? 0.7 : 1 }}>
                              {chk.descricao}
                            </div>
                            <div style={{ fontSize: 11, color: C.inkSoft, marginTop: 2, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                              <span>Pedido: <strong style={{ color: C.ink }}>{Number(parseNumeroBR(chk.qtd_pedida)).toLocaleString('pt-BR', { maximumFractionDigits: 4 })} {chk.unidade}</strong></span>
                              {(() => {
                                const { unitario, subtotal } = resolverPrecoItemOC(chk, itensChecklist.length, null)
                                if (unitario === null || subtotal === null) return null
                                return (
                                  <span style={{ color: '#10B981', fontWeight: 700, fontFamily: 'monospace', fontSize: 10.5 }}>
                                    · Unit: {formatBRL(unitario)} · Sub: {formatBRL(subtotal)}
                                  </span>
                                )
                              })()}
                            </div>
                          </div>

                          {/* Controle de Quantidade Entregue (Parcial) */}
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <span style={{ fontSize: 10.5, color: C.inkSoft }}>Entregue:</span>
                            <input
                              type="number"
                              step="any"
                              value={chk.qtd_entregue}
                              onChange={e => handleAtualizarQtdItem(chk.id, parseFloat(e.target.value) || 0)}
                              style={{
                                width: 55,
                                background: C.bgPanel,
                                border: `1px solid ${C.border}`,
                                color: C.ink,
                                fontSize: 12,
                                fontWeight: 700,
                                padding: '3px 6px',
                                borderRadius: 4,
                                textAlign: 'center'
                              }}
                            />
                            <span style={{ fontSize: 11, color: C.inkSoft }}>{chk.unidade}</span>
                          </div>

                          {/* Seletor Rápido de Status */}
                          <select
                            value={chk.status}
                            onChange={e => handleMudarStatusItemChecklist(chk.id, e.target.value as any)}
                            style={{
                              fontSize: 10,
                              fontWeight: 800,
                              textTransform: 'uppercase',
                              padding: '3px 6px',
                              borderRadius: 4,
                              border: `1px solid ${
                                chk.status === 'entregue'
                                  ? 'rgba(16, 185, 129, 0.5)'
                                  : chk.status === 'comprado'
                                  ? 'rgba(59, 130, 246, 0.5)'
                                  : chk.status === 'parcial'
                                  ? 'rgba(245, 158, 11, 0.5)'
                                  : C.border
                              }`,
                              background:
                                chk.status === 'entregue'
                                  ? 'rgba(16, 185, 129, 0.15)'
                                  : chk.status === 'comprado'
                                  ? 'rgba(59, 130, 246, 0.15)'
                                  : chk.status === 'parcial'
                                  ? 'rgba(245, 158, 11, 0.15)'
                                  : 'rgba(255, 255, 255, 0.05)',
                              color:
                                chk.status === 'entregue'
                                  ? '#10B981'
                                  : chk.status === 'comprado'
                                  ? '#3B82F6'
                                  : chk.status === 'parcial'
                                  ? C.amber
                                  : C.inkSoft,
                              outline: 'none',
                              cursor: 'pointer'
                            }}
                            title="Alterar status do material (Pendente, Comprado, Parcial, Entregue)"
                          >
                            <option value="pendente">Pendente</option>
                            <option value="comprado">Comprado</option>
                            <option value="parcial">Parcial</option>
                            <option value="entregue">Entregue</option>
                          </select>

                          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                            {/* Editar Item */}
                            <button
                              onClick={() => iniciarEdicaoChecklist(chk)}
                              style={{ background: 'none', border: 'none', color: C.inkSoft, cursor: 'pointer', padding: 3, borderRadius: 3 }}
                              title="Editar este material do pedido"
                            >
                              <Edit2 size={12} />
                            </button>

                            {/* Excluir Item */}
                            <button
                              onClick={() => handleRemoverItemChecklist(chk.id)}
                              style={{ background: 'none', border: 'none', color: C.inkSoft, cursor: 'pointer', padding: 3, borderRadius: 3 }}
                              title="Remover item"
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {/* Resumo de Preços dos Itens & Sincronização com Total */}
              {(() => {
                const somaItens = itensChecklist.reduce((acc, c) => acc + (resolverPrecoItemOC(c, itensChecklist.length, null).subtotal || 0), 0)
                if (somaItens <= 0) return null
                const diverge = Math.abs((Number(item.valor) || 0) - somaItens) > 0.01
                return (
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, background: 'rgba(16, 185, 129, 0.08)', border: '1px solid rgba(16, 185, 129, 0.28)', borderRadius: 6, padding: '8px 12px' }}>
                    <div style={{ fontSize: 11.5, color: C.ink }}>
                      Soma dos itens precificados: <strong style={{ color: '#10B981', fontFamily: 'monospace' }}>{formatBRL(somaItens)}</strong>
                    </div>
                    {diverge && (
                      <button
                        type="button"
                        onClick={() => handleAtualizarPropriedade('valor', Number(somaItens.toFixed(2)), 'Valor Total da OC')}
                        style={{ background: '#10B981', color: '#06281E', border: 'none', borderRadius: 4, padding: '4px 10px', fontSize: 11, fontWeight: 800, cursor: 'pointer' }}
                      >
                        Aplicar ao Valor Total
                      </button>
                    )}
                  </div>
                )
              })()}

              {/* Formulário Novo Item */}
              <form onSubmit={handleAdicionarItemChecklist} style={{ background: C.bgCard, border: `1px solid ${C.border}`, borderRadius: 6, padding: '10px 12px', display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap', marginTop: 6 }}>
                <input
                  placeholder="Novo item (ex: Cimento CP-II, Ferragem 1/2...)"
                  value={novoItemDesc}
                  onChange={e => setNovoItemDesc(e.target.value)}
                  style={{ flex: 1, minWidth: 160, background: C.bgPanel, border: `1px solid ${C.border}`, color: C.ink, fontSize: 12, padding: '6px 10px', borderRadius: 4, outline: 'none' }}
                />
                <input
                  placeholder="Qtd"
                  type="text"
                  inputMode="decimal"
                  value={novoItemQtd}
                  onChange={e => setNovoItemQtd(e.target.value)}
                  title="Quantidade (ex: 10 ou 17,76)"
                  style={{ width: 70, background: C.bgPanel, border: `1px solid ${C.border}`, color: C.ink, fontSize: 12, padding: '6px 8px', borderRadius: 4, textAlign: 'center', outline: 'none' }}
                />
                <input
                  placeholder="Un"
                  value={novoItemUnidade}
                  onChange={e => setNovoItemUnidade(e.target.value)}
                  style={{ width: 45, background: C.bgPanel, border: `1px solid ${C.border}`, color: C.ink, fontSize: 12, padding: '6px 8px', borderRadius: 4, textAlign: 'center', outline: 'none' }}
                />
                <input
                  placeholder="R$ Unit."
                  type="text"
                  inputMode="decimal"
                  value={novoItemValorUnit}
                  onChange={e => setNovoItemValorUnit(e.target.value)}
                  title="Preço unitário opcional (ex: 5,60)"
                  style={{ width: 78, background: C.bgPanel, border: `1px solid ${C.border}`, color: C.ink, fontSize: 12, padding: '6px 8px', borderRadius: 4, textAlign: 'right', outline: 'none' }}
                />
                <input
                  placeholder={
                    parseNumeroBR(novoItemQtd) > 0 && parseNumeroBR(novoItemValorUnit) > 0
                      ? `Sub: ${(Math.round(parseNumeroBR(novoItemQtd) * parseNumeroBR(novoItemValorUnit) * 100) / 100).toFixed(2).replace('.', ',')}`
                      : 'R$ Subtotal'
                  }
                  type="text"
                  inputMode="decimal"
                  value={novoItemValorTotal}
                  onChange={e => setNovoItemValorTotal(e.target.value)}
                  title="Subtotal exato do item na cotação (opcional — preencha se o orçamento do fornecedor tiver centavos de arredondamento)"
                  style={{ width: 92, background: C.bgPanel, border: `1px solid ${novoItemValorTotal ? 'rgba(16, 185, 129, 0.55)' : C.border}`, color: '#10B981', fontSize: 12, fontWeight: 700, padding: '6px 8px', borderRadius: 4, textAlign: 'right', outline: 'none' }}
                />
                <button
                  type="submit"
                  style={{ background: C.amber, color: '#0A0A0A', border: 'none', borderRadius: 4, padding: '6px 12px', fontSize: 12, fontWeight: 800, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4 }}
                >
                  <Plus size={13} /> Adicionar
                </button>
              </form>
            </div>
          )}

          {/* ════ ABA DGENNY: COTAÇÃO IA NO WHATSAPP ═══════════════════════════ */}
          {tabAtiva === 'dgenny' && (
            <DgennyCotacaoTab
              suprimento={item}
              obra={obras.find(o => o.id === item.obra_id)}
              fornecedoresDisponiveis={fornecedores}
              colaboradorAtivo={colaboradorAtivo}
              onSuprimentoUpdated={(updated) => {
                onUpdateItem(updated)
              }}
            />
          )}

          {/* ════ ABA 2: ANEXOS (DOCUMENTOS, NOTAS FISCAIS, COMPROVANTES) ═══════ */}
          {tabAtiva === 'anexos' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {/* Botão de Upload */}
              <div
                style={{
                  border: `2px dashed ${C.border}`,
                  borderRadius: 8,
                  padding: '20px 16px',
                  textAlign: 'center',
                  background: C.bgCard,
                  cursor: 'pointer',
                  position: 'relative'
                }}
              >
                <input
                  type="file"
                  onChange={handleUploadAnexo}
                  disabled={fazendoUpload}
                  style={{ position: 'absolute', inset: 0, opacity: 0, cursor: 'pointer' }}
                />
                <UploadCloud size={24} color={C.amber} style={{ margin: '0 auto 6px' }} />
                <div style={{ fontSize: 12.5, fontWeight: 700, color: C.ink }}>
                  {fazendoUpload ? 'Fazendo upload...' : 'Clique ou arraste um arquivo para anexar'}
                </div>
                <p style={{ margin: '2px 0 0', fontSize: 11, color: C.inkSoft }}>
                  Orçamentos, Cotações, NF-e, fotos da entrega no canteiro ou recibos
                </p>
              </div>

              {/* Lista de Anexos */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {anexosList.length === 0 ? (
                  <div style={{ textAlign: 'center', padding: '20px', color: C.inkSoft, fontSize: 12 }}>
                    Nenhum anexo registrado neste card.
                  </div>
                ) : (
                  anexosList.map(att => (
                    <div
                      key={att.id}
                      style={{
                        background: C.bgCard,
                        border: `1px solid ${C.border}`,
                        borderRadius: 6,
                        padding: '10px 14px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 12
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, minWidth: 0 }}>
                        <FileText size={18} color={C.amber} style={{ flexShrink: 0 }} />
                        <div style={{ minWidth: 0 }}>
                          <a
                            href={att.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            style={{ fontSize: 12.5, fontWeight: 700, color: C.ink, textDecoration: 'none', display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                            onMouseEnter={e => (e.currentTarget.style.textDecoration = 'underline')}
                            onMouseLeave={e => (e.currentTarget.style.textDecoration = 'none')}
                          >
                            {att.nome}
                          </a>
                          <div style={{ fontSize: 10.5, color: C.inkSoft, marginTop: 2 }}>
                            {att.tamanho || 'Arquivo'} • Anexado por {att.autor} em {new Date(att.data).toLocaleDateString('pt-BR')}
                          </div>
                        </div>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <a
                          href={att.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          style={{ color: C.inkSoft, padding: 4 }}
                          title="Visualizar anexo"
                        >
                          <ExternalLink size={14} />
                        </a>
                        <button
                          onClick={() => handleRemoverAnexo(att.id)}
                          style={{ background: 'none', border: 'none', color: C.inkSoft, cursor: 'pointer', padding: 4 }}
                          title="Remover anexo"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* ════ ABA 3: CHAT INTERNO DA DEMANDA ═════════════════════════════════ */}
          {tabAtiva === 'chat' && (
            <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 380, justifyContent: 'space-between' }}>
              {/* Feed de Mensagens */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10, overflowY: 'auto', paddingRight: 4, flex: 1 }}>
                {chatList.length === 0 ? (
                  <div style={{ textAlign: 'center', padding: '40px 10px', color: C.inkSoft, fontSize: 12 }}>
                    Nenhuma mensagem ainda. Inicie a conversa abaixo com sua equipe.
                  </div>
                ) : (
                  chatList.map(msg => {
                    const isMinha = msg.autor_id === colaboradorAtivo?.id
                    return (
                      <div
                        key={msg.id}
                        style={{
                          alignSelf: isMinha ? 'flex-end' : 'flex-start',
                          maxWidth: '85%',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 2
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, alignSelf: isMinha ? 'flex-end' : 'flex-start' }}>
                          <span style={{ fontSize: 10, fontWeight: 700, color: isMinha ? C.amber : C.ink }}>
                            {msg.autor_nome}
                          </span>
                          <span style={{ fontSize: 9.5, color: C.inkSoft }}>
                            {new Date(msg.data).toLocaleString('pt-BR', {
                              day: '2-digit',
                              month: '2-digit',
                              year: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit'
                            })}
                          </span>
                        </div>
                        <div
                          style={{
                            background: isMinha ? 'rgba(245, 158, 11, 0.12)' : C.bgCard,
                            border: `1px solid ${isMinha ? 'rgba(245, 158, 11, 0.3)' : C.border}`,
                            color: C.ink,
                            padding: '8px 12px',
                            borderRadius: 8,
                            fontSize: 12.5,
                            lineHeight: 1.4,
                            wordBreak: 'break-word'
                          }}
                        >
                          {msg.mensagem}
                        </div>
                      </div>
                    )
                  })
                )}
                <div ref={chatEndRef} />
              </div>

              {/* Input de Mensagem */}
              <form onSubmit={handleEnviarMensagem} style={{ display: 'flex', gap: 8, marginTop: 12, paddingTop: 10, borderTop: `1px solid ${C.border}` }}>
                <input
                  placeholder="Escreva uma mensagem ou observação interna..."
                  value={novaMensagem}
                  onChange={e => setNovaMensagem(e.target.value)}
                  style={{
                    flex: 1,
                    background: C.bgCard,
                    border: `1px solid ${C.border}`,
                    color: C.ink,
                    padding: '8px 12px',
                    borderRadius: 6,
                    fontSize: 12,
                    outline: 'none'
                  }}
                />
                <button
                  type="submit"
                  title="Enviar mensagem"
                  aria-label="Enviar mensagem"
                  disabled={enviandoMsg || !novaMensagem.trim()}
                  style={{
                    background: C.amber,
                    color: '#0A0A0A',
                    border: 'none',
                    borderRadius: 6,
                    padding: '8px 16px',
                    fontWeight: 800,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6
                  }}
                >
                  <Send size={13} />
                </button>
              </form>
            </div>
          )}

          {/* ════ ABA 4: HISTÓRICO DE AUDITORIA COMPLETO ════════════════════════ */}
          {tabAtiva === 'historico' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: 11, fontWeight: 700, color: C.inkSoft, textTransform: 'uppercase' }}>
                  Linha do Tempo de Auditoria ("Quem, O Que e Pra Quem")
                </span>
                <span style={{ fontSize: 10, color: C.inkSoft, background: 'rgba(255, 255, 255, 0.05)', padding: '2px 8px', borderRadius: 10, border: `1px solid ${C.border}` }}>
                  {historicoList.length} registro(s) auditado(s)
                </span>
              </div>

              {/* Registro Manual de Nota de Auditoria / Parecer Formal */}
              <form onSubmit={handleAdicionarNotaAuditoria} style={{ display: 'flex', gap: 8, background: C.bgCard, border: `1px solid ${C.border}`, borderRadius: 6, padding: '10px 12px', alignItems: 'center' }}>
                <div style={{ flex: 1 }}>
                  <span style={{ fontSize: 9.5, fontWeight: 800, color: C.amber, textTransform: 'uppercase', display: 'block', marginBottom: 3 }}>
                    + Registrar Nota / Parecer Formal de Auditoria
                  </span>
                  <input
                    placeholder="Adicione um parecer formal ou observação de segurança para registro eterno..."
                    value={novaNotaAuditoria}
                    onChange={e => setNovaNotaAuditoria(e.target.value)}
                    style={{ width: '100%', background: C.bgPanel, border: `1px solid ${C.border}`, color: C.ink, fontSize: 11.5, padding: '6px 8px', borderRadius: 4, outline: 'none' }}
                  />
                </div>
                <button
                  type="submit"
                  disabled={salvandoNotaAuditoria || !novaNotaAuditoria.trim()}
                  style={{
                    background: C.amber,
                    color: '#0A0A0A',
                    border: 'none',
                    borderRadius: 4,
                    padding: '7px 12px',
                    fontSize: 11,
                    fontWeight: 900,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 5,
                    alignSelf: 'flex-end',
                    opacity: salvandoNotaAuditoria || !novaNotaAuditoria.trim() ? 0.6 : 1
                  }}
                >
                  <ShieldCheck size={12} />
                  {salvandoNotaAuditoria ? 'Gravando...' : 'Assinar & Gravar'}
                </button>
              </form>

              {historicoList.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '30px', color: C.inkSoft, fontSize: 12 }}>
                  Nenhum registro de atividade ainda.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10, position: 'relative' }}>
                  {/* Linha vertical */}
                  <div style={{ position: 'absolute', top: 10, bottom: 10, left: 13, width: 2, background: C.border }} />

                  {historicoList.map(act => {
                    const isMudancaResp = act.acao.includes('responsavel')
                    const isEdicaoFicha = act.acao.includes('edicao')
                    const isEtapa = act.acao.includes('etapa') || act.acao.includes('aprovacao') || act.acao.includes('entrega')
                    const isNota = act.acao === 'nota_auditoria'

                    const dotCor = isNota ? '#8B5CF6' : isMudancaResp ? C.amber : isEtapa ? '#10B981' : '#3B82F6'

                    return (
                      <div key={act.id} style={{ display: 'flex', alignItems: 'flex-start', gap: 12, position: 'relative' }}>
                        {/* Ponto na timeline */}
                        <div
                          style={{
                            width: 8,
                            height: 8,
                            borderRadius: 4,
                            background: dotCor,
                            border: `3px solid ${C.bgPanel}`,
                            marginTop: 5,
                            zIndex: 2,
                            flexShrink: 0
                          }}
                        />

                        <div style={{ flex: 1, background: C.bgCard, border: `1px solid ${isNota ? 'rgba(139, 92, 246, 0.3)' : C.border}`, borderRadius: 6, padding: '8px 12px' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                              <strong style={{ fontSize: 12, color: C.ink }}>{act.autor_nome}</strong>
                              <span style={{
                                fontSize: 8.5,
                                fontWeight: 800,
                                textTransform: 'uppercase',
                                padding: '1px 5px',
                                borderRadius: 3,
                                background: `${dotCor}18`,
                                color: dotCor,
                                border: `1px solid ${dotCor}40`
                              }}>
                                {isNota ? 'Parecer Formal' : isMudancaResp ? 'Responsável' : isEdicaoFicha ? 'Edição Ficha' : isEtapa ? 'Etapa' : 'Ação'}
                              </span>
                            </div>
                            <span style={{ fontSize: 10, color: C.inkSoft }}>
                              {new Date(act.data).toLocaleString('pt-BR')}
                            </span>
                          </div>
                          <p style={{ margin: '4px 0 0', fontSize: 11.5, color: C.ink, lineHeight: 1.4 }}>
                            {act.detalhe}
                          </p>
                          {act.de && act.para && (
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 4, fontSize: 10.5, color: C.amber }}>
                              <span>De: <strong>{act.de}</strong></span>
                              <span>➔</span>
                              <span>Para: <strong>{act.para}</strong></span>
                            </div>
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          )}

        </div>
      </div>
    </div>

    {/* ════ MODAL DE EXPORTAÇÃO: ORDEM DE COMPRA (OC) OFICIAL ════ */}
    {modalExportarOC && (
      <div
        className="modal-exportar-oc-backdrop"
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: 100000,
          background: 'rgba(0, 0, 0, 0.75)',
          backdropFilter: 'blur(4px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 16
        }}
        onClick={() => setModalExportarOC(false)}
      >
        <div
          className="modal-exportar-oc-dialog"
          style={{
            background: '#FFFFFF',
            color: '#111827',
            width: '100%',
            maxWidth: 780,
            maxHeight: '92vh',
            overflowY: 'auto',
            borderRadius: 8,
            boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.5)',
            display: 'flex',
            flexDirection: 'column'
          }}
          onClick={e => e.stopPropagation()}
        >
          {/* Barra de Ações Superior (Não sai na impressão) */}
          <div
            className="no-print"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '12px 18px',
              borderBottom: '1px solid #E5E7EB',
              background: '#F9FAFB'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <Printer size={16} color="#374151" />
              <strong style={{ fontSize: 13, color: '#111827' }}>Ordem de Compra Oficial</strong>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <button
                type="button"
                onClick={handleCopiarOCWhatsApp}
                style={{
                  background: copiadoWhats ? '#10B981' : '#2563EB',
                  color: '#FFF',
                  border: 'none',
                  borderRadius: 4,
                  padding: '6px 12px',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6
                }}
                title="Copiar texto pronto para envio via WhatsApp"
              >
                {copiadoWhats ? <Check size={13} /> : <Copy size={13} />}
                <span>{copiadoWhats ? 'Copiado p/ WhatsApp' : 'Copiar p/ WhatsApp'}</span>
              </button>

              <button
                type="button"
                onClick={handleImprimirOC}
                style={{
                  background: '#111827',
                  color: '#FFF',
                  border: 'none',
                  borderRadius: 4,
                  padding: '6px 12px',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6
                }}
                title="Imprimir ou Salvar em PDF"
              >
                <Printer size={13} />
                <span>Imprimir / Salvar PDF</span>
              </button>

              <button
                type="button"
                onClick={() => setModalExportarOC(false)}
                style={{
                  background: 'transparent',
                  border: '1px solid #D1D5DB',
                  color: '#4B5563',
                  borderRadius: 4,
                  padding: '6px 10px',
                  fontSize: 12,
                  cursor: 'pointer'
                }}
                title="Fechar visualização"
              >
                <X size={15} />
              </button>
            </div>
          </div>

          {/* Indicador de sincronização dgenny (não sai na impressão) */}
          {sincronizandoDgennyOC && (
            <div className="no-print" style={{ padding: '7px 18px', background: '#EFF6FF', borderBottom: '1px solid #BFDBFE', color: '#1E40AF', fontSize: 11.5, fontWeight: 700 }}>
              ⏳ Buscando preços unitários da cotação dgenny...
            </div>
          )}

          {/* Aviso rápido (não sai na impressão) se houver itens sem preço unitário */}
          {!sincronizandoDgennyOC && itensChecklist.some(chk => resolverPrecoItemOC(chk, itensChecklist.length, valorCardEfetivo).unitario === null) && (
            <div
              className="no-print"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
                padding: '8px 18px',
                background: '#FFFBEB',
                borderBottom: '1px solid #FDE68A',
                color: '#92400E',
                fontSize: 11.5
              }}
            >
              <span>💡 Alguns itens ainda estão sem <strong>Preço Unitário</strong>. Preencha na aba Checklist para sair na OC.</span>
              <button
                type="button"
                onClick={() => {
                  setModalExportarOC(false)
                  setTabAtiva('checklist')
                }}
                style={{
                  background: '#F59E0B',
                  color: '#111827',
                  border: 'none',
                  borderRadius: 4,
                  padding: '4px 10px',
                  fontSize: 11,
                  fontWeight: 800,
                  cursor: 'pointer',
                  whiteSpace: 'nowrap'
                }}
              >
                Preencher Preços
              </button>
            </div>
          )}

          {/* Folha de Impressão (id="area-ordem-compra") */}
          <div id="area-ordem-compra" style={{ padding: '32px 36px', background: '#FFFFFF', color: '#111827', fontFamily: 'Arial, sans-serif' }}>
            <style>{`
              @media print {
                @page {
                  size: A4 portrait;
                  margin: 10mm 12mm 10mm 12mm;
                }
                * {
                  box-sizing: border-box;
                  -webkit-print-color-adjust: exact !important;
                  print-color-adjust: exact !important;
                }
                html, body {
                  background: #FFFFFF !important;
                  color: #111827 !important;
                  width: 100% !important;
                  height: auto !important;
                  margin: 0 !important;
                  padding: 0 !important;
                  overflow: visible !important;
                }
                .no-print {
                  display: none !important;
                }
                body * {
                  visibility: hidden !important;
                }
                .modal-exportar-oc-backdrop,
                .modal-exportar-oc-dialog,
                #area-ordem-compra,
                #area-ordem-compra * {
                  visibility: visible !important;
                }
                .modal-exportar-oc-backdrop {
                  position: static !important;
                  inset: auto !important;
                  background: transparent !important;
                  padding: 0 !important;
                  margin: 0 !important;
                  display: block !important;
                  overflow: visible !important;
                  z-index: auto !important;
                }
                .modal-exportar-oc-dialog {
                  position: static !important;
                  max-height: none !important;
                  max-width: 100% !important;
                  width: 100% !important;
                  overflow: visible !important;
                  box-shadow: none !important;
                  border: none !important;
                  padding: 0 !important;
                  margin: 0 !important;
                  display: block !important;
                  background: transparent !important;
                }
                #area-ordem-compra {
                  position: static !important;
                  width: 100% !important;
                  padding: 0 !important;
                  margin: 0 !important;
                  overflow: visible !important;
                  background: #FFFFFF !important;
                  color: #111827 !important;
                }
                .bloco-assinatura-oc {
                  page-break-inside: avoid !important;
                  break-inside: avoid !important;
                }
              }
            `}</style>

            {/* Cabeçalho Oficial */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', borderBottom: '2px solid #111827', paddingBottom: 14, marginBottom: 14 }}>
              <div>
                <h2 style={{ margin: 0, fontSize: 18, fontWeight: 900, letterSpacing: -0.5, color: '#111827' }}>
                  JWA S.A. — ENGENHARIA & CONSTRUÇÃO
                </h2>
                <div style={{ fontSize: 11, color: '#374151', marginTop: 2, fontWeight: 700 }}>
                  CNPJ: 37.995.880/0001-93 · IE: 129.424.849.110
                </div>
                <div style={{ fontSize: 10, color: '#4B5563', marginTop: 1 }}>
                  Rua Serra de Botucatu nº 878 – Sala 1503 - Vla Gomes Cardim – São Paulo – SP – CEP: 03.317-000
                </div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div style={{ fontSize: 13, fontWeight: 900, color: '#111827' }}>
                  ORDEM DE COMPRA
                </div>
                <div style={{ fontSize: 14, fontWeight: 800, color: '#2563EB', fontFamily: 'monospace' }}>
                  {item.codigo || ('OC-' + item.id.slice(0, 8).toUpperCase())}
                </div>
                <div style={{ fontSize: 10.5, color: '#6B7280', marginTop: 2 }}>
                  Emissão: {new Date().toLocaleDateString('pt-BR')}
                </div>
              </div>
            </div>

            {/* Quadro Oficial de Dados de Faturamento (JWA S.A.) */}
            <div style={{ background: '#EFF6FF', border: '1px solid #BFDBFE', borderRadius: 6, padding: '8px 12px', marginBottom: 14, fontSize: 10.5, color: '#1E3A8A' }}>
              <div style={{ fontWeight: 900, textTransform: 'uppercase', fontSize: 10, marginBottom: 3, color: '#1D4ED8' }}>
                🏢 Dados para Faturamento (Emissão de Nota Fiscal e Boleto)
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8, color: '#111827' }}>
                <div><strong>RAZÃO SOCIAL:</strong> JWA S.A.</div>
                <div><strong>CNPJ:</strong> 37.995.880/0001-93</div>
                <div><strong>INSCRIÇÃO ESTADUAL:</strong> 129.424.849.110</div>
              </div>
              <div style={{ marginTop: 3, color: '#111827' }}>
                <strong>ENDEREÇO:</strong> RUA SERRA DE BOTUCATU Nº 878 – SALA 1503 - VLA GOMES CARDIM – SÃO PAULO – SP – CEP: 03.317-000
              </div>
              <div style={{ marginTop: 4, paddingTop: 4, borderTop: '1px dashed #93C5FD', fontSize: 9.5, fontWeight: 800, color: '#1E40AF' }}>
                🔒 SEGURANÇA FINANCEIRA: Pagamentos da JWA S.A. são efetuados exclusivamente para conta/PIX/boleto de titularidade do mesmo CNPJ oficial do fornecedor contratado.
              </div>
            </div>

            {/* Grid de Informações da Compra */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, background: '#F9FAFB', border: '1px solid #E5E7EB', borderRadius: 6, padding: 12, marginBottom: 18, fontSize: 11.5, color: '#111827' }}>
              <div>
                <div style={{ color: '#4B5563', fontSize: 10, textTransform: 'uppercase', fontWeight: 800 }}>Obra / Destino:</div>
                <strong style={{ color: '#111827', fontSize: 12, display: 'block' }}>
                  {item.obra_nome_manual || obras.find(o => o.id === item.obra_id)?.nome || 'Não informada'}
                </strong>
                {obras.find(o => o.id === item.obra_id)?.endereco && (
                  <div style={{ color: '#374151', fontSize: 10.5, marginTop: 2 }}>
                    📍 {obras.find(o => o.id === item.obra_id)?.endereco}
                  </div>
                )}
              </div>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                  <div style={{ color: '#4B5563', fontSize: 10, textTransform: 'uppercase', fontWeight: 800 }}>Fornecedor:</div>
                  <button
                    type="button"
                    className="no-print"
                    onClick={() => {
                      setNovoVendedorNome(vendedorNomeEfetivo)
                      setNovoVendedorTelefone(vendedorTelefoneEfetivo)
                      setEditandoVendedorOC(prev => !prev)
                    }}
                    style={{
                      background: '#EFF6FF',
                      border: '1px solid #BFDBFE',
                      color: '#1D4ED8',
                      borderRadius: 4,
                      padding: '1px 7px',
                      fontSize: 9.5,
                      fontWeight: 700,
                      cursor: 'pointer'
                    }}
                    title="Informar ou editar nome e telefone do vendedor na OC"
                  >
                    ✏️ {editandoVendedorOC ? 'Fechar' : 'Editar Vendedor'}
                  </button>
                </div>
                <strong style={{ color: '#111827', fontSize: 12, display: 'block' }}>
                  {item.fornecedor || 'A definir'}
                </strong>
                {fornecedorCadastradoMatch?.cnpj && (
                  <div style={{ color: '#374151', fontSize: 10.5, marginTop: 2 }}>
                    CNPJ: {fornecedorCadastradoMatch.cnpj}
                  </div>
                )}
                <div style={{ color: '#111827', fontSize: 10.5, marginTop: 4, paddingTop: 4, borderTop: '1px dashed #D1D5DB' }}>
                  <div>
                    <strong style={{ color: '#4B5563', textTransform: 'uppercase', fontSize: 9.5 }}>Vendedor (Tratativa): </strong>
                    <span style={{ fontWeight: 800 }}>{vendedorNomeEfetivo || 'Não informado'}</span>
                  </div>
                  <div style={{ marginTop: 1 }}>
                    <strong style={{ color: '#4B5563', textTransform: 'uppercase', fontSize: 9.5 }}>Tel / WhatsApp Vendedor: </strong>
                    <span style={{ fontWeight: 800 }}>{vendedorTelefoneEfetivo || 'Não informado'}</span>
                  </div>
                </div>
                {editandoVendedorOC && (
                  <div className="no-print" style={{ marginTop: 6, paddingTop: 6, borderTop: '1px solid #BFDBFE', display: 'flex', flexDirection: 'column', gap: 5 }}>
                    <input
                      value={novoVendedorNome}
                      onChange={e => setNovoVendedorNome(e.target.value)}
                      placeholder="Nome do vendedor..."
                      style={{ width: '100%', background: '#FFF', border: '1px solid #2563EB', color: '#111827', fontSize: 11, padding: '4px 7px', borderRadius: 4, outline: 'none' }}
                    />
                    <div style={{ display: 'flex', gap: 5 }}>
                      <input
                        value={novoVendedorTelefone}
                        onChange={e => setNovoVendedorTelefone(e.target.value)}
                        placeholder="Telefone / WhatsApp..."
                        style={{ flex: 1, background: '#FFF', border: '1px solid #2563EB', color: '#111827', fontSize: 11, padding: '4px 7px', borderRadius: 4, outline: 'none' }}
                        onKeyDown={e => {
                          if (e.key === 'Enter') handleSalvarVendedorOC(novoVendedorNome, novoVendedorTelefone)
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => handleSalvarVendedorOC(novoVendedorNome, novoVendedorTelefone)}
                        style={{ background: '#2563EB', color: '#FFF', border: 'none', borderRadius: 4, padding: '4px 10px', fontSize: 10.5, fontWeight: 800, cursor: 'pointer' }}
                      >
                        Salvar
                      </button>
                    </div>
                  </div>
                )}
              </div>
              <div>
                <div style={{ color: '#4B5563', fontSize: 10, textTransform: 'uppercase', fontWeight: 800 }}>Solicitante / Origem:</div>
                <span style={{ color: '#111827', fontWeight: 700 }}>{item.solicitante || 'Não informado'}</span>
              </div>
              <div>
                <div style={{ color: '#4B5563', fontSize: 10, textTransform: 'uppercase', fontWeight: 800 }}>Responsável:</div>
                <span style={{ color: '#111827', fontWeight: 700 }}>{item.responsavel_nome || 'Não informado'}</span>
              </div>
              <div>
                <div style={{ color: '#4B5563', fontSize: 10, textTransform: 'uppercase', fontWeight: 800 }}>Previsão de Entrega:</div>
                <span style={{ color: '#111827', fontWeight: 800 }}>
                  {item.data_previsao_entrega ? new Date(item.data_previsao_entrega + 'T00:00:00').toLocaleDateString('pt-BR') : 'A combinar'}
                </span>
              </div>
              <div>
                <div style={{ color: '#4B5563', fontSize: 10, textTransform: 'uppercase', fontWeight: 800 }}>Vencimento / Pagamento:</div>
                <span style={{ color: '#111827', fontWeight: 800 }}>
                  {item.data_vencimento ? new Date(item.data_vencimento + 'T00:00:00').toLocaleDateString('pt-BR') : 'A combinar'}
                </span>
              </div>
            </div>

            {/* Tabela de Itens e Materiais Solicitados */}
            <div style={{ marginBottom: 18 }}>
              <div style={{ fontSize: 11, fontWeight: 800, textTransform: 'uppercase', color: '#111827', marginBottom: 6 }}>
                Materiais Solicitados
              </div>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11, color: '#111827', background: '#FFFFFF' }}>
                <thead>
                  <tr style={{ background: '#F3F4F6', borderBottom: '1px solid #D1D5DB', textAlign: 'left', color: '#111827' }}>
                    <th style={{ padding: '7px 6px', width: 28, color: '#111827', fontWeight: 800 }}>#</th>
                    <th style={{ padding: '7px 8px', color: '#111827', fontWeight: 800 }}>Descrição do Material</th>
                    <th style={{ padding: '7px 6px', textAlign: 'center', width: 62, color: '#111827', fontWeight: 800 }}>Qtd</th>
                    <th style={{ padding: '7px 6px', textAlign: 'center', width: 48, color: '#111827', fontWeight: 800 }}>Unid.</th>
                    <th style={{ padding: '7px 8px', textAlign: 'right', width: 92, color: '#111827', fontWeight: 800 }}>Preço Unit.</th>
                    <th style={{ padding: '7px 8px', textAlign: 'right', width: 96, color: '#111827', fontWeight: 800 }}>Subtotal</th>
                    <th style={{ padding: '7px 6px', textAlign: 'center', width: 72, color: '#111827', fontWeight: 800 }}>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {itensChecklist.length > 0 ? (
                    itensChecklist.map((chk, idx) => {
                      const { unitario, subtotal } = resolverPrecoItemOC(chk, itensChecklist.length, valorCardEfetivo)
                      return (
                        <tr key={chk.id} style={{ borderBottom: '1px solid #E5E7EB', background: '#FFFFFF', color: '#111827' }}>
                          <td style={{ padding: '7px 6px', color: '#374151', fontWeight: 700 }}>{idx + 1}</td>
                          <td style={{ padding: '7px 8px', fontWeight: 800, color: '#111827' }}>{chk.descricao}</td>
                          <td style={{ padding: '7px 6px', textAlign: 'center', fontWeight: 900, color: '#111827' }}>{Number(parseNumeroBR(chk.qtd_pedida)).toLocaleString('pt-BR', { maximumFractionDigits: 4 })}</td>
                          <td style={{ padding: '7px 6px', textAlign: 'center', fontWeight: 700, color: '#374151' }}>{chk.unidade}</td>
                          <td style={{ padding: '7px 8px', textAlign: 'right', fontWeight: 700, fontFamily: 'monospace', color: unitario !== null ? '#111827' : '#9CA3AF', whiteSpace: 'nowrap' }}>
                            {unitario !== null ? formatBRL(unitario) : '—'}
                          </td>
                          <td style={{ padding: '7px 8px', textAlign: 'right', fontWeight: 900, fontFamily: 'monospace', color: subtotal !== null ? '#065F46' : '#9CA3AF', whiteSpace: 'nowrap' }}>
                            {subtotal !== null ? formatBRL(subtotal) : '—'}
                          </td>
                          <td style={{ padding: '7px 6px', textAlign: 'center', color: '#111827' }}>
                            <span style={{
                              fontSize: 9,
                              fontWeight: 800,
                              textTransform: 'uppercase',
                              padding: '2px 5px',
                              borderRadius: 3,
                              background: chk.status === 'entregue' ? '#D1FAE5' : chk.status === 'comprado' ? '#DBEAFE' : chk.status === 'parcial' ? '#FEF3C7' : '#E5E7EB',
                              color: chk.status === 'entregue' ? '#065F46' : chk.status === 'comprado' ? '#1E40AF' : chk.status === 'parcial' ? '#92400E' : '#1F2937'
                            }}>
                              {chk.status}
                            </span>
                          </td>
                        </tr>
                      )
                    })
                  ) : (
                    (() => {
                      const qtdFallback = parseNumeroBR(item.quantidade) || 1
                      const valTotalFallback = valorCardEfetivo && valorCardEfetivo > 0 ? valorCardEfetivo : null
                      const unitFallback = valTotalFallback !== null ? valTotalFallback / qtdFallback : null
                      return (
                        <tr style={{ borderBottom: '1px solid #E5E7EB', background: '#FFFFFF', color: '#111827' }}>
                          <td style={{ padding: '7px 6px', color: '#374151', fontWeight: 700 }}>1</td>
                          <td style={{ padding: '7px 8px', fontWeight: 800, color: '#111827' }}>{item.titulo}</td>
                          <td style={{ padding: '7px 6px', textAlign: 'center', fontWeight: 900, color: '#111827' }}>{item.quantidade || '1'}</td>
                          <td style={{ padding: '7px 6px', textAlign: 'center', fontWeight: 700, color: '#374151' }}>{item.unidade || 'un'}</td>
                          <td style={{ padding: '7px 8px', textAlign: 'right', fontWeight: 700, fontFamily: 'monospace', color: unitFallback !== null ? '#111827' : '#9CA3AF', whiteSpace: 'nowrap' }}>
                            {unitFallback !== null ? formatBRL(unitFallback) : '—'}
                          </td>
                          <td style={{ padding: '7px 8px', textAlign: 'right', fontWeight: 900, fontFamily: 'monospace', color: valTotalFallback !== null ? '#065F46' : '#9CA3AF', whiteSpace: 'nowrap' }}>
                            {valTotalFallback !== null ? formatBRL(valTotalFallback) : '—'}
                          </td>
                          <td style={{ padding: '7px 6px', textAlign: 'center', color: '#111827' }}>
                            <span style={{ fontSize: 9, fontWeight: 800, textTransform: 'uppercase', padding: '2px 5px', borderRadius: 3, background: '#DBEAFE', color: '#1E40AF' }}>
                              {item.status}
                            </span>
                          </td>
                        </tr>
                      )
                    })()
                  )}
                </tbody>
              </table>
            </div>

            {/* Total Financeiro Sempre Visível */}
            {(() => {
              const somaItensOC = itensChecklist.reduce((acc, c) => acc + (resolverPrecoItemOC(c, itensChecklist.length, null).subtotal || 0), 0)
              const valorTotalOC = valorCardEfetivo && valorCardEfetivo > 0 ? valorCardEfetivo : somaItensOC
              return (
                <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: 10, background: '#ECFDF5', border: '1px solid #A7F3D0', borderRadius: 6, padding: '10px 14px', marginBottom: 14 }}>
                  <span style={{ fontSize: 12, fontWeight: 800, color: '#065F46', textTransform: 'uppercase' }}>Valor Total da Ordem de Compra:</span>
                  <span style={{ fontSize: 15, fontWeight: 900, color: '#047857', fontFamily: 'monospace' }}>
                    {valorTotalOC > 0 ? formatBRL(valorTotalOC) : 'Em cotação / A definir'}
                  </span>
                </div>
              )
            })()}

            {/* Quadro Oficial de Condições de Compra e Pagamento na OC */}
            <div style={{ background: '#F8FAFC', border: '1.5px solid #CBD5E1', borderRadius: 6, padding: '10px 14px', marginBottom: 14, color: '#111827' }}>
              <div style={{ fontSize: 10.5, fontWeight: 900, textTransform: 'uppercase', color: '#1E293B', borderBottom: '1px solid #E2E8F0', paddingBottom: 4, marginBottom: 8, letterSpacing: 0.3 }}>
                💳 Condições Comerciais, Pagamento e Frete
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1.4fr 1fr 1fr', gap: 10, fontSize: 11 }}>
                <div>
                  <span style={{ color: '#475569', fontSize: 9.5, fontWeight: 800, textTransform: 'uppercase', display: 'block' }}>Condição / Prazo de Pagamento:</span>
                  <strong style={{ color: '#0F172A', fontSize: 11.5 }}>{condicaoCompraEfetiva || 'Conforme negociado'}</strong>
                </div>
                <div>
                  <span style={{ color: '#475569', fontSize: 9.5, fontWeight: 800, textTransform: 'uppercase', display: 'block' }}>Forma de Pagamento:</span>
                  <strong style={{ color: '#0F172A', fontSize: 11.5 }}>{item.forma_pagamento || 'PIX / Boleto'}</strong>
                </div>
                <div>
                  <span style={{ color: '#475569', fontSize: 9.5, fontWeight: 800, textTransform: 'uppercase', display: 'block' }}>Modalidade de Frete:</span>
                  <strong style={{ color: '#0F172A', fontSize: 11.5 }}>{item.tipo_frete || 'CIF (Entrega na Obra)'}</strong>
                </div>
              </div>
              {item.observacoes_oc && (
                <div style={{ marginTop: 8, paddingTop: 6, borderTop: '1px dashed #CBD5E1', fontSize: 11, color: '#1E293B' }}>
                  <strong style={{ textTransform: 'uppercase', fontSize: 9.5, color: '#475569' }}>Observações / Acordo Comercial: </strong>
                  <span style={{ fontWeight: 700 }}>{item.observacoes_oc}</span>
                </div>
              )}
            </div>

            {/* Instruções / Observações (Editável direto na OC, botões ocultos na impressão) */}
            <div style={{ fontSize: 10.5, color: '#4B5563', border: '1px dashed #D1D5DB', borderRadius: 4, padding: '8px 12px', marginBottom: 30 }}>
              <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 }}>
                <div style={{ flex: 1 }}>
                  <strong>Instruções de Entrega:</strong>{' '}
                  <span>{instrucoesEntregaEfetiva}</span>
                </div>
                <button
                  type="button"
                  className="no-print"
                  onClick={() => {
                    setNovaInstrucoesOC(instrucoesEntregaEfetiva)
                    setEditandoInstrucoesOC(prev => !prev)
                  }}
                  style={{
                    background: '#F3F4F6',
                    border: '1px solid #D1D5DB',
                    color: '#1F2937',
                    borderRadius: 4,
                    padding: '2px 8px',
                    fontSize: 10,
                    fontWeight: 700,
                    cursor: 'pointer',
                    whiteSpace: 'nowrap',
                    flexShrink: 0
                  }}
                  title="Editar texto de Instruções de Entrega desta Ordem de Compra"
                >
                  ✏️ {editandoInstrucoesOC ? 'Fechar' : 'Editar'}
                </button>
              </div>

              {editandoInstrucoesOC && (
                <div className="no-print" style={{ marginTop: 8, paddingTop: 8, borderTop: '1px solid #E5E7EB', display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <input
                    value={novaInstrucoesOC}
                    onChange={e => setNovaInstrucoesOC(e.target.value)}
                    placeholder="Digite as instruções de entrega desta OC..."
                    autoFocus
                    style={{
                      flex: 1,
                      minWidth: 240,
                      background: '#FFFFFF',
                      border: '1.5px solid #2563EB',
                      color: '#111827',
                      fontSize: 11,
                      padding: '5px 8px',
                      borderRadius: 4,
                      outline: 'none'
                    }}
                    onKeyDown={e => {
                      if (e.key === 'Enter') handleSalvarInstrucoesOC(novaInstrucoesOC)
                      if (e.key === 'Escape') setEditandoInstrucoesOC(false)
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => handleSalvarInstrucoesOC(novaInstrucoesOC)}
                    style={{ background: '#2563EB', color: '#FFFFFF', border: 'none', borderRadius: 4, padding: '5px 12px', fontSize: 11, fontWeight: 800, cursor: 'pointer' }}
                  >
                    Salvar na OC
                  </button>
                  {instrucoesEntregaSalva && (
                    <button
                      type="button"
                      onClick={() => handleSalvarInstrucoesOC(null)}
                      style={{ background: '#F3F4F6', color: '#374151', border: '1px solid #D1D5DB', borderRadius: 4, padding: '5px 10px', fontSize: 10.5, fontWeight: 700, cursor: 'pointer' }}
                    >
                      Restaurar Padrão
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Assinatura Eletrônica & Autenticação por Login (Dispensa assinatura manual) */}
            {(() => {
              const hist = Array.isArray(item.historico_atividades) ? item.historico_atividades : []
              const aprovAct = hist.find((a: any) => a.acao === 'aprovacao_compra' || a.acao === 'aprovacao_sem_financeiro' || a.acao === 'aprovacao_compra_diretoria' || a.acao === 'assinatura_exportacao_oc')
              const recebAct = hist.find((a: any) => a.acao === 'recebimento_obra' || (a.acao === 'mudanca_etapa' && a.para === 'Entregue'))
              const assinanteCompra = aprovAct?.autor_nome || autorAtual
              const dataAssinaturaCompra = aprovAct?.data ? new Date(aprovAct.data).toLocaleString('pt-BR') : new Date().toLocaleString('pt-BR')
              const hashAutenticacao = `JWA-${item.id.slice(0, 6).toUpperCase()}-${(colaboradorAtivo?.id || 'AUTH').slice(0, 4).toUpperCase()}`

              return (
                <div id="bloco-assinatura-oc" className="bloco-assinatura-oc" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20, marginTop: 22, pageBreakInside: 'avoid', breakInside: 'avoid' }}>
                  {/* Coluna 1: Assinatura Digital de Emissão / Aprovação pelo Login */}
                  <div style={{ background: '#F0FDF4', border: '2px solid #16A34A', borderRadius: 6, padding: '10px 14px', color: '#111827', WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
                      <span style={{ fontSize: 9.5, fontWeight: 900, color: '#15803D', textTransform: 'uppercase', letterSpacing: 0.4 }}>
                        ✔ Assinado Digitalmente (Login JWA)
                      </span>
                      <span style={{ fontSize: 8.5, fontFamily: 'monospace', fontWeight: 800, color: '#166534', background: '#DCFCE7', padding: '1px 5px', borderRadius: 3 }}>
                        {hashAutenticacao}
                      </span>
                    </div>
                    <div style={{ fontSize: 11.5, fontWeight: 900, color: '#111827' }}>
                      {assinanteCompra}
                    </div>
                    <div style={{ fontSize: 10, color: '#374151', marginTop: 2 }}>
                      <strong>Exportado / Emitido por:</strong> {autorAtual} {colaboradorAtivo?.email ? `(${colaboradorAtivo.email})` : ''}
                    </div>
                    <div style={{ fontSize: 9.5, color: '#4B5563', marginTop: 2 }}>
                      Data/Hora da Autenticação: <strong>{dataAssinaturaCompra}</strong>
                    </div>
                    <div style={{ fontSize: 8.5, color: '#15803D', marginTop: 4, fontWeight: 700 }}>
                      Documento validado eletronicamente via sessão autenticada no Sistema JWA Engenharia. Dispensa assinatura física.
                    </div>
                  </div>

                  {/* Coluna 2: Conferência / Recebimento no Canteiro */}
                  <div style={{ background: '#F9FAFB', border: '1px solid #D1D5DB', borderRadius: 6, padding: '10px 14px', color: '#111827', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                    <div>
                      <span style={{ fontSize: 9.5, fontWeight: 900, color: '#374151', textTransform: 'uppercase', display: 'block', marginBottom: 4 }}>
                        Conferência & Recebimento no Canteiro
                      </span>
                      {recebAct ? (
                        <>
                          <div style={{ fontSize: 11.5, fontWeight: 900, color: '#111827' }}>
                            ✔ Recebido por: {recebAct.autor_nome}
                          </div>
                          <div style={{ fontSize: 10, color: '#374151', marginTop: 2 }}>
                            Conferido digitalmente em: <strong>{new Date(recebAct.data).toLocaleString('pt-BR')}</strong>
                          </div>
                        </>
                      ) : (
                        <>
                          <div style={{ fontSize: 11, fontWeight: 700, color: '#111827' }}>
                            Responsável Obra: {item.responsavel_nome || 'Responsável / Almoxarifado'}
                          </div>
                          <div style={{ fontSize: 10, color: '#4B5563', marginTop: 2 }}>
                            Status atual na esteira: <strong>{item.status}</strong>
                          </div>
                        </>
                      )}
                    </div>
                    <div style={{ borderTop: '1px dashed #D1D5DB', paddingTop: 6, marginTop: 8, fontSize: 9, color: '#6B7280' }}>
                      Conferência vinculada ao pedido {item.codigo || ('OC-' + item.id.slice(0, 8).toUpperCase())} — JWA Engenharia
                    </div>
                  </div>
                </div>
              )
            })()}
          </div>
        </div>
      </div>
    )}
  </>
  )
}
