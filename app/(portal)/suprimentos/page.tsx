'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Package,
  ShoppingCart,
  Truck,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Building2,
  DollarSign,
  Filter,
  Plus,
  Search,
  FileText,
  Check,
  ExternalLink,
  UploadCloud,
  X,
  ChevronRight,
  Eye,
  Trash2,
  Edit3,
  Layers,
  Settings2,
  ArrowRight,
  TrendingUp,
  RefreshCw,
  Building,
  Calendar,
  User,
  ShieldCheck,
  FileCheck2,
  CheckSquare,
  MessageSquare,
  Paperclip,
  Share2,
  Bot,
  GripVertical,
  Archive,
  ArchiveRestore,
  ChevronLeft,
  Minimize2,
  Wrench,
  HardHat,
  FileSpreadsheet,
  Info
} from 'lucide-react'
import { PageTitle } from '@/components/PageTitle'
import { toast } from '@/components/Toast'
import { DateInput } from '@/components/DateInput'
import { supabase } from '@/lib/supabase'
import { C } from '@/lib/tokens'
import { useRealtimeSync } from '@/hooks/useRealtimeSync'
import { useConfirm } from '@/hooks/useConfirm'
import { NotificationCenter } from '@/components/NotificationCenter'
import { SuprimentoCardDrawer, ColaboradorOption, isVictorAjame } from '@/components/SuprimentoCardDrawer'
import { isFornecedorBloqueado, getMotivoBloqueioFornecedor } from '@/lib/fornecedor-status'
import { analisarRiscoCompra } from '@/lib/antifraude'

// ─── TIPOS ───────────────────────────────────────────────────────────────────

export interface MedicaoMensalContrato {
  id: string
  mes_indice: number
  mes_ano: string
  valor_previsto: number
  valor_medido?: number | null
  status: 'previsto' | 'medido' | 'pago'
  nota_fiscal?: string | null
  pago_em?: string | null
  observacao?: string | null
}

export interface SuprimentoItem {
  id: string
  codigo?: string | null
  obra_id: string | null
  obra_nome_manual?: string | null
  titulo: string
  quantidade: string | null
  unidade: string | null
  fornecedor: string | null
  valor: number | null
  status: 'Solicitado' | 'Em Cotação' | 'Aprovação' | 'Em Trânsito' | 'Entregue' | 'Arquivado'
  data_vencimento: string | null
  solicitante: string | null
  prioridade: 'baixa' | 'media' | 'alta' | 'urgente'
  created_at: string
  responsavel_id?: string | null
  responsavel_nome?: string | null
  proximo_responsavel_id?: string | null
  proximo_responsavel_nome?: string | null
  itens_checklist?: any[]
  chat_mensagens?: any[]
  historico_atividades?: any[]
  anexos?: any[]
  data_previsao_entrega?: string | null
  condicao_pagamento?: string | null
  forma_pagamento?: string | null
  tipo_frete?: string | null
  observacoes_oc?: string | null
  // Extensões de Contratos (Serviços & Locações com Acompanhamento Mensal)
  tipo_demanda?: 'material' | 'servico' | 'locacao'
  empresa_id?: string | null
  empresa_nome?: string | null
  data_inicio?: string | null
  data_termino?: string | null
  valor_mensal?: number | null
  acompanhamento_mensal?: MedicaoMensalContrato[]
  contrato_encerrado?: boolean
  contrato_encerrado_em?: string | null
  contrato_encerrado_motivo?: string | null
  dados_contrato?: any
}
// ─── HELPERS DE CONTRATOS & SERVIÇOS/LOCAÇÕES ───────────────────────────────

function parseMoedaBR(val: string | number | null | undefined): number {
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0
  if (!val) return 0
  const str = String(val).replace(/R\$/gi, '').replace(/\s/g, '').trim()
  if (!str) return 0
  let normalized = str
  if (str.includes(',')) {
    normalized = str.replace(/\./g, '').replace(',', '.')
  } else if (/^\d{1,3}(\.\d{3})+$/.test(str)) {
    normalized = str.replace(/\./g, '')
  }
  const num = parseFloat(normalized)
  return Number.isFinite(num) ? num : 0
}

export function matchesAba(tipo: 'material' | 'servico' | 'locacao', aba: 'materiais' | 'servicos' | 'locacoes'): boolean {
  if (aba === 'materiais') return tipo === 'material'
  if (aba === 'servicos') return tipo === 'servico'
  if (aba === 'locacoes') return tipo === 'locacao'
  return true
}

export function getTipoDemanda(item: Partial<SuprimentoItem> | null | undefined): 'material' | 'servico' | 'locacao' {
  if (!item) return 'material'
  if (item.tipo_demanda === 'servico' || item.tipo_demanda === 'locacao' || item.tipo_demanda === 'material') {
    return item.tipo_demanda
  }
  if (item.dados_contrato?.tipo_demanda) {
    return item.dados_contrato.tipo_demanda
  }
  // Auto-detecção inteligente de demandas existentes por título
  const t = (item.titulo || '').toLowerCase()
  if (t.includes('locação') || t.includes('locacao') || t.includes('aluguel') || t.includes('caçamba') || t.includes('cacamba') || t.includes('andaime') || t.includes('betoneira') || t.includes('retroescavadeira') || t.includes('gerador')) {
    return 'locacao'
  }
  if (t.includes('serviço') || t.includes('servico') || t.includes('mão de obra') || t.includes('mao de obra') || t.includes('execução') || t.includes('execucao') || t.includes('montagem') || t.includes('instalação') || t.includes('instalacao') || t.includes('pintura') || t.includes('manutenção') || t.includes('manutencao')) {
    return 'servico'
  }
  return 'material'
}

export function calcularProgressoContrato(item: Partial<SuprimentoItem>) {
  if (item.contrato_encerrado) {
    return {
      labelMes: 'Contrato Encerrado',
      porcentagem: 100,
      corBarra: '#64748B',
      corStatus: '#94A3B8',
      textoStatus: 'Encerrado / Desmobilizado',
      diasRestantes: 0,
      mesAtual: 0,
      totalMeses: 0
    }
  }

  const dtIniStr = item.data_inicio || item.created_at
  if (!dtIniStr) return null

  const dIni = new Date(dtIniStr.slice(0, 10) + 'T00:00:00')
  const agora = new Date()

  // Se não tem data término, projeta 6 meses
  const dFim = item.data_termino
    ? new Date(item.data_termino.slice(0, 10) + 'T23:59:59')
    : new Date(dIni.getFullYear(), dIni.getMonth() + 6, dIni.getDate())

  const diffTotalMs = dFim.getTime() - dIni.getTime()
  const diffDecorridoMs = agora.getTime() - dIni.getTime()
  const diffRestanteMs = dFim.getTime() - agora.getTime()

  const diasRestantes = Math.ceil(diffRestanteMs / (1000 * 60 * 60 * 24))
  
  // Cálculo de meses aproximado
  const totalMeses = Math.max(1, Math.round(diffTotalMs / (1000 * 60 * 60 * 24 * 30.4)))
  const mesesDecorridos = Math.max(1, Math.min(totalMeses, Math.ceil(diffDecorridoMs / (1000 * 60 * 60 * 24 * 30.4))))

  let porcentagem = Math.round((diffDecorridoMs / diffTotalMs) * 100)
  if (isNaN(porcentagem)) porcentagem = 0
  porcentagem = Math.max(0, Math.min(100, porcentagem))

  let corBarra = '#10B981'
  let corStatus = '#10B981'
  let textoStatus = `Em vigência (restam ${diasRestantes} dias)`

  if (diasRestantes <= 0) {
    corBarra = '#EF4444'
    corStatus = '#EF4444'
    textoStatus = 'Vencido / A Renovar'
  } else if (diasRestantes <= 30) {
    corBarra = '#F59E0B'
    corStatus = '#F59E0B'
    textoStatus = `Atenção: restam ${diasRestantes} dias`
  }

  return {
    labelMes: `Mês ${mesesDecorridos} de ${totalMeses}`,
    porcentagem,
    corBarra,
    corStatus,
    textoStatus,
    diasRestantes,
    mesAtual: mesesDecorridos,
    totalMeses
  }
}

export function getColunasPorAba(aba: 'materiais' | 'servicos' | 'locacoes'): Array<{
  id: SuprimentoItem['status']
  nome: string
  descricao: string
  cor: string
  bg: string
  icone: any
}> {
  if (aba === 'servicos') {
    return [
      { id: 'Solicitado', nome: '1. Solicitação da Obra', descricao: 'Escopo solicitado pelo canteiro', cor: '#3B82F6', bg: 'rgba(59, 130, 246, 0.1)', icone: Wrench },
      { id: 'Em Cotação', nome: '2. Cotação de Prestadores', descricao: 'Orçamentos de empreiteiros', cor: '#F59E0B', bg: 'rgba(245, 158, 11, 0.12)', icone: Layers },
      { id: 'Aprovação', nome: '3. Aprovação da Diretoria', descricao: 'Alçada para validar contrato', cor: '#8B5CF6', bg: 'rgba(139, 92, 246, 0.12)', icone: ShieldCheck },
      { id: 'Em Trânsito', nome: '4. Em Execução / Medição', descricao: 'Serviço em andamento na obra', cor: '#06B6D4', bg: 'rgba(6, 182, 212, 0.12)', icone: Clock },
      { id: 'Entregue', nome: '5. Concluído na Obra', descricao: 'Aceite técnico do engenheiro', cor: '#10B981', bg: 'rgba(16, 185, 129, 0.12)', icone: CheckCircle2 },
      { id: 'Arquivado', nome: '6. Arquivados', descricao: 'Contratos finalizados', cor: '#64748B', bg: 'rgba(100, 116, 139, 0.12)', icone: Archive }
    ]
  }
  if (aba === 'locacoes') {
    return [
      { id: 'Solicitado', nome: '1. Solicitação da Obra', descricao: 'Equipamento e período pedido', cor: '#3B82F6', bg: 'rgba(59, 130, 246, 0.1)', icone: HardHat },
      { id: 'Em Cotação', nome: '2. Cotação de Locadoras', descricao: 'Propostas de diária/mês e frete', cor: '#F59E0B', bg: 'rgba(245, 158, 11, 0.12)', icone: Layers },
      { id: 'Aprovação', nome: '3. Aprovação da Diretoria', descricao: 'Alçada para locação', cor: '#8B5CF6', bg: 'rgba(139, 92, 246, 0.12)', icone: ShieldCheck },
      { id: 'Em Trânsito', nome: '4. Em Uso no Canteiro', descricao: 'Máquina/equipamento operando', cor: '#06B6D4', bg: 'rgba(6, 182, 212, 0.12)', icone: Truck },
      { id: 'Entregue', nome: '5. Devolvido / Desmobilizado', descricao: 'Coletado com vistoria de saída', cor: '#10B981', bg: 'rgba(16, 185, 129, 0.12)', icone: CheckCircle2 },
      { id: 'Arquivado', nome: '6. Arquivados', descricao: 'Locações encerradas', cor: '#64748B', bg: 'rgba(100, 116, 139, 0.12)', icone: Archive }
    ]
  }
  return [
    { id: 'Solicitado', nome: '1. Solicitação da Obra', descricao: 'Pedidos abertos no canteiro', cor: '#3B82F6', bg: 'rgba(59, 130, 246, 0.1)', icone: ShoppingCart },
    { id: 'Em Cotação', nome: '2. Em Cotação', descricao: 'Negociação com fornecedores', cor: '#F59E0B', bg: 'rgba(245, 158, 11, 0.12)', icone: Layers },
    { id: 'Aprovação', nome: '3. Aguardando Aprovação', descricao: 'Alçada da diretoria', cor: '#8B5CF6', bg: 'rgba(139, 92, 246, 0.12)', icone: ShieldCheck },
    { id: 'Em Trânsito', nome: '4. Aprovado / Em Trânsito', descricao: 'Lançado no Financeiro', cor: '#06B6D4', bg: 'rgba(6, 182, 212, 0.12)', icone: Truck },
    { id: 'Entregue', nome: '5. Recebido no Canteiro', descricao: 'Conferido com foto/NF', cor: '#10B981', bg: 'rgba(16, 185, 129, 0.12)', icone: CheckCircle2 },
    { id: 'Arquivado', nome: '6. Arquivados', descricao: 'Pedidos finalizados e guardados', cor: '#64748B', bg: 'rgba(100, 116, 139, 0.12)', icone: Archive }
  ]
}


export interface ObraItem {
  id: string
  nome: string
  cliente?: string | null
  endereco?: string | null
}

export interface FornecedorItem {
  id: string
  razao_social: string
  nome_fantasia?: string | null
  cnpj?: string | null
  pix?: string | null
  banco?: string | null
  agencia?: string | null
  conta?: string | null
  telefone?: string | null
  responsavel?: string | null
  endereco?: string | null
  prazo_pagamento?: string | null
  categoria?: string | null
  bloqueado?: boolean | null
  motivo_bloqueio?: string | null
}

export interface ContaVinculada {
  id: string
  status: string
  valor: number
  data_vencimento: string
  pago_em?: string | null
  comprovante_url?: string | null
  observacoes?: string | null
  codigo_sequencial?: number | null
}

export interface MesaPersonalizada {
  id: string
  nome: string
  obra_id?: string
  prioridade?: string
  isDefault?: boolean
}

// ─── ESTILOS BASE ─────────────────────────────────────────────────────────────

const inputStyle: React.CSSProperties = {
  width: '100%',
  background: C.bgCard,
  color: C.ink,
  border: `1px solid ${C.border}`,
  borderRadius: 5,
  padding: '8px 12px',
  outline: 'none',
  fontSize: 12,
  boxSizing: 'border-box'
}

const labelStyle: React.CSSProperties = {
  display: 'block',
  fontSize: 10,
  fontWeight: 800,
  textTransform: 'uppercase',
  letterSpacing: '0.05em',
  color: C.inkSoft,
  marginBottom: 5
}

const btnBase: React.CSSProperties = {
  border: 0,
  borderRadius: 5,
  padding: '8px 14px',
  fontSize: 11,
  fontWeight: 800,
  cursor: 'pointer',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 6,
  transition: 'all 0.15s ease'
}

const COLUNAS_ESTEIRA: Array<{
  id: SuprimentoItem['status']
  nome: string
  descricao: string
  cor: string
  bg: string
  icone: any
}> = [
  { id: 'Solicitado', nome: '1. Solicitação da Obra', descricao: 'Pedidos abertos no canteiro', cor: '#3B82F6', bg: 'rgba(59, 130, 246, 0.1)', icone: ShoppingCart },
  { id: 'Em Cotação', nome: '2. Em Cotação', descricao: 'Negociação com fornecedores', cor: '#F59E0B', bg: 'rgba(245, 158, 11, 0.12)', icone: Layers },
  { id: 'Aprovação', nome: '3. Aguardando Aprovação', descricao: 'Alçada da diretoria', cor: '#8B5CF6', bg: 'rgba(139, 92, 246, 0.12)', icone: ShieldCheck },
  { id: 'Em Trânsito', nome: '4. Aprovado / Em Trânsito', descricao: 'Lançado no Financeiro', cor: '#06B6D4', bg: 'rgba(6, 182, 212, 0.12)', icone: Truck },
  { id: 'Entregue', nome: '5. Recebido no Canteiro', descricao: 'Conferido com foto/NF', cor: '#10B981', bg: 'rgba(16, 185, 129, 0.12)', icone: CheckCircle2 },
  { id: 'Arquivado', nome: '6. Arquivados', descricao: 'Pedidos finalizados e guardados', cor: '#64748B', bg: 'rgba(100, 116, 139, 0.12)', icone: Archive }
]

// ─── COMPONENTE PRINCIPAL ─────────────────────────────────────────────────────

export default function SuprimentosPage() {
  const { confirm, ConfirmDialog } = useConfirm()

  // Estados principais
  const [suprimentos, setSuprimentos] = useState<SuprimentoItem[]>([])
  const [obras, setObras] = useState<ObraItem[]>([])
  const [empresas, setEmpresas] = useState<Array<{ id: string; razao_social: string; nome_fantasia?: string | null }>>([])
  const [fornecedores, setFornecedores] = useState<FornecedorItem[]>([])
  const [colaboradores, setColaboradores] = useState<ColaboradorOption[]>([])
  const [contasVinculadas, setContasVinculadas] = useState<Record<string, ContaVinculada>>({})
  const [loading, setLoading] = useState(true)
  const [colaboradorAtivo, setColaboradorAtivo] = useState<any>(null)
  const podeAprovarPedido = useMemo(() => isVictorAjame(colaboradorAtivo), [colaboradorAtivo])

  // Drawer 360 do Card
  const [drawerItem, setDrawerItem] = useState<SuprimentoItem | null>(null)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [drawerInitialTab, setDrawerInitialTab] = useState<'checklist' | 'dgenny' | 'anexos' | 'chat' | 'historico'>('checklist')

  // Sub-Aba Ativa: Materiais, Serviços ou Locações
  const [abaAtiva, setAbaAtiva] = useState<'materiais' | 'servicos' | 'locacoes'>('materiais')

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search)
      const tabParam = params.get('tab')
      if (tabParam === 'servicos' || tabParam === 'locacoes' || tabParam === 'materiais') {
        setAbaAtiva(tabParam)
      }
    }
  }, [])

  function handleMudarAba(novaAba: 'materiais' | 'servicos' | 'locacoes') {
    setAbaAtiva(novaAba)
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href)
      url.searchParams.set('tab', novaAba)
      window.history.replaceState({}, '', url.toString())
    }
  }

  // Colunas da Esteira dinâmicas com base na Sub-Aba Ativa
  const colunasAtivas = useMemo(() => getColunasPorAba(abaAtiva), [abaAtiva])

  // Mesas e Filtros
  const [mesaAtiva, setMesaAtiva] = useState<string>('todas')
  const [mesasCustom, setMesasCustom] = useState<MesaPersonalizada[]>([])
  const [busca, setBusca] = useState('')
  const [filtroPrioridade, setFiltroPrioridade] = useState('todas')
  const [filtroStatusFinanceiro, setFiltroStatusFinanceiro] = useState('todos')
  const [filtroTipoData, setFiltroTipoData] = useState<'criacao' | 'vencimento' | 'entrega'>('criacao')
  const [filtroPeriodo, setFiltroPeriodo] = useState<string>('todos')
  const [filtroDataInicio, setFiltroDataInicio] = useState<string>('')
  const [filtroDataFim, setFiltroDataFim] = useState<string>('')

  const formatYMDLocal = (d: Date) => {
    const yyyy = d.getFullYear()
    const mm = String(d.getMonth() + 1).padStart(2, '0')
    const dd = String(d.getDate()).padStart(2, '0')
    return `${yyyy}-${mm}-${dd}`
  }

  const aplicarPeriodoRapido = (periodo: string) => {
    setFiltroPeriodo(periodo)
    const hoje = new Date()
    if (periodo === 'todos') {
      setFiltroDataInicio('')
      setFiltroDataFim('')
    } else if (periodo === 'hoje') {
      const ymd = formatYMDLocal(hoje)
      setFiltroDataInicio(ymd)
      setFiltroDataFim(ymd)
    } else if (periodo === '7dias') {
      const ini = new Date(hoje)
      ini.setDate(hoje.getDate() - 6)
      setFiltroDataInicio(formatYMDLocal(ini))
      setFiltroDataFim(formatYMDLocal(hoje))
    } else if (periodo === '30dias') {
      const ini = new Date(hoje)
      ini.setDate(hoje.getDate() - 29)
      setFiltroDataInicio(formatYMDLocal(ini))
      setFiltroDataFim(formatYMDLocal(hoje))
    } else if (periodo === 'mes_atual') {
      const ini = new Date(hoje.getFullYear(), hoje.getMonth(), 1)
      const fim = new Date(hoje.getFullYear(), hoje.getMonth() + 1, 0)
      setFiltroDataInicio(formatYMDLocal(ini))
      setFiltroDataFim(formatYMDLocal(fim))
    } else if (periodo === 'mes_passado') {
      const ini = new Date(hoje.getFullYear(), hoje.getMonth() - 1, 1)
      const fim = new Date(hoje.getFullYear(), hoje.getMonth(), 0)
      setFiltroDataInicio(formatYMDLocal(ini))
      setFiltroDataFim(formatYMDLocal(fim))
    }
  }
  const [visao, setVisao] = useState<'esteira' | 'tabela'>('esteira')
  const [colunaArquivadosRecolhida, setColunaArquivadosRecolhida] = useState<boolean>(true)
  const [buscaArquivados, setBuscaArquivados] = useState<string>('')
  const [limiteArquivados, setLimiteArquivados] = useState<number>(15)

  // Rolagem e Arrastar Esteira (Touch / Mouse Drag-to-Scroll + Setinhas)
  const esteiraRef = useRef<HTMLDivElement>(null)
  const isDraggingScrollRef = useRef(false)
  const startXRef = useRef(0)
  const scrollLeftRef = useRef(0)
  const [isGrabbing, setIsGrabbing] = useState(false)
  const [podeRolarEsquerda, setPodeRolarEsquerda] = useState(false)
  const [podeRolarDireita, setPodeRolarDireita] = useState(true)

  const verificarScroll = useCallback(() => {
    if (!esteiraRef.current) return
    const { scrollLeft, scrollWidth, clientWidth } = esteiraRef.current
    setPodeRolarEsquerda(scrollLeft > 15)
    setPodeRolarDireita(scrollLeft < scrollWidth - clientWidth - 15)
  }, [])

  useEffect(() => {
    const el = esteiraRef.current
    if (!el) return
    verificarScroll()
    el.addEventListener('scroll', verificarScroll, { passive: true })
    window.addEventListener('resize', verificarScroll)
    return () => {
      el.removeEventListener('scroll', verificarScroll)
      window.removeEventListener('resize', verificarScroll)
    }
  }, [verificarScroll, suprimentos, colunaArquivadosRecolhida])

  function rolarEsteira(direcao: 'esquerda' | 'direita') {
    if (!esteiraRef.current) return
    const step = 380
    esteiraRef.current.scrollBy({
      left: direcao === 'esquerda' ? -step : step,
      behavior: 'smooth'
    })
  }

  const handleMouseDownScroll = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement
    // Ignorar se clicou em um botão, input, select ou em um card com draggable="true"
    if (target.closest('button, input, select, textarea, a, [draggable="true"]')) {
      return
    }
    if (!esteiraRef.current) return
    isDraggingScrollRef.current = true
    startXRef.current = e.pageX - esteiraRef.current.offsetLeft
    scrollLeftRef.current = esteiraRef.current.scrollLeft
    setIsGrabbing(true)
  }

  const handleMouseMoveScroll = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!isDraggingScrollRef.current || !esteiraRef.current) return
    e.preventDefault()
    const x = e.pageX - esteiraRef.current.offsetLeft
    const walk = (x - startXRef.current) * 1.3
    esteiraRef.current.scrollLeft = scrollLeftRef.current - walk
  }

  const handleMouseUpOrLeaveScroll = () => {
    if (isDraggingScrollRef.current) {
      isDraggingScrollRef.current = false
      setIsGrabbing(false)
    }
  }

  const handleTouchStartScroll = (e: React.TouchEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement
    if (target.closest('button, input, select, textarea, a, [draggable="true"]')) {
      return
    }
    if (!esteiraRef.current || e.touches.length !== 1) return
    isDraggingScrollRef.current = true
    startXRef.current = e.touches[0].pageX - esteiraRef.current.offsetLeft
    scrollLeftRef.current = esteiraRef.current.scrollLeft
  }

  const handleTouchMoveScroll = (e: React.TouchEvent<HTMLDivElement>) => {
    if (!isDraggingScrollRef.current || !esteiraRef.current || e.touches.length !== 1) return
    const x = e.touches[0].pageX - esteiraRef.current.offsetLeft
    const walk = (x - startXRef.current) * 1.2
    esteiraRef.current.scrollLeft = scrollLeftRef.current - walk
  }

  const handleTouchEndScroll = () => {
    isDraggingScrollRef.current = false
  }

  // Drag and Drop da Esteira
  const [draggingCardId, setDraggingCardId] = useState<string | null>(null)
  const [dragOverCol, setDragOverCol] = useState<SuprimentoItem['status'] | null>(null)
  const justDraggedRef = useRef(false)
  const cardPointerDownRef = useRef<{ id: string; x: number; y: number; time: number } | null>(null)
  const lastDrawerOpenedTimeRef = useRef<number>(0)
  const initialCardOpenedRef = useRef(false)

  const handleAbrirCardDrawer = useCallback((item: SuprimentoItem, tab: 'checklist' | 'dgenny' | 'anexos' | 'chat' | 'historico' = 'checklist') => {
    const now = Date.now()
    if (now - lastDrawerOpenedTimeRef.current < 250) return
    lastDrawerOpenedTimeRef.current = now
    setDrawerInitialTab(tab)
    setDrawerItem(item)
    setDrawerOpen(true)
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href)
      url.searchParams.set('cardId', item.id)
      window.history.replaceState({}, '', url.pathname + url.search)
    }
  }, [])

  const handleFecharDrawer = useCallback(() => {
    setDrawerOpen(false)
    setDrawerItem(null)
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href)
      if (url.searchParams.has('cardId')) {
        url.searchParams.delete('cardId')
        window.history.replaceState({}, '', url.pathname + (url.search ? url.search : ''))
      }
    }
  }, [])

  // Abrir cartão automaticamente ao clicar em uma notificação (mesmo já estando em /suprimentos)
  useEffect(() => {
    if (typeof window === 'undefined') return
    const handleOpenFromNotification = async (e: Event) => {
      const customEvent = e as CustomEvent<{ cardId?: string; tipo?: string }>
      const cardId = customEvent.detail?.cardId
      if (!cardId) return
      const tabDestino = customEvent.detail?.tipo === 'chat_mencao' ? 'chat' : 'checklist'

      const encontrado = suprimentos.find(s => s.id === cardId)
      if (encontrado) {
        handleAbrirCardDrawer(encontrado, tabDestino)
        return
      }

      const { data } = await supabase.from('suprimentos').select('*').eq('id', cardId).single()
      if (data) {
        handleAbrirCardDrawer(data as SuprimentoItem, tabDestino)
      }
    }

    window.addEventListener('open-suprimento-card', handleOpenFromNotification)
    return () => window.removeEventListener('open-suprimento-card', handleOpenFromNotification)
  }, [suprimentos, handleAbrirCardDrawer])

  // Modais
  const [modalNovoOpen, setModalNovoOpen] = useState(false)
  const [modalAprovarOpen, setModalAprovarOpen] = useState(false)
  const [modalReceberOpen, setModalReceberOpen] = useState(false)
  const [modalNovaMesaOpen, setModalNovaMesaOpen] = useState(false)
  const [itemSelecionado, setItemSelecionado] = useState<SuprimentoItem | null>(null)

  // Formulário Novo Pedido / Contrato
  const [novoForm, setNovoForm] = useState({
    codigo: '',
    obra_id: '',
    obra_nome_manual: '',
    titulo: '',
    tipo_demanda: 'material' as 'material' | 'servico' | 'locacao',
    empresa_id: '',
    data_inicio: '',
    data_termino: '',
    valor_mensal: '',
    itens: [
      { id: 'item-1', descricao: '', quantidade: '', unidade: 'un' }
    ],
    fornecedor_id: '',
    valor: '',
    prioridade: 'media' as SuprimentoItem['prioridade'],
    data_vencimento: '',
    responsavel_id: '',
    responsavel_nome: '',
    proximo_responsavel_id: '',
    proximo_responsavel_nome: '',
    status: 'Solicitado' as SuprimentoItem['status'],
    condicao_pagamento: '',
    forma_pagamento: '',
    tipo_frete: '',
    observacoes_oc: ''
  })
  const [salvandoNovo, setSalvandoNovo] = useState(false)

  const handleAdicionarItemForm = () => {
    setNovoForm(prev => ({
      ...prev,
      itens: [...prev.itens, { id: `item-${Date.now()}-${prev.itens.length}`, descricao: '', quantidade: '', unidade: 'un' }]
    }))
  }

  const handleRemoverItemForm = (id: string) => {
    setNovoForm(prev => {
      if (prev.itens.length <= 1) return prev
      return {
        ...prev,
        itens: prev.itens.filter(it => it.id !== id)
      }
    })
  }

  const handleAtualizarItemForm = (id: string, campo: 'descricao' | 'quantidade' | 'unidade', valor: string) => {
    setNovoForm(prev => ({
      ...prev,
      itens: prev.itens.map(it => it.id === id ? { ...it, [campo]: valor } : it)
    }))
  }

  // Criação Rápida Direto na Coluna
  const [colunaCriacaoAtiva, setColunaCriacaoAtiva] = useState<SuprimentoItem['status'] | null>(null)
  const [quickTitulo, setQuickTitulo] = useState('')
  const [quickObraId, setQuickObraId] = useState('')
  const [quickPrioridade, setQuickPrioridade] = useState<SuprimentoItem['prioridade']>('media')
  const [salvandoQuick, setSalvandoQuick] = useState(false)

  // Formulário Aprovação Financeira
  const [aprovForm, setAprovForm] = useState({
    empresa_id: 'eaeedfef-3488-4d74-938f-11a21a5e570a',
    fornecedor_id: '',
    valor_final: '',
    data_vencimento: '',
    condicao_pagamento: '28 dias',
    forma_pagamento: '',
    tipo_frete: 'CIF (Entrega na Obra)',
    observacoes_oc: '',
    anexo_file: null as File | null,
    anexo_url: '',
    anexos_selecionados_urls: [] as string[],
    lancar_financeiro: true,
    copiar_oc_ao_aprovar: true,
    enviar_oc_dgenny: true,
    confirmei_telefone_oficial: false,
    confirmei_cnpj_beneficiario: false
  })
  const [salvandoAprovacao, setSalvandoAprovacao] = useState(false)

  // Formulário Recebimento na Obra
  const [recebForm, setRecebForm] = useState({
    quantidade_recebida: '',
    observacao: '',
    foto_file: null as File | null
  })
  const [salvandoRecebimento, setSalvandoRecebimento] = useState(false)

  // Formulário Nova Mesa
  const [mesaForm, setMesaForm] = useState({
    nome: '',
    obra_id: '',
    prioridade: 'todas'
  })

  // ─── CARREGAMENTO DE DADOS ─────────────────────────────────────────────────

  const loadData = useCallback(async (isBackground = false) => {
    if (!isBackground) setLoading(true)
    try {
      const [
        { data: sups, error: supErr },
        { data: obs, error: obErr },
        { data: forns, error: fornErr },
        { data: contas, error: contasErr },
        { data: cols, error: colErr },
        { data: emps }
      ] = await Promise.all([
        supabase.from('suprimentos').select('*').order('created_at', { ascending: false }).limit(2000),
        supabase.from('obras').select('id, nome, cliente, endereco').order('nome'),
        supabase.from('fornecedores').select('*').order('razao_social').limit(1000),
        supabase.from('contas').select('id, status, valor, data_vencimento, pago_em, comprovante_url, observacoes, codigo_sequencial').ilike('observacoes', '%Suprimentos ID:%').limit(2000),
        supabase.from('colaboradores').select('id, nome, cargo, email').order('nome'),
        supabase.from('empresas').select('id, razao_social, nome_fantasia').order('razao_social')
      ])

      if (supErr) console.error('Erro suprimentos:', supErr)
      if (obErr) console.error('Erro obras:', obErr)
      if (fornErr) console.error('Erro fornecedores:', fornErr)
      if (colErr) console.error('Erro colaboradores:', colErr)

      if (sups) {
        setSuprimentos(sups as SuprimentoItem[])
        setDrawerItem(prev => {
          if (!prev) return null
          const found = (sups as SuprimentoItem[]).find(s => s.id === prev.id)
          return found || prev
        })

        // Apenas no primeiro carregamento abre o card se veio cardId na URL
        if (!initialCardOpenedRef.current && typeof window !== 'undefined') {
          initialCardOpenedRef.current = true
          const urlParams = new URLSearchParams(window.location.search)
          const cardId = urlParams.get('cardId')
          if (cardId) {
            const itemFromUrl = (sups as SuprimentoItem[]).find(s => s.id === cardId)
            if (itemFromUrl) {
              setDrawerItem(itemFromUrl)
              setDrawerOpen(true)
            }
          }
        }
      }
      if (obs) setObras(obs as ObraItem[])
      if (forns) setFornecedores(forns as FornecedorItem[])
      if (cols) setColaboradores(cols as ColaboradorOption[])
      if (emps) setEmpresas(emps as any[])

      // Mapear contas pelo suprimento_id salvo em observacoes
      const cMap: Record<string, ContaVinculada> = {}
      if (contas) {
        contas.forEach(c => {
          if (c.observacoes) {
            const match = c.observacoes.match(/Suprimentos ID:\s*([a-f0-9-]+)/i)
            if (match && match[1]) {
              cMap[match[1]] = c as ContaVinculada
            }
          }
        })
      }
      setContasVinculadas(cMap)
    } catch (e: any) {
      toast('Falha ao sincronizar dados de Suprimentos: ' + e.message, 'error')
    } finally {
      setLoading(false)
    }
  }, [])

  const loadContasVinculadas = useCallback(async () => {
    try {
      const { data: contas } = await supabase
        .from('contas')
        .select('id, status, valor, data_vencimento, pago_em, comprovante_url, observacoes, codigo_sequencial')
        .ilike('observacoes', '%Suprimentos ID:%')
        .limit(2000)

      if (!contas) return
      const cMap: Record<string, ContaVinculada> = {}
      contas.forEach(c => {
        if (c.observacoes) {
          const match = c.observacoes.match(/Suprimentos ID:\s*([a-f0-9-]+)/i)
          if (match && match[1]) {
            cMap[match[1]] = c as ContaVinculada
          }
        }
      })
      setContasVinculadas(cMap)
    } catch {}
  }, [])

  useRealtimeSync(loadData, 'suprimentos-sync', ['suprimentos', 'obras', 'fornecedores'])
  useRealtimeSync(loadContasVinculadas, 'suprimentos-contas-sync', ['contas'])

  useEffect(() => {
    loadData()

    // Carregar usuário logado
    if (typeof window !== 'undefined') {
      const rawUser = localStorage.getItem('colaborador_sessao')
      if (rawUser) {
        try {
          const u = JSON.parse(rawUser)
          setColaboradorAtivo(u)
          setNovoForm(prev => ({ ...prev, solicitante: u.nome || '' }))
        } catch {}
      }

      // Carregar mesas personalizadas do localStorage
      const savedMesas = localStorage.getItem('jwa_suprimentos_mesas')
      if (savedMesas) {
        try { setMesasCustom(JSON.parse(savedMesas)) } catch {}
      }
    }
  }, [loadData])

  // ─── FILTROS & MESAS ───────────────────────────────────────────────────────

  const contagensAbas = useMemo(() => {
    let base = suprimentos

    if (mesaAtiva === 'minhas') {
      base = base.filter(s => s.responsavel_id === colaboradorAtivo?.id)
    } else if (mesaAtiva === 'urgentes') {
      base = base.filter(s => s.prioridade === 'alta' || s.prioridade === 'urgente')
    } else if (mesaAtiva.startsWith('obra-')) {
      const targetObraId = mesaAtiva.replace('obra-', '')
      base = base.filter(s => s.obra_id === targetObraId)
    } else if (mesaAtiva !== 'todas') {
      const custom = mesasCustom.find(m => m.id === mesaAtiva)
      if (custom) {
        if (custom.obra_id) base = base.filter(s => s.obra_id === custom.obra_id)
        if (custom.prioridade && custom.prioridade !== 'todas') base = base.filter(s => s.prioridade === custom.prioridade)
      }
    }

    let materiais = 0
    let servicos = 0
    let locacoes = 0
    base.forEach(s => {
      if (s.status === 'Arquivado') return
      const t = getTipoDemanda(s)
      if (t === 'servico') servicos++
      else if (t === 'locacao') locacoes++
      else materiais++
    })
    return { materiais, servicos, locacoes }
  }, [suprimentos, mesaAtiva, colaboradorAtivo?.id, mesasCustom])

  const suprimentosFiltrados = useMemo(() => {
    return suprimentos.filter(item => {
      // 0. Sub-Aba Ativa (Materiais vs Serviços vs Locações)
      const tipoItem = getTipoDemanda(item)
      if (!matchesAba(tipoItem, abaAtiva)) return false

      // 1. Filtro da Mesa Ativa
      if (mesaAtiva === 'minhas') {
        if (item.responsavel_id !== colaboradorAtivo?.id) return false
      } else if (mesaAtiva === 'urgentes') {
        if (item.prioridade !== 'alta' && item.prioridade !== 'urgente') return false
      } else if (mesaAtiva.startsWith('obra-')) {
        const targetObraId = mesaAtiva.replace('obra-', '')
        if (item.obra_id !== targetObraId) return false
      } else if (mesaAtiva !== 'todas') {
        // Mesa customizada
        const custom = mesasCustom.find(m => m.id === mesaAtiva)
        if (custom) {
          if (custom.obra_id && item.obra_id !== custom.obra_id) return false
          if (custom.prioridade && custom.prioridade !== 'todas' && item.prioridade !== custom.prioridade) return false
        }
      }

      // 2. Filtro de Texto (busca completa)
      if (busca.trim()) {
        const q = busca.toLowerCase().trim()
        const obraNome = obras.find(o => o.id === item.obra_id)?.nome?.toLowerCase() || ''
        const matchTitle = item.titulo?.toLowerCase().includes(q)
        const matchCodigo = item.codigo?.toLowerCase().includes(q)
        const matchId = item.id?.toLowerCase().includes(q)
        const matchForn = item.fornecedor?.toLowerCase().includes(q)
        const matchSol = item.solicitante?.toLowerCase().includes(q)
        const matchResp = item.responsavel_nome?.toLowerCase().includes(q)
        const matchProxResp = item.proximo_responsavel_nome?.toLowerCase().includes(q)
        const matchObra = obraNome.includes(q) || (item.obra_nome_manual && item.obra_nome_manual.toLowerCase().includes(q))
        const matchChecklist = Array.isArray(item.itens_checklist) && item.itens_checklist.some((c: any) => c.descricao?.toLowerCase().includes(q))
        if (!matchTitle && !matchCodigo && !matchId && !matchForn && !matchSol && !matchResp && !matchProxResp && !matchObra && !matchChecklist) return false
      }

      // 3. Filtro de Prioridade
      if (filtroPrioridade !== 'todas' && item.prioridade !== filtroPrioridade) return false

      // 4. Filtro de Status Financeiro
      if (filtroStatusFinanceiro !== 'todos') {
        const conta = contasVinculadas[item.id]
        if (filtroStatusFinanceiro === 'lancado' && conta?.status !== 'Lançado') return false
        if (filtroStatusFinanceiro === 'bloqueado' && conta?.status !== 'Bloqueado') return false
        if (filtroStatusFinanceiro === 'pago' && conta?.status !== 'Pago') return false
        if (filtroStatusFinanceiro === 'pendente_financeiro' && (conta || (item.status !== 'Em Trânsito' && item.status !== 'Entregue'))) return false
        if (filtroStatusFinanceiro === 'sem_conta' && conta) return false
      }

      // 5. Filtro por Data / Período
      if (filtroDataInicio || filtroDataFim) {
        let dataRef: string | null = null
        if (filtroTipoData === 'vencimento') {
          const dv = item.data_vencimento || contasVinculadas[item.id]?.data_vencimento
          dataRef = dv ? dv.slice(0, 10) : null
        } else if (filtroTipoData === 'entrega') {
          dataRef = item.data_previsao_entrega ? item.data_previsao_entrega.slice(0, 10) : null
        } else {
          if (item.created_at) {
            const dt = new Date(item.created_at)
            dataRef = !Number.isNaN(dt.getTime()) ? formatYMDLocal(dt) : item.created_at.slice(0, 10)
          }
        }
        if (!dataRef) return false
        if (filtroDataInicio && dataRef < filtroDataInicio) return false
        if (filtroDataFim && dataRef > filtroDataFim) return false
      }

      return true
    })
  }, [suprimentos, abaAtiva, mesaAtiva, mesasCustom, busca, filtroPrioridade, filtroStatusFinanceiro, filtroTipoData, filtroDataInicio, filtroDataFim, obras, contasVinculadas])

  // KPIs dinâmicos da Sub-Aba Ativa e da Mesa Selecionada
  const kpis = useMemo(() => {
    let itensDaMesa = suprimentos.filter(s => matchesAba(getTipoDemanda(s), abaAtiva))

    if (mesaAtiva === 'minhas') {
      itensDaMesa = itensDaMesa.filter(s => s.responsavel_id === colaboradorAtivo?.id)
    } else if (mesaAtiva === 'urgentes') {
      itensDaMesa = itensDaMesa.filter(s => s.prioridade === 'alta' || s.prioridade === 'urgente')
    } else if (mesaAtiva.startsWith('obra-')) {
      const targetObraId = mesaAtiva.replace('obra-', '')
      itensDaMesa = itensDaMesa.filter(s => s.obra_id === targetObraId)
    } else if (mesaAtiva !== 'todas') {
      const custom = mesasCustom.find(m => m.id === mesaAtiva)
      if (custom) {
        if (custom.obra_id) itensDaMesa = itensDaMesa.filter(s => s.obra_id === custom.obra_id)
        if (custom.prioridade && custom.prioridade !== 'todas') itensDaMesa = itensDaMesa.filter(s => s.prioridade === custom.prioridade)
      }
    }

    if (filtroDataInicio || filtroDataFim) {
      itensDaMesa = itensDaMesa.filter(item => {
        let dataRef: string | null = null
        if (filtroTipoData === 'vencimento') {
          const dv = item.data_vencimento || contasVinculadas[item.id]?.data_vencimento
          dataRef = dv ? dv.slice(0, 10) : null
        } else if (filtroTipoData === 'entrega') {
          dataRef = item.data_previsao_entrega ? item.data_previsao_entrega.slice(0, 10) : null
        } else if (item.created_at) {
          const dt = new Date(item.created_at)
          dataRef = !Number.isNaN(dt.getTime()) ? formatYMDLocal(dt) : item.created_at.slice(0, 10)
        }
        if (!dataRef) return false
        if (filtroDataInicio && dataRef < filtroDataInicio) return false
        if (filtroDataFim && dataRef > filtroDataFim) return false
        return true
      })
    }

    const totalAberto = itensDaMesa.filter(s => s.status !== 'Entregue' && s.status !== 'Arquivado').reduce((acc, s) => acc + (s.valor || 0), 0)
    const emCotacao = itensDaMesa.filter(s => s.status === 'Em Cotação').length
    const aguardandoAprovacao = itensDaMesa.filter(s => s.status === 'Aprovação').length
    const lancadosNoFinanceiro = itensDaMesa.filter(s => s.status === 'Em Trânsito').length
    const valorLancado = itensDaMesa.filter(s => s.status === 'Em Trânsito').reduce((acc, s) => acc + (s.valor || 0), 0)
    const entreguesNaObra = itensDaMesa.filter(s => s.status === 'Entregue').length
    const arquivados = itensDaMesa.filter(s => s.status === 'Arquivado').length
    const valorArquivado = itensDaMesa.filter(s => s.status === 'Arquivado').reduce((acc, s) => acc + (s.valor || 0), 0)

    return { totalAberto, emCotacao, aguardandoAprovacao, lancadosNoFinanceiro, valorLancado, entreguesNaObra, arquivados, valorArquivado }
  }, [suprimentos, abaAtiva, mesaAtiva, colaboradorAtivo?.id, mesasCustom, filtroTipoData, filtroDataInicio, filtroDataFim, contasVinculadas])

  // Notificação inteligente quando uma obra selecionada não tem itens na aba atual mas tem em outras
  const alertaOutrasAbas = useMemo(() => {
    if (!mesaAtiva.startsWith('obra-')) return null
    const targetObraId = mesaAtiva.replace('obra-', '')
    const obra = obras.find(o => o.id === targetObraId)
    if (!obra) return null

    // Itens ativos na aba atual
    const totalNaAba = suprimentos.filter(s => s.obra_id === targetObraId && matchesAba(getTipoDemanda(s), abaAtiva) && s.status !== 'Arquivado').length
    if (totalNaAba > 0) return null

    // Verificar se há em outras abas
    const servicos = suprimentos.filter(s => s.obra_id === targetObraId && getTipoDemanda(s) === 'servico' && s.status !== 'Arquivado').length
    const locacoes = suprimentos.filter(s => s.obra_id === targetObraId && getTipoDemanda(s) === 'locacao' && s.status !== 'Arquivado').length
    const materiais = suprimentos.filter(s => s.obra_id === targetObraId && getTipoDemanda(s) === 'material' && s.status !== 'Arquivado').length

    const outras: Array<{ count: number; abaDestino: 'materiais' | 'servicos' | 'locacoes'; abaNome: string }> = []
    if (abaAtiva !== 'materiais' && materiais > 0) outras.push({ count: materiais, abaDestino: 'materiais', abaNome: 'Materiais & Insumos' })
    if (abaAtiva !== 'servicos' && servicos > 0) outras.push({ count: servicos, abaDestino: 'servicos', abaNome: 'Contratação de Serviços' })
    if (abaAtiva !== 'locacoes' && locacoes > 0) outras.push({ count: locacoes, abaDestino: 'locacoes', abaNome: 'Locações de Equipamentos' })

    if (outras.length === 0) return null
    return { obraNome: obra.nome, outras }
  }, [mesaAtiva, obras, suprimentos, abaAtiva])

  // ─── AÇÕES DA ESTEIRA ──────────────────────────────────────────────────────

  // 1. Criar Solicitação de Compra
  async function handleCriarSolicitacao(e: React.FormEvent) {
    e.preventDefault()

    const itensValidos = novoForm.itens.filter(it => it.descricao.trim())
    if (itensValidos.length === 0 && !novoForm.titulo.trim()) {
      return toast('Informe ao menos um material ou insumo a ser solicitado.', 'error')
    }

    setSalvandoNovo(true)
    try {
      const selectedForn = fornecedores.find(f => f.id === novoForm.fornecedor_id)
      if (selectedForn && isFornecedorBloqueado(selectedForn)) {
        setSalvandoNovo(false)
        return toast(`Fornecedor "${selectedForn.nome_fantasia || selectedForn.razao_social}" está BLOQUEADO e não pode ser utilizado.`, 'error')
      }
      const fornNome = selectedForn ? (selectedForn.nome_fantasia || selectedForn.razao_social) : ''

      if ((novoForm.status === 'Em Trânsito' || novoForm.status === 'Entregue') && !podeAprovarPedido) {
        setSalvandoNovo(false)
        return toast('Acesso restrito: Somente o login de Victor Ajame pode criar pedidos já aprovados (Coluna 4/5).', 'error')
      }
      const cleanValor = novoForm.valor ? (parseMoedaBR(novoForm.valor) || null) : null

      const responsavelEscolhido = colaboradores.find(c => c.id === novoForm.responsavel_id)
      const respNome = responsavelEscolhido?.nome || null
      const respId = responsavelEscolhido?.id || null

      const proximoEscolhido = colaboradores.find(c => c.id === novoForm.proximo_responsavel_id)
      const proxNome = proximoEscolhido?.nome || null
      const proxId = proximoEscolhido?.id || null

      const solicitanteNome = colaboradorAtivo?.nome || 'Usuário Atual'
      const obraDestinoId = novoForm.obra_id === '__outros__' ? null : (novoForm.obra_id || null)
      const obraNomeManual = novoForm.obra_id === '__outros__' ? (novoForm.obra_nome_manual.trim() || 'Outros (Não cadastrado)') : null

      // Título inteligente
      let tituloFinal = novoForm.titulo.trim()
      if (!tituloFinal) {
        if (novoForm.codigo.trim()) {
          tituloFinal = `${novoForm.codigo.trim()} - ${itensValidos[0]?.descricao || 'MATERIAIS'}`
        } else if (itensValidos.length === 1) {
          tituloFinal = itensValidos[0].descricao.trim()
        } else {
          tituloFinal = `${itensValidos[0].descricao.trim()} (+${itensValidos.length - 1} itens)`
        }
      }

      const checklistInicial = itensValidos.map((it, idx) => ({
        id: `chk-${Date.now()}-${idx}`,
        descricao: it.descricao.trim(),
        qtd_pedida: parseMoedaBR(it.quantidade) || 1,
        qtd_entregue: 0,
        unidade: it.unidade || 'un',
        status: 'pendente'
      }))

      const qtdFinal = itensValidos.length > 1 ? `${itensValidos.length} itens` : (itensValidos[0]?.quantidade?.trim() || '1')
      const unidadeFinal = itensValidos.length > 1 ? 'itens' : (itensValidos[0]?.unidade?.trim() || 'un')

      const historicoInicial = [{
        id: 'act-' + Date.now(),
        data: new Date().toISOString(),
        autor_nome: solicitanteNome,
        acao: 'criacao_demanda',
        detalhe: `Solicitação criada no sistema por ${solicitanteNome}.${respNome ? ` Responsável da Demanda: ${respNome}.` : ''}${proxNome ? ` Próximo responsável: ${proxNome}.` : ''}`
      }]

      const cleanValorMensal = novoForm.valor_mensal ? (parseMoedaBR(novoForm.valor_mensal) || null) : null
      const defaultEmp =
        empresas.find(
          e =>
            e.id === 'eaeedfef-3488-4d74-938f-11a21a5e570a' ||
            (e.nome_fantasia || '').toUpperCase() === 'JWA' ||
            (e.razao_social || '').toUpperCase().includes('JWA S.A')
        ) || empresas[0]
      const selectedEmp = empresas.find(e => e.id === novoForm.empresa_id)
      const empNome = selectedEmp ? (selectedEmp.nome_fantasia || selectedEmp.razao_social) : (defaultEmp?.nome_fantasia || defaultEmp?.razao_social || 'JWA')
      const empId = selectedEmp?.id || defaultEmp?.id || null

      const dadosContrato = {
        tipo_demanda: novoForm.tipo_demanda,
        empresa_id: empId,
        empresa_nome: empNome,
        data_inicio: novoForm.data_inicio || null,
        data_termino: novoForm.data_termino || null,
        valor_mensal: cleanValorMensal
      }

      const insertPayload: any = {
        codigo: novoForm.codigo.trim() || null,
        obra_id: obraDestinoId,
        obra_nome_manual: obraNomeManual,
        titulo: tituloFinal,
        quantidade: qtdFinal,
        unidade: unidadeFinal,
        fornecedor: fornNome || null,
        valor: cleanValor,
        status: novoForm.status || 'Solicitado',
        data_vencimento: novoForm.data_vencimento || null,
        solicitante: solicitanteNome,
        prioridade: novoForm.prioridade,
        responsavel_id: respId,
        responsavel_nome: respNome,
        proximo_responsavel_id: proxId,
        proximo_responsavel_nome: proxNome,
        itens_checklist: checklistInicial,
        historico_atividades: historicoInicial,
        chat_mensagens: [],
        anexos: [],
        condicao_pagamento: novoForm.condicao_pagamento.trim() || null,
        forma_pagamento: novoForm.forma_pagamento.trim() || null,
        tipo_frete: novoForm.tipo_frete.trim() || null,
        observacoes_oc: novoForm.observacoes_oc.trim() || null,
        tipo_demanda: novoForm.tipo_demanda,
        empresa_id: empId,
        empresa_nome: empNome,
        data_inicio: novoForm.data_inicio || null,
        data_termino: novoForm.data_termino || null,
        valor_mensal: cleanValorMensal,
        dados_contrato: dadosContrato
      }

      let res = await supabase.from('suprimentos').insert(insertPayload).select().single()
      if (res.error && res.error.code === 'PGRST204') {
        delete insertPayload.tipo_demanda
        delete insertPayload.empresa_id
        delete insertPayload.empresa_nome
        delete insertPayload.data_inicio
        delete insertPayload.data_termino
        delete insertPayload.valor_mensal
        delete insertPayload.dados_contrato
        insertPayload.observacoes_oc = (insertPayload.observacoes_oc ? insertPayload.observacoes_oc + '\n' : '') + `[METADATA_CONTRATO]: ${JSON.stringify(dadosContrato)}`
        res = await supabase.from('suprimentos').insert(insertPayload).select().single()
      }
      if (res.error) throw res.error
      const data = res.data

      if (respId && respId !== colaboradorAtivo?.id) {
        await supabase.from('notificacoes').insert({
          destinatario_id: respId,
          remetente_id: colaboradorAtivo?.id || null,
          remetente_nome: solicitanteNome,
          tipo: 'transferencia_responsavel',
          titulo: 'Nova Demanda de Suprimentos',
          mensagem: `${solicitanteNome} atribuiu a nova demanda "${tituloFinal}" para você.`,
          link: `/suprimentos?cardId=${data.id}`,
          lida: false
        })
      }

      if (proxId && proxId !== respId && proxId !== colaboradorAtivo?.id) {
        await supabase.from('notificacoes').insert({
          destinatario_id: proxId,
          remetente_id: colaboradorAtivo?.id || null,
          remetente_nome: solicitanteNome,
          tipo: 'transferencia_responsavel',
          titulo: 'Próximo Passo em Suprimentos',
          mensagem: `${solicitanteNome} definiu você como próximo responsável pela demanda "${tituloFinal}".`,
          link: `/suprimentos?cardId=${data.id}`,
          lida: false
        })
      }

      toast('Solicitação de compra criada com sucesso!', 'success')
      setModalNovoOpen(false)
      setNovoForm({
        codigo: '',
        obra_id: '',
        obra_nome_manual: '',
        titulo: '',
        tipo_demanda: 'material',
        empresa_id: '',
        data_inicio: '',
        data_termino: '',
        valor_mensal: '',
        itens: [
          { id: 'item-1', descricao: '', quantidade: '', unidade: 'un' }
        ],
        fornecedor_id: '',
        valor: '',
        prioridade: 'media',
        data_vencimento: '',
        responsavel_id: '',
        responsavel_nome: '',
        proximo_responsavel_id: '',
        proximo_responsavel_nome: '',
        status: 'Solicitado',
        condicao_pagamento: '',
        forma_pagamento: '',
        tipo_frete: '',
        observacoes_oc: ''
      })
      await loadData(true)
    } catch (err: any) {
      toast('Erro ao criar solicitação: ' + err.message, 'error')
    } finally {
      setSalvandoNovo(false)
    }
  }

  // 1.1 Criar Demanda Rápida Diretamente na Coluna da Esteira
  async function handleSalvarQuickDemanda(statusColuna: SuprimentoItem['status']) {
    if (!quickTitulo.trim()) return toast('Informe o que precisa ser comprado.', 'error')

    setSalvandoQuick(true)
    try {
      const historicoInicial = [{
        id: 'act-' + Date.now(),
        data: new Date().toISOString(),
        autor_nome: colaboradorAtivo?.nome || 'Canteiro de Obras',
        acao: 'criacao_demanda',
        detalhe: `Demanda criada diretamente na coluna "${statusColuna}".`
      }]

      const checklistInicial = [{
        id: 'chk-' + Date.now(),
        descricao: quickTitulo.trim(),
        qtd_pedida: 1,
        qtd_entregue: 0,
        unidade: 'un',
        status: 'pendente'
      }]

      const { data, error } = await supabase.from('suprimentos').insert({
        obra_id: quickObraId || null,
        titulo: quickTitulo.trim(),
        quantidade: '1',
        unidade: 'un',
        fornecedor: null,
        valor: null,
        status: statusColuna,
        data_vencimento: null,
        solicitante: colaboradorAtivo?.nome || 'Canteiro de Obras',
        prioridade: quickPrioridade,
        responsavel_id: colaboradorAtivo?.id || null,
        responsavel_nome: colaboradorAtivo?.nome || null,
        itens_checklist: checklistInicial,
        historico_atividades: historicoInicial,
        chat_mensagens: [],
        anexos: []
      }).select().single()

      if (error) throw error

      if (data) {
        setSuprimentos(prev => [data as SuprimentoItem, ...prev])
      }
      toast(`Demanda adicionada com sucesso na coluna "${statusColuna}"!`, 'success')
      setQuickTitulo('')
      setColunaCriacaoAtiva(null)
      await loadData(true)
    } catch (err: any) {
      toast('Erro ao criar demanda: ' + err.message, 'error')
    } finally {
      setSalvandoQuick(false)
    }
  }

  // 1.2 Abrir Modal Completo a partir da Coluna
  function abrirModalCompleto(statusColuna: SuprimentoItem['status']) {
    const currentObraId = quickObraId || (mesaAtiva.startsWith('obra-') ? mesaAtiva.replace('obra-', '') : '')
    setNovoForm(prev => ({
      ...prev,
      titulo: quickTitulo || prev.titulo,
      obra_id: currentObraId || prev.obra_id,
      prioridade: quickPrioridade || prev.prioridade,
      status: statusColuna
    }))
    setColunaCriacaoAtiva(null)
    setModalNovoOpen(true)
  }

  // 2. Mover Card de Etapa Manualmente / Arrastando (Sem travar por conta financeira)
  async function handleMoverEtapa(item: SuprimentoItem, novoStatus: SuprimentoItem['status']) {
    const statusAntigo = item.status
    if (statusAntigo === novoStatus) return

    const saindoDePreAprovacao =
      statusAntigo === 'Solicitado' || statusAntigo === 'Em Cotação' || statusAntigo === 'Aprovação'
    if (saindoDePreAprovacao && (novoStatus === 'Em Trânsito' || novoStatus === 'Entregue') && !podeAprovarPedido) {
      toast('Acesso restrito: Somente o login de Victor Ajame pode aprovar pedidos da Coluna 3 para a Coluna 4.', 'error')
      return
    }

    // Atualização otimista imediata na UI
    setSuprimentos(prev => prev.map(s => s.id === item.id ? { ...s, status: novoStatus } : s))

    try {
      const autorAtual = colaboradorAtivo?.nome || 'Usuário do Sistema'
      const isAprovacaoDiretoria = statusAntigo === 'Aprovação' && novoStatus === 'Em Trânsito'
      const novaAtividade = {
        id: 'act-' + Date.now() + '-' + Math.random().toString(36).substr(2, 4),
        data: new Date().toISOString(),
        autor_nome: autorAtual,
        acao: isAprovacaoDiretoria ? 'aprovacao_compra_diretoria' : 'mudanca_etapa',
        detalhe: isAprovacaoDiretoria
          ? `Compra aprovada e liberada pela Diretoria (${autorAtual}). Pedido movido para "Em Trânsito" para programação financeira e entrega pelo time de Suprimentos/Obra.`
          : `Moveu o pedido da etapa "${statusAntigo}" para "${novoStatus}"`,
        de: statusAntigo,
        para: novoStatus
      }
      const historicoAtual = Array.isArray(item.historico_atividades) ? item.historico_atividades : []
      const novoHistorico = [novaAtividade, ...historicoAtual]

      const { error } = await supabase.from('suprimentos').update({
        status: novoStatus,
        historico_atividades: novoHistorico
      }).eq('id', item.id)

      if (error) {
        setSuprimentos(prev => prev.map(s => s.id === item.id ? { ...s, status: statusAntigo } : s))
        throw error
      }
      toast(`Pedido movido para "${novoStatus}"`, 'success')
      await loadData(true)
    } catch (err: any) {
      if (err?.message?.includes('suprimentos_status_check')) {
        toast('Restrição no banco de dados: Execute o script migracao_status_arquivado_suprimentos.sql no SQL Editor do Supabase para permitir o status "Arquivado".', 'error')
      } else {
        toast('Erro ao atualizar etapa: ' + err.message, 'error')
      }
    }
  }

  // 2.1 Liberação da Compra pela Diretoria (Coluna 3 -> Coluna 4 direto, sem exigir lançamento financeiro)
  async function handleAprovarCompraDiretoria(item: SuprimentoItem) {
    if (!podeAprovarPedido) {
      toast('Acesso restrito: Somente o login de Victor Ajame pode aprovar pedidos para a Coluna 4.', 'error')
      return
    }
    const fornMatchAprov = fornecedores.find(
      f =>
        (f.nome_fantasia && item.fornecedor && f.nome_fantasia.toLowerCase() === item.fornecedor.toLowerCase()) ||
        (f.razao_social && item.fornecedor && f.razao_social.toLowerCase() === item.fornecedor.toLowerCase())
    )
    const riscoAprov = analisarRiscoCompra({
      valor: item.valor,
      condicaoPagamento: item.condicao_pagamento,
      formaPagamento: item.forma_pagamento,
      observacoes: item.observacoes_oc,
      vendedorTelefone: item.dados_contrato?.vendedor_telefone,
      fornecedor: fornMatchAprov
    })
    const avisoRiscoTxt = riscoAprov.alertas.length > 0
      ? `\n\n🚨 ALERTAS ANTI-FRAUDE:\n• ${riscoAprov.alertas.join('\n• ')}`
      : ''

    const ok = await confirm(
      riscoAprov.alertas.length > 0 ? '🚨 Aprovação de Compra (Conferência Anti-Fraude)' : 'Aprovação de Compra (Diretoria)',
      `Deseja aprovar e liberar o pedido "${item.titulo}" (Fornecedor: ${item.fornecedor || 'A definir'} · CNPJ: ${fornMatchAprov?.cnpj || 'NÃO CADASTRADO'} · Tel Oficial: ${fornMatchAprov?.telefone || 'N/D'})?${avisoRiscoTxt}`,
      {
        confirmLabel: 'Sim, Liberar Compra',
        confirmColor: riscoAprov.alertas.length > 0 ? '#EF4444' : C.amber
      }
    )
    if (!ok) return

    try {
      const autorAtual = colaboradorAtivo?.nome || 'Diretoria'
      const novaAtividade = {
        id: 'act-' + Date.now() + '-' + Math.random().toString(36).substr(2, 4),
        data: new Date().toISOString(),
        autor_nome: autorAtual,
        acao: 'aprovacao_compra_diretoria',
        detalhe: `Compra aprovada e liberada pela Diretoria (${autorAtual}). Pedido movido para "Em Trânsito" para programação financeira e entrega pelo time de Suprimentos/Obra.`,
        de: 'Aprovação',
        para: 'Em Trânsito'
      }

      const historicoAtual = Array.isArray(item.historico_atividades) ? item.historico_atividades : []
      const novoHistorico = [novaAtividade, ...historicoAtual]

      // Atualização otimista
      setSuprimentos(prev => prev.map(s => s.id === item.id ? { ...s, status: 'Em Trânsito', historico_atividades: novoHistorico } : s))

      const { error } = await supabase
        .from('suprimentos')
        .update({
          status: 'Em Trânsito',
          historico_atividades: novoHistorico
        })
        .eq('id', item.id)

      if (error) throw error

      toast(`Pedido "${item.titulo}" aprovado e liberado para Em Trânsito!`, 'success')
      await loadData(true)
    } catch (err: any) {
      toast('Erro ao aprovar pedido: ' + err.message, 'error')
    }
  }

  function abrirModalLancamentoFinanceiro(item: SuprimentoItem) {
    abrirModalAprovacao(item, true)
  }

  // Helper para gerar o texto formatado da Ordem de Compra (OC) para WhatsApp
  function gerarTextoOrdemCompra(
    item: SuprimentoItem,
    fornId?: string,
    valorStr?: string,
    vencimentoStr?: string,
    condicaoStr?: string,
    formaPagStr?: string,
    freteStr?: string,
    obsOcStr?: string
  ) {
    const ocCodigo = item.codigo || `OC-${item.id.slice(0, 6).toUpperCase()}`
    const obra = obras.find(o => o.id === item.obra_id)
    const nomeObra = obra?.nome || item.obra_nome_manual || 'Geral / Sede'
    const enderecoObra = obra?.endereco ? `\n📍 *Endereço de Entrega:* ${obra.endereco}` : ''
    const selectedForn = fornId
      ? fornecedores.find(f => f.id === fornId)
      : fornecedores.find(f =>
          (f.nome_fantasia && f.nome_fantasia.toLowerCase() === item.fornecedor?.toLowerCase()) ||
          (f.razao_social && f.razao_social.toLowerCase() === item.fornecedor?.toLowerCase())
        )
    const fornNome = selectedForn?.nome_fantasia || selectedForn?.razao_social || item.fornecedor || 'Fornecedor'
    const cnpjForn = selectedForn?.cnpj ? ` (CNPJ: ${selectedForn.cnpj})` : ''
    const vendNome = item.dados_contrato?.vendedor_nome || selectedForn?.responsavel || ''
    const vendTel = item.dados_contrato?.vendedor_telefone || selectedForn?.telefone || ''

    const checklist = Array.isArray(item.itens_checklist) ? item.itens_checklist : []
    const listaMateriais = checklist.length > 0
      ? checklist.map((c: any, idx: number) => `  ${idx + 1}. ${c.descricao} — *${c.quantidade || '1'} ${c.unidade || 'un'}*`).join('\n')
      : `  • ${item.titulo} — *${item.quantidade || '1'} ${item.unidade || 'un'}*`

    const valNum = valorStr
      ? parseMoedaBR(valorStr)
      : (item.valor || 0)
    const valFormatado = valNum > 0
      ? `R$ ${valNum.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
      : 'Conforme proposta aprovada'

    const vencData = vencimentoStr || item.data_vencimento
    const vencFormatado = vencData ? new Date(vencData + 'T00:00:00').toLocaleDateString('pt-BR') : 'A combinar'
    const condicao = condicaoStr || item.condicao_pagamento || 'Conforme negociado'
    const formaPag = formaPagStr || item.forma_pagamento || ''
    const frete = freteStr || item.tipo_frete || ''
    const obsOc = obsOcStr || item.observacoes_oc || ''

    return [
      `✅ *ORDEM DE COMPRA OFICIAL — ${ocCodigo}*`,
      `━━━━━━━━━━━━━━━━━━━━━━`,
      `🏢 *Fornecedor:* ${fornNome}${cnpjForn}`,
      ...(vendNome || vendTel ? [`👤 *Vendedor (Tratativa):* ${vendNome || 'Não informado'}${vendTel ? ` · Tel: ${vendTel}` : ''}`] : []),
      `🏗️ *Obra / Destino:* ${nomeObra}${enderecoObra}`,
      ``,
      `📦 *Itens Aprovados:*`,
      listaMateriais,
      ``,
      `💰 *Valor Total Aprovado:* ${valFormatado}`,
      `💳 *Condição de Pagamento:* ${condicao}`,
      ...(formaPag ? [`🏦 *Forma de Pagamento:* ${formaPag}`] : []),
      ...(frete ? [`🚚 *Frete / Entrega:* ${frete}`] : []),
      `📅 *Previsão / Vencimento:* ${vencFormatado}`,
      ...(obsOc ? [`📋 *Observações / Acordo:* ${obsOc}`] : []),
      ``,
      `🏢 *DADOS PARA FATURAMENTO (NF / BOLETO):*`,
      `  • *RAZÃO SOCIAL:* JWA S.A.`,
      `  • *CNPJ:* 37.995.880/0001-93`,
      `  • *INSCRIÇÃO ESTADUAL:* 129.424.849.110`,
      `  • *ENDEREÇO:* RUA SERRA DE BOTUCATU Nº 878 – SALA 1503 - VLA GOMES CARDIM – SÃO PAULO – SP – CEP: 03.317-000`,
      ``,
      `✍️ *Assinado/Liberado digitalmente por:* ${colaboradorAtivo?.nome || 'Diretoria / Suprimentos'} (JWA Engenharia & Construção em ${new Date().toLocaleDateString('pt-BR')})`,
      `━━━━━━━━━━━━━━━━━━━━━━`,
      `Favor confirmar o recebimento desta Ordem de Compra e a previsão de entrega no canteiro.`
    ].join('\n')
  }

  // 3. Abrir Modal de Aprovação
  function abrirModalAprovacao(item: SuprimentoItem, forcarLancamentoFinanceiro = true) {
    if (item.status !== 'Em Trânsito' && item.status !== 'Entregue' && !podeAprovarPedido) {
      toast('Acesso restrito: Somente o login de Victor Ajame pode aprovar pedidos para a Coluna 4.', 'error')
      return
    }
    setItemSelecionado(item)
    // Tenta casar fornecedor existente
    const matchForn = fornecedores.find(f =>
      (f.nome_fantasia && f.nome_fantasia.toLowerCase() === item.fornecedor?.toLowerCase()) ||
      (f.razao_social && f.razao_social.toLowerCase() === item.fornecedor?.toLowerCase())
    )

    const contaVinc = contasVinculadas[item.id]
    const condicaoSalvaConta = (() => {
      if (!contaVinc?.observacoes) return ''
      const m = contaVinc.observacoes.match(/Condi[çc][ãa]o:\s*([^\n|]+)/i)
      return m && m[1] ? m[1].trim() : ''
    })()

    const defaultEmpresaId = empresas.find(e => (e.nome_fantasia || '').toUpperCase() === 'JWA' || (e.razao_social || '').toUpperCase().includes('JWA SA'))?.id || colaboradorAtivo?.empresa_id || 'eaeedfef-3488-4d74-938f-11a21a5e570a'
    setAprovForm({
      empresa_id: defaultEmpresaId,
      fornecedor_id: matchForn?.id || '',
      valor_final: item.valor ? Number(item.valor).toFixed(2).replace('.', ',') : '',
      data_vencimento: item.data_vencimento || new Date(Date.now() + 28 * 86400000).toISOString().split('T')[0],
      condicao_pagamento: item.condicao_pagamento || condicaoSalvaConta || (matchForn?.prazo_pagamento ? `${matchForn.prazo_pagamento} dias` : '28 dias'),
      forma_pagamento: item.forma_pagamento || (matchForn?.pix ? 'PIX' : 'Boleto Faturado'),
      tipo_frete: item.tipo_frete || 'CIF (Entrega na Obra)',
      observacoes_oc: item.observacoes_oc || '',
      anexo_file: null,
      anexo_url: '',
      anexos_selecionados_urls: [],
      lancar_financeiro: forcarLancamentoFinanceiro,
      copiar_oc_ao_aprovar: true,
      enviar_oc_dgenny: true,
      confirmei_telefone_oficial: false,
      confirmei_cnpj_beneficiario: false
    })
    setModalAprovarOpen(true)
  }

  // 4. Executar Aprovação & Disparo para o Financeiro (ou Aprovação sem Financeiro Automático)
  async function handleAprovarEEnviarFinanceiro(e: React.FormEvent) {
    e.preventDefault()
    if (!itemSelecionado) return
    if (itemSelecionado.status !== 'Em Trânsito' && itemSelecionado.status !== 'Entregue' && !podeAprovarPedido) {
      toast('Acesso restrito: Somente o login de Victor Ajame pode aprovar pedidos para a Coluna 4.', 'error')
      return
    }

    const valorNum = aprovForm.valor_final
      ? parseMoedaBR(aprovForm.valor_final)
      : (itemSelecionado.valor || 0)

    const fornAprovCheck = fornecedores.find(f => f.id === aprovForm.fornecedor_id)
    if (fornAprovCheck && isFornecedorBloqueado(fornAprovCheck)) {
      return toast(`O fornecedor "${fornAprovCheck.nome_fantasia || fornAprovCheck.razao_social}" está BLOQUEADO! Desbloqueie-o ou escolha outro fornecedor.`, 'error')
    }

    const riscoLanc = analisarRiscoCompra({
      valor: valorNum,
      condicaoPagamento: aprovForm.condicao_pagamento,
      formaPagamento: aprovForm.forma_pagamento,
      observacoes: aprovForm.observacoes_oc,
      vendedorTelefone: itemSelecionado.dados_contrato?.vendedor_telefone,
      fornecedor: fornAprovCheck
    })

    if (aprovForm.lancar_financeiro) {
      if (!aprovForm.fornecedor_id) return toast('Selecione o fornecedor vencedor da cotação para lançar no Financeiro.', 'error')
      if (!valorNum || valorNum <= 0) return toast('Informe o valor final aprovado da compra para lançar no Financeiro.', 'error')
      if (riscoLanc.exigeConferencia && (!aprovForm.confirmei_telefone_oficial || !aprovForm.confirmei_cnpj_beneficiario)) {
        return toast('Conferência Anti-Fraude obrigatória: confirme o telefone oficial do fornecedor e o CNPJ/titular do beneficiário antes de enviar ao Financeiro.', 'error')
      }
    }

    setSalvandoAprovacao(true)
    try {
      const selectedForn = fornecedores.find(f => f.id === aprovForm.fornecedor_id)
      const fornNome = selectedForn?.nome_fantasia || selectedForn?.razao_social || itemSelecionado.fornecedor || 'Compra Direta / A definir'
      const obra = obras.find(o => o.id === itemSelecionado.obra_id)
      const nomeObra = obra?.nome || itemSelecionado.obra_nome_manual || 'Geral / Sede'
      const jaEstavaAprovado = itemSelecionado.status === 'Em Trânsito' || itemSelecionado.status === 'Entregue'
      const novoStatusDestino: SuprimentoItem['status'] = itemSelecionado.status === 'Entregue' ? 'Entregue' : 'Em Trânsito'

      // Copiar OC formatada para a área de transferência se marcado
      const textoOC = gerarTextoOrdemCompra(
        itemSelecionado,
        aprovForm.fornecedor_id,
        aprovForm.valor_final,
        aprovForm.data_vencimento,
        aprovForm.condicao_pagamento,
        aprovForm.forma_pagamento,
        aprovForm.tipo_frete,
        aprovForm.observacoes_oc
      )
      if (aprovForm.copiar_oc_ao_aprovar && typeof navigator !== 'undefined' && navigator.clipboard) {
        try {
          await navigator.clipboard.writeText(textoOC)
        } catch {}
      }

      // Se houver cotação dgenny vinculada e enviar_oc_dgenny estiver ativo, tenta enviar a OC no chat do fornecedor
      const dgennyAct = Array.isArray(itemSelecionado.historico_atividades)
        ? itemSelecionado.historico_atividades.find((a: any) => a.dgenny_quotation_id)
        : null
      if (aprovForm.enviar_oc_dgenny && dgennyAct?.dgenny_quotation_id) {
        try {
          const qRes = await fetch(`/api/dgenny/quotations/${dgennyAct.dgenny_quotation_id}`)
          if (qRes.ok) {
            const qData = await qRes.json()
            const proposals = Array.isArray(qData?.proposals) ? qData.proposals : []
            const matchProp = proposals.find((p: any) => {
              const supName = (p.supplier?.name || p.supplier_name || '').toLowerCase()
              return supName && fornNome.toLowerCase().includes(supName)
            }) || proposals[0]
            if (matchProp?.id) {
              await fetch(`/api/dgenny/quotations/${dgennyAct.dgenny_quotation_id}/proposals/${matchProp.id}/messages`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ content: textoOC })
              })
            }
          }
        } catch (errDgenny) {
          console.warn('Aviso ao enviar OC via dgenny:', errDgenny)
        }
      }

      // 1. Upload do Anexo se houver
      let anexoUrl = ''
      if (aprovForm.anexo_file) {
        const safeName = aprovForm.anexo_file.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9._-]/g, '-').toLowerCase()
        const path = `suprimentos/${itemSelecionado.id}-${Date.now()}-${safeName}`
        const { error: upErr } = await supabase.storage.from('comprovantes').upload(path, aprovForm.anexo_file, { upsert: true })
        if (!upErr) {
          const { data: pubData } = supabase.storage.from('comprovantes').getPublicUrl(path)
          anexoUrl = pubData.publicUrl
        }
      }

      let novaConta: any = null

      // 2. Criar Lançamento na tabela 'contas' se lancar_financeiro === true
      if (aprovForm.lancar_financeiro) {
        const codigoOC = itemSelecionado.codigo?.trim() || `OC-${itemSelecionado.id.slice(0, 6).toUpperCase()}`
        const observacaoTexto = `Suprimentos ID: ${itemSelecionado.id} | OC: ${codigoOC} | Solicitante: ${itemSelecionado.solicitante || 'Canteiro'} | Prioridade: ${itemSelecionado.prioridade.toUpperCase()} | Condição: ${aprovForm.condicao_pagamento}${aprovForm.forma_pagamento ? ' | Forma: ' + aprovForm.forma_pagamento : ''}${aprovForm.tipo_frete ? ' | Frete: ' + aprovForm.tipo_frete : ''}${aprovForm.observacoes_oc ? ' | Obs OC: ' + aprovForm.observacoes_oc : ''}`
        const descricaoTexto = `[${codigoOC}] ${itemSelecionado.titulo} (${itemSelecionado.quantidade || ''} ${itemSelecionado.unidade || ''}) - Obra: ${nomeObra}`

        const limiteAprovacaoFinanceiro = 30000
        const motivoBloqueioConta =
          riscoLanc.isAntecipado && valorNum > limiteAprovacaoFinanceiro
            ? 'Pagamento Antecipado e valor acima de R$ 30.000,00'
            : riscoLanc.isAntecipado
            ? 'Pagamento Antecipado (trava anti-fraude)'
            : valorNum > limiteAprovacaoFinanceiro
            ? 'Valor acima de R$ 30.000,00'
            : ''
        const statusInicialConta: 'Lançado' | 'Bloqueado' =
          (valorNum > limiteAprovacaoFinanceiro || riscoLanc.isAntecipado) ? 'Bloqueado' : 'Lançado'

        const seloConferencia = riscoLanc.exigeConferencia
          ? ` [Conferência Anti-Fraude confirmada por ${colaboradorAtivo?.nome || 'Suprimentos'}: Tel Oficial + CNPJ Beneficiário]`
          : ''

        const historicoInicial = [{
          id: String(Date.now()),
          data: new Date().toISOString(),
          tipo: 'aprovacao_suprimentos',
          autor: colaboradorAtivo?.nome || 'Suprimentos',
          descricao: statusInicialConta === 'Bloqueado'
            ? `Compra enviada pela esteira de Suprimentos (${codigoOC}) — ${motivoBloqueioConta}. Registrada como BLOQUEADO para liberação da Diretoria.${seloConferencia}`
            : `Compra aprovada na esteira de Suprimentos (${codigoOC}). Lançamento gerado automaticamente para conferência e liquidação.${seloConferencia}`
        }]

        const urlsSelecionadas = Array.from(
          new Set([
            ...(Array.isArray(aprovForm.anexos_selecionados_urls) ? aprovForm.anexos_selecionados_urls : []),
            ...(anexoUrl ? [anexoUrl] : [])
          ].filter(Boolean))
        )
        const comprovanteFinal =
          urlsSelecionadas.length === 0
            ? null
            : urlsSelecionadas.length === 1
            ? urlsSelecionadas[0]
            : JSON.stringify(urlsSelecionadas)

        const empresaIdFinal = aprovForm.empresa_id || colaboradorAtivo?.empresa_id || 'eaeedfef-3488-4d74-938f-11a21a5e570a'
        const { data: contaInserida, error: contaErr } = await supabase.from('contas').insert({
          empresa_id: empresaIdFinal,
          obra_id: itemSelecionado.obra_id || null,
          fornecedor_id: selectedForn?.id || null,
          tipo: 'pagar',
          status: statusInicialConta,
          pagamento_antecipado: riscoLanc.isAntecipado,
          justificativa_antecipacao: riscoLanc.isAntecipado
            ? `Condição Suprimentos: ${aprovForm.condicao_pagamento} (${aprovForm.forma_pagamento || 'A definir'})`
            : null,
          descricao: descricaoTexto,
          valor: valorNum,
          data_vencimento: aprovForm.data_vencimento,
          data_previsao: aprovForm.data_vencimento,
          categoria: 'Materiais de Construção',
          observacoes: observacaoTexto,
          comprovante_url: comprovanteFinal,
          criado_por: `Suprimentos (${colaboradorAtivo?.nome || 'Automático'})`,
          historico_negociacao: historicoInicial,
          possui_fornecedor: true
        }).select().single()

        if (contaErr) throw contaErr
        novaConta = contaInserida
      }

      // 3. Atualizar item em 'suprimentos' para 'Em Trânsito' com log de auditoria
      const autorAtualAprov = colaboradorAtivo?.nome || 'Usuário do Sistema'
      const detalheAprov = aprovForm.lancar_financeiro && novaConta
        ? `${jaEstavaAprovado ? 'Lançou no Financeiro a compra' : 'Aprovou a compra'} com "${fornNome}", valor R$ ${valorNum.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}, vencimento: ${aprovForm.data_vencimento}. Lançamento financeiro gerado (#${novaConta.codigo_sequencial || novaConta.id.slice(0, 6)} · Status: ${novaConta.status}).`
        : `Aprovou a compra (${fornNome})${valorNum > 0 ? `, valor R$ ${valorNum.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}` : ''} SEM lançamento automático no Financeiro (pendente lançamento manual pelo engenheiro/responsável).`

      const novaAtividadeAprov = {
        id: 'act-' + Date.now() + '-' + Math.random().toString(36).substr(2, 4),
        data: new Date().toISOString(),
        autor_nome: autorAtualAprov,
        acao: aprovForm.lancar_financeiro ? 'aprovacao_compra' : 'aprovacao_sem_financeiro',
        sem_financeiro: !aprovForm.lancar_financeiro,
        detalhe: detalheAprov,
        de: itemSelecionado.status,
        para: novoStatusDestino
      }
      const historicoAprov = Array.isArray(itemSelecionado.historico_atividades) ? itemSelecionado.historico_atividades : []
      const novoHistoricoAprov = [novaAtividadeAprov, ...historicoAprov]

      const { error: supUpdateErr } = await supabase.from('suprimentos').update({
        status: novoStatusDestino,
        fornecedor: fornNome !== 'Compra Direta / A definir' ? fornNome : itemSelecionado.fornecedor,
        valor: valorNum > 0 ? valorNum : itemSelecionado.valor,
        data_vencimento: aprovForm.data_vencimento || itemSelecionado.data_vencimento,
        condicao_pagamento: aprovForm.condicao_pagamento.trim() || itemSelecionado.condicao_pagamento || null,
        forma_pagamento: aprovForm.forma_pagamento.trim() || itemSelecionado.forma_pagamento || null,
        tipo_frete: aprovForm.tipo_frete.trim() || itemSelecionado.tipo_frete || null,
        observacoes_oc: aprovForm.observacoes_oc.trim() || itemSelecionado.observacoes_oc || null,
        historico_atividades: novoHistoricoAprov
      }).eq('id', itemSelecionado.id)

      if (supUpdateErr) throw supUpdateErr

      if (aprovForm.lancar_financeiro && novaConta) {
        toast(`Compra aprovada e lançada no Financeiro (#${novaConta.codigo_sequencial || novaConta.id.slice(0, 6)})!${aprovForm.copiar_oc_ao_aprovar ? ' OC copiada p/ WhatsApp!' : ''}`, 'success')
      } else {
        toast(`Compra aprovada e movida para Em Trânsito (Marcada p/ Lançamento Manual no Financeiro).${aprovForm.copiar_oc_ao_aprovar ? ' OC copiada p/ WhatsApp!' : ''}`, 'success')
      }
      setModalAprovarOpen(false)
      setItemSelecionado(null)
      await loadData(true)
    } catch (err: any) {
      toast('Erro ao aprovar compra: ' + err.message, 'error')
    } finally {
      setSalvandoAprovacao(false)
    }
  }

  // 5. Abrir Modal de Recebimento no Canteiro
  function abrirModalRecebimento(item: SuprimentoItem) {
    setItemSelecionado(item)
    setRecebForm({
      quantidade_recebida: item.quantidade || '',
      observacao: 'Conferido no canteiro conforme pedido.',
      foto_file: null
    })
    setModalReceberOpen(true)
  }

  // 6. Confirmar Recebimento na Obra & Retroalimentar Financeiro
  async function handleConfirmarRecebimento(e: React.FormEvent) {
    e.preventDefault()
    if (!itemSelecionado) return

    setSalvandoRecebimento(true)
    try {
      let fotoUrl = ''
      if (recebForm.foto_file) {
        const safeName = recebForm.foto_file.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9._-]/g, '-').toLowerCase()
        const path = `suprimentos/recebimento-${itemSelecionado.id}-${Date.now()}-${safeName}`
        const { error: upErr } = await supabase.storage.from('comprovantes').upload(path, recebForm.foto_file, { upsert: true })
        if (!upErr) {
          const { data: pubData } = supabase.storage.from('comprovantes').getPublicUrl(path)
          fotoUrl = pubData.publicUrl
        }
      }

      // 1. Atualizar suprimentos para 'Entregue' com log de auditoria
      const autorAtualRec = colaboradorAtivo?.nome || 'Usuário do Sistema'
      const novaAtividadeRec = {
        id: 'act-' + Date.now() + '-' + Math.random().toString(36).substr(2, 4),
        data: new Date().toISOString(),
        autor_nome: autorAtualRec,
        acao: 'entrega_recebida',
        detalhe: `Recebido e conferido no canteiro. Qtd conferida: ${recebForm.quantidade_recebida || itemSelecionado.quantidade} ${itemSelecionado.unidade || ''}. Obs: ${recebForm.observacao}`,
        de: 'Em Trânsito',
        para: 'Entregue'
      }
      const historicoRec = Array.isArray(itemSelecionado.historico_atividades) ? itemSelecionado.historico_atividades : []
      const novoHistoricoRec = [novaAtividadeRec, ...historicoRec]

      const { error: supErr } = await supabase.from('suprimentos').update({
        status: 'Entregue',
        historico_atividades: novoHistoricoRec
      }).eq('id', itemSelecionado.id)

      if (supErr) throw supErr

      // 2. Retroalimentar Financeiro se houver conta vinculada
      const contaVinculada = contasVinculadas[itemSelecionado.id]
      if (contaVinculada) {
        const msgEntrega = `[RECEBIMENTO NO CANTEIRO]: Material entregue e conferido por ${colaboradorAtivo?.nome || 'Equipe de Obra'} em ${new Date().toLocaleDateString('pt-BR')}. Qtd: ${recebForm.quantidade_recebida || itemSelecionado.quantidade} ${itemSelecionado.unidade || ''}. Obs: ${recebForm.observacao}`

        // Atualizar comprovante_url na conta
        let novoComprovante = contaVinculada.comprovante_url
        if (fotoUrl) {
          try {
            if (novoComprovante && novoComprovante.startsWith('[')) {
              const list = JSON.parse(novoComprovante)
              list.push(fotoUrl)
              novoComprovante = JSON.stringify(list)
            } else if (novoComprovante) {
              novoComprovante = JSON.stringify([novoComprovante, fotoUrl])
            } else {
              novoComprovante = fotoUrl
            }
          } catch {
            novoComprovante = fotoUrl
          }
        }

        await supabase.from('contas').update({
          comprovante_url: novoComprovante,
          observacoes: (contaVinculada.observacoes || '') + '\n' + msgEntrega
        }).eq('id', contaVinculada.id)
      }

      toast('Recebimento confirmado no canteiro! O Financeiro foi notificado da entrega.', 'success')
      setModalReceberOpen(false)
      setItemSelecionado(null)
      await loadData(true)
    } catch (err: any) {
      toast('Erro ao confirmar recebimento: ' + err.message, 'error')
    } finally {
      setSalvandoRecebimento(false)
    }
  }

  // 7. Salvar Nova Mesa Personalizada
  function handleSalvarMesa(e: React.FormEvent) {
    e.preventDefault()
    if (!mesaForm.nome.trim()) return toast('Informe o nome da mesa.', 'error')

    const novaMesa: MesaPersonalizada = {
      id: 'custom-' + Date.now(),
      nome: mesaForm.nome.trim(),
      obra_id: mesaForm.obra_id || undefined,
      prioridade: mesaForm.prioridade !== 'todas' ? mesaForm.prioridade : undefined
    }

    const novas = [...mesasCustom, novaMesa]
    setMesasCustom(novas)
    if (typeof window !== 'undefined') {
      localStorage.setItem('jwa_suprimentos_mesas', JSON.stringify(novas))
    }

    setMesaAtiva(novaMesa.id)
    setModalNovaMesaOpen(false)
    setMesaForm({ nome: '', obra_id: '', prioridade: 'todas' })
    toast(`Mesa "${novaMesa.nome}" criada com sucesso!`, 'success')
  }

  // Excluir Mesa Personalizada
  function handleExcluirMesa(id: string, e: React.MouseEvent) {
    e.stopPropagation()
    const novas = mesasCustom.filter(m => m.id !== id)
    setMesasCustom(novas)
    if (typeof window !== 'undefined') {
      localStorage.setItem('jwa_suprimentos_mesas', JSON.stringify(novas))
    }
    if (mesaAtiva === id) setMesaAtiva('todas')
    toast('Mesa removida.', 'success')
  }

  // Excluir Solicitação de Compra
  async function handleExcluirSuprimento(item: SuprimentoItem) {
    if (!(await confirm(
      'Excluir Solicitação de Compra',
      `Deseja realmente excluir a solicitação "${item.titulo}"? Esta ação não pode ser desfeita.`,
      { confirmLabel: 'Sim, Excluir', confirmColor: '#EF4444' }
    ))) return

    try {
      const { error } = await supabase.from('suprimentos').delete().eq('id', item.id)
      if (error) throw error
      toast('Solicitação excluída com sucesso.', 'success')
      await loadData(true)
    } catch (err: any) {
      toast('Erro ao excluir: ' + err.message, 'error')
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* CABEÇALHO */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 14 }}>
          <PageTitle
            modulo="SUPRIMENTOS"
            titulo="Esteira de Suprimentos & Compras"
            subtitle="Pipeline integrado: Solicitação do Canteiro ➔ Cotação ➔ Aprovação ➔ Lançamento no Financeiro ➔ Recebimento na Obra."
          />

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          {/* Alternância de Visão */}
          <div style={{ display: 'flex', background: C.bgCard, border: `1px solid ${C.border}`, borderRadius: 5, padding: 2 }}>
            <button
              onClick={() => setVisao('esteira')}
              style={{
                ...btnBase,
                padding: '6px 12px',
                background: visao === 'esteira' ? C.amber : 'transparent',
                color: visao === 'esteira' ? '#0A0A0A' : C.inkSoft
              }}
            >
              <Layers size={13} /> Esteira (Kanban)
            </button>
            <button
              onClick={() => setVisao('tabela')}
              style={{
                ...btnBase,
                padding: '6px 12px',
                background: visao === 'tabela' ? C.amber : 'transparent',
                color: visao === 'tabela' ? '#0A0A0A' : C.inkSoft
              }}
            >
              <FileText size={13} /> Tabela Geral
            </button>
          </div>

          <button
            onClick={() => loadData()}
            disabled={loading}
            style={{ ...btnBase, background: C.bgCard, color: C.ink, border: `1px solid ${C.border}` }}
            title="Atualizar dados da esteira"
          >
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
          </button>

          <NotificationCenter />

          <button
            onClick={() => {
              const currentObraId = mesaAtiva.startsWith('obra-') ? mesaAtiva.replace('obra-', '') : ''
              setNovoForm(prev => ({
                ...prev,
                obra_id: currentObraId || prev.obra_id,
                tipo_demanda: abaAtiva === 'servicos' ? 'servico' : abaAtiva === 'locacoes' ? 'locacao' : 'material'
              }))
              setModalNovoOpen(true)
            }}
            style={{ ...btnBase, background: C.amber, color: '#0A0A0A', fontWeight: 900, boxShadow: '0 2px 8px rgba(245, 158, 11, 0.25)' }}
          >
            <Plus size={15} /> {abaAtiva === 'servicos' ? 'Nova Contratação de Serviço' : abaAtiva === 'locacoes' ? 'Nova Locação de Equipamento' : 'Nova Solicitação de Compra'}
          </button>
        </div>
      </div>

      {/* SELETOR DE SUB-ABAS DE SUPRIMENTOS (MATERIAIS / SERVIÇOS / LOCAÇÕES) */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: 12,
        background: C.bgPanel,
        border: `1px solid ${C.border}`,
        borderRadius: 8,
        padding: '8px 12px'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => handleMudarAba('materiais')}
            style={{
              ...btnBase,
              padding: '8px 16px',
              borderRadius: 6,
              background: abaAtiva === 'materiais' ? C.amber : 'rgba(255, 255, 255, 0.03)',
              color: abaAtiva === 'materiais' ? '#0A0A0A' : C.ink,
              border: `1px solid ${abaAtiva === 'materiais' ? C.amber : C.border}`,
              fontSize: 12,
              fontWeight: 800,
              gap: 8
            }}
          >
            <Package size={15} />
            <span>📦 Materiais & Insumos</span>
            <span style={{
              fontSize: 10,
              fontWeight: 900,
              padding: '1px 6px',
              borderRadius: 10,
              background: abaAtiva === 'materiais' ? '#0A0A0A' : 'rgba(255,255,255,0.08)',
              color: abaAtiva === 'materiais' ? C.amber : C.inkSoft
            }}>
              {contagensAbas.materiais}
            </span>
          </button>

          <button
            type="button"
            onClick={() => handleMudarAba('servicos')}
            style={{
              ...btnBase,
              padding: '8px 16px',
              borderRadius: 6,
              background: abaAtiva === 'servicos' ? C.amber : 'rgba(255, 255, 255, 0.03)',
              color: abaAtiva === 'servicos' ? '#0A0A0A' : C.ink,
              border: `1px solid ${abaAtiva === 'servicos' ? C.amber : C.border}`,
              fontSize: 12,
              fontWeight: 800,
              gap: 8
            }}
          >
            <Wrench size={15} />
            <span>🛠️ Contratação de Serviços</span>
            <span style={{
              fontSize: 10,
              fontWeight: 900,
              padding: '1px 6px',
              borderRadius: 10,
              background: abaAtiva === 'servicos' ? '#0A0A0A' : 'rgba(255,255,255,0.08)',
              color: abaAtiva === 'servicos' ? C.amber : C.inkSoft
            }}>
              {contagensAbas.servicos}
            </span>
          </button>

          <button
            type="button"
            onClick={() => handleMudarAba('locacoes')}
            style={{
              ...btnBase,
              padding: '8px 16px',
              borderRadius: 6,
              background: abaAtiva === 'locacoes' ? C.amber : 'rgba(255, 255, 255, 0.03)',
              color: abaAtiva === 'locacoes' ? '#0A0A0A' : C.ink,
              border: `1px solid ${abaAtiva === 'locacoes' ? C.amber : C.border}`,
              fontSize: 12,
              fontWeight: 800,
              gap: 8
            }}
          >
            <Truck size={15} />
            <span>🚜 Locações de Equipamentos</span>
            <span style={{
              fontSize: 10,
              fontWeight: 900,
              padding: '1px 6px',
              borderRadius: 10,
              background: abaAtiva === 'locacoes' ? '#0A0A0A' : 'rgba(255,255,255,0.08)',
              color: abaAtiva === 'locacoes' ? C.amber : C.inkSoft
            }}>
              {contagensAbas.locacoes}
            </span>
          </button>
        </div>

        <div style={{ fontSize: 11, color: C.inkSoft }}>
          {abaAtiva === 'materiais' && 'Gerenciando compras físicas, cotações de materiais e entregas no canteiro.'}
          {abaAtiva === 'servicos' && 'Gerenciando contratos de empreiteiros, medições mensais e escopo de serviços.'}
          {abaAtiva === 'locacoes' && 'Gerenciando aluguel de máquinas, equipamentos, períodos de vigência e devolução.'}
        </div>
      </div>

      {/* CARDS DE INDICADORES (KPIS) */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12 }}>
        <div style={{ background: C.bgPanel, border: `1px solid ${C.border}`, borderRadius: 6, padding: '12px 16px', display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{ background: 'rgba(59, 130, 246, 0.12)', border: '1px solid rgba(59, 130, 246, 0.3)', padding: 10, borderRadius: 6 }}>
            <ShoppingCart size={18} color="#3B82F6" />
          </div>
          <div>
            <span style={labelStyle}>Total em Aberto</span>
            <div style={{ fontSize: 16, fontWeight: 900, color: C.ink, fontFamily: 'monospace' }}>
              R$ {kpis.totalAberto.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </div>
          </div>
        </div>

        <div style={{ background: C.bgPanel, border: `1px solid ${C.border}`, borderRadius: 6, padding: '12px 16px', display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{ background: 'rgba(245, 158, 11, 0.12)', border: '1px solid rgba(245, 158, 11, 0.3)', padding: 10, borderRadius: 6 }}>
            <Layers size={18} color={C.amber} />
          </div>
          <div>
            <span style={labelStyle}>Em Cotação</span>
            <div style={{ fontSize: 18, fontWeight: 900, color: C.amber }}>
              {kpis.emCotacao} <span style={{ fontSize: 11, fontWeight: 600, color: C.inkSoft }}>pedidos</span>
            </div>
          </div>
        </div>

        <div style={{ background: C.bgPanel, border: `1px solid ${C.border}`, borderRadius: 6, padding: '12px 16px', display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{ background: 'rgba(139, 92, 246, 0.12)', border: '1px solid rgba(139, 92, 246, 0.3)', padding: 10, borderRadius: 6 }}>
            <ShieldCheck size={18} color="#8B5CF6" />
          </div>
          <div>
            <span style={labelStyle}>Aguardando Aprovação</span>
            <div style={{ fontSize: 18, fontWeight: 900, color: '#8B5CF6' }}>
              {kpis.aguardandoAprovacao} <span style={{ fontSize: 11, fontWeight: 600, color: C.inkSoft }}>pedidos</span>
            </div>
          </div>
        </div>

        <div style={{ background: C.bgPanel, border: `1px solid ${C.border}`, borderRadius: 6, padding: '12px 16px', display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{ background: 'rgba(6, 182, 212, 0.12)', border: '1px solid rgba(6, 182, 212, 0.3)', padding: 10, borderRadius: 6 }}>
            <DollarSign size={18} color="#06B6D4" />
          </div>
          <div>
            <span style={labelStyle}>Lançados no Financeiro</span>
            <div style={{ fontSize: 16, fontWeight: 900, color: '#06B6D4', fontFamily: 'monospace' }}>
              R$ {kpis.valorLancado.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </div>
            <div style={{ fontSize: 10, color: C.inkSoft, marginTop: 1 }}>{kpis.lancadosNoFinanceiro} contas geradas</div>
          </div>
        </div>

        <div style={{ background: C.bgPanel, border: `1px solid ${C.border}`, borderRadius: 6, padding: '12px 16px', display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{ background: 'rgba(16, 185, 129, 0.12)', border: '1px solid rgba(16, 185, 129, 0.3)', padding: 10, borderRadius: 6 }}>
            <CheckCircle2 size={18} color="#10B981" />
          </div>
          <div>
            <span style={labelStyle}>Entregues no Canteiro</span>
            <div style={{ fontSize: 18, fontWeight: 900, color: '#10B981' }}>
              {kpis.entreguesNaObra} <span style={{ fontSize: 11, fontWeight: 600, color: C.inkSoft }}>concluídos</span>
            </div>
          </div>
        </div>
      </div>

      {/* MESAS DE OPERAÇÃO (TABS PADRÃO + PERSONALIZADAS) */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, borderBottom: `1px solid ${C.border}`, paddingBottom: 6 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          {/* Mesas Fixas Padrão */}
          <button
            onClick={() => setMesaAtiva('todas')}
            style={{
              ...btnBase,
              padding: '6px 12px',
              background: mesaAtiva === 'todas' ? C.amber : 'transparent',
              color: mesaAtiva === 'todas' ? '#0A0A0A' : C.inkSoft,
              border: `1px solid ${mesaAtiva === 'todas' ? C.amber : C.border}`
            }}
          >
            <Building2 size={12} /> Todas as Obras (Geral)
          </button>

          <button
            onClick={() => setMesaAtiva('minhas')}
            style={{
              ...btnBase,
              padding: '6px 12px',
              background: mesaAtiva === 'minhas' ? C.amber : 'transparent',
              color: mesaAtiva === 'minhas' ? '#0A0A0A' : C.inkSoft,
              border: `1px solid ${mesaAtiva === 'minhas' ? C.amber : C.border}`
            }}
          >
            <User size={12} /> Minhas Demandas
            {suprimentos.filter(s => s.responsavel_id === colaboradorAtivo?.id && matchesAba(getTipoDemanda(s), abaAtiva) && s.status !== 'Arquivado').length > 0 && (
              <span style={{
                marginLeft: 5,
                fontSize: 9.5,
                fontWeight: 900,
                background: mesaAtiva === 'minhas' ? '#0A0A0A' : C.amber,
                color: mesaAtiva === 'minhas' ? C.amber : '#0A0A0A',
                padding: '1px 5px',
                borderRadius: 8
              }}>
                {suprimentos.filter(s => s.responsavel_id === colaboradorAtivo?.id && matchesAba(getTipoDemanda(s), abaAtiva) && s.status !== 'Arquivado').length}
              </span>
            )}
          </button>

          <button
            onClick={() => setMesaAtiva('urgentes')}
            style={{
              ...btnBase,
              padding: '6px 12px',
              background: mesaAtiva === 'urgentes' ? '#EF4444' : 'transparent',
              color: mesaAtiva === 'urgentes' ? '#FFFFFF' : C.inkSoft,
              border: `1px solid ${mesaAtiva === 'urgentes' ? '#EF4444' : C.border}`,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6
            }}
          >
            <AlertTriangle size={12} /> ⚡ Urgentes & Críticas
            {suprimentos.filter(s => (s.prioridade === 'urgente' || s.prioridade === 'alta') && matchesAba(getTipoDemanda(s), abaAtiva) && s.status !== 'Entregue' && s.status !== 'Arquivado').length > 0 && (
              <span style={{
                fontSize: 9.5,
                fontWeight: 900,
                background: mesaAtiva === 'urgentes' ? '#FFFFFF' : '#EF4444',
                color: mesaAtiva === 'urgentes' ? '#EF4444' : '#FFFFFF',
                padding: '1px 5px',
                borderRadius: 8
              }}>
                {suprimentos.filter(s => (s.prioridade === 'urgente' || s.prioridade === 'alta') && matchesAba(getTipoDemanda(s), abaAtiva) && s.status !== 'Entregue' && s.status !== 'Arquivado').length}
              </span>
            )}
          </button>

          {/* Mesas Automáticas por Obra Cadastrada */}
          {obras.map(o => {
            const countObraNaAba = suprimentos.filter(s => s.obra_id === o.id && matchesAba(getTipoDemanda(s), abaAtiva) && s.status !== 'Entregue' && s.status !== 'Arquivado').length
            const countObraOutras = suprimentos.filter(s => s.obra_id === o.id && !matchesAba(getTipoDemanda(s), abaAtiva) && s.status !== 'Entregue' && s.status !== 'Arquivado').length
            const isAtiva = mesaAtiva === `obra-${o.id}`
            return (
              <button
                key={o.id}
                onClick={() => setMesaAtiva(`obra-${o.id}`)}
                style={{
                  ...btnBase,
                  padding: '6px 12px',
                  background: isAtiva ? C.amber : 'transparent',
                  color: isAtiva ? '#0A0A0A' : C.inkSoft,
                  border: `1px solid ${isAtiva ? C.amber : C.border}`,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6
                }}
                title={`Mesa da obra: ${o.nome}${o.cliente ? ` (${o.cliente})` : ''}${countObraOutras > 0 ? ` • ${countObraOutras} pedido(s) em outras seções` : ''}`}
              >
                <span>🏢 {o.nome}</span>
                {countObraNaAba > 0 && (
                  <span style={{
                    fontSize: 9.5,
                    fontWeight: 900,
                    background: isAtiva ? '#0A0A0A' : C.amber,
                    color: isAtiva ? C.amber : '#0A0A0A',
                    padding: '1px 5px',
                    borderRadius: 8
                  }}>
                    {countObraNaAba}
                  </span>
                )}
                {countObraNaAba === 0 && countObraOutras > 0 && (
                  <span
                    title={`${countObraOutras} pedido(s) em outras seções`}
                    style={{
                      fontSize: 9,
                      fontWeight: 700,
                      background: isAtiva ? 'rgba(0,0,0,0.25)' : 'rgba(255,255,255,0.06)',
                      color: isAtiva ? '#0A0A0A' : C.inkSoft,
                      padding: '1px 5px',
                      borderRadius: 8,
                      border: `1px dashed ${isAtiva ? 'rgba(0,0,0,0.3)' : C.border}`
                    }}
                  >
                    {countObraOutras} em out.
                  </span>
                )}
              </button>
            )
          })}

          {/* Mesas Personalizadas Criadas pelo Usuário */}
          {mesasCustom.map(m => (
            <div
              key={m.id}
              onClick={() => setMesaAtiva(m.id)}
              style={{
                ...btnBase,
                padding: '6px 10px',
                background: mesaAtiva === m.id ? C.amber : 'transparent',
                color: mesaAtiva === m.id ? '#0A0A0A' : C.inkSoft,
                border: `1px solid ${mesaAtiva === m.id ? C.amber : C.border}`,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6
              }}
            >
              <span>📁 {m.nome}</span>
              <button
                type="button"
                onClick={(e) => handleExcluirMesa(m.id, e)}
                style={{ border: 'none', background: 'transparent', color: 'inherit', cursor: 'pointer', opacity: 0.6, padding: 0 }}
                title="Remover mesa personalizada"
              >
                <X size={11} />
              </button>
            </div>
          ))}

          <button
            onClick={() => setModalNovaMesaOpen(true)}
            style={{
              ...btnBase,
              padding: '6px 12px',
              background: 'transparent',
              color: C.inkSoft,
              border: `1px dashed ${C.border}`
            }}
            title="Criar nova mesa operacional personalizada"
          >
            <Plus size={12} /> Nova Mesa Personalizada
          </button>
        </div>
      </div>

      {/* BARRA DE FILTROS & BUSCA */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, background: C.bgPanel, border: `1px solid ${C.border}`, borderRadius: 6, padding: '10px 14px' }}>
        <div style={{ position: 'relative', minWidth: 260, flex: 1 }}>
          <Search size={14} color={C.inkSoft} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)' }} />
          <input
            style={{ ...inputStyle, paddingLeft: 32 }}
            placeholder="Buscar por material, fornecedor, obra, solicitante..."
            value={busca}
            onChange={e => setBusca(e.target.value)}
          />
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span style={{ fontSize: 11, fontWeight: 700, color: C.inkSoft }}>Prioridade:</span>
            <select
              style={{ ...inputStyle, width: 'auto', padding: '6px 10px', fontSize: 11 }}
              value={filtroPrioridade}
              onChange={e => setFiltroPrioridade(e.target.value)}
            >
              <option value="todas">Todas</option>
              <option value="urgente">Urgente</option>
              <option value="alta">Alta</option>
              <option value="media">Média</option>
              <option value="baixa">Baixa</option>
            </select>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span style={{ fontSize: 11, fontWeight: 700, color: C.inkSoft }}>Financeiro:</span>
            <select
              style={{ ...inputStyle, width: 'auto', padding: '6px 10px', fontSize: 11 }}
              value={filtroStatusFinanceiro}
              onChange={e => setFiltroStatusFinanceiro(e.target.value)}
            >
              <option value="todos">Todos</option>
              <option value="lancado">Lançado (Pendente)</option>
              <option value="bloqueado">🔒 Bloqueado (&gt; R$ 30k)</option>
              <option value="pago">Pago</option>
              <option value="pendente_financeiro">⚠️ Aprovado s/ Financeiro (Manual)</option>
              <option value="sem_conta">Ainda não Aprovado</option>
            </select>
          </div>

          {/* Filtro por Data / Período */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', background: C.bgCard, border: `1px solid ${(filtroDataInicio || filtroDataFim) ? C.amber : C.border}`, borderRadius: 6, padding: '3px 8px' }}>
            <Calendar size={12} color={(filtroDataInicio || filtroDataFim) ? C.amber : C.inkSoft} />
            <select
              style={{ ...inputStyle, width: 'auto', padding: '4px 6px', fontSize: 11, border: 'none', background: 'transparent' }}
              value={filtroTipoData}
              onChange={e => setFiltroTipoData(e.target.value as 'criacao' | 'vencimento' | 'entrega')}
              title="Escolha qual data do pedido deseja filtrar"
            >
              <option value="criacao">Data do Pedido</option>
              <option value="vencimento">Data Vencimento</option>
              <option value="entrega">Previsão Entrega</option>
            </select>

            <div style={{ width: 1, height: 14, background: C.border }} />

            <select
              style={{ ...inputStyle, width: 'auto', padding: '4px 6px', fontSize: 11, border: 'none', background: 'transparent', fontWeight: (filtroDataInicio || filtroDataFim) ? 800 : 600, color: (filtroDataInicio || filtroDataFim) ? C.amber : C.ink }}
              value={filtroPeriodo}
              onChange={e => aplicarPeriodoRapido(e.target.value)}
              title="Atalhos rápidos de período"
            >
              <option value="todos">Todo o período</option>
              <option value="hoje">Hoje</option>
              <option value="7dias">Últimos 7 dias</option>
              <option value="30dias">Últimos 30 dias</option>
              <option value="mes_atual">Este mês</option>
              <option value="mes_passado">Mês passado</option>
              <option value="personalizado">Personalizado</option>
            </select>

            <input
              type="date"
              value={filtroDataInicio}
              onChange={e => {
                setFiltroDataInicio(e.target.value)
                setFiltroPeriodo(e.target.value || filtroDataFim ? 'personalizado' : 'todos')
              }}
              title="Data inicial"
              style={{ ...inputStyle, width: 122, padding: '3px 6px', fontSize: 11 }}
            />
            <span style={{ fontSize: 10, color: C.inkSoft }}>até</span>
            <input
              type="date"
              value={filtroDataFim}
              onChange={e => {
                setFiltroDataFim(e.target.value)
                setFiltroPeriodo(filtroDataInicio || e.target.value ? 'personalizado' : 'todos')
              }}
              title="Data final"
              style={{ ...inputStyle, width: 122, padding: '3px 6px', fontSize: 11 }}
            />
          </div>

          {/* Botão de Controle da Coluna de Arquivados na Esteira */}
          {visao === 'esteira' && (
            <>
              {/* Setinhas para passar a esteira pro lado */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 2, background: C.bgCard, border: `1px solid ${C.border}`, borderRadius: 5, padding: 2 }}>
                <button
                  type="button"
                  onClick={() => rolarEsteira('esquerda')}
                  disabled={!podeRolarEsquerda}
                  style={{
                    border: 'none',
                    background: 'transparent',
                    color: podeRolarEsquerda ? C.ink : C.inkSoft,
                    opacity: podeRolarEsquerda ? 1 : 0.35,
                    cursor: podeRolarEsquerda ? 'pointer' : 'not-allowed',
                    padding: '5px 8px',
                    borderRadius: 4,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 3,
                    fontSize: 11,
                    fontWeight: 800
                  }}
                  title="Rolar esteira para a esquerda"
                >
                  <ChevronLeft size={14} />
                  <span>Anterior</span>
                </button>
                <div style={{ width: 1, height: 16, background: C.border }} />
                <button
                  type="button"
                  onClick={() => rolarEsteira('direita')}
                  disabled={!podeRolarDireita}
                  style={{
                    border: 'none',
                    background: 'transparent',
                    color: podeRolarDireita ? C.ink : C.inkSoft,
                    opacity: podeRolarDireita ? 1 : 0.35,
                    cursor: podeRolarDireita ? 'pointer' : 'not-allowed',
                    padding: '5px 8px',
                    borderRadius: 4,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 3,
                    fontSize: 11,
                    fontWeight: 800
                  }}
                  title="Rolar esteira para a direita"
                >
                  <span>Próxima</span>
                  <ChevronRight size={14} />
                </button>
              </div>

              <button
                type="button"
                onClick={() => setColunaArquivadosRecolhida(prev => !prev)}
                style={{
                  ...btnBase,
                  padding: '6px 11px',
                  background: !colunaArquivadosRecolhida ? 'rgba(100, 116, 139, 0.22)' : 'transparent',
                  color: !colunaArquivadosRecolhida ? C.ink : C.inkSoft,
                  border: `1px solid ${!colunaArquivadosRecolhida ? '#64748B' : C.border}`,
                  gap: 6
                }}
                title={colunaArquivadosRecolhida ? 'Expandir coluna de pedidos arquivados' : 'Recolher coluna de pedidos arquivados'}
              >
                <Archive size={12} color="#64748B" />
                <span>Arquivados ({kpis.arquivados})</span>
                <span style={{ fontSize: 9.5, opacity: 0.7 }}>
                  {colunaArquivadosRecolhida ? '▸ Abrir' : '◂ Fechar'}
                </span>
              </button>
            </>
          )}

          {(busca || filtroPrioridade !== 'todas' || filtroStatusFinanceiro !== 'todos' || filtroDataInicio || filtroDataFim) && (
            <button
              onClick={() => {
                setBusca('')
                setFiltroPrioridade('todas')
                setFiltroStatusFinanceiro('todos')
                setFiltroPeriodo('todos')
                setFiltroDataInicio('')
                setFiltroDataFim('')
              }}
              style={{ ...btnBase, padding: '6px 10px', background: C.bgCard, color: C.inkSoft, border: `1px solid ${C.border}` }}
            >
              Limpar Filtros
            </button>
          )}

          {(filtroDataInicio || filtroDataFim) && (
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: 'rgba(245, 158, 11, 0.12)', border: '1px solid rgba(245, 158, 11, 0.35)', borderRadius: 6, padding: '5px 10px', fontSize: 11, color: C.ink }}>
              <span style={{ fontWeight: 800, color: C.amber }}>{suprimentosFiltrados.length} pedido(s)</span>
              <span style={{ color: C.inkSoft }}>no período · Total:</span>
              <strong style={{ color: '#10B981', fontFamily: 'monospace' }}>
                R$ {suprimentosFiltrados.reduce((acc, s) => acc + (Number(s.valor) || 0), 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </strong>
            </div>
          )}
        </div>
      </div>

      {/* BANNER INTELIGENTE: PEDIDOS EM OUTRAS SEÇÕES PARA A OBRA SELECIONADA */}
      {alertaOutrasAbas && (
        <div style={{
          background: 'rgba(245, 158, 11, 0.08)',
          border: '1px solid rgba(245, 158, 11, 0.3)',
          borderRadius: 8,
          padding: '10px 16px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 12,
          marginTop: -2,
          marginBottom: 4
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{ background: 'rgba(245, 158, 11, 0.16)', padding: 6, borderRadius: 6, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Info size={16} color={C.amber} />
            </div>
            <span style={{ fontSize: 12, color: C.ink }}>
              A obra <strong>{alertaOutrasAbas.obraNome}</strong> não possui pedidos nesta seção, mas possui:{' '}
              {alertaOutrasAbas.outras.map((o, idx) => (
                <span key={o.abaDestino}>
                  {idx > 0 && ' e '}
                  <strong>{o.count} {o.count === 1 ? 'demanda' : 'demandas'}</strong> em <strong>{o.abaNome}</strong>
                </span>
              ))}.
            </span>
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            {alertaOutrasAbas.outras.map(o => (
              <button
                key={o.abaDestino}
                type="button"
                onClick={() => handleMudarAba(o.abaDestino)}
                style={{
                  ...btnBase,
                  padding: '6px 14px',
                  background: C.amber,
                  color: '#0A0A0A',
                  fontWeight: 800,
                  fontSize: 11,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5
                }}
              >
                <span>Ver em {o.abaNome}</span>
                <ArrowRight size={13} />
              </button>
            ))}
          </div>
        </div>
      )}

      {/* CONTEÚDO PRINCIPAL: ESTEIRA OU TABELA */}
      {visao === 'esteira' ? (
        <div style={{ position: 'relative' }}>
          {/* Botão Flutuante Esquerdo Sutil */}
          {podeRolarEsquerda && (
            <button
              type="button"
              onClick={() => rolarEsteira('esquerda')}
              style={{
                position: 'absolute',
                left: -6,
                top: 240,
                zIndex: 25,
                width: 28,
                height: 28,
                borderRadius: '50%',
                background: 'rgba(23, 23, 23, 0.75)',
                backdropFilter: 'blur(6px)',
                border: `1px solid ${C.border}`,
                color: C.inkSoft,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                boxShadow: '0 2px 8px rgba(0,0,0,0.25)',
                transition: 'all 0.15s ease',
                opacity: 0.65
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.opacity = '1'
                e.currentTarget.style.color = C.ink
                e.currentTarget.style.borderColor = C.amber
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.opacity = '0.65'
                e.currentTarget.style.color = C.inkSoft
                e.currentTarget.style.borderColor = C.border
              }}
              title="Rolar esteira para a esquerda"
            >
              <ChevronLeft size={14} />
            </button>
          )}

          {/* Botão Flutuante Direito Sutil */}
          {podeRolarDireita && (
            <button
              type="button"
              onClick={() => rolarEsteira('direita')}
              style={{
                position: 'absolute',
                right: -6,
                top: 240,
                zIndex: 25,
                width: 28,
                height: 28,
                borderRadius: '50%',
                background: 'rgba(23, 23, 23, 0.75)',
                backdropFilter: 'blur(6px)',
                border: `1px solid ${C.border}`,
                color: C.inkSoft,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                boxShadow: '0 2px 8px rgba(0,0,0,0.25)',
                transition: 'all 0.15s ease',
                opacity: 0.65
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.opacity = '1'
                e.currentTarget.style.color = C.ink
                e.currentTarget.style.borderColor = C.amber
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.opacity = '0.65'
                e.currentTarget.style.color = C.inkSoft
                e.currentTarget.style.borderColor = C.border
              }}
              title="Rolar esteira para a direita"
            >
              <ChevronRight size={14} />
            </button>
          )}


          <div
            ref={esteiraRef}
            onMouseDown={handleMouseDownScroll}
            onMouseMove={handleMouseMoveScroll}
            onMouseUp={handleMouseUpOrLeaveScroll}
            onMouseLeave={handleMouseUpOrLeaveScroll}
            onTouchStart={handleTouchStartScroll}
            onTouchMove={handleTouchMoveScroll}
            onTouchEnd={handleTouchEndScroll}
            style={{
              display: 'grid',
              gridTemplateColumns: colunaArquivadosRecolhida ? 'repeat(5, minmax(280px, 1fr)) 58px' : 'repeat(5, minmax(280px, 1fr)) minmax(310px, 1fr)',
              gap: 14,
              alignItems: 'start',
              overflowX: 'auto',
              paddingBottom: 16,
              scrollbarWidth: 'thin',
              scrollBehavior: isGrabbing ? 'auto' : 'smooth',
              cursor: isGrabbing ? 'grabbing' : 'default',
              userSelect: isGrabbing ? 'none' : 'auto',
              WebkitOverflowScrolling: 'touch'
            }}
          >
          {colunasAtivas.map(col => {
            const cardsDaColuna = suprimentosFiltrados.filter(s => s.status === col.id)
            const valorTotalColuna = cardsDaColuna.reduce((acc, s) => acc + (s.valor || 0), 0)
            const Icon = col.icone
            const isDragOver = dragOverCol === col.id

            // SE FOR COLUNA DE ARQUIVADOS E ESTIVER RECOLHIDA: EXIBE DOCK VERTICAL COMPACTO
            if (col.id === 'Arquivado' && colunaArquivadosRecolhida) {
              return (
                <div
                  key="col-arquivados-recolhida"
                  onClick={() => setColunaArquivadosRecolhida(false)}
                  onDragOver={(e) => {
                    e.preventDefault()
                    e.dataTransfer.dropEffect = 'move'
                    if (dragOverCol !== 'Arquivado') setDragOverCol('Arquivado')
                  }}
                  onDragLeave={(e) => {
                    if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                      setDragOverCol(null)
                    }
                  }}
                  onDrop={(e) => {
                    e.preventDefault()
                    setDragOverCol(null)
                    const cardId = e.dataTransfer.getData('text/plain') || draggingCardId
                    if (cardId) {
                      const itemArrastado = suprimentos.find(s => s.id === cardId)
                      if (itemArrastado && itemArrastado.status !== 'Arquivado') {
                        handleMoverEtapa(itemArrastado, 'Arquivado')
                      }
                    }
                    setDraggingCardId(null)
                  }}
                  style={{
                    width: 58,
                    minWidth: 58,
                    background: isDragOver ? 'rgba(100, 116, 139, 0.22)' : 'rgba(255, 255, 255, 0.02)',
                    border: isDragOver ? '2px dashed #64748B' : `1px dashed ${C.border}`,
                    borderRadius: 8,
                    padding: '16px 6px',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    minHeight: 520,
                    cursor: 'pointer',
                    transition: 'all 0.15s ease',
                    userSelect: 'none',
                    boxShadow: isDragOver ? '0 0 16px rgba(100, 116, 139, 0.4)' : 'none'
                  }}
                  title="Clique para expandir os pedidos arquivados ou solte um card aqui para arquivar"
                >
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
                    <div style={{ background: 'rgba(100, 116, 139, 0.16)', padding: 7, borderRadius: 6, color: '#94A3B8' }}>
                      <Archive size={16} />
                    </div>
                    <span style={{ fontSize: 10, fontWeight: 900, background: '#64748B', color: '#FFFFFF', padding: '2px 6px', borderRadius: 10 }}>
                      {cardsDaColuna.length}
                    </span>
                  </div>

                  <div style={{
                    writingMode: 'vertical-rl',
                    textOrientation: 'mixed',
                    transform: 'rotate(180deg)',
                    fontSize: 10.5,
                    fontWeight: 800,
                    letterSpacing: '0.12em',
                    color: isDragOver ? '#94A3B8' : C.inkSoft,
                    textTransform: 'uppercase',
                    whiteSpace: 'nowrap'
                  }}>
                    {isDragOver ? '⬇ Soltar p/ Arquivar' : '6. Arquivados'}
                  </div>

                  <div style={{ color: C.inkSoft, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3 }}>
                    <ChevronLeft size={15} color="#94A3B8" />
                    <span style={{ fontSize: 8.5, fontWeight: 700, textTransform: 'uppercase', color: '#94A3B8' }}>Abrir</span>
                  </div>
                </div>
              )
            }

            return (
              <div
                key={col.id}
                onDragOver={(e) => {
                  e.preventDefault()
                  e.dataTransfer.dropEffect = 'move'
                  if (dragOverCol !== col.id) setDragOverCol(col.id)
                }}
                onDragLeave={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                    setDragOverCol(null)
                  }
                }}
                onDrop={(e) => {
                  e.preventDefault()
                  setDragOverCol(null)
                  const cardId = e.dataTransfer.getData('text/plain') || draggingCardId
                  if (cardId) {
                    const itemArrastado = suprimentos.find(s => s.id === cardId)
                    if (itemArrastado && itemArrastado.status !== col.id) {
                      handleMoverEtapa(itemArrastado, col.id)
                    }
                  }
                  setDraggingCardId(null)
                }}
                style={{
                  background: isDragOver ? `${col.cor}0D` : C.bgPanel,
                  border: isDragOver ? `2px dashed ${col.cor}` : `1px solid ${C.border}`,
                  borderRadius: 8,
                  padding: 12,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                  minHeight: 520,
                  transition: 'background 0.15s ease, border-color 0.15s ease, box-shadow 0.15s ease',
                  boxShadow: isDragOver ? `0 0 20px ${col.cor}25` : 'none'
                }}
              >
                {/* Cabeçalho da Coluna */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: `1px solid ${C.border}`, paddingBottom: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <div style={{ background: col.bg, border: `1px solid ${col.cor}44`, padding: 6, borderRadius: 5 }}>
                      <Icon size={14} color={col.cor} />
                    </div>
                    <div>
                      <h4 style={{ margin: 0, fontSize: 12, fontWeight: 900, color: C.ink }}>
                        {col.nome}
                      </h4>
                      <p style={{ margin: '1px 0 0', fontSize: 10, color: C.inkSoft }}>
                        {col.descricao}
                      </p>
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span style={{ fontSize: 11, fontWeight: 900, background: col.bg, color: col.cor, padding: '2px 7px', borderRadius: 12 }}>
                      {cardsDaColuna.length}
                    </span>
                    {col.id === 'Arquivado' ? (
                      <button
                        type="button"
                        onClick={() => setColunaArquivadosRecolhida(true)}
                        style={{
                          border: 'none',
                          background: col.bg,
                          color: col.cor,
                          width: 22,
                          height: 22,
                          borderRadius: 4,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          cursor: 'pointer',
                          transition: 'opacity 0.15s ease'
                        }}
                        title="Recolher coluna de Arquivados"
                      >
                        <Minimize2 size={12} />
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          const currentObra = mesaAtiva.startsWith('obra-') ? mesaAtiva.replace('obra-', '') : ''
                          setQuickObraId(currentObra)
                          setQuickTitulo('')
                          setColunaCriacaoAtiva(col.id)
                        }}
                        style={{
                          border: 'none',
                          background: col.bg,
                          color: col.cor,
                          width: 22,
                          height: 22,
                          borderRadius: 4,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          cursor: 'pointer',
                          transition: 'opacity 0.15s ease'
                        }}
                        title={`Criar nova demanda na etapa "${col.nome}"`}
                      >
                        <Plus size={13} />
                      </button>
                    )}
                  </div>
                </div>

                {/* Subtotal da Coluna */}
                {valorTotalColuna > 0 && (
                  <div style={{ fontSize: 10, color: C.inkSoft, display: 'flex', justifyContent: 'space-between', padding: '0 2px' }}>
                    <span>Subtotal:</span>
                    <strong style={{ color: C.ink, fontFamily: 'monospace' }}>
                      R$ {valorTotalColuna.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </strong>
                  </div>
                )}

                {/* Lista de Cards da Coluna */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {col.id === 'Arquivado' ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {/* Campo de Busca Interno de Arquivados */}
                      <div style={{ position: 'relative' }}>
                        <Search size={12} color={C.inkSoft} style={{ position: 'absolute', left: 8, top: '50%', transform: 'translateY(-50%)' }} />
                        <input
                          placeholder="Buscar arquivados..."
                          value={buscaArquivados}
                          onChange={e => setBuscaArquivados(e.target.value)}
                          style={{
                            ...inputStyle,
                            paddingLeft: 26,
                            paddingRight: buscaArquivados ? 24 : 8,
                            paddingTop: 5,
                            paddingBottom: 5,
                            fontSize: 11,
                            background: C.bgCard
                          }}
                        />
                        {buscaArquivados && (
                          <button
                            onClick={() => setBuscaArquivados('')}
                            style={{ position: 'absolute', right: 6, top: '50%', transform: 'translateY(-50%)', border: 'none', background: 'none', color: C.inkSoft, cursor: 'pointer', padding: 2 }}
                            title="Limpar busca"
                          >
                            <X size={11} />
                          </button>
                        )}
                      </div>

                      {/* Lista Compacta de Arquivados */}
                      {(() => {
                        const arquivadosFiltrados = cardsDaColuna.filter(item => {
                          if (!buscaArquivados.trim()) return true
                          const q = buscaArquivados.toLowerCase().trim()
                          const forn = (item.fornecedor || '').toLowerCase()
                          const cod = (item.codigo || `oc-${item.id.slice(0, 6)}`).toLowerCase()
                          const tit = (item.titulo || '').toLowerCase()
                          const sol = (item.solicitante || '').toLowerCase()
                          return tit.includes(q) || cod.includes(q) || forn.includes(q) || sol.includes(q)
                        })

                        const arquivadosExibidos = arquivadosFiltrados.slice(0, limiteArquivados)

                        if (arquivadosFiltrados.length === 0) {
                          return (
                            <div style={{
                              padding: '30px 10px',
                              textAlign: 'center',
                              color: C.inkSoft,
                              fontSize: 11,
                              border: `1px dashed ${C.border}`,
                              borderRadius: 6,
                              background: 'rgba(255,255,255,0.02)'
                            }}>
                              {buscaArquivados ? 'Nenhum arquivado encontrado para esta busca.' : 'Nenhum pedido arquivado ainda. Conclua e arquive pedidos entregues.'}
                            </div>
                          )
                        }

                        return (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                            {arquivadosExibidos.map(item => {
                              const obra = obras.find(o => o.id === item.obra_id)
                              return (
                                <div
                                  key={item.id}
                                  draggable={true}
                                  onDragStart={(e) => {
                                    e.dataTransfer.setData('text/plain', item.id)
                                    setDraggingCardId(item.id)
                                  }}
                                  onDragEnd={() => setDraggingCardId(null)}
                                  onClick={() => handleAbrirCardDrawer(item)}
                                  style={{
                                    background: C.bgCard,
                                    border: `1px solid ${C.border}`,
                                    borderRadius: 6,
                                    padding: '9px 10px',
                                    display: 'flex',
                                    flexDirection: 'column',
                                    gap: 5,
                                    cursor: 'pointer',
                                    transition: 'all 0.15s ease'
                                  }}
                                  onMouseEnter={(e) => {
                                    e.currentTarget.style.borderColor = '#64748B'
                                    e.currentTarget.style.boxShadow = '0 2px 8px rgba(0,0,0,0.1)'
                                  }}
                                  onMouseLeave={(e) => {
                                    e.currentTarget.style.borderColor = C.border
                                    e.currentTarget.style.boxShadow = 'none'
                                  }}
                                >
                                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                                    <span style={{ fontSize: 9.5, fontWeight: 800, color: '#94A3B8', fontFamily: 'monospace' }}>
                                      {item.codigo || `OC-${item.id.slice(0, 6).toUpperCase()}`}
                                    </span>
                                    <span style={{ fontSize: 9, color: C.inkSoft, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 130 }}>
                                      🏢 {obra?.nome || item.obra_nome_manual || 'Geral'}
                                    </span>
                                  </div>

                                  <div style={{ fontSize: 11.5, fontWeight: 800, color: C.ink, lineHeight: 1.3 }}>
                                    {item.titulo}
                                  </div>

                                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 10, borderTop: `1px solid ${C.border}`, paddingTop: 4, marginTop: 1 }}>
                                    <span style={{ color: C.inkSoft, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 130 }}>
                                      {item.fornecedor || 'Sem fornecedor'}
                                    </span>
                                    <strong style={{ color: '#10B981', fontFamily: 'monospace' }}>
                                      {item.valor ? `R$ ${item.valor.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : '-'}
                                    </strong>
                                  </div>

                                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, paddingTop: 4, borderTop: `1px dashed ${C.border}` }} onClick={e => e.stopPropagation()}>
                                    <button
                                      type="button"
                                      onClick={() => handleAbrirCardDrawer(item)}
                                      style={{
                                        border: `1px solid ${C.border}`,
                                        background: 'rgba(255,255,255,0.03)',
                                        color: C.inkSoft,
                                        padding: '2px 7px',
                                        borderRadius: 4,
                                        fontSize: 9.5,
                                        fontWeight: 700,
                                        cursor: 'pointer',
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        gap: 4
                                      }}
                                    >
                                      <Eye size={10} /> Detalhes
                                    </button>

                                    <button
                                      type="button"
                                      onClick={() => handleMoverEtapa(item, 'Entregue')}
                                      style={{
                                        border: '1px solid rgba(16, 185, 129, 0.3)',
                                        background: 'rgba(16, 185, 129, 0.1)',
                                        color: '#10B981',
                                        padding: '2px 7px',
                                        borderRadius: 4,
                                        fontSize: 9.5,
                                        fontWeight: 800,
                                        cursor: 'pointer',
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        gap: 3
                                      }}
                                      title="Desarquivar pedido (retornar para Entregue no canteiro)"
                                    >
                                      <ArchiveRestore size={10} /> Reabrir
                                    </button>
                                  </div>
                                </div>
                              )
                            })}

                            {arquivadosFiltrados.length > limiteArquivados && (
                              <button
                                type="button"
                                onClick={() => setLimiteArquivados(l => l + 15)}
                                style={{
                                  ...btnBase,
                                  width: '100%',
                                  padding: '6px 10px',
                                  fontSize: 10,
                                  background: 'rgba(100, 116, 139, 0.12)',
                                  color: '#94A3B8',
                                  border: '1px dashed #64748B',
                                  borderRadius: 6
                                }}
                              >
                                Carregar mais ({arquivadosFiltrados.length - arquivadosExibidos.length} restantes)
                              </button>
                            )}

                            <div style={{ textAlign: 'center', paddingTop: 3 }}>
                              <button
                                type="button"
                                onClick={() => setColunaArquivadosRecolhida(true)}
                                style={{
                                  border: 'none',
                                  background: 'transparent',
                                  color: C.inkSoft,
                                  fontSize: 9.5,
                                  cursor: 'pointer',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 4
                                }}
                              >
                                <Minimize2 size={9} /> Recolher coluna
                              </button>
                            </div>
                          </div>
                        )
                      })()}
                    </div>
                  ) : (
                    <>
                      {/* Formulário Rápido Inline ou Botão + Adicionar */}
                  {colunaCriacaoAtiva === col.id ? (
                    <div style={{
                      background: C.bgCard,
                      border: `1.5px solid ${col.cor}`,
                      borderRadius: 6,
                      padding: 10,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 8,
                      boxShadow: `0 4px 16px ${col.cor}25`
                    }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span style={{ fontSize: 10, fontWeight: 900, color: col.cor, textTransform: 'uppercase' }}>
                          + Nova Demanda nesta coluna
                        </span>
                        <button
                          type="button"
                          onClick={() => setColunaCriacaoAtiva(null)}
                          style={{ border: 'none', background: 'transparent', color: C.inkSoft, cursor: 'pointer', padding: 2 }}
                        >
                          <X size={12} />
                        </button>
                      </div>

                      <input
                        autoFocus
                        style={{
                          ...inputStyle,
                          fontSize: 11.5,
                          padding: '7px 10px',
                          background: C.bgWhite
                        }}
                        placeholder="Material ou insumo (Ex: 50 sacos de areia)"
                        value={quickTitulo}
                        onChange={e => setQuickTitulo(e.target.value)}
                        onKeyDown={e => {
                          if (e.key === 'Enter' && !e.shiftKey) {
                            e.preventDefault()
                            handleSalvarQuickDemanda(col.id)
                          }
                          if (e.key === 'Escape') {
                            setColunaCriacaoAtiva(null)
                          }
                        }}
                      />

                      <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr', gap: 6 }}>
                        <select
                          style={{ ...inputStyle, fontSize: 10.5, padding: '4px 6px' }}
                          value={quickObraId}
                          onChange={e => setQuickObraId(e.target.value)}
                        >
                          <option value="">🏢 Geral / Sede</option>
                          {obras.map(o => (
                            <option key={o.id} value={o.id}>{o.nome}</option>
                          ))}
                        </select>

                        <select
                          style={{ ...inputStyle, fontSize: 10.5, padding: '4px 6px' }}
                          value={quickPrioridade}
                          onChange={e => setQuickPrioridade(e.target.value as any)}
                        >
                          <option value="baixa">Baixa</option>
                          <option value="media">Média</option>
                          <option value="alta">Alta</option>
                          <option value="urgente">⚡ Urgente</option>
                        </select>
                      </div>

                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: 2 }}>
                        <button
                          type="button"
                          onClick={() => abrirModalCompleto(col.id)}
                          style={{
                            border: 'none',
                            background: 'transparent',
                            color: C.inkSoft,
                            fontSize: 10,
                            cursor: 'pointer',
                            textDecoration: 'underline'
                          }}
                        >
                          Mais detalhes...
                        </button>

                        <div style={{ display: 'flex', gap: 6 }}>
                          <button
                            type="button"
                            onClick={() => setColunaCriacaoAtiva(null)}
                            style={{ ...btnBase, padding: '4px 8px', fontSize: 10.5, background: 'transparent', color: C.inkSoft, border: `1px solid ${C.border}` }}
                          >
                            Cancelar
                          </button>
                          <button
                            type="button"
                            disabled={salvandoQuick}
                            onClick={() => handleSalvarQuickDemanda(col.id)}
                            style={{ ...btnBase, padding: '4px 10px', fontSize: 10.5, background: C.amber, color: '#0A0A0A', fontWeight: 900 }}
                          >
                            {salvandoQuick ? 'Salvando...' : 'Adicionar'}
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        const currentObra = mesaAtiva.startsWith('obra-') ? mesaAtiva.replace('obra-', '') : ''
                        setQuickObraId(currentObra)
                        setQuickTitulo('')
                        setColunaCriacaoAtiva(col.id)
                      }}
                      style={{
                        border: `1px dashed ${C.border}`,
                        background: 'rgba(255,255,255,0.02)',
                        color: C.inkSoft,
                        borderRadius: 6,
                        padding: '7px 10px',
                        fontSize: 11,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 6,
                        cursor: 'pointer',
                        transition: 'all 0.15s ease'
                      }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.borderColor = col.cor
                        e.currentTarget.style.color = C.ink
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.borderColor = C.border
                        e.currentTarget.style.color = C.inkSoft
                      }}
                      title={`Adicionar demanda diretamente em ${col.nome}`}
                    >
                      <Plus size={12} color={col.cor} />
                      <span>Adicionar nesta coluna</span>
                    </button>
                  )}
                  {cardsDaColuna.length === 0 ? (
                    <div style={{
                      padding: '40px 10px',
                      textAlign: 'center',
                      color: isDragOver ? col.cor : C.inkSoft,
                      fontSize: 11,
                      border: `1px dashed ${isDragOver ? col.cor : C.border}`,
                      borderRadius: 6,
                      background: isDragOver ? `${col.cor}12` : 'transparent',
                      transition: 'all 0.15s ease'
                    }}>
                      {isDragOver ? 'Solte o card aqui' : 'Nenhum pedido nesta etapa'}
                    </div>
                  ) : (
                    cardsDaColuna.map(item => {
                      const obra = obras.find(o => o.id === item.obra_id)
                      const contaVinculada = contasVinculadas[item.id]
                      const tipoDemandaItem = getTipoDemanda(item)
                      const isContrato = tipoDemandaItem === 'servico' || tipoDemandaItem === 'locacao'
                      const progressoContrato = isContrato ? calcularProgressoContrato(item) : null
                      const empContratante = empresas.find(e => e.id === item.empresa_id)
                      const empNome = empContratante ? (empContratante.nome_fantasia || empContratante.razao_social) : (item.empresa_nome || 'JWA')

                      const prioridadeBg =
                        item.prioridade === 'urgente' ? 'rgba(239, 68, 68, 0.15)' :
                        item.prioridade === 'alta' ? 'rgba(245, 158, 11, 0.15)' :
                        item.prioridade === 'media' ? 'rgba(59, 130, 246, 0.12)' : 'rgba(156, 163, 175, 0.12)'

                      const prioridadeCor =
                        item.prioridade === 'urgente' ? '#EF4444' :
                        item.prioridade === 'alta' ? C.amber :
                        item.prioridade === 'media' ? '#3B82F6' : '#9CA3AF'

                      const checklist = Array.isArray(item.itens_checklist) ? item.itens_checklist : []
                      const totalChecklist = checklist.length
                      const entreguesChecklist = checklist.filter((c: any) => c.status === 'entregue').length
                      const anexosCount = Array.isArray(item.anexos) ? item.anexos.length : 0
                      const chatCount = Array.isArray(item.chat_mensagens) ? item.chat_mensagens.length : 0
                      const isDraggingThis = draggingCardId === item.id

                      return (
                        <div
                          key={item.id}
                          draggable={true}
                          onDragStart={(e) => {
                            e.dataTransfer.setData('text/plain', item.id)
                            e.dataTransfer.effectAllowed = 'move'
                            setDraggingCardId(item.id)
                            justDraggedRef.current = true
                          }}
                          onDragEnd={() => {
                            setDraggingCardId(null)
                            setDragOverCol(null)
                            setTimeout(() => {
                              justDraggedRef.current = false
                            }, 200)
                          }}
                          onPointerDown={(e) => {
                            if ((e.target as HTMLElement).closest('button, a, input, select, textarea')) {
                              return
                            }
                            cardPointerDownRef.current = {
                              id: item.id,
                              x: e.clientX,
                              y: e.clientY,
                              time: Date.now()
                            }
                          }}
                          onPointerUp={(e) => {
                            if (!cardPointerDownRef.current || cardPointerDownRef.current.id !== item.id) return
                            const dx = Math.abs(e.clientX - cardPointerDownRef.current.x)
                            const dy = Math.abs(e.clientY - cardPointerDownRef.current.y)
                            const dt = Date.now() - cardPointerDownRef.current.time
                            cardPointerDownRef.current = null

                            if (dx < 8 && dy < 8 && dt < 450 && !justDraggedRef.current) {
                              handleAbrirCardDrawer(item)
                            }
                          }}
                          onClick={() => {
                            if (justDraggedRef.current) return
                            handleAbrirCardDrawer(item)
                          }}
                          style={{
                            background: C.bgCard,
                            border: `1px solid ${isDraggingThis ? C.amber : C.border}`,
                            borderRadius: 6,
                            padding: 12,
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 9,
                            boxShadow: isDraggingThis ? '0 8px 24px rgba(0,0,0,0.4)' : '0 1px 3px rgba(0,0,0,0.05)',
                            opacity: isDraggingThis ? 0.35 : 1,
                            transform: isDraggingThis ? 'scale(0.97)' : 'none',
                            transition: 'transform 0.15s ease, opacity 0.15s ease, border-color 0.15s ease, box-shadow 0.15s ease',
                            cursor: isDraggingThis ? 'grabbing' : 'pointer',
                            touchAction: 'pan-y',
                            userSelect: 'none'
                          }}
                          onMouseEnter={(e) => {
                            if (!draggingCardId) e.currentTarget.style.borderColor = C.amber
                          }}
                          onMouseLeave={(e) => {
                            if (!draggingCardId) e.currentTarget.style.borderColor = C.border
                          }}
                        >
                          {/* Topo do Card */}
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 6 }}>
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, alignItems: 'center' }}>
                              <div
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  padding: '2px 4px',
                                  borderRadius: 4,
                                  background: 'rgba(255, 255, 255, 0.05)',
                                  cursor: 'grab',
                                  marginRight: 2
                                }}
                                title="Segure e arraste para mover entre etapas"
                              >
                                <GripVertical size={13} color={C.inkSoft} style={{ opacity: 0.8 }} />
                              </div>
                              <span style={{
                                fontSize: 9.5,
                                fontWeight: 900,
                                fontFamily: 'monospace',
                                color: C.amber,
                                background: item.codigo ? 'rgba(245, 158, 11, 0.12)' : 'transparent',
                                border: item.codigo ? '1px solid rgba(245, 158, 11, 0.3)' : 'none',
                                padding: item.codigo ? '1px 5px' : '0',
                                borderRadius: 3
                              }}>
                                {item.codigo ? item.codigo : `OC-${item.id.slice(0, 6).toUpperCase()}`}
                              </span>
                              {(obra || item.obra_nome_manual) && (
                                <span style={{ fontSize: 9.5, fontWeight: 800, background: 'rgba(245, 158, 11, 0.08)', color: C.amber, border: `1px solid rgba(245, 158, 11, 0.25)`, padding: '1px 5px', borderRadius: 3 }}>
                                  🏢 {obra ? obra.nome : item.obra_nome_manual}
                                </span>
                              )}
                            </div>

                            <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                              <button
                                type="button"
                                draggable={false}
                                onClick={(e) => {
                                  e.stopPropagation()
                                  handleAbrirCardDrawer(item)
                                }}
                                style={{
                                  border: `1px solid ${C.border}`,
                                  background: 'rgba(255, 255, 255, 0.04)',
                                  color: C.inkSoft,
                                  padding: '2px 6px',
                                  borderRadius: 4,
                                  fontSize: 9,
                                  fontWeight: 700,
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 3,
                                  cursor: 'pointer',
                                  transition: 'all 0.15s ease'
                                }}
                                onMouseEnter={(e) => {
                                  e.currentTarget.style.borderColor = C.amber
                                  e.currentTarget.style.color = C.amber
                                }}
                                onMouseLeave={(e) => {
                                  e.currentTarget.style.borderColor = C.border
                                  e.currentTarget.style.color = C.inkSoft
                                }}
                                title="Abrir demanda para ver detalhes e editar"
                              >
                                <Edit3 size={10} />
                                <span>Editar</span>
                              </button>

                              <span style={{ fontSize: 9, fontWeight: 900, textTransform: 'uppercase', background: prioridadeBg, color: prioridadeCor, padding: '2px 5px', borderRadius: 3 }}>
                                {item.prioridade}
                              </span>
                            </div>
                          </div>

                          {/* Título & Detalhes */}
                          <div>
                            <h5 style={{ margin: 0, fontSize: 13, fontWeight: 800, color: C.ink, lineHeight: 1.3 }}>
                              {item.titulo}
                            </h5>
                            {totalChecklist > 0 && !isContrato ? (
                              <div style={{ fontSize: 11, color: C.inkSoft, marginTop: 2 }}>
                                Materiais: <strong style={{ color: C.ink }}>{totalChecklist} item(ns) no pedido</strong>
                              </div>
                            ) : (item.quantidade || item.unidade) && !isContrato ? (
                              <div style={{ fontSize: 11, color: C.inkSoft, marginTop: 2 }}>
                                Quantidade: <strong style={{ color: C.ink }}>{item.quantidade} {item.unidade}</strong>
                              </div>
                            ) : null}
                          </div>

                          {/* ─── RESUMO DE CONTRATO (SERVIÇOS & LOCAÇÕES) ─── */}
                          {isContrato && (
                            <div style={{
                              background: 'rgba(255, 255, 255, 0.025)',
                              border: `1px solid ${C.border}`,
                              borderRadius: 5,
                              padding: '7px 8px',
                              display: 'flex',
                              flexDirection: 'column',
                              gap: 4
                            }}>
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 9.5 }}>
                                <span style={{ color: C.inkSoft, display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                                  <Building2 size={11} color={C.amber} />
                                  <strong style={{ color: C.ink }}>{empNome}</strong>
                                </span>
                                {item.contrato_encerrado ? (
                                  <span style={{ color: '#94A3B8', fontWeight: 800, fontSize: 9, background: 'rgba(100, 116, 139, 0.15)', padding: '1px 5px', borderRadius: 3 }}>
                                    🏁 Encerrado
                                  </span>
                                ) : progressoContrato ? (
                                  <span style={{ color: progressoContrato.corStatus, fontWeight: 800, fontSize: 9 }}>
                                    {progressoContrato.labelMes}
                                  </span>
                                ) : null}
                              </div>

                              {/* Valor do Contrato + Parcela */}
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                <span style={{ fontSize: 11, fontWeight: 800, color: '#10B981', fontFamily: 'monospace' }}>
                                  {item.valor ? `R$ ${item.valor.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}` : 'R$ A definir'}
                                </span>
                                {item.valor_mensal && (
                                  <span style={{ fontSize: 9.5, color: C.inkSoft }}>
                                    (R$ {item.valor_mensal.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}/mês)
                                  </span>
                                )}
                              </div>

                              {/* Barra de Progresso Mensal */}
                              {progressoContrato && !item.contrato_encerrado && (
                                <div>
                                  <div style={{ height: 4, background: 'rgba(255,255,255,0.06)', borderRadius: 2, overflow: 'hidden', margin: '2px 0' }}>
                                    <div style={{
                                      height: '100%',
                                      width: `${progressoContrato.porcentagem}%`,
                                      background: progressoContrato.corBarra,
                                      borderRadius: 2
                                    }} />
                                  </div>
                                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 8.5, color: C.inkSoft }}>
                                    <span>{item.data_inicio ? item.data_inicio.slice(0, 7) : 'Início'}</span>
                                    <span style={{ color: progressoContrato.corStatus, fontWeight: 700 }}>{progressoContrato.textoStatus}</span>
                                    <span>{item.data_termino ? item.data_termino.slice(0, 7) : 'Fim'}</span>
                                  </div>
                                </div>
                              )}
                            </div>
                          )}

                          {/* Solicitante & Responsáveis da Demanda */}
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 10 }}>
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 4 }}>
                              {/* Solicitante (Login de Origem) */}
                              {item.solicitante && (
                                <span style={{ color: C.inkSoft, fontSize: 9.5 }}>
                                  👤 Solicitante: <strong style={{ color: C.ink }}>{item.solicitante}</strong>
                                </span>
                              )}

                              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 10, color: C.inkSoft, marginLeft: 'auto' }}>
                                {totalChecklist > 0 && (
                                  <span style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: 2,
                                    color: entreguesChecklist === totalChecklist ? '#10B981' : C.amber,
                                    fontWeight: 700
                                  }} title={`Checklist: ${entreguesChecklist}/${totalChecklist} entregues`}>
                                    <CheckSquare size={11} /> {entreguesChecklist}/{totalChecklist}
                                  </span>
                                )}
                                {anexosCount > 0 && (
                                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }} title={`${anexosCount} arquivo(s) anexado(s)`}>
                                    <Paperclip size={11} /> {anexosCount}
                                  </span>
                                )}
                                {chatCount > 0 && (
                                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }} title={`${chatCount} mensagem(ns) no chat`}>
                                    <MessageSquare size={11} /> {chatCount}
                                  </span>
                                )}
                              </div>
                            </div>

                            <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 4, paddingTop: 2 }}>
                              {/* Responsável Atual (Engenheiro) */}
                              <div style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 3,
                                color: item.responsavel_nome ? C.ink : C.inkSoft,
                                background: item.responsavel_nome ? 'rgba(255,255,255,0.04)' : 'transparent',
                                padding: item.responsavel_nome ? '2px 5px' : '0',
                                borderRadius: 3,
                                border: item.responsavel_nome ? `1px solid ${C.border}` : 'none',
                                fontSize: 9.5
                              }}>
                                <User size={10} color={item.responsavel_nome ? C.amber : C.inkSoft} />
                                <span style={{ fontWeight: item.responsavel_nome ? 700 : 400 }}>
                                  {item.responsavel_nome || 'Sem resp.'}
                                </span>
                              </div>

                              {/* Próximo Responsável */}
                              {item.proximo_responsavel_nome && (
                                <div style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 3,
                                  color: '#3B82F6',
                                  background: 'rgba(59, 130, 246, 0.1)',
                                  border: '1px solid rgba(59, 130, 246, 0.25)',
                                  padding: '2px 5px',
                                  borderRadius: 3,
                                  fontSize: 9.5,
                                  fontWeight: 700
                                }}>
                                  <span>➡️ Próx: {item.proximo_responsavel_nome}</span>
                                </div>
                              )}
                            </div>
                          </div>

                          {/* Fornecedor, Valor & Condições de Compra */}
                          <div style={{ fontSize: 11, background: C.bgWhite, border: `1px solid ${C.border}`, borderRadius: 4, padding: '6px 8px', display: 'flex', flexDirection: 'column', gap: 3 }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                              <span style={{ color: C.inkSoft }}>Fornecedor:</span>
                              <strong style={{ color: item.fornecedor ? C.ink : C.inkSoft, fontSize: 10.5 }}>
                                {item.fornecedor || 'A definir'}
                              </strong>
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                              <span style={{ color: C.inkSoft }}>Valor Total:</span>
                              <strong style={{ color: '#10B981', fontFamily: 'monospace', fontSize: 12 }}>
                                {item.valor ? `R$ ${item.valor.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : 'Em cotação'}
                              </strong>
                            </div>
                            {(() => {
                              const condConta = contaVinculada?.observacoes?.match(/Condi[çc][ãa]o:\s*([^\n|]+)/i)?.[1]?.trim() || ''
                              const condCard = item.condicao_pagamento || condConta
                              if (!condCard && !item.forma_pagamento && !item.tipo_frete && !item.observacoes_oc) return null
                              return (
                                <div style={{ borderTop: `1px dashed ${C.border}`, paddingTop: 4, marginTop: 2, fontSize: 10, color: C.ink, display: 'flex', flexDirection: 'column', gap: 2 }}>
                                  {(condCard || item.forma_pagamento || item.tipo_frete) && (
                                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 4 }}>
                                      <span style={{ color: C.amber, fontWeight: 800, fontSize: 9.5 }}>💳 Condição:</span>
                                      <span style={{ fontWeight: 700, textAlign: 'right', color: C.ink, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 165 }} title={[condCard, item.forma_pagamento, item.tipo_frete].filter(Boolean).join(' · ')}>
                                        {[condCard, item.forma_pagamento, item.tipo_frete].filter(Boolean).join(' · ')}
                                      </span>
                                    </div>
                                  )}
                                  {item.observacoes_oc && (
                                    <div style={{ fontSize: 9.5, color: C.inkSoft, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={item.observacoes_oc}>
                                      📋 {item.observacoes_oc}
                                    </div>
                                  )}
                                </div>
                              )
                            })()}
                          </div>

                          {/* BADGES SÍNCRONOS DA INTEGRAÇÃO */}
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                            {/* Alerta de Divergência de Valor Financeiro vs Suprimentos */}
                            {contaVinculada && item.valor && Math.abs(contaVinculada.valor - item.valor) > 0.01 && (
                              <div
                                style={{
                                  fontSize: 9.5,
                                  fontWeight: 800,
                                  color: '#EF4444',
                                  background: 'rgba(239, 68, 68, 0.12)',
                                  border: '1px solid rgba(239, 68, 68, 0.35)',
                                  padding: '3px 6px',
                                  borderRadius: 4,
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: 4
                                }}
                                title={`Valor no Financeiro (R$ ${contaVinculada.valor?.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}) difere do Suprimentos`}
                              >
                                <AlertTriangle size={11} color="#EF4444" />
                                <span>Valor divergente: Fin. R$ {contaVinculada.valor?.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</span>
                              </div>
                            )}

                            {/* 1. Badge Financeiro Vivo */}
                            {contaVinculada ? (
                              <div style={{
                                fontSize: 10,
                                fontWeight: 800,
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                background: contaVinculada.status === 'Pago' ? 'rgba(16, 185, 129, 0.12)' : contaVinculada.status === 'Bloqueado' ? 'rgba(249, 115, 22, 0.15)' : 'rgba(245, 158, 11, 0.12)',
                                color: contaVinculada.status === 'Pago' ? '#10B981' : contaVinculada.status === 'Bloqueado' ? '#FB923C' : C.amber,
                                border: `1px solid ${contaVinculada.status === 'Pago' ? 'rgba(16, 185, 129, 0.3)' : contaVinculada.status === 'Bloqueado' ? 'rgba(249, 115, 22, 0.45)' : 'rgba(245, 158, 11, 0.3)'}`,
                                padding: '3px 7px',
                                borderRadius: 4
                              }}>
                                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                                  <DollarSign size={11} />
                                  {contaVinculada.status === 'Pago'
                                    ? `Pago em ${contaVinculada.pago_em ? new Date(contaVinculada.pago_em).toLocaleDateString('pt-BR') : 'OK'}`
                                    : `Financeiro: ${contaVinculada.status}`}
                                </span>
                                {contaVinculada.comprovante_url && (
                                  <a
                                    href={contaVinculada.comprovante_url.startsWith('[') ? JSON.parse(contaVinculada.comprovante_url)[0] : contaVinculada.comprovante_url}
                                    target="_blank"
                                    rel="noreferrer"
                                    style={{ color: 'inherit', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 2 }}
                                    title="Ver comprovante anexado"
                                  >
                                    <ExternalLink size={10} />
                                  </a>
                                )}
                              </div>
                            ) : (
                              <>
                                {item.status === 'Aprovação' && (
                                  <div style={{ fontSize: 9.5, color: '#8B5CF6', background: 'rgba(139, 92, 246, 0.1)', padding: '2px 6px', borderRadius: 4, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                                    <Clock size={10} /> Aguardando aprovação da compra
                                  </div>
                                )}
                                {(item.status === 'Em Trânsito' || item.status === 'Entregue') && (
                                  <div
                                    onClick={(e) => {
                                      e.stopPropagation()
                                      abrirModalAprovacao(item, true)
                                    }}
                                    style={{
                                      fontSize: 9.5,
                                      fontWeight: 800,
                                      color: '#F97316',
                                      background: 'rgba(249, 115, 22, 0.14)',
                                      border: '1px solid rgba(249, 115, 22, 0.4)',
                                      padding: '4px 7px',
                                      borderRadius: 4,
                                      display: 'flex',
                                      alignItems: 'center',
                                      justifyContent: 'space-between',
                                      gap: 6,
                                      cursor: 'pointer'
                                    }}
                                    title="Clique para lançar manualmente esta compra no Financeiro"
                                  >
                                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                                      <AlertTriangle size={11} /> ⚠️ Sem Financeiro (Lançamento Manual)
                                    </span>
                                    <span style={{ background: '#F97316', color: '#0A0A0A', padding: '1px 5px', borderRadius: 3, fontSize: 8.5, fontWeight: 900 }}>
                                      + Lançar
                                    </span>
                                  </div>
                                )}
                              </>
                            )}

                            {/* 2. Badge Canteiro Vivo */}
                            {item.status === 'Em Trânsito' && (
                              <div style={{ fontSize: 9.5, color: '#06B6D4', background: 'rgba(6, 182, 212, 0.1)', padding: '2px 6px', borderRadius: 4, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                                <Truck size={10} /> A caminho da obra (Previsão: {item.data_vencimento ? new Date(item.data_vencimento + 'T00:00:00').toLocaleDateString('pt-BR') : 'A definir'})
                              </div>
                            )}

                            {item.status === 'Entregue' && (
                              <div style={{ fontSize: 9.5, color: '#10B981', background: 'rgba(16, 185, 129, 0.1)', padding: '2px 6px', borderRadius: 4, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                                <CheckCircle2 size={10} /> Recebido e conferido no canteiro
                              </div>
                            )}

                            {Array.isArray(item.historico_atividades) && item.historico_atividades.some((a: any) => a.dgenny_quotation_id || a.acao === 'dgenny_cotacao_iniciada') && (
                              <div
                                onClick={(e) => {
                                  e.stopPropagation()
                                  handleAbrirCardDrawer(item, 'dgenny')
                                }}
                                style={{ fontSize: 9.5, color: '#8B5CF6', background: 'rgba(139, 92, 246, 0.1)', border: '1px solid rgba(139, 92, 246, 0.25)', padding: '2px 6px', borderRadius: 4, display: 'inline-flex', alignItems: 'center', gap: 4, fontWeight: 700, cursor: 'pointer' }}
                                title="Abrir mapa de cotação IA dgenny"
                              >
                                <Bot size={11} /> Cotação IA dgenny no WhatsApp
                              </div>
                            )}
                          </div>

                          {/* AÇÕES NO CARD (Organizadas para nunca ultrapassar a borda do cartão) */}
                          <div
                            onClick={(e) => e.stopPropagation()}
                            style={{ display: 'flex', flexDirection: 'column', gap: 6, borderTop: `1px solid ${C.border}`, paddingTop: 8, marginTop: 2 }}
                          >
                            {/* Linha 1: Ações secundárias (Detalhes, Cotar IA e Excluir) */}
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 4 }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
                                <button
                                  type="button"
                                  draggable={false}
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    handleAbrirCardDrawer(item)
                                  }}
                                  style={{
                                    border: `1px solid ${C.border}`,
                                    background: 'rgba(255, 255, 255, 0.04)',
                                    color: C.inkSoft,
                                    padding: '3px 7px',
                                    borderRadius: 4,
                                    fontSize: 9.5,
                                    fontWeight: 700,
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: 4,
                                    cursor: 'pointer',
                                    transition: 'all 0.15s ease'
                                  }}
                                  onMouseEnter={(e) => {
                                    e.currentTarget.style.borderColor = C.amber
                                    e.currentTarget.style.color = C.amber
                                  }}
                                  onMouseLeave={(e) => {
                                    e.currentTarget.style.borderColor = C.border
                                    e.currentTarget.style.color = C.inkSoft
                                  }}
                                  title="Ver detalhes completos e editar"
                                >
                                  <ExternalLink size={10} />
                                  <span>Detalhes</span>
                                </button>

                                {(item.status === 'Solicitado' || item.status === 'Em Cotação') && (
                                  <button
                                    type="button"
                                    draggable={false}
                                    onClick={(e) => {
                                      e.stopPropagation()
                                      handleAbrirCardDrawer(item, 'dgenny')
                                    }}
                                    style={{
                                      border: '1px solid rgba(139, 92, 246, 0.35)',
                                      background: 'rgba(139, 92, 246, 0.12)',
                                      color: '#A78BFA',
                                      padding: '3px 7px',
                                      borderRadius: 4,
                                      fontSize: 9.5,
                                      fontWeight: 800,
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: 3,
                                      cursor: 'pointer',
                                      transition: 'all 0.15s ease',
                                      whiteSpace: 'nowrap'
                                    }}
                                    title="Abrir agente IA dgenny para cotar no WhatsApp"
                                  >
                                    <Bot size={10} />
                                    <span>Cotar IA</span>
                                  </button>
                                )}
                              </div>

                              <button
                                type="button"
                                draggable={false}
                                onClick={(e) => {
                                  e.stopPropagation()
                                  handleExcluirSuprimento(item)
                                }}
                                style={{ border: 'none', background: 'transparent', color: C.inkSoft, cursor: 'pointer', padding: 4, borderRadius: 3, flexShrink: 0 }}
                                title="Excluir pedido"
                              >
                                <Trash2 size={12} />
                              </button>
                            </div>

                            {/* Linha 2: Botões de Ação Primária da etapa (100% contidos dentro do card) */}
                            {item.status === 'Solicitado' && (
                              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.35fr', gap: 5, width: '100%' }}>
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    handleMoverEtapa(item, 'Em Cotação')
                                  }}
                                  style={{ ...btnBase, width: '100%', padding: '5px 6px', fontSize: 9.5, background: 'rgba(245, 158, 11, 0.15)', color: C.amber, border: `1px solid rgba(245, 158, 11, 0.3)`, whiteSpace: 'nowrap' }}
                                  title="Enviar para cotação com fornecedores"
                                >
                                  Cotar <ArrowRight size={10} />
                                </button>
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    handleMoverEtapa(item, 'Aprovação')
                                  }}
                                  style={{ ...btnBase, width: '100%', padding: '5px 6px', fontSize: 9.5, background: 'rgba(139, 92, 246, 0.15)', color: '#A78BFA', border: '1px solid rgba(139, 92, 246, 0.35)', whiteSpace: 'nowrap' }}
                                  title="Pular cotação e enviar direto para Aprovação (compra direta)"
                                >
                                  Direto p/ Aprovação
                                </button>
                              </div>
                            )}

                            {item.status === 'Em Cotação' && (
                              <button
                                onClick={(e) => {
                                  e.stopPropagation()
                                  handleMoverEtapa(item, 'Aprovação')
                                }}
                                style={{ ...btnBase, width: '100%', padding: '5px 8px', fontSize: 10, background: 'rgba(139, 92, 246, 0.15)', color: '#8B5CF6', border: `1px solid rgba(139, 92, 246, 0.3)` }}
                              >
                                Enviar p/ Aprovação <ArrowRight size={11} />
                              </button>
                            )}

                            {item.status === 'Aprovação' && (
                              podeAprovarPedido ? (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    handleAprovarCompraDiretoria(item)
                                  }}
                                  style={{ ...btnBase, width: '100%', padding: '6px 9px', fontSize: 10.5, background: C.amber, color: '#0A0A0A', fontWeight: 900 }}
                                  title="Aprovar e liberar pedido para Em Trânsito (exclusivo Victor Ajame)"
                                >
                                  <ShieldCheck size={12} /> Aprovar Compra
                                </button>
                              ) : (
                                <div
                                  style={{
                                    width: '100%',
                                    padding: '5px 8px',
                                    fontSize: 9.5,
                                    fontWeight: 800,
                                    textAlign: 'center',
                                    borderRadius: 5,
                                    background: 'rgba(139, 92, 246, 0.1)',
                                    border: '1px dashed rgba(139, 92, 246, 0.35)',
                                    color: '#A78BFA'
                                  }}
                                  title="Somente o login de Victor Ajame pode aprovar e mover pedidos da Coluna 3 para a Coluna 4"
                                >
                                  🔒 Aprovação exclusiva: Victor Ajame
                                </div>
                              )
                            )}

                            {item.status === 'Em Trânsito' && (
                              <div style={{ display: 'flex', flexDirection: 'column', gap: 5, width: '100%' }}>
                                {/* Botão de Programação / Lançamento Financeiro (Suprimentos / Obra) */}
                                {!contaVinculada ? (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation()
                                      abrirModalLancamentoFinanceiro(item)
                                    }}
                                    style={{
                                      ...btnBase,
                                      width: '100%',
                                      padding: '6px 8px',
                                      fontSize: 10.5,
                                      background: C.amber,
                                      color: '#0A0A0A',
                                      fontWeight: 900,
                                      display: 'flex',
                                      alignItems: 'center',
                                      justifyContent: 'center',
                                      gap: 5,
                                      boxShadow: '0 2px 6px rgba(245, 158, 11, 0.25)'
                                    }}
                                    title="Programar e lançar este pedido no Financeiro (Automático ou Manual)"
                                  >
                                    <DollarSign size={12} />
                                    <span>💳 Lançamento Financeiro</span>
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation()
                                      abrirModalLancamentoFinanceiro(item)
                                    }}
                                    style={{
                                      ...btnBase,
                                      width: '100%',
                                      padding: '4px 7px',
                                      fontSize: 9.5,
                                      background: 'rgba(16, 185, 129, 0.12)',
                                      color: '#10B981',
                                      border: '1px solid rgba(16, 185, 129, 0.3)',
                                      display: 'flex',
                                      alignItems: 'center',
                                      justifyContent: 'center',
                                      gap: 4
                                    }}
                                    title="Ver ou reabrir detalhes do lançamento financeiro"
                                  >
                                    <Check size={11} />
                                    <span>Lançado (#${contaVinculada.codigo_sequencial || contaVinculada.id.slice(0, 5)})</span>
                                  </button>
                                )}

                                {/* Linha Secundária: Copiar OC & Receber no Canteiro */}
                                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 5, width: '100%' }}>
                                  <button
                                    type="button"
                                    onClick={async (e) => {
                                      e.stopPropagation()
                                      const txt = gerarTextoOrdemCompra(item)
                                      if (typeof navigator !== 'undefined' && navigator.clipboard) {
                                        await navigator.clipboard.writeText(txt)
                                        toast('Ordem de Compra (OC) copiada para colar no WhatsApp do fornecedor!', 'success')
                                      }
                                    }}
                                    style={{ ...btnBase, width: '100%', padding: '5px 6px', fontSize: 9.5, background: 'rgba(6, 182, 212, 0.14)', color: '#06B6D4', border: '1px solid rgba(6, 182, 212, 0.3)', whiteSpace: 'nowrap' }}
                                    title="Copiar Ordem de Compra (OC) para enviar ao fornecedor no WhatsApp"
                                  >
                                    📋 Copiar OC
                                  </button>
                                  <button
                                    onClick={(e) => {
                                      e.stopPropagation()
                                      abrirModalRecebimento(item)
                                    }}
                                    style={{ ...btnBase, width: '100%', padding: '5px 8px', fontSize: 10, background: '#10B981', color: '#0A0A0A', fontWeight: 900, whiteSpace: 'nowrap' }}
                                  >
                                    <CheckSquare size={11} /> Receber
                                  </button>
                                </div>
                              </div>
                            )}

                            {item.status === 'Entregue' && (
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%' }}>
                                <span style={{ fontSize: 10, color: '#10B981', fontWeight: 800, display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                                  <Check size={12} /> Concluído
                                </span>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    handleMoverEtapa(item, 'Arquivado')
                                  }}
                                  style={{
                                    ...btnBase,
                                    padding: '3px 8px',
                                    fontSize: 9.5,
                                    background: 'rgba(100, 116, 139, 0.15)',
                                    color: '#94A3B8',
                                    border: '1px solid rgba(100, 116, 139, 0.3)',
                                    borderRadius: 4
                                  }}
                                  title="Arquivar pedido concluído para manter a esteira limpa"
                                >
                                  <Archive size={10} /> Arquivar
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      )
                    })
                  )}
                    </>
                  )}
                  {isDragOver && cardsDaColuna.length > 0 && (
                    <div style={{
                      padding: '10px',
                      textAlign: 'center',
                      fontSize: 10.5,
                      fontWeight: 800,
                      color: col.cor,
                      border: `1px dashed ${col.cor}`,
                      borderRadius: 6,
                      background: `${col.cor}12`
                    }}>
                      Soltar aqui em {col.nome}
                    </div>
                  )}
                </div>
              </div>
            )
          })}
          </div>
        </div>
      ) : (
        /* VISÃO 2: TABELA GERAL OPERACIONAL */
        <div style={{ background: C.bgPanel, border: `1px solid ${C.border}`, borderRadius: 8, overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
            <thead>
              <tr style={{ background: C.bgWhite, borderBottom: `1px solid ${C.border}`, textAlign: 'left' }}>
                <th style={{ padding: '10px 12px', fontSize: 10, fontWeight: 900, textTransform: 'uppercase', color: C.inkSoft }}>Código / Material</th>
                <th style={{ padding: '10px 12px', fontSize: 10, fontWeight: 900, textTransform: 'uppercase', color: C.inkSoft }}>Responsável</th>
                <th style={{ padding: '10px 12px', fontSize: 10, fontWeight: 900, textTransform: 'uppercase', color: C.inkSoft }}>Obra</th>
                <th style={{ padding: '10px 12px', fontSize: 10, fontWeight: 900, textTransform: 'uppercase', color: C.inkSoft }}>Etapa Esteira</th>
                <th style={{ padding: '10px 12px', fontSize: 10, fontWeight: 900, textTransform: 'uppercase', color: C.inkSoft }}>Fornecedor</th>
                <th style={{ padding: '10px 12px', fontSize: 10, fontWeight: 900, textTransform: 'uppercase', color: C.inkSoft }}>Valor</th>
                <th style={{ padding: '10px 12px', fontSize: 10, fontWeight: 900, textTransform: 'uppercase', color: C.inkSoft }}>Status Financeiro</th>
                <th style={{ padding: '10px 12px', fontSize: 10, fontWeight: 900, textTransform: 'uppercase', color: C.inkSoft, textAlign: 'right' }}>Ações</th>
              </tr>
            </thead>
            <tbody>
              {suprimentosFiltrados.length === 0 ? (
                <tr>
                  <td colSpan={8} style={{ padding: '40px 12px', textAlign: 'center', color: C.inkSoft, fontSize: 12 }}>
                    Nenhum pedido encontrado com os filtros atuais.
                  </td>
                </tr>
              ) : (
                suprimentosFiltrados.map(item => {
                  const obra = obras.find(o => o.id === item.obra_id)
                  const conta = contasVinculadas[item.id]
                  const checklist = Array.isArray(item.itens_checklist) ? item.itens_checklist : []
                  const entregues = checklist.filter((c: any) => c.status === 'entregue').length
                  const totalChk = checklist.length
                  const anexosCount = Array.isArray(item.anexos) ? item.anexos.length : 0
                  const chatCount = Array.isArray(item.chat_mensagens) ? item.chat_mensagens.length : 0

                  return (
                    <tr
                      key={item.id}
                      onClick={() => handleAbrirCardDrawer(item)}
                      style={{ borderBottom: `1px solid ${C.border}`, cursor: 'pointer', transition: 'background 0.1s ease' }}
                    >
                      <td style={{ padding: '10px 12px' }}>
                        <div style={{ fontWeight: 800, color: C.ink }}>{item.titulo}</div>
                        <div style={{ fontSize: 10, color: C.inkSoft, fontFamily: 'monospace', display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span>{item.codigo?.trim() || `OC-${item.id.slice(0, 6).toUpperCase()}`} · {item.quantidade || ''} {item.unidade || ''}</span>
                          {totalChk > 0 && (
                            <span style={{ color: entregues === totalChk ? '#10B981' : C.amber, fontWeight: 700 }}>
                              ☑ {entregues}/{totalChk}
                            </span>
                          )}
                          {anexosCount > 0 && <span>📎 {anexosCount}</span>}
                          {chatCount > 0 && <span>💬 {chatCount}</span>}
                        </div>
                      </td>
                      <td style={{ padding: '10px 12px' }}>
                        <span style={{ fontSize: 11, color: item.responsavel_nome ? C.ink : C.inkSoft, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                          <User size={12} color={item.responsavel_nome ? C.amber : C.inkSoft} />
                          {item.responsavel_nome || 'Sem responsável'}
                        </span>
                      </td>
                      <td style={{ padding: '10px 12px', color: C.ink }}>
                        {obra ? obra.nome : 'Geral / Sede'}
                      </td>
                      <td style={{ padding: '10px 12px' }}>
                        <span style={{
                          fontSize: 10,
                          fontWeight: 800,
                          padding: '2px 7px',
                          borderRadius: 4,
                          background: item.status === 'Entregue' ? 'rgba(16, 185, 129, 0.15)' :
                                      item.status === 'Em Trânsito' ? 'rgba(6, 182, 212, 0.15)' :
                                      item.status === 'Aprovação' ? 'rgba(139, 92, 246, 0.15)' :
                                      item.status === 'Arquivado' ? 'rgba(100, 116, 139, 0.18)' : 'rgba(245, 158, 11, 0.15)',
                          color: item.status === 'Entregue' ? '#10B981' :
                                 item.status === 'Em Trânsito' ? '#06B6D4' :
                                 item.status === 'Aprovação' ? '#8B5CF6' :
                                 item.status === 'Arquivado' ? '#94A3B8' : C.amber
                        }}>
                          {item.status}
                        </span>
                      </td>
                      <td style={{ padding: '10px 12px', color: C.ink }}>
                        {item.fornecedor || <span style={{ color: C.inkSoft }}>Em cotação</span>}
                      </td>
                      <td style={{ padding: '10px 12px', fontFamily: 'monospace', fontWeight: 700, color: '#10B981' }}>
                        {item.valor ? `R$ ${item.valor.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : '-'}
                      </td>
                      <td style={{ padding: '10px 12px' }}>
                        {conta ? (
                          <span style={{
                            fontSize: 10,
                            fontWeight: 800,
                            color: conta.status === 'Pago' ? '#10B981' : conta.status === 'Bloqueado' ? '#FB923C' : C.amber,
                            background: conta.status === 'Pago' ? 'rgba(16, 185, 129, 0.12)' : conta.status === 'Bloqueado' ? 'rgba(249, 115, 22, 0.15)' : 'rgba(245, 158, 11, 0.12)',
                            padding: '2px 6px',
                            borderRadius: 3,
                            border: conta.status === 'Bloqueado' ? '1px solid rgba(249, 115, 22, 0.45)' : 'none'
                          }}>
                            {conta.status === 'Pago' ? 'Pago' : conta.status === 'Bloqueado' ? `🔒 Bloqueado (#${conta.codigo_sequencial || conta.id.slice(0, 5)})` : `Lançado (#${conta.codigo_sequencial || conta.id.slice(0, 5)})`}
                          </span>
                        ) : (item.status === 'Em Trânsito' || item.status === 'Entregue') ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation()
                              abrirModalAprovacao(item, true)
                            }}
                            style={{
                              fontSize: 9.5,
                              fontWeight: 800,
                              color: '#F97316',
                              background: 'rgba(249, 115, 22, 0.14)',
                              border: '1px solid rgba(249, 115, 22, 0.4)',
                              padding: '3px 7px',
                              borderRadius: 4,
                              cursor: 'pointer'
                            }}
                          >
                            ⚠️ Pendente Financeiro (+ Lançar)
                          </button>
                        ) : (
                          <span style={{ fontSize: 10, color: C.inkSoft }}>Aguardando Aprovação</span>
                        )}
                      </td>
                      <td style={{ padding: '10px 12px', textAlign: 'right' }} onClick={e => e.stopPropagation()}>
                        <div style={{ display: 'inline-flex', gap: 6 }}>
                          {item.status === 'Aprovação' && (
                            podeAprovarPedido ? (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation()
                                  handleAprovarCompraDiretoria(item)
                                }}
                                style={{ ...btnBase, padding: '4px 8px', fontSize: 10, background: C.amber, color: '#0A0A0A', fontWeight: 800 }}
                              >
                                <ShieldCheck size={11} /> Aprovar Compra
                              </button>
                            ) : (
                              <span style={{ fontSize: 9.5, fontWeight: 800, color: '#A78BFA', background: 'rgba(139, 92, 246, 0.1)', border: '1px dashed rgba(139, 92, 246, 0.35)', padding: '3px 7px', borderRadius: 4 }}>
                                🔒 Victor Ajame
                              </span>
                            )
                          )}
                          {item.status === 'Em Trânsito' && (
                            <div style={{ display: 'inline-flex', gap: 6 }}>
                              {!conta && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    abrirModalLancamentoFinanceiro(item)
                                  }}
                                  style={{ ...btnBase, padding: '4px 8px', fontSize: 10, background: C.amber, color: '#0A0A0A', fontWeight: 800 }}
                                >
                                  <DollarSign size={11} /> Lançamento
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation()
                                  abrirModalRecebimento(item)
                                }}
                                style={{ ...btnBase, padding: '4px 8px', fontSize: 10, background: '#10B981', color: '#0A0A0A', fontWeight: 800 }}
                              >
                                <CheckSquare size={11} /> Receber
                              </button>
                            </div>
                          )}
                          {item.status === 'Entregue' && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation()
                                handleMoverEtapa(item, 'Arquivado')
                              }}
                              style={{ ...btnBase, padding: '4px 8px', fontSize: 10, background: 'rgba(100, 116, 139, 0.15)', color: '#94A3B8', border: '1px solid rgba(100, 116, 139, 0.3)', fontWeight: 800 }}
                              title="Arquivar pedido entregue"
                            >
                              <Archive size={11} /> Arquivar
                            </button>
                          )}
                          {item.status === 'Arquivado' && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation()
                                handleMoverEtapa(item, 'Entregue')
                              }}
                              style={{ ...btnBase, padding: '4px 8px', fontSize: 10, background: 'rgba(16, 185, 129, 0.12)', color: '#10B981', border: '1px solid rgba(16, 185, 129, 0.25)', fontWeight: 800 }}
                              title="Desarquivar pedido (retornar para Entregue)"
                            >
                              <ArchiveRestore size={11} /> Reabrir
                            </button>
                          )}
                          <button
                            onClick={(e) => {
                              e.stopPropagation()
                              handleExcluirSuprimento(item)
                            }}
                            style={{ border: 'none', background: 'transparent', color: C.inkSoft, cursor: 'pointer', padding: 4 }}
                            title="Excluir"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* ─── MODAL 1: NOVA SOLICITAÇÃO DE COMPRA ────────────────────────────── */}
      {modalNovoOpen && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 9999, background: 'rgba(0,0,0,0.75)', backdropFilter: 'blur(3px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div style={{ background: C.bgPanel, border: `1px solid ${C.border}`, borderRadius: 8, padding: 22, maxWidth: 560, width: '100%', boxShadow: '0 10px 30px rgba(0,0,0,0.3)', maxHeight: '90vh', overflowY: 'auto' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, paddingBottom: 10, borderBottom: `1px solid ${C.border}` }}>
              <div>
                <h3 style={{ margin: 0, fontSize: 14, fontWeight: 900, color: C.ink, textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: 6 }}>
                  {novoForm.tipo_demanda === 'servico' ? <Wrench size={16} color={C.amber} /> : novoForm.tipo_demanda === 'locacao' ? <Truck size={16} color={C.amber} /> : <ShoppingCart size={16} color={C.amber} />}
                  {novoForm.tipo_demanda === 'servico' ? 'Nova Contratação de Serviço' : novoForm.tipo_demanda === 'locacao' ? 'Nova Locação de Equipamento' : 'Nova Solicitação de Compra'}
                </h3>
                <p style={{ fontSize: 11, color: C.inkSoft, margin: '2px 0 0' }}>
                  {novoForm.tipo_demanda === 'servico' ? 'Cadastro de contrato com empreiteiro, escopo, vigência e medições mensais.' : novoForm.tipo_demanda === 'locacao' ? 'Cadastro de aluguel de máquinas, equipamentos e acompanhamento mensal.' : 'Aberto pela equipe de obra ou canteiro para iniciar o fluxo de suprimentos.'}
                </p>
              </div>
              <button onClick={() => setModalNovoOpen(false)} style={{ border: 'none', background: 'none', color: C.inkSoft, cursor: 'pointer', padding: 4 }}>
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleCriarSolicitacao} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {/* Seletor de Tipo no Modal */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <span style={labelStyle}>Categoria da Demanda</span>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 6 }}>
                  {(['material', 'servico', 'locacao'] as const).map(t => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setNovoForm(prev => ({ ...prev, tipo_demanda: t }))}
                      style={{
                        ...btnBase,
                        padding: '7px 8px',
                        background: novoForm.tipo_demanda === t ? C.amber : 'rgba(255,255,255,0.03)',
                        color: novoForm.tipo_demanda === t ? '#0A0A0A' : C.ink,
                        border: `1px solid ${novoForm.tipo_demanda === t ? C.amber : C.border}`,
                        fontWeight: 800,
                        fontSize: 11
                      }}
                    >
                      {t === 'material' ? '📦 Material' : t === 'servico' ? '🛠️ Serviço' : '🚜 Locação'}
                    </button>
                  ))}
                </div>
              </div>
              {/* 1. Código & Título do Cartão */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div>
                  <span style={labelStyle}>Código / Identificador (Estilo Trello)</span>
                  <input
                    style={{ ...inputStyle, fontFamily: 'monospace', fontWeight: 700 }}
                    placeholder="Ex: SG-BC 0069/26"
                    value={novoForm.codigo}
                    onChange={e => setNovoForm({ ...novoForm, codigo: e.target.value })}
                    autoFocus
                  />
                  <span style={{ fontSize: 9.5, color: C.inkSoft, marginTop: 2, display: 'block' }}>
                    Identificador único do pedido ou cartão da demanda.
                  </span>
                </div>

                <div>
                  <span style={labelStyle}>Título / Categoria Geral</span>
                  <input
                    style={inputStyle}
                    placeholder="Ex: FERRAMENTAS, CIMENTO, ELÉTRICA (opcional)"
                    value={novoForm.titulo}
                    onChange={e => setNovoForm({ ...novoForm, titulo: e.target.value })}
                  />
                  <span style={{ fontSize: 9.5, color: C.inkSoft, marginTop: 2, display: 'block' }}>
                    Se vazio, será gerado automaticamente pelos materiais.
                  </span>
                </div>
              </div>

              {/* Campos Exclusivos para Serviços & Locações */}
              {novoForm.tipo_demanda !== 'material' ? (
                <div style={{ background: C.bgCard, border: `1px solid ${C.border}`, borderRadius: 6, padding: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <span style={{ ...labelStyle, marginBottom: 0, color: C.ink }}>
                    📋 Parâmetros do Contrato / Vigência Mensal
                  </span>
                  
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                    <div>
                      <span style={labelStyle}>Empresa do Grupo (Contratante)</span>
                      <select
                        style={inputStyle}
                        value={novoForm.empresa_id}
                        onChange={e => setNovoForm({ ...novoForm, empresa_id: e.target.value })}
                      >
                        <option value="">Selecione a empresa...</option>
                        {empresas.map(emp => (
                          <option key={emp.id} value={emp.id}>
                            {emp.nome_fantasia || emp.razao_social}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <span style={labelStyle}>{novoForm.tipo_demanda === 'locacao' ? 'Locadora' : 'Prestador / Empreiteiro'}</span>
                      <select
                        style={inputStyle}
                        value={novoForm.fornecedor_id}
                        onChange={e => setNovoForm({ ...novoForm, fornecedor_id: e.target.value })}
                      >
                        <option value="">Selecione o fornecedor/locadora...</option>
                        {fornecedores.map(f => {
                          const bloq = isFornecedorBloqueado(f)
                          return (
                            <option key={f.id} value={f.id} disabled={bloq}>
                              {bloq ? '🚫 [BLOQUEADO] ' : ''}{f.nome_fantasia || f.razao_social}
                            </option>
                          )
                        })}
                      </select>
                    </div>

                    <div>
                      <span style={labelStyle}>Início da Vigência / Chegada na Obra</span>
                      <DateInput
                        style={inputStyle}
                        value={novoForm.data_inicio}
                        onChange={val => setNovoForm({ ...novoForm, data_inicio: val })}
                      />
                    </div>

                    <div>
                      <span style={labelStyle}>Término Previsto / Devolução</span>
                      <DateInput
                        style={inputStyle}
                        value={novoForm.data_termino}
                        onChange={val => setNovoForm({ ...novoForm, data_termino: val })}
                      />
                    </div>

                    <div>
                      <span style={labelStyle}>Valor Total do Contrato (R$)</span>
                      <input
                        style={{ ...inputStyle, color: '#10B981', fontFamily: 'monospace', fontWeight: 700 }}
                        placeholder="Ex: 36.000,00"
                        value={novoForm.valor}
                        onChange={e => setNovoForm({ ...novoForm, valor: e.target.value })}
                      />
                    </div>

                    <div>
                      <span style={labelStyle}>Valor Mensal / Parcela Prevista (R$)</span>
                      <input
                        style={{ ...inputStyle, color: C.ink, fontFamily: 'monospace', fontWeight: 700 }}
                        placeholder="Ex: 6.000,00"
                        value={novoForm.valor_mensal}
                        onChange={e => setNovoForm({ ...novoForm, valor_mensal: e.target.value })}
                      />
                    </div>
                  </div>
                </div>
              ) : (
              /* 2. Lista Dinâmica de Materiais com Botão "+" */
              <div style={{ background: C.bgCard, border: `1px solid ${C.border}`, borderRadius: 6, padding: 12 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                  <span style={{ ...labelStyle, marginBottom: 0, color: C.ink }}>
                    📦 Materiais ou Insumos Solicitados ({novoForm.itens.length})
                  </span>
                  <button
                    type="button"
                    onClick={handleAdicionarItemForm}
                    style={{
                      ...btnBase,
                      background: 'rgba(245, 158, 11, 0.15)',
                      color: C.amber,
                      border: `1px solid ${C.amber}44`,
                      padding: '4px 8px',
                      fontSize: 10.5
                    }}
                  >
                    <Plus size={12} /> Adicionar Material
                  </button>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {novoForm.itens.map((it, idx) => (
                    <div key={it.id} style={{ display: 'grid', gridTemplateColumns: '1fr 90px 110px 32px', gap: 6, alignItems: 'center' }}>
                      <input
                        style={inputStyle}
                        placeholder={`Material ${idx + 1} (Ex: Furadeira de impacto, 20 sacos de cimento)`}
                        value={it.descricao}
                        onChange={e => handleAtualizarItemForm(it.id, 'descricao', e.target.value)}
                        required={idx === 0 && !novoForm.titulo}
                      />
                      <input
                        style={inputStyle}
                        placeholder="Qtd (Ex: 10)"
                        value={it.quantidade}
                        onChange={e => handleAtualizarItemForm(it.id, 'quantidade', e.target.value)}
                      />
                      <select
                        style={inputStyle}
                        value={it.unidade}
                        onChange={e => handleAtualizarItemForm(it.id, 'unidade', e.target.value)}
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
                      <button
                        type="button"
                        onClick={() => handleRemoverItemForm(it.id)}
                        disabled={novoForm.itens.length <= 1}
                        style={{
                          border: 'none',
                          background: 'transparent',
                          color: novoForm.itens.length <= 1 ? C.inkSoft : '#EF4444',
                          cursor: novoForm.itens.length <= 1 ? 'not-allowed' : 'pointer',
                          padding: 4,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          opacity: novoForm.itens.length <= 1 ? 0.3 : 1
                        }}
                        title="Remover item"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              )}

              {/* 3. Obra Destino com Suporte a "Outros" */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div>
                  <span style={labelStyle}>Obra Destino</span>
                  <select
                    style={inputStyle}
                    value={novoForm.obra_id}
                    onChange={e => setNovoForm({ ...novoForm, obra_id: e.target.value })}
                  >
                    <option value="">🏢 Geral / Sede</option>
                    {obras.map(o => (
                      <option key={o.id} value={o.id}>
                        {o.nome}
                      </option>
                    ))}
                    <option value="__outros__">📍 Outros / Local não cadastrado...</option>
                  </select>
                </div>

                <div>
                  <span style={labelStyle}>Etapa Inicial da Esteira</span>
                  <select
                    style={inputStyle}
                    value={novoForm.status}
                    onChange={e => setNovoForm({ ...novoForm, status: e.target.value as any })}
                  >
                    {COLUNAS_ESTEIRA.filter(c => c.id !== 'Arquivado').map(col => {
                      const bloq = (col.id === 'Em Trânsito' || col.id === 'Entregue') && !podeAprovarPedido
                      return (
                        <option key={col.id} value={col.id} disabled={bloq}>
                          {col.nome}{bloq ? ' 🔒 (Victor Ajame)' : ''}
                        </option>
                      )
                    })}
                  </select>
                </div>
              </div>

              {/* Se selecionou "Outros" na obra, abre campo manual */}
              {novoForm.obra_id === '__outros__' && (
                <div style={{ background: 'rgba(245, 158, 11, 0.08)', border: '1px solid rgba(245, 158, 11, 0.25)', borderRadius: 6, padding: 10 }}>
                  <span style={{ ...labelStyle, color: C.amber }}>Nome do Local / Obra Destino (Preenchimento Manual) *</span>
                  <input
                    style={inputStyle}
                    placeholder="Digite o local ou canteiro onde o material será entregue..."
                    value={novoForm.obra_nome_manual}
                    onChange={e => setNovoForm({ ...novoForm, obra_nome_manual: e.target.value })}
                    required
                  />
                </div>
              )}

              {/* 4. Solicitante Automático (Login) & Responsáveis */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                {/* Solicitante: Automático pelo Login */}
                <div>
                  <span style={labelStyle}>Solicitante (Registrado pelo Login)</span>
                  <div style={{
                    ...inputStyle,
                    background: 'rgba(255, 255, 255, 0.03)',
                    color: C.ink,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    cursor: 'default'
                  }}>
                    <User size={13} color={C.amber} />
                    <span style={{ fontWeight: 800 }}>{colaboradorAtivo?.nome || 'Usuário Atual'}</span>
                    <span style={{ fontSize: 9, color: C.inkSoft, marginLeft: 'auto', background: C.bgCard, padding: '1px 5px', borderRadius: 3 }}>
                      Sessão Ativa
                    </span>
                  </div>
                </div>

                {/* Responsável da Demanda (Engenheiro) */}
                <div>
                  <span style={labelStyle}>Responsável da Demanda (Engenheiro)</span>
                  <select
                    style={inputStyle}
                    value={novoForm.responsavel_id || ''}
                    onChange={e => {
                      const colab = colaboradores.find(c => c.id === e.target.value)
                      setNovoForm({
                        ...novoForm,
                        responsavel_id: e.target.value,
                        responsavel_nome: colab ? colab.nome : ''
                      })
                    }}
                  >
                    <option value="">Sem responsável inicial</option>
                    {colaboradores.map(c => (
                      <option key={c.id} value={c.id}>
                        {c.nome} {c.cargo ? `(${c.cargo})` : ''}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* 5. Próximo Responsável & Prioridade */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div>
                  <span style={{ ...labelStyle, color: '#3B82F6' }}>
                    ➡️ Próximo Responsável (Direto pelo próximo passo)
                  </span>
                  <select
                    style={{ ...inputStyle, borderColor: 'rgba(59, 130, 246, 0.4)' }}
                    value={novoForm.proximo_responsavel_id || ''}
                    onChange={e => {
                      const colab = colaboradores.find(c => c.id === e.target.value)
                      setNovoForm({
                        ...novoForm,
                        proximo_responsavel_id: e.target.value,
                        proximo_responsavel_nome: colab ? colab.nome : ''
                      })
                    }}
                  >
                    <option value="">Selecione o próximo responsável...</option>
                    {colaboradores.map(c => (
                      <option key={c.id} value={c.id}>
                        {c.nome} {c.cargo ? `(${c.cargo})` : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <span style={labelStyle}>Prioridade</span>
                  <select
                    style={inputStyle}
                    value={novoForm.prioridade}
                    onChange={e => setNovoForm({ ...novoForm, prioridade: e.target.value as any })}
                  >
                    <option value="baixa">Baixa</option>
                    <option value="media">Média</option>
                    <option value="alta">Alta</option>
                    <option value="urgente">Urgente</option>
                  </select>
                </div>
              </div>

              {/* 6. Fornecedor Sugerido & Valor Estimado */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div>
                  <span style={labelStyle}>Fornecedor Sugerido (Opcional)</span>
                  <select
                    style={inputStyle}
                    value={novoForm.fornecedor_id}
                    onChange={e => setNovoForm({ ...novoForm, fornecedor_id: e.target.value })}
                  >
                    <option value="">A definir na cotação</option>
                    {fornecedores.map(f => {
                      const bloq = isFornecedorBloqueado(f)
                      return (
                        <option key={f.id} value={f.id} disabled={bloq}>
                          {bloq ? '🚫 [BLOQUEADO] ' : ''}{f.nome_fantasia || f.razao_social}
                        </option>
                      )
                    })}
                  </select>
                </div>

                <div>
                  <span style={labelStyle}>Valor Estimado (R$)</span>
                  <input
                    style={inputStyle}
                    placeholder="Ex: 6.400,00"
                    value={novoForm.valor}
                    onChange={e => setNovoForm({ ...novoForm, valor: e.target.value })}
                  />
                </div>
              </div>

              {/* 7. Condições de Compra & Observações para a OC (Opcional) */}
              <div style={{ background: C.bgCard, border: `1px solid ${C.border}`, borderRadius: 6, padding: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
                <span style={{ fontSize: 10, fontWeight: 900, color: C.amber, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                  💳 Condições de Compra & Ordem de Compra (Opcional)
                </span>
                <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr 1fr', gap: 8 }}>
                  <div>
                    <span style={labelStyle}>Condição / Prazo</span>
                    <input
                      style={inputStyle}
                      placeholder="Ex: 28 dias, 50% sinal..."
                      value={novoForm.condicao_pagamento}
                      onChange={e => setNovoForm({ ...novoForm, condicao_pagamento: e.target.value })}
                    />
                  </div>
                  <div>
                    <span style={labelStyle}>Forma de Pagamento</span>
                    <select
                      style={inputStyle}
                      value={novoForm.forma_pagamento}
                      onChange={e => setNovoForm({ ...novoForm, forma_pagamento: e.target.value })}
                    >
                      <option value="">A definir</option>
                      <option value="Boleto Faturado">Boleto Faturado</option>
                      <option value="PIX">PIX</option>
                      <option value="Transferência / TED">Transferência / TED</option>
                      <option value="Cartão Corporativo">Cartão Corporativo</option>
                      <option value="Dinheiro / Espécie">Dinheiro / Espécie</option>
                    </select>
                  </div>
                  <div>
                    <span style={labelStyle}>Frete</span>
                    <select
                      style={inputStyle}
                      value={novoForm.tipo_frete}
                      onChange={e => setNovoForm({ ...novoForm, tipo_frete: e.target.value })}
                    >
                      <option value="">A combinar</option>
                      <option value="CIF (Entrega na Obra)">CIF (Entrega na Obra)</option>
                      <option value="FOB (Retira / Obra paga)">FOB (Retira / Obra paga)</option>
                      <option value="Incluso no Valor">Incluso no Valor</option>
                    </select>
                  </div>
                </div>
                <div>
                  <span style={labelStyle}>Observações / Condições Comerciais para a OC</span>
                  <input
                    style={inputStyle}
                    placeholder="Ex: Entregar c/ NF; Faturar p/ CNPJ Matriz; Negociado com vendedor João..."
                    value={novoForm.observacoes_oc}
                    onChange={e => setNovoForm({ ...novoForm, observacoes_oc: e.target.value })}
                  />
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 10, paddingTop: 12, borderTop: `1px solid ${C.border}` }}>
                <button
                  type="button"
                  onClick={() => setModalNovoOpen(false)}
                  style={{ ...btnBase, background: C.bgWhite, color: C.ink, border: `1px solid ${C.border}` }}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={salvandoNovo}
                  style={{ ...btnBase, background: C.amber, color: '#0A0A0A', fontWeight: 900 }}
                >
                  {salvandoNovo ? 'Salvando...' : 'Abrir Solicitação'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ─── MODAL 2: APROVAÇÃO, ENVIO DE OC & LANÇAMENTO FINANCEIRO ─────────── */}
      {modalAprovarOpen && itemSelecionado && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 9999, background: 'rgba(0,0,0,0.75)', backdropFilter: 'blur(3px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div style={{ background: C.bgPanel, border: `1px solid ${C.border}`, borderRadius: 8, padding: 22, maxWidth: 580, width: '100%', boxShadow: '0 10px 30px rgba(0,0,0,0.4)', maxHeight: '92vh', overflowY: 'auto' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, paddingBottom: 10, borderBottom: `1px solid ${C.border}` }}>
              <div>
                <h3 style={{ margin: 0, fontSize: 14, fontWeight: 900, color: C.ink, textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: 6 }}>
                  <DollarSign size={16} color={C.amber} />
                  {itemSelecionado.status === 'Em Trânsito' || itemSelecionado.status === 'Entregue'
                    ? 'Programação & Lançamento no Financeiro'
                    : 'Aprovação de Compra, Ordem de Compra (OC) & Financeiro'}
                </h3>
                <p style={{ fontSize: 11, color: C.inkSoft, margin: '2px 0 0' }}>
                  Escolha se deseja gerar o lançamento automático no Financeiro agora ou registrar como lançamento manual posterior pelo canteiro/obra.
                </p>
              </div>
              <button onClick={() => setModalAprovarOpen(false)} style={{ border: 'none', background: 'none', color: C.inkSoft, cursor: 'pointer', padding: 4 }}>
                <X size={16} />
              </button>
            </div>

            {/* Resumo do Pedido */}
            <div style={{ background: C.bgWhite, border: `1px solid ${C.border}`, borderRadius: 6, padding: '10px 12px', marginBottom: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div style={{ fontSize: 10, fontWeight: 800, color: C.inkSoft, textTransform: 'uppercase' }}>
                  Pedido {itemSelecionado.codigo || `OC-${itemSelecionado.id.slice(0, 6).toUpperCase()}`}
                </div>
                <span style={{ fontSize: 10, fontWeight: 800, color: C.amber }}>
                  Obra: {obras.find(o => o.id === itemSelecionado.obra_id)?.nome || itemSelecionado.obra_nome_manual || 'Geral'}
                </span>
              </div>
              <div style={{ fontSize: 13, fontWeight: 800, color: C.ink, marginTop: 2 }}>{itemSelecionado.titulo}</div>
              <div style={{ fontSize: 11, color: C.inkSoft, marginTop: 2 }}>
                Quantidade: <strong>{itemSelecionado.quantidade} {itemSelecionado.unidade}</strong>
                {itemSelecionado.fornecedor && <> · Fornecedor sugerido/cotado: <strong>{itemSelecionado.fornecedor}</strong></>}
              </div>
            </div>

            <form onSubmit={handleAprovarEEnviarFinanceiro} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {/* Chave seletora: Lançar no Financeiro Automático vs Lançamento Manual Posterior */}
              {itemSelecionado.status !== 'Em Trânsito' && itemSelecionado.status !== 'Entregue' && (
                <div style={{
                  background: aprovForm.lancar_financeiro ? 'rgba(16, 185, 129, 0.08)' : 'rgba(249, 115, 22, 0.1)',
                  border: `1px solid ${aprovForm.lancar_financeiro ? 'rgba(16, 185, 129, 0.3)' : 'rgba(249, 115, 22, 0.35)'}`,
                  borderRadius: 6,
                  padding: '10px 12px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8
                }}>
                  <span style={{ fontSize: 10.5, fontWeight: 900, textTransform: 'uppercase', color: C.ink }}>
                    Modo de Integração com o Financeiro:
                  </span>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                    <button
                      type="button"
                      onClick={() => setAprovForm(prev => ({ ...prev, lancar_financeiro: true }))}
                      style={{
                        padding: '8px 10px',
                        borderRadius: 5,
                        textAlign: 'left',
                        cursor: 'pointer',
                        border: `1.5px solid ${aprovForm.lancar_financeiro ? '#10B981' : C.border}`,
                        background: aprovForm.lancar_financeiro ? 'rgba(16, 185, 129, 0.15)' : C.bgCard,
                        color: C.ink
                      }}
                    >
                      <div style={{ fontSize: 11, fontWeight: 900, color: aprovForm.lancar_financeiro ? '#10B981' : C.ink }}>
                        ✅ Lançar no Financeiro Agora
                      </div>
                      <div style={{ fontSize: 9.5, color: C.inkSoft, marginTop: 2 }}>
                        Cria a conta a pagar automaticamente ao aprovar.
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setAprovForm(prev => ({ ...prev, lancar_financeiro: false }))}
                      style={{
                        padding: '8px 10px',
                        borderRadius: 5,
                        textAlign: 'left',
                        cursor: 'pointer',
                        border: `1.5px solid ${!aprovForm.lancar_financeiro ? '#F97316' : C.border}`,
                        background: !aprovForm.lancar_financeiro ? 'rgba(249, 115, 22, 0.15)' : C.bgCard,
                        color: C.ink
                      }}
                    >
                      <div style={{ fontSize: 11, fontWeight: 900, color: !aprovForm.lancar_financeiro ? '#F97316' : C.ink }}>
                        ⚠️ Sem Financeiro (Manual Depois)
                      </div>
                      <div style={{ fontSize: 9.5, color: C.inkSoft, marginTop: 2 }}>
                        Aprova e move p/ Em Trânsito com tarja p/ engenheiro lançar depois.
                      </div>
                    </button>
                  </div>
                </div>
              )}

              <div>
                <span style={labelStyle}>
                  🏢 Empresa Pagadora / Faturamento (Financeiro) *
                </span>
                <select
                  style={inputStyle}
                  value={aprovForm.empresa_id}
                  onChange={e => setAprovForm({ ...aprovForm, empresa_id: e.target.value })}
                >
                  {empresas.length > 0 ? (
                    empresas.map(emp => (
                      <option key={emp.id} value={emp.id}>
                        {emp.nome_fantasia ? `${emp.nome_fantasia} (${emp.razao_social})` : emp.razao_social}
                      </option>
                    ))
                  ) : (
                    <option value="eaeedfef-3488-4d74-938f-11a21a5e570a">JWA (JWA S.A.)</option>
                  )}
                </select>
                {aprovForm.empresa_id === 'eaeedfef-3488-4d74-938f-11a21a5e570a' && (
                  <div style={{ fontSize: 10, color: C.inkSoft, background: 'rgba(59, 130, 246, 0.08)', border: '1px solid rgba(59, 130, 246, 0.25)', padding: '6px 8px', borderRadius: 4, marginTop: 4, lineHeight: 1.4 }}>
                    <strong style={{ color: C.ink }}>RAZÃO SOCIAL:</strong> JWA S.A. · <strong style={{ color: C.ink }}>CNPJ:</strong> 37.995.880/0001-93 · <strong style={{ color: C.ink }}>IE:</strong> 129.424.849.110<br />
                    <strong style={{ color: C.ink }}>ENDEREÇO:</strong> RUA SERRA DE BOTUCATU Nº 878 – SALA 1503 - VLA GOMES CARDIM – SÃO PAULO – SP – CEP: 03.317-000
                  </div>
                )}
              </div>

              <div>
                <span style={labelStyle}>
                  Fornecedor Vencedor / Compra {aprovForm.lancar_financeiro ? '*' : '(Opcional se definir depois)'}
                </span>
                <select
                  style={inputStyle}
                  value={aprovForm.fornecedor_id}
                  onChange={e => setAprovForm({ ...aprovForm, fornecedor_id: e.target.value })}
                  required={aprovForm.lancar_financeiro}
                >
                  <option value="">Selecione o Fornecedor...</option>
                  {fornecedores.map(f => {
                    const bloq = isFornecedorBloqueado(f)
                    return (
                      <option key={f.id} value={f.id} disabled={bloq}>
                        {bloq ? '🚫 [BLOQUEADO] ' : ''}{f.nome_fantasia ? `${f.nome_fantasia} (${f.razao_social})` : f.razao_social} {f.cnpj ? `· CNPJ: ${f.cnpj}` : ''}
                      </option>
                    )
                  })}
                </select>

                {(() => {
                  const forn = fornecedores.find(f => f.id === aprovForm.fornecedor_id)
                  if (!forn) return null
                  return (
                    <div style={{ fontSize: 10, color: '#10B981', background: 'rgba(16, 185, 129, 0.08)', border: '1px solid rgba(16, 185, 129, 0.2)', padding: '5px 8px', borderRadius: 4, marginTop: 4 }}>
                      {forn.cnpj && <span><strong>CNPJ:</strong> {forn.cnpj} </span>}
                      {forn.telefone && <span>· <strong>WhatsApp:</strong> {forn.telefone} </span>}
                      {forn.pix && <span>· <strong>PIX:</strong> {forn.pix} </span>}
                      {forn.banco && <span>· <strong>Banco:</strong> {forn.banco} (Ag: {forn.agencia} / Cc: {forn.conta})</span>}
                    </div>
                  )
                })()}
              </div>

              {(() => {
                const fornModal = fornecedores.find(f => f.id === aprovForm.fornecedor_id)
                const valModal = parseMoedaBR(aprovForm.valor_final)
                const riscoModal = analisarRiscoCompra({
                  valor: valModal,
                  condicaoPagamento: aprovForm.condicao_pagamento,
                  formaPagamento: aprovForm.forma_pagamento,
                  observacoes: aprovForm.observacoes_oc,
                  vendedorTelefone: itemSelecionado?.dados_contrato?.vendedor_telefone,
                  fornecedor: fornModal
                })
                const vaiBloquear = aprovForm.lancar_financeiro && (valModal > 30000 || riscoModal.isAntecipado)
                if (!vaiBloquear && !riscoModal.exigeConferencia) return null
                return (
                  <div style={{
                    background: riscoModal.alertas.length > 0 ? 'rgba(239, 68, 68, 0.08)' : 'rgba(249, 115, 22, 0.1)',
                    border: `1.5px solid ${riscoModal.alertas.length > 0 ? 'rgba(239, 68, 68, 0.45)' : 'rgba(249, 115, 22, 0.4)'}`,
                    borderRadius: 6,
                    padding: '10px 12px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                    fontSize: 11
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 900, color: riscoModal.alertas.length > 0 ? '#EF4444' : '#FB923C', textTransform: 'uppercase', fontSize: 10.5 }}>
                      <ShieldCheck size={15} />
                      <span>🛡️ Conferência Anti-Fraude & Dados Oficiais do Fornecedor</span>
                    </div>

                    {fornModal && (
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, background: C.bgCard, border: `1px solid ${C.border}`, borderRadius: 5, padding: '7px 9px', fontSize: 10.5 }}>
                        <div>
                          <span style={{ color: C.inkSoft, display: 'block', fontSize: 9, textTransform: 'uppercase' }}>CNPJ / CPF Oficial Cadastrado</span>
                          <strong style={{ color: fornModal.cnpj ? '#10B981' : '#EF4444', fontFamily: 'monospace' }}>
                            {fornModal.cnpj || '⚠️ NÃO CADASTRADO'}
                          </strong>
                        </div>
                        <div>
                          <span style={{ color: C.inkSoft, display: 'block', fontSize: 9, textTransform: 'uppercase' }}>Telefone / Vendedor Oficial</span>
                          <strong style={{ color: riscoModal.telefoneDivergente ? '#EF4444' : C.ink }}>
                            {fornModal.telefone || 'Não cadastrado'}{fornModal.responsavel ? ` (${fornModal.responsavel})` : ''}
                          </strong>
                        </div>
                        <div style={{ gridColumn: '1 / -1' }}>
                          <span style={{ color: C.inkSoft, display: 'block', fontSize: 9, textTransform: 'uppercase' }}>Chave PIX / Dados Bancários Oficiais</span>
                          <strong style={{ color: (fornModal.pix || fornModal.conta) ? C.ink : '#F59E0B' }}>
                            {fornModal.pix ? `PIX: ${fornModal.pix}` : (fornModal.banco || fornModal.conta) ? `${fornModal.banco || ''} Ag ${fornModal.agencia || ''} Cc ${fornModal.conta || ''}` : '⚠️ Nenhum PIX/conta oficial cadastrado no fornecedor'}
                          </strong>
                        </div>
                      </div>
                    )}

                    {riscoModal.alertas.map((al, i) => (
                      <div key={i} style={{ color: '#FCA5A5', fontSize: 10.5, fontWeight: 700, lineHeight: 1.35 }}>
                        • {al}
                      </div>
                    ))}

                    {vaiBloquear && (
                      <div style={{ color: '#FB923C', fontSize: 10.5, fontWeight: 800 }}>
                        🔒 Este lançamento entrará automaticamente como <strong>BLOQUEADO</strong> no Financeiro ({riscoModal.isAntecipado ? 'Pagamento Antecipado' : 'Acima de R$ 30.000,00'}) até liberação da Diretoria.
                      </div>
                    )}

                    {aprovForm.lancar_financeiro && riscoModal.exigeConferencia && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 2, paddingTop: 6, borderTop: `1px dashed ${C.border}` }}>
                        <label style={{ display: 'flex', alignItems: 'flex-start', gap: 7, cursor: 'pointer', color: C.ink, fontSize: 10.5, fontWeight: 700 }}>
                          <input
                            type="checkbox"
                            checked={aprovForm.confirmei_telefone_oficial}
                            onChange={e => setAprovForm(prev => ({ ...prev, confirmei_telefone_oficial: e.target.checked }))}
                            style={{ marginTop: 2, accentColor: '#10B981' }}
                          />
                          <span>Confirmei a negociação pelo <strong>telefone oficial cadastrado</strong> do fornecedor (não apenas por contato avulso).</span>
                        </label>
                        <label style={{ display: 'flex', alignItems: 'flex-start', gap: 7, cursor: 'pointer', color: C.ink, fontSize: 10.5, fontWeight: 700 }}>
                          <input
                            type="checkbox"
                            checked={aprovForm.confirmei_cnpj_beneficiario}
                            onChange={e => setAprovForm(prev => ({ ...prev, confirmei_cnpj_beneficiario: e.target.checked }))}
                            style={{ marginTop: 2, accentColor: '#10B981' }}
                          />
                          <span>Confirmei que o <strong>CNPJ e o titular do PIX/boleto</strong> pertencem exatamente ao fornecedor oficial acima.</span>
                        </label>
                      </div>
                    )}
                  </div>
                )
              })()}

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div>
                  <span style={labelStyle}>Valor Final Aprovado (R$) {aprovForm.lancar_financeiro ? '*' : '(Opcional)'}</span>
                  <input
                    style={inputStyle}
                    placeholder="Ex: 6.400,00"
                    value={aprovForm.valor_final}
                    onChange={e => setAprovForm({ ...aprovForm, valor_final: e.target.value })}
                    required={aprovForm.lancar_financeiro}
                  />
                </div>

                <div>
                  <span style={labelStyle}>Data de Vencimento / Previsão {aprovForm.lancar_financeiro ? '*' : ''}</span>
                  <DateInput
                    style={inputStyle}
                    value={aprovForm.data_vencimento}
                    onChange={val => setAprovForm({ ...aprovForm, data_vencimento: val })}
                    required={aprovForm.lancar_financeiro}
                  />
                </div>
              </div>

              {/* Bloco Completo de Condições Comerciais da Compra (Salvo no Card e Impresso na OC) */}
              <div style={{ background: C.bgCard, border: `1px solid ${C.amber}44`, borderRadius: 6, padding: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
                <span style={{ fontSize: 10.5, fontWeight: 900, color: C.amber, textTransform: 'uppercase' }}>
                  💳 Condições de Compra (Ficam gravadas no Cartão e saem na OC)
                </span>
                <div>
                  <span style={labelStyle}>Condição / Prazo de Pagamento Acordado *</span>
                  <input
                    style={inputStyle}
                    placeholder="Ex: 28 dias após entrega, 25% sinal + 50% instalação + 25% 30dd, À vista..."
                    value={aprovForm.condicao_pagamento}
                    onChange={e => setAprovForm({ ...aprovForm, condicao_pagamento: e.target.value })}
                  />
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <div>
                    <span style={labelStyle}>Forma de Pagamento</span>
                    <select
                      style={inputStyle}
                      value={aprovForm.forma_pagamento}
                      onChange={e => setAprovForm({ ...aprovForm, forma_pagamento: e.target.value })}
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
                    <span style={labelStyle}>Modalidade de Frete</span>
                    <select
                      style={inputStyle}
                      value={aprovForm.tipo_frete}
                      onChange={e => setAprovForm({ ...aprovForm, tipo_frete: e.target.value })}
                    >
                      <option value="CIF (Entrega na Obra)">CIF (Entrega na Obra pelo Fornecedor)</option>
                      <option value="FOB (Retira / Obra paga)">FOB (Retira / Frete por conta da Obra)</option>
                      <option value="Incluso no Valor">Incluso no Valor</option>
                      <option value="A combinar">A combinar</option>
                    </select>
                  </div>
                </div>
                <div>
                  <span style={labelStyle}>Observações / Condições Especiais na Ordem de Compra (OC)</span>
                  <input
                    style={inputStyle}
                    placeholder="Ex: Dados de faturamento, desconto acordado, contato para entrega no canteiro..."
                    value={aprovForm.observacoes_oc}
                    onChange={e => setAprovForm({ ...aprovForm, observacoes_oc: e.target.value })}
                  />
                </div>
              </div>

              {/* Bloco de Envio da Ordem de Compra (OC) antes/junto do Financeiro */}
              <div style={{
                background: 'rgba(6, 182, 212, 0.08)',
                border: '1px solid rgba(6, 182, 212, 0.3)',
                borderRadius: 6,
                padding: '10px 12px',
                display: 'flex',
                flexDirection: 'column',
                gap: 8
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
                  <span style={{ fontSize: 10.5, fontWeight: 900, color: '#06B6D4', textTransform: 'uppercase' }}>
                    📄 Envio da Ordem de Compra (OC) ao Fornecedor
                  </span>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      type="button"
                      onClick={async () => {
                        const txt = gerarTextoOrdemCompra(
                          itemSelecionado,
                          aprovForm.fornecedor_id,
                          aprovForm.valor_final,
                          aprovForm.data_vencimento,
                          aprovForm.condicao_pagamento
                        )
                        if (typeof navigator !== 'undefined' && navigator.clipboard) {
                          await navigator.clipboard.writeText(txt)
                          toast('Ordem de Compra (OC) copiada! Cole no WhatsApp do fornecedor.', 'success')
                        }
                      }}
                      style={{ ...btnBase, padding: '4px 8px', fontSize: 10, background: C.bgCard, color: '#06B6D4', border: '1px solid rgba(6, 182, 212, 0.4)' }}
                    >
                      📋 Copiar OC Agora
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const txt = gerarTextoOrdemCompra(
                          itemSelecionado,
                          aprovForm.fornecedor_id,
                          aprovForm.valor_final,
                          aprovForm.data_vencimento,
                          aprovForm.condicao_pagamento
                        )
                        const forn = fornecedores.find(f => f.id === aprovForm.fornecedor_id)
                        const foneLimpo = (forn?.telefone || '').split(/[\/,|]/)[0].replace(/\D/g, '')
                        const foneUrl = foneLimpo ? (foneLimpo.startsWith('55') ? foneLimpo : `55${foneLimpo}`) : ''
                        const waUrl = foneUrl
                          ? `https://wa.me/${foneUrl}?text=${encodeURIComponent(txt)}`
                          : `https://wa.me/?text=${encodeURIComponent(txt)}`
                        window.open(waUrl, '_blank')
                      }}
                      style={{ ...btnBase, padding: '4px 8px', fontSize: 10, background: '#10B981', color: '#0A0A0A', fontWeight: 900 }}
                    >
                      📲 Enviar OC no WhatsApp
                    </button>
                  </div>
                </div>

                <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, color: C.ink, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={aprovForm.copiar_oc_ao_aprovar}
                    onChange={e => setAprovForm(prev => ({ ...prev, copiar_oc_ao_aprovar: e.target.checked }))}
                  />
                  <span>Copiar Ordem de Compra (OC) automaticamente ao confirmar aprovação</span>
                </label>

                {Array.isArray(itemSelecionado.historico_atividades) && itemSelecionado.historico_atividades.some((a: any) => a.dgenny_quotation_id) && (
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, color: '#A78BFA', cursor: 'pointer', fontWeight: 700 }}>
                    <input
                      type="checkbox"
                      checked={aprovForm.enviar_oc_dgenny}
                      onChange={e => setAprovForm(prev => ({ ...prev, enviar_oc_dgenny: e.target.checked }))}
                    />
                    <span>🤖 Disparar OC automaticamente via dgenny IA no WhatsApp do fornecedor cotado</span>
                  </label>
                )}
              </div>

              {Array.isArray(itemSelecionado.anexos) && itemSelecionado.anexos.length > 0 && (
                <div style={{ background: C.bgWhite, border: `1px solid ${C.border}`, borderRadius: 6, padding: '10px 12px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                    <span style={{ ...labelStyle, marginBottom: 0 }}>
                      📎 Anexos do Card p/ Compartilhar no Financeiro ({aprovForm.anexos_selecionados_urls.length}/{itemSelecionado.anexos.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const todasUrls = (itemSelecionado.anexos || []).map((a: any) => a?.url).filter(Boolean)
                        const todasMarcadas = todasUrls.length > 0 && todasUrls.every((u: string) => aprovForm.anexos_selecionados_urls.includes(u))
                        setAprovForm(prev => ({
                          ...prev,
                          anexos_selecionados_urls: todasMarcadas ? [] : todasUrls
                        }))
                      }}
                      style={{ border: 'none', background: 'transparent', color: C.amber, fontSize: 10.5, fontWeight: 800, cursor: 'pointer' }}
                    >
                      {(itemSelecionado.anexos || []).every((a: any) => !a?.url || aprovForm.anexos_selecionados_urls.includes(a.url))
                        ? 'Desmarcar todos'
                        : 'Selecionar todos'}
                    </button>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 5, maxHeight: 130, overflowY: 'auto' }}>
                    {itemSelecionado.anexos.map((att: any, idx: number) => {
                      const url = att?.url
                      if (!url) return null
                      const checked = aprovForm.anexos_selecionados_urls.includes(url)
                      return (
                        <label
                          key={att.id || `${url}-${idx}`}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 8,
                            padding: '5px 8px',
                            borderRadius: 4,
                            background: checked ? 'rgba(245, 158, 11, 0.1)' : C.bgCard,
                            border: `1px solid ${checked ? 'rgba(245, 158, 11, 0.45)' : C.border}`,
                            cursor: 'pointer',
                            fontSize: 11
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => {
                                setAprovForm(prev => ({
                                  ...prev,
                                  anexos_selecionados_urls: checked
                                    ? prev.anexos_selecionados_urls.filter(u => u !== url)
                                    : [...prev.anexos_selecionados_urls, url]
                                }))
                              }}
                            />
                            <span style={{ color: C.ink, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {att.nome || `Anexo ${idx + 1}`}
                            </span>
                          </div>
                          <a
                            href={url}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={e => e.stopPropagation()}
                            style={{ fontSize: 10, color: C.amber, fontWeight: 700, flexShrink: 0, textDecoration: 'none' }}
                          >
                            Abrir ↗
                          </a>
                        </label>
                      )
                    })}
                  </div>
                </div>
              )}

              <div>
                <span style={labelStyle}>Anexar Ordem de Compra / Cotação / Proposta (Opcional)</span>
                <input
                  type="file"
                  style={{ ...inputStyle, padding: 6 }}
                  onChange={e => {
                    const f = e.target.files?.[0] || null
                    setAprovForm({ ...aprovForm, anexo_file: f })
                  }}
                  accept=".pdf,image/*"
                />
                <span style={{ fontSize: 10, color: C.inkSoft }}>
                  Os anexos selecionados e o arquivo enviado serão anexados automaticamente no comprovante da conta no Financeiro.
                </span>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 10, paddingTop: 12, borderTop: `1px solid ${C.border}` }}>
                <button
                  type="button"
                  onClick={() => setModalAprovarOpen(false)}
                  style={{ ...btnBase, background: C.bgWhite, color: C.ink, border: `1px solid ${C.border}` }}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={salvandoAprovacao}
                  style={{ ...btnBase, background: aprovForm.lancar_financeiro ? C.amber : '#F97316', color: '#0A0A0A', fontWeight: 900 }}
                >
                  {salvandoAprovacao
                    ? 'Processando...'
                    : aprovForm.lancar_financeiro
                      ? 'Confirmar Lançamento no Financeiro'
                      : 'Salvar (Lançamento Manual da Obra)'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ─── MODAL 3: CONFIRMAÇÃO DE RECEBIMENTO NO CANTEIRO ─────────────────── */}
      {modalReceberOpen && itemSelecionado && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 9999, background: 'rgba(0,0,0,0.75)', backdropFilter: 'blur(3px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div style={{ background: C.bgPanel, border: `1px solid ${C.border}`, borderRadius: 8, padding: 22, maxWidth: 500, width: '100%', boxShadow: '0 10px 30px rgba(0,0,0,0.4)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, paddingBottom: 10, borderBottom: `1px solid ${C.border}` }}>
              <div>
                <h3 style={{ margin: 0, fontSize: 14, fontWeight: 900, color: C.ink, textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: 6 }}>
                  <CheckSquare size={16} color="#10B981" />
                  Conferência & Recebimento no Canteiro
                </h3>
                <p style={{ fontSize: 11, color: C.inkSoft, margin: '2px 0 0' }}>
                  Confirme a entrega física. O Financeiro será informado de que o material está na obra.
                </p>
              </div>
              <button onClick={() => setModalReceberOpen(false)} style={{ border: 'none', background: 'none', color: C.inkSoft, cursor: 'pointer', padding: 4 }}>
                <X size={16} />
              </button>
            </div>

            <div style={{ background: C.bgWhite, border: `1px solid ${C.border}`, borderRadius: 6, padding: '10px 12px', marginBottom: 14 }}>
              <div style={{ fontSize: 12, fontWeight: 800, color: C.ink }}>{itemSelecionado.titulo}</div>
              <div style={{ fontSize: 11, color: C.inkSoft, marginTop: 2 }}>
                Fornecedor: <strong>{itemSelecionado.fornecedor}</strong> · Pedido: <strong>{itemSelecionado.quantidade} {itemSelecionado.unidade}</strong>
              </div>
            </div>

            <form onSubmit={handleConfirmarRecebimento} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div>
                <span style={labelStyle}>Quantidade Física Entregue</span>
                <input
                  style={inputStyle}
                  value={recebForm.quantidade_recebida}
                  onChange={e => setRecebForm({ ...recebForm, quantidade_recebida: e.target.value })}
                  placeholder="Ex: 200"
                  required
                />
              </div>

              <div>
                <span style={labelStyle}>Foto da Entrega / Canhoto da Nota Fiscal</span>
                <input
                  type="file"
                  style={{ ...inputStyle, padding: 6 }}
                  onChange={e => {
                    const f = e.target.files?.[0] || null
                    setRecebForm({ ...recebForm, foto_file: f })
                  }}
                  accept="image/*,.pdf"
                />
                <span style={{ fontSize: 10, color: C.inkSoft }}>
                  A foto do canhoto comprova a entrega física para liberação do pagamento.
                </span>
              </div>

              <div>
                <span style={labelStyle}>Observações da Conferência</span>
                <textarea
                  style={{ ...inputStyle, minHeight: 60, resize: 'vertical' }}
                  value={recebForm.observacao}
                  onChange={e => setRecebForm({ ...recebForm, observacao: e.target.value })}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 8, paddingTop: 12, borderTop: `1px solid ${C.border}` }}>
                <button
                  type="button"
                  onClick={() => setModalReceberOpen(false)}
                  style={{ ...btnBase, background: C.bgWhite, color: C.ink, border: `1px solid ${C.border}` }}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={salvandoRecebimento}
                  style={{ ...btnBase, background: '#10B981', color: '#0A0A0A', fontWeight: 900 }}
                >
                  {salvandoRecebimento ? 'Confirmando...' : 'Confirmar Recebimento na Obra'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ─── MODAL 4: CRIAR MESA PERSONALIZADA ───────────────────────────────── */}
      {modalNovaMesaOpen && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 9999, background: 'rgba(0,0,0,0.75)', backdropFilter: 'blur(3px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div style={{ background: C.bgPanel, border: `1px solid ${C.border}`, borderRadius: 8, padding: 22, maxWidth: 440, width: '100%', boxShadow: '0 10px 30px rgba(0,0,0,0.4)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, paddingBottom: 10, borderBottom: `1px solid ${C.border}` }}>
              <div>
                <h3 style={{ margin: 0, fontSize: 14, fontWeight: 900, color: C.ink, textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Settings2 size={16} color={C.amber} />
                  Criar Mesa Personalizada
                </h3>
                <p style={{ fontSize: 11, color: C.inkSoft, margin: '2px 0 0' }}>
                  Crie uma mesa dedicada com filtros rápidos salvos na sua sessão.
                </p>
              </div>
              <button onClick={() => setModalNovaMesaOpen(false)} style={{ border: 'none', background: 'none', color: C.inkSoft, cursor: 'pointer', padding: 4 }}>
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleSalvarMesa} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div>
                <span style={labelStyle}>Nome da Mesa *</span>
                <input
                  style={inputStyle}
                  placeholder="Ex: Compras Estruturais, Elétrica, Obra Torres..."
                  value={mesaForm.nome}
                  onChange={e => setMesaForm({ ...mesaForm, nome: e.target.value })}
                  required
                  autoFocus
                />
              </div>

              <div>
                <span style={labelStyle}>Filtrar por Obra Específica (Opcional)</span>
                <select
                  style={inputStyle}
                  value={mesaForm.obra_id}
                  onChange={e => setMesaForm({ ...mesaForm, obra_id: e.target.value })}
                >
                  <option value="">Todas as Obras</option>
                  {obras.map(o => (
                    <option key={o.id} value={o.id}>
                      {o.nome}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <span style={labelStyle}>Filtrar por Prioridade (Opcional)</span>
                <select
                  style={inputStyle}
                  value={mesaForm.prioridade}
                  onChange={e => setMesaForm({ ...mesaForm, prioridade: e.target.value })}
                >
                  <option value="todas">Todas as Prioridades</option>
                  <option value="urgente">Apenas Urgente</option>
                  <option value="alta">Apenas Alta</option>
                  <option value="media">Apenas Média</option>
                  <option value="baixa">Apenas Baixa</option>
                </select>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 8, paddingTop: 12, borderTop: `1px solid ${C.border}` }}>
                <button
                  type="button"
                  onClick={() => setModalNovaMesaOpen(false)}
                  style={{ ...btnBase, background: C.bgWhite, color: C.ink, border: `1px solid ${C.border}` }}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  style={{ ...btnBase, background: C.amber, color: '#0A0A0A', fontWeight: 900 }}
                >
                  Salvar Mesa
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ─── DRAWER 360: DETALHES, CHECKLIST, ANEXOS, CHAT & HISTÓRICO ─── */}
      <SuprimentoCardDrawer
        item={drawerItem}
        isOpen={drawerOpen}
        onClose={handleFecharDrawer}
        onUpdateItem={(updatedItem) => {
          setSuprimentos(prev => prev.map(s => s.id === updatedItem.id ? updatedItem : s))
          setDrawerItem(updatedItem)
        }}
        colaboradores={colaboradores}
        obras={obras}
        empresas={empresas}
        fornecedores={fornecedores}
        colaboradorAtivo={colaboradorAtivo}
        contaVinculada={drawerItem ? contasVinculadas[drawerItem.id] : undefined}
        initialTab={drawerInitialTab}
        onAbrirLancamentoFinanceiro={abrirModalLancamentoFinanceiro}
      />

      {ConfirmDialog}
    </div>
  )
}
