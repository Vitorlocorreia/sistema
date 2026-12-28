'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  CheckCircle2,
  ClipboardPlus,
  FileSpreadsheet,
  Plus,
  Trash2,
  Clock,
  AlertTriangle,
  Users,
  Search,
  X,
  Copy,
  ExternalLink,
  Stethoscope as MedIcon,
  FileUp,
  CreditCard,
  Building,
  Building2,
  Mail,
  Calendar,
  Edit3,
  RefreshCw,
  Folder,
  DollarSign,
  Lock,
  RotateCcw,
  Rocket,
  ShieldCheck,
  FileCheck,
  FileText,
  Check,
  Download,
  UserMinus,
  UserCheck,
  Phone
} from 'lucide-react'
import * as XLSX from 'xlsx'
import { PageTitle } from '@/components/PageTitle'
import { Panel } from '@/components/Panel'
import { supabase } from '@/lib/supabase'
import { toast } from '@/components/Toast'
import { C } from '@/lib/tokens'
import { motion } from 'motion/react'
import { useRealtimeSync } from '@/hooks/useRealtimeSync'
import { useConfirm } from '@/hooks/useConfirm'
import { usePrompt } from '@/hooks/usePrompt'

// ─── TIPAGEM ─────────────────────────────────────────────────────────────────
type Funcionario = {
  id: string
  nome: string
  cpf: string | null
  matricula: string | null
  cargo: string | null
  obra?: string | null
  data_admissao: string | null
  data_demissao?: string | null
  status: string
  email: string | null
  telefone?: string | null
  dados_registro?: any
}

type ChecklistItem = { id: string; label: string; obrigatorio: boolean; concluido?: boolean }

type ModeloAdmissao = {
  id: string
  codigo: string
  ordem: number
  nome: string
  descricao: string
  arquivo_nome: string
  arquivo_url: string
  tipo_arquivo: 'DOCX' | 'XLSX'
  campos: string[]
  checklist: ChecklistItem[]
}

type EtapaStatus = 'Pendente' | 'Em preenchimento' | 'Aguardando conferência' | 'Concluída' | 'Dispensada'

type EtapaAdmissao = {
  id: string
  funcionario_id: string
  modelo_id: string
  status: EtapaStatus
  observacoes: string | null
  iniciado_em: string | null
  concluido_em: string | null
  dados: Record<string, unknown>
  modelo: ModeloAdmissao
  checklist: ChecklistItem[]
}

type Details = {
  historico: Array<Record<string, string | null>>
  documentos: Array<Record<string, string | null>>
  exames: Array<Record<string, string | null>>
  etapas: EtapaAdmissao[]
  convite?: Convite | null
}

type DocumentoCadastro = {
  id: string
  modelo_id: string
  item_id: string
  nome: string
  storage_path: string
  status: string
  observacao_rh: string | null
  enviado_em: string | null
  created_at?: string | null
  revisado_em?: string | null
  tamanho_bytes?: number | null
  mime_type?: string | null
  modelo?: { id: string; ordem: number; nome: string }
}

type Convite = {
  id: string
  nome_destinatario: string
  email_destinatario: string | null
  telefone_destinatario: string | null
  cpf: string | null
  matricula: string | null
  endereco: string | null
  data_admissao: string | null
  data_inicio_efetivo: string | null
  inicio_efetivo: boolean
  cargo: string | null
  obra: string | null
  etapa_atual: number
  expires_at: string
  status: string
  token_code: string | null
  justificativa_devolucao: string | null
  created_at: string
  revogado_em: string | null
  aprovado_em: string | null
  apto_em?: string | null
  funcionario_id: string | null
  criado_por?: string | null
  documentos: DocumentoCadastro[]
}

function isInviteApto(invite: Convite | null | undefined): boolean {
  if (!invite) return false
  if (invite.status === 'aprovado') return false
  return invite.status === 'apto' || (invite.documentos?.some(d => d.item_id === 'status_apto') ?? false)
}

function getDataApto(invite: Convite | null | undefined): string | null {
  if (!invite) return null
  if (invite.apto_em) return invite.apto_em
  const docApto = invite.documentos?.find(d => d.item_id === 'status_apto')
  if (docApto?.created_at) return docApto.created_at
  if (invite.status === 'apto') return (invite as any).updated_at || invite.created_at
  return null
}

function formatarDataHora(val?: string | null, apenasData = false): string {
  if (!val) return '—'
  try {
    const d = new Date(val.includes('T') ? val : val + 'T00:00:00')
    if (isNaN(d.getTime())) return '—'
    if (apenasData) {
      return d.toLocaleDateString('pt-BR')
    }
    return `${d.toLocaleDateString('pt-BR')} ${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`
  } catch {
    return '—'
  }
}

const emptyDetails: Details = { historico: [], documentos: [], exames: [], etapas: [], convite: null }

// ─── ESTILOS EMPRESARIAIS & DESIGN TOKENS ───────────────────────────────────
const inputStyle: React.CSSProperties = {
  background: C.bgCard,
  border: `1px solid ${C.border}`,
  borderRadius: 4,
  color: C.ink,
  padding: '8px 12px',
  fontSize: 12,
  width: '100%',
  outline: 'none',
  transition: 'border-color 0.15s ease',
}

const labelStyle: React.CSSProperties = {
  fontSize: 10,
  fontWeight: 800,
  color: C.inkSoft,
  textTransform: 'uppercase' as const,
  display: 'block',
  marginBottom: 5,
  letterSpacing: '0.05em',
}

const btnBase: React.CSSProperties = {
  border: 'none',
  borderRadius: 4,
  padding: '8px 14px',
  fontSize: 11,
  fontWeight: 800,
  cursor: 'pointer',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 6,
  textTransform: 'uppercase' as const,
  letterSpacing: '0.04em',
  transition: 'all 0.15s ease',
}

const GUIA_ITEM_ID = 'identificacao'
const LAUDO_ITEM_ID = 'responsavel'

function resolveNomeCriador(criadoPor: string | null | undefined, colaboradoresList: any[]) {
  if (!criadoPor) return 'Gestor RH'
  if (!criadoPor.includes('-')) return criadoPor

  const colab = (colaboradoresList || []).find(c =>
    c.id === criadoPor ||
    c.email === criadoPor ||
    c.nome === criadoPor ||
    (c as any).auth_user_id === criadoPor ||
    (c as any).user_id === criadoPor ||
    (c as any).usuario_id === criadoPor ||
    (c as any).auth_id === criadoPor
  )

  if (colab?.nome) return colab.nome
  if (colab?.email) return colab.email

  return 'Gestor RH'
}

function parseDadosBancarios(nome?: string | null) {
  if (!nome) return { pix: '', banco: '', agenciaConta: '' }
  if (nome.startsWith('Dados Bancários:')) {
    const parts = nome.replace('Dados Bancários:', '').split(' | ')
    return {
      pix: parts[0]?.replace('PIX:', '').trim() || '',
      banco: parts[1]?.replace('Banco:', '').trim() || '',
      agenciaConta: parts[2]?.replace('Agência/Conta:', '').trim() || ''
    }
  }
  if (nome.startsWith('Chave PIX:')) {
    return { pix: nome.replace('Chave PIX:', '').trim(), banco: '', agenciaConta: '' }
  }
  return { pix: nome, banco: '', agenciaConta: '' }
}

// ─── GERADOR DE ARQUIVO .ZIP (ZERO DEPENDÊNCIAS) P/ DOWNLOAD EM LOTE ────────
const CRC32_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let i = 0; i < 256; i++) {
    let c = i
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    }
    table[i] = c >>> 0
  }
  return table
})()

function calcularCrc32(bytes: Uint8Array): number {
  let crc = 0xffffffff
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8)
  }
  return (crc ^ 0xffffffff) >>> 0
}

function gerarZipBytes(arquivos: Array<{ name: string; data: Uint8Array }>): Uint8Array {
  const encoder = new TextEncoder()
  const localParts: Uint8Array[] = []
  const centralParts: Uint8Array[] = []
  let offset = 0

  const now = new Date()
  const dosTime = ((now.getHours() & 0x1f) << 11) | ((now.getMinutes() & 0x3f) << 5) | ((now.getSeconds() >> 1) & 0x1f)
  const dosDate = (((now.getFullYear() - 1980) & 0x7f) << 9) | (((now.getMonth() + 1) & 0x0f) << 5) | (now.getDate() & 0x1f)

  for (const file of arquivos) {
    const nameBytes = encoder.encode(file.name)
    const crc = calcularCrc32(file.data)
    const size = file.data.length

    const localHeader = new Uint8Array(30 + nameBytes.length)
    const lv = new DataView(localHeader.buffer)
    lv.setUint32(0, 0x04034b50, true)
    lv.setUint16(4, 20, true)
    lv.setUint16(6, 0x0800, true) // UTF-8 filename flag
    lv.setUint16(8, 0, true) // STORE
    lv.setUint16(10, dosTime, true)
    lv.setUint16(12, dosDate, true)
    lv.setUint32(14, crc, true)
    lv.setUint32(18, size, true)
    lv.setUint32(22, size, true)
    lv.setUint16(26, nameBytes.length, true)
    lv.setUint16(28, 0, true)
    localHeader.set(nameBytes, 30)

    localParts.push(localHeader, file.data)

    const centralHeader = new Uint8Array(46 + nameBytes.length)
    const cv = new DataView(centralHeader.buffer)
    cv.setUint32(0, 0x02014b50, true)
    cv.setUint16(4, 20, true)
    cv.setUint16(6, 20, true)
    cv.setUint16(8, 0x0800, true) // UTF-8
    cv.setUint16(10, 0, true) // STORE
    cv.setUint16(12, dosTime, true)
    cv.setUint16(14, dosDate, true)
    cv.setUint32(16, crc, true)
    cv.setUint32(20, size, true)
    cv.setUint32(24, size, true)
    cv.setUint16(28, nameBytes.length, true)
    cv.setUint16(30, 0, true)
    cv.setUint16(32, 0, true)
    cv.setUint16(34, 0, true)
    cv.setUint16(36, 0, true)
    cv.setUint32(38, 0, true)
    cv.setUint32(42, offset, true)
    centralHeader.set(nameBytes, 46)

    centralParts.push(centralHeader)
    offset += localHeader.length + size
  }

  const centralSize = centralParts.reduce((acc, arr) => acc + arr.length, 0)
  const eocd = new Uint8Array(22)
  const ev = new DataView(eocd.buffer)
  ev.setUint32(0, 0x06054b50, true)
  ev.setUint16(4, 0, true)
  ev.setUint16(6, 0, true)
  ev.setUint16(8, arquivos.length, true)
  ev.setUint16(10, arquivos.length, true)
  ev.setUint32(12, centralSize, true)
  ev.setUint32(16, offset, true)
  ev.setUint16(20, 0, true)

  const totalLength = offset + centralSize + 22
  const out = new Uint8Array(totalLength)
  let pos = 0
  for (const p of localParts) {
    out.set(p, pos)
    pos += p.length
  }
  for (const p of centralParts) {
    out.set(p, pos)
    pos += p.length
  }
  out.set(eocd, pos)
  return out
}

async function ensurePortalSession() {
  try {
    const { data: sessionData } = await supabase.auth.getSession()
    if (sessionData?.session) return
    if (typeof window === 'undefined') return
    const raw = localStorage.getItem('colaborador_sessao')
    if (!raw) return
    const colab = JSON.parse(raw)
    if (colab?.email && colab?.senha) {
      await supabase.auth.signInWithPassword({
        email: String(colab.email).trim().toLowerCase(),
        password: String(colab.senha)
      })
    }
  } catch {}
}

async function baixarDocumentoIndividual(documento: Record<string, any>) {
  const rawPath = documento.storage_path || documento.arquivo_url
  if (!rawPath) return toast('Documento sem arquivo vinculado.', 'error')
  const path = String(rawPath).replace(/^\/+/, '')

  if (path.startsWith('salarios/') || documento.item_id === 'salario_registro' || path === 'salario-registro-confidencial') {
    return toast('Este registro é informativo de salário e não possui arquivo anexado.', 'info')
  }
  if (documento.status === 'aguardando_upload') {
    return toast('O arquivo ainda não foi enviado pelo candidato.', 'warning')
  }
  const nomeDoc = String(documento.nome || 'Documento').trim()
  if (nomeDoc.startsWith('Dados Bancários:') || nomeDoc.startsWith('Chave PIX:') || nomeDoc.includes('declarou que não possui VEM') || nomeDoc.includes('Solicitação de 1ª via do cartão VEM')) {
    return toast(nomeDoc, 'info')
  }

  await ensurePortalSession()

  try {
    let blob: Blob | null = null
    if (path.startsWith('http://') || path.startsWith('https://')) {
      const resp = await fetch(path)
      if (resp.ok) blob = await resp.blob()
    } else {
      const { data: dlData, error: dlErr } = await supabase.storage.from('rh-documentos').download(path)
      if (!dlErr && dlData) {
        blob = dlData
      } else {
        const { data: signed } = await supabase.storage.from('rh-documentos').createSignedUrl(path, 3600)
        if (signed?.signedUrl) {
          const resp = await fetch(signed.signedUrl)
          if (resp.ok) blob = await resp.blob()
        }
      }
    }

    if (!blob) {
      return toast('Não foi possível baixar o arquivo.', 'error')
    }

    const pathFileName = path.split('/').pop() || ''
    const extMatchPath = pathFileName.match(/\.[a-zA-Z0-9]{2,5}$/)
    const extMatchNome = nomeDoc.match(/\.[a-zA-Z0-9]{2,5}$/)
    let ext = extMatchNome ? '' : (extMatchPath ? extMatchPath[0].toLowerCase() : '')
    if (!ext && !extMatchNome) {
      if (blob.type.includes('pdf')) ext = '.pdf'
      else if (blob.type.includes('png')) ext = '.png'
      else if (blob.type.includes('jpeg') || blob.type.includes('jpg')) ext = '.jpg'
    }

    const safeFileName = nomeDoc.replace(/[\\/:*?"<>|]/g, '_') + ext
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = safeFileName
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    setTimeout(() => URL.revokeObjectURL(url), 5000)
    toast(`Download iniciado: ${safeFileName}`, 'success')
  } catch {
    toast('Erro ao baixar documento.', 'error')
  }
}

async function baixarTodosDocumentosZip(params: {
  nomeColaborador: string
  resumoTexto: string
  documentos: Array<Record<string, any>>
}) {
  await ensurePortalSession()
  const { nomeColaborador, resumoTexto, documentos } = params
  const docsValidos = (documentos || []).filter(d => {
    const rawPath = d.storage_path || d.arquivo_url || ''
    if (!rawPath) return false
    if (d.item_id === 'salario_registro' || d.item_id === 'status_apto' || d.item_id === 'dados_bancarios') return false
    if (rawPath === 'salario-registro-confidencial' || rawPath === 'dados-bancarios-inline') return false
    if (rawPath.startsWith('salarios/') || rawPath.startsWith('status-apto/')) return false
    if (d.status === 'aguardando_upload') return false
    if ((d.nome || '').startsWith('Dados Bancários:') || (d.nome || '').startsWith('Chave PIX:') || (d.nome || '').includes('declarou que não possui VEM') || (d.nome || '').includes('Solicitação de 1ª via do cartão VEM')) return false
    return true
  })

  // Deduplica por storage_path
  const seenPaths = new Set<string>()
  const docsUnicos: Array<Record<string, any>> = []
  for (const d of docsValidos) {
    const rawPath = String(d.storage_path || d.arquivo_url || '').replace(/^\/+/, '')
    if (!rawPath || seenPaths.has(rawPath)) continue
    seenPaths.add(rawPath)
    docsUnicos.push({ ...d, _cleanPath: rawPath })
  }

  if (docsUnicos.length === 0) {
    toast('Nenhum arquivo anexado encontrado para este colaborador.', 'warning')
    return
  }

  toast(`Preparando pacote .ZIP com ${docsUnicos.length} documento(s) de ${nomeColaborador}...`, 'info')

  const arquivosZip: Array<{ name: string; data: Uint8Array }> = []
  const encoder = new TextEncoder()
  arquivosZip.push({
    name: '00_Ficha_Resumo_Colaborador.txt',
    data: encoder.encode(resumoTexto)
  })

  const nomesUsados = new Set<string>(['00_Ficha_Resumo_Colaborador.txt'])
  let baixados = 0

  const pastaPrefixos: Record<string, string> = {
    '1': '01_Identificacao_e_Pessoal/',
    '2': '02_Ficha_Cadastral/',
    '3': '03_Documentos_Admissionais/',
    '4': '04_Saude_e_ASO/'
  }

  await Promise.all(
    docsUnicos.map(async (doc, idx) => {
      const path = doc._cleanPath as string
      try {
        let fileBytes: Uint8Array | null = null
        let mimeType = doc.mime_type || ''

        if (path.startsWith('http://') || path.startsWith('https://')) {
          const resp = await fetch(path)
          if (resp.ok) {
            const buf = await resp.arrayBuffer()
            fileBytes = new Uint8Array(buf)
            mimeType = resp.headers.get('content-type') || mimeType
          }
        } else {
          const { data: blobData, error: dlErr } = await supabase.storage.from('rh-documentos').download(path)
          if (!dlErr && blobData) {
            const buf = await blobData.arrayBuffer()
            fileBytes = new Uint8Array(buf)
            mimeType = blobData.type || mimeType
          } else {
            const { data: signed } = await supabase.storage.from('rh-documentos').createSignedUrl(path, 300)
            if (signed?.signedUrl) {
              const resp = await fetch(signed.signedUrl)
              if (resp.ok) {
                const buf = await resp.arrayBuffer()
                fileBytes = new Uint8Array(buf)
                mimeType = resp.headers.get('content-type') || mimeType
              }
            }
          }
        }

        if (!fileBytes) return

        // Determina extensão do arquivo
        const pathFileName = path.split('/').pop() || ''
        const extMatchPath = pathFileName.match(/\.[a-zA-Z0-9]{2,5}$/)
        const rawLabel = String(doc.nome || doc.tipo || `Documento_${idx + 1}`).trim()
        const extMatchNome = rawLabel.match(/\.[a-zA-Z0-9]{2,5}$/)

        let ext = extMatchNome ? extMatchNome[0].toLowerCase() : (extMatchPath ? extMatchPath[0].toLowerCase() : '')
        if (!ext) {
          if (mimeType.includes('pdf')) ext = '.pdf'
          else if (mimeType.includes('png')) ext = '.png'
          else if (mimeType.includes('jpeg') || mimeType.includes('jpg')) ext = '.jpg'
          else if (mimeType.includes('webp')) ext = '.webp'
          else ext = '.pdf'
        }

        const baseSemExt = rawLabel
          .replace(/\.[a-zA-Z0-9]{2,5}$/, '')
          .replace(/[\\/:*?"<>|]/g, '_')
          .replace(/\s+/g, '_')
          .slice(0, 80) || `Documento_${idx + 1}`

        // Descobre pasta se houver
        let pastaKey = String(doc.ordem_pasta || '')
        if (!pastaKey) {
          const m = path.match(/archive-(\d)/) || path.match(/etapa-(\d)/)
          if (m) pastaKey = m[1]
          else if (path.includes('documentos-admissionais')) pastaKey = '3'
          else if (path.includes('laudos') || path.includes('aso')) pastaKey = '4'
        }
        const subFolder = pastaPrefixos[pastaKey] || ''

        let finalName = `${subFolder}${baseSemExt}${ext}`
        let counter = 2
        while (nomesUsados.has(finalName.toLowerCase())) {
          finalName = `${subFolder}${baseSemExt}_${counter}${ext}`
          counter++
        }
        nomesUsados.add(finalName.toLowerCase())

        arquivosZip.push({ name: finalName, data: fileBytes })
        baixados++
      } catch (err) {
        console.warn('Falha ao baixar documento p/ ZIP:', path, err)
      }
    })
  )

  if (baixados === 0) {
    toast('Não foi possível baixar os arquivos do servidor.', 'error')
    return
  }

  const zipBytes = gerarZipBytes(arquivosZip)
  const blob = new Blob([zipBytes as any], { type: 'application/zip' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  const safeColaborador = nomeColaborador
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '')
  a.href = url
  a.download = `Documentos_${safeColaborador || 'Colaborador'}.zip`
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  setTimeout(() => URL.revokeObjectURL(url), 5000)

  toast(`Download concluído! ${baixados} documento(s) baixados no arquivo .ZIP.`, 'success')
}

// ─── COMPONENTE: PAINEL DE ARQUIVO DOCUMENTAL DO FUNCIONÁRIO ────────────────
function ArchivePanel({
  person,
  details,
  dadosBanco,
  onDelete,
  onOpen,
  onUpload,
  onEditObra,
  podeVerSalario = false,
  onEditSalario,
  onVoltarAptos,
  onVoltarAdmissao,
  email,
  onEditEmail,
  telefone,
  onEditTelefone,
  onAtivar,
  onDesligar,
  onReativar,
  onAnexarRescisao,
  convite,
  colaboradores
}: {
  person: Funcionario
  details: Details
  dadosBanco?: { pix: string; banco: string; agenciaConta: string } | null
  onDelete: () => void
  onOpen: (documento: Record<string, string | null>) => void
  onUpload?: (order: number, files: FileList) => void
  onEditObra?: () => void
  podeVerSalario?: boolean
  onEditSalario?: () => void
  onVoltarAptos?: () => void
  onVoltarAdmissao?: () => void
  email?: string | null
  onEditEmail?: () => void
  telefone?: string | null
  onEditTelefone?: () => void
  onAtivar?: () => void
  onDesligar?: () => void
  onReativar?: () => void
  onAnexarRescisao?: () => void
  convite?: Convite | null
  colaboradores?: any[]
}) {
  const [filter, setFilter] = useState('')
  const [baixandoZip, setBaixandoZip] = useState(false)
  const documents = details.documentos.filter(doc =>
    `${doc.nome || ''} ${doc.tipo || ''}`.toLowerCase().includes(filter.toLowerCase())
  )

  const emailExibicao = email || person.email || ''
  const telefoneExibicao = telefone || person.telefone || convite?.telefone_destinatario || ''

  async function handleDownloadAllZip() {
    if (baixandoZip) return
    setBaixandoZip(true)
    try {
      const resumoLinhas = [
        '==========================================================',
        'FICHA RESUMO DO COLABORADOR REGISTRADO',
        '==========================================================',
        `Nome: ${person.nome || '-'}`,
        `CPF: ${person.cpf || '-'}`,
        `Cargo: ${person.cargo || '-'}`,
        `Obra: ${person.obra || 'Geral / Não vinculada'}`,
        `E-mail: ${emailExibicao || '-'}`,
        `Telefone: ${(person as any).telefone || '-'}`,
        `Endereço: ${(person as any).endereco || '-'}`,
        `Data de Admissão: ${person.data_admissao || '-'}`,
        dadosBanco?.pix ? `PIX: ${dadosBanco.pix}` : '',
        dadosBanco?.banco ? `Banco: ${dadosBanco.banco}` : '',
        dadosBanco?.agenciaConta ? `Agência/Conta: ${dadosBanco.agenciaConta}` : '',
        `Exportado em: ${new Date().toLocaleString('pt-BR')}`,
        '=========================================================='
      ].filter(Boolean).join('\r\n')

      const todosDocs = [...(details.documentos || [])]
      if (person.dados_registro?.ficha_resumo_path) {
        todosDocs.push({
          id: 'ficha_resumo_registro',
          nome: person.dados_registro.ficha_resumo_nome || 'Ficha_Resumo_Assinada.pdf',
          tipo: 'Ficha Cadastral',
          storage_path: person.dados_registro.ficha_resumo_path,
          ordem_pasta: '2'
        })
      }

      await baixarTodosDocumentosZip({
        nomeColaborador: person.nome,
        resumoTexto: resumoLinhas,
        documentos: todosDocs
      })
    } finally {
      setBaixandoZip(false)
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Resumo do Funcionário Ativo */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12, paddingBottom: 14, borderBottom: `1px solid ${C.border}` }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <h3 style={{ margin: 0, fontSize: 16, fontWeight: 900, color: C.ink, textTransform: 'uppercase' }}>
              {person.nome}
            </h3>
            {(() => {
              const isRegistrado = (person.status || '').toLowerCase() === 'registrado'
              const isAtivo = (person.status || '').toLowerCase() === 'ativo'
              return (
                <span style={{
                  fontSize: 9.5,
                  fontWeight: 900,
                  color: isAtivo ? '#10B981' : isRegistrado ? '#3B82F6' : '#EF4444',
                  background: isAtivo ? 'rgba(16, 185, 129, 0.1)' : isRegistrado ? 'rgba(59, 130, 246, 0.1)' : 'rgba(239, 68, 68, 0.1)',
                  padding: '2px 8px',
                  borderRadius: 4,
                  border: `1px solid ${isAtivo ? 'rgba(16, 185, 129, 0.3)' : isRegistrado ? 'rgba(59, 130, 246, 0.3)' : 'rgba(239, 68, 68, 0.3)'}`
                }}>
                  {isAtivo ? '✓ ATIVO (EM ATIVIDADE)' : isRegistrado ? '📋 REGISTRADO (AGUARDANDO ATIVAÇÃO)' : '🔴 INATIVO / DESLIGADO'}
                </span>
              )
            })()}
          </div>
          <div style={{ color: C.inkSoft, fontSize: 11, marginTop: 4, display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <span>Cargo: <strong style={{ color: C.ink }}>{person.cargo || 'Não informado'}</strong></span>
            <span>·</span>
            <span>CPF: <strong style={{ color: C.ink }}>{person.cpf || 'Não informado'}</strong></span>
            <span>·</span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <Mail size={12} color={C.amber} />
              <span>E-mail:</span>
              <strong style={{ color: emailExibicao ? C.ink : C.inkSoft }}>
                {emailExibicao || 'Não informado'}
              </strong>
              {emailExibicao && (
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(emailExibicao)
                    toast('E-mail copiado com sucesso!', 'success')
                  }}
                  title="Copiar e-mail"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    padding: '2px 5px',
                    borderRadius: 3,
                    background: 'rgba(255, 255, 255, 0.05)',
                    border: `1px solid ${C.border}`,
                    color: C.inkSoft,
                    cursor: 'pointer',
                  }}
                >
                  <Copy size={9} />
                </button>
              )}
              {onEditEmail && (
                <button
                  type="button"
                  onClick={onEditEmail}
                  title="Alterar ou cadastrar e-mail do colaborador"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 3,
                    padding: '2px 7px',
                    borderRadius: 4,
                    background: 'rgba(245, 158, 11, 0.12)',
                    border: '1px solid rgba(245, 158, 11, 0.3)',
                    color: C.amber,
                    fontSize: 10,
                    fontWeight: 800,
                    cursor: 'pointer',
                    transition: 'all 0.15s ease'
                  }}
                  onMouseEnter={e => {
                    e.currentTarget.style.background = C.amber
                    e.currentTarget.style.color = '#0A0A0A'
                  }}
                  onMouseLeave={e => {
                    e.currentTarget.style.background = 'rgba(245, 158, 11, 0.12)'
                    e.currentTarget.style.color = C.amber
                  }}
                >
                  <Edit3 size={10} />
                  {emailExibicao ? 'Alterar' : 'Cadastrar E-mail'}
                </button>
              )}
            </span>
            <span>·</span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <Phone size={12} color={C.amber} />
              <span>Telefone:</span>
              <strong style={{ color: telefoneExibicao ? C.ink : C.inkSoft }}>
                {telefoneExibicao || 'Não informado'}
              </strong>
              {telefoneExibicao && (
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(telefoneExibicao)
                    toast('Telefone copiado com sucesso!', 'success')
                  }}
                  title="Copiar telefone"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    padding: '2px 5px',
                    borderRadius: 3,
                    background: 'rgba(255, 255, 255, 0.05)',
                    border: `1px solid ${C.border}`,
                    color: C.inkSoft,
                    cursor: 'pointer',
                  }}
                >
                  <Copy size={9} />
                </button>
              )}
              {onEditTelefone && (
                <button
                  type="button"
                  onClick={onEditTelefone}
                  title="Alterar ou cadastrar telefone/WhatsApp do colaborador"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 3,
                    padding: '2px 7px',
                    borderRadius: 4,
                    background: 'rgba(245, 158, 11, 0.12)',
                    border: '1px solid rgba(245, 158, 11, 0.3)',
                    color: C.amber,
                    fontSize: 10,
                    fontWeight: 800,
                    cursor: 'pointer',
                    transition: 'all 0.15s ease'
                  }}
                >
                  <Edit3 size={10} />
                  {telefoneExibicao ? 'Alterar' : 'Cadastrar Telefone'}
                </button>
              )}
            </span>
            <span>·</span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <span>Obra:</span>
              <strong style={{
                color: person.obra ? C.amber : C.ink,
                background: person.obra ? 'rgba(245, 158, 11, 0.1)' : 'transparent',
                padding: person.obra ? '1px 6px' : '0',
                borderRadius: 3,
                border: person.obra ? `1px solid rgba(245, 158, 11, 0.25)` : 'none',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4
              }}>
                <Building2 size={11} />
                {person.obra || 'Geral / Não vinculada'}
              </strong>
              {onEditObra && (
                <button
                  type="button"
                  onClick={onEditObra}
                  title="Alterar obra do colaborador"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 3,
                    padding: '2px 7px',
                    borderRadius: 4,
                    background: 'rgba(245, 158, 11, 0.12)',
                    border: '1px solid rgba(245, 158, 11, 0.3)',
                    color: C.amber,
                    fontSize: 10,
                    fontWeight: 800,
                    cursor: 'pointer',
                    transition: 'all 0.15s ease'
                  }}
                  onMouseEnter={e => {
                    e.currentTarget.style.background = C.amber
                    e.currentTarget.style.color = '#0A0A0A'
                  }}
                  onMouseLeave={e => {
                    e.currentTarget.style.background = 'rgba(245, 158, 11, 0.12)'
                    e.currentTarget.style.color = C.amber
                  }}
                >
                  <Edit3 size={10} />
                  Alterar Obra
                </button>
              )}
            </span>
            {person.data_admissao && (
              <>
                <span>·</span>
                <span style={{ color: C.inkSoft }}>
                  Admitido em: {new Date(person.data_admissao + 'T00:00:00').toLocaleDateString('pt-BR')}
                </span>
              </>
            )}
            {podeVerSalario && (
              <>
                <span>·</span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <span>Salário:</span>
                  <strong style={{
                    color: '#10B981',
                    background: 'rgba(16, 185, 129, 0.1)',
                    padding: '1px 6px',
                    borderRadius: 3,
                    border: '1px solid rgba(16, 185, 129, 0.25)',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4
                  }}>
                    <DollarSign size={11} />
                    {person.dados_registro?.salario
                      ? (String(person.dados_registro.salario).startsWith('R$') ? person.dados_registro.salario : `R$ ${person.dados_registro.salario}`)
                      : 'Não informado'}
                  </strong>
                  {onEditSalario && (
                    <button
                      type="button"
                      onClick={onEditSalario}
                      title="Editar salário registrado"
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 3,
                        padding: '2px 7px',
                        borderRadius: 4,
                        background: 'rgba(16, 185, 129, 0.12)',
                        border: '1px solid rgba(16, 185, 129, 0.3)',
                        color: '#10B981',
                        fontSize: 10,
                        fontWeight: 800,
                        cursor: 'pointer',
                        transition: 'all 0.15s ease'
                      }}
                      onMouseEnter={e => {
                        e.currentTarget.style.background = '#10B981'
                        e.currentTarget.style.color = '#0A0A0A'
                      }}
                      onMouseLeave={e => {
                        e.currentTarget.style.background = 'rgba(16, 185, 129, 0.12)'
                        e.currentTarget.style.color = '#10B981'
                      }}
                    >
                      <Edit3 size={10} />
                      Editar Salário
                    </button>
                  )}
                </span>
              </>
            )}
          </div>

          {dadosBanco && (dadosBanco.pix || dadosBanco.banco || dadosBanco.agenciaConta) && (
            <div style={{
              display: 'flex',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 10,
              background: 'rgba(16, 185, 129, 0.08)',
              border: '1px solid rgba(16, 185, 129, 0.25)',
              borderRadius: 6,
              padding: '6px 10px',
              fontSize: 11,
              color: '#059669',
              marginTop: 8
            }}>
              <span style={{ fontWeight: 800, textTransform: 'uppercase', fontSize: 9.5, letterSpacing: 0.5, color: '#059669', display: 'flex', alignItems: 'center', gap: 4 }}>
                💳 Dados Bancários:
              </span>
              {dadosBanco.pix && (
                <span>
                  <strong>Chave PIX:</strong> <span style={{ fontFamily: 'monospace', fontWeight: 700, color: '#047857' }}>{dadosBanco.pix}</span>
                </span>
              )}
              {dadosBanco.banco && (
                <span>
                  · <strong>Banco:</strong> <span style={{ fontWeight: 700, color: '#047857' }}>{dadosBanco.banco}</span>
                </span>
              )}
              {dadosBanco.agenciaConta && (
                <span>
                  · <strong>Ag/Cc:</strong> <span style={{ fontWeight: 700, color: '#047857' }}>{dadosBanco.agenciaConta}</span>
                </span>
              )}
            </div>
          )}
        </div>

        <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
          {/* Botões de Transição de Status */}
          {(person.status || '').toLowerCase() === 'registrado' && onAtivar && (
            <button
              type="button"
              onClick={onAtivar}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '7px 14px',
                borderRadius: 6,
                background: '#10B981',
                color: '#0A0A0A',
                fontSize: 11,
                fontWeight: 900,
                cursor: 'pointer',
                border: 'none',
                boxShadow: '0 2px 8px rgba(16, 185, 129, 0.3)'
              }}
            >
              <CheckCircle2 size={13} />
              Ativar Funcionário
            </button>
          )}

          {(person.status || '').toLowerCase() === 'ativo' && onDesligar && (
            <button
              type="button"
              onClick={onDesligar}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '7px 12px',
                borderRadius: 6,
                background: 'rgba(239, 68, 68, 0.12)',
                border: '1px solid rgba(239, 68, 68, 0.35)',
                color: '#EF4444',
                fontSize: 11,
                fontWeight: 800,
                cursor: 'pointer'
              }}
            >
              <UserMinus size={13} />
              Desligar Funcionário
            </button>
          )}

          {(person.status || '').toLowerCase() === 'inativo' && (
            <>
              {onAnexarRescisao && (
                <button
                  type="button"
                  onClick={onAnexarRescisao}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '7px 12px',
                    borderRadius: 6,
                    background: 'rgba(245, 158, 11, 0.14)',
                    border: '1px solid rgba(245, 158, 11, 0.4)',
                    color: C.amber,
                    fontSize: 11,
                    fontWeight: 800,
                    cursor: 'pointer'
                  }}
                >
                  <FileText size={13} />
                  + Anexar Rescisão
                </button>
              )}
              {onReativar && (
                <button
                  type="button"
                  onClick={onReativar}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '7px 12px',
                    borderRadius: 6,
                    background: 'rgba(16, 185, 129, 0.12)',
                    border: '1px solid rgba(16, 185, 129, 0.35)',
                    color: '#10B981',
                    fontSize: 11,
                    fontWeight: 800,
                    cursor: 'pointer'
                  }}
                >
                  <RotateCcw size={12} />
                  Reativar
                </button>
              )}
            </>
          )}

          <button
            type="button"
            onClick={() => void handleDownloadAllZip()}
            disabled={baixandoZip}
            title="Baixar todos os documentos do funcionário de uma vez em um arquivo .ZIP"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '7px 12px',
              borderRadius: 6,
              background: 'rgba(16, 185, 129, 0.14)',
              border: '1px solid rgba(16, 185, 129, 0.4)',
              color: '#10B981',
              fontSize: 11,
              fontWeight: 900,
              cursor: baixandoZip ? 'wait' : 'pointer',
              transition: 'all 0.15s ease',
              opacity: baixandoZip ? 0.7 : 1
            }}
          >
            <Download size={13} />
            {baixandoZip ? 'Gerando .ZIP...' : `Baixar Todos os Docs (${details.documentos.length})`}
          </button>

          {onVoltarAptos && (
            <button
              type="button"
              onClick={onVoltarAptos}
              title="Deslocar colaborador: retornar para a fila de Aptos p/ Registro"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '7px 12px',
                borderRadius: 6,
                background: 'rgba(245, 158, 11, 0.12)',
                border: '1px solid rgba(245, 158, 11, 0.35)',
                color: C.amber,
                fontSize: 11,
                fontWeight: 800,
                cursor: 'pointer',
                transition: 'all 0.15s ease'
              }}
              onMouseEnter={e => {
                e.currentTarget.style.background = C.amber
                e.currentTarget.style.color = '#0A0A0A'
              }}
              onMouseLeave={e => {
                e.currentTarget.style.background = 'rgba(245, 158, 11, 0.12)'
                e.currentTarget.style.color = C.amber
              }}
            >
              <RotateCcw size={12} />
              Voltar p/ Aptos
            </button>
          )}

          {onVoltarAdmissao && (
            <button
              type="button"
              onClick={onVoltarAdmissao}
              title="Deslocar colaborador: retornar para a fila de Em Admissão"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '7px 12px',
                borderRadius: 6,
                background: C.bgCard,
                border: `1px solid ${C.border}`,
                color: C.inkSoft,
                fontSize: 11,
                fontWeight: 700,
                cursor: 'pointer',
                transition: 'all 0.15s ease'
              }}
            >
              <RotateCcw size={12} />
              Voltar p/ Admissão
            </button>
          )}

          <button
            type="button"
            onClick={onDelete}
            title="Excluir Colaborador"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '7px 12px',
              borderRadius: 6,
              background: 'rgba(239, 68, 68, 0.08)',
              border: '1px solid rgba(239, 68, 68, 0.25)',
              color: '#EF4444',
              fontSize: 11,
              fontWeight: 800,
              cursor: 'pointer',
              transition: 'all 0.15s ease'
            }}
            onMouseEnter={e => {
              e.currentTarget.style.background = '#EF4444'
              e.currentTarget.style.color = '#FFFFFF'
            }}
            onMouseLeave={e => {
              e.currentTarget.style.background = 'rgba(239, 68, 68, 0.08)'
              e.currentTarget.style.color = '#EF4444'
            }}
          >
            <Trash2 size={12} />
            Excluir
          </button>
        </div>
      </div>

      {/* BANNER DE DESLIGAMENTO / RESCISÃO SE INATIVO */}
      {(person.status || '').toLowerCase() === 'inativo' && (
        <div style={{
          background: 'rgba(239, 68, 68, 0.08)',
          border: '1px solid rgba(239, 68, 68, 0.35)',
          borderRadius: 6,
          padding: '12px 14px',
          display: 'flex',
          flexDirection: 'column',
          gap: 6
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ fontSize: 13, color: '#EF4444', fontWeight: 900 }}>🔴 COLABORADOR DESLIGADO (INATIVO)</span>
            </div>
            {onAnexarRescisao && (
              <button
                type="button"
                onClick={onAnexarRescisao}
                style={{
                  ...btnBase,
                  padding: '5px 10px',
                  fontSize: 10.5,
                  fontWeight: 900,
                  background: '#EF4444',
                  color: '#FFFFFF'
                }}
              >
                <FileUp size={12} /> + Anexar Documentos de Rescisão
              </button>
            )}
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, fontSize: 11, color: C.ink }}>
            {person.data_demissao && (
              <span><strong>Data de Desligamento:</strong> {new Date(person.data_demissao + 'T00:00:00').toLocaleDateString('pt-BR')}</span>
            )}
            {person.dados_registro?.motivo_desligamento && (
              <span><strong>Motivo:</strong> {person.dados_registro.motivo_desligamento}</span>
            )}
            {person.dados_registro?.obs_desligamento && (
              <span><strong>Observações:</strong> {person.dados_registro.obs_desligamento}</span>
            )}
          </div>
          <span style={{ fontSize: 9.5, color: C.inkSoft }}>
            Histórico e dossiê permanente preservados para segurança jurídica e eventuais ações trabalhistas.
          </span>
        </div>
      )}

      {/* LINHA DO TEMPO DE MARCOS DO COLABORADOR REGISTRADO */}
      {/* Linha do Tempo / Histórico de Andamento Real */}
      {(() => {
        const conv = convite || details.convite || null
        const dataEntradaAdmissao = conv?.created_at || (person as any).created_at
        const autorAdmissao = conv?.criado_por ? resolveNomeCriador(conv.criado_por, colaboradores || []) : null
        const dataApto = conv?.apto_em || getDataApto(conv) || (person.dados_registro?.registrado_em ? null : (person as any).created_at)
        const dataRegistro = person.dados_registro?.registrado_em || conv?.aprovado_em || (person as any).created_at
        const registradorPor = person.dados_registro?.registrado_por || null
        const dataInicioAtividades = person.data_admissao || conv?.data_inicio_efetivo || conv?.data_admissao

        return (
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))',
            gap: 8,
            background: C.bgPanel,
            border: `1px solid ${C.border}`,
            borderRadius: 6,
            padding: '10px 12px'
          }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              <span style={{ fontSize: 9, fontWeight: 800, textTransform: 'uppercase', color: C.inkSoft }}>
                1. Entrada em Admissão
              </span>
              <span style={{ fontSize: 11, fontWeight: 800, color: C.ink }}>
                {formatarDataHora(dataEntradaAdmissao, true)}
              </span>
              <span style={{ fontSize: 8.5, color: C.inkSoft }}>
                {autorAdmissao ? `Criado por: ${autorAdmissao}` : 'Admissão no sistema'}
              </span>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              <span style={{ fontSize: 9, fontWeight: 800, textTransform: 'uppercase', color: '#10B981' }}>
                2. Apto p/ Registro
              </span>
              <span style={{ fontSize: 11, fontWeight: 800, color: dataApto ? '#10B981' : C.inkSoft }}>
                {dataApto ? formatarDataHora(dataApto, true) : 'Validado pelo RH'}
              </span>
              <span style={{ fontSize: 8.5, color: C.inkSoft }}>
                {dataApto ? 'Aprovado pelo RH' : 'Etapa de Triagem'}
              </span>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              <span style={{ fontSize: 9, fontWeight: 800, textTransform: 'uppercase', color: '#10B981' }}>
                3. Registro em Carteira
              </span>
              <span style={{ fontSize: 11, fontWeight: 800, color: C.ink }}>
                {dataRegistro ? formatarDataHora(dataRegistro, true) : 'Formalizado'}
              </span>
              <span style={{ fontSize: 8.5, color: C.inkSoft }}>
                {registradorPor ? `Registrado por: ${registradorPor}` : 'Colaborador Ativo'}
              </span>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              <span style={{ fontSize: 9, fontWeight: 800, textTransform: 'uppercase', color: C.amber }}>
                4. Início de Atividades
              </span>
              <span style={{ fontSize: 11, fontWeight: 800, color: C.amber }}>
                {dataInicioAtividades ? formatarDataHora(dataInicioAtividades, true) : 'A definir'}
              </span>
              <span style={{ fontSize: 8.5, color: C.inkSoft }}>
                {conv?.inicio_efetivo ? 'Confirmado no canteiro' : 'No canteiro / sede'}
              </span>
            </div>
          </div>
        )
      })()}

      {/* Header do Baú Documental */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, paddingBottom: 12, borderBottom: `1px solid ${C.border}` }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <Folder size={15} color={C.amber} />
            <h4 style={{ fontSize: 13, fontWeight: 900, color: C.ink, textTransform: 'uppercase', margin: 0, letterSpacing: '0.04em' }}>
              Baú Documental Permanente
            </h4>
          </div>
          <p style={{ color: C.inkSoft, fontSize: 11, margin: '3px 0 0' }}>
            Arquivo definitivo do funcionário distribuído nas 4 pastas de admissão.
          </p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => void handleDownloadAllZip()}
            disabled={baixandoZip}
            style={{
              ...btnBase,
              padding: '6px 12px',
              fontSize: 10.5,
              background: '#10B981',
              color: '#0A0A0A',
              fontWeight: 900,
              opacity: baixandoZip ? 0.7 : 1,
              cursor: baixandoZip ? 'wait' : 'pointer'
            }}
          >
            <Download size={12} strokeWidth={2.5} />
            {baixandoZip ? 'Baixando .ZIP...' : 'Baixar Todos (.ZIP)'}
          </button>
          <div style={{ width: 200, position: 'relative' }}>
            <Search size={12} color={C.inkSoft} style={{ position: 'absolute', left: 8, top: '50%', transform: 'translateY(-50%)' }} />
            <input
              style={{ ...inputStyle, paddingLeft: 26, fontSize: 11, padding: '6px 10px 6px 26px' }}
              placeholder="Filtrar documento..."
              value={filter}
              onChange={e => setFilter(e.target.value)}
            />
          </div>
        </div>
      </div>

      {/* Grid das 4 Pastas Documentais */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 12 }}>
        {[1, 2, 3, 4, 5].map(order => {
          if (order === 5 && (person.status || '').toLowerCase() !== 'inativo' && !documents.some(d => String(d.ordem_pasta) === '5' || (d.tipo || '').toLowerCase().includes('rescis'))) {
            return null
          }
          const etapa = details.etapas.find(item => item.modelo?.ordem === order)
          const docs = documents.filter(doc => {
            if (doc.ordem_pasta) return String(doc.ordem_pasta) === String(order)
            if (doc.etapa_id && etapa?.id) return doc.etapa_id === etapa.id
            if (doc.storage_path) {
              const m = doc.storage_path.match(/archive-(\d)/) || doc.storage_path.match(/etapa-(\d)/)
              if (m) return parseInt(m[1], 10) === order
              if (doc.storage_path.includes('documentos-admissionais')) return order === 3
              if (doc.storage_path.includes('laudos')) return order === 4
            }
            if (doc.tipo) {
              const t = doc.tipo.toLowerCase()
              if (t.includes('rescis') || t.includes('demiss') || t.includes('trct') || t.includes('homolog')) return order === 5
              if (t.includes('admiss')) return order === 3
              if (t.includes('saude') || t.includes('aso') || t.includes('exame')) return order === 4
              if (t.includes('cadastr') || t.includes('etnico')) return order === 2
            }
            if (doc.nome) {
              const n = doc.nome.toLowerCase()
              if (n.includes('contrato') || n.includes('termo de responsabilidade') || n.includes('vale-transporte') || n.includes('encargos')) return order === 3
              if (n.includes('aso') || n.includes('exame') || n.includes('laudo')) return order === 4
              if (n.includes('autodeclaracao') || n.includes('etnico')) return order === 2
            }
            return order === 1
          })

          const pastaTitulos: Record<number, string> = {
            1: 'Identificação & Pessoal',
            2: 'Ficha Cadastral',
            3: 'Documentos Admissionais',
            4: 'Saúde & ASO',
            5: 'Rescisão & Desligamento'
          }

          return (
            <div
              key={order}
              style={{
                background: C.bgWhite,
                border: `1px solid ${C.border}`,
                borderRadius: 6,
                padding: 12,
                display: 'flex',
                flexDirection: 'column',
                gap: 8
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: 9.5, fontWeight: 900, color: C.amber, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                  PASTA {order}
                </span>
                <span style={{ fontSize: 9, fontWeight: 700, color: C.inkSoft, background: C.bgPanel, padding: '2px 6px', borderRadius: 3, border: `1px solid ${C.border}` }}>
                  {docs.length} arq.
                </span>
              </div>
              <h5 style={{ margin: 0, fontSize: 11, fontWeight: 800, color: C.ink, lineHeight: 1.3 }}>
                {etapa?.modelo?.nome || pastaTitulos[order]}
              </h5>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 5, marginTop: 4, maxHeight: 180, overflowY: 'auto' }}>
                {docs.length > 0 ? (
                  docs.map(doc => (
                    <div
                      key={doc.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 4,
                        width: '100%',
                        border: `1px solid ${C.border}`,
                        borderRadius: 4,
                        padding: '5px 7px',
                        background: C.bgPanel,
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => onOpen(doc)}
                        title="Abrir documento em nova guia"
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 4,
                          flex: 1,
                          minWidth: 0,
                          textAlign: 'left',
                          border: 'none',
                          background: 'transparent',
                          color: C.ink,
                          fontSize: 10,
                          cursor: 'pointer',
                          padding: 0
                        }}
                      >
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          📄 {doc.nome || 'Documento'}
                        </span>
                      </button>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
                        <button
                          type="button"
                          onClick={() => void baixarDocumentoIndividual(doc)}
                          title="Baixar este documento direto no computador"
                          style={{
                            border: '1px solid rgba(16, 185, 129, 0.35)',
                            background: 'rgba(16, 185, 129, 0.12)',
                            color: '#10B981',
                            borderRadius: 3,
                            padding: '2px 5px',
                            fontSize: 9,
                            fontWeight: 800,
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 2
                          }}
                        >
                          <Download size={10} />
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpen(doc)}
                          title="Visualizar em nova guia"
                          style={{
                            border: 'none',
                            background: 'transparent',
                            color: C.amber,
                            padding: 2,
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center'
                          }}
                        >
                          <ExternalLink size={11} color={C.amber} />
                        </button>
                      </div>
                    </div>
                  ))
                ) : (
                  <p style={{ color: C.inkSoft, fontSize: 10, fontStyle: 'italic', margin: '4px 0' }}>
                    Nenhum arquivo nesta pasta.
                  </p>
                )}
              </div>

              {onUpload && (
                <label
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 5,
                    width: '100%',
                    textAlign: 'center',
                    border: `1px dashed ${C.border}`,
                    padding: '6px 0',
                    background: 'transparent',
                    color: C.inkSoft,
                    fontSize: 9.5,
                    fontWeight: 700,
                    cursor: 'pointer',
                    marginTop: 'auto',
                    borderRadius: 4,
                    transition: 'all 0.15s ease'
                  }}
                  className="hover:text-amber-500 hover:border-amber-500"
                >
                  <Plus size={11} /> Anexar arquivo
                  <input
                    type="file"
                    multiple
                    style={{ display: 'none' }}
                    onChange={e => {
                      if (e.target.files?.length) {
                        onUpload(order, e.target.files)
                        e.target.value = ''
                      }
                    }}
                  />
                </label>
              )}
            </div>
          )
        })}
      </div>

      {/* Histórico & Ocorrências */}
      {details.historico.length > 0 && (
        <div style={{ marginTop: 8, background: C.bgWhite, border: `1px solid ${C.border}`, borderRadius: 6, padding: 12 }}>
          <span style={{ fontSize: 10, fontWeight: 900, color: C.inkSoft, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
            Histórico de Ocorrências
          </span>
          <div style={{ display: 'grid', gap: 6, marginTop: 8 }}>
            {details.historico.map((h, i) => (
              <div key={i} style={{ fontSize: 11, color: C.ink, display: 'flex', justifyContent: 'space-between', padding: '5px 8px', background: C.bgPanel, borderRadius: 4, border: `1px solid ${C.border}` }}>
                <span>{h.descricao || h.tipo}</span>
                <span style={{ color: C.inkSoft, fontSize: 10 }}>{h.data_evento ? new Date(h.data_evento).toLocaleDateString('pt-BR') : ''}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

// ─── COMPONENTE: VISUALIZADOR DE ETAPAS DO CANDIDATO ─────────────────────────
function CadastroTable({
  invite,
  modelos,
  onOpen,
  onReview,
  onReviewMultiple,
  onApprove,
  onDeclararApto,
  onVoltarAdmissao,
  onRevoke,
  onRegenerate,
  onCopy,
  onDelete,
  onRefresh,
  colaboradorAtivo,
  colaboradores,
  podeVerSalario = false,
  defaultFolder = 1,
  openSalarioTrigger,
}: {
  invite: Convite
  modelos: ModeloAdmissao[]
  onOpen: (documento: DocumentoCadastro) => void
  onReview: (documento: DocumentoCadastro, status: 'aprovado' | 'devolvido') => void
  onReviewMultiple?: (documentos: DocumentoCadastro[], status: 'aprovado' | 'devolvido') => void
  onApprove: () => void
  onDeclararApto?: () => void
  onVoltarAdmissao?: () => void
  onRevoke: () => void
  onRegenerate: () => void
  onCopy: () => void
  onDelete: () => void
  onRefresh?: () => Promise<void> | void
  colaboradorAtivo?: any
  colaboradores?: Array<{ id: string; nome: string; email?: string }>
  podeVerSalario?: boolean
  defaultFolder?: number
  openSalarioTrigger?: number
}) {
  const [activeFolder, setActiveFolder] = useState(defaultFolder || 1)
  const [uploadingGuia, setUploadingGuia] = useState(false)
  const [uploadingLaudo, setUploadingLaudo] = useState(false)

  useEffect(() => {
    if (defaultFolder) setActiveFolder(defaultFolder)
  }, [defaultFolder, invite.id])

  const docsList = invite.documentos || []
  const modeloEtapa4 = modelos.find(m => m.ordem === 4)
  const guiaRH = modeloEtapa4 ? docsList.find(d => d.modelo_id === modeloEtapa4.id && (d.item_id === GUIA_ITEM_ID || d.item_id === '__guia_rh__')) : null
  const laudoCandidato = modeloEtapa4 ? docsList.find(d => d.modelo_id === modeloEtapa4.id && (d.item_id === LAUDO_ITEM_ID || d.item_id === '__laudo_candidato__')) : null
  const docPix = docsList.find(d => d.item_id === 'pix' || d.item_id?.includes('pix') || d.nome?.includes('PIX') || d.nome?.includes('Dados Bancários'))
  const docSalario = docsList.find(d => d.item_id === 'salario_registro')
  const docFichaResumo = docsList.find(d => d.item_id === 'ficha_resumo')

  // Modais de Edição
  const [editPixOpen, setEditPixOpen] = useState(false)
  const [inputPix, setInputPix] = useState('')
  const [inputBanco, setInputBanco] = useState('')
  const [inputAgenciaConta, setInputAgenciaConta] = useState('')
  const [savingPix, setSavingPix] = useState(false)

  const [editSalarioOpen, setEditSalarioOpen] = useState(false)
  const [inputSalario, setInputSalario] = useState('')
  const [savingSalario, setSavingSalario] = useState(false)
  const [uploadingFicha, setUploadingFicha] = useState(false)
  const [uploadingDocAdmissional, setUploadingDocAdmissional] = useState(false)

  const [editEmailOpen, setEditEmailOpen] = useState(false)
  const [inputEmail, setInputEmail] = useState('')
  const [savingEmail, setSavingEmail] = useState(false)

  const [editTelefoneOpen, setEditTelefoneOpen] = useState(false)
  const [inputTelefone, setInputTelefone] = useState('')
  const [savingTelefone, setSavingTelefone] = useState(false)

  const [editIniciandoOpen, setEditIniciandoOpen] = useState(false)
  const [dataEfetivaInput, setDataEfetivaInput] = useState('')
  const [savingEfetivo, setSavingEfetivo] = useState(false)

  function openModalEmail() {
    setInputEmail(invite.email_destinatario || '')
    setEditEmailOpen(true)
  }

  async function handleSaveEmailRH() {
    if (!inputEmail.trim() || !inputEmail.includes('@')) {
      return toast('Informe um e-mail válido.', 'error')
    }
    setSavingEmail(true)
    try {
      const { error } = await supabase
        .from('rh_admissao_convites')
        .update({ email_destinatario: inputEmail.trim(), updated_at: new Date().toISOString() })
        .eq('id', invite.id)
      if (error) throw error
      toast('E-mail atualizado com sucesso!', 'success')
      setEditEmailOpen(false)
      await onRefresh?.()
    } catch (err: unknown) {
      toast(err instanceof Error ? err.message : 'Erro ao salvar e-mail', 'error')
    } finally {
      setSavingEmail(false)
    }
  }

  function openModalTelefone() {
    setInputTelefone(invite.telefone_destinatario || '')
    setEditTelefoneOpen(true)
  }

  async function handleSaveTelefoneRH() {
    setSavingTelefone(true)
    try {
      const novoTel = inputTelefone.trim() || null
      const { error } = await supabase
        .from('rh_admissao_convites')
        .update({ telefone_destinatario: novoTel, updated_at: new Date().toISOString() })
        .eq('id', invite.id)
      if (error) throw error
      toast('Telefone/WhatsApp atualizado com sucesso!', 'success')
      setEditTelefoneOpen(false)
      await onRefresh?.()
    } catch (err: unknown) {
      toast(err instanceof Error ? err.message : 'Erro ao salvar telefone', 'error')
    } finally {
      setSavingTelefone(false)
    }
  }

  function openModalPix() {
    const parsed = parseDadosBancarios(docPix?.nome)
    setInputPix(parsed.pix)
    setInputBanco(parsed.banco)
    setInputAgenciaConta(parsed.agenciaConta)
    setEditPixOpen(true)
  }

  async function handleSavePixRH() {
    if (!inputPix.trim() && !inputBanco.trim() && !inputAgenciaConta.trim()) {
      return toast('Preencha ao menos a chave PIX ou banco/conta', 'error')
    }
    setSavingPix(true)
    try {
      const modeloEtapa1 = modelos.find(m => m.ordem === 1) || modelos[0]
      const modeloId = modeloEtapa1?.id || 'bc3d0f7e-cf71-4dfc-8840-bf72aca43ada'

      const formattedNome = `Dados Bancários: PIX: ${inputPix.trim()} | Banco: ${inputBanco.trim()} | Agência/Conta: ${inputAgenciaConta.trim()}`

      if (docPix) {
        const { error } = await supabase
          .from('rh_admissao_documentos')
          .update({
            nome: formattedNome,
            storage_path: docPix.storage_path || `pix/${invite.id}-dados-bancarios.txt`,
            status: 'aprovado',
            revisado_em: new Date().toISOString(),
            updated_at: new Date().toISOString()
          })
          .eq('id', docPix.id)
        if (error) throw error
      } else {
        const { error } = await supabase.from('rh_admissao_documentos').insert({
          convite_id: invite.id,
          modelo_id: modeloId,
          item_id: 'pix',
          nome: formattedNome,
          storage_path: `pix/${invite.id}-dados-bancarios.txt`,
          mime_type: 'text/plain',
          tamanho_bytes: 10,
          status: 'aprovado'
        })
        if (error) throw error
      }
      toast('Dados bancários e PIX salvos com sucesso!', 'success')
      setEditPixOpen(false)
      await onRefresh?.()
    } catch (err: unknown) {
      toast(err instanceof Error ? err.message : 'Erro ao salvar PIX', 'error')
    } finally {
      setSavingPix(false)
    }
  }

  function openModalEfetivo() {
    setDataEfetivaInput(invite.data_inicio_efetivo || '')
    setEditIniciandoOpen(true)
  }

  async function handleSaveEfetivo() {
    setSavingEfetivo(true)
    try {
      const { error } = await supabase
        .from('rh_admissao_convites')
        .update({
          data_inicio_efetivo: dataEfetivaInput || null,
          inicio_efetivo: !!dataEfetivaInput,
          updated_at: new Date().toISOString()
        })
        .eq('id', invite.id)

      if (error) throw error
      toast('Início efetivo atualizado com sucesso!', 'success')
      setEditIniciandoOpen(false)
      await onRefresh?.()
    } catch (err: unknown) {
      toast(err instanceof Error ? err.message : 'Falha ao atualizar início efetivo', 'error')
    } finally {
      setSavingEfetivo(false)
    }
  }

  async function uploadGuiaMedica(file: File | undefined) {
    if (!file || !modeloEtapa4) return
    setUploadingGuia(true)
    try {
      const safeName = file.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9._-]/g, '-').toLowerCase()
      const path = `guias/${invite.id}-${Date.now()}-${safeName}`
      const { error: uploadError } = await supabase.storage.from('rh-documentos').upload(path, file, { contentType: file.type, upsert: true })
      if (uploadError) throw uploadError
      if (guiaRH) {
        await supabase.from('rh_admissao_documentos').delete().eq('id', guiaRH.id)
      }
      const { error: rowError } = await supabase.from('rh_admissao_documentos').insert({
        convite_id: invite.id,
        modelo_id: modeloEtapa4.id,
        item_id: GUIA_ITEM_ID,
        nome: file.name,
        storage_path: path,
        tamanho_bytes: file.size,
        mime_type: file.type,
        status: 'enviado',
      })
      if (rowError) throw rowError
      toast('Guia médica anexada com sucesso!', 'success')
      await onRefresh?.()
    } catch (err: unknown) {
      toast('Erro: ' + (err instanceof Error ? err.message : 'falha no envio'), 'error')
    } finally {
      setUploadingGuia(false)
    }
  }

  async function uploadLaudoRH(file: File | undefined) {
    if (!file || !modeloEtapa4) return
    setUploadingLaudo(true)
    try {
      const safeName = file.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9._-]/g, '-').toLowerCase()
      const path = `laudos/${invite.id}-${Date.now()}-${safeName}`
      const { error: uploadError } = await supabase.storage.from('rh-documentos').upload(path, file, { contentType: file.type || 'application/pdf', upsert: true })
      if (uploadError) throw uploadError
      if (laudoCandidato) {
        await supabase.from('rh_admissao_documentos').delete().eq('id', laudoCandidato.id)
      }
      const { error: rowError } = await supabase.from('rh_admissao_documentos').insert({
        convite_id: invite.id,
        modelo_id: modeloEtapa4.id,
        item_id: LAUDO_ITEM_ID,
        nome: file.name,
        storage_path: path,
        tamanho_bytes: file.size,
        mime_type: file.type || 'application/pdf',
        status: 'aprovado',
        revisado_em: new Date().toISOString()
      })
      if (rowError) throw rowError
      toast('Laudo / ASO anexado e aprovado com sucesso!', 'success')
      await onRefresh?.()
    } catch (err: unknown) {
      toast('Erro: ' + (err instanceof Error ? err.message : 'falha no envio do laudo'), 'error')
    } finally {
      setUploadingLaudo(false)
    }
  }

  function openModalSalario() {
    const rawVal = docSalario?.observacao_rh || (docSalario?.nome ? docSalario.nome.replace(/^Salário Contratual:\s*R\$\s*/i, '') : '')
    setInputSalario(rawVal.replace(/^R\$\s*/i, ''))
    setEditSalarioOpen(true)
  }

  useEffect(() => {
    if (openSalarioTrigger) {
      openModalSalario()
    }
  }, [openSalarioTrigger])

  async function handleSaveSalario() {
    const cleanVal = inputSalario.trim().replace(/^R\$\s*/i, '')
    if (!cleanVal) {
      return toast('Informe o valor do salário.', 'error')
    }
    setSavingSalario(true)
    try {
      const modeloEtapa1 = modelos.find(m => m.ordem === 1) || modelos[0]
      const modeloId = modeloEtapa1?.id || 'bc3d0f7e-cf71-4dfc-8840-bf72aca43ada'
      const formattedNome = `Salário Contratual: R$ ${cleanVal}`

      if (docSalario) {
        const { error } = await supabase
          .from('rh_admissao_documentos')
          .update({
            nome: formattedNome,
            observacao_rh: cleanVal,
            storage_path: docSalario.storage_path || `salarios/${invite.id}-registro-confidencial.txt`,
            revisado_em: new Date().toISOString(),
            updated_at: new Date().toISOString()
          })
          .eq('id', docSalario.id)
        if (error) throw error
      } else {
        const { error } = await supabase.from('rh_admissao_documentos').insert({
          convite_id: invite.id,
          modelo_id: modeloId,
          item_id: 'salario_registro',
          nome: formattedNome,
          storage_path: `salarios/${invite.id}-registro-confidencial.txt`,
          mime_type: 'text/plain',
          tamanho_bytes: 10,
          status: 'aprovado',
          observacao_rh: cleanVal
        })
        if (error) throw error
      }
      toast('Salário contratual registrado com sucesso!', 'success')
      setEditSalarioOpen(false)
      await onRefresh?.()
    } catch (err: unknown) {
      console.error('Erro ao salvar salário:', err)
      toast(err instanceof Error ? err.message : 'Erro ao salvar salário', 'error')
    } finally {
      setSavingSalario(false)
    }
  }

  async function uploadFichaResumo(file: File | undefined) {
    if (!file) return
    setUploadingFicha(true)
    try {
      const safeName = file.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9._-]/g, '-').toLowerCase()
      const path = `fichas-resumo/${invite.id}-${Date.now()}-${safeName}`
      const { error: uploadError } = await supabase.storage.from('rh-documentos').upload(path, file, { contentType: file.type || 'application/pdf', upsert: true })
      if (uploadError) throw uploadError

      const modeloEtapa1 = modelos.find(m => m.ordem === 1) || modelos[0]
      const modeloId = modeloEtapa1?.id || 'bc3d0f7e-cf71-4dfc-8840-bf72aca43ada'
      if (docFichaResumo) {
        await supabase.from('rh_admissao_documentos').delete().eq('id', docFichaResumo.id)
      }

      const { error: rowError } = await supabase.from('rh_admissao_documentos').insert({
        convite_id: invite.id,
        modelo_id: modeloId,
        item_id: 'ficha_resumo',
        nome: file.name,
        storage_path: path,
        tamanho_bytes: file.size,
        mime_type: file.type || 'application/pdf',
        status: 'aprovado'
      })
      if (rowError) throw rowError

      toast('Ficha resumo anexada com sucesso!', 'success')
      await onRefresh?.()
    } catch (err: unknown) {
      toast('Erro: ' + (err instanceof Error ? err.message : 'falha no envio da ficha resumo'), 'error')
    } finally {
      setUploadingFicha(false)
    }
  }

  async function uploadDocAdmissional(files: FileList | File | undefined) {
    if (!files) return
    const modeloEtapa3 = modelos.find(m => m.ordem === 3)
    if (!modeloEtapa3) return
    setUploadingDocAdmissional(true)
    try {
      const fileList = files instanceof FileList ? Array.from(files) : [files]
      const itemId = modeloEtapa3.checklist?.[0]?.id || 'documentos_admissionais'

      for (const file of fileList) {
        if (!file || file.size > 15 * 1024 * 1024) continue
        const safeName = file.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9._-]/g, '-').toLowerCase()
        const path = `documentos-admissionais/${invite.id}-${Date.now()}-${safeName}`
        const { error: uploadError } = await supabase.storage.from('rh-documentos').upload(path, file, { contentType: file.type || 'application/pdf', upsert: true })
        if (uploadError) throw uploadError

        const { error: rowError } = await supabase.from('rh_admissao_documentos').insert({
          convite_id: invite.id,
          modelo_id: modeloEtapa3.id,
          item_id: itemId,
          nome: file.name,
          storage_path: path,
          tamanho_bytes: file.size,
          mime_type: file.type || 'application/pdf',
          status: 'aprovado'
        })
        if (rowError) throw rowError
      }

      toast('Documentos admissionais anexados com sucesso!', 'success')
      await onRefresh?.()
    } catch (err: unknown) {
      toast('Erro: ' + (err instanceof Error ? err.message : 'falha no envio dos documentos admissionais'), 'error')
    } finally {
      setUploadingDocAdmissional(false)
    }
  }

  async function removerDocAdmissional(docId: string) {
    if (!confirm('Deseja realmente remover o documento admissional anexado?')) return
    try {
      const doc = docsList.find(d => d.id === docId)
      if (doc?.storage_path) {
        try {
          await supabase.storage.from('rh-documentos').remove([doc.storage_path])
        } catch (_) {}
      }
      const { error } = await supabase.from('rh_admissao_documentos').delete().eq('id', docId)
      if (error) throw error
      toast('Documento admissional removido com sucesso!', 'success')
      await onRefresh?.()
    } catch (err: unknown) {
      toast('Erro ao remover documento: ' + (err instanceof Error ? err.message : ''), 'error')
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Resumo do Candidato & Ações Superiores */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12, paddingBottom: 14, borderBottom: `1px solid ${C.border}` }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <h3 style={{ margin: 0, fontSize: 16, fontWeight: 900, color: C.ink, textTransform: 'uppercase' }}>
              {invite.nome_destinatario}
            </h3>
            {invite.inicio_efetivo && (
              <span style={{ fontSize: 9.5, fontWeight: 900, background: 'rgba(245, 158, 11, 0.15)', color: C.amber, border: `1px solid ${C.amber}55`, padding: '2px 8px', borderRadius: 4 }}>
                🚀 Início Efetivo na Empresa
              </span>
            )}
          </div>
          <div style={{ color: C.inkSoft, fontSize: 11, marginTop: 4, display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <span>Cargo: <strong style={{ color: C.ink }}>{invite.cargo || 'Não informado'}</strong></span>
            <span>·</span>
            <span>CPF: <strong style={{ color: C.ink }}>{invite.cpf || 'Não informado'}</strong></span>
            <span>·</span>
            <span>Obra: <strong style={{ color: C.ink }}>{invite.obra || 'Geral / Não definida'}</strong></span>
            {invite.data_inicio_efetivo && (
              <>
                <span>·</span>
                <span style={{ color: C.amber, fontWeight: 800 }}>
                  📅 Início: {new Date(invite.data_inicio_efetivo + 'T00:00:00').toLocaleDateString('pt-BR')}
                </span>
              </>
            )}
          </div>
        </div>

        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          <button
            type="button"
            onClick={() => {
              const resumoLinhas = [
                '==========================================================',
                'FICHA RESUMO DO CANDIDATO / COLABORADOR (RH)',
                '==========================================================',
                `Nome: ${invite.nome_destinatario || '-'}`,
                `CPF: ${invite.cpf || '-'}`,
                `Cargo: ${invite.cargo || '-'}`,
                `Obra: ${invite.obra || 'Geral / Não vinculada'}`,
                `E-mail: ${invite.email_destinatario || '-'}`,
                `Telefone: ${invite.telefone_destinatario || '-'}`,
                `Endereço: ${invite.endereco || '-'}`,
                `Início Efetivo: ${invite.data_inicio_efetivo || '-'}`,
                `Exportado em: ${new Date().toLocaleString('pt-BR')}`,
                '=========================================================='
              ].join('\r\n')
              void baixarTodosDocumentosZip({
                nomeColaborador: invite.nome_destinatario,
                resumoTexto: resumoLinhas,
                documentos: (invite.documentos || []) as any
              })
            }}
            style={{
              ...btnBase,
              background: 'rgba(16, 185, 129, 0.14)',
              color: '#10B981',
              border: '1px solid rgba(16, 185, 129, 0.4)',
              fontWeight: 900
            }}
            title="Baixar todos os documentos enviados por este colaborador em um arquivo .ZIP"
          >
            <Download size={12} /> Baixar Todos os Docs (.ZIP)
          </button>
          {isInviteApto(invite) ? (
            <>
              {onVoltarAdmissao && (
                <button
                  onClick={onVoltarAdmissao}
                  style={{ ...btnBase, background: C.bgCard, color: C.inkSoft, border: `1px solid ${C.border}` }}
                  title="Retornar para a fila de Em Admissão"
                >
                  <RotateCcw size={12} /> Voltar p/ Admissão
                </button>
              )}
              <button
                onClick={openModalEfetivo}
                style={{ ...btnBase, background: C.bgCard, color: C.ink, border: `1px solid ${C.border}` }}
              >
                <Calendar size={12} color={C.amber} /> Início Efetivo
              </button>
              {podeVerSalario && (
                <button
                  onClick={openModalSalario}
                  style={{
                    ...btnBase,
                    background: docSalario ? 'rgba(16, 185, 129, 0.12)' : 'rgba(245, 158, 11, 0.15)',
                    color: docSalario ? '#10B981' : C.amber,
                    border: `1px solid ${docSalario ? 'rgba(16, 185, 129, 0.35)' : 'rgba(245, 158, 11, 0.35)'}`,
                    fontWeight: 800
                  }}
                  title="Definir ou alterar salário contratual para registro"
                >
                  <DollarSign size={12} color={docSalario ? '#10B981' : C.amber} />
                  {docSalario?.observacao_rh ? `Salário: R$ ${docSalario.observacao_rh}` : 'Definir Salário'}
                </button>
              )}
              <button
                onClick={onDelete}
                style={{ ...btnBase, background: 'rgba(239, 68, 68, 0.08)', color: '#F87171', border: '1px solid rgba(239, 68, 68, 0.25)' }}
              >
                <Trash2 size={12} /> Excluir
              </button>
              <button
                onClick={onApprove}
                style={{
                  ...btnBase,
                  background: '#10B981',
                  color: '#0A0A0A',
                  fontWeight: 900,
                  boxShadow: '0 2px 8px rgba(16, 185, 129, 0.25)'
                }}
              >
                <CheckCircle2 size={13} strokeWidth={2.5} /> Concluir Registro & Efetivar
              </button>
            </>
          ) : (
            <>
              <button
                onClick={openModalEfetivo}
                style={{ ...btnBase, background: C.bgCard, color: C.ink, border: `1px solid ${C.border}` }}
              >
                <Calendar size={12} color={C.amber} /> Início Efetivo
              </button>
              {podeVerSalario && (
                <button
                  onClick={openModalSalario}
                  style={{
                    ...btnBase,
                    background: docSalario ? 'rgba(16, 185, 129, 0.12)' : C.bgCard,
                    color: docSalario ? '#10B981' : C.ink,
                    border: `1px solid ${docSalario ? 'rgba(16, 185, 129, 0.35)' : C.border}`,
                    fontWeight: 700
                  }}
                  title="Pré-definir ou alterar salário contratual"
                >
                  <DollarSign size={12} color={docSalario ? '#10B981' : C.amber} />
                  {docSalario?.observacao_rh ? `Salário: R$ ${docSalario.observacao_rh}` : 'Salário'}
                </button>
              )}
              <button
                onClick={onCopy}
                style={{ ...btnBase, background: C.bgCard, color: C.ink, border: `1px solid ${C.border}` }}
              >
                <Copy size={12} /> Copiar Link
              </button>
              <button
                onClick={onRegenerate}
                style={{ ...btnBase, background: C.bgCard, color: C.ink, border: `1px solid ${C.border}` }}
              >
                <RefreshCw size={12} /> Prorrogar
              </button>
              <button
                onClick={onRevoke}
                style={{ ...btnBase, background: 'rgba(239, 68, 68, 0.08)', color: '#F87171', border: '1px solid rgba(239, 68, 68, 0.25)' }}
              >
                Revogar
              </button>
              <button
                onClick={onDelete}
                style={{ ...btnBase, background: 'rgba(239, 68, 68, 0.08)', color: '#F87171', border: '1px solid rgba(239, 68, 68, 0.25)' }}
              >
                <Trash2 size={12} /> Excluir
              </button>
              {invite.status !== 'aprovado' && onDeclararApto && (
                <button
                  onClick={onDeclararApto}
                  style={{
                    ...btnBase,
                    background: C.amber,
                    color: '#0A0A0A',
                    fontWeight: 900,
                    boxShadow: '0 2px 8px rgba(245, 158, 11, 0.25)'
                  }}
                >
                  <ShieldCheck size={13} strokeWidth={2.5} /> Declarar Apto para Registro
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {/* LINHA DO TEMPO DE MARCOS DO RH (RESOLUÇÃO DEFINITIVA DE DATAS) */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))',
        gap: 8,
        background: C.bgPanel,
        border: `1px solid ${C.border}`,
        borderRadius: 6,
        padding: '10px 12px'
      }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <span style={{ fontSize: 9, fontWeight: 800, textTransform: 'uppercase', color: C.inkSoft }}>
            1. Entrada em Admissão
          </span>
          <span style={{ fontSize: 11, fontWeight: 800, color: C.ink }}>
            {formatarDataHora(invite.created_at)}
          </span>
          <span style={{ fontSize: 8.5, color: C.inkSoft }}>
            Criado por: {resolveNomeCriador(invite.criado_por, colaboradores || [])}
          </span>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <span style={{ fontSize: 9, fontWeight: 800, textTransform: 'uppercase', color: '#10B981' }}>
            2. Apto p/ Registro
          </span>
          <span style={{ fontSize: 11, fontWeight: 800, color: getDataApto(invite) ? '#10B981' : C.inkSoft }}>
            {getDataApto(invite) ? formatarDataHora(getDataApto(invite)) : 'Aguardando validação'}
          </span>
          <span style={{ fontSize: 8.5, color: C.inkSoft }}>
            {getDataApto(invite) ? 'Validado pelo RH' : 'Em triagem'}
          </span>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <span style={{ fontSize: 9, fontWeight: 800, textTransform: 'uppercase', color: invite.aprovado_em ? '#10B981' : C.amber }}>
            3. Registro / Efetivação
          </span>
          <span style={{ fontSize: 11, fontWeight: 800, color: invite.aprovado_em ? C.ink : C.inkSoft }}>
            {invite.aprovado_em ? formatarDataHora(invite.aprovado_em) : 'Pendente (Aguardando Carteira)'}
          </span>
          <span style={{ fontSize: 8.5, color: C.inkSoft }}>
            {invite.aprovado_em ? 'Formalizado no sistema' : 'Na esteira'}
          </span>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <span style={{ fontSize: 9, fontWeight: 800, textTransform: 'uppercase', color: C.amber }}>
            4. Início de Atividades
          </span>
          <span style={{ fontSize: 11, fontWeight: 800, color: invite.data_inicio_efetivo ? C.amber : C.inkSoft }}>
            {invite.data_inicio_efetivo ? formatarDataHora(invite.data_inicio_efetivo, true) : 'A definir'}
          </span>
          <span style={{ fontSize: 8.5, color: C.inkSoft }}>
            {invite.inicio_efetivo ? 'Confirmado no canteiro' : 'Previsão'}
          </span>
        </div>
      </div>

      {/* ETAPA 4 — GUIA DE EXAME MÉDICO (BIDIRECIONAL) */}
      {modeloEtapa4 && (
        <div style={{ background: C.bgWhite, border: `1px solid ${laudoCandidato?.status === 'aprovado' ? '#10B98155' : C.border}`, borderRadius: 6, padding: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10, paddingBottom: 6, borderBottom: `1px solid ${C.border}` }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <MedIcon size={14} color={C.amber} />
              <span style={{ fontSize: 11, fontWeight: 900, color: C.ink, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                Etapa 4 — Controle de Exame Admissional (ASO)
              </span>
            </div>
            <span style={{ fontSize: 9, fontWeight: 800, color: laudoCandidato?.status === 'aprovado' ? '#10B981' : C.amber }}>
              {laudoCandidato?.status === 'aprovado' ? '✓ ASO APROVADO' : 'EM ANDAMENTO'}
            </span>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 12 }}>
            {/* 1. RH Envia a Guia */}
            <div style={{ background: C.bgPanel, border: `1px solid ${C.border}`, borderRadius: 4, padding: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                <span style={{ fontSize: 10, fontWeight: 800, color: C.ink }}>1. Guia Emitida pelo RH</span>
                <span style={{ fontSize: 8.5, background: 'rgba(245, 158, 11, 0.12)', color: C.amber, padding: '1px 5px', borderRadius: 3, fontWeight: 800 }}>RH</span>
              </div>
              <p style={{ fontSize: 10, color: C.inkSoft, margin: '2px 0 8px' }}>
                {guiaRH ? `✓ ${guiaRH.nome}` : 'Anexe a guia médica para o candidato.'}
              </p>
              <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                {guiaRH && (
                  <>
                    <button onClick={() => onOpen(guiaRH)} style={{ ...btnBase, padding: '4px 8px', fontSize: 9.5, background: C.bgWhite, color: C.ink, border: `1px solid ${C.border}` }}>
                      <ExternalLink size={10} color={C.amber} /> Ver Guia
                    </button>
                    <button onClick={() => void baixarDocumentoIndividual(guiaRH)} style={{ ...btnBase, padding: '4px 8px', fontSize: 9.5, background: 'rgba(16, 185, 129, 0.14)', color: '#10B981', border: '1px solid rgba(16, 185, 129, 0.35)' }}>
                      <Download size={10} /> Baixar
                    </button>
                  </>
                )}
                <label style={{ ...btnBase, padding: '4px 10px', fontSize: 9.5, background: C.amber, color: '#0A0A0A', cursor: 'pointer' }}>
                  <FileUp size={11} /> {uploadingGuia ? 'Enviando...' : guiaRH ? 'Substituir Guia' : 'Enviar Guia'}
                  <input hidden type="file" accept=".pdf,.doc,.docx,.xls,.xlsx" disabled={uploadingGuia} onChange={e => void uploadGuiaMedica(e.target.files?.[0])} />
                </label>
              </div>
            </div>

            {/* 2. Laudo / ASO Retornado (Controlado pelo RH) */}
            <div style={{ background: C.bgPanel, border: `1px solid ${C.border}`, borderRadius: 4, padding: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                <span style={{ fontSize: 10, fontWeight: 800, color: C.ink }}>2. Laudo / ASO Retornado</span>
                <span style={{ fontSize: 8.5, background: 'rgba(16, 185, 129, 0.12)', color: '#10B981', padding: '1px 5px', borderRadius: 3, fontWeight: 800 }}>RH / Clínica</span>
              </div>
              {laudoCandidato ? (
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', margin: '4px 0 8px', gap: 6, flexWrap: 'wrap' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <button onClick={() => onOpen(laudoCandidato)} style={{ border: 'none', background: 'none', color: C.amber, fontSize: 10, fontWeight: 800, cursor: 'pointer', padding: 0 }}>
                        📄 {laudoCandidato.nome}
                      </button>
                      <button onClick={() => void baixarDocumentoIndividual(laudoCandidato)} style={{ ...btnBase, padding: '2px 6px', fontSize: 8.5, background: 'rgba(16, 185, 129, 0.14)', color: '#10B981', border: '1px solid rgba(16, 185, 129, 0.35)' }}>
                        <Download size={9} /> Baixar
                      </button>
                    </div>
                    <span style={{ fontSize: 9, fontWeight: 800, color: laudoCandidato.status === 'aprovado' ? '#10B981' : '#F59E0B' }}>
                      {laudoCandidato.status === 'aprovado' ? '✓ Aprovado' : 'Aguardando Análise'}
                    </span>
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                    {laudoCandidato.status !== 'aprovado' && (
                      <button onClick={() => onReview(laudoCandidato, 'aprovado')} style={{ ...btnBase, padding: '4px 8px', fontSize: 9.5, background: '#10B981', color: '#0A0A0A' }}>
                        ✓ Aprovar Laudo
                      </button>
                    )}
                    <label style={{ ...btnBase, padding: '4px 8px', fontSize: 9.5, background: C.bgWhite, color: C.ink, border: `1px solid ${C.border}`, cursor: 'pointer' }}>
                      <FileUp size={10} color={C.amber} /> {uploadingLaudo ? 'Enviando...' : 'Substituir Laudo'}
                      <input hidden type="file" accept=".pdf,.doc,.docx,.xls,.xlsx,.jpg,.jpeg,.png" disabled={uploadingLaudo} onChange={e => void uploadLaudoRH(e.target.files?.[0])} />
                    </label>
                  </div>
                </div>
              ) : (
                <div>
                  <p style={{ fontSize: 10, color: C.inkSoft, fontStyle: 'italic', margin: '4px 0 8px' }}>
                    {guiaRH ? 'Anexe o Laudo/ASO emitido para o colaborador.' : '⚠️ Envie a guia médica primeiro.'}
                  </p>
                  <label style={{ ...btnBase, padding: '4px 10px', fontSize: 9.5, background: C.amber, color: '#0A0A0A', cursor: 'pointer' }}>
                    <FileUp size={11} /> {uploadingLaudo ? 'Enviando...' : 'Anexar Laudo / ASO'}
                    <input hidden type="file" accept=".pdf,.doc,.docx,.xls,.xlsx,.jpg,.jpeg,.png" disabled={uploadingLaudo} onChange={e => void uploadLaudoRH(e.target.files?.[0])} />
                  </label>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ABAS DAS ETAPAS 1 A 3 + ETAPA 5 (REGISTRO & SALÁRIO) */}
      <div style={{ background: C.bgPanel, border: `1px solid ${C.border}`, borderRadius: 6, overflow: 'hidden' }}>
        <div style={{ display: 'flex', borderBottom: `1px solid ${C.border}`, background: C.bgWhite }}>
          {modelos.filter(m => m.ordem <= 3).map(m => (
            <button
              key={m.id}
              onClick={() => setActiveFolder(m.ordem)}
              style={{
                flex: 1,
                padding: '10px 12px',
                fontSize: 11,
                fontWeight: 800,
                color: activeFolder === m.ordem ? C.ink : C.inkSoft,
                background: activeFolder === m.ordem ? C.bgPanel : 'transparent',
                border: 'none',
                borderBottom: activeFolder === m.ordem ? `2px solid ${C.amber}` : 'none',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6
              }}
            >
              <span>📁 Etapa {m.ordem}</span>
              <span style={{ fontSize: 9, color: activeFolder === m.ordem ? C.amber : C.inkSoft }}>
                ({m.nome})
              </span>
            </button>
          ))}

          {/* Etapa 5: Registro & Salário */}
          <button
            onClick={() => setActiveFolder(5)}
            style={{
              flex: 1,
              padding: '10px 12px',
              fontSize: 11,
              fontWeight: 800,
              color: activeFolder === 5 ? C.ink : C.inkSoft,
              background: activeFolder === 5 ? C.bgPanel : 'transparent',
              border: 'none',
              borderBottom: activeFolder === 5 ? `2px solid ${C.amber}` : 'none',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6
            }}
          >
            <span>📁 Etapa 5</span>
            <span style={{ fontSize: 9, color: activeFolder === 5 ? C.amber : C.inkSoft }}>
              (Registro & Salário)
            </span>
          </button>
        </div>

        <div style={{ padding: 14 }}>
          {modelos.filter(m => m.ordem === activeFolder).map(modelo => (
            <div key={modelo.id} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {/* Etapa 2 (Autodeclaração do Candidato) */}
              {modelo.ordem === 2 && (() => {
                const docs = docsList.filter(d => d.modelo_id === modelo.id)
                const doc = docs[docs.length - 1]
                return (
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 12px', background: C.bgWhite, border: `1px solid ${C.border}`, borderRadius: 4 }}>
                    <div>
                      <span style={{ fontSize: 11, fontWeight: 800, color: C.ink }}>{modelo.nome}</span>
                      <p style={{ fontSize: 10, color: C.inkSoft, margin: '2px 0 0' }}>{modelo.descricao}</p>
                      {doc && (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4 }}>
                          <button onClick={() => onOpen(doc)} style={{ border: 'none', background: 'none', color: C.amber, fontSize: 10, fontWeight: 700, cursor: 'pointer', padding: 0, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                            <ExternalLink size={10} /> 📄 {doc.nome}
                          </button>
                          <button onClick={() => void baixarDocumentoIndividual(doc)} style={{ ...btnBase, padding: '2px 7px', fontSize: 8.5, background: 'rgba(16, 185, 129, 0.14)', color: '#10B981', border: '1px solid rgba(16, 185, 129, 0.35)' }}>
                            <Download size={9} /> Baixar
                          </button>
                        </div>
                      )}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span style={{ fontSize: 9.5, fontWeight: 800, color: doc?.status === 'aprovado' ? '#10B981' : doc ? C.amber : C.inkSoft }}>
                        {doc?.status === 'aprovado' ? '✓ Aprovado' : doc ? 'Aguardando Análise' : 'Pendente de Envio'}
                      </span>
                      {doc && doc.status !== 'aprovado' && (
                        <div style={{ display: 'flex', gap: 4 }}>
                          <button onClick={() => onReview(doc, 'aprovado')} style={{ ...btnBase, padding: '4px 8px', fontSize: 9, background: '#10B981', color: '#0A0A0A' }}>
                            Aprovar
                          </button>
                          <button onClick={() => onReview(doc, 'devolvido')} style={{ ...btnBase, padding: '4px 8px', fontSize: 9, background: 'rgba(239, 68, 68, 0.12)', color: '#F87171' }}>
                            Devolver
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                )
              })()}

              {/* Etapa 3 (Documentos Admissionais - Alimentado internamente pelo DP / RH) */}
              {modelo.ordem === 3 && (() => {
                const docs = docsList.filter(d => d.modelo_id === modelo.id)
                return (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <div style={{ padding: '10px 12px', background: 'rgba(245, 158, 11, 0.05)', border: `1px solid ${C.amber}44`, borderRadius: 5 }}>
                      <span style={{ fontSize: 9.5, fontWeight: 900, color: C.amber, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                        ℹ️ Preenchimento Interno (DP / RH)
                      </span>
                      <p style={{ fontSize: 10.5, color: C.inkSoft, margin: '4px 0 0', lineHeight: 1.5 }}>
                        O funcionário não anexa nada nesta etapa pelo link público. Este espaço é alimentado pela equipe do Departamento Pessoal / RH com os documentos admissionais e dados formais de registro do colaborador.
                      </p>
                    </div>

                    <div style={{ padding: '12px 14px', background: C.bgWhite, border: `1px solid ${docs.length > 0 ? '#10B98155' : C.border}`, borderRadius: 5, display: 'flex', flexDirection: 'column', gap: 10 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                          <span style={{ fontSize: 11.5, fontWeight: 800, color: C.ink }}>{modelo.nome}</span>
                          <span style={{ fontSize: 8.5, background: docs.length > 0 ? 'rgba(16, 185, 129, 0.12)' : 'rgba(245, 158, 11, 0.12)', color: docs.length > 0 ? '#10B981' : C.amber, padding: '1px 6px', borderRadius: 3, fontWeight: 800 }}>
                            {docs.length > 0 ? `✓ ${docs.length} ${docs.length === 1 ? 'arquivo anexado' : 'arquivos anexados'}` : 'Aguardando Anexo'}
                          </span>
                        </div>

                        <label style={{ ...btnBase, padding: '6px 12px', fontSize: 10, background: C.amber, color: '#0A0A0A', fontWeight: 800, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                          <FileUp size={12} /> {uploadingDocAdmissional ? 'Enviando...' : docs.length > 0 ? '+ Adicionar Documento' : 'Anexar Documentos Admissionais'}
                          <input
                            hidden
                            type="file"
                            multiple
                            accept=".pdf,.doc,.docx,.xls,.xlsx"
                            disabled={uploadingDocAdmissional}
                            onChange={e => {
                              if (e.target.files?.length) {
                                void uploadDocAdmissional(e.target.files)
                                e.target.value = ''
                              }
                            }}
                          />
                        </label>
                      </div>

                      {docs.length > 0 ? (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, borderTop: `1px solid ${C.border}`, paddingTop: 8 }}>
                          {docs.map(doc => (
                            <div
                              key={doc.id}
                              style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '6px 10px', background: C.bgPanel, borderRadius: 4, border: `1px solid ${C.border}` }}
                            >
                              <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, flex: 1 }}>
                                <button onClick={() => onOpen(doc)} style={{ border: 'none', background: 'none', color: C.amber, fontSize: 10.5, fontWeight: 700, cursor: 'pointer', padding: 0, display: 'inline-flex', alignItems: 'center', gap: 4, textAlign: 'left', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                  <ExternalLink size={11} /> 📄 {doc.nome}
                                </button>
                                {doc.tamanho_bytes ? (
                                  <span style={{ fontSize: 9, color: C.inkSoft, flexShrink: 0 }}>
                                    ({(doc.tamanho_bytes / 1024).toFixed(0)} KB)
                                  </span>
                                ) : null}
                              </div>

                              <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexShrink: 0 }}>
                                <button
                                  type="button"
                                  onClick={() => void baixarDocumentoIndividual(doc)}
                                  style={{ ...btnBase, padding: '4px 7px', fontSize: 9, background: 'rgba(16, 185, 129, 0.14)', color: '#10B981', border: '1px solid rgba(16, 185, 129, 0.35)' }}
                                  title="Baixar este documento"
                                >
                                  <Download size={10} /> Baixar
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void removerDocAdmissional(doc.id)}
                                  style={{ ...btnBase, padding: '4px 7px', fontSize: 9, background: 'rgba(239, 68, 68, 0.08)', color: '#F87171', border: '1px solid rgba(239, 68, 68, 0.25)' }}
                                  title="Remover este documento"
                                >
                                  <Trash2 size={11} /> Remover
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p style={{ fontSize: 10, color: C.inkSoft, margin: 0 }}>
                          Nenhum documento admissional anexado ainda. Faça o upload do arquivo para formalizar a pasta do colaborador.
                        </p>
                      )}
                    </div>
                  </div>
                )
              })()}

              {/* Etapa 1: Checklist de Itens Básicos + PIX + E-mail */}
              {modelo.ordem === 1 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {/* Caixa de Texto: Dados Bancários / PIX */}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 12px', background: C.bgWhite, border: `1px solid ${C.border}`, borderRadius: 4 }}>
                    <div>
                      <span style={{ fontSize: 11, fontWeight: 800, color: C.ink, display: 'flex', alignItems: 'center', gap: 6 }}>
                        <CreditCard size={13} color={C.amber} /> Dados Bancários / Chave PIX
                      </span>
                      {docPix ? (
                        <p style={{ fontSize: 10, color: C.inkSoft, margin: '3px 0 0' }}>{docPix.nome}</p>
                      ) : (
                        <p style={{ fontSize: 10, color: C.inkSoft, fontStyle: 'italic', margin: '3px 0 0' }}>Não informado pelo candidato.</p>
                      )}
                    </div>
                    <button
                      onClick={openModalPix}
                      style={{ ...btnBase, padding: '5px 10px', fontSize: 9.5, background: C.bgPanel, color: C.ink, border: `1px solid ${C.border}` }}
                    >
                      <Edit3 size={11} color={C.amber} /> {docPix ? 'Editar PIX' : 'Informar PIX'}
                    </button>
                  </div>

                  {/* Caixa de Texto: E-mail do Candidato */}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 12px', background: C.bgWhite, border: `1px solid ${C.border}`, borderRadius: 4 }}>
                    <div>
                      <span style={{ fontSize: 11, fontWeight: 800, color: C.ink, display: 'flex', alignItems: 'center', gap: 6 }}>
                        <Mail size={13} color={C.amber} /> E-mail de Notificação do Candidato
                      </span>
                      <p style={{ fontSize: 10, color: C.inkSoft, margin: '3px 0 0' }}>
                        {invite.email_destinatario || 'E-mail não informado.'}
                      </p>
                    </div>
                    <button
                      onClick={openModalEmail}
                      style={{ ...btnBase, padding: '5px 10px', fontSize: 9.5, background: C.bgPanel, color: C.ink, border: `1px solid ${C.border}` }}
                    >
                      <Edit3 size={11} color={C.amber} /> {invite.email_destinatario ? 'Alterar E-mail' : 'Cadastrar E-mail'}
                    </button>
                  </div>

                  {/* Caixa de Texto: Telefone / WhatsApp do Candidato */}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 12px', background: C.bgWhite, border: `1px solid ${C.border}`, borderRadius: 4 }}>
                    <div>
                      <span style={{ fontSize: 11, fontWeight: 800, color: C.ink, display: 'flex', alignItems: 'center', gap: 6 }}>
                        <Phone size={13} color={C.amber} /> WhatsApp / Telefone do Candidato
                      </span>
                      <p style={{ fontSize: 10, color: C.inkSoft, margin: '3px 0 0', display: 'flex', alignItems: 'center', gap: 6 }}>
                        <span>{invite.telefone_destinatario || 'Telefone não informado.'}</span>
                        {invite.telefone_destinatario && (
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard.writeText(invite.telefone_destinatario || '')
                              toast('Telefone copiado com sucesso!', 'success')
                            }}
                            title="Copiar telefone"
                            style={{ display: 'inline-flex', alignItems: 'center', padding: '1px 5px', borderRadius: 3, background: 'rgba(255,255,255,0.05)', border: `1px solid ${C.border}`, color: C.inkSoft, cursor: 'pointer' }}
                          >
                            <Copy size={9} />
                          </button>
                        )}
                      </p>
                    </div>
                    <button
                      onClick={openModalTelefone}
                      style={{ ...btnBase, padding: '5px 10px', fontSize: 9.5, background: C.bgPanel, color: C.ink, border: `1px solid ${C.border}` }}
                    >
                      <Edit3 size={11} color={C.amber} /> {invite.telefone_destinatario ? 'Alterar Telefone' : 'Cadastrar Telefone'}
                    </button>
                  </div>

                  {/* Lista de Documentos da Etapa 1 */}
                  {modelo.checklist.filter(item => !item.id?.includes('pix')).map(item => {
                    const docs = docsList.filter(d => d.modelo_id === modelo.id && d.item_id === item.id)

                    // Se não houver documento enviado para este item
                    if (docs.length === 0) {
                      return (
                        <div key={item.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '9px 12px', background: C.bgWhite, border: `1px solid ${C.border}`, borderRadius: 4 }}>
                          <div>
                            <span style={{ fontSize: 11, fontWeight: 700, color: C.ink }}>
                              {item.label} {item.obrigatorio && <strong style={{ color: '#EF4444' }}>*</strong>}
                            </span>
                            <p style={{ margin: '2px 0 0', fontSize: 9.5, color: C.inkSoft, fontStyle: 'italic' }}>
                              Nenhum documento anexado ainda.
                            </p>
                          </div>
                          <span style={{ fontSize: 9, fontWeight: 800, color: C.inkSoft }}>Pendente</span>
                        </div>
                      )
                    }

                    // Se houver exatamente 1 documento
                    if (docs.length === 1) {
                      const doc = docs[0]
                      return (
                        <div key={item.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '9px 12px', background: C.bgWhite, border: `1px solid ${doc.status === 'aprovado' ? '#10B98155' : doc.status === 'devolvido' ? '#EF444455' : C.border}`, borderRadius: 4 }}>
                          <div>
                            <span style={{ fontSize: 11, fontWeight: 700, color: C.ink }}>
                              {item.label} {item.obrigatorio && <strong style={{ color: '#EF4444' }}>*</strong>}
                            </span>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 2, flexWrap: 'wrap' }}>
                              <button onClick={() => onOpen(doc)} style={{ border: 'none', background: 'none', color: C.amber, fontSize: 10, cursor: 'pointer', padding: 0, fontWeight: 700 }}>
                                ↗ {doc.nome}
                              </button>
                              <button onClick={() => void baixarDocumentoIndividual(doc)} style={{ ...btnBase, padding: '2px 6px', fontSize: 8.5, background: 'rgba(16, 185, 129, 0.14)', color: '#10B981', border: '1px solid rgba(16, 185, 129, 0.35)' }}>
                                <Download size={9} /> Baixar
                              </button>
                            </div>
                            {doc.status === 'devolvido' && doc.observacao_rh && (
                              <span style={{ fontSize: 8.5, color: '#F87171', display: 'block', marginTop: 2 }}>{doc.observacao_rh}</span>
                            )}
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <span style={{ fontSize: 9, fontWeight: 800, color: doc.status === 'aprovado' ? '#10B981' : doc.status === 'devolvido' ? '#F87171' : C.amber }}>
                              {doc.status === 'aprovado' ? '✓ Aprovado' : doc.status === 'devolvido' ? 'Devolvido' : 'Em Análise'}
                            </span>
                            <div style={{ display: 'flex', gap: 4 }}>
                              {doc.status !== 'aprovado' && (
                                <button onClick={() => onReview(doc, 'aprovado')} style={{ ...btnBase, padding: '3px 7px', fontSize: 8.5, background: '#10B981', color: '#0A0A0A' }}>
                                  Aprovar
                                </button>
                              )}
                              <button onClick={() => onReview(doc, 'devolvido')} style={{ ...btnBase, padding: '3px 7px', fontSize: 8.5, background: 'rgba(239, 68, 68, 0.12)', color: '#F87171' }}>
                                Recusar
                              </button>
                            </div>
                          </div>
                        </div>
                      )
                    }

                    // Se houver mais de 1 documento (ex: cônjuge + filhos, frente e verso)
                    const todosAprovados = docs.every(d => d.status === 'aprovado')
                    const pendentesAprovacao = docs.filter(d => d.status !== 'aprovado')

                    return (
                      <div key={item.id} style={{ padding: '10px 12px', background: C.bgWhite, border: `1px solid ${todosAprovados ? '#10B98155' : C.border}`, borderRadius: 5 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, paddingBottom: 6, borderBottom: `1px solid ${C.border}` }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                            <span style={{ fontSize: 11, fontWeight: 800, color: C.ink }}>
                              {item.label} {item.obrigatorio && <strong style={{ color: '#EF4444' }}>*</strong>}
                            </span>
                            <span style={{ fontSize: 8.5, background: 'rgba(245, 158, 11, 0.15)', color: C.amber, border: '1px solid rgba(245, 158, 11, 0.3)', padding: '1px 6px', borderRadius: 99, fontWeight: 800 }}>
                              {docs.length} anexos recebidos
                            </span>
                          </div>
                          {pendentesAprovacao.length > 0 && onReviewMultiple && (
                            <button
                              onClick={() => onReviewMultiple(pendentesAprovacao, 'aprovado')}
                              style={{ ...btnBase, padding: '3px 8px', fontSize: 8.5, background: '#10B981', color: '#0A0A0A', fontWeight: 900 }}
                              title="Aprovar todos os documentos pendentes deste item"
                            >
                              ✓ Aprovar Todos ({pendentesAprovacao.length})
                            </button>
                          )}
                        </div>

                        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                          {docs.map((doc, idx) => (
                            <div
                              key={doc.id || idx}
                              style={{
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                padding: '6px 8px',
                                background: C.bgPanel,
                                borderRadius: 4,
                                border: `1px solid ${doc.status === 'aprovado' ? 'rgba(16, 185, 129, 0.25)' : doc.status === 'devolvido' ? 'rgba(239, 68, 68, 0.25)' : C.border}`,
                              }}
                            >
                              <div style={{ minWidth: 0, flex: 1 }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                                  <button
                                    onClick={() => onOpen(doc)}
                                    style={{ border: 'none', background: 'none', color: C.amber, fontSize: 10, cursor: 'pointer', padding: 0, fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 4, textAlign: 'left' }}
                                  >
                                    ↗ {doc.nome}
                                  </button>
                                  <button
                                    onClick={() => void baixarDocumentoIndividual(doc)}
                                    style={{ ...btnBase, padding: '2px 6px', fontSize: 8, background: 'rgba(16, 185, 129, 0.14)', color: '#10B981', border: '1px solid rgba(16, 185, 129, 0.35)' }}
                                  >
                                    <Download size={8.5} /> Baixar
                                  </button>
                                </div>
                                {doc.status === 'devolvido' && doc.observacao_rh && (
                                  <div style={{ fontSize: 8.5, color: '#F87171', marginTop: 2 }}>{doc.observacao_rh}</div>
                                )}
                              </div>

                              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                                <span style={{ fontSize: 8.5, fontWeight: 800, color: doc.status === 'aprovado' ? '#10B981' : doc.status === 'devolvido' ? '#F87171' : C.amber }}>
                                  {doc.status === 'aprovado' ? '✓ Aprovado' : doc.status === 'devolvido' ? 'Devolvido' : 'Em Análise'}
                                </span>
                                <div style={{ display: 'flex', gap: 4 }}>
                                  {doc.status !== 'aprovado' && (
                                    <button onClick={() => onReview(doc, 'aprovado')} style={{ ...btnBase, padding: '2px 6px', fontSize: 8, background: '#10B981', color: '#0A0A0A' }}>
                                      Aprovar
                                    </button>
                                  )}
                                  <button onClick={() => onReview(doc, 'devolvido')} style={{ ...btnBase, padding: '2px 6px', fontSize: 8, background: 'rgba(239, 68, 68, 0.12)', color: '#F87171' }}>
                                    Recusar
                                  </button>
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          ))}

          {/* Etapa 5: Conteúdo (Salário, Ficha Resumo e Status de Registro) */}
          {activeFolder === 5 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {/* Card 1: Salário Contratual (R$) */}
              <div style={{
                background: C.bgWhite,
                border: `1px solid ${C.border}`,
                borderRadius: 6,
                padding: 14,
                display: 'flex',
                flexDirection: 'column',
                gap: 10
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: `1px solid ${C.border}`, paddingBottom: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <DollarSign size={15} color={C.amber} />
                    <span style={{ fontSize: 11, fontWeight: 900, color: C.ink, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                      Salário Contratual para Registro
                    </span>
                  </div>
                  {podeVerSalario && (
                    <span style={{ fontSize: 9, fontWeight: 800, color: '#10B981', background: 'rgba(16, 185, 129, 0.1)', border: '1px solid rgba(16, 185, 129, 0.25)', padding: '2px 6px', borderRadius: 3 }}>
                      ✓ Acesso Autorizado
                    </span>
                  )}
                </div>

                {podeVerSalario ? (
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                    <div>
                      <span style={{ fontSize: 10, fontWeight: 700, color: C.inkSoft }}>Remuneração Registrada:</span>
                      <div style={{ fontSize: 18, fontWeight: 900, color: docSalario ? '#10B981' : C.inkSoft, marginTop: 2 }}>
                        {docSalario?.observacao_rh ? (
                          docSalario.observacao_rh.startsWith('R$') ? docSalario.observacao_rh : `R$ ${docSalario.observacao_rh}`
                        ) : docSalario?.nome ? (
                          docSalario.nome
                        ) : (
                          <span style={{ fontSize: 13, fontStyle: 'italic' }}>Não definido ainda</span>
                        )}
                      </div>
                      <p style={{ fontSize: 10, color: C.inkSoft, margin: '3px 0 0' }}>
                        Utilizado pela equipe para formalização em carteira de trabalho e eSocial.
                      </p>
                    </div>
                    <button
                      onClick={openModalSalario}
                      style={{
                        ...btnBase,
                        padding: '6px 12px',
                        fontSize: 10.5,
                        background: C.amber,
                        color: '#0A0A0A',
                        fontWeight: 800
                      }}
                    >
                      <Edit3 size={12} /> {docSalario ? 'Alterar Salário' : 'Definir Salário'}
                    </button>
                  </div>
                ) : (
                  <div style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 12,
                    padding: '12px 14px',
                    background: C.bgPanel,
                    border: `1px dashed ${C.border}`,
                    borderRadius: 4
                  }}>
                    <div style={{ background: 'rgba(239, 68, 68, 0.1)', padding: 8, borderRadius: 6 }}>
                      <Lock size={20} color="#EF4444" />
                    </div>
                    <div>
                      <strong style={{ fontSize: 12, color: C.ink, display: 'block' }}>
                        Salário Confidencial (Restrito ao RH e Diretoria)
                      </strong>
                      <p style={{ fontSize: 10.5, color: C.inkSoft, margin: '2px 0 0' }}>
                        Seu perfil não possui a permissão <strong style={{ color: C.ink }}>"Salários no RH"</strong>. Apenas os responsáveis e administradores autorizados visualizam esta informação.
                      </p>
                    </div>
                  </div>
                )}
              </div>

              {/* Card 2: Ficha Resumo de Admissão */}
              <div style={{
                background: C.bgWhite,
                border: `1px solid ${C.border}`,
                borderRadius: 6,
                padding: 14,
                display: 'flex',
                flexDirection: 'column',
                gap: 10
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: `1px solid ${C.border}`, paddingBottom: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <FileText size={15} color={C.amber} />
                    <span style={{ fontSize: 11, fontWeight: 900, color: C.ink, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                      Ficha Resumo da Contratação
                    </span>
                  </div>
                  <span style={{
                    fontSize: 9,
                    fontWeight: 800,
                    color: docFichaResumo ? '#10B981' : C.amber,
                    background: docFichaResumo ? 'rgba(16, 185, 129, 0.1)' : 'rgba(245, 158, 11, 0.1)',
                    border: `1px solid ${docFichaResumo ? 'rgba(16, 185, 129, 0.25)' : 'rgba(245, 158, 11, 0.25)'}`,
                    padding: '2px 6px',
                    borderRadius: 3
                  }}>
                    {docFichaResumo ? '✓ ANEXADA' : 'PENDENTE'}
                  </span>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                  <div>
                    {docFichaResumo ? (
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span style={{ fontSize: 12, fontWeight: 800, color: C.ink }}>📄 {docFichaResumo.nome}</span>
                        </div>
                        <p style={{ fontSize: 10, color: C.inkSoft, margin: '3px 0 0' }}>
                          Ficha resumo pronta para conferência e homologação da contratação.
                        </p>
                      </div>
                    ) : (
                      <div>
                        <span style={{ fontSize: 11, color: C.inkSoft, fontStyle: 'italic' }}>
                          Nenhuma Ficha Resumo anexada ainda.
                        </span>
                        <p style={{ fontSize: 10, color: C.inkSoft, margin: '3px 0 0' }}>
                          Anexe o arquivo de resumo de contratação gerado pelo escritório para a validação final do RH.
                        </p>
                      </div>
                    )}
                  </div>

                  <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                    {docFichaResumo && (
                      <button
                        onClick={() => onOpen(docFichaResumo)}
                        style={{ ...btnBase, padding: '5px 10px', fontSize: 10, background: C.bgPanel, color: C.ink, border: `1px solid ${C.border}` }}
                      >
                        <ExternalLink size={11} color={C.amber} /> Visualizar / Baixar
                      </button>
                    )}
                    <label style={{ ...btnBase, padding: '5px 12px', fontSize: 10, background: C.amber, color: '#0A0A0A', fontWeight: 800, cursor: 'pointer' }}>
                      <FileUp size={11} /> {uploadingFicha ? 'Enviando...' : docFichaResumo ? 'Substituir Ficha' : 'Anexar Ficha Resumo'}
                      <input
                        hidden
                        type="file"
                        accept=".pdf,.doc,.docx,.xls,.xlsx"
                        disabled={uploadingFicha}
                        onChange={e => void uploadFichaResumo(e.target.files?.[0])}
                      />
                    </label>
                  </div>
                </div>
              </div>

              {/* Card 3: Checklist de Prontidão para Registro Formal */}
              <div style={{
                background: C.bgWhite,
                border: `1px solid ${C.border}`,
                borderRadius: 6,
                padding: 14
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 10, borderBottom: `1px solid ${C.border}`, paddingBottom: 6 }}>
                  <FileCheck size={14} color={C.amber} />
                  <span style={{ fontSize: 11, fontWeight: 900, color: C.ink, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                    Checklist de Prontidão para Registro Formal
                  </span>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 8 }}>
                  {[
                    {
                      label: 'Etapa 1: Documentos & PIX',
                      ok: docsList.some(d => d.modelo_id && modelos.find(m => m.id === d.modelo_id)?.ordem === 1) || !!docPix
                    },
                    {
                      label: 'Etapa 2: Ficha Cadastral',
                      ok: docsList.some(d => d.modelo_id && modelos.find(m => m.id === d.modelo_id)?.ordem === 2 && d.status === 'aprovado')
                    },
                    {
                      label: 'Etapa 3: Documentos Admissionais (DP)',
                      ok: docsList.some(d => d.modelo_id && modelos.find(m => m.id === d.modelo_id)?.ordem === 3)
                    },
                    {
                      label: 'Etapa 4: Exame ASO Aprovado',
                      ok: laudoCandidato?.status === 'aprovado'
                    },
                    {
                      label: 'Salário Contratual Definido',
                      ok: !!docSalario
                    },
                    {
                      label: 'Ficha Resumo Anexada',
                      ok: !!docFichaResumo
                    }
                  ].map((item, idx) => (
                    <div
                      key={idx}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        padding: '6px 10px',
                        borderRadius: 4,
                        background: item.ok ? 'rgba(16, 185, 129, 0.08)' : C.bgPanel,
                        border: `1px solid ${item.ok ? 'rgba(16, 185, 129, 0.25)' : C.border}`
                      }}
                    >
                      <span style={{
                        width: 14,
                        height: 14,
                        borderRadius: '50%',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        background: item.ok ? '#10B981' : C.border,
                        color: item.ok ? '#0A0A0A' : C.inkSoft,
                        fontSize: 9,
                        fontWeight: 900
                      }}>
                        {item.ok ? '✓' : '·'}
                      </span>
                      <span style={{ fontSize: 10.5, fontWeight: item.ok ? 700 : 500, color: item.ok ? C.ink : C.inkSoft }}>
                        {item.label}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* MODAL REACT: EDITAR SALÁRIO CONTRATUAL */}
      {editSalarioOpen && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 9999, background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(3px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div style={{ background: C.bgPanel, border: `1px solid ${C.border}`, borderRadius: 6, padding: 20, maxWidth: 420, width: '100%', boxShadow: '0 10px 25px rgba(0,0,0,0.1)' }}>
            <h4 style={{ margin: '0 0 12px', fontSize: 13, fontWeight: 900, color: C.ink, textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: 6 }}>
              <DollarSign size={15} color={C.amber} /> Salário Contratual para Registro
            </h4>
            <p style={{ fontSize: 11, color: C.inkSoft, margin: '0 0 14px' }}>
              Informe o salário acordado para formalização pelo RH. Esta informação é sigilosa e restrita.
            </p>
            <div style={{ display: 'grid', gap: 10 }}>
              <div>
                <span style={labelStyle}>Valor do Salário (R$) *</span>
                <input
                  style={inputStyle}
                  placeholder="Ex: 3.500,00"
                  value={inputSalario}
                  onChange={e => setInputSalario(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter') void handleSaveSalario() }}
                  autoFocus
                />
              </div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 16 }}>
              <button onClick={() => setEditSalarioOpen(false)} style={{ ...btnBase, background: C.bgWhite, color: C.ink, border: `1px solid ${C.border}` }}>
                Cancelar
              </button>
              <button onClick={() => void handleSaveSalario()} disabled={savingSalario} style={{ ...btnBase, background: C.amber, color: '#0A0A0A', fontWeight: 900 }}>
                {savingSalario ? 'Salvando...' : 'Salvar Salário'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL REACT: ALTERAR INÍCIO EFETIVO */}
      {editIniciandoOpen && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 9999, background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(3px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div style={{ background: C.bgPanel, border: `1px solid ${C.border}`, borderRadius: 6, padding: 20, maxWidth: 400, width: '100%', boxShadow: '0 10px 25px rgba(0,0,0,0.1)' }}>
            <h4 style={{ margin: '0 0 8px', fontSize: 13, fontWeight: 900, color: C.ink, textTransform: 'uppercase' }}>
              Data de Início Efetivo na Empresa
            </h4>
            <p style={{ fontSize: 11, color: C.inkSoft, margin: '0 0 14px' }}>
              Ao definir a data de início, o colaborador é identificado com o badge 🚀 Início Efetivo.
            </p>
            <input
              type="date"
              style={inputStyle}
              value={dataEfetivaInput}
              onChange={e => setDataEfetivaInput(e.target.value)}
            />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 16 }}>
              <button onClick={() => setEditIniciandoOpen(false)} style={{ ...btnBase, background: C.bgWhite, color: C.ink, border: `1px solid ${C.border}` }}>
                Cancelar
              </button>
              <button onClick={() => void handleSaveEfetivo()} disabled={savingEfetivo} style={{ ...btnBase, background: C.amber, color: '#0A0A0A' }}>
                {savingEfetivo ? 'Salvando...' : 'Salvar Data'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL REACT: EDITAR TELEFONE */}
      {editTelefoneOpen && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 9999, background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(3px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div style={{ background: C.bgPanel, border: `1px solid ${C.border}`, borderRadius: 6, padding: 20, maxWidth: 400, width: '100%', boxShadow: '0 10px 25px rgba(0,0,0,0.1)' }}>
            <h4 style={{ margin: '0 0 8px', fontSize: 13, fontWeight: 900, color: C.ink, textTransform: 'uppercase' }}>
              WhatsApp / Telefone do Candidato
            </h4>
            <input
              type="text"
              style={inputStyle}
              placeholder="(81) 99999-9999"
              value={inputTelefone}
              onChange={e => setInputTelefone(e.target.value)}
            />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 16 }}>
              <button onClick={() => setEditTelefoneOpen(false)} style={{ ...btnBase, background: C.bgWhite, color: C.ink, border: `1px solid ${C.border}` }}>
                Cancelar
              </button>
              <button onClick={() => void handleSaveTelefoneRH()} disabled={savingTelefone} style={{ ...btnBase, background: C.amber, color: '#0A0A0A' }}>
                {savingTelefone ? 'Salvando...' : 'Salvar Telefone'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL REACT: EDITAR E-MAIL */}
      {editEmailOpen && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 9999, background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(3px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div style={{ background: C.bgPanel, border: `1px solid ${C.border}`, borderRadius: 6, padding: 20, maxWidth: 400, width: '100%', boxShadow: '0 10px 25px rgba(0,0,0,0.1)' }}>
            <h4 style={{ margin: '0 0 8px', fontSize: 13, fontWeight: 900, color: C.ink, textTransform: 'uppercase' }}>
              E-mail do Candidato
            </h4>
            <input
              type="email"
              style={inputStyle}
              placeholder="exemplo@email.com"
              value={inputEmail}
              onChange={e => setInputEmail(e.target.value)}
            />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 16 }}>
              <button onClick={() => setEditEmailOpen(false)} style={{ ...btnBase, background: C.bgWhite, color: C.ink, border: `1px solid ${C.border}` }}>
                Cancelar
              </button>
              <button onClick={() => void handleSaveEmailRH()} disabled={savingEmail} style={{ ...btnBase, background: C.amber, color: '#0A0A0A' }}>
                {savingEmail ? 'Salvando...' : 'Salvar E-mail'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL REACT: EDITAR PIX / DADOS BANCÁRIOS */}
      {editPixOpen && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 9999, background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(3px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div style={{ background: C.bgPanel, border: `1px solid ${C.border}`, borderRadius: 6, padding: 20, maxWidth: 420, width: '100%', boxShadow: '0 10px 25px rgba(0,0,0,0.1)' }}>
            <h4 style={{ margin: '0 0 12px', fontSize: 13, fontWeight: 900, color: C.ink, textTransform: 'uppercase' }}>
              Dados Bancários & PIX
            </h4>
            <div style={{ display: 'grid', gap: 10 }}>
              <div>
                <span style={labelStyle}>Chave PIX</span>
                <input style={inputStyle} placeholder="CPF, e-mail, telefone ou aleatória" value={inputPix} onChange={e => setInputPix(e.target.value)} />
              </div>
              <div>
                <span style={labelStyle}>Banco</span>
                <input style={inputStyle} placeholder="Ex: Itaú, Bradesco, Nubank" value={inputBanco} onChange={e => setInputBanco(e.target.value)} />
              </div>
              <div>
                <span style={labelStyle}>Agência e Conta</span>
                <input style={inputStyle} placeholder="Ex: Ag 0001 Conta 12345-6" value={inputAgenciaConta} onChange={e => setInputAgenciaConta(e.target.value)} />
              </div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 16 }}>
              <button onClick={() => setEditPixOpen(false)} style={{ ...btnBase, background: C.bgWhite, color: C.ink, border: `1px solid ${C.border}` }}>
                Cancelar
              </button>
              <button onClick={() => void handleSavePixRH()} disabled={savingPix} style={{ ...btnBase, background: C.amber, color: '#0A0A0A' }}>
                {savingPix ? 'Salvando...' : 'Salvar Dados'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

// ─── PÁGINA PRINCIPAL DO RH ──────────────────────────────────────────────────
export default function RhPage() {
  const { confirm, ConfirmDialog } = useConfirm()
  const { prompt, PromptDialog } = usePrompt()
  const [activeTab, setActiveTab] = useState<'admissao' | 'aptos' | 'registrados' | 'ativos' | 'inativos'>('admissao')
  const [pessoas, setPessoas] = useState<Funcionario[]>([])
  const [modelos, setModelos] = useState<ModeloAdmissao[]>([])
  const [convites, setConvites] = useState<Convite[]>([])
  const [convitesAptos, setConvitesAptos] = useState<Convite[]>([])
  const [todosConvites, setTodosConvites] = useState<Convite[]>([])
  const [selectedInvite, setSelectedInvite] = useState<Convite | null>(null)
  const [selected, setSelected] = useState<Funcionario | null>(null)
  const [details, setDetails] = useState<Details>(emptyDetails)
  const [cargoPermissao, setCargoPermissao] = useState<any>(null)

  // Mapeamento global de dados bancários (PIX, Banco, Agência/Conta) por funcionário
  const dadosBancariosMap = useMemo(() => {
    const map: Record<string, { pix: string; banco: string; agenciaConta: string }> = {}
    for (const conv of todosConvites) {
      const docPix = conv.documentos?.find(d => d.item_id === 'pix' || d.item_id?.includes('pix') || (d.nome || '').includes('PIX') || (d.nome || '').includes('Dados Bancários'))
      if (docPix?.nome) {
        const parsed = parseDadosBancarios(docPix.nome)
        if (parsed.pix || parsed.banco || parsed.agenciaConta) {
          if (conv.funcionario_id) map[conv.funcionario_id] = parsed
          if (conv.cpf) map[conv.cpf.replace(/\D/g, '')] = parsed
          if (conv.nome_destinatario) map[conv.nome_destinatario.toLowerCase().trim()] = parsed
        }
      }
    }
    return map
  }, [todosConvites])

  // Modais de Criação
  const [inviteOpen, setInviteOpen] = useState(false)
  const [inviteForm, setInviteForm] = useState({
    nome: '', cpf: '', matricula: '', email: '', telefone: '', endereco: '',
    cargo: '', obra: '', data_inicio_efetivo: '', inicio_efetivo: false,
    validade: '72', pix: '', banco: '', agencia_conta: '', salario: ''
  })
  const [inviteSaving, setInviteSaving] = useState(false)

  // Filtros & Busca
  const [buscaConvite, setBuscaConvite] = useState('')
  const [buscaAptos, setBuscaAptos] = useState('')
  const [filtroStatusConvite, setFiltroStatusConvite] = useState<'todos' | 'expirados' | 'ativos' | 'aguardando' | 'devolvidos' | 'efetivos'>('todos')
  const [buscaPessoas, setBuscaPessoas] = useState('')

  const [colaboradorAtivo, setColaboradorAtivo] = useState<any>(null)
  const [colaboradores, setColaboradores] = useState<Array<{ id: string; nome: string; email?: string }>>([])
  const [obrasCadastradas, setObrasCadastradas] = useState<Array<{ id: string; nome: string }>>([])
  const [editObraModal, setEditObraModal] = useState<{
    open: boolean
    person: Funcionario | null
    obraSelecionada: string
    customObra: string
    isCustom: boolean
    salvando: boolean
  }>({
    open: false,
    person: null,
    obraSelecionada: '',
    customObra: '',
    isCustom: false,
    salvando: false
  })

  const [salarioTrigger, setSalarioTrigger] = useState<number>(0)
  const [editSalarioFuncionarioModal, setEditSalarioFuncionarioModal] = useState<{
    open: boolean
    person: Funcionario | null
    salario: string
    salvando: boolean
  }>({
    open: false,
    person: null,
    salario: '',
    salvando: false
  })

  const [editEmailFuncionarioModal, setEditEmailFuncionarioModal] = useState<{
    open: boolean
    person: Funcionario | null
    email: string
    salvando: boolean
  }>({
    open: false,
    person: null,
    email: '',
    salvando: false
  })

  const [editTelefoneFuncionarioModal, setEditTelefoneFuncionarioModal] = useState<{
    open: boolean
    person: Funcionario | null
    telefone: string
    salvando: boolean
  }>({
    open: false,
    person: null,
    telefone: '',
    salvando: false
  })

  // Modal de Desligamento / Rescisão
  const [modalDesligamento, setModalDesligamento] = useState<{
    open: boolean
    person: Funcionario | null
    dataDemissao: string
    motivo: string
    observacoes: string
    arquivos: File[]
    salvando: boolean
  }>({
    open: false,
    person: null,
    dataDemissao: new Date().toISOString().split('T')[0],
    motivo: 'Demissão sem justa causa',
    observacoes: '',
    arquivos: [],
    salvando: false
  })

  // Modal para Anexar Documentos de Rescisão a Funcionário Inativo
  const [modalRescisaoDocs, setModalRescisaoDocs] = useState<{
    open: boolean
    person: Funcionario | null
    tipoDoc: string
    arquivos: File[]
    salvando: boolean
  }>({
    open: false,
    person: null,
    tipoDoc: 'Termo de Rescisão (TRCT)',
    arquivos: [],
    salvando: false
  })

  // Seleção Múltipla e Ações em Lote
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [batchProcessing, setBatchProcessing] = useState(false)

  // Permissão de Visualização / Edição de Salário
  const podeVerSalario = useMemo(() => {
    if (!colaboradorAtivo) return false
    if (colaboradorAtivo.cargo === 'admin_geral') return true
    if (colaboradorAtivo.pode_ver_salario === true) return true
    if (cargoPermissao?.pode_ver_salario === true) return true
    const appsList = (colaboradorAtivo.apps || '').split(',').map((a: string) => a.trim().toLowerCase())
    return appsList.includes('salarios') || appsList.includes('rh_sp') || appsList.includes('dp')
  }, [colaboradorAtivo, cargoPermissao])

  // Controle de Abas Autorizadas do RH (Governança por Cargo / Colaborador - Opção 2)
  const abasRhPermitidas = useMemo<string[]>(() => {
    if (!colaboradorAtivo) return ['admissao']
    if (colaboradorAtivo.cargo === 'admin_geral' || colaboradorAtivo.cargo === 'rh_sp') {
      return ['admissao', 'aptos', 'registrados', 'ativos', 'rh_ativos', 'inativos']
    }

    const rawAbas = colaboradorAtivo.override_permissoes && colaboradorAtivo.abas_rh !== undefined
      ? colaboradorAtivo.abas_rh
      : (cargoPermissao?.abas_rh ?? colaboradorAtivo.abas_rh)

    if (rawAbas) {
      const parsed = String(rawAbas).split(',').map((s: string) => s.trim().toLowerCase()).filter(Boolean)
      if (parsed.length > 0) return parsed
    }

    // Fallback: se tem permissão de salário, tem acesso integral; caso contrário, restringe a admissão (obra)
    if (colaboradorAtivo.pode_ver_salario === true || cargoPermissao?.pode_ver_salario === true) {
      return ['admissao', 'aptos', 'registrados', 'ativos', 'rh_ativos', 'inativos']
    }

    return ['admissao']
  }, [colaboradorAtivo, cargoPermissao])

  const podeVerAbaAdmissao = abasRhPermitidas.includes('admissao')
  const podeVerAbaAptos = abasRhPermitidas.includes('aptos')
  const podeVerAbaRegistrados = abasRhPermitidas.includes('registrados') || abasRhPermitidas.includes('ativos')
  const podeVerAbaAtivos = abasRhPermitidas.includes('rh_ativos') || abasRhPermitidas.includes('ativos_campo')
  const podeVerAbaInativos = abasRhPermitidas.includes('inativos') || abasRhPermitidas.includes('rh_inativos')

  useEffect(() => {
    const permitidasMapeadas: Array<'admissao' | 'aptos' | 'registrados' | 'ativos' | 'inativos'> = []
    if (podeVerAbaAdmissao) permitidasMapeadas.push('admissao')
    if (podeVerAbaAptos) permitidasMapeadas.push('aptos')
    if (podeVerAbaRegistrados) permitidasMapeadas.push('registrados')
    if (podeVerAbaAtivos) permitidasMapeadas.push('ativos')
    if (podeVerAbaInativos) permitidasMapeadas.push('inativos')

    if (permitidasMapeadas.length > 0 && !permitidasMapeadas.includes(activeTab)) {
      setActiveTab(permitidasMapeadas[0])
    }
  }, [podeVerAbaAdmissao, podeVerAbaAptos, podeVerAbaRegistrados, podeVerAbaAtivos, podeVerAbaInativos, activeTab])

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const raw = localStorage.getItem('colaborador_sessao')
      if (raw) {
        try { setColaboradorAtivo(JSON.parse(raw)) } catch {}
      }
    }
  }, [])

  const load = useCallback(async () => {
    const [
      { data: peopleData },
      { data: modelData },
      { data: inviteData },
      { data: colabsData },
      { data: obrasData }
    ] = await Promise.all([
      supabase.from('funcionarios').select('*').order('nome').limit(5000),
      supabase.from('rh_modelos_admissao').select('*').eq('ativo', true).order('ordem'),
      supabase.from('rh_admissao_convites').select('*, documentos:rh_admissao_documentos(*, modelo:rh_modelos_admissao(id,ordem,nome))').order('created_at', { ascending: false }).limit(5000),
      supabase.from('colaboradores').select('*'),
      supabase.from('obras').select('id, nome').order('nome'),
    ])

    if (peopleData) setPessoas(peopleData as Funcionario[])
    if (modelData) setModelos(modelData as ModeloAdmissao[])
    if (colabsData) {
      setColaboradores(colabsData as any[])
      const rawColab = typeof window !== 'undefined' ? localStorage.getItem('colaborador_sessao') : null
      let logado: any = null
      if (rawColab) {
        try { logado = JSON.parse(rawColab) } catch {}
      }
      if (logado?.id) {
        const freshColab = (colabsData as any[]).find(c => c.id === logado.id)
        if (freshColab) {
          setColaboradorAtivo(freshColab)
          if (typeof window !== 'undefined') {
            localStorage.setItem('colaborador_sessao', JSON.stringify(freshColab))
          }
          if (freshColab.cargo) {
            const { data: permData } = await supabase.from('config_permissoes').select('*').eq('cargo', freshColab.cargo).maybeSingle()
            if (permData) setCargoPermissao(permData)
          }
        }
      } else if (logado?.cargo) {
        const { data: permData } = await supabase.from('config_permissoes').select('*').eq('cargo', logado.cargo).maybeSingle()
        if (permData) setCargoPermissao(permData)
      }
    }
    if (obrasData) setObrasCadastradas(obrasData as Array<{ id: string; nome: string }>)
    if (inviteData) {
      const inviteList = ((inviteData || []) as Convite[]).map(i => ({
        ...i,
        documentos: Array.isArray(i.documentos) ? i.documentos : []
      }))
      setTodosConvites(inviteList)
      const aptosInvites = inviteList.filter(i => isInviteApto(i))
      const pendingInvites = inviteList.filter(i => i.status !== 'aprovado' && !isInviteApto(i))
      setConvites(pendingInvites)
      setConvitesAptos(aptosInvites)
      setSelectedInvite(prev => {
        if (!prev) return (activeTab === 'aptos' ? aptosInvites[0] : pendingInvites[0]) || null
        return inviteList.find(i => i.id === prev.id) || (activeTab === 'aptos' ? aptosInvites[0] : pendingInvites[0]) || null
      })
    }
    if (peopleData && peopleData.length > 0 && !selected) {
      setSelected(peopleData[0] as Funcionario)
    }
  }, [selected, activeTab])

  useRealtimeSync(load, 'rh-sync', ['funcionarios', 'rh_modelos_admissao', 'rh_admissao_convites', 'funcionario_historico', 'exames_ocupacionais', 'obras'])
  useEffect(() => { load() }, [load])

  // Carrega Baú Documental do Funcionário
  const loadDetails = useCallback(async (person: Funcionario) => {
    setSelected(person)
    const [
      { data: historico },
      { data: documentos },
      { data: exames },
      { data: etapas },
      { data: convitesRelacionados }
    ] = await Promise.all([
      supabase.from('funcionario_historico').select('*').eq('funcionario_id', person.id).order('data_evento', { ascending: false }),
      supabase.from('funcionario_documentos').select('*').eq('funcionario_id', person.id).order('created_at', { ascending: false }),
      supabase.from('exames_ocupacionais').select('*').eq('funcionario_id', person.id).order('created_at', { ascending: false }),
      supabase.from('funcionario_admissao_etapas').select('*, modelo:rh_modelos_admissao(*)').eq('funcionario_id', person.id).order('modelo(ordem)', { ascending: true }),
      supabase.from('rh_admissao_convites').select('*, documentos:rh_admissao_documentos(*)').eq('funcionario_id', person.id),
    ])

    const docsFuncionario = (documentos ?? []).map((d: any) => {
      let ordemDoc: number | null = null
      if (d.etapa_id && etapas) {
        const et = etapas.find((e: any) => e.id === d.etapa_id)
        if (et?.modelo?.ordem) ordemDoc = et.modelo.ordem
      }
      if (!ordemDoc && d.storage_path) {
        const m = d.storage_path.match(/archive-(\d)/) || d.storage_path.match(/etapa-(\d)/)
        if (m) ordemDoc = parseInt(m[1], 10)
        else if (d.storage_path.includes('documentos-admissionais')) ordemDoc = 3
        else if (d.storage_path.includes('laudos') || d.storage_path.includes('exame') || d.storage_path.includes('aso')) ordemDoc = 4
      }
      if (!ordemDoc && d.tipo) {
        const t = d.tipo.toLowerCase()
        if (t.includes('admiss')) ordemDoc = 3
        else if (t.includes('saude') || t.includes('aso') || t.includes('exame')) ordemDoc = 4
        else if (t.includes('cadastr') || t.includes('etnico')) ordemDoc = 2
      }
      if (!ordemDoc && d.nome) {
        const n = d.nome.toLowerCase()
        if (n.includes('contrato') || n.includes('termo de responsabilidade') || n.includes('vale-transporte') || n.includes('encargos') || n.includes('admiss')) {
          ordemDoc = 3
        } else if (n.includes('aso') || n.includes('exame') || n.includes('laudo') || n.includes('saude')) {
          ordemDoc = 4
        } else if (n.includes('autodeclaracao') || n.includes('etnico')) {
          ordemDoc = 2
        }
      }
      return {
        ...d,
        ordem_pasta: ordemDoc ? ordemDoc.toString() : null
      }
    })

    let listaConvitesRel = convitesRelacionados || []
    if (listaConvitesRel.length === 0 && (person.cpf || person.nome)) {
      const cpfClean = (person.cpf || '').replace(/\D/g, '')
      const fallbackConvites = todosConvites.filter(c =>
        c.funcionario_id === person.id ||
        (cpfClean && c.cpf && c.cpf.replace(/\D/g, '') === cpfClean) ||
        (c.nome_destinatario && person.nome && c.nome_destinatario.trim().toLowerCase() === person.nome.trim().toLowerCase())
      )
      if (fallbackConvites.length > 0) {
        listaConvitesRel = fallbackConvites as any
      }
    }

    const docsAdmissao: Array<Record<string, string | null>> = []
    if (listaConvitesRel) {
      listaConvitesRel.forEach((c: any) => {
        if (c.documentos && Array.isArray(c.documentos)) {
          c.documentos.forEach((d: any) => {
            if (d.item_id === 'salario_registro' || d.item_id === 'status_apto') return
            let ordemDoc = null
            if (d.modelo_id) {
              const mod = modelos.find(m => m.id === d.modelo_id)
              if (mod) ordemDoc = mod.ordem
            } else if (d.item_id === '__guia_rh__' || (d.nome || '').toLowerCase().includes('guia') || (d.nome || '').toLowerCase().includes('pix')) {
              ordemDoc = 1
            }

            if (!ordemDoc && d.storage_path) {
              const m = d.storage_path.match(/archive-(\d)/) || d.storage_path.match(/etapa-(\d)/)
              if (m) ordemDoc = parseInt(m[1], 10)
              else if (d.storage_path.includes('documentos-admissionais')) ordemDoc = 3
              else if (d.storage_path.includes('laudos')) ordemDoc = 4
            }

            docsAdmissao.push({
              id: d.id,
              nome: d.nome,
              tipo: 'Documento de Admissão',
              storage_path: d.storage_path,
              status: d.status === 'aprovado' ? 'Aprovado na Admissão' : d.status,
              created_at: d.enviado_em || d.created_at,
              observacao_rh: d.observacao_rh,
              ordem_pasta: ordemDoc?.toString() || null
            })
          })
        }
      })
    }

    const conviteAssociado = (listaConvitesRel && listaConvitesRel.length > 0) ? (listaConvitesRel[0] as Convite) : null

    setDetails({
      historico: historico ?? [],
      documentos: [...docsFuncionario, ...docsAdmissao],
      exames: exames ?? [],
      etapas: ((etapas ?? []) as unknown as EtapaAdmissao[]).sort((a, b) => a.modelo.ordem - b.modelo.ordem),
      convite: conviteAssociado
    })
  }, [modelos, todosConvites])

  useEffect(() => {
    if (selected && activeTab === 'ativos') {
      loadDetails(selected)
    }
  }, [selected, activeTab, loadDetails])

  // KPIs Executivos
  const stats = useMemo(() => {
    const totalPessoas = pessoas.length + convites.length + convitesAptos.length
    const emAdmissao = convites.length
    const aptosRegistro = convitesAptos.length
    const aguardandoAprovacao = convites.filter(c => c.status === 'aguardando_aprovacao' || (c.documentos?.some(d => d.status === 'enviado') ?? false)).length
    const efetivados = convites.filter(c => c.inicio_efetivo).length + convitesAptos.filter(c => c.inicio_efetivo).length + pessoas.length
    return { totalPessoas, emAdmissao, aptosRegistro, aguardandoAprovacao, efetivados }
  }, [pessoas, convites, convitesAptos])

  // Filtros
  const convitesFiltrados = useMemo(() => {
    let arr = [...convites]
    if (buscaConvite.trim()) {
      const q = buscaConvite.toLowerCase()
      arr = arr.filter(c =>
        c.nome_destinatario.toLowerCase().includes(q) ||
        (c.cpf && c.cpf.includes(q)) ||
        (c.cargo && c.cargo.toLowerCase().includes(q)) ||
        (c.obra && c.obra.toLowerCase().includes(q))
      )
    }
    if (filtroStatusConvite === 'expirados') {
      arr = arr.filter(c => new Date(c.expires_at).getTime() <= Date.now() && ['ativo', 'em_preenchimento'].includes(c.status))
    } else if (filtroStatusConvite === 'ativos') {
      arr = arr.filter(c => new Date(c.expires_at).getTime() > Date.now() && ['ativo', 'em_preenchimento'].includes(c.status))
    } else if (filtroStatusConvite === 'aguardando') {
      arr = arr.filter(c => c.status === 'aguardando_aprovacao')
    } else if (filtroStatusConvite === 'devolvidos') {
      arr = arr.filter(c => c.status === 'devolvido')
    } else if (filtroStatusConvite === 'efetivos') {
      arr = arr.filter(c => c.inicio_efetivo)
    }
    return arr
  }, [convites, buscaConvite, filtroStatusConvite])

  const aptosFiltrados = useMemo(() => {
    let arr = [...convitesAptos]
    const term = (buscaAptos || buscaConvite).trim()
    if (term) {
      const q = term.toLowerCase()
      arr = arr.filter(c =>
        c.nome_destinatario.toLowerCase().includes(q) ||
        (c.cpf && c.cpf.includes(q)) ||
        (c.cargo && c.cargo.toLowerCase().includes(q)) ||
        (c.obra && c.obra.toLowerCase().includes(q))
      )
    }
    return arr
  }, [convitesAptos, buscaAptos, buscaConvite])

  // Subdivisão dos Funcionários por Status da Esteira
  const pessoasRegistradas = useMemo(() => {
    return pessoas.filter(p => (p.status || '').toLowerCase() === 'registrado')
  }, [pessoas])

  const pessoasAtivas = useMemo(() => {
    return pessoas.filter(p => (p.status || '').toLowerCase() === 'ativo')
  }, [pessoas])

  const pessoasInativas = useMemo(() => {
    return pessoas.filter(p => (p.status || '').toLowerCase() === 'inativo')
  }, [pessoas])

  const pessoasFiltradas = useMemo(() => {
    const base = activeTab === 'registrados'
      ? pessoasRegistradas
      : activeTab === 'inativos'
      ? pessoasInativas
      : pessoasAtivas

    let arr = [...base]
    if (buscaPessoas.trim()) {
      const q = buscaPessoas.toLowerCase()
      arr = arr.filter(p =>
        p.nome.toLowerCase().includes(q) ||
        (p.cpf && p.cpf.includes(q)) ||
        (p.cargo && p.cargo.toLowerCase().includes(q)) ||
        (p.obra && p.obra.toLowerCase().includes(q))
      )
    }
    return arr
  }, [activeTab, pessoasRegistradas, pessoasAtivas, pessoasInativas, buscaPessoas])

  // IDs da lista atual filtrada na aba ativa
  const listaAtualIds = useMemo(() => {
    if (activeTab === 'admissao') return convitesFiltrados.map(c => c.id)
    if (activeTab === 'aptos') return aptosFiltrados.map(c => c.id)
    return pessoasFiltradas.map(p => p.id)
  }, [activeTab, convitesFiltrados, aptosFiltrados, pessoasFiltradas])

  const isAllSelected = listaAtualIds.length > 0 && listaAtualIds.every(id => selectedIds.has(id))
  const isSomeSelected = selectedIds.size > 0

  const toggleSelect = useCallback((id: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation()
    setSelectedIds(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }, [])

  const selectAll = useCallback(() => {
    if (isAllSelected) {
      setSelectedIds(new Set())
    } else {
      setSelectedIds(new Set(listaAtualIds))
    }
  }, [isAllSelected, listaAtualIds])

  const clearSelection = useCallback(() => {
    setSelectedIds(new Set())
  }, [])

  // Ações em Lote: Aba 1 (Admissão)
  async function handleBatchDeclararAptos() {
    const ids = Array.from(selectedIds)
    if (ids.length === 0) return
    if (!(await confirm(
      'Declarar Aptos em Lote',
      `Deseja declarar aptos para registro os ${ids.length} candidatos selecionados? Eles serão transferidos para a etapa de Aptos p/ Registro.`,
      { confirmLabel: `Sim, Declarar ${ids.length} Aptos`, confirmColor: '#10B981' }
    ))) return

    setBatchProcessing(true)
    try {
      const now = new Date().toISOString()
      const { error } = await supabase
        .from('rh_admissao_convites')
        .update({ status: 'apto', apto_em: now, updated_at: now })
        .in('id', ids)

      if (error) throw error

      toast(`${ids.length} candidato(s) declarado(s) apto(s) para registro!`, 'success')
      setSelectedIds(new Set())
      await load()
      setActiveTab('aptos')
    } catch (err: any) {
      toast('Erro ao processar em lote: ' + (err?.message || 'Erro inesperado'), 'error')
    } finally {
      setBatchProcessing(false)
    }
  }

  async function handleBatchRevogarConvites() {
    const ids = Array.from(selectedIds)
    if (ids.length === 0) return
    if (!(await confirm(
      'Revogar Links em Lote',
      `Deseja revogar o link de admissão dos ${ids.length} candidatos selecionados? Os links deixarão de funcionar.`,
      { confirmLabel: `Revogar ${ids.length} Links`, confirmColor: '#F59E0B' }
    ))) return

    setBatchProcessing(true)
    try {
      const now = new Date().toISOString()
      const { error } = await supabase
        .from('rh_admissao_convites')
        .update({ status: 'revogado', revogado_em: now, updated_at: now })
        .in('id', ids)

      if (error) throw error

      toast(`${ids.length} link(s) revogado(s) com sucesso!`, 'success')
      setSelectedIds(new Set())
      await load()
    } catch (err: any) {
      toast('Erro ao revogar em lote: ' + (err?.message || 'Erro inesperado'), 'error')
    } finally {
      setBatchProcessing(false)
    }
  }

  async function handleBatchDeleteConvites() {
    const ids = Array.from(selectedIds)
    if (ids.length === 0) return
    if (!(await confirm(
      'Excluir Cadastros em Lote',
      `ATENÇÃO: Deseja excluir definitivamente os ${ids.length} pré-cadastros selecionados? Todos os documentos e dados associados serão removidos permanentemente.`,
      { confirmLabel: `Sim, Excluir ${ids.length} Cadastros`, confirmColor: '#EF4444' }
    ))) return

    setBatchProcessing(true)
    try {
      const convs = todosConvites.filter(c => ids.includes(c.id))
      const paths = convs.flatMap(c => (c.documentos || []).map(d => d.storage_path)).filter(Boolean) as string[]
      if (paths.length > 0) {
        try { await supabase.storage.from('rh-documentos').remove(paths) } catch {}
      }

      await supabase.from('rh_admissao_documentos').delete().in('convite_id', ids)
      const { error } = await supabase.from('rh_admissao_convites').delete().in('id', ids)
      if (error) throw error

      toast(`${ids.length} pré-cadastro(s) excluído(s) com sucesso!`, 'success')
      if (selectedInvite && ids.includes(selectedInvite.id)) setSelectedInvite(null)
      setSelectedIds(new Set())
      await load()
    } catch (err: any) {
      toast('Erro ao excluir em lote: ' + (err?.message || 'Erro inesperado'), 'error')
    } finally {
      setBatchProcessing(false)
    }
  }

  // Ações em Lote: Aba 2 (Aptos p/ Registro)
  async function handleBatchApprove() {
    const ids = Array.from(selectedIds)
    if (ids.length === 0) return
    const aptosToApprove = convitesAptos.filter(c => ids.includes(c.id))
    if (aptosToApprove.length === 0) return

    if (!(await confirm(
      'Concluir Registros em Lote',
      `Deseja concluir o registro formal e transferir os ${aptosToApprove.length} profissionais selecionados para a lista permanente de Registrados?`,
      { confirmLabel: `Concluir & Efetivar ${aptosToApprove.length}`, confirmColor: '#10B981' }
    ))) return

    setBatchProcessing(true)
    try {
      let count = 0
      for (const invite of aptosToApprove) {
        const docSalario = invite.documentos?.find(d => d.item_id === 'salario_registro')
        const docFichaResumo = invite.documentos?.find(d => d.item_id === 'ficha_resumo')
        const dadosRegistro = {
          salario: docSalario?.observacao_rh || docSalario?.nome || null,
          ficha_resumo_path: docFichaResumo?.storage_path || null,
          ficha_resumo_nome: docFichaResumo?.nome || null,
          registrado_em: new Date().toISOString(),
          registrado_por: colaboradorAtivo?.nome || 'RH'
        }

        const { data: newFunc, error: funcErr } = await supabase.from('funcionarios').insert({
          status: 'Registrado',
          nome: invite.nome_destinatario,
          cpf: invite.cpf,
          matricula: invite.matricula,
          cargo: invite.cargo,
          email: invite.email_destinatario,
          telefone: invite.telefone_destinatario,
          endereco: invite.endereco,
          obra: invite.obra,
          data_admissao: invite.data_inicio_efetivo || new Date().toISOString().split('T')[0],
          dados_registro: dadosRegistro
        }).select('id').single()

        let createdId = newFunc?.id
        if (funcErr || !createdId) {
          const { data: fbFunc } = await supabase.from('funcionarios').insert({
            status: 'Registrado',
            nome: invite.nome_destinatario,
            cpf: invite.cpf,
            matricula: invite.matricula,
            cargo: invite.cargo,
            email: invite.email_destinatario,
            telefone: invite.telefone_destinatario,
            endereco: invite.endereco,
            obra: invite.obra,
            data_admissao: invite.data_inicio_efetivo || new Date().toISOString().split('T')[0]
          }).select('id').single()
          createdId = fbFunc?.id
        }

        if (createdId) {
          await supabase.from('rh_admissao_documentos').delete().eq('convite_id', invite.id).eq('item_id', 'status_apto')
          await supabase.from('rh_admissao_convites').update({
            status: 'aprovado',
            aprovado_em: new Date().toISOString(),
            funcionario_id: createdId,
            updated_at: new Date().toISOString()
          }).eq('id', invite.id)
          count++
        }
      }

      toast(`${count} profissional(is) registrado(s) com sucesso! Enviados para a aba Registrados.`, 'success')
      setSelectedIds(new Set())
      await load()
      setActiveTab('registrados')
    } catch (err: any) {
      toast('Erro ao aprovar em lote: ' + (err?.message || 'Erro inesperado'), 'error')
    } finally {
      setBatchProcessing(false)
    }
  }

  async function handleBatchVoltarAdmissao() {
    const ids = Array.from(selectedIds)
    if (ids.length === 0) return
    if (!(await confirm(
      'Retornar para Em Admissão em Lote',
      `Deseja retornar os ${ids.length} candidatos selecionados para a 1ª fase (Em Admissão)?`,
      { confirmLabel: `Retornar ${ids.length} Candidatos`, confirmColor: '#F59E0B' }
    ))) return

    setBatchProcessing(true)
    try {
      await supabase.from('rh_admissao_documentos').delete().in('convite_id', ids).eq('item_id', 'status_apto')
      const { error } = await supabase
        .from('rh_admissao_convites')
        .update({ status: 'aguardando_aprovacao', updated_at: new Date().toISOString() })
        .in('id', ids)

      if (error) throw error

      toast(`${ids.length} candidato(s) retornado(s) para Em Admissão!`, 'success')
      setSelectedIds(new Set())
      await load()
      setActiveTab('admissao')
    } catch (err: any) {
      toast('Erro ao retornar em lote: ' + (err?.message || 'Erro inesperado'), 'error')
    } finally {
      setBatchProcessing(false)
    }
  }

  // Ações em Lote: Aba 3 (Registrados)
  async function handleBatchDeslocarAptos() {
    const ids = Array.from(selectedIds)
    if (ids.length === 0) return
    const pessoasToDeslocar = pessoas.filter(p => ids.includes(p.id))
    if (pessoasToDeslocar.length === 0) return

    if (!(await confirm(
      'Deslocar em Lote para Aptos',
      `Deseja retornar os ${pessoasToDeslocar.length} colaboradores selecionados para a lista de Aptos p/ Registro? O registro atual em funcionários será desfeito para conferência.`,
      { confirmLabel: `Deslocar ${pessoasToDeslocar.length} para Aptos`, confirmColor: C.amber }
    ))) return

    setBatchProcessing(true)
    try {
      let count = 0
      for (const person of pessoasToDeslocar) {
        const { data: convByFunc } = await supabase
          .from('rh_admissao_convites')
          .select('*')
          .eq('funcionario_id', person.id)
          .maybeSingle()
        let conviteEncontrado = convByFunc

        if (!conviteEncontrado && person.cpf) {
          const cpfClean = person.cpf.replace(/\D/g, '')
          const { data: convByCpf } = await supabase
            .from('rh_admissao_convites')
            .select('*')
            .or(`cpf.eq.${person.cpf},cpf.eq.${cpfClean}`)
            .order('created_at', { ascending: false })
            .limit(1)
          if (convByCpf && convByCpf.length > 0) conviteEncontrado = convByCpf[0]
        }

        const nowApto = new Date().toISOString()
        if (conviteEncontrado) {
          await supabase
            .from('rh_admissao_convites')
            .update({
              status: 'apto',
              apto_em: conviteEncontrado.apto_em || nowApto,
              funcionario_id: null,
              aprovado_em: null,
              updated_at: nowApto
            })
            .eq('id', conviteEncontrado.id)
        } else {
          const bytes = new Uint8Array(16)
          crypto.getRandomValues(bytes)
          const token = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('')
          const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))
          const tokenHash = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('')

          await supabase.from('rh_admissao_convites').insert({
            nome_destinatario: person.nome,
            cpf: person.cpf,
            matricula: person.matricula,
            cargo: person.cargo,
            obra: person.obra,
            email_destinatario: person.email || `${person.nome.toLowerCase().replace(/[^a-z0-9]/g, '.')}@sistema.com`,
            status: 'apto',
            apto_em: nowApto,
            token_code: token,
            token_hash: tokenHash,
            expires_at: new Date(Date.now() + 365 * 86400000).toISOString(),
            data_inicio_efetivo: person.data_admissao,
            inicio_efetivo: !!person.data_admissao
          })
        }

        await supabase.from('funcionario_documentos').delete().eq('funcionario_id', person.id)
        await supabase.from('funcionarios').delete().eq('id', person.id)
        count++
      }

      toast(`${count} colaborador(es) deslocado(s) para Aptos p/ Registro!`, 'success')
      setSelectedIds(new Set())
      await load()
      setActiveTab('aptos')
    } catch (err: any) {
      toast('Erro ao deslocar em lote: ' + (err?.message || 'Erro inesperado'), 'error')
    } finally {
      setBatchProcessing(false)
    }
  }

  async function handleBatchDeslocarAdmissao() {
    const ids = Array.from(selectedIds)
    if (ids.length === 0) return
    const pessoasToDeslocar = pessoas.filter(p => ids.includes(p.id))
    if (pessoasToDeslocar.length === 0) return

    if (!(await confirm(
      'Deslocar em Lote para Admissão',
      `Deseja retornar os ${pessoasToDeslocar.length} colaboradores selecionados para a 1ª fase (Em Admissão)?`,
      { confirmLabel: `Deslocar ${pessoasToDeslocar.length} para Admissão`, confirmColor: C.amber }
    ))) return

    setBatchProcessing(true)
    try {
      let count = 0
      for (const person of pessoasToDeslocar) {
        const { data: convByFunc } = await supabase
          .from('rh_admissao_convites')
          .select('*')
          .eq('funcionario_id', person.id)
          .maybeSingle()
        let conviteEncontrado = convByFunc

        if (conviteEncontrado) {
          await supabase
            .from('rh_admissao_convites')
            .update({
              status: 'aguardando_aprovacao',
              funcionario_id: null,
              aprovado_em: null,
              updated_at: new Date().toISOString()
            })
            .eq('id', conviteEncontrado.id)
        }

        await supabase.from('funcionario_documentos').delete().eq('funcionario_id', person.id)
        await supabase.from('funcionarios').delete().eq('id', person.id)
        count++
      }

      toast(`${count} colaborador(es) retornado(s) para Em Admissão!`, 'success')
      setSelectedIds(new Set())
      await load()
      setActiveTab('admissao')
    } catch (err: any) {
      toast('Erro ao deslocar em lote: ' + (err?.message || 'Erro inesperado'), 'error')
    } finally {
      setBatchProcessing(false)
    }
  }

  async function handleBatchDeleteFuncionarios() {
    const ids = Array.from(selectedIds)
    if (ids.length === 0) return
    if (!(await confirm(
      'Excluir Colaboradores em Lote',
      `ATENÇÃO: Tem certeza que deseja excluir definitivamente os ${ids.length} colaboradores selecionados? Históricos, fichas e documentos serão apagados.`,
      { confirmLabel: `Sim, Excluir ${ids.length} Colaboradores`, confirmColor: '#EF4444' }
    ))) return

    setBatchProcessing(true)
    try {
      await supabase.from('rh_admissao_convites').update({ funcionario_id: null }).in('funcionario_id', ids)
      await Promise.allSettled([
        supabase.from('funcionario_historico').delete().in('funcionario_id', ids),
        supabase.from('funcionario_documentos').delete().in('funcionario_id', ids),
        supabase.from('exames_ocupacionais').delete().in('funcionario_id', ids),
        supabase.from('funcionario_admissao_etapas').delete().in('funcionario_id', ids),
      ])
      const { error } = await supabase.from('funcionarios').delete().in('id', ids)
      if (error) throw error

      toast(`${ids.length} colaborador(es) excluído(s) com sucesso!`, 'success')
      if (selected && ids.includes(selected.id)) setSelected(null)
      setSelectedIds(new Set())
      await load()
    } catch (err: any) {
      toast('Erro ao excluir em lote: ' + (err?.message || 'Erro inesperado'), 'error')
    } finally {
      setBatchProcessing(false)
    }
  }

  // ─── AÇÕES DA ESTEIRA: REGISTRADOS ➔ ATIVOS ➔ INATIVOS ──────────────────────

  // Ativação Individual (Recife ativa no ponto e na obra)
  async function handleAtivarFuncionario(person: Funcionario) {
    try {
      const { error } = await supabase.from('funcionarios').update({
        status: 'Ativo',
        updated_at: new Date().toISOString()
      }).eq('id', person.id)

      if (error) throw error

      await supabase.from('funcionario_historico').insert({
        funcionario_id: person.id,
        tipo_evento: 'ativacao',
        descricao: `Colaborador ativado na obra e no controle de ponto por ${colaboradorAtivo?.nome || 'RH Recife'}`,
        data_evento: new Date().toISOString().split('T')[0]
      })

      toast(`${person.nome} ativado com sucesso! Agora visível na aba Ativos.`, 'success')
      await load()
      setActiveTab('ativos')
    } catch (err: any) {
      toast('Erro ao ativar funcionário: ' + (err?.message || 'Erro'), 'error')
    }
  }

  // Ativação em Lote (Recife ativa múltiplos registrados de uma vez)
  async function handleBatchAtivarFuncionarios() {
    const ids = Array.from(selectedIds)
    if (ids.length === 0) return
    if (!(await confirm(
      'Ativar Colaboradores em Lote',
      `Deseja ativar os ${ids.length} profissionais selecionados? Eles serão transferidos para a aba Ativos.`,
      { confirmLabel: `Sim, Ativar ${ids.length}`, confirmColor: '#10B981' }
    ))) return

    setBatchProcessing(true)
    try {
      const now = new Date().toISOString()
      const today = now.split('T')[0]
      const { error } = await supabase.from('funcionarios').update({
        status: 'Ativo',
        updated_at: now
      }).in('id', ids)

      if (error) throw error

      const historicos = ids.map(id => ({
        funcionario_id: id,
        tipo_evento: 'ativacao',
        descricao: `Ativação em lote por ${colaboradorAtivo?.nome || 'RH Recife'}`,
        data_evento: today
      }))
      await supabase.from('funcionario_historico').insert(historicos)

      toast(`${ids.length} colaborador(es) ativado(s) com sucesso! Movidos para Ativos.`, 'success')
      setSelectedIds(new Set())
      await load()
      setActiveTab('ativos')
    } catch (err: any) {
      toast('Erro ao ativar em lote: ' + (err?.message || 'Erro inesperado'), 'error')
    } finally {
      setBatchProcessing(false)
    }
  }

  // Desligamento em Lote (Move para Inativos)
  async function handleBatchDesligarFuncionarios() {
    const ids = Array.from(selectedIds)
    if (ids.length === 0) return
    if (!(await confirm(
      'Desligar / Inativar em Lote',
      `Deseja mover os ${ids.length} profissionais selecionados para a aba Inativos? Você poderá anexar as rescisões a qualquer momento.`,
      { confirmLabel: `Sim, Mover ${ids.length} p/ Inativos`, confirmColor: '#EF4444' }
    ))) return

    setBatchProcessing(true)
    try {
      const today = new Date().toISOString().split('T')[0]
      const now = new Date().toISOString()
      await supabase.from('funcionarios').update({
        status: 'Inativo',
        data_demissao: today,
        updated_at: now
      }).in('id', ids)

      toast(`${ids.length} colaborador(es) movido(s) para Inativos com sucesso!`, 'success')
      setSelectedIds(new Set())
      await load()
      setActiveTab('inativos')
    } catch (err: any) {
      toast('Erro ao inativar em lote: ' + (err?.message || 'Erro'), 'error')
    } finally {
      setBatchProcessing(false)
    }
  }

  // Reativação Individual (Inativo ➔ Ativo)
  async function handleReativarFuncionario(person: Funcionario) {
    if (!(await confirm(
      'Reativar Colaborador',
      `Deseja reativar ${person.nome}? O colaborador voltará para o quadro de Ativos.`,
      { confirmLabel: 'Sim, Reativar', confirmColor: '#10B981' }
    ))) return

    try {
      await supabase.from('funcionarios').update({
        status: 'Ativo',
        data_demissao: null,
        updated_at: new Date().toISOString()
      }).eq('id', person.id)

      await supabase.from('funcionario_historico').insert({
        funcionario_id: person.id,
        tipo_evento: 'reativacao',
        descricao: `Colaborador reativado por ${colaboradorAtivo?.nome || 'RH'}`,
        data_evento: new Date().toISOString().split('T')[0]
      })

      toast(`${person.nome} reativado com sucesso!`, 'success')
      await load()
      setActiveTab('ativos')
    } catch (err: any) {
      toast('Erro ao reativar: ' + (err?.message || 'Erro'), 'error')
    }
  }

  // Reativação em Lote
  async function handleBatchReativarFuncionarios() {
    const ids = Array.from(selectedIds)
    if (ids.length === 0) return
    if (!(await confirm(
      'Reativar Colaboradores em Lote',
      `Deseja reativar os ${ids.length} profissionais selecionados? Eles voltarão para a aba Ativos.`,
      { confirmLabel: `Sim, Reativar ${ids.length}`, confirmColor: '#10B981' }
    ))) return

    setBatchProcessing(true)
    try {
      await supabase.from('funcionarios').update({
        status: 'Ativo',
        data_demissao: null,
        updated_at: new Date().toISOString()
      }).in('id', ids)

      toast(`${ids.length} colaborador(es) reativado(s) com sucesso!`, 'success')
      setSelectedIds(new Set())
      await load()
      setActiveTab('ativos')
    } catch (err: any) {
      toast('Erro ao reativar em lote: ' + (err?.message || 'Erro'), 'error')
    } finally {
      setBatchProcessing(false)
    }
  }

  // Submeter Modal de Desligamento com Upload de Rescisão
  async function handleDesligarFuncionarioSubmit() {
    const person = modalDesligamento.person
    if (!person) return

    setModalDesligamento(prev => ({ ...prev, salvando: true }))
    try {
      // 1. Upload dos arquivos de rescisão para o storage rh-documentos
      for (const file of modalDesligamento.arquivos) {
        const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_')
        const path = `rescisao/${person.id}/${Date.now()}-${safeName}`
        const { error: upErr } = await supabase.storage.from('rh-documentos').upload(path, file, {
          contentType: file.type || 'application/pdf',
          upsert: true
        })

        if (!upErr) {
          await supabase.from('funcionario_documentos').insert({
            funcionario_id: person.id,
            tipo: 'Rescisão Contratual',
            nome: file.name,
            storage_path: path,
            tamanho_bytes: file.size,
            mime_type: file.type || 'application/pdf',
            observacoes: `Rescisão (${modalDesligamento.motivo})`,
            status: 'aprovado'
          })
        }
      }

      // 2. Atualizar dados do funcionário para Inativo
      const dadosRegistroAtual = (person.dados_registro || {})
      await supabase.from('funcionarios').update({
        status: 'Inativo',
        data_demissao: modalDesligamento.dataDemissao,
        dados_registro: {
          ...dadosRegistroAtual,
          motivo_demissao: modalDesligamento.motivo,
          obs_demissao: modalDesligamento.observacoes,
          desligado_em: new Date().toISOString(),
          desligado_por: colaboradorAtivo?.nome || 'RH'
        },
        updated_at: new Date().toISOString()
      }).eq('id', person.id)

      // 3. Registrar no histórico
      await supabase.from('funcionario_historico').insert({
        funcionario_id: person.id,
        tipo_evento: 'desligamento',
        descricao: `Colaborador desligado. Motivo: ${modalDesligamento.motivo}. Registrado por ${colaboradorAtivo?.nome || 'RH'}`,
        data_evento: modalDesligamento.dataDemissao
      })

      toast(`${person.nome} desligado e movido para a aba Inativos com documentação salva!`, 'success')
      setModalDesligamento({
        open: false,
        person: null,
        dataDemissao: new Date().toISOString().split('T')[0],
        motivo: 'Demissão sem justa causa',
        observacoes: '',
        arquivos: [],
        salvando: false
      })
      await load()
      setActiveTab('inativos')
    } catch (err: any) {
      toast('Erro ao registrar desligamento: ' + (err?.message || 'Erro'), 'error')
    } finally {
      setModalDesligamento(prev => ({ ...prev, salvando: false }))
    }
  }

  // Submeter Anexo de Rescisão Extra para Funcionário Inativo
  async function handleAnexarRescisaoSubmit() {
    const person = modalRescisaoDocs.person
    if (!person) return
    if (modalRescisaoDocs.arquivos.length === 0) {
      return toast('Selecione ao menos um arquivo de rescisão.', 'warning')
    }

    setModalRescisaoDocs(prev => ({ ...prev, salvando: true }))
    try {
      for (const file of modalRescisaoDocs.arquivos) {
        const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_')
        const path = `rescisao/${person.id}/${Date.now()}-${safeName}`
        const { error: upErr } = await supabase.storage.from('rh-documentos').upload(path, file, {
          contentType: file.type || 'application/pdf',
          upsert: true
        })

        if (!upErr) {
          await supabase.from('funcionario_documentos').insert({
            funcionario_id: person.id,
            tipo: modalRescisaoDocs.tipoDoc || 'Rescisão Contratual',
            nome: file.name,
            storage_path: path,
            tamanho_bytes: file.size,
            mime_type: file.type || 'application/pdf',
            observacoes: `Documento de Rescisão adicionado por ${colaboradorAtivo?.nome || 'RH'}`,
            status: 'aprovado'
          })
        }
      }

      toast('Documento(s) de rescisão anexado(s) com sucesso!', 'success')
      setModalRescisaoDocs({
        open: false,
        person: null,
        tipoDoc: 'Termo de Rescisão (TRCT)',
        arquivos: [],
        salvando: false
      })
      await load()
      if (selected?.id === person.id) {
        await loadDetails(person)
      }
    } catch (err: any) {
      toast('Erro ao anexar documento: ' + (err?.message || 'Erro'), 'error')
    } finally {
      setModalRescisaoDocs(prev => ({ ...prev, salvando: false }))
    }
  }

  // Ações Principais
  async function createInvite() {
    if (inviteSaving) return
    if (!inviteForm.nome.trim()) return toast('Informe o nome do candidato.', 'error')

    const authData = await supabase.auth.getUser()
    const hours = Math.min(168, Math.max(1, Number(inviteForm.validade) || 72))
    setInviteSaving(true)

    try {
      const bytes = new Uint8Array(32)
      crypto.getRandomValues(bytes)
      const token = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))
      const tokenHash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('')
      const expiresAt = new Date(Date.now() + hours * 60 * 60 * 1000).toISOString()

      const { data: createdConvite, error } = await supabase.from('rh_admissao_convites').insert({
        nome_destinatario: inviteForm.nome.trim(),
        cpf: inviteForm.cpf.trim() || null,
        matricula: inviteForm.matricula.trim() || null,
        email_destinatario: inviteForm.email.trim() || null,
        telefone_destinatario: inviteForm.telefone.trim() || null,
        endereco: inviteForm.endereco.trim() || null,
        cargo: inviteForm.cargo.trim() || null,
        obra: inviteForm.obra.trim() || null,
        data_inicio_efetivo: inviteForm.data_inicio_efetivo || null,
        inicio_efetivo: !!inviteForm.data_inicio_efetivo,
        token_hash: tokenHash,
        token_code: token,
        expires_at: expiresAt,
        status: 'ativo',
        etapa_atual: 1,
        criado_por: authData.data.user?.id || null
      }).select().single()

      if (error) throw error

      if (createdConvite && (inviteForm.pix.trim() || inviteForm.banco.trim() || inviteForm.agencia_conta.trim())) {
        const modeloEtapa1 = modelos.find(m => m.ordem === 1) || modelos[0]
        const modeloId = modeloEtapa1?.id || 'bc3d0f7e-cf71-4dfc-8840-bf72aca43ada'
        const formattedNome = `Dados Bancários: PIX: ${inviteForm.pix.trim()} | Banco: ${inviteForm.banco.trim()} | Agência/Conta: ${inviteForm.agencia_conta.trim()}`
        await supabase.from('rh_admissao_documentos').insert({
          convite_id: createdConvite.id,
          modelo_id: modeloId,
          item_id: 'pix',
          nome: formattedNome,
          storage_path: `pix/${createdConvite.id}-dados-bancarios.txt`,
          mime_type: 'text/plain',
          tamanho_bytes: 10,
          status: 'aprovado'
        })
      }

      if (createdConvite && inviteForm.salario?.trim()) {
        const cleanSal = inviteForm.salario.trim().replace(/^R\$\s*/i, '')
        const modeloEtapa1 = modelos.find(m => m.ordem === 1) || modelos[0]
        const modeloId = modeloEtapa1?.id || 'bc3d0f7e-cf71-4dfc-8840-bf72aca43ada'
        await supabase.from('rh_admissao_documentos').insert({
          convite_id: createdConvite.id,
          modelo_id: modeloId,
          item_id: 'salario_registro',
          nome: `Salário Contratual: R$ ${cleanSal}`,
          storage_path: `salarios/${createdConvite.id}-registro-confidencial.txt`,
          mime_type: 'text/plain',
          tamanho_bytes: 10,
          status: 'aprovado',
          observacao_rh: cleanSal
        })
      }

      const link = `${window.location.origin}/admissao/${token}`
      await navigator.clipboard?.writeText(link)
      setInviteOpen(false)
      setInviteForm({ nome: '', cpf: '', matricula: '', email: '', telefone: '', endereco: '', cargo: '', obra: '', data_inicio_efetivo: '', inicio_efetivo: false, validade: '72', pix: '', banco: '', agencia_conta: '', salario: '' })
      await load()
      toast(`Link de admissão gerado e copiado! Expira em ${hours}h.`, 'success')
    } catch (err: unknown) {
      toast(err instanceof Error ? err.message : 'Erro ao gerar convite', 'error')
    } finally {
      setInviteSaving(false)
    }
  }

  async function openCadastroDocument(documento: DocumentoCadastro | Record<string, string | null>) {
    const rawPath = documento.storage_path || (documento as any).arquivo_url
    if (!rawPath) return toast('Documento sem arquivo vinculado.', 'error')

    const path = rawPath.startsWith('/') ? rawPath.slice(1) : rawPath

    if (path.startsWith('salarios/') || (documento as any).item_id === 'salario_registro') {
      return toast('Este registro é informativo de salário e não possui arquivo anexado.', 'info')
    }
    if ((documento as any).status === 'aguardando_upload') {
      return toast('O arquivo ainda não foi enviado pelo candidato.', 'warning')
    }
    const nomeDoc = String(documento.nome || '').trim()
    if (nomeDoc.startsWith('Dados Bancários:') || nomeDoc.startsWith('Chave PIX:') || nomeDoc.includes('declarou que não possui VEM') || nomeDoc.includes('Solicitação de 1ª via do cartão VEM')) {
      return toast(nomeDoc, 'info')
    }

    if (path.startsWith('http://') || path.startsWith('https://')) {
      window.open(path, '_blank')
      return
    }

    let w: Window | null = null
    try {
      w = window.open('', '_blank')
    } catch {}

    await ensurePortalSession()

    const { data, error } = await supabase.storage.from('rh-documentos').createSignedUrl(path, 3600)
    if (error || !data?.signedUrl) {
      if (w && !w.closed) w.close()
      console.warn('Erro ao abrir documento:', error, 'Path:', path)
      await baixarDocumentoIndividual(documento as any)
      return
    }
    if (w && !w.closed) {
      w.location.href = data.signedUrl
      w.focus()
    } else {
      // Caso o bloqueador de pop-ups impeça a nova guia, baixa o arquivo diretamente
      await baixarDocumentoIndividual(documento as any)
    }
  }

  async function reviewCadastroDocument(invite: Convite, documento: DocumentoCadastro, status: 'aprovado' | 'devolvido') {
    let observacao: string | null = null
    if (status === 'devolvido') {
      observacao = await prompt('Solicitar Correção', { description: 'Informe o motivo da devolução ao candidato:' })
      if (observacao === null) return
    }

    const nomeUsuario = colaboradorAtivo?.nome || 'RH'
    const obsComUsuario = status === 'devolvido'
      ? (observacao ? `[${nomeUsuario}]: ${observacao}` : `Devolvido por ${nomeUsuario}`)
      : `Aprovado por ${nomeUsuario}`

    const { error } = await supabase.from('rh_admissao_documentos').update({
      status,
      observacao_rh: obsComUsuario,
      revisado_em: new Date().toISOString(),
      updated_at: new Date().toISOString()
    }).eq('id', documento.id)

    if (error) return toast(error.message, 'error')
    await supabase.from('rh_admissao_convites').update(
      status === 'devolvido'
        ? { status: 'devolvido', justificativa_devolucao: obsComUsuario, updated_at: new Date().toISOString() }
        : { justificativa_devolucao: null, updated_at: new Date().toISOString() }
    ).eq('id', invite.id)

    await load()
    toast(status === 'aprovado' ? 'Documento aprovado!' : 'Pendência enviada ao candidato.', 'success')
  }

  async function reviewMultipleDocuments(invite: Convite, documentos: DocumentoCadastro[], status: 'aprovado' | 'devolvido') {
    if (!documentos.length) return
    let observacao: string | null = null
    if (status === 'devolvido') {
      observacao = await prompt('Solicitar Correção', { description: 'Informe o motivo da devolução ao candidato:' })
      if (observacao === null) return
    }

    const nomeUsuario = colaboradorAtivo?.nome || 'RH'
    const obsComUsuario = status === 'devolvido'
      ? (observacao ? `[${nomeUsuario}]: ${observacao}` : `Devolvido por ${nomeUsuario}`)
      : `Aprovado por ${nomeUsuario}`

    const ids = documentos.map(d => d.id)
    const { error } = await supabase.from('rh_admissao_documentos').update({
      status,
      observacao_rh: obsComUsuario,
      revisado_em: new Date().toISOString(),
      updated_at: new Date().toISOString()
    }).in('id', ids)

    if (error) return toast(error.message, 'error')
    await supabase.from('rh_admissao_convites').update(
      status === 'devolvido'
        ? { status: 'devolvido', justificativa_devolucao: obsComUsuario, updated_at: new Date().toISOString() }
        : { justificativa_devolucao: null, updated_at: new Date().toISOString() }
    ).eq('id', invite.id)

    await load()
    toast(status === 'aprovado' ? `${documentos.length} documento(s) aprovado(s)!` : 'Pendência enviada ao candidato.', 'success')
  }

  async function declararApto(invite: Convite) {
    if (!(await confirm(
      'Declarar Apto para Registro',
      `Deseja encaminhar ${invite.nome_destinatario} para a lista de "Aptos p/ Registro"? O RH terá acesso às informações e salário para concluir a formalização em carteira.`,
      { confirmLabel: 'Sim, Declarar Apto', confirmColor: '#10B981' }
    ))) return

    const now = new Date().toISOString()
    // 1. Tenta atualizar diretamente o status para 'apto' na tabela de convites
    const { error } = await supabase
      .from('rh_admissao_convites')
      .update({
        status: 'apto',
        apto_em: now,
        updated_at: now
      })
      .eq('id', invite.id)

    // 2. Se o Postgres rejeitar o status 'apto' por check constraint rh_admissao_convites_status_check,
    // usamos o marcador em rh_admissao_documentos para nunca travar o trabalho do usuário
    if (error) {
      console.warn('Fallback status_apto ativado devido à restrição do banco:', error.message)
      const modeloEtapa1 = modelos.find(m => m.ordem === 1) || modelos[0]
      const modeloId = modeloEtapa1?.id || 'bc3d0f7e-cf71-4dfc-8840-bf72aca43ada'
      await supabase.from('rh_admissao_documentos').delete().eq('convite_id', invite.id).eq('item_id', 'status_apto')
      const { error: docErr } = await supabase.from('rh_admissao_documentos').insert({
        convite_id: invite.id,
        modelo_id: modeloId,
        item_id: 'status_apto',
        nome: 'Declarado Apto p/ Registro',
        storage_path: `status-apto/${invite.id}-marker.txt`,
        mime_type: 'text/plain',
        tamanho_bytes: 1,
        status: 'aprovado'
      })
      if (docErr) return toast('Erro ao declarar apto: ' + docErr.message, 'error')
    }

    toast(`${invite.nome_destinatario} declarado apto para registro!`, 'success')
    await load()
  }

  async function voltarParaAdmissao(invite: Convite) {
    if (!(await confirm(
      'Retornar para Em Admissão',
      `Deseja retornar o candidato ${invite.nome_destinatario} para a fila inicial de admissão?`,
      { confirmLabel: 'Sim, Retornar', confirmColor: '#F59E0B' }
    ))) return

    // Limpar marcador de fallback se existir
    await supabase.from('rh_admissao_documentos').delete().eq('convite_id', invite.id).eq('item_id', 'status_apto')

    const { error } = await supabase
      .from('rh_admissao_convites')
      .update({
        status: 'aguardando_aprovacao',
        updated_at: new Date().toISOString()
      })
      .eq('id', invite.id)

    if (error) return toast('Erro ao retornar status: ' + error.message, 'error')

    toast(`${invite.nome_destinatario} retornado para Em Admissão.`, 'success')
    await load()
  }

  async function approveInvite(invite: Convite) {
    if (!(await confirm(
      'Concluir Registro & Efetivar',
      `Deseja concluir o registro formal de ${invite.nome_destinatario} e transferi-lo definitivamente para a lista de funcionários registrados?`,
      { confirmLabel: 'Concluir & Efetivar', confirmColor: '#10B981' }
    ))) return

    const docSalario = invite.documentos?.find(d => d.item_id === 'salario_registro')
    const docFichaResumo = invite.documentos?.find(d => d.item_id === 'ficha_resumo')

    const cleanSal = docSalario?.observacao_rh
      ? docSalario.observacao_rh.replace(/^R\$\s*/i, '').trim()
      : (docSalario?.nome ? docSalario.nome.replace(/^Salário Contratual:\s*R\$\s*/i, '').trim() : null)

    const dadosRegistro = {
      salario: cleanSal || null,
      ficha_resumo_path: docFichaResumo?.storage_path || null,
      ficha_resumo_nome: docFichaResumo?.nome || null,
      registrado_em: new Date().toISOString(),
      registrado_por: colaboradorAtivo?.nome || 'RH'
    }

    let createdId: string | null = null
    const { data: newFunc, error: funcError } = await supabase.from('funcionarios').insert({
      status: 'Registrado',
      nome: invite.nome_destinatario,
      cpf: invite.cpf,
      matricula: invite.matricula,
      cargo: invite.cargo,
      email: invite.email_destinatario,
      telefone: invite.telefone_destinatario,
      endereco: invite.endereco,
      obra: invite.obra,
      data_admissao: invite.data_inicio_efetivo || new Date().toISOString().split('T')[0],
      dados_registro: dadosRegistro
    }).select('id').single()

    if (funcError) {
      // Fallback caso a coluna dados_registro ainda não exista no schema local
      const { data: fallbackFunc, error: errFallback } = await supabase.from('funcionarios').insert({
        status: 'Registrado',
        nome: invite.nome_destinatario,
        cpf: invite.cpf,
        matricula: invite.matricula,
        cargo: invite.cargo,
        email: invite.email_destinatario,
        telefone: invite.telefone_destinatario,
        endereco: invite.endereco,
        obra: invite.obra,
        data_admissao: invite.data_inicio_efetivo || new Date().toISOString().split('T')[0]
      }).select('id').single()

      if (errFallback) return toast('Erro ao criar funcionário: ' + errFallback.message, 'error')
      createdId = fallbackFunc.id
    } else {
      createdId = newFunc.id
    }

    // Limpar marcador de fallback se existir
    await supabase.from('rh_admissao_documentos').delete().eq('convite_id', invite.id).eq('item_id', 'status_apto')

    await supabase.from('rh_admissao_convites').update({
      status: 'aprovado',
      aprovado_em: new Date().toISOString(),
      funcionario_id: createdId,
      updated_at: new Date().toISOString()
    }).eq('id', invite.id)

    setSelectedInvite(null)
    await load()
    toast(`Funcionário ${invite.nome_destinatario} registrado e efetivado com sucesso!`, 'success')
  }

  async function handleDeleteFuncionario(person: Funcionario) {
    if (!(await confirm(
      'Excluir Colaborador',
      `Tem certeza que deseja excluir definitivamente o colaborador "${person.nome}"? Esta ação removerá seus documentos, histórico e ficha do sistema.`,
      { confirmLabel: 'Sim, Excluir Colaborador', confirmColor: '#EF4444' }
    ))) return

    try {
      // 1. Remover arquivos do Storage caso existam
      try {
        const { data: docs } = await supabase.from('funcionario_documentos').select('storage_path').eq('funcionario_id', person.id)
        const paths = (docs || []).map(d => d.storage_path).filter(Boolean) as string[]
        if (paths.length > 0) {
          await supabase.storage.from('rh-documentos').remove(paths)
        }
      } catch {}

      // 2. Desvincular convite de admissão caso exista
      await supabase
        .from('rh_admissao_convites')
        .update({ funcionario_id: null })
        .eq('funcionario_id', person.id)

      // 3. Limpar tabelas dependentes
      await Promise.allSettled([
        supabase.from('funcionario_historico').delete().eq('funcionario_id', person.id),
        supabase.from('funcionario_documentos').delete().eq('funcionario_id', person.id),
        supabase.from('exames_ocupacionais').delete().eq('funcionario_id', person.id),
        supabase.from('funcionario_admissao_etapas').delete().eq('funcionario_id', person.id),
      ])

      // 4. Excluir funcionário
      const { error } = await supabase
        .from('funcionarios')
        .delete()
        .eq('id', person.id)

      if (error) {
        toast('Erro ao excluir colaborador: ' + error.message, 'error')
        return
      }

      toast(`Colaborador "${person.nome}" excluído com sucesso!`, 'success')

      if (selected?.id === person.id) {
        setSelected(null)
      }

      await load()
    } catch (err: any) {
      toast('Erro ao processar exclusão: ' + (err?.message || 'Erro inesperado'), 'error')
    }
  }

  async function handleDeleteInvite(invite: Convite) {
    if (!(await confirm(
      'Excluir Cadastro',
      `Tem certeza que deseja excluir definitivamente o pré-cadastro de "${invite.nome_destinatario}"? Todos os documentos e dados enviados serão removidos do sistema.`,
      { confirmLabel: 'Sim, Excluir Cadastro', confirmColor: '#EF4444' }
    ))) return

    try {
      // 1. Remover arquivos do Storage caso existam
      const paths = (invite.documentos || []).map(d => d.storage_path).filter(Boolean) as string[]
      if (paths.length > 0) {
        try {
          await supabase.storage.from('rh-documentos').remove(paths)
        } catch {}
      }

      // 2. Limpar documentos da tabela rh_admissao_documentos
      await supabase.from('rh_admissao_documentos').delete().eq('convite_id', invite.id)

      // 3. Excluir convite
      const { error } = await supabase.from('rh_admissao_convites').delete().eq('id', invite.id)
      if (error) {
        toast('Erro ao excluir pré-cadastro: ' + error.message, 'error')
        return
      }

      toast(`Pré-cadastro de "${invite.nome_destinatario}" excluído com sucesso!`, 'success')

      if (selectedInvite?.id === invite.id) {
        setSelectedInvite(null)
      }

      await load()
    } catch (err: any) {
      toast('Erro ao excluir: ' + (err?.message || 'Erro inesperado'), 'error')
    }
  }

  async function handleRevokeInvite(invite: Convite) {
    if (!(await confirm(
      'Revogar Convite',
      `Deseja revogar o link de admissão de "${invite.nome_destinatario}"? O candidato não poderá mais preencher dados por este link.`,
      { confirmLabel: 'Revogar Link', confirmColor: '#F59E0B' }
    ))) return

    try {
      const { error } = await supabase.from('rh_admissao_convites').update({
        status: 'revogado',
        revogado_em: new Date().toISOString(),
        updated_at: new Date().toISOString()
      }).eq('id', invite.id)

      if (error) {
        toast('Erro ao revogar convite: ' + error.message, 'error')
        return
      }

      toast('Convite revogado com sucesso!', 'success')
      await load()
    } catch (err: any) {
      toast('Erro ao revogar: ' + (err?.message || 'Erro inesperado'), 'error')
    }
  }

  async function handleRegenerateInvite(invite: Convite) {
    const hoursStr = await prompt('Novo Prazo do Link', {
      description: `Defina o prazo de validade (em horas) para o novo link de admissão de "${invite.nome_destinatario}":`,
      defaultValue: '72'
    })
    if (hoursStr === null) return

    const hours = Number(hoursStr) || 72
    try {
      const bytes = new Uint8Array(32)
      crypto.getRandomValues(bytes)
      const token = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))
      const tokenHash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('')
      const expiresAt = new Date(Date.now() + Math.min(168, Math.max(1, hours)) * 3600000).toISOString()

      const { error } = await supabase.from('rh_admissao_convites').update({
        token_hash: tokenHash,
        token_code: token,
        expires_at: expiresAt,
        status: 'ativo',
        revogado_em: null,
        updated_at: new Date().toISOString()
      }).eq('id', invite.id)

      if (error) {
        toast('Erro ao prorrogar link: ' + error.message, 'error')
        return
      }

      await navigator.clipboard.writeText(`${window.location.origin}/admissao/${token}`)
      toast('Novo link gerado e copiado para a área de transferência!', 'success')
      await load()
    } catch (err: any) {
      toast('Erro ao gerar novo link: ' + (err?.message || 'Erro inesperado'), 'error')
    }
  }

  function abrirModalEditarObra(person: Funcionario) {
    const currentObra = (person.obra || '').trim()
    const matchesRegistered = obrasCadastradas.some(o => o.nome.toLowerCase() === currentObra.toLowerCase())

    setEditObraModal({
      open: true,
      person,
      obraSelecionada: matchesRegistered
        ? (obrasCadastradas.find(o => o.nome.toLowerCase() === currentObra.toLowerCase())?.nome || '')
        : (currentObra ? '__custom__' : ''),
      customObra: matchesRegistered ? '' : currentObra,
      isCustom: !matchesRegistered && !!currentObra,
      salvando: false
    })
  }

  async function salvarEdicaoObra() {
    if (!editObraModal.person) return

    const person = editObraModal.person
    let finalObra: string | null = null

    if (editObraModal.obraSelecionada === '__custom__') {
      finalObra = editObraModal.customObra.trim() || null
    } else if (editObraModal.obraSelecionada) {
      finalObra = editObraModal.obraSelecionada.trim() || null
    }

    setEditObraModal(prev => ({ ...prev, salvando: true }))

    const { error } = await supabase
      .from('funcionarios')
      .update({
        obra: finalObra,
        updated_at: new Date().toISOString()
      })
      .eq('id', person.id)

    if (error) {
      setEditObraModal(prev => ({ ...prev, salvando: false }))
      return toast('Erro ao atualizar obra: ' + error.message, 'error')
    }

    setPessoas(prev => prev.map(p => p.id === person.id ? { ...p, obra: finalObra } : p))
    if (selected?.id === person.id) {
      setSelected(prev => prev ? { ...prev, obra: finalObra } : null)
    }

    setEditObraModal({ open: false, person: null, obraSelecionada: '', customObra: '', isCustom: false, salvando: false })
    toast(`Obra de "${person.nome}" atualizada com sucesso!`, 'success')
  }

  function abrirModalEditarSalarioFuncionario(person: Funcionario) {
    const atual = person.dados_registro?.salario || ''
    setEditSalarioFuncionarioModal({
      open: true,
      person,
      salario: String(atual).replace(/^R\$\s*/i, ''),
      salvando: false
    })
  }

  async function salvarSalarioFuncionario() {
    if (!editSalarioFuncionarioModal.person) return
    const person = editSalarioFuncionarioModal.person
    const cleanSalario = editSalarioFuncionarioModal.salario.trim().replace(/^R\$\s*/i, '')
    if (!cleanSalario) {
      return toast('Informe o valor do salário.', 'error')
    }

    setEditSalarioFuncionarioModal(prev => ({ ...prev, salvando: true }))
    try {
      const novosDadosRegistro = {
        ...(person.dados_registro || {}),
        salario: cleanSalario,
        salario_atualizado_em: new Date().toISOString(),
        salario_atualizado_por: colaboradorAtivo?.nome || 'RH'
      }

      const { error } = await supabase
        .from('funcionarios')
        .update({
          dados_registro: novosDadosRegistro,
          updated_at: new Date().toISOString()
        })
        .eq('id', person.id)

      if (error) throw error

      setPessoas(prev => prev.map(p => p.id === person.id ? { ...p, dados_registro: novosDadosRegistro } : p))
      if (selected?.id === person.id) {
        setSelected(prev => prev ? { ...prev, dados_registro: novosDadosRegistro } : null)
      }

      setEditSalarioFuncionarioModal({ open: false, person: null, salario: '', salvando: false })
      toast(`Salário de "${person.nome}" atualizado com sucesso!`, 'success')
    } catch (err: unknown) {
      console.error('Falha ao atualizar salário do colaborador:', err)
      toast(err instanceof Error ? err.message : 'Falha ao atualizar salário do colaborador', 'error')
      setEditSalarioFuncionarioModal(prev => ({ ...prev, salvando: false }))
    }
  }

  const getConviteFuncionario = useCallback((p: Funcionario | null | undefined): Convite | null => {
    if (!p) return null
    const cpfClean = (p.cpf || '').replace(/\D/g, '')
    return todosConvites.find(c =>
      c.funcionario_id === p.id ||
      (cpfClean && c.cpf && c.cpf.replace(/\D/g, '') === cpfClean) ||
      (c.nome_destinatario && p.nome && c.nome_destinatario.trim().toLowerCase() === p.nome.trim().toLowerCase())
    ) || null
  }, [todosConvites])

  const getEmailFuncionario = useCallback((p: Funcionario | null | undefined): string => {
    if (!p) return ''
    if (p.email && p.email.trim()) return p.email.trim()
    const cpfClean = (p.cpf || '').replace(/\D/g, '')
    const convite = todosConvites.find(c =>
      c.funcionario_id === p.id ||
      (cpfClean && c.cpf && c.cpf.replace(/\D/g, '') === cpfClean) ||
      (c.nome_destinatario && p.nome && c.nome_destinatario.trim().toLowerCase() === p.nome.trim().toLowerCase())
    )
    if (convite?.email_destinatario?.trim()) return convite.email_destinatario.trim()
    const colab = colaboradores.find(c =>
      (cpfClean && (c as any).cpf && String((c as any).cpf).replace(/\D/g, '') === cpfClean) ||
      (c.nome && p.nome && c.nome.trim().toLowerCase() === p.nome.trim().toLowerCase())
    )
    if (colab?.email?.trim()) return colab.email.trim()
    return ''
  }, [todosConvites, colaboradores])

  function abrirModalEditarEmailFuncionario(person: Funcionario) {
    const atual = getEmailFuncionario(person)
    setEditEmailFuncionarioModal({
      open: true,
      person,
      email: atual,
      salvando: false
    })
  }

  async function handleSalvarEmailFuncionario() {
    if (!editEmailFuncionarioModal.person) return
    const novoEmail = editEmailFuncionarioModal.email.trim()
    if (novoEmail && !novoEmail.includes('@')) {
      return toast('Informe um e-mail válido.', 'error')
    }
    setEditEmailFuncionarioModal(prev => ({ ...prev, salvando: true }))
    try {
      const p = editEmailFuncionarioModal.person
      const { error: funcErr } = await supabase
        .from('funcionarios')
        .update({ email: novoEmail || null })
        .eq('id', p.id)

      if (funcErr) throw funcErr

      const cpfClean = (p.cpf || '').replace(/\D/g, '')
      const convitesIds = todosConvites
        .filter(c => c.funcionario_id === p.id || (cpfClean && c.cpf && c.cpf.replace(/\D/g, '') === cpfClean))
        .map(c => c.id)

      if (convitesIds.length > 0) {
        await supabase
          .from('rh_admissao_convites')
          .update({ email_destinatario: novoEmail || null, updated_at: new Date().toISOString() })
          .in('id', convitesIds)
      }

      setPessoas(prev => prev.map(item => item.id === p.id ? { ...item, email: novoEmail || null } : item))
      if (selected?.id === p.id) {
        setSelected(prev => prev ? { ...prev, email: novoEmail || null } : null)
      }

      toast('E-mail do colaborador atualizado com sucesso!', 'success')
      setEditEmailFuncionarioModal(prev => ({ ...prev, open: false }))
      await load()
    } catch (err: any) {
      toast('Erro ao salvar e-mail: ' + (err?.message || 'Falha na gravação'), 'error')
    } finally {
      setEditEmailFuncionarioModal(prev => ({ ...prev, salvando: false }))
    }
  }

  const getTelefoneFuncionario = useCallback((p: Funcionario) => {
    if (p.telefone && p.telefone.trim()) return p.telefone.trim()
    const cpfClean = (p.cpf || '').replace(/\D/g, '')
    const convite = todosConvites.find(c =>
      c.funcionario_id === p.id ||
      (cpfClean && c.cpf && c.cpf.replace(/\D/g, '') === cpfClean) ||
      (c.nome_destinatario && p.nome && c.nome_destinatario.trim().toLowerCase() === p.nome.trim().toLowerCase())
    )
    if (convite?.telefone_destinatario?.trim()) return convite.telefone_destinatario.trim()
    const colab = colaboradores.find(c =>
      (cpfClean && (c as any).cpf && String((c as any).cpf).replace(/\D/g, '') === cpfClean) ||
      (c.nome && p.nome && c.nome.trim().toLowerCase() === p.nome.trim().toLowerCase())
    )
    if ((colab as any)?.telefone?.trim()) return String((colab as any).telefone).trim()
    return ''
  }, [todosConvites, colaboradores])

  function abrirModalEditarTelefoneFuncionario(person: Funcionario) {
    const atual = getTelefoneFuncionario(person)
    setEditTelefoneFuncionarioModal({
      open: true,
      person,
      telefone: atual,
      salvando: false
    })
  }

  async function handleSalvarTelefoneFuncionario() {
    if (!editTelefoneFuncionarioModal.person) return
    const novoTel = editTelefoneFuncionarioModal.telefone.trim()
    setEditTelefoneFuncionarioModal(prev => ({ ...prev, salvando: true }))
    try {
      const p = editTelefoneFuncionarioModal.person
      const { error: funcErr } = await supabase
        .from('funcionarios')
        .update({ telefone: novoTel || null })
        .eq('id', p.id)

      if (funcErr) throw funcErr

      const cpfClean = (p.cpf || '').replace(/\D/g, '')
      const convitesIds = todosConvites
        .filter(c => c.funcionario_id === p.id || (cpfClean && c.cpf && c.cpf.replace(/\D/g, '') === cpfClean))
        .map(c => c.id)

      if (convitesIds.length > 0) {
        await supabase
          .from('rh_admissao_convites')
          .update({ telefone_destinatario: novoTel || null, updated_at: new Date().toISOString() })
          .in('id', convitesIds)
      }

      setPessoas(prev => prev.map(item => item.id === p.id ? { ...item, telefone: novoTel || null } : item))
      if (selected?.id === p.id) {
        setSelected(prev => prev ? { ...prev, telefone: novoTel || null } : null)
      }

      toast('Telefone/WhatsApp do colaborador atualizado com sucesso!', 'success')
      setEditTelefoneFuncionarioModal(prev => ({ ...prev, open: false }))
      await load()
    } catch (err: any) {
      toast('Erro ao salvar telefone: ' + (err?.message || 'Falha na gravação'), 'error')
    } finally {
      setEditTelefoneFuncionarioModal(prev => ({ ...prev, salvando: false }))
    }
  }

  async function handleDeslocarParaAptos(person: Funcionario) {
    if (!(await confirm(
      'Deslocar: Retornar para Aptos',
      `Deseja retornar o colaborador "${person.nome}" para a lista de Aptos p/ Registro? O registro atual em funcionários será desfeito e ele voltará para a fila de Aptos para conferência de dados e salário.`,
      { confirmLabel: 'Sim, Voltar para Aptos', confirmColor: C.amber }
    ))) return

    try {
      let targetConviteId: string | null = null

      // 1. Tenta localizar convite existente vinculado a este funcionário
      const { data: convByFunc } = await supabase
        .from('rh_admissao_convites')
        .select('*')
        .eq('funcionario_id', person.id)
        .maybeSingle()

      let conviteEncontrado = convByFunc

      if (!conviteEncontrado && person.cpf) {
        const cpfClean = person.cpf.replace(/\D/g, '')
        const { data: convByCpf } = await supabase
          .from('rh_admissao_convites')
          .select('*')
          .or(`cpf.eq.${person.cpf},cpf.eq.${cpfClean}`)
          .order('created_at', { ascending: false })
          .limit(1)
        if (convByCpf && convByCpf.length > 0) conviteEncontrado = convByCpf[0]
      }

      if (!conviteEncontrado && person.nome) {
        const { data: convByNome } = await supabase
          .from('rh_admissao_convites')
          .select('*')
          .ilike('nome_destinatario', person.nome.trim())
          .order('created_at', { ascending: false })
          .limit(1)
        if (convByNome && convByNome.length > 0) conviteEncontrado = convByNome[0]
      }

      const nowApto = new Date().toISOString()
      if (conviteEncontrado) {
        // Atualiza convite para apto
        await supabase
          .from('rh_admissao_convites')
          .update({
            status: 'apto',
            apto_em: conviteEncontrado.apto_em || nowApto,
            funcionario_id: null,
            aprovado_em: null,
            updated_at: nowApto
          })
          .eq('id', conviteEncontrado.id)
        targetConviteId = conviteEncontrado.id

        // Garante que o salário esteja registrado no convite se existir em dados_registro
        if (person.dados_registro?.salario) {
          const cleanSal = String(person.dados_registro.salario).replace(/^R\$\s*/i, '')
          const { data: existingSal } = await supabase
            .from('rh_admissao_documentos')
            .select('id')
            .eq('convite_id', conviteEncontrado.id)
            .eq('item_id', 'salario_registro')
            .maybeSingle()
          if (!existingSal) {
            await supabase.from('rh_admissao_documentos').insert({
              convite_id: conviteEncontrado.id,
              item_id: 'salario_registro',
              nome: `Salário Contratual: R$ ${cleanSal}`,
              storage_path: 'salario-registro-confidencial',
              mime_type: 'text/plain',
              tamanho_bytes: 10,
              status: 'aprovado',
              observacao_rh: cleanSal
            })
          }
        }
      } else {
        // Cria convite direto com status apto se não existia previamente
        const bytes = new Uint8Array(16)
        crypto.getRandomValues(bytes)
        const token = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('')
        const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))
        const tokenHash = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('')

        const { data: newConv, error: newConvErr } = await supabase
          .from('rh_admissao_convites')
          .insert({
            nome_destinatario: person.nome,
            cpf: person.cpf,
            matricula: person.matricula,
            cargo: person.cargo,
            obra: person.obra,
            email_destinatario: person.email || `${person.nome.toLowerCase().replace(/[^a-z0-9]/g, '.')}@sistema.com`,
            status: 'apto',
            apto_em: nowApto,
            token_code: token,
            token_hash: tokenHash,
            expires_at: new Date(Date.now() + 365 * 86400000).toISOString(),
            data_inicio_efetivo: person.data_admissao,
            inicio_efetivo: !!person.data_admissao
          })
          .select('id')
          .single()

        if (newConv && !newConvErr) {
          targetConviteId = newConv.id
          if (person.dados_registro?.salario) {
            const cleanSal = String(person.dados_registro.salario).replace(/^R\$\s*/i, '')
            await supabase.from('rh_admissao_documentos').insert({
              convite_id: newConv.id,
              item_id: 'salario_registro',
              nome: `Salário Contratual: R$ ${cleanSal}`,
              storage_path: 'salario-registro-confidencial',
              mime_type: 'text/plain',
              tamanho_bytes: 10,
              status: 'aprovado',
              observacao_rh: cleanSal
            })
          }
        }
      }

      // 2. Remove da tabela de funcionários
      await supabase.from('funcionario_documentos').delete().eq('funcionario_id', person.id)
      const { error: delErr } = await supabase.from('funcionarios').delete().eq('id', person.id)
      if (delErr) throw delErr

      // 3. Atualiza dados em tela e redireciona para Aptos
      await load()
      setActiveTab('aptos')
      setSelected(null)
      toast(`Colaborador "${person.nome}" deslocado para a fila de Aptos p/ Registro!`, 'success')
    } catch (err: unknown) {
      toast(err instanceof Error ? err.message : 'Falha ao deslocar colaborador para Aptos', 'error')
    }
  }

  async function handleDeslocarParaAdmissao(person: Funcionario) {
    if (!(await confirm(
      'Deslocar: Retornar para Admissão',
      `Deseja retornar o colaborador "${person.nome}" para a lista de Em Admissão? Ele voltará para a 1ª fase do fluxo para revisão de documentos.`,
      { confirmLabel: 'Sim, Voltar para Admissão', confirmColor: C.amber }
    ))) return

    try {
      const { data: convByFunc } = await supabase
        .from('rh_admissao_convites')
        .select('*')
        .eq('funcionario_id', person.id)
        .maybeSingle()

      let conviteEncontrado = convByFunc

      if (!conviteEncontrado && person.cpf) {
        const cpfClean = person.cpf.replace(/\D/g, '')
        const { data: convByCpf } = await supabase
          .from('rh_admissao_convites')
          .select('*')
          .or(`cpf.eq.${person.cpf},cpf.eq.${cpfClean}`)
          .order('created_at', { ascending: false })
          .limit(1)
        if (convByCpf && convByCpf.length > 0) conviteEncontrado = convByCpf[0]
      }

      if (conviteEncontrado) {
        await supabase
          .from('rh_admissao_convites')
          .update({
            status: 'aguardando_aprovacao',
            funcionario_id: null,
            aprovado_em: null,
            updated_at: new Date().toISOString()
          })
          .eq('id', conviteEncontrado.id)
      } else {
        const bytes = new Uint8Array(16)
        crypto.getRandomValues(bytes)
        const token = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('')
        const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))
        const tokenHash = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('')

        await supabase
          .from('rh_admissao_convites')
          .insert({
            nome_destinatario: person.nome,
            cpf: person.cpf,
            matricula: person.matricula,
            cargo: person.cargo,
            obra: person.obra,
            email_destinatario: person.email || `${person.nome.toLowerCase().replace(/[^a-z0-9]/g, '.')}@sistema.com`,
            status: 'aguardando_aprovacao',
            token_code: token,
            token_hash: tokenHash,
            expires_at: new Date(Date.now() + 365 * 86400000).toISOString(),
            data_inicio_efetivo: person.data_admissao,
            inicio_efetivo: !!person.data_admissao
          })
      }

      await supabase.from('funcionario_documentos').delete().eq('funcionario_id', person.id)
      const { error: delErr } = await supabase.from('funcionarios').delete().eq('id', person.id)
      if (delErr) throw delErr

      await load()
      setActiveTab('admissao')
      setSelected(null)
      toast(`Colaborador "${person.nome}" retornado para Em Admissão!`, 'success')
    } catch (err: unknown) {
      toast(err instanceof Error ? err.message : 'Falha ao deslocar colaborador para Admissão', 'error')
    }
  }

  async function uploadToArchiveFolder(order: number, files: FileList) {
    if (!selected || !files.length) return
    let uploaded = 0

    let etapa = details.etapas.find(item => item.modelo?.ordem === order)
    if (!etapa) {
      const modelo = modelos.find(m => m.ordem === order)
      if (modelo) {
        const { data: novaEtapa } = await supabase.from('funcionario_admissao_etapas').insert({
          funcionario_id: selected.id,
          modelo_id: modelo.id,
          status: 'Concluída'
        }).select('id, modelo_id').maybeSingle()
        if (novaEtapa) {
          etapa = { id: novaEtapa.id, funcionario_id: selected.id, modelo_id: modelo.id, status: 'Concluída', observacoes: null, iniciado_em: null, concluido_em: null, modelo } as any
        }
      }
    }

    const pastaTipos: Record<number, string> = {
      1: 'Identificação & Pessoal',
      2: 'Ficha Cadastral',
      3: 'Documentos Admissionais',
      4: 'Saúde & ASO'
    }

    for (const file of Array.from(files)) {
      if (file.size > 15 * 1024 * 1024) continue
      const safeName = file.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9._-]/g, '-').toLowerCase()
      const path = `${selected.id}/archive-${order}/${Date.now()}-${safeName}`
      const { error: uploadError } = await supabase.storage.from('rh-documentos').upload(path, file, { contentType: file.type || 'application/octet-stream' })
      if (!uploadError) {
        await supabase.from('funcionario_documentos').insert({
          funcionario_id: selected.id,
          etapa_id: etapa?.id || null,
          tipo: pastaTipos[order] || 'Documento Adicional',
          nome: file.name,
          arquivo_url: path,
          storage_path: path,
          tamanho_bytes: file.size,
          mime_type: file.type || 'application/octet-stream',
          status: 'Recebido'
        })
        uploaded++
      }
    }
    if (uploaded) {
      toast(`${uploaded} arquivo(s) anexado(s) à Pasta ${order}.`, 'success')
      await loadDetails(selected)
    }
  }

  const exportarExcel = () => {
    const listToExport = activeTab === 'admissao' ? convitesFiltrados : activeTab === 'aptos' ? aptosFiltrados : pessoasFiltradas
    const data = listToExport.map((item: any) => {
      const entradaAdmissao = item.created_at ? formatarDataHora(item.created_at) : ''
      const aptoEm = item.apto_em ? formatarDataHora(item.apto_em) : (getDataApto(item) ? formatarDataHora(getDataApto(item)) : '')
      const registradoEm = item.dados_registro?.registrado_em ? formatarDataHora(item.dados_registro.registrado_em, true) : (item.aprovado_em ? formatarDataHora(item.aprovado_em, true) : '')
      const inicioAtividades = item.data_admissao ? formatarDataHora(item.data_admissao, true) : (item.data_inicio_efetivo ? formatarDataHora(item.data_inicio_efetivo, true) : '')

      return {
        Nome: item.nome_destinatario || item.nome,
        CPF: item.cpf || '',
        Cargo: item.cargo || '',
        Obra: item.obra || '',
        Email: item.email_destinatario || item.email || '',
        Status: item.status || 'Ativo',
        'Data Entrada Admissão': entradaAdmissao,
        'Data Apto p/ Registro': aptoEm,
        'Data Registro / Efetivação': registradoEm,
        'Início das Atividades': inicioAtividades,
        'Salário': item.dados_registro?.salario || (item.documentos?.find((d: any) => d.item_id === 'salario_registro')?.observacao_rh ? `R$ ${item.documentos?.find((d: any) => d.item_id === 'salario_registro')?.observacao_rh}` : '')
      }
    })
    const ws = XLSX.utils.json_to_sheet(data)
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, 'RH')
    XLSX.writeFile(wb, `relatorio_rh_${activeTab}_${new Date().toISOString().slice(0, 10)}.xlsx`)
    toast('Relatório exportado com sucesso com datas discriminadas!', 'success')
  }

  return (
    <>
      <PageTitle
        modulo="Pessoas"
        titulo="Gestão de RH & Admissões"
        subtitle="Esteira de Admissão & Gestão em 5 fases: Admissão, Aptos p/ Registro, Registrados, Ativos e Inativos."
        action={
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <button
              onClick={exportarExcel}
              style={{ ...btnBase, background: C.bgPanel, color: C.ink, border: `1px solid ${C.border}` }}
            >
              <FileSpreadsheet size={14} color="#10B981" /> Exportar Excel
            </button>
            <motion.button
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
              onClick={() => setInviteOpen(true)}
              style={{
                ...btnBase,
                background: C.amber,
                color: '#0A0A0A',
                fontWeight: 900,
                boxShadow: '0 4px 12px rgba(245, 158, 11, 0.25)'
              }}
            >
              <ClipboardPlus size={15} strokeWidth={2.5} /> Novo Convite de Admissão
            </motion.button>
          </div>
        }
      />

      {/* TOP BAR DE KPIS EXECUTIVOS */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 14, marginBottom: 20 }}>
        <div style={{ background: C.bgPanel, border: `1px solid ${C.border}`, borderRadius: 6, padding: '14px 18px', display: 'flex', alignItems: 'center', gap: 14 }}>
          <div style={{ background: 'rgba(245, 158, 11, 0.12)', border: `1px solid ${C.amber}44`, padding: 10, borderRadius: 6 }}>
            <Users size={20} color={C.amber} />
          </div>
          <div>
            <span style={labelStyle}>Total Geral</span>
            <div style={{ fontSize: 20, fontWeight: 900, color: C.ink, lineHeight: 1.2 }}>{stats.totalPessoas}</div>
          </div>
        </div>

        <div style={{ background: C.bgPanel, border: `1px solid ${C.border}`, borderRadius: 6, padding: '14px 18px', display: 'flex', alignItems: 'center', gap: 14 }}>
          <div style={{ background: 'rgba(245, 158, 11, 0.12)', border: `1px solid ${C.amber}44`, padding: 10, borderRadius: 6 }}>
            <Clock size={20} color={C.amber} />
          </div>
          <div>
            <span style={labelStyle}>Em Admissão</span>
            <div style={{ fontSize: 20, fontWeight: 900, color: C.ink, lineHeight: 1.2 }}>{stats.emAdmissao}</div>
          </div>
        </div>

        <div style={{ background: C.bgPanel, border: `1px solid ${C.border}`, borderRadius: 6, padding: '14px 18px', display: 'flex', alignItems: 'center', gap: 14 }}>
          <div style={{ background: 'rgba(16, 185, 129, 0.1)', border: '1px solid rgba(16, 185, 129, 0.25)', padding: 10, borderRadius: 6 }}>
            <ShieldCheck size={20} color="#10B981" />
          </div>
          <div>
            <span style={labelStyle}>Aptos p/ Registro</span>
            <div style={{ fontSize: 20, fontWeight: 900, color: stats.aptosRegistro > 0 ? '#10B981' : C.inkSoft, lineHeight: 1.2 }}>{stats.aptosRegistro}</div>
          </div>
        </div>

        <div style={{ background: C.bgPanel, border: `1px solid ${C.border}`, borderRadius: 6, padding: '14px 18px', display: 'flex', alignItems: 'center', gap: 14 }}>
          <div style={{ background: 'rgba(245, 158, 11, 0.12)', border: `1px solid ${C.amber}44`, padding: 10, borderRadius: 6 }}>
            <Building size={20} color={C.amber} />
          </div>
          <div>
            <span style={labelStyle}>Registrados em Campo</span>
            <div style={{ fontSize: 20, fontWeight: 900, color: C.ink, lineHeight: 1.2 }}>{pessoas.length}</div>
          </div>
        </div>
      </div>

      {/* MODAL REACT: NOVO PRÉ-CADASTRO E CONVITE */}
      {inviteOpen && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 9999, background: 'rgba(0,0,0,0.75)', backdropFilter: 'blur(3px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div style={{ background: C.bgPanel, border: `1px solid ${C.border}`, borderRadius: 6, padding: 22, maxWidth: 640, width: '100%', maxHeight: '90vh', overflowY: 'auto', boxShadow: '0 10px 30px rgba(0,0,0,0.2)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, paddingBottom: 10, borderBottom: `1px solid ${C.border}` }}>
              <div>
                <h3 style={{ margin: 0, fontSize: 14, fontWeight: 900, color: C.ink, textTransform: 'uppercase' }}>
                  Novo Convite de Admissão Digital
                </h3>
                <p style={{ fontSize: 11, color: C.inkSoft, margin: '2px 0 0' }}>
                  Preencha os dados preliminares. O candidato receberá o link seguro para envio das 4 etapas.
                </p>
              </div>
              <button onClick={() => setInviteOpen(false)} style={{ border: 'none', background: 'none', color: C.inkSoft, cursor: 'pointer' }}>
                <X size={16} />
              </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
              <div>
                <span style={labelStyle}>Nome Completo do Candidato *</span>
                <input style={inputStyle} value={inviteForm.nome} onChange={e => setInviteForm({ ...inviteForm, nome: e.target.value })} placeholder="Ex: João da Silva" />
              </div>
              <div>
                <span style={labelStyle}>Cargo Pretendido *</span>
                <input style={inputStyle} value={inviteForm.cargo} onChange={e => setInviteForm({ ...inviteForm, cargo: e.target.value })} placeholder="Ex: Pedreiro, Encarregado" />
              </div>
              <div>
                <span style={labelStyle}>E-mail de Notificação</span>
                <input style={inputStyle} type="email" value={inviteForm.email} onChange={e => setInviteForm({ ...inviteForm, email: e.target.value })} placeholder="candidato@email.com" />
              </div>
              <div>
                <span style={labelStyle}>WhatsApp / Telefone</span>
                <input style={inputStyle} value={inviteForm.telefone} onChange={e => setInviteForm({ ...inviteForm, telefone: e.target.value })} placeholder="(11) 99999-9999" />
              </div>
              <div>
                <span style={labelStyle}>CPF</span>
                <input style={inputStyle} value={inviteForm.cpf} onChange={e => setInviteForm({ ...inviteForm, cpf: e.target.value })} placeholder="000.000.000-00" />
              </div>
              <div>
                <span style={labelStyle}>Matrícula (opcional)</span>
                <input style={inputStyle} value={inviteForm.matricula} onChange={e => setInviteForm({ ...inviteForm, matricula: e.target.value })} placeholder="Ex: MAT-001" />
              </div>
              <div>
                <span style={labelStyle}>Obra / Destino</span>
                <select
                  style={inputStyle}
                  value={inviteForm.obra}
                  onChange={e => setInviteForm({ ...inviteForm, obra: e.target.value })}
                >
                  <option value="">🏢 Selecione a Obra...</option>
                  {obrasCadastradas.map(o => (
                    <option key={o.id} value={o.nome}>
                      {o.nome}
                    </option>
                  ))}
                  <option value="__custom__">➕ Outra Obra (digitar manual)</option>
                </select>
                {inviteForm.obra === '__custom__' && (
                  <input
                    style={{ ...inputStyle, marginTop: 6 }}
                    placeholder="Digite o nome da obra..."
                    onChange={e => setInviteForm({ ...inviteForm, obra: e.target.value })}
                    autoFocus
                  />
                )}
              </div>
              <div>
                <span style={labelStyle}>Salário Contratual (R$)</span>
                <input
                  style={inputStyle}
                  placeholder="Ex: 2.500,00"
                  value={inviteForm.salario}
                  onChange={e => setInviteForm({ ...inviteForm, salario: e.target.value })}
                />
              </div>
              <div>
                <span style={labelStyle}>Validade do Link</span>
                <select style={inputStyle} value={inviteForm.validade} onChange={e => setInviteForm({ ...inviteForm, validade: e.target.value })}>
                  <option value="24">24 Horas (1 dia)</option>
                  <option value="48">48 Horas (2 dias)</option>
                  <option value="72">72 Horas (3 dias)</option>
                  <option value="168">7 Dias (1 semana)</option>
                </select>
              </div>
            </div>

            {/* Início Efetivo Antecipado */}
            <div style={{ marginTop: 14, padding: 12, borderRadius: 6, background: 'rgba(245, 158, 11, 0.08)', border: `1px dashed ${C.amber}66` }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                <Rocket size={14} color={C.amber} />
                <span style={{ fontSize: 11, fontWeight: 900, color: C.ink, textTransform: 'uppercase' }}>
                  Colaborador com Início Efetivo?
                </span>
              </div>
              <p style={{ fontSize: 10.5, color: C.inkSoft, margin: '0 0 10px' }}>
                Marque se o profissional já começará a trabalhar imediatamente no canteiro antes da formalização final.
              </p>
              <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 11, fontWeight: 700, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={inviteForm.inicio_efetivo}
                    onChange={e => setInviteForm({ ...inviteForm, inicio_efetivo: e.target.checked })}
                  />
                  Sim, marcar como início efetivo
                </label>
                {inviteForm.inicio_efetivo && (
                  <input
                    type="date"
                    style={{ ...inputStyle, width: 'auto', padding: '4px 8px' }}
                    value={inviteForm.data_inicio_efetivo}
                    onChange={e => setInviteForm({ ...inviteForm, data_inicio_efetivo: e.target.value })}
                  />
                )}
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 18, borderTop: `1px solid ${C.border}`, paddingTop: 14 }}>
              <button onClick={() => setInviteOpen(false)} style={{ ...btnBase, background: C.bgWhite, color: C.ink, border: `1px solid ${C.border}` }}>
                Cancelar
              </button>
              <button onClick={() => void createInvite()} disabled={inviteSaving} style={{ ...btnBase, background: C.amber, color: '#0A0A0A', fontWeight: 900 }}>
                {inviteSaving ? 'Gerando Link...' : 'Gerar Convite de Admissão'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MASTER-DETAIL ASSIMÉTRICO (5 COLS / 7 COLS) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Painel Mestre (Esquerda - 5 Cols) */}
        <div className="lg:col-span-5 flex flex-col gap-4">
          <Panel
            title={
              activeTab === 'admissao'
                ? `Admissões em Andamento (${convitesFiltrados.length})`
                : activeTab === 'aptos'
                ? `Aptos para Registro (${aptosFiltrados.length})`
                : activeTab === 'registrados'
                ? `Aguardando Ativação (${pessoasFiltradas.length})`
                : activeTab === 'ativos'
                ? `Funcionários Ativos (${pessoasFiltradas.length})`
                : `Funcionários Inativos (${pessoasFiltradas.length})`
            }
            action={
              <div style={{ display: 'flex', gap: 4 }}>
                {podeVerAbaAdmissao && (
                  <button
                    onClick={() => {
                      setActiveTab('admissao')
                      setSelectedIds(new Set())
                      if (!convites.some(c => c.id === selectedInvite?.id)) {
                        setSelectedInvite(convites[0] || null)
                      }
                    }}
                    style={{
                      background: activeTab === 'admissao' ? C.amber : C.bgWhite,
                      color: activeTab === 'admissao' ? '#0A0A0A' : C.inkSoft,
                      border: `1px solid ${activeTab === 'admissao' ? C.amber : C.border}`,
                      borderRadius: 3,
                      padding: '3px 8px',
                      fontSize: 9.5,
                      fontWeight: 800,
                      cursor: 'pointer',
                      textTransform: 'uppercase'
                    }}
                  >
                    1. Admissão ({convites.length})
                  </button>
                )}
                {podeVerAbaAptos && (
                  <button
                    onClick={() => {
                      setActiveTab('aptos')
                      setSelectedIds(new Set())
                      if (!convitesAptos.some(c => c.id === selectedInvite?.id)) {
                        setSelectedInvite(convitesAptos[0] || null)
                      }
                    }}
                    style={{
                      background: activeTab === 'aptos' ? '#10B981' : C.bgWhite,
                      color: activeTab === 'aptos' ? '#0A0A0A' : C.inkSoft,
                      border: `1px solid ${activeTab === 'aptos' ? '#10B981' : C.border}`,
                      borderRadius: 3,
                      padding: '3px 8px',
                      fontSize: 9.5,
                      fontWeight: 800,
                      cursor: 'pointer',
                      textTransform: 'uppercase'
                    }}
                  >
                    2. Aptos p/ Registro ({convitesAptos.length})
                  </button>
                )}
                {podeVerAbaRegistrados && (
                  <button
                    onClick={() => {
                      setActiveTab('registrados')
                      setSelectedIds(new Set())
                      if (pessoasRegistradas.length > 0 && (!selected || (selected.status || '').toLowerCase() !== 'registrado')) {
                        setSelected(pessoasRegistradas[0])
                        loadDetails(pessoasRegistradas[0])
                      }
                    }}
                    style={{
                      background: activeTab === 'registrados' ? '#3B82F6' : C.bgWhite,
                      color: activeTab === 'registrados' ? '#FFFFFF' : C.inkSoft,
                      border: `1px solid ${activeTab === 'registrados' ? '#3B82F6' : C.border}`,
                      borderRadius: 3,
                      padding: '3px 8px',
                      fontSize: 9.5,
                      fontWeight: 800,
                      cursor: 'pointer',
                      textTransform: 'uppercase'
                    }}
                  >
                    3. Registrados ({pessoasRegistradas.length})
                  </button>
                )}
                {podeVerAbaAtivos && (
                  <button
                    onClick={() => {
                      setActiveTab('ativos')
                      setSelectedIds(new Set())
                      if (pessoasAtivas.length > 0 && (!selected || (selected.status || '').toLowerCase() !== 'ativo')) {
                        setSelected(pessoasAtivas[0])
                        loadDetails(pessoasAtivas[0])
                      }
                    }}
                    style={{
                      background: activeTab === 'ativos' ? '#10B981' : C.bgWhite,
                      color: activeTab === 'ativos' ? '#0A0A0A' : C.inkSoft,
                      border: `1px solid ${activeTab === 'ativos' ? '#10B981' : C.border}`,
                      borderRadius: 3,
                      padding: '3px 8px',
                      fontSize: 9.5,
                      fontWeight: 800,
                      cursor: 'pointer',
                      textTransform: 'uppercase'
                    }}
                  >
                    4. Ativos ({pessoasAtivas.length})
                  </button>
                )}
                {podeVerAbaInativos && (
                  <button
                    onClick={() => {
                      setActiveTab('inativos')
                      setSelectedIds(new Set())
                      if (pessoasInativas.length > 0 && (!selected || (selected.status || '').toLowerCase() !== 'inativo')) {
                        setSelected(pessoasInativas[0])
                        loadDetails(pessoasInativas[0])
                      }
                    }}
                    style={{
                      background: activeTab === 'inativos' ? '#6B7280' : C.bgWhite,
                      color: activeTab === 'inativos' ? '#FFFFFF' : C.inkSoft,
                      border: `1px solid ${activeTab === 'inativos' ? '#6B7280' : C.border}`,
                      borderRadius: 3,
                      padding: '3px 8px',
                      fontSize: 9.5,
                      fontWeight: 800,
                      cursor: 'pointer',
                      textTransform: 'uppercase'
                    }}
                  >
                    5. Inativos ({pessoasInativas.length})
                  </button>
                )}
              </div>
            }
          >
            {/* Filtros e Busca */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 14 }}>
              <div style={{ position: 'relative' }}>
                <Search size={14} color={C.inkSoft} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)' }} />
                <input
                  style={{ ...inputStyle, paddingLeft: 32 }}
                  placeholder={
                    activeTab === 'admissao'
                      ? 'Buscar por candidato, CPF, cargo, obra...'
                      : activeTab === 'aptos'
                      ? 'Buscar aptos por nome, CPF, cargo, obra...'
                      : 'Buscar funcionário por nome, CPF, cargo, obra...'
                  }
                  value={activeTab === 'admissao' ? buscaConvite : activeTab === 'aptos' ? buscaAptos : buscaPessoas}
                  onChange={e => {
                    if (activeTab === 'admissao') setBuscaConvite(e.target.value)
                    else if (activeTab === 'aptos') setBuscaAptos(e.target.value)
                    else setBuscaPessoas(e.target.value)
                  }}
                />
                {(activeTab === 'admissao' ? buscaConvite : activeTab === 'aptos' ? buscaAptos : buscaPessoas) && (
                  <button
                    onClick={() => {
                      if (activeTab === 'admissao') setBuscaConvite('')
                      else if (activeTab === 'aptos') setBuscaAptos('')
                      else setBuscaPessoas('')
                    }}
                    style={{ position: 'absolute', right: 8, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', color: C.inkSoft, cursor: 'pointer' }}
                  >
                    <X size={12} />
                  </button>
                )}
              </div>

              {activeTab === 'admissao' && (
                <select
                  value={filtroStatusConvite}
                  onChange={e => setFiltroStatusConvite(e.target.value as any)}
                  style={inputStyle}
                >
                  <option value="todos">Todos os Status</option>
                  <option value="ativos">🟢 Em Preenchimento / Ativos</option>
                  <option value="aguardando">⏳ Aguardando Aprovação do RH</option>
                  <option value="efetivos">🚀 Com Início Efetivo</option>
                  <option value="devolvidos">⚠️ Com Devoluções / Correção</option>
                  <option value="expirados">⏰ Links Expirados</option>
                </select>
              )}
            </div>

            {/* Barra de Controle de Seleção e Ações em Lote */}
            <div style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
              marginBottom: 10,
              padding: '8px 12px',
              borderRadius: 6,
              background: isSomeSelected ? 'rgba(245, 158, 11, 0.08)' : C.bgPanel,
              border: `1px solid ${isSomeSelected ? 'rgba(245, 158, 11, 0.35)' : C.border}`,
              transition: 'all 0.2s ease'
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 11, fontWeight: 800, color: C.ink }}>
                  <input
                    type="checkbox"
                    checked={isAllSelected}
                    onChange={selectAll}
                    style={{ width: 15, height: 15, cursor: 'pointer', accentColor: C.amber }}
                  />
                  <span>
                    {isAllSelected ? 'Desmarcar todos' : `Selecionar todos (${listaAtualIds.length})`}
                  </span>
                </label>

                {isSomeSelected && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span style={{ fontSize: 10.5, fontWeight: 900, color: C.amber, background: 'rgba(245, 158, 11, 0.15)', padding: '2px 8px', borderRadius: 4, border: '1px solid rgba(245, 158, 11, 0.3)' }}>
                      ✓ {selectedIds.size} selecionado{selectedIds.size > 1 ? 's' : ''}
                    </span>
                    <button
                      type="button"
                      onClick={clearSelection}
                      style={{
                        background: 'none',
                        border: 'none',
                        color: C.inkSoft,
                        fontSize: 10,
                        cursor: 'pointer',
                        textDecoration: 'underline',
                        padding: 0
                      }}
                    >
                      Limpar
                    </button>
                  </div>
                )}
              </div>

              {/* Ações em Lote Ativas */}
              {isSomeSelected && (
                <div style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: 6,
                  alignItems: 'center',
                  paddingTop: 8,
                  borderTop: `1px solid rgba(245, 158, 11, 0.2)`
                }}>
                  {activeTab === 'admissao' && (
                    <>
                      <button
                        type="button"
                        onClick={() => void handleBatchDeclararAptos()}
                        disabled={batchProcessing}
                        style={{
                          ...btnBase,
                          padding: '5px 9px',
                          fontSize: 10,
                          fontWeight: 900,
                          background: '#10B981',
                          color: '#0A0A0A',
                          boxShadow: '0 2px 6px rgba(16, 185, 129, 0.2)'
                        }}
                      >
                        <CheckCircle2 size={12} /> Declarar Aptos ({selectedIds.size})
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleBatchRevogarConvites()}
                        disabled={batchProcessing}
                        style={{
                          ...btnBase,
                          padding: '5px 9px',
                          fontSize: 10,
                          fontWeight: 800,
                          background: 'rgba(245, 158, 11, 0.15)',
                          color: C.amber,
                          border: `1px solid rgba(245, 158, 11, 0.35)`
                        }}
                      >
                        <X size={12} /> Revogar ({selectedIds.size})
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleBatchDeleteConvites()}
                        disabled={batchProcessing}
                        style={{
                          ...btnBase,
                          padding: '5px 9px',
                          fontSize: 10,
                          fontWeight: 800,
                          background: 'rgba(239, 68, 68, 0.15)',
                          color: '#EF4444',
                          border: '1px solid rgba(239, 68, 68, 0.35)'
                        }}
                      >
                        <Trash2 size={12} /> Excluir ({selectedIds.size})
                      </button>
                    </>
                  )}

                  {activeTab === 'aptos' && (
                    <>
                      <button
                        type="button"
                        onClick={() => void handleBatchApprove()}
                        disabled={batchProcessing}
                        style={{
                          ...btnBase,
                          padding: '5px 9px',
                          fontSize: 10,
                          fontWeight: 900,
                          background: '#10B981',
                          color: '#0A0A0A',
                          boxShadow: '0 2px 6px rgba(16, 185, 129, 0.2)'
                        }}
                      >
                        <Rocket size={12} /> Concluir & Efetivar ({selectedIds.size})
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleBatchVoltarAdmissao()}
                        disabled={batchProcessing}
                        style={{
                          ...btnBase,
                          padding: '5px 9px',
                          fontSize: 10,
                          fontWeight: 800,
                          background: 'rgba(245, 158, 11, 0.15)',
                          color: C.amber,
                          border: `1px solid rgba(245, 158, 11, 0.35)`
                        }}
                      >
                        <RotateCcw size={12} /> Voltar p/ Admissão ({selectedIds.size})
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleBatchDeleteConvites()}
                        disabled={batchProcessing}
                        style={{
                          ...btnBase,
                          padding: '5px 9px',
                          fontSize: 10,
                          fontWeight: 800,
                          background: 'rgba(239, 68, 68, 0.15)',
                          color: '#EF4444',
                          border: '1px solid rgba(239, 68, 68, 0.35)'
                        }}
                      >
                        <Trash2 size={12} /> Excluir ({selectedIds.size})
                      </button>
                    </>
                  )}

                  {activeTab === 'registrados' && (
                    <>
                      <button
                        type="button"
                        onClick={() => void handleBatchAtivarFuncionarios()}
                        disabled={batchProcessing}
                        style={{
                          ...btnBase,
                          padding: '5px 9px',
                          fontSize: 10,
                          fontWeight: 900,
                          background: '#10B981',
                          color: '#0A0A0A',
                          boxShadow: '0 2px 6px rgba(16, 185, 129, 0.2)'
                        }}
                      >
                        <CheckCircle2 size={12} /> Ativar ({selectedIds.size})
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleBatchDeslocarAptos()}
                        disabled={batchProcessing}
                        style={{
                          ...btnBase,
                          padding: '5px 9px',
                          fontSize: 10,
                          fontWeight: 800,
                          background: 'rgba(245, 158, 11, 0.15)',
                          color: C.amber,
                          border: `1px solid rgba(245, 158, 11, 0.35)`
                        }}
                      >
                        <RotateCcw size={12} /> Voltar p/ Aptos ({selectedIds.size})
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleBatchDeleteFuncionarios()}
                        disabled={batchProcessing}
                        style={{
                          ...btnBase,
                          padding: '5px 9px',
                          fontSize: 10,
                          fontWeight: 800,
                          background: 'rgba(239, 68, 68, 0.15)',
                          color: '#EF4444',
                          border: '1px solid rgba(239, 68, 68, 0.35)'
                        }}
                      >
                        <Trash2 size={12} /> Excluir ({selectedIds.size})
                      </button>
                    </>
                  )}

                  {activeTab === 'ativos' && (
                    <>
                      <button
                        type="button"
                        onClick={() => void handleBatchDesligarFuncionarios()}
                        disabled={batchProcessing}
                        style={{
                          ...btnBase,
                          padding: '5px 9px',
                          fontSize: 10,
                          fontWeight: 900,
                          background: 'rgba(239, 68, 68, 0.15)',
                          border: '1px solid rgba(239, 68, 68, 0.4)',
                          color: '#EF4444'
                        }}
                      >
                        <UserMinus size={12} /> Desligar / Inativar ({selectedIds.size})
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleBatchDeleteFuncionarios()}
                        disabled={batchProcessing}
                        style={{
                          ...btnBase,
                          padding: '5px 9px',
                          fontSize: 10,
                          fontWeight: 800,
                          background: 'rgba(239, 68, 68, 0.15)',
                          color: '#EF4444',
                          border: '1px solid rgba(239, 68, 68, 0.35)'
                        }}
                      >
                        <Trash2 size={12} /> Excluir ({selectedIds.size})
                      </button>
                    </>
                  )}

                  {activeTab === 'inativos' && (
                    <>
                      <button
                        type="button"
                        onClick={() => void handleBatchReativarFuncionarios()}
                        disabled={batchProcessing}
                        style={{
                          ...btnBase,
                          padding: '5px 9px',
                          fontSize: 10,
                          fontWeight: 900,
                          background: '#10B981',
                          color: '#0A0A0A',
                          boxShadow: '0 2px 6px rgba(16, 185, 129, 0.2)'
                        }}
                      >
                        <RotateCcw size={12} /> Reativar ({selectedIds.size})
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleBatchDeleteFuncionarios()}
                        disabled={batchProcessing}
                        style={{
                          ...btnBase,
                          padding: '5px 9px',
                          fontSize: 10,
                          fontWeight: 800,
                          background: 'rgba(239, 68, 68, 0.15)',
                          color: '#EF4444',
                          border: '1px solid rgba(239, 68, 68, 0.35)'
                        }}
                      >
                        <Trash2 size={12} /> Excluir ({selectedIds.size})
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>

            {/* Listagem de Cards */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, maxHeight: 'calc(100vh - 280px)', minHeight: 480, overflowY: 'auto', paddingRight: 4 }}>
              {activeTab === 'admissao' ? (
                convitesFiltrados.map(invite => {
                  const active = selectedInvite?.id === invite.id
                  const isCardSelected = selectedIds.has(invite.id)
                  const expired = new Date(invite.expires_at).getTime() <= Date.now() && ['ativo', 'em_preenchimento'].includes(invite.status)
                  const label = invite.status === 'devolvido' ? 'Devolvido' : invite.status === 'revogado' ? 'Revogado' : expired ? 'Expirado' : invite.status === 'aguardando_aprovacao' ? 'Aguardando Aprovação' : invite.status === 'em_preenchimento' ? `Etapa ${invite.etapa_atual}/4` : 'Link Gerado'

                  return (
                    <motion.div
                      key={invite.id}
                      whileHover={{ x: 2, scale: 1.005 }}
                      transition={{ duration: 0.12 }}
                      onClick={() => setSelectedInvite(invite)}
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 7,
                        borderRadius: 6,
                        background: isCardSelected ? 'rgba(245, 158, 11, 0.12)' : active ? 'rgba(245, 158, 11, 0.08)' : C.bgCard,
                        border: `1px solid ${isCardSelected ? C.amber : active ? C.amber : C.border}`,
                        borderLeft: `4px solid ${isCardSelected ? C.amber : active ? C.amber : invite.status === 'aguardando_aprovacao' ? '#10B981' : invite.status === 'devolvido' || expired ? '#EF4444' : C.amber}`,
                        padding: '12px 14px',
                        cursor: 'pointer',
                        transition: 'all 0.15s ease',
                        boxShadow: isCardSelected ? '0 0 0 1px rgba(245, 158, 11, 0.3), 0 4px 16px rgba(0, 0, 0, 0.08)' : active ? '0 0 0 1px rgba(245, 158, 11, 0.2), 0 4px 16px rgba(0, 0, 0, 0.06)' : '0 1px 3px rgba(0, 0, 0, 0.03)'
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <input
                            type="checkbox"
                            title="Selecionar para ações em lote"
                            checked={isCardSelected}
                            onChange={(e) => toggleSelect(invite.id, e as any)}
                            onClick={(e) => e.stopPropagation()}
                            style={{
                              width: 15,
                              height: 15,
                              cursor: 'pointer',
                              accentColor: C.amber,
                              flexShrink: 0
                            }}
                          />
                          <strong style={{ fontSize: 13, fontWeight: 900, color: C.ink }}>
                            {invite.nome_destinatario}
                          </strong>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span style={{
                            fontSize: 9.5,
                            fontWeight: 900,
                            padding: '2px 7px',
                            borderRadius: 4,
                            background: invite.status === 'aguardando_aprovacao' ? 'rgba(16, 185, 129, 0.15)' : 'rgba(245, 158, 11, 0.15)',
                            color: invite.status === 'aguardando_aprovacao' ? '#10B981' : C.amber,
                            border: `1px solid ${invite.status === 'aguardando_aprovacao' ? 'rgba(16, 185, 129, 0.3)' : 'rgba(245, 158, 11, 0.3)'}`
                          }}>
                            {label}
                          </span>
                          <button
                            type="button"
                            title="Excluir Pré-Cadastro"
                            onClick={(e) => {
                              e.stopPropagation()
                              void handleDeleteInvite(invite)
                            }}
                            style={{
                              border: 'none',
                              background: 'transparent',
                              color: C.inkSoft,
                              cursor: 'pointer',
                              padding: 3,
                              borderRadius: 4,
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              transition: 'color 0.15s, background 0.15s'
                            }}
                            onMouseEnter={e => {
                              e.currentTarget.style.color = '#EF4444'
                              e.currentTarget.style.background = 'rgba(239, 68, 68, 0.12)'
                            }}
                            onMouseLeave={e => {
                              e.currentTarget.style.color = C.inkSoft
                              e.currentTarget.style.background = 'transparent'
                            }}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>

                      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6, fontSize: 10.5, color: C.inkSoft }}>
                        <span>Cargo: <strong style={{ color: C.ink }}>{invite.cargo || 'Não informado'}</strong></span>
                        {invite.obra && <span>· Obra: <strong style={{ color: C.ink }}>{invite.obra}</strong></span>}
                      </div>

                      {(() => {
                        const docPix = invite.documentos?.find(d => d.item_id === 'pix' || d.item_id?.includes('pix') || (d.nome || '').includes('PIX') || (d.nome || '').includes('Dados Bancários'))
                        const dadosBanco = parseDadosBancarios(docPix?.nome)
                        if (!dadosBanco.pix && !dadosBanco.banco) return null
                        return (
                          <div style={{
                            display: 'flex',
                            flexWrap: 'wrap',
                            alignItems: 'center',
                            gap: 5,
                            fontSize: 10,
                            color: '#059669',
                            background: 'rgba(16, 185, 129, 0.08)',
                            border: '1px solid rgba(16, 185, 129, 0.22)',
                            padding: '3px 8px',
                            borderRadius: 4,
                            marginTop: 1
                          }}>
                            {dadosBanco.pix && (
                              <span>
                                <strong>PIX:</strong> <span style={{ fontFamily: 'monospace', fontWeight: 700 }}>{dadosBanco.pix}</span>
                              </span>
                            )}
                            {dadosBanco.banco && (
                              <span>
                                {dadosBanco.pix ? '· ' : ''}<strong>Banco:</strong> {dadosBanco.banco}
                              </span>
                            )}
                            {dadosBanco.agenciaConta && (
                              <span>
                                · <strong>Ag/Cc:</strong> {dadosBanco.agenciaConta}
                              </span>
                            )}
                          </div>
                        )
                      })()}

                      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6, fontSize: 9.5, color: C.inkSoft, marginTop: 2 }}>
                        <span style={{ background: 'rgba(255, 255, 255, 0.04)', padding: '2px 6px', borderRadius: 3, border: `1px solid ${C.border}` }}>
                          📅 Entrada: <strong style={{ color: C.ink }}>{formatarDataHora(invite.created_at)}</strong>
                        </span>
                        {invite.data_inicio_efetivo && (
                          <span style={{ background: 'rgba(245, 158, 11, 0.1)', color: C.amber, padding: '2px 6px', borderRadius: 3, border: '1px solid rgba(245, 158, 11, 0.25)', fontWeight: 700 }}>
                            🚀 Previsão Início: {formatarDataHora(invite.data_inicio_efetivo, true)}
                          </span>
                        )}
                      </div>

                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 9.5, color: C.inkSoft, marginTop: 2 }}>
                        <span>👤 Por: {resolveNomeCriador(invite.criado_por, colaboradores)}</span>
                        {invite.inicio_efetivo && (
                          <span style={{ color: C.amber, fontWeight: 800 }}>
                            🚀 Início Efetivo
                          </span>
                        )}
                      </div>
                    </motion.div>
                  )
                })
              ) : activeTab === 'aptos' ? (
                aptosFiltrados.map(invite => {
                  const active = selectedInvite?.id === invite.id
                  const isCardSelected = selectedIds.has(invite.id)
                  const docSal = invite.documentos?.find(d => d.item_id === 'salario_registro')
                  const docRes = invite.documentos?.find(d => d.item_id === 'ficha_resumo')
                  return (
                    <motion.div
                      key={invite.id}
                      whileHover={{ x: 2, scale: 1.005 }}
                      transition={{ duration: 0.12 }}
                      onClick={() => setSelectedInvite(invite)}
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 7,
                        borderRadius: 6,
                        background: isCardSelected ? 'rgba(16, 185, 129, 0.12)' : active ? 'rgba(16, 185, 129, 0.08)' : C.bgCard,
                        border: `1px solid ${isCardSelected ? '#10B981' : active ? '#10B981' : C.border}`,
                        borderLeft: `4px solid #10B981`,
                        padding: '12px 14px',
                        cursor: 'pointer',
                        transition: 'all 0.15s ease',
                        boxShadow: isCardSelected ? '0 0 0 1px rgba(16, 185, 129, 0.3), 0 4px 16px rgba(0, 0, 0, 0.08)' : active ? '0 0 0 1px rgba(16, 185, 129, 0.2), 0 4px 16px rgba(0, 0, 0, 0.06)' : '0 1px 3px rgba(0, 0, 0, 0.03)'
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <input
                            type="checkbox"
                            title="Selecionar para ações em lote"
                            checked={isCardSelected}
                            onChange={(e) => toggleSelect(invite.id, e as any)}
                            onClick={(e) => e.stopPropagation()}
                            style={{
                              width: 15,
                              height: 15,
                              cursor: 'pointer',
                              accentColor: '#10B981',
                              flexShrink: 0
                            }}
                          />
                          <strong style={{ fontSize: 13, fontWeight: 900, color: C.ink }}>
                            {invite.nome_destinatario}
                          </strong>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span style={{
                            fontSize: 9.5,
                            fontWeight: 900,
                            padding: '2px 7px',
                            borderRadius: 4,
                            background: 'rgba(16, 185, 129, 0.15)',
                            color: '#10B981',
                            border: '1px solid rgba(16, 185, 129, 0.3)'
                          }}>
                            ✓ APTO P/ REGISTRO
                          </span>
                          <button
                            type="button"
                            title="Excluir Pré-Cadastro"
                            onClick={(e) => {
                              e.stopPropagation()
                              void handleDeleteInvite(invite)
                            }}
                            style={{
                              border: 'none',
                              background: 'transparent',
                              color: C.inkSoft,
                              cursor: 'pointer',
                              padding: 3,
                              borderRadius: 4,
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              transition: 'color 0.15s, background 0.15s'
                            }}
                            onMouseEnter={e => {
                              e.currentTarget.style.color = '#EF4444'
                              e.currentTarget.style.background = 'rgba(239, 68, 68, 0.12)'
                            }}
                            onMouseLeave={e => {
                              e.currentTarget.style.color = C.inkSoft
                              e.currentTarget.style.background = 'transparent'
                            }}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>

                      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6, fontSize: 10.5, color: C.inkSoft }}>
                        <span>Cargo: <strong style={{ color: C.ink }}>{invite.cargo || 'Não informado'}</strong></span>
                        {invite.obra && <span>· Obra: <strong style={{ color: C.ink }}>{invite.obra}</strong></span>}
                        <span>· CPF: <strong style={{ color: C.ink }}>{invite.cpf || 'Não informado'}</strong></span>
                      </div>

                      {/* Salário & Ficha Resumo Info Pill */}
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center', fontSize: 10, marginTop: 1 }}>
                        {podeVerSalario ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation()
                              setSelectedInvite(invite)
                              setSalarioTrigger(Date.now())
                            }}
                            title="Clique para definir ou alterar o salário contratual deste candidato"
                            style={{
                              background: docSal ? 'rgba(16, 185, 129, 0.12)' : 'rgba(245, 158, 11, 0.15)',
                              color: docSal ? '#10B981' : C.amber,
                              border: `1px solid ${docSal ? 'rgba(16, 185, 129, 0.35)' : 'rgba(245, 158, 11, 0.35)'}`,
                              padding: '2px 8px',
                              borderRadius: 4,
                              fontSize: 10,
                              fontWeight: 800,
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4,
                              transition: 'all 0.15s ease'
                            }}
                            onMouseEnter={e => {
                              e.currentTarget.style.filter = 'brightness(1.15)'
                              e.currentTarget.style.transform = 'translateY(-1px)'
                            }}
                            onMouseLeave={e => {
                              e.currentTarget.style.filter = 'none'
                              e.currentTarget.style.transform = 'none'
                            }}
                          >
                            💰 {docSal ? (docSal.observacao_rh ? `Salário: R$ ${docSal.observacao_rh}` : docSal.nome) : 'Salário pendente'}
                            <Edit3 size={10} style={{ opacity: 0.8 }} />
                          </button>
                        ) : (
                          <span style={{
                            background: C.bgPanel,
                            color: C.inkSoft,
                            border: `1px solid ${C.border}`,
                            padding: '2px 6px',
                            borderRadius: 3,
                            fontWeight: 700,
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 4
                          }}>
                            <Lock size={10} /> Salário Restrito
                          </span>
                        )}

                        {docRes && (
                          <span style={{
                            background: 'rgba(16, 185, 129, 0.08)',
                            color: '#059669',
                            border: '1px solid rgba(16, 185, 129, 0.2)',
                            padding: '2px 6px',
                            borderRadius: 3,
                            fontWeight: 700
                          }}>
                            📄 Ficha Resumo OK
                          </span>
                        )}
                      </div>

                      {/* PIX / Dados Bancários se houver */}
                      {(() => {
                        const docPix = invite.documentos?.find(d => d.item_id === 'pix' || d.item_id?.includes('pix') || (d.nome || '').includes('PIX') || (d.nome || '').includes('Dados Bancários'))
                        const dadosBanco = parseDadosBancarios(docPix?.nome)
                        if (!dadosBanco.pix && !dadosBanco.banco) return null
                        return (
                          <div style={{
                            display: 'flex',
                            flexWrap: 'wrap',
                            alignItems: 'center',
                            gap: 5,
                            fontSize: 10,
                            color: '#059669',
                            background: 'rgba(16, 185, 129, 0.08)',
                            border: '1px solid rgba(16, 185, 129, 0.22)',
                            padding: '3px 8px',
                            borderRadius: 4,
                            marginTop: 1
                          }}>
                            {dadosBanco.pix && (
                              <span>
                                <strong>PIX:</strong> <span style={{ fontFamily: 'monospace', fontWeight: 700 }}>{dadosBanco.pix}</span>
                              </span>
                            )}
                            {dadosBanco.banco && (
                              <span>
                                {dadosBanco.pix ? '· ' : ''}<strong>Banco:</strong> {dadosBanco.banco}
                              </span>
                            )}
                          </div>
                        )
                      })()}

                      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6, fontSize: 9.5, color: C.inkSoft, marginTop: 2 }}>
                        <span style={{ background: 'rgba(255, 255, 255, 0.04)', padding: '2px 6px', borderRadius: 3, border: `1px solid ${C.border}` }}>
                          📅 Entrada: <strong style={{ color: C.ink }}>{formatarDataHora(invite.created_at, true)}</strong>
                        </span>
                        <span style={{ background: 'rgba(16, 185, 129, 0.12)', color: '#10B981', padding: '2px 6px', borderRadius: 3, border: '1px solid rgba(16, 185, 129, 0.3)', fontWeight: 800 }}>
                          🎯 Apto em: {formatarDataHora(getDataApto(invite))}
                        </span>
                        {invite.data_inicio_efetivo && (
                          <span style={{ background: 'rgba(245, 158, 11, 0.1)', color: C.amber, padding: '2px 6px', borderRadius: 3, border: '1px solid rgba(245, 158, 11, 0.25)', fontWeight: 700 }}>
                            🚀 Previsão Início: {formatarDataHora(invite.data_inicio_efetivo, true)}
                          </span>
                        )}
                      </div>

                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 9.5, color: C.inkSoft, marginTop: 2 }}>
                        <span>👤 Por: {resolveNomeCriador(invite.criado_por, colaboradores)}</span>
                        {invite.inicio_efetivo && (
                          <span style={{ color: C.amber, fontWeight: 800 }}>
                            🚀 Início Efetivo
                          </span>
                        )}
                      </div>
                    </motion.div>
                  )
                })
              ) : (
                pessoasFiltradas.map(person => {
                  const active = selected?.id === person.id
                  const isCardSelected = selectedIds.has(person.id)
                  return (
                    <motion.div
                      key={person.id}
                      whileHover={{ x: 2, scale: 1.005 }}
                      transition={{ duration: 0.12 }}
                      onClick={() => loadDetails(person)}
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 7,
                        borderRadius: 6,
                        background: isCardSelected ? 'rgba(245, 158, 11, 0.12)' : active ? 'rgba(245, 158, 11, 0.08)' : C.bgCard,
                        border: `1px solid ${isCardSelected ? C.amber : active ? C.amber : C.border}`,
                        borderLeft: `4px solid ${isCardSelected ? C.amber : active ? C.amber : '#10B981'}`,
                        padding: '12px 14px',
                        cursor: 'pointer',
                        transition: 'all 0.15s ease',
                        boxShadow: isCardSelected ? '0 0 0 1px rgba(245, 158, 11, 0.3), 0 4px 16px rgba(0, 0, 0, 0.08)' : active ? '0 0 0 1px rgba(245, 158, 11, 0.2), 0 4px 16px rgba(0, 0, 0, 0.06)' : 'none'
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 2 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <input
                            type="checkbox"
                            title="Selecionar para ações em lote"
                            checked={isCardSelected}
                            onChange={(e) => toggleSelect(person.id, e as any)}
                            onClick={(e) => e.stopPropagation()}
                            style={{
                              width: 15,
                              height: 15,
                              cursor: 'pointer',
                              accentColor: C.amber,
                              flexShrink: 0
                            }}
                          />
                          <strong style={{ fontSize: 13, fontWeight: 900, color: C.ink }}>{person.nome}</strong>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          {(() => {
                            const isReg = (person.status || '').toLowerCase() === 'registrado'
                            const isAtv = (person.status || '').toLowerCase() === 'ativo'
                            return (
                              <>
                                <span style={{
                                  fontSize: 9,
                                  fontWeight: 900,
                                  color: isAtv ? '#10B981' : isReg ? '#3B82F6' : '#EF4444',
                                  background: isAtv ? 'rgba(16, 185, 129, 0.1)' : isReg ? 'rgba(59, 130, 246, 0.1)' : 'rgba(239, 68, 68, 0.1)',
                                  padding: '2px 6px',
                                  borderRadius: 3,
                                  border: `1px solid ${isAtv ? 'rgba(16, 185, 129, 0.25)' : isReg ? 'rgba(59, 130, 246, 0.25)' : 'rgba(239, 68, 68, 0.25)'}`
                                }}>
                                  {isAtv ? '✓ ATIVO' : isReg ? '📋 REGISTRADO' : '🔴 INATIVO'}
                                </span>

                                {isReg && (
                                  <button
                                    type="button"
                                    title="Ativar funcionário no ponto e na obra"
                                    onClick={(e) => {
                                      e.stopPropagation()
                                      void handleAtivarFuncionario(person)
                                    }}
                                    style={{
                                      background: 'rgba(16, 185, 129, 0.15)',
                                      border: '1px solid rgba(16, 185, 129, 0.35)',
                                      color: '#10B981',
                                      fontSize: 9.5,
                                      fontWeight: 800,
                                      cursor: 'pointer',
                                      padding: '2px 6px',
                                      borderRadius: 4,
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: 3
                                    }}
                                  >
                                    <Check size={10} /> Ativar
                                  </button>
                                )}

                                {isAtv && (
                                  <button
                                    type="button"
                                    title="Desligar / Inativar colaborador"
                                    onClick={(e) => {
                                      e.stopPropagation()
                                      setModalDesligamento({
                                        open: true,
                                        person,
                                        dataDemissao: new Date().toISOString().split('T')[0],
                                        motivo: 'Demissão sem justa causa',
                                        observacoes: '',
                                        arquivos: [],
                                        salvando: false
                                      })
                                    }}
                                    style={{
                                      background: 'rgba(239, 68, 68, 0.12)',
                                      border: '1px solid rgba(239, 68, 68, 0.3)',
                                      color: '#EF4444',
                                      fontSize: 9.5,
                                      fontWeight: 800,
                                      cursor: 'pointer',
                                      padding: '2px 6px',
                                      borderRadius: 4,
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: 3
                                    }}
                                  >
                                    <UserMinus size={10} /> Desligar
                                  </button>
                                )}

                                {!isReg && !isAtv && (
                                  <button
                                    type="button"
                                    title="Anexar documentos de rescisão"
                                    onClick={(e) => {
                                      e.stopPropagation()
                                      setModalRescisaoDocs({
                                        open: true,
                                        person,
                                        tipoDoc: 'Termo de Rescisão (TRCT)',
                                        arquivos: [],
                                        salvando: false
                                      })
                                    }}
                                    style={{
                                      background: 'rgba(245, 158, 11, 0.12)',
                                      border: '1px solid rgba(245, 158, 11, 0.3)',
                                      color: C.amber,
                                      fontSize: 9.5,
                                      fontWeight: 800,
                                      cursor: 'pointer',
                                      padding: '2px 6px',
                                      borderRadius: 4,
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: 3
                                    }}
                                  >
                                    <FileText size={10} /> + Rescisão
                                  </button>
                                )}
                              </>
                            )
                          })()}
                          <button
                            type="button"
                            title="Deslocar de volta para Aptos p/ Registro"
                            onClick={(e) => {
                              e.stopPropagation()
                              void handleDeslocarParaAptos(person)
                            }}
                            style={{
                              border: 'none',
                              background: 'transparent',
                              color: C.inkSoft,
                              cursor: 'pointer',
                              padding: 3,
                              borderRadius: 4,
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              transition: 'color 0.15s, background 0.15s'
                            }}
                            onMouseEnter={e => {
                              e.currentTarget.style.color = C.amber
                              e.currentTarget.style.background = 'rgba(245, 158, 11, 0.12)'
                            }}
                            onMouseLeave={e => {
                              e.currentTarget.style.color = C.inkSoft
                              e.currentTarget.style.background = 'transparent'
                            }}
                          >
                            <RotateCcw size={13} />
                          </button>
                          <button
                            type="button"
                            title="Excluir Colaborador"
                            onClick={(e) => {
                              e.stopPropagation()
                              void handleDeleteFuncionario(person)
                            }}
                            style={{
                              border: 'none',
                              background: 'transparent',
                              color: C.inkSoft,
                              cursor: 'pointer',
                              padding: 3,
                              borderRadius: 4,
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              transition: 'color 0.15s, background 0.15s'
                            }}
                            onMouseEnter={e => {
                              e.currentTarget.style.color = '#EF4444'
                              e.currentTarget.style.background = 'rgba(239, 68, 68, 0.12)'
                            }}
                            onMouseLeave={e => {
                              e.currentTarget.style.color = C.inkSoft
                              e.currentTarget.style.background = 'transparent'
                            }}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                      <div style={{ fontSize: 10.5, color: C.inkSoft, display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center', marginTop: 4 }}>
                        <span style={{ fontWeight: 600 }}>{person.cargo || 'Cargo não informado'}</span>
                        {person.obra ? (
                          <span
                            onClick={(e) => {
                              e.stopPropagation()
                              abrirModalEditarObra(person)
                            }}
                            title="Clique para alterar a obra do colaborador"
                            style={{ display: 'inline-flex', alignItems: 'center', gap: 4, background: 'rgba(245, 158, 11, 0.12)', color: C.amber, border: `1px solid rgba(245, 158, 11, 0.25)`, padding: '1px 6px', borderRadius: 3, fontWeight: 800, fontSize: 10, cursor: 'pointer' }}
                          >
                            <Building2 size={10} /> {person.obra} <Edit3 size={9} style={{ opacity: 0.7 }} />
                          </span>
                        ) : (
                          <span
                            onClick={(e) => {
                              e.stopPropagation()
                              abrirModalEditarObra(person)
                            }}
                            title="Clique para vincular a uma obra"
                            style={{ display: 'inline-flex', alignItems: 'center', gap: 4, background: C.bgWhite, color: C.inkSoft, border: `1px solid ${C.border}`, padding: '1px 6px', borderRadius: 3, fontSize: 10, cursor: 'pointer' }}
                          >
                            Geral / Sede <Edit3 size={9} style={{ opacity: 0.7 }} />
                          </span>
                        )}
                        <span>· CPF: {person.cpf || 'Não informado'}</span>
                        {(() => {
                          const emailResolved = getEmailFuncionario(person)
                          return (
                            <span
                              onClick={(e) => {
                                e.stopPropagation()
                                abrirModalEditarEmailFuncionario(person)
                              }}
                              title="Clique para cadastrar ou alterar o e-mail"
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 4,
                                background: emailResolved ? 'rgba(255, 255, 255, 0.05)' : 'rgba(245, 158, 11, 0.1)',
                                color: emailResolved ? C.ink : C.amber,
                                border: `1px solid ${emailResolved ? C.border : 'rgba(245, 158, 11, 0.3)'}`,
                                padding: '1px 6px',
                                borderRadius: 3,
                                fontSize: 10,
                                cursor: 'pointer'
                              }}
                            >
                              <Mail size={10} color={C.amber} />
                              <span>{emailResolved || 'Sem e-mail'}</span>
                              <Edit3 size={8} style={{ opacity: 0.7 }} />
                            </span>
                          )
                        })()}
                        {(() => {
                          const telResolved = getTelefoneFuncionario(person)
                          return (
                            <span
                              onClick={(e) => {
                                e.stopPropagation()
                                abrirModalEditarTelefoneFuncionario(person)
                              }}
                              title="Clique para cadastrar ou alterar o telefone/WhatsApp"
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 4,
                                background: telResolved ? 'rgba(255, 255, 255, 0.05)' : 'rgba(245, 158, 11, 0.1)',
                                color: telResolved ? C.ink : C.amber,
                                border: `1px solid ${telResolved ? C.border : 'rgba(245, 158, 11, 0.3)'}`,
                                padding: '1px 6px',
                                borderRadius: 3,
                                fontSize: 10,
                                cursor: 'pointer'
                              }}
                            >
                              <Phone size={10} color={C.amber} />
                              <span>{telResolved || 'Sem telefone'}</span>
                              <Edit3 size={8} style={{ opacity: 0.7 }} />
                            </span>
                          )
                        })()}
                        {podeVerSalario && (
                          <span
                            onClick={(e) => {
                              e.stopPropagation()
                              abrirModalEditarSalarioFuncionario(person)
                            }}
                            title="Clique para definir ou alterar o salário contratual"
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4,
                              background: person.dados_registro?.salario ? 'rgba(16, 185, 129, 0.12)' : 'rgba(245, 158, 11, 0.15)',
                              color: person.dados_registro?.salario ? '#10B981' : C.amber,
                              border: `1px solid ${person.dados_registro?.salario ? 'rgba(16, 185, 129, 0.35)' : 'rgba(245, 158, 11, 0.35)'}`,
                              padding: '1px 6px',
                              borderRadius: 3,
                              fontWeight: 800,
                              fontSize: 10,
                              cursor: 'pointer'
                            }}
                          >
                            <DollarSign size={10} />
                            {person.dados_registro?.salario
                              ? (String(person.dados_registro.salario).startsWith('R$') ? person.dados_registro.salario : `R$ ${person.dados_registro.salario}`)
                              : 'Definir Salário'}
                            <Edit3 size={9} style={{ opacity: 0.7 }} />
                          </span>
                        )}
                      </div>

                      {(() => {
                        const cpfClean = (person.cpf || '').replace(/\D/g, '')
                        const dadosBanco = dadosBancariosMap[person.id] || (cpfClean ? dadosBancariosMap[cpfClean] : null) || dadosBancariosMap[person.nome.toLowerCase().trim()]
                        if (!dadosBanco || (!dadosBanco.pix && !dadosBanco.banco)) return null
                        return (
                          <div style={{
                            display: 'flex',
                            flexWrap: 'wrap',
                            alignItems: 'center',
                            gap: 5,
                            fontSize: 10,
                            color: '#059669',
                            background: 'rgba(16, 185, 129, 0.08)',
                            border: '1px solid rgba(16, 185, 129, 0.22)',
                            padding: '3px 8px',
                            borderRadius: 4,
                            marginTop: 1
                          }}>
                            {dadosBanco.pix && (
                              <span>
                                <strong>PIX:</strong> <span style={{ fontFamily: 'monospace', fontWeight: 700 }}>{dadosBanco.pix}</span>
                              </span>
                            )}
                            {dadosBanco.banco && (
                              <span>
                                {dadosBanco.pix ? '· ' : ''}<strong>Banco:</strong> {dadosBanco.banco}
                              </span>
                            )}
                            {dadosBanco.agenciaConta && (
                              <span>
                                · <strong>Ag/Cc:</strong> {dadosBanco.agenciaConta}
                              </span>
                            )}
                          </div>
                        )
                      })()}

                      {/* Datas do Colaborador Ativo */}
                      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6, fontSize: 9.5, color: C.inkSoft, marginTop: 2 }}>
                        {person.data_admissao && (
                          <span style={{ background: 'rgba(16, 185, 129, 0.1)', color: '#10B981', padding: '2px 6px', borderRadius: 3, border: '1px solid rgba(16, 185, 129, 0.25)', fontWeight: 700 }}>
                            🚀 Início das Atividades: {formatarDataHora(person.data_admissao, true)}
                          </span>
                        )}
                        {person.dados_registro?.registrado_em && (
                          <span style={{ background: 'rgba(255, 255, 255, 0.04)', padding: '2px 6px', borderRadius: 3, border: `1px solid ${C.border}` }}>
                            💼 Registrado em: <strong style={{ color: C.ink }}>{formatarDataHora(person.dados_registro.registrado_em, true)}</strong>
                          </span>
                        )}
                      </div>
                    </motion.div>
                  )
                })
              )}

              {((activeTab === 'admissao' && convitesFiltrados.length === 0) || (activeTab === 'aptos' && aptosFiltrados.length === 0) || ((activeTab === 'registrados' || activeTab === 'ativos' || activeTab === 'inativos') && pessoasFiltradas.length === 0)) && (
                <div style={{ padding: '40px 15px', textAlign: 'center', color: C.inkSoft, fontSize: 12, background: C.bgCard, border: `1px dashed ${C.border}`, borderRadius: 6 }}>
                  Nenhum registro encontrado com os filtros selecionados.
                </div>
              )}
            </div>
          </Panel>
        </div>

        {/* Painel Detalhe Executivo (Direita - 7 Cols) */}
        <div className="lg:col-span-7">
          {(activeTab === 'admissao' || activeTab === 'aptos') ? (
            selectedInvite ? (
              <Panel title={activeTab === 'aptos' ? `Apto p/ Registro: ${selectedInvite.nome_destinatario}` : `Ficha de Admissão: ${selectedInvite.nome_destinatario}`}>
                <CadastroTable
                  invite={selectedInvite}
                  modelos={modelos}
                  onOpen={openCadastroDocument}
                  onReview={(doc, st) => void reviewCadastroDocument(selectedInvite, doc, st)}
                  onReviewMultiple={(docs, st) => void reviewMultipleDocuments(selectedInvite, docs, st)}
                  onApprove={() => void approveInvite(selectedInvite)}
                  onDeclararApto={() => void declararApto(selectedInvite)}
                  onVoltarAdmissao={() => void voltarParaAdmissao(selectedInvite)}
                  onRevoke={() => void handleRevokeInvite(selectedInvite)}
                  onRegenerate={() => void handleRegenerateInvite(selectedInvite)}
                  onCopy={() => {
                    navigator.clipboard.writeText(`${window.location.origin}/admissao/${selectedInvite.token_code}`)
                    toast('Link copiado com sucesso!', 'success')
                  }}
                  onDelete={() => void handleDeleteInvite(selectedInvite)}
                  onRefresh={() => load()}
                  colaboradorAtivo={colaboradorAtivo}
                  colaboradores={colaboradores}
                  podeVerSalario={podeVerSalario}
                  defaultFolder={activeTab === 'aptos' ? 5 : 1}
                  openSalarioTrigger={salarioTrigger}
                />
              </Panel>
            ) : (
              <div style={{ background: C.bgPanel, border: `1px dashed ${C.border}`, borderRadius: 6, padding: '80px 20px', textAlign: 'center', color: C.inkSoft }}>
                <Users size={32} color={C.inkSoft} style={{ margin: '0 auto 12px', opacity: 0.5 }} />
                <h4 style={{ margin: '0 0 6px', fontSize: 14, fontWeight: 900, color: C.ink }}>Nenhum candidato selecionado</h4>
                <p style={{ margin: 0, fontSize: 11 }}>
                  {activeTab === 'aptos'
                    ? 'Selecione um candidato apto na lista à esquerda para conferir a Etapa 5, salário e concluir o registro.'
                    : 'Selecione um candidato na lista à esquerda para conferir e aprovar os documentos.'}
                </p>
              </div>
            )
          ) : (
            selected ? (
              <Panel title={`Ficha do Colaborador: ${selected.nome}`}>
                <ArchivePanel
                  person={selected}
                  details={details}
                  convite={details.convite || getConviteFuncionario(selected)}
                  colaboradores={colaboradores}
                  email={getEmailFuncionario(selected)}
                  onEditEmail={() => abrirModalEditarEmailFuncionario(selected)}
                  telefone={getTelefoneFuncionario(selected)}
                  onEditTelefone={() => abrirModalEditarTelefoneFuncionario(selected)}
                  dadosBanco={(() => {
                    const cpfClean = (selected.cpf || '').replace(/\D/g, '')
                    return dadosBancariosMap[selected.id] || (cpfClean ? dadosBancariosMap[cpfClean] : null) || dadosBancariosMap[selected.nome.toLowerCase().trim()] || null
                  })()}
                  onDelete={() => void handleDeleteFuncionario(selected)}
                  onVoltarAptos={() => void handleDeslocarParaAptos(selected)}
                  onVoltarAdmissao={() => void handleDeslocarParaAdmissao(selected)}
                  onOpen={openCadastroDocument}
                  onUpload={uploadToArchiveFolder}
                  onEditObra={() => abrirModalEditarObra(selected)}
                  podeVerSalario={podeVerSalario}
                  onEditSalario={() => abrirModalEditarSalarioFuncionario(selected)}
                  onAtivar={() => void handleAtivarFuncionario(selected)}
                  onDesligar={() => setModalDesligamento({
                    open: true,
                    person: selected,
                    dataDemissao: new Date().toISOString().split('T')[0],
                    motivo: 'Demissão sem justa causa',
                    observacoes: '',
                    arquivos: [],
                    salvando: false
                  })}
                  onReativar={() => void handleReativarFuncionario(selected)}
                  onAnexarRescisao={() => setModalRescisaoDocs({
                    open: true,
                    person: selected,
                    tipoDoc: 'Termo de Rescisão (TRCT)',
                    arquivos: [],
                    salvando: false
                  })}
                />
              </Panel>
            ) : (
              <div style={{ background: C.bgPanel, border: `1px dashed ${C.border}`, borderRadius: 6, padding: '80px 20px', textAlign: 'center', color: C.inkSoft }}>
                <Users size={32} color={C.inkSoft} style={{ margin: '0 auto 12px', opacity: 0.5 }} />
                <h4 style={{ margin: '0 0 6px', fontSize: 14, fontWeight: 900, color: C.ink }}>Nenhum funcionário selecionado</h4>
                <p style={{ margin: 0, fontSize: 11 }}>Selecione um funcionário registrado para visualizar o baú documental permanente.</p>
              </div>
            )
          )}
        </div>
      </div>

      {/* MODAL: EDITAR OBRA / ALOCAÇÃO DO COLABORADOR */}
      {editObraModal.open && editObraModal.person && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 9999, background: 'rgba(0,0,0,0.75)', backdropFilter: 'blur(3px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div style={{ background: C.bgPanel, border: `1px solid ${C.border}`, borderRadius: 8, padding: 22, maxWidth: 480, width: '100%', boxShadow: '0 10px 30px rgba(0,0,0,0.4)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, paddingBottom: 10, borderBottom: `1px solid ${C.border}` }}>
              <div>
                <h3 style={{ margin: 0, fontSize: 14, fontWeight: 900, color: C.ink, textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Building2 size={16} color={C.amber} />
                  Alterar Obra / Alocação
                </h3>
                <p style={{ fontSize: 11, color: C.inkSoft, margin: '2px 0 0' }}>
                  Colaborador: <strong style={{ color: C.ink }}>{editObraModal.person.nome}</strong>
                </p>
              </div>
              <button
                onClick={() => setEditObraModal(prev => ({ ...prev, open: false }))}
                style={{ border: 'none', background: 'none', color: C.inkSoft, cursor: 'pointer', padding: 4 }}
              >
                <X size={16} />
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div>
                <span style={labelStyle}>Selecione a Obra Cadastrada *</span>
                <select
                  style={inputStyle}
                  value={editObraModal.obraSelecionada}
                  onChange={e => {
                    const val = e.target.value
                    setEditObraModal(prev => ({
                      ...prev,
                      obraSelecionada: val,
                      isCustom: val === '__custom__'
                    }))
                  }}
                >
                  <option value="">🏢 Geral / Sede (Sem obra vinculada)</option>
                  {obrasCadastradas.map(o => (
                    <option key={o.id} value={o.nome}>
                      🏗️ {o.nome}
                    </option>
                  ))}
                  <option value="__custom__">✏️ Outra Obra / Digitação Manual...</option>
                </select>
              </div>

              {(editObraModal.obraSelecionada === '__custom__' || editObraModal.isCustom) && (
                <div>
                  <span style={labelStyle}>Nome da Obra Personalizada *</span>
                  <input
                    style={inputStyle}
                    placeholder="Ex: Obra Galpão Logístico"
                    value={editObraModal.customObra}
                    onChange={e => setEditObraModal(prev => ({ ...prev, customObra: e.target.value }))}
                    autoFocus
                  />
                </div>
              )}
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 20, paddingTop: 12, borderTop: `1px solid ${C.border}` }}>
              <button
                onClick={() => setEditObraModal(prev => ({ ...prev, open: false }))}
                style={{ ...btnBase, background: C.bgWhite, color: C.ink, border: `1px solid ${C.border}` }}
              >
                Cancelar
              </button>
              <button
                onClick={() => void salvarEdicaoObra()}
                disabled={editObraModal.salvando}
                style={{
                  ...btnBase,
                  background: C.amber,
                  color: '#0A0A0A',
                  fontWeight: 900
                }}
              >
                {editObraModal.salvando ? 'Salvando...' : 'Salvar Obra'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: EDITAR SALÁRIO DO FUNCIONÁRIO ATIVO */}
      {editSalarioFuncionarioModal.open && editSalarioFuncionarioModal.person && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 9999, background: 'rgba(0,0,0,0.75)', backdropFilter: 'blur(3px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div style={{ background: C.bgPanel, border: `1px solid ${C.border}`, borderRadius: 8, padding: 22, maxWidth: 420, width: '100%', boxShadow: '0 10px 30px rgba(0,0,0,0.4)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, paddingBottom: 10, borderBottom: `1px solid ${C.border}` }}>
              <div>
                <h3 style={{ margin: 0, fontSize: 14, fontWeight: 900, color: C.ink, textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: 6 }}>
                  <DollarSign size={16} color={C.amber} />
                  Editar Salário Registrado
                </h3>
                <p style={{ fontSize: 11, color: C.inkSoft, margin: '2px 0 0' }}>
                  Colaborador: <strong style={{ color: C.ink }}>{editSalarioFuncionarioModal.person.nome}</strong>
                </p>
              </div>
              <button
                onClick={() => setEditSalarioFuncionarioModal(prev => ({ ...prev, open: false }))}
                style={{ border: 'none', background: 'none', color: C.inkSoft, cursor: 'pointer', padding: 4 }}
              >
                <X size={16} />
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div>
                <span style={labelStyle}>Valor do Salário (R$) *</span>
                <input
                  style={inputStyle}
                  placeholder="Ex: 3.500,00"
                  value={editSalarioFuncionarioModal.salario}
                  onChange={e => setEditSalarioFuncionarioModal(prev => ({ ...prev, salario: e.target.value }))}
                  onKeyDown={e => { if (e.key === 'Enter') void salvarSalarioFuncionario() }}
                  autoFocus
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 6 }}>
                <button
                  type="button"
                  onClick={() => setEditSalarioFuncionarioModal(prev => ({ ...prev, open: false }))}
                  style={{ ...btnBase, background: C.bgWhite, color: C.ink, border: `1px solid ${C.border}` }}
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() => void salvarSalarioFuncionario()}
                  disabled={editSalarioFuncionarioModal.salvando}
                  style={{ ...btnBase, background: C.amber, color: '#0A0A0A', fontWeight: 900 }}
                >
                  {editSalarioFuncionarioModal.salvando ? 'Salvando...' : 'Salvar Salário'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: EDITAR / CADASTRAR E-MAIL DO COLABORADOR ATIVO */}
      {editEmailFuncionarioModal.open && editEmailFuncionarioModal.person && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 9999, background: 'rgba(0,0,0,0.75)', backdropFilter: 'blur(3px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div style={{ background: C.bgPanel, border: `1px solid ${C.border}`, borderRadius: 8, padding: 22, maxWidth: 440, width: '100%', boxShadow: '0 10px 30px rgba(0,0,0,0.4)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, paddingBottom: 10, borderBottom: `1px solid ${C.border}` }}>
              <div>
                <h3 style={{ margin: 0, fontSize: 14, fontWeight: 900, color: C.ink, textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Mail size={16} color={C.amber} />
                  Cadastrar / Alterar E-mail
                </h3>
                <p style={{ fontSize: 11, color: C.inkSoft, margin: '2px 0 0' }}>
                  Colaborador: <strong style={{ color: C.ink }}>{editEmailFuncionarioModal.person.nome}</strong>
                </p>
              </div>
              <button
                onClick={() => setEditEmailFuncionarioModal(prev => ({ ...prev, open: false }))}
                style={{ border: 'none', background: 'none', color: C.inkSoft, cursor: 'pointer', padding: 4 }}
              >
                <X size={16} />
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div>
                <span style={labelStyle}>E-mail do Colaborador *</span>
                <input
                  type="email"
                  style={inputStyle}
                  placeholder="exemplo@empresa.com.br"
                  value={editEmailFuncionarioModal.email}
                  onChange={e => setEditEmailFuncionarioModal(prev => ({ ...prev, email: e.target.value }))}
                  onKeyDown={e => { if (e.key === 'Enter') void handleSalvarEmailFuncionario() }}
                  autoFocus
                />
                <span style={{ fontSize: 10, color: C.inkSoft, marginTop: 4, display: 'block' }}>
                  Este e-mail será salvo no cadastro oficial do colaborador e utilizado para finalizar o cadastro e comunicações.
                </span>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 6, paddingTop: 10, borderTop: `1px solid ${C.border}` }}>
                <button
                  type="button"
                  onClick={() => setEditEmailFuncionarioModal(prev => ({ ...prev, open: false }))}
                  style={{ ...btnBase, background: C.bgWhite, color: C.ink, border: `1px solid ${C.border}` }}
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() => void handleSalvarEmailFuncionario()}
                  disabled={editEmailFuncionarioModal.salvando}
                  style={{ ...btnBase, background: C.amber, color: '#0A0A0A', fontWeight: 900 }}
                >
                  {editEmailFuncionarioModal.salvando ? 'Salvando...' : 'Salvar E-mail'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: EDITAR / CADASTRAR TELEFONE DO COLABORADOR ATIVO */}
      {editTelefoneFuncionarioModal.open && editTelefoneFuncionarioModal.person && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 9999, background: 'rgba(0,0,0,0.75)', backdropFilter: 'blur(3px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div style={{ background: C.bgPanel, border: `1px solid ${C.border}`, borderRadius: 8, padding: 22, maxWidth: 440, width: '100%', boxShadow: '0 10px 30px rgba(0,0,0,0.4)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, paddingBottom: 10, borderBottom: `1px solid ${C.border}` }}>
              <div>
                <h3 style={{ margin: 0, fontSize: 14, fontWeight: 900, color: C.ink, textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Phone size={16} color={C.amber} />
                  Cadastrar / Alterar Telefone
                </h3>
                <p style={{ fontSize: 11, color: C.inkSoft, margin: '2px 0 0' }}>
                  Colaborador: <strong style={{ color: C.ink }}>{editTelefoneFuncionarioModal.person.nome}</strong>
                </p>
              </div>
              <button
                onClick={() => setEditTelefoneFuncionarioModal(prev => ({ ...prev, open: false }))}
                style={{ border: 'none', background: 'none', color: C.inkSoft, cursor: 'pointer', padding: 4 }}
              >
                <X size={16} />
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div>
                <span style={labelStyle}>WhatsApp / Telefone *</span>
                <input
                  type="text"
                  style={inputStyle}
                  placeholder="(81) 99999-9999"
                  value={editTelefoneFuncionarioModal.telefone}
                  onChange={e => setEditTelefoneFuncionarioModal(prev => ({ ...prev, telefone: e.target.value }))}
                  onKeyDown={e => { if (e.key === 'Enter') void handleSalvarTelefoneFuncionario() }}
                  autoFocus
                />
                <span style={{ fontSize: 10, color: C.inkSoft, marginTop: 4, display: 'block' }}>
                  Este número ficará visível no cadastro oficial do colaborador para contato do RH e da obra.
                </span>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 6, paddingTop: 10, borderTop: `1px solid ${C.border}` }}>
                <button
                  type="button"
                  onClick={() => setEditTelefoneFuncionarioModal(prev => ({ ...prev, open: false }))}
                  style={{ ...btnBase, background: C.bgWhite, color: C.ink, border: `1px solid ${C.border}` }}
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() => void handleSalvarTelefoneFuncionario()}
                  disabled={editTelefoneFuncionarioModal.salvando}
                  style={{ ...btnBase, background: C.amber, color: '#0A0A0A', fontWeight: 900 }}
                >
                  {editTelefoneFuncionarioModal.salvando ? 'Salvando...' : 'Salvar Telefone'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: DESLIGAMENTO / RESCISÃO DO COLABORADOR */}
      {modalDesligamento.open && modalDesligamento.person && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 9999, background: 'rgba(0,0,0,0.75)', backdropFilter: 'blur(3px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div style={{ background: C.bgPanel, border: `1px solid ${C.border}`, borderRadius: 8, padding: 22, maxWidth: 520, width: '100%', boxShadow: '0 10px 30px rgba(0,0,0,0.4)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, paddingBottom: 10, borderBottom: `1px solid ${C.border}` }}>
              <div>
                <h3 style={{ margin: 0, fontSize: 14, fontWeight: 900, color: '#EF4444', textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: 6 }}>
                  <UserMinus size={16} color="#EF4444" />
                  Desligamento de Colaborador
                </h3>
                <p style={{ fontSize: 11, color: C.inkSoft, margin: '2px 0 0' }}>
                  Colaborador: <strong style={{ color: C.ink }}>{modalDesligamento.person.nome}</strong> (CPF: {modalDesligamento.person.cpf || 'Não informado'})
                </p>
              </div>
              <button
                onClick={() => setModalDesligamento(prev => ({ ...prev, open: false }))}
                style={{ border: 'none', background: 'none', color: C.inkSoft, cursor: 'pointer', padding: 4 }}
              >
                <X size={16} />
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div>
                  <span style={labelStyle}>Data do Desligamento *</span>
                  <input
                    type="date"
                    style={inputStyle}
                    value={modalDesligamento.dataDemissao}
                    onChange={e => setModalDesligamento(prev => ({ ...prev, dataDemissao: e.target.value }))}
                  />
                </div>
                <div>
                  <span style={labelStyle}>Motivo do Desligamento *</span>
                  <select
                    style={inputStyle}
                    value={modalDesligamento.motivo}
                    onChange={e => setModalDesligamento(prev => ({ ...prev, motivo: e.target.value }))}
                  >
                    <option value="Demissão sem justa causa">Demissão sem justa causa</option>
                    <option value="Pedido de demissão">Pedido de demissão</option>
                    <option value="Término de contrato de experiência">Término de contrato</option>
                    <option value="Acordo mútuo (Art. 484-A CLT)">Acordo mútuo</option>
                    <option value="Demissão com justa causa">Demissão com justa causa</option>
                    <option value="Outro">Outro motivo</option>
                  </select>
                </div>
              </div>

              <div>
                <span style={labelStyle}>Observações do Desligamento (Opcional)</span>
                <textarea
                  style={{ ...inputStyle, minHeight: 60, resize: 'vertical' }}
                  placeholder="Detalhes sobre a rescisão, aviso prévio, acerto..."
                  value={modalDesligamento.observacoes}
                  onChange={e => setModalDesligamento(prev => ({ ...prev, observacoes: e.target.value }))}
                />
              </div>

              <div>
                <span style={labelStyle}>Anexar Documentos de Rescisão (TRCT, Homologação, Acerto)</span>
                <label style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                  padding: '10px 14px',
                  background: C.bgCard,
                  border: `1px dashed ${C.border}`,
                  borderRadius: 6,
                  cursor: 'pointer',
                  fontSize: 11,
                  fontWeight: 700,
                  color: C.inkSoft
                }}>
                  <FileUp size={14} color={C.amber} />
                  <span>Selecionar arquivos (PDF, imagens, comprovantes)...</span>
                  <input
                    hidden
                    type="file"
                    multiple
                    accept=".pdf,.jpg,.jpeg,.png,.doc,.docx"
                    onChange={e => {
                      if (e.target.files) {
                        const newFiles = Array.from(e.target.files)
                        setModalDesligamento(prev => ({ ...prev, arquivos: [...prev.arquivos, ...newFiles] }))
                      }
                      e.target.value = ''
                    }}
                  />
                </label>

                {modalDesligamento.arquivos.length > 0 && (
                  <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 110, overflowY: 'auto' }}>
                    {modalDesligamento.arquivos.map((file, idx) => (
                      <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '4px 8px', background: C.bgCard, borderRadius: 4, fontSize: 10.5 }}>
                        <span style={{ color: C.ink, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          📄 {file.name} ({(file.size / 1024).toFixed(0)} KB)
                        </span>
                        <button
                          type="button"
                          onClick={() => setModalDesligamento(prev => ({ ...prev, arquivos: prev.arquivos.filter((_, i) => i !== idx) }))}
                          style={{ border: 'none', background: 'none', color: '#EF4444', cursor: 'pointer', padding: 2 }}
                        >
                          <X size={12} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 8, paddingTop: 10, borderTop: `1px solid ${C.border}` }}>
                <button
                  type="button"
                  onClick={() => setModalDesligamento(prev => ({ ...prev, open: false }))}
                  disabled={modalDesligamento.salvando}
                  style={{ ...btnBase, background: C.bgWhite, color: C.ink, border: `1px solid ${C.border}` }}
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() => void handleDesligarFuncionarioSubmit()}
                  disabled={modalDesligamento.salvando}
                  style={{ ...btnBase, background: '#EF4444', color: '#FFFFFF', fontWeight: 900 }}
                >
                  {modalDesligamento.salvando ? 'Salvando...' : 'Confirmar Desligamento & Arquivar'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: ANEXAR DOCUMENTOS DE RESCISÃO A COLABORADOR JÁ INATIVO */}
      {modalRescisaoDocs.open && modalRescisaoDocs.person && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 9999, background: 'rgba(0,0,0,0.75)', backdropFilter: 'blur(3px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div style={{ background: C.bgPanel, border: `1px solid ${C.border}`, borderRadius: 8, padding: 22, maxWidth: 480, width: '100%', boxShadow: '0 10px 30px rgba(0,0,0,0.4)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, paddingBottom: 10, borderBottom: `1px solid ${C.border}` }}>
              <div>
                <h3 style={{ margin: 0, fontSize: 14, fontWeight: 900, color: C.amber, textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: 6 }}>
                  <FileText size={16} color={C.amber} />
                  Anexar Documento de Rescisão
                </h3>
                <p style={{ fontSize: 11, color: C.inkSoft, margin: '2px 0 0' }}>
                  Colaborador Inativo: <strong style={{ color: C.ink }}>{modalRescisaoDocs.person.nome}</strong>
                </p>
              </div>
              <button
                onClick={() => setModalRescisaoDocs(prev => ({ ...prev, open: false }))}
                style={{ border: 'none', background: 'none', color: C.inkSoft, cursor: 'pointer', padding: 4 }}
              >
                <X size={16} />
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div>
                <span style={labelStyle}>Tipo do Documento *</span>
                <select
                  style={inputStyle}
                  value={modalRescisaoDocs.tipoDoc}
                  onChange={e => setModalRescisaoDocs(prev => ({ ...prev, tipoDoc: e.target.value }))}
                >
                  <option value="Termo de Rescisão (TRCT)">Termo de Rescisão (TRCT / Termo de Quitação)</option>
                  <option value="Termo de Homologação">Termo de Homologação Sindical</option>
                  <option value="Comprovante de Pagamento da Rescisão">Comprovante de Pagamento Bancário</option>
                  <option value="Guia FGTS / GRRF">Guia FGTS / GRRF / Conectividade Social</option>
                  <option value="Exame Demissional (ASO)">Exame Médico Demissional (ASO)</option>
                  <option value="Outros Documentos de Rescisão">Outros Documentos de Rescisão</option>
                </select>
              </div>

              <div>
                <span style={labelStyle}>Selecionar Arquivos *</span>
                <label style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                  padding: '10px 14px',
                  background: C.bgCard,
                  border: `1px dashed ${C.border}`,
                  borderRadius: 6,
                  cursor: 'pointer',
                  fontSize: 11,
                  fontWeight: 700,
                  color: C.inkSoft
                }}>
                  <FileUp size={14} color={C.amber} />
                  <span>Escolher arquivo(s) PDF ou imagens...</span>
                  <input
                    hidden
                    type="file"
                    multiple
                    accept=".pdf,.jpg,.jpeg,.png,.doc,.docx"
                    onChange={e => {
                      if (e.target.files) {
                        const newFiles = Array.from(e.target.files)
                        setModalRescisaoDocs(prev => ({ ...prev, arquivos: [...prev.arquivos, ...newFiles] }))
                      }
                      e.target.value = ''
                    }}
                  />
                </label>

                {modalRescisaoDocs.arquivos.length > 0 && (
                  <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 110, overflowY: 'auto' }}>
                    {modalRescisaoDocs.arquivos.map((file, idx) => (
                      <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '4px 8px', background: C.bgCard, borderRadius: 4, fontSize: 10.5 }}>
                        <span style={{ color: C.ink, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          📄 {file.name} ({(file.size / 1024).toFixed(0)} KB)
                        </span>
                        <button
                          type="button"
                          onClick={() => setModalRescisaoDocs(prev => ({ ...prev, arquivos: prev.arquivos.filter((_, i) => i !== idx) }))}
                          style={{ border: 'none', background: 'none', color: '#EF4444', cursor: 'pointer', padding: 2 }}
                        >
                          <X size={12} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 8, paddingTop: 10, borderTop: `1px solid ${C.border}` }}>
                <button
                  type="button"
                  onClick={() => setModalRescisaoDocs(prev => ({ ...prev, open: false }))}
                  disabled={modalRescisaoDocs.salvando}
                  style={{ ...btnBase, background: C.bgWhite, color: C.ink, border: `1px solid ${C.border}` }}
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() => void handleAnexarRescisaoSubmit()}
                  disabled={modalRescisaoDocs.salvando || modalRescisaoDocs.arquivos.length === 0}
                  style={{ ...btnBase, background: C.amber, color: '#0A0A0A', fontWeight: 900 }}
                >
                  {modalRescisaoDocs.salvando ? 'Enviando...' : 'Salvar Documentos'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {ConfirmDialog}
      {PromptDialog}
    </>
  )
}
