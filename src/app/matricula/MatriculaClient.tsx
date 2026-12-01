'use client'

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import Link from 'next/link'
import {
  ArrowLeft,
  BookOpenCheck,
  CheckCircle2,
  Clock3,
  FileText,
  RefreshCw,
  ShieldAlert,
  X,
} from 'lucide-react'
import { getSupabaseClient } from '@/lib/supabase'
import TerminosModal from '@/components/legal/TerminosModal'

interface DisponibilidadHorario {
  nivel: string
  asignatura: string
  horario_id: string
  etiqueta: string
  cupos_libres: number
}

interface DisponibilidadRpcRow extends Omit<DisponibilidadHorario, 'cupos_libres'> {
  cupos_libres: number | string
}

interface OpcionHorario {
  key: string
  asignatura: string
  horarioId: string
  horario: string
  cuposDisponibles: number
}

const subjects = ['Matemáticas', 'Lenguaje', 'Inglés', 'Ciencias', 'Historia']
const FLOW_STORAGE_KEY = 'escencia-matricula-flow'
const PENDING_STORAGE_KEY = 'escencia-matricula-pending'

interface ReservaActiva {
  id: string
  expiresAt: string
  idempotencyKey: string
  deadline: number
}

interface SolicitudPendiente {
  nivel: string
  selecciones: Record<string, string>
  claveIdempotencia: string
}

interface TipoDocumentoMatricula {
  codigo: string
  nombre: string
  ayuda: string | null
  obligatorio: boolean
  max_archivos: number
  orden: number
}

interface DocumentoSubido {
  id: string
  tipo: string
  nombre_original: string
  tamano_bytes: number
}

interface ArancelNivel {
  nivel: string
  matricula_clp: number
  arancel_clp: number
}

type GrupoArancelId = 'basica_inicial' | 'basica_superior' | 'media'

interface ValorArancelGrupo {
  matricula_clp: number
  arancel_clp: number
  niveles: string[]
}

interface ArancelPorGrupo {
  id: GrupoArancelId
  nombre: string
  valores: ValorArancelGrupo[]
}

interface FichaMatricula {
  estudiante_nombre: string
  estudiante_tipo_id: string
  estudiante_numero_id: string
  estudiante_fecha_nacimiento: string
  estudiante_nacionalidad: string
  estudiante_colegio_procedencia: string
  estudiante_email: string
  apoderado_nombre: string
  apoderado_tipo_id: string
  apoderado_numero_id: string
  apoderado_direccion: string
  apoderado_comuna: string
  apoderado_email: string
  apoderado_telefono: string
  emergencia_nombre: string
  emergencia_telefono: string
  emergencia_parentesco: string
  forma_pago_arancel: string
  consentimiento: boolean
}

interface ResumenMatricula {
  nivel: string
  estado: string
  lista_para_pagar: boolean
  matricula_clp: number
  consentimiento_guardado: boolean
  datos: unknown
  documentos: DocumentoSubido[]
  documentos_faltantes: Array<{ codigo: string; nombre: string }>
}

const FICHA_VACIA: FichaMatricula = {
  estudiante_nombre: '',
  estudiante_tipo_id: 'RUN',
  estudiante_numero_id: '',
  estudiante_fecha_nacimiento: '',
  estudiante_nacionalidad: '',
  estudiante_colegio_procedencia: '',
  estudiante_email: '',
  apoderado_nombre: '',
  apoderado_tipo_id: 'RUN',
  apoderado_numero_id: '',
  apoderado_direccion: '',
  apoderado_comuna: '',
  apoderado_email: '',
  apoderado_telefono: '',
  emergencia_nombre: '',
  emergencia_telefono: '',
  emergencia_parentesco: '',
  forma_pago_arancel: 'contado',
  consentimiento: false,
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function parseFicha(value: unknown): FichaMatricula {
  if (!isRecord(value)) return { ...FICHA_VACIA }
  const ficha = { ...FICHA_VACIA }

  for (const key of Object.keys(ficha) as Array<keyof FichaMatricula>) {
    const fieldValue = value[key]
    if (key === 'consentimiento') {
      ficha.consentimiento = fieldValue === true
    } else if (typeof fieldValue === 'string') {
      ficha[key] = fieldValue
    }
  }

  return ficha
}

function parseDocumentos(value: unknown): DocumentoSubido[] {
  if (!Array.isArray(value)) {
    throw new Error('El resumen de documentos tiene un formato inválido.')
  }

  return value.flatMap((item: unknown) => {
    if (!isRecord(item)) return []
    const id = typeof item.id === 'string'
      ? item.id
      : typeof item.documento_id === 'string'
        ? item.documento_id
        : null
    const tipo = typeof item.tipo === 'string'
      ? item.tipo
      : typeof item.codigo === 'string'
        ? item.codigo
        : null
    const nombre = typeof item.nombre_original === 'string'
      ? item.nombre_original
      : typeof item.nombre === 'string'
        ? item.nombre
        : null
    const tamano = typeof item.tamano_bytes === 'number'
      ? item.tamano_bytes
      : typeof item.tamano_bytes === 'string'
        ? Number(item.tamano_bytes)
        : Number.NaN

    if (
      !id
      || !tipo
      || !nombre
      || !Number.isFinite(tamano)
      || tamano < 0
    ) return []

    return [{ id, tipo, nombre_original: nombre, tamano_bytes: tamano }]
  })
}

function formatFileSize(bytes: number) {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`
}

function isUuid(value: unknown): value is string {
  return typeof value === 'string'
    && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
}

function formatTime(seconds: number) {
  const minutes = Math.floor(seconds / 60)
  const remainingSeconds = seconds % 60
  return `${String(minutes).padStart(2, '0')}:${String(remainingSeconds).padStart(2, '0')}`
}

function formatClp(value: number) {
  return new Intl.NumberFormat('es-CL', {
    style: 'currency',
    currency: 'CLP',
    maximumFractionDigits: 0,
  }).format(value)
}

function normalizarHorario(horario: string) {
  return horario
    .trim()
    .replace(/\s+/g, ' ')
    .toLocaleLowerCase('es-CL')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
}

function obtenerGrupoArancel(nivel: string): GrupoArancelId | null {
  const normalizado = normalizarHorario(nivel)
  const basico = normalizado.match(/^(\d+)\D*basico$/)
  if (basico) {
    const curso = Number(basico[1])
    if (curso >= 1 && curso <= 4) return 'basica_inicial'
    if (curso >= 5 && curso <= 8) return 'basica_superior'
    return null
  }

  const medioNumerico = normalizado.match(/^(\d+)\D*medio$/)
  if (medioNumerico) {
    const curso = Number(medioNumerico[1])
    return curso >= 1 && curso <= 4 ? 'media' : null
  }

  const medioRomano = normalizado.match(/^(iv|iii|ii|i)\D*medio$/)
  return medioRomano ? 'media' : null
}

function agruparAranceles(aranceles: ArancelNivel[]): ArancelPorGrupo[] {
  const grupos: ArancelPorGrupo[] = [
    { id: 'basica_inicial', nombre: '1° a 4° básico', valores: [] },
    { id: 'basica_superior', nombre: '5° a 8° básico', valores: [] },
    { id: 'media', nombre: '1° a 4° medio', valores: [] },
  ]

  for (const arancel of aranceles) {
    const grupo = grupos.find(({ id }) => id === obtenerGrupoArancel(arancel.nivel))
    if (!grupo) continue

    const valorExistente = grupo.valores.find((valor) =>
      valor.matricula_clp === arancel.matricula_clp
      && valor.arancel_clp === arancel.arancel_clp)
    if (valorExistente) {
      valorExistente.niveles.push(arancel.nivel)
    } else {
      grupo.valores.push({
        matricula_clp: arancel.matricula_clp,
        arancel_clp: arancel.arancel_clp,
        niveles: [arancel.nivel],
      })
    }
  }

  return grupos.filter((grupo) => grupo.valores.length > 0)
}

function getTramoHorario(horario: string) {
  const match = horario.match(/^(.+?)\s+(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})$/)
  if (!match) return null

  const horaInicio = Number(match[2])
  const minutoInicio = Number(match[3])
  const horaTermino = Number(match[4])
  const minutoTermino = Number(match[5])
  if ([horaInicio, horaTermino].some((hora) => hora > 23)
    || [minutoInicio, minutoTermino].some((minuto) => minuto > 59)) return null

  const inicio = horaInicio * 60 + minutoInicio
  const termino = horaTermino * 60 + minutoTermino
  if (termino <= inicio) return null

  return {
    dia: normalizarHorario(match[1]),
    inicio,
    termino,
  }
}

function horariosSeCruzan(horarioA: string, horarioB: string) {
  const tramoA = getTramoHorario(horarioA)
  const tramoB = getTramoHorario(horarioB)

  if (!tramoA || !tramoB) {
    return normalizarHorario(horarioA) === normalizarHorario(horarioB)
  }

  return tramoA.dia === tramoB.dia
    && tramoA.inicio < tramoB.termino
    && tramoB.inicio < tramoA.termino
}

function isDisponibilidadHorario(value: unknown): value is DisponibilidadRpcRow {
  if (typeof value !== 'object' || value === null) return false

  const row = value as Record<string, unknown>
  return typeof row.nivel === 'string'
    && typeof row.asignatura === 'string'
    && typeof row.horario_id === 'string'
    && typeof row.etiqueta === 'string'
    && (
      typeof row.cupos_libres === 'number'
        ? Number.isFinite(row.cupos_libres)
        : typeof row.cupos_libres === 'string'
          && row.cupos_libres.trim() !== ''
          && Number.isFinite(Number(row.cupos_libres))
    )
}

function parseDisponibilidad(data: unknown): DisponibilidadHorario[] {
  if (!Array.isArray(data)) {
    throw new Error('La función de disponibilidad devolvió un formato inválido.')
  }

  return data.map((row: unknown) => {
    if (!isDisponibilidadHorario(row)) {
      throw new Error('La función de disponibilidad devolvió una fila inválida.')
    }

    return {
      ...row,
      cupos_libres: Number(row.cupos_libres),
    }
  })
}

export default function MatriculaPage() {
  const [bloques, setBloques] = useState<DisponibilidadHorario[]>([])
  const [nivel, setNivel] = useState('')
  const [selecciones, setSelecciones] = useState<Record<string, string>>({})
  const [etapa, setEtapa] = useState<'requisitos' | 'seleccion' | 'documentos' | 'pago' | 'confirmada'>('requisitos')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [reserva, setReserva] = useState<ReservaActiva | null>(null)
  const [segundosRestantes, setSegundosRestantes] = useState(0)
  const [reservaVencida, setReservaVencida] = useState(false)
  const [recuperandoReserva, setRecuperandoReserva] = useState(false)
  const [creatingReservation, setCreatingReservation] = useState(false)
  const [restauracionCompleta, setRestauracionCompleta] = useState(false)
  const [tiposDocumento, setTiposDocumento] = useState<TipoDocumentoMatricula[]>([])
  const [aranceles, setAranceles] = useState<ArancelNivel[]>([])
  const [catalogosLoading, setCatalogosLoading] = useState(true)
  const [catalogosError, setCatalogosError] = useState<string | null>(null)
  const [ficha, setFicha] = useState<FichaMatricula>({ ...FICHA_VACIA })
  const [fichaModificada, setFichaModificada] = useState(false)
  const [terminosAbierto, setTerminosAbierto] = useState(false)
  const [resumen, setResumen] = useState<ResumenMatricula | null>(null)
  const [resumenLoading, setResumenLoading] = useState(false)
  const [resumenError, setResumenError] = useState<string | null>(null)
  const [resumenRefresh, setResumenRefresh] = useState(0)
  const [guardandoFicha, setGuardandoFicha] = useState(false)
  const [iniciandoPago, setIniciandoPago] = useState(false)
  const [mensajeFicha, setMensajeFicha] = useState<string | null>(null)
  const [errorFicha, setErrorFicha] = useState<{ mensaje: string; campo: string | null } | null>(null)
  const [subiendoTipoDocumento, setSubiendoTipoDocumento] = useState<string | null>(null)
  const [eliminandoDocumentoId, setEliminandoDocumentoId] = useState<string | null>(null)
  const [erroresDocumento, setErroresDocumento] = useState<Record<string, string>>({})
  const [mensajesDocumento, setMensajesDocumento] = useState<Record<string, string>>({})
  const pendingRequest = useRef<SolicitudPendiente | null>(null)
  const reservationToRecover = useRef<string | null>(null)
  const inputsDocumentoRef = useRef<Record<string, HTMLInputElement | null>>({})

  const cargarBloques = useCallback(async () => {
    setLoading(true)
    setError(null)

    try {
      const supabase = getSupabaseClient()
      const { data, error: queryError } = await supabase.rpc(
        'disponibilidad_matricula',
        { p_nivel: null },
      )

      if (queryError) {
        console.error('No se pudo cargar la oferta de horarios:', queryError)
        setError('No pudimos cargar los horarios disponibles. Intenta nuevamente.')
        return
      }

      const publishedBlocks = parseDisponibilidad(data ?? [])
      setBloques(publishedBlocks)
      setNivel((current) => current && publishedBlocks.some((block) => block.nivel === current)
        ? current
        : publishedBlocks[0]?.nivel ?? '')
    } catch (loadError) {
      console.error('Error inesperado al cargar la oferta de horarios:', loadError)
      setError('No pudimos conectar con la oferta de horarios. Intenta nuevamente.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void cargarBloques()
  }, [cargarBloques])

  const cargarCatalogos = useCallback(async () => {
    setCatalogosLoading(true)
    setCatalogosError(null)

    try {
      const supabase = getSupabaseClient()
      const [documentosQuery, arancelesQuery] = await Promise.all([
        supabase
          .from('tipos_documento_matricula')
          .select('codigo, nombre, ayuda, obligatorio, max_archivos, orden')
          .order('orden'),
        supabase
          .from('aranceles_nivel')
          .select('nivel, matricula_clp, arancel_clp')
          .order('nivel'),
      ])

      if (documentosQuery.error || arancelesQuery.error) {
        console.error('No se pudieron cargar los requisitos de matrícula:', {
          documentos: documentosQuery.error?.code,
          aranceles: arancelesQuery.error?.code,
        })
        setCatalogosError('No pudimos cargar los requisitos y valores de matrícula. Intenta nuevamente.')
        return
      }

      const documentosData: unknown = documentosQuery.data
      const arancelesData: unknown = arancelesQuery.data
      if (!Array.isArray(documentosData) || !Array.isArray(arancelesData)) {
        setCatalogosError('Los requisitos de matrícula no tienen un formato válido.')
        return
      }

      const parsedDocuments = documentosData.map((item: unknown) => {
        if (
          !isRecord(item)
          || typeof item.codigo !== 'string'
          || typeof item.nombre !== 'string'
          || (item.ayuda !== null && typeof item.ayuda !== 'string')
          || typeof item.obligatorio !== 'boolean'
          || typeof item.max_archivos !== 'number'
          || typeof item.orden !== 'number'
        ) {
          throw new Error('Formato inválido en requisitos de matrícula.')
        }
        return {
          codigo: item.codigo,
          nombre: item.nombre,
          ayuda: item.ayuda,
          obligatorio: item.obligatorio,
          max_archivos: item.max_archivos,
          orden: item.orden,
        }
      })
      const parsedFees = arancelesData.map((item: unknown) => {
        if (
          !isRecord(item)
          || typeof item.nivel !== 'string'
          || typeof item.matricula_clp !== 'number'
          || typeof item.arancel_clp !== 'number'
        ) {
          throw new Error('Formato inválido en aranceles de matrícula.')
        }
        return {
          nivel: item.nivel,
          matricula_clp: item.matricula_clp,
          arancel_clp: item.arancel_clp,
        }
      })

      setTiposDocumento(parsedDocuments)
      setAranceles(parsedFees)
    } catch (catalogError) {
      console.error('Error al cargar los requisitos de matrícula.')
      setCatalogosError(catalogError instanceof Error
        ? catalogError.message
        : 'No pudimos cargar los requisitos de matrícula.')
    } finally {
      setCatalogosLoading(false)
    }
  }, [])

  useEffect(() => {
    void cargarCatalogos()
  }, [cargarCatalogos])

  const reservationId = reserva?.id
  useEffect(() => {
    if (!reservationId) {
      setResumen(null)
      setResumenError(null)
      setResumenLoading(false)
      return
    }

    let active = true
    const cargarResumen = async () => {
      setResumenLoading(true)
      setResumenError(null)
      try {
        const response = await fetch(`/api/matricula/reservas/${reservationId}/datos`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ accion: 'resumen' }),
          cache: 'no-store',
        })
        const result: unknown = await response.json()
        if (!response.ok || !isRecord(result) || !isRecord(result.resumen)) {
          const message = isRecord(result) && typeof result.error === 'string'
            ? result.error
            : 'No se pudo cargar la ficha de matrícula.'
          if (active) setResumenError(message)
          return
        }

        const data = result.resumen
        if (
          typeof data.nivel !== 'string'
          || typeof data.estado !== 'string'
          || typeof data.lista_para_pagar !== 'boolean'
          || typeof data.matricula_clp !== 'number'
          || typeof data.consentimiento_guardado !== 'boolean'
          || !Array.isArray(data.documentos_faltantes)
        ) {
          if (active) setResumenError('El resumen de matrícula tiene un formato inválido.')
          return
        }
        const missingDocuments = data.documentos_faltantes.filter((item: unknown) =>
          isRecord(item) && typeof item.codigo === 'string' && typeof item.nombre === 'string')
          .map((item: Record<string, unknown>) => ({
            codigo: item.codigo as string,
            nombre: item.nombre as string,
          }))
        if (active) {
          setResumen({
            nivel: data.nivel,
            estado: data.estado,
            lista_para_pagar: data.lista_para_pagar,
            matricula_clp: data.matricula_clp,
            consentimiento_guardado: data.consentimiento_guardado,
            datos: data.datos,
            documentos: parseDocumentos(data.documentos ?? []),
            documentos_faltantes: missingDocuments,
          })
          setFicha({
            ...parseFicha(data.datos),
            consentimiento: data.consentimiento_guardado,
          })
          setFichaModificada(false)
          setNivel(data.nivel)
        }
      } catch {
        if (active) setResumenError('No pudimos conectar con la ficha de matrícula. Intenta nuevamente.')
      } finally {
        if (active) setResumenLoading(false)
      }
    }

    void cargarResumen()
    return () => {
      active = false
    }
  }, [reservationId, resumenRefresh])

  useEffect(() => {
    if (loading || restauracionCompleta) return

    const restoreSelection = (savedLevel: string, savedSelections: unknown) => {
      if (!isRecord(savedSelections) || !bloques.some((block) => block.nivel === savedLevel)) return false

      const restored: Record<string, string> = {}
      for (const subject of subjects) {
        const key = savedSelections[subject]
        if (
          typeof key !== 'string'
          || !bloques.some((block) => block.nivel === savedLevel
            && `${block.asignatura}\u0000${block.horario_id}` === key)
        ) {
          return false
        }
        restored[subject] = key
      }

      setNivel(savedLevel)
      setSelecciones(restored)
      return true
    }

    const restore = async () => {
      try {
        const storedFlow = localStorage.getItem(FLOW_STORAGE_KEY)
        if (storedFlow) {
          const parsed: unknown = JSON.parse(storedFlow)
          if (
            isRecord(parsed)
            && typeof parsed.nivel === 'string'
            && isUuid(parsed.reserva_id)
            && isUuid(parsed.clave_idempotencia)
            && restoreSelection(parsed.nivel, parsed.selecciones)
          ) {
            reservationToRecover.current = parsed.reserva_id
            const response = await fetch(`/api/matricula/reservas/${parsed.reserva_id}`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ accion: 'estado' }),
              cache: 'no-store',
            })
            const result: unknown = await response.json()

            if (response.ok && isRecord(result)) {
              if (result.estado === 'confirmada') {
                reservationToRecover.current = null
                setReserva(null)
                setEtapa('confirmada')
                setNotice('¡Matrícula confirmada! Enviamos al correo del apoderado un enlace para crear la contraseña. El usuario para iniciar sesión será el correo del estudiante.')
                try {
                  localStorage.removeItem(FLOW_STORAGE_KEY)
                  localStorage.removeItem(PENDING_STORAGE_KEY)
                } catch (storageError) {
                  console.error('No se pudo limpiar el estado local de matrícula:', storageError)
                }
                setRestauracionCompleta(true)
                return
              }

              const remaining = Number(result.segundos_restantes)
              if (
                ['activa', 'pago_pendiente'].includes(String(result.estado))
                && Number.isInteger(remaining)
                && remaining > 0
                && typeof result.vence_en === 'string'
              ) {
                const idempotencyKey = parsed.clave_idempotencia
                setReserva({
                  id: parsed.reserva_id,
                  expiresAt: result.vence_en,
                  idempotencyKey,
                  deadline: performance.now() + remaining * 1000,
                })
                setReservaVencida(false)
                setEtapa(result.estado === 'pago_pendiente' ? 'pago' : 'documentos')
                reservationToRecover.current = null
              } else {
                localStorage.removeItem(FLOW_STORAGE_KEY)
                reservationToRecover.current = null
                setReservaVencida(true)
                setEtapa('seleccion')
                setNotice('La reserva venció o terminó. Puedes actualizar los cupos y comenzar nuevamente.')
              }
            } else {
              pendingRequest.current = {
                nivel: parsed.nivel,
                selecciones: parsed.selecciones as Record<string, string>,
                claveIdempotencia: parsed.clave_idempotencia,
              }
              setRecuperandoReserva(true)
              setEtapa('seleccion')
              setNotice('No pudimos verificar la reserva. Al reintentar, se recuperará con la misma solicitud sin renovar su vencimiento.')
            }

            setRestauracionCompleta(true)
            return
          }
          localStorage.removeItem(FLOW_STORAGE_KEY)
        }

        const storedPending = localStorage.getItem(PENDING_STORAGE_KEY)
        if (storedPending) {
          const parsed: unknown = JSON.parse(storedPending)
          if (
            isRecord(parsed)
            && typeof parsed.nivel === 'string'
            && isUuid(parsed.claveIdempotencia)
            && restoreSelection(parsed.nivel, parsed.selecciones)
          ) {
            pendingRequest.current = {
              nivel: parsed.nivel,
              selecciones: parsed.selecciones as Record<string, string>,
              claveIdempotencia: parsed.claveIdempotencia,
            }
            setNotice('Se recuperó una solicitud pendiente. Continúa para completar la verificación sin reiniciar su TTL.')
          } else {
            localStorage.removeItem(PENDING_STORAGE_KEY)
          }
        }
      } catch (restoreError) {
        console.error('No se pudo recuperar el estado local de matrícula:', restoreError)
        setNotice('No se pudo recuperar el estado guardado de matrícula en este navegador.')
      } finally {
        setRestauracionCompleta(true)
      }
    }

    void restore()
  }, [bloques, loading, restauracionCompleta])

  useEffect(() => {
    if (!reserva) return

    const updateRemaining = () => {
      const remaining = Math.max(0, Math.ceil((reserva.deadline - performance.now()) / 1000))
      setSegundosRestantes(remaining)
      if (remaining > 0) return

      setReserva(null)
      setReservaVencida(true)
      setEtapa('seleccion')
      setNotice('La reserva venció. Sus cupos ya no están apartados; actualiza la disponibilidad antes de continuar.')
      void cargarBloques()
      try {
        localStorage.removeItem(FLOW_STORAGE_KEY)
        localStorage.removeItem(PENDING_STORAGE_KEY)
      } catch (storageError) {
        console.error('No se pudo limpiar el estado local de matrícula:', storageError)
      }
    }

    updateRemaining()
    const interval = window.setInterval(updateRemaining, 1000)
    return () => window.clearInterval(interval)
  }, [cargarBloques, reserva])

  useEffect(() => {
    if (!reserva) return

    try {
      localStorage.setItem(FLOW_STORAGE_KEY, JSON.stringify({
        nivel,
        selecciones,
        reserva_id: reserva.id,
        vence_en: reserva.expiresAt,
        clave_idempotencia: reserva.idempotencyKey,
        etapa,
      }))
    } catch (storageError) {
      console.error('No se pudo guardar la recuperación de la reserva:', storageError)
      setNotice('La reserva se creó, pero este navegador no permite guardar su recuperación local. No cierres esta página.')
    }
  }, [etapa, nivel, reserva, selecciones])

  const niveles = useMemo(
    () => [...new Set(bloques.map((bloque) => bloque.nivel))],
    [bloques],
  )

  const opcionesPorAsignatura = useMemo(() => {
    const groups = new Map<string, OpcionHorario>()

    for (const block of bloques) {
      if (block.nivel !== nivel || !subjects.includes(block.asignatura)) continue

      const key = `${block.asignatura}\u0000${block.horario_id}`
      const existing = groups.get(key)
      if (existing) {
        existing.cuposDisponibles += block.cupos_libres
      } else {
        groups.set(key, {
          key,
          asignatura: block.asignatura,
          horarioId: block.horario_id,
          horario: block.etiqueta,
          cuposDisponibles: block.cupos_libres,
        })
      }
    }

    return [...groups.values()].reduce<Record<string, OpcionHorario[]>>((result, option) => {
      result[option.asignatura] ??= []
      result[option.asignatura].push(option)
      return result
    }, {})
  }, [bloques, nivel])

  const arancelAnual = aranceles.find((arancel) => arancel.nivel === (resumen?.nivel ?? nivel))?.arancel_clp
  const arancelesAgrupados = useMemo(() => agruparAranceles(aranceles), [aranceles])
  const documentosObligatoriosFaltantes = useMemo(() => {
    const faltantes = new Map<string, string>()
    for (const faltante of resumen?.documentos_faltantes ?? []) {
      const tipo = tiposDocumento.find((documento) => documento.codigo === faltante.codigo)
      if (!tipo || tipo.obligatorio) faltantes.set(faltante.codigo, faltante.nombre)
    }

    const documentosSubidos = new Set((resumen?.documentos ?? []).map((documento) => documento.tipo))
    for (const tipo of tiposDocumento) {
      if (!tipo.obligatorio) {
        faltantes.delete(tipo.codigo)
      } else if (!documentosSubidos.has(tipo.codigo)) {
        faltantes.set(tipo.codigo, tipo.nombre)
      }
    }

    return Array.from(faltantes, ([codigo, nombre]) => ({ codigo, nombre }))
  }, [resumen, tiposDocumento])
  const seleccionCompleta = subjects.every((subject) => Boolean(selecciones[subject]))
  const fichaSoloLectura = resumenLoading || !resumen || resumen.estado !== 'activa'
  const camposFichaObligatorios = [
    { etiqueta: 'Nombre del estudiante', valor: ficha.estudiante_nombre },
    { etiqueta: 'Tipo de documento del estudiante', valor: ficha.estudiante_tipo_id },
    { etiqueta: 'Documento del estudiante', valor: ficha.estudiante_numero_id },
    { etiqueta: 'Fecha de nacimiento', valor: ficha.estudiante_fecha_nacimiento },
    { etiqueta: 'Nacionalidad', valor: ficha.estudiante_nacionalidad },
    { etiqueta: 'Colegio de procedencia', valor: ficha.estudiante_colegio_procedencia },
    { etiqueta: 'Correo del estudiante', valor: ficha.estudiante_email },
    { etiqueta: 'Nombre del apoderado', valor: ficha.apoderado_nombre },
    { etiqueta: 'Tipo de documento del apoderado', valor: ficha.apoderado_tipo_id },
    { etiqueta: 'Documento del apoderado', valor: ficha.apoderado_numero_id },
    { etiqueta: 'Dirección', valor: ficha.apoderado_direccion },
    { etiqueta: 'Comuna', valor: ficha.apoderado_comuna },
    { etiqueta: 'Correo del apoderado', valor: ficha.apoderado_email },
    { etiqueta: 'Teléfono del apoderado', valor: ficha.apoderado_telefono },
    { etiqueta: 'Nombre del contacto de emergencia', valor: ficha.emergencia_nombre },
    { etiqueta: 'Teléfono del contacto de emergencia', valor: ficha.emergencia_telefono },
    { etiqueta: 'Forma de pago del arancel anual', valor: ficha.forma_pago_arancel },
  ]
  const camposFichaPendientes = camposFichaObligatorios
    .filter((campo) => campo.valor.trim().length === 0)
    .map((campo) => campo.etiqueta)
  const fichaCompleta = camposFichaPendientes.length === 0 && ficha.consentimiento
  const motivosBloqueoPago: string[] = []
  if (!reserva) motivosBloqueoPago.push('No hay una reserva vigente.')
  else if (segundosRestantes <= 0) motivosBloqueoPago.push('La reserva venció; inicia una nueva reserva.')
  if (camposFichaPendientes.length > 0) {
    motivosBloqueoPago.push(`Completa estos campos: ${camposFichaPendientes.join(', ')}.`)
  }
  if (!ficha.consentimiento) motivosBloqueoPago.push('Acepta los Términos y Condiciones.')
  if (catalogosLoading) motivosBloqueoPago.push('Espera a que se carguen los requisitos de documentos.')
  else if (catalogosError || tiposDocumento.length === 0) {
    motivosBloqueoPago.push('No se pudieron verificar los requisitos de documentos.')
  }
  if (documentosObligatoriosFaltantes.length > 0) {
    motivosBloqueoPago.push(
      `Sube los documentos obligatorios: ${documentosObligatoriosFaltantes.map(({ nombre }) => nombre).join(', ')}.`,
    )
  }
  if (fichaModificada) motivosBloqueoPago.push('Guarda la ficha después de completar o cambiar los datos.')
  if (resumenLoading) motivosBloqueoPago.push('Espera a que termine la validación de la ficha.')
  else if (!resumen) motivosBloqueoPago.push('No se pudo verificar la ficha de matrícula.')
  else if (resumen.estado !== 'activa') {
    motivosBloqueoPago.push(`La reserva debe estar activa; su estado actual es «${resumen.estado}».`)
  }
  const puedeContinuarAPago = Boolean(reserva)
    && segundosRestantes > 0
    && fichaCompleta
    && !catalogosLoading
    && !catalogosError
    && tiposDocumento.length > 0
    && documentosObligatoriosFaltantes.length === 0
    && !fichaModificada
    && !fichaSoloLectura

  const seleccionarNivel = (newLevel: string) => {
    if (reserva) return
    setNivel(newLevel)
    setSelecciones({})
    setNotice(null)
    setReservaVencida(false)
    setActionError(null)
  }

  const confirmarSeleccion = async () => {
    if (!seleccionCompleta) return
    if (reserva) {
      setEtapa('documentos')
      return
    }

    setCreatingReservation(true)
    setActionError(null)
    setNotice(null)
    const pending = pendingRequest.current
    const idempotencyKey = pending
      && pending.nivel === nivel
      && subjects.every((subject) => pending.selecciones[subject] === selecciones[subject])
      ? pending.claveIdempotencia
      : crypto.randomUUID()
    const request: SolicitudPendiente = {
      nivel,
      selecciones: { ...selecciones },
      claveIdempotencia: idempotencyKey,
    }
    pendingRequest.current = request

    try {
      localStorage.setItem(PENDING_STORAGE_KEY, JSON.stringify(request))
      const selections = subjects.map((asignatura) => ({
        asignatura,
        horario_id: selecciones[asignatura].split('\u0000')[1],
      }))
      const response = await fetch('/api/matricula/reservas', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nivel,
          clave_idempotencia: idempotencyKey,
          selecciones: selections,
        }),
        cache: 'no-store',
      })
      const result: unknown = await response.json()

      if (!response.ok || !isRecord(result)) {
        if (response.status < 500) {
          localStorage.removeItem(PENDING_STORAGE_KEY)
          pendingRequest.current = null
          if (reservationToRecover.current && response.status === 409) {
            localStorage.removeItem(FLOW_STORAGE_KEY)
            reservationToRecover.current = null
            setRecuperandoReserva(false)
            setReservaVencida(true)
            setNotice('La reserva anterior venció o terminó. Puedes modificar la selección y comenzar otra.')
          }
        }
        setActionError(isRecord(result) && typeof result.error === 'string'
          ? result.error
          : 'No se pudo crear la reserva. Intenta nuevamente.')
        return
      }

      const remaining = Number(result.segundos_restantes)
      if (
        typeof result.reserva_id !== 'string'
        || typeof result.vence_en !== 'string'
        || !Number.isInteger(remaining)
        || remaining <= 0
      ) {
        setActionError('El servidor no devolvió una reserva vigente. Actualiza la página e inténtalo nuevamente.')
        return
      }

      const activeReservation: ReservaActiva = {
        id: result.reserva_id,
        expiresAt: result.vence_en,
        idempotencyKey,
        deadline: performance.now() + remaining * 1000,
      }
      setReserva(activeReservation)
      setReservaVencida(false)
      setRecuperandoReserva(false)
      setEtapa('documentos')
      reservationToRecover.current = null
      pendingRequest.current = null
      localStorage.removeItem(PENDING_STORAGE_KEY)
    } catch (reservationError) {
      console.error('No se pudo completar la solicitud de reserva:', reservationError)
      setActionError('No pudimos confirmar el resultado. Puedes reintentar; se usará la misma clave para evitar duplicados.')
    } finally {
      setCreatingReservation(false)
    }
  }

  const continuarAPago = () => {
    if (!puedeContinuarAPago) return
    setEtapa('pago')
  }

  const iniciarPagoFlow = async () => {
    if (!reserva || !puedeContinuarAPago || iniciandoPago || segundosRestantes <= 0) return

    setIniciandoPago(true)
    setActionError(null)
    try {
      for (let intento = 0; intento < 2; intento += 1) {
        const response = await fetch(`/api/matricula/reservas/${reserva.id}/pago`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({}),
          cache: 'no-store',
        })
        const result: unknown = await response.json()

        if (
          response.status === 409
          && isRecord(result)
          && result.codigo === 'reintentar'
          && intento === 0
        ) {
          continue
        }

        if (!response.ok || !isRecord(result) || typeof result.redirectUrl !== 'string') {
          setActionError(isRecord(result) && typeof result.error === 'string'
            ? result.error
            : 'No pudimos iniciar el pago. Intenta nuevamente.')
          return
        }

        window.location.assign(result.redirectUrl)
        return
      }
    } catch (paymentError) {
      console.error('No se pudo iniciar el pago con Flow:', paymentError)
      setActionError('No pudimos conectar con el servicio de pago. Intenta nuevamente.')
    } finally {
      setIniciandoPago(false)
    }
  }

  const actualizarCampoFicha = (campo: Exclude<keyof FichaMatricula, 'consentimiento'>, valor: string) => {
    setFicha((actual) => ({ ...actual, [campo]: valor }))
    setFichaModificada(true)
    setMensajeFicha(null)
    setErrorFicha(null)
  }

  const guardarFicha = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!reserva || fichaSoloLectura) return

    setGuardandoFicha(true)
    setMensajeFicha(null)
    setErrorFicha(null)
    try {
      const response = await fetch(`/api/matricula/reservas/${reserva.id}/datos`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accion: 'guardar', datos: ficha }),
        cache: 'no-store',
      })
      const result: unknown = await response.json()
      if (!response.ok || !isRecord(result)) {
        const message = isRecord(result) && typeof result.error === 'string'
          ? result.error
          : 'No se pudo guardar la ficha. Intenta nuevamente.'
        const campo = isRecord(result) && typeof result.campo === 'string'
          ? result.campo
          : null
        setErrorFicha({ mensaje: message, campo })
        return
      }

      setMensajeFicha(typeof result.mensaje === 'string'
        ? result.mensaje
        : 'Ficha guardada correctamente.')
      setFichaModificada(false)
      setResumenRefresh((current) => current + 1)
    } catch {
      console.error('No se pudo guardar la ficha de matrícula.')
      setErrorFicha({
        mensaje: 'No pudimos conectar con el servicio de matrícula. Intenta nuevamente.',
        campo: null,
      })
    } finally {
      setGuardandoFicha(false)
    }
  }

  const subirDocumento = async (tipo: TipoDocumentoMatricula, file: File) => {
    if (!reserva || fichaSoloLectura) return

    const archivosActuales = resumen?.documentos.filter((documento) => documento.tipo === tipo.codigo).length ?? 0
    if (archivosActuales >= tipo.max_archivos) {
      setErroresDocumento((actual) => ({
        ...actual,
        [tipo.codigo]: `Este tipo de documento permite hasta ${tipo.max_archivos} archivos.`,
      }))
      return
    }
    if (!['application/pdf', 'image/jpeg', 'image/png'].includes(file.type)) {
      setErroresDocumento((actual) => ({
        ...actual,
        [tipo.codigo]: 'El archivo debe ser PDF, JPG o PNG.',
      }))
      return
    }
    if (file.size < 1 || file.size > 10 * 1024 * 1024) {
      setErroresDocumento((actual) => ({
        ...actual,
        [tipo.codigo]: 'El archivo debe pesar entre 1 byte y 10 MB.',
      }))
      return
    }

    setSubiendoTipoDocumento(tipo.codigo)
    setErroresDocumento((actual) => ({ ...actual, [tipo.codigo]: '' }))
    setMensajesDocumento((actual) => ({ ...actual, [tipo.codigo]: '' }))

    try {
      const prepararResponse = await fetch(`/api/matricula/reservas/${reserva.id}/documentos`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accion: 'preparar',
          tipo: tipo.codigo,
          tamano: file.size,
          mime: file.type,
        }),
        cache: 'no-store',
      })
      const preparacion: unknown = await prepararResponse.json()
      if (
        !prepararResponse.ok
        || !isRecord(preparacion)
        || typeof preparacion.ruta !== 'string'
        || typeof preparacion.token !== 'string'
      ) {
        const message = isRecord(preparacion) && typeof preparacion.error === 'string'
          ? preparacion.error
          : 'No se pudo preparar la subida del archivo.'
        setErroresDocumento((actual) => ({ ...actual, [tipo.codigo]: message }))
        return
      }

      const { error: uploadError } = await getSupabaseClient()
        .storage
        .from('documentos-matricula')
        .uploadToSignedUrl(preparacion.ruta, preparacion.token, file, {
          contentType: file.type,
        })
      if (uploadError) {
        console.error('Falló la carga firmada del documento:', { statusCode: uploadError.statusCode })
        setErroresDocumento((actual) => ({
          ...actual,
          [tipo.codigo]: 'No se pudo subir el archivo. Intenta nuevamente.',
        }))
        return
      }

      const registrarResponse = await fetch(`/api/matricula/reservas/${reserva.id}/documentos`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accion: 'registrar',
          ruta: preparacion.ruta,
          nombre: file.name,
        }),
        cache: 'no-store',
      })
      const registro: unknown = await registrarResponse.json()
      if (!registrarResponse.ok || !isRecord(registro)) {
        const message = isRecord(registro) && typeof registro.error === 'string'
          ? registro.error
          : 'No se pudo registrar el documento. Intenta nuevamente.'
        setErroresDocumento((actual) => ({ ...actual, [tipo.codigo]: message }))
        return
      }

      setMensajesDocumento((actual) => ({
        ...actual,
        [tipo.codigo]: 'Archivo subido correctamente.',
      }))
      setResumenRefresh((current) => current + 1)
    } catch {
      console.error('No se pudo completar la subida del documento.')
      setErroresDocumento((actual) => ({
        ...actual,
        [tipo.codigo]: 'No pudimos conectar con el servicio de documentos. Intenta nuevamente.',
      }))
    } finally {
      setSubiendoTipoDocumento(null)
    }
  }

  const quitarDocumento = async (documento: DocumentoSubido) => {
    if (!reserva || fichaSoloLectura) return

    setEliminandoDocumentoId(documento.id)
    setErroresDocumento((actual) => ({ ...actual, [documento.tipo]: '' }))
    setMensajesDocumento((actual) => ({ ...actual, [documento.tipo]: '' }))
    try {
      const response = await fetch(`/api/matricula/reservas/${reserva.id}/documentos`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accion: 'eliminar',
          documento_id: documento.id,
        }),
        cache: 'no-store',
      })
      const result: unknown = await response.json()
      if (!response.ok || !isRecord(result)) {
        const message = isRecord(result) && typeof result.error === 'string'
          ? result.error
          : 'No se pudo quitar el documento. Intenta nuevamente.'
        setErroresDocumento((actual) => ({ ...actual, [documento.tipo]: message }))
        return
      }

      setMensajesDocumento((actual) => ({
        ...actual,
        [documento.tipo]: 'Documento quitado.',
      }))
      setResumenRefresh((current) => current + 1)
    } catch {
      console.error('No se pudo quitar el documento de matrícula.')
      setErroresDocumento((actual) => ({
        ...actual,
        [documento.tipo]: 'No pudimos conectar con el servicio de documentos. Intenta nuevamente.',
      }))
    } finally {
      setEliminandoDocumentoId(null)
    }
  }

  const renderCampoTexto = (
    campo: Exclude<keyof FichaMatricula, 'consentimiento'>,
    etiqueta: string,
    tipo: 'text' | 'email' | 'date' | 'tel' = 'text',
    requerido = true,
  ) => (
    <label htmlFor={campo} className="block text-sm font-semibold">
      {etiqueta}
      <input
        id={campo}
        name={campo}
        type={tipo}
        required={requerido}
        value={ficha[campo]}
        onChange={(event) => actualizarCampoFicha(campo, event.target.value)}
        disabled={fichaSoloLectura || guardandoFicha}
        aria-invalid={errorFicha?.campo === campo}
        aria-describedby={errorFicha?.campo === campo ? `${campo}-error` : undefined}
        className="mt-2 w-full rounded-xl border border-slate-300 bg-white p-3 text-sm font-normal disabled:bg-slate-100"
      />
      {errorFicha?.campo === campo && (
        <span id={`${campo}-error`} className="mt-1 block text-xs font-medium text-[#9F3030]">
          {errorFicha.mensaje}
        </span>
      )}
    </label>
  )

  const renderCampoSeleccion = (
    campo: 'estudiante_tipo_id' | 'apoderado_tipo_id',
    etiqueta: string,
    opciones: string[],
  ) => (
    <label htmlFor={campo} className="block text-sm font-semibold">
      {etiqueta}
      <select
        id={campo}
        name={campo}
        value={ficha[campo]}
        onChange={(event) => actualizarCampoFicha(campo, event.target.value)}
        disabled={fichaSoloLectura || guardandoFicha}
        aria-invalid={errorFicha?.campo === campo}
        aria-describedby={errorFicha?.campo === campo ? `${campo}-error` : undefined}
        className="mt-2 w-full rounded-xl border border-slate-300 bg-white p-3 text-sm font-normal disabled:bg-slate-100"
      >
        {opciones.map((opcion) => (
          <option key={opcion} value={opcion}>
            {opcion === 'PASAPORTE' ? 'Pasaporte' : opcion}
          </option>
        ))}
      </select>
      {errorFicha?.campo === campo && (
        <span id={`${campo}-error`} className="mt-1 block text-xs font-medium text-[#9F3030]">
          {errorFicha.mensaje}
        </span>
      )}
    </label>
  )

  const cancelarProceso = async () => {
    const reservationId = reserva?.id ?? reservationToRecover.current
    if (!window.confirm(reservationId
      ? '¿Quieres cancelar la reserva y liberar los cupos apartados?'
      : '¿Quieres borrar la selección actual? Todavía no hay una reserva creada.')) return

    if (reservationId) {
      try {
        const response = await fetch(`/api/matricula/reservas/${reservationId}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ accion: 'cancelar' }),
          cache: 'no-store',
        })
        const result: unknown = await response.json()
        if (!response.ok) {
          setActionError(isRecord(result) && typeof result.error === 'string'
            ? result.error
            : 'No se pudo cancelar la reserva. La selección se mantiene.')
          return
        }
      } catch (cancelError) {
        console.error('No se pudo cancelar la reserva:', cancelError)
        setActionError('No pudimos confirmar la cancelación. La reserva se mantiene y debes intentarlo nuevamente.')
        return
      }
    }

    try {
      localStorage.removeItem(FLOW_STORAGE_KEY)
      localStorage.removeItem(PENDING_STORAGE_KEY)
    } catch (storageError) {
      console.error('No se pudo limpiar el estado local de matrícula:', storageError)
    }
    pendingRequest.current = null
    reservationToRecover.current = null
    setRecuperandoReserva(false)
    setReserva(null)
    setReservaVencida(false)
    setSelecciones({})
    setEtapa('seleccion')
    setError(null)
    setActionError(null)
    setNotice(reservationId
      ? 'La reserva fue cancelada y los cupos quedaron liberados.'
      : 'Se borró la selección de esta página. No había una reserva que cancelar.')
    if (reservationId) void cargarBloques()
  }

  return (
    <main className="min-h-screen bg-[#EAF2F8] px-4 py-10 text-[#1A2C42] sm:px-6 lg:px-8">
      <div className="mx-auto max-w-5xl">
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-sm font-semibold text-[#4B8ECB] transition-colors hover:text-[#1A2C42]"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Volver al inicio
        </Link>

        <section className="mt-8 rounded-3xl bg-white p-6 shadow-sm sm:p-10">
          <div className="mx-auto max-w-3xl text-center">
            <span className="inline-flex items-center gap-2 rounded-full bg-[#F5D372]/30 px-4 py-2 text-xs font-bold uppercase tracking-wide text-[#1A2C42]">
              <BookOpenCheck className="h-4 w-4" aria-hidden="true" />
              Matrícula 2027
            </span>
            <h1 className="mt-5 text-3xl font-extrabold tracking-tight sm:text-4xl">
              {etapa === 'requisitos'
                ? 'Antes de empezar'
                : etapa === 'seleccion'
                ? 'Selecciona los horarios de tu estudiante'
                : etapa === 'documentos'
                  ? 'Ficha y documentos'
                  : etapa === 'confirmada'
                    ? 'Matrícula confirmada'
                    : 'Confirmación y pago'}
            </h1>
            <p className="mt-4 text-sm leading-6 text-[var(--brand-subtext)] sm:text-base">
              {etapa === 'requisitos'
                ? 'Revisa lo que necesitarás antes de elegir horarios.'
                : etapa === 'seleccion'
                ? 'Elige un horario para cada asignatura obligatoria. Las secciones equivalentes del mismo ramo y horario se muestran agrupadas.'
                : etapa === 'documentos'
                  ? 'Completa la ficha y adjunta los documentos obligatorios para continuar al pago.'
                  : etapa === 'confirmada'
                    ? 'El pago se confirmó correctamente.'
                    : 'Revisa los horarios y valores antes de pagar la matrícula con tarjeta.'}
            </p>
            <div
              role="status"
              className="mt-6 rounded-2xl border border-[#5B9CD8]/30 bg-[#5B9CD8]/10 p-4 text-sm font-medium text-[#1A2C42]"
            >
              {etapa === 'confirmada'
                ? notice
                : <>Los cupos consideran matrículas confirmadas y reservas temporales vigentes.
                    {reserva
                      ? ` Reserva creada y persistida. Tiempo restante: ${formatTime(segundosRestantes)}.`
                      : reservaVencida
                        ? ' La reserva anterior venció; sus cupos ya no están apartados.'
                        : ' La selección no aparta cupos hasta crear una reserva.'}
                  </>}
            </div>
          </div>

          {loading || !restauracionCompleta ? (
            <div className="flex items-center justify-center gap-3 py-16 text-sm text-[var(--brand-subtext)]" role="status">
              <RefreshCw className="h-5 w-5 animate-spin" aria-hidden="true" />
              Cargando horarios...
            </div>
          ) : error && etapa !== 'requisitos' ? (
            <div className="mx-auto mt-10 max-w-2xl rounded-2xl border border-[#E96A6A]/30 bg-[#E96A6A]/10 p-5 text-center" role="alert">
              <p className="font-semibold text-[#9F3030]">{error}</p>
              <button
                type="button"
                onClick={() => void cargarBloques()}
                className="mt-4 inline-flex items-center gap-2 rounded-xl bg-[#5B9CD8] px-4 py-2.5 text-sm font-bold text-white transition-colors hover:bg-[#4B8ECB]"
              >
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                Reintentar
              </button>
            </div>
          ) : etapa === 'confirmada' ? (
            <section className="mx-auto mt-10 max-w-3xl rounded-2xl border border-[#5B9CD8]/30 bg-[#5B9CD8]/10 p-6 text-center sm:p-8">
              <CheckCircle2 className="mx-auto h-10 w-10 text-[#3D7A56]" aria-hidden="true" />
              <h2 className="mt-4 text-xl font-bold">¡Matrícula confirmada!</h2>
              <p className="mt-3 text-sm leading-6 text-[var(--brand-subtext)]">
                Enviamos al correo del apoderado un enlace para crear la contraseña. El usuario para iniciar sesión será el correo del estudiante.
              </p>
            </section>
          ) : etapa === 'requisitos' ? (
            <section className="mx-auto mt-10 max-w-3xl" aria-labelledby="requisitos-title">
              <div className="space-y-6 rounded-2xl border border-slate-200 bg-[#F8FBFD] p-6 sm:p-8">
                <div>
                  <h2 id="requisitos-title" className="text-lg font-bold">Documentos obligatorios</h2>
                  <p className="mt-2 text-sm text-[var(--brand-subtext)]">
                    Debes adjuntarlos durante la matrícula para continuar al pago.
                  </p>
                  {catalogosLoading ? (
                    <p className="mt-3 text-sm text-[var(--brand-subtext)]">Cargando requisitos...</p>
                  ) : catalogosError ? (
                    <div className="mt-3" role="alert">
                      <p className="text-sm font-semibold text-[#9F3030]">{catalogosError}</p>
                      <button
                        type="button"
                        onClick={() => void cargarCatalogos()}
                        className="mt-3 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold"
                      >
                        Reintentar
                      </button>
                    </div>
                  ) : (
                    <ul className="mt-3 space-y-3">
                      {tiposDocumento.map((documento) => (
                        <li key={documento.codigo} className="rounded-xl bg-white p-4 text-sm">
                          <span className="font-semibold">{documento.nombre}</span>
                          <span className="ml-2 rounded-full bg-slate-100 px-2 py-1 text-xs font-semibold text-[var(--brand-subtext)]">
                            {documento.obligatorio ? 'Obligatorio' : 'Opcional'}
                          </span>
                          {documento.ayuda && (
                            <p className="mt-1 text-[var(--brand-subtext)]">{documento.ayuda}</p>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div>
                  <h2 className="text-lg font-bold">Datos que te pediremos</h2>
                  <ul className="mt-3 grid gap-2 text-sm sm:grid-cols-3">
                    <li className="rounded-xl bg-white p-4">Estudiante: identificación, nacimiento, nacionalidad, colegio y correo.</li>
                    <li className="rounded-xl bg-white p-4">Apoderado: identificación, dirección, comuna, correo y teléfono.</li>
                    <li className="rounded-xl bg-white p-4">Contacto de emergencia: nombre, teléfono y parentesco opcional.</li>
                  </ul>
                </div>

                <div>
                  <h2 className="text-lg font-bold">Medio de pago</h2>
                  <p className="mt-2 text-sm text-[var(--brand-subtext)]">
                    La matrícula se paga ahora con tarjeta de débito o crédito.
                  </p>
                </div>

                <div>
                  <h2 className="text-lg font-bold">Valores por nivel</h2>
                  {catalogosLoading ? (
                    <p className="mt-3 text-sm text-[var(--brand-subtext)]">Cargando valores...</p>
                  ) : arancelesAgrupados.length === 0 ? (
                    <p className="mt-3 text-sm text-[var(--brand-subtext)]">No hay valores publicados.</p>
                  ) : (
                    <ul className="mt-3 grid gap-3 sm:grid-cols-2">
                      {arancelesAgrupados.map((grupo) => (
                        <li key={grupo.id} className="rounded-xl bg-white p-4 text-sm">
                          <h3 className="font-bold">{grupo.nombre}</h3>
                          {grupo.valores.map((arancel) => (
                            <div key={`${arancel.matricula_clp}-${arancel.arancel_clp}`}>
                              {grupo.valores.length > 1 && (
                                <p className="mt-2 text-xs text-[var(--brand-subtext)]">
                                  Aplica a: {arancel.niveles.join(', ')}
                                </p>
                              )}
                              <p className="mt-2">
                                Matrícula (se paga ahora): <strong>{formatClp(arancel.matricula_clp)}</strong>
                              </p>
                              <p className="mt-1">
                                Arancel anual (se paga en enero): <strong>{formatClp(arancel.arancel_clp)}</strong>
                              </p>
                              <p className="mt-1 text-[var(--brand-subtext)]">
                                Al contado o en cuotas con tarjeta de crédito.
                              </p>
                            </div>
                          ))}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <p className="rounded-xl border border-[#F5D372]/70 bg-[#F5D372]/20 p-4 text-sm leading-6">
                  Al elegir los horarios, tus cupos quedan apartados por un tiempo limitado para completar la ficha y pagar. Debes adjuntar los documentos obligatorios para continuar a Flow.
                </p>

                <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
                  <button
                    type="button"
                    onClick={() => setEtapa('seleccion')}
                    disabled={catalogosLoading || Boolean(catalogosError) || tiposDocumento.length === 0 || aranceles.length === 0}
                    className="rounded-xl bg-[#5B9CD8] px-5 py-3 text-sm font-bold text-white transition-colors hover:bg-[#4B8ECB] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Tengo todo, continuar
                  </button>
                </div>
              </div>
            </section>
          ) : bloques.length === 0 ? (
            <div className="mx-auto mt-10 max-w-2xl rounded-2xl border border-slate-200 bg-[#F8FBFD] p-6 text-center">
              <ShieldAlert className="mx-auto h-8 w-8 text-[#F5D372]" aria-hidden="true" />
              <p className="mt-3 font-semibold">Aún no hay horarios publicados.</p>
              <p className="mt-1 text-sm text-[var(--brand-subtext)]">Vuelve a revisar más adelante.</p>
            </div>
          ) : etapa === 'pago' ? (
            <section className="mx-auto mt-10 max-w-3xl" aria-labelledby="pago-title">
              <div className="rounded-2xl border border-slate-200 bg-[#F8FBFD] p-6 sm:p-8">
                <div className="flex items-start gap-4">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#5B9CD8]/10 text-[#4B8ECB]">
                    <Clock3 className="h-6 w-6" aria-hidden="true" />
                  </span>
                  <div>
                    <h2 id="pago-title" className="text-lg font-bold">Resumen y pago de matrícula</h2>
                    <p className="mt-2 text-sm leading-6 text-[var(--brand-subtext)]">
                      La matrícula se paga ahora. El arancel anual se paga en enero, al contado o en cuotas.
                    </p>
                  </div>
                </div>

                <div className="mt-6 rounded-xl border border-slate-200 bg-white p-5">
                  <p className="text-sm"><span className="font-semibold">Nivel:</span> {resumen?.nivel ?? nivel}</p>
                  <h3 className="mt-5 font-bold">Cinco ramos y sus horarios</h3>
                  <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                    {subjects.map((subject) => {
                      const selectedKey = selecciones[subject]
                      const selectedOption = (opcionesPorAsignatura[subject] ?? [])
                        .find((option) => option.key === selectedKey)
                      return (
                        <li key={subject} className="rounded-lg bg-[#F8FBFD] p-3 text-sm">
                          <span className="font-semibold">{subject}:</span>{' '}
                          {selectedOption?.horario ?? 'Sin selección'}
                        </li>
                      )
                    })}
                  </ul>
                  <p className="mt-5 text-sm">
                    Matrícula: <strong>{resumen ? formatClp(resumen.matricula_clp) : 'Cargando valor…'}</strong>
                  </p>
                  <p className="mt-1 text-sm">
                    Arancel anual: <strong>{typeof arancelAnual === 'number'
                      ? formatClp(arancelAnual)
                      : 'No disponible'}</strong>, se paga en enero (contado o cuotas)
                  </p>
                </div>

                <div role="status" className="mt-6 rounded-xl border border-[#F5D372]/70 bg-[#F5D372]/20 p-4 text-sm">
                  {reserva
                    ? `Tu reserva vence a las ${new Date(reserva.expiresAt).toLocaleTimeString('es-CL')}. Quedan ${formatTime(segundosRestantes)}. Si no completas el pago, se liberará automáticamente al vencer.`
                    : 'No hay una reserva vigente para iniciar el pago.'}
                </div>

                <div className="mt-8 flex flex-col-reverse gap-3 sm:flex-row sm:justify-between">
                  <button
                    type="button"
                    onClick={() => setEtapa('documentos')}
                    className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-bold text-[#1A2C42] transition-colors hover:bg-slate-50"
                  >
                    <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                    Volver a documentos
                  </button>
                  <button
                    type="button"
                    onClick={() => void iniciarPagoFlow()}
                    disabled={
                      !reserva
                      || !resumen
                      || resumen.matricula_clp <= 0
                      || segundosRestantes <= 0
                      || !puedeContinuarAPago
                      || iniciandoPago
                    }
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#5B9CD8] px-5 py-3 text-sm font-bold text-white transition-colors hover:bg-[#4B8ECB] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {iniciandoPago ? 'Conectando con Flow…' : 'Pagar con tarjeta (Flow)'}
                  </button>
                </div>
              </div>
            </section>
          ) : etapa === 'documentos' ? (
            <section className="mx-auto mt-10 max-w-3xl" aria-labelledby="documentos-title">
              <div className="rounded-2xl border border-slate-200 bg-[#F8FBFD] p-6 sm:p-8">
                <div className="flex items-start gap-4">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#5B9CD8]/10 text-[#4B8ECB]">
                    <FileText className="h-6 w-6" aria-hidden="true" />
                  </span>
                  <div>
                    <h2 id="documentos-title" className="text-lg font-bold">Parte 1: ficha del estudiante y apoderado</h2>
                    <p className="mt-2 text-sm leading-6 text-[var(--brand-subtext)]">
                      Completa los datos para gestionar la matrícula.
                    </p>
                  </div>
                </div>

                <div className="mt-6 rounded-xl border border-[#F5D372]/70 bg-[#F5D372]/20 p-4 text-sm">
                  {reserva
                    ? `Reserva ${resumen?.estado ?? 'vigente'}: ${reserva.id}. Tiempo restante: ${formatTime(segundosRestantes)}. El vencimiento persistido no se reinicia al volver o recargar.`
                    : 'No hay una reserva vigente; los cupos no están apartados.'}
                </div>

                {resumenLoading ? (
                  <p role="status" className="mt-6 text-sm text-[var(--brand-subtext)]">Cargando la ficha guardada...</p>
                ) : resumenError ? (
                  <div className="mt-6 rounded-xl border border-[#E96A6A]/30 bg-[#E96A6A]/10 p-4" role="alert">
                    <p className="text-sm font-semibold text-[#9F3030]">{resumenError}</p>
                    <button
                      type="button"
                      onClick={() => setResumenRefresh((current) => current + 1)}
                      className="mt-3 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold"
                    >
                      Reintentar
                    </button>
                  </div>
                ) : resumen ? (
                  <form onSubmit={guardarFicha} noValidate className="mt-8 space-y-8">
                    {resumen.estado !== 'activa' && (
                      <p role="status" className="rounded-xl border border-[#F5D372]/70 bg-[#F5D372]/20 p-4 text-sm">
                        La reserva está en estado «{resumen.estado}». La ficha queda en solo lectura.
                      </p>
                    )}

                    <div className="rounded-xl border border-slate-200 bg-white p-5">
                      <p className="text-sm font-semibold">Curso al que postula</p>
                      <p className="mt-2 rounded-lg bg-[#F8FBFD] p-3 text-sm">{resumen.nivel}</p>
                    </div>

                    <fieldset disabled={fichaSoloLectura || guardandoFicha} className="space-y-6">
                      <legend className="text-lg font-bold">Estudiante</legend>
                      <div className="grid gap-4 sm:grid-cols-2">
                        {renderCampoTexto('estudiante_nombre', 'Nombre completo')}
                        <div className="grid grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] gap-3">
                          {renderCampoSeleccion('estudiante_tipo_id', 'Tipo de documento', ['RUN', 'IPE', 'PASAPORTE'])}
                          {renderCampoTexto('estudiante_numero_id', 'Número de documento')}
                        </div>
                        {renderCampoTexto('estudiante_fecha_nacimiento', 'Fecha de nacimiento', 'date')}
                        {renderCampoTexto('estudiante_nacionalidad', 'Nacionalidad')}
                        {renderCampoTexto('estudiante_colegio_procedencia', 'Colegio de procedencia')}
                        <div>
                          {renderCampoTexto('estudiante_email', 'Correo electrónico', 'email')}
                          <p className="mt-1 text-xs text-[var(--brand-subtext)]">
                            Será su usuario para iniciar sesión. Debe ser distinto para cada estudiante.
                          </p>
                        </div>
                      </div>
                    </fieldset>

                    <fieldset disabled={fichaSoloLectura || guardandoFicha} className="space-y-6">
                      <legend className="text-lg font-bold">Apoderado</legend>
                      <div className="grid gap-4 sm:grid-cols-2">
                        {renderCampoTexto('apoderado_nombre', 'Nombre completo')}
                        <div className="grid grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] gap-3">
                          {renderCampoSeleccion('apoderado_tipo_id', 'Tipo de documento', ['RUN', 'IPA', 'PASAPORTE'])}
                          {renderCampoTexto('apoderado_numero_id', 'Número de documento')}
                        </div>
                        {renderCampoTexto('apoderado_direccion', 'Dirección exacta')}
                        {renderCampoTexto('apoderado_comuna', 'Comuna')}
                        {renderCampoTexto('apoderado_email', 'Correo electrónico', 'email')}
                        {renderCampoTexto('apoderado_telefono', 'Teléfono', 'tel')}
                      </div>
                      <p className="text-xs text-[var(--brand-subtext)]">
                        Aquí llegarán el comprobante de Flow y el enlace para crear la contraseña.
                      </p>
                    </fieldset>

                    <fieldset disabled={fichaSoloLectura || guardandoFicha} className="space-y-4">
                      <legend className="text-lg font-bold">Contacto de emergencia adicional</legend>
                      <div className="grid gap-4 sm:grid-cols-2">
                        {renderCampoTexto('emergencia_nombre', 'Nombre completo')}
                        {renderCampoTexto('emergencia_telefono', 'Teléfono', 'tel')}
                        {renderCampoTexto('emergencia_parentesco', 'Parentesco (opcional)', 'text', false)}
                      </div>
                    </fieldset>

                    <div className="rounded-xl border border-slate-200 bg-white p-5">
                      <h3 className="font-bold">Parte 2: documentos obligatorios</h3>
                      <p className="mt-2 text-sm text-[var(--brand-subtext)]">
                        Para continuar al pago debes adjuntar los documentos obligatorios. Se aceptan PDF, JPG o PNG de máximo 10 MB.
                      </p>
                      <div className="mt-4 space-y-4">
                        {tiposDocumento.map((tipo) => {
                          const archivos = resumen.documentos
                            .filter((documento) => documento.tipo === tipo.codigo)
                          const limiteAlcanzado = archivos.length >= tipo.max_archivos
                          return (
                            <article key={tipo.codigo} className="rounded-xl border border-slate-200 bg-[#F8FBFD] p-4">
                              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                                <div>
                                  <h4 className="font-semibold">
                                    {tipo.nombre}
                                    <span className="ml-2 rounded-full bg-slate-200 px-2 py-1 text-xs font-medium">
                                      {tipo.obligatorio ? 'Obligatorio' : 'Opcional'}
                                    </span>
                                  </h4>
                                  {tipo.ayuda && (
                                    <p className="mt-1 text-sm text-[var(--brand-subtext)]">{tipo.ayuda}</p>
                                  )}
                                  <p className="mt-1 text-xs text-[var(--brand-subtext)]">
                                    Archivos: {archivos.length} de {tipo.max_archivos}
                                  </p>
                                </div>
                                <div className="shrink-0">
                                  <input
                                    ref={(element) => {
                                      inputsDocumentoRef.current[tipo.codigo] = element
                                    }}
                                    type="file"
                                    accept="application/pdf,image/jpeg,image/png"
                                    className="sr-only"
                                    aria-label={tipo.obligatorio
                                      ? `${tipo.nombre} (obligatorio)`
                                      : tipo.nombre}
                                    aria-required={tipo.obligatorio}
                                    disabled={
                                      fichaSoloLectura
                                      || limiteAlcanzado
                                      || subiendoTipoDocumento !== null
                                      || eliminandoDocumentoId !== null
                                    }
                                    onChange={(event) => {
                                      const file = event.target.files?.[0]
                                      event.target.value = ''
                                      if (file) void subirDocumento(tipo, file)
                                    }}
                                  />
                                  <button
                                    type="button"
                                    onClick={() => inputsDocumentoRef.current[tipo.codigo]?.click()}
                                    disabled={
                                      fichaSoloLectura
                                      || limiteAlcanzado
                                      || subiendoTipoDocumento !== null
                                      || eliminandoDocumentoId !== null
                                    }
                                    className="rounded-lg bg-[#5B9CD8] px-4 py-2 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-50"
                                  >
                                    {subiendoTipoDocumento === tipo.codigo ? 'Subiendo…' : 'Subir archivo'}
                                  </button>
                                </div>
                              </div>

                              {archivos.length > 0 ? (
                                <ul className="mt-4 space-y-2">
                                  {archivos.map((documento) => (
                                    <li
                                      key={documento.id}
                                      className="flex flex-col gap-2 rounded-lg bg-white p-3 text-sm sm:flex-row sm:items-center sm:justify-between"
                                    >
                                      <span className="min-w-0 break-all">
                                        {documento.nombre_original}
                                        <span className="ml-2 text-xs text-[var(--brand-subtext)]">
                                          {formatFileSize(documento.tamano_bytes)}
                                        </span>
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() => void quitarDocumento(documento)}
                                        disabled={
                                          fichaSoloLectura
                                          || subiendoTipoDocumento !== null
                                          || eliminandoDocumentoId !== null
                                        }
                                        className="shrink-0 rounded-lg border border-[#E96A6A]/40 px-3 py-1.5 text-xs font-bold text-[#9F3030] disabled:cursor-not-allowed disabled:opacity-50"
                                      >
                                        {eliminandoDocumentoId === documento.id ? 'Quitando…' : 'Quitar'}
                                      </button>
                                    </li>
                                  ))}
                                </ul>
                              ) : (
                                <p className="mt-3 text-sm text-[var(--brand-subtext)]">Aún no hay archivos subidos.</p>
                              )}

                              {erroresDocumento[tipo.codigo] && (
                                <p role="alert" className="mt-3 text-sm font-semibold text-[#9F3030]">
                                  {erroresDocumento[tipo.codigo]}
                                </p>
                              )}
                              {mensajesDocumento[tipo.codigo] && (
                                <p role="status" className="mt-3 text-sm font-semibold text-[#3D7A56]">
                                  {mensajesDocumento[tipo.codigo]}
                                </p>
                              )}
                            </article>
                          )
                        })}
                      </div>
                    </div>

                    <fieldset disabled={fichaSoloLectura || guardandoFicha}>
                      <legend className="text-lg font-bold">Arancel anual (se paga en enero)</legend>
                      <div className="mt-3 grid gap-3 sm:grid-cols-2">
                        {[
                          { value: 'contado', label: 'Al contado' },
                          { value: 'cuotas', label: 'En cuotas con tarjeta de crédito' },
                        ].map((option) => (
                          <label key={option.value} className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 text-sm">
                            <input
                              type="radio"
                              name="forma_pago_arancel"
                              value={option.value}
                              checked={ficha.forma_pago_arancel === option.value}
                              onChange={(event) => actualizarCampoFicha('forma_pago_arancel', event.target.value)}
                            />
                            {option.label}
                          </label>
                        ))}
                      </div>
                      {errorFicha?.campo === 'forma_pago_arancel' && (
                        <p className="mt-2 text-xs font-medium text-[#9F3030]">{errorFicha.mensaje}</p>
                      )}
                    </fieldset>

                    <div>
                      <label className="flex items-start gap-3 text-sm leading-6">
                        <input
                          type="checkbox"
                          checked={ficha.consentimiento}
                          onChange={(event) => {
                            setFicha((actual) => ({ ...actual, consentimiento: event.target.checked }))
                            setFichaModificada(true)
                            setMensajeFicha(null)
                            setErrorFicha(null)
                          }}
                          disabled={fichaSoloLectura || guardandoFicha}
                          aria-invalid={errorFicha?.campo === 'consentimiento'}
                          aria-describedby={errorFicha?.campo === 'consentimiento' ? 'consentimiento-error' : undefined}
                          className="mt-1 h-4 w-4"
                        />
                        <span>
                          He leído y acepto los{' '}
                          <button
                            type="button"
                            onClick={(event) => {
                              event.preventDefault()
                              setTerminosAbierto(true)
                            }}
                            className="font-semibold text-[#4B8ECB] underline"
                          >
                            Términos y Condiciones
                          </button>{' '}
                          y autorizo a Colegio Virtual Esencia a usar estos datos y documentos solo para gestionar la matrícula y la cuenta del estudiante.
                        </span>
                      </label>
                      <TerminosModal
                        abierto={terminosAbierto}
                        onCerrar={() => setTerminosAbierto(false)}
                        onAceptar={
                          fichaSoloLectura || guardandoFicha
                            ? undefined
                            : () => {
                                setFicha((actual) => ({ ...actual, consentimiento: true }))
                                setFichaModificada(true)
                                setMensajeFicha(null)
                                setErrorFicha(null)
                              }
                        }
                      />
                      {errorFicha?.campo === 'consentimiento' && (
                        <p id="consentimiento-error" className="mt-2 text-xs font-medium text-[#9F3030]">
                          {errorFicha.mensaje}
                        </p>
                      )}
                    </div>

                    {errorFicha && (
                      <p role="alert" className="rounded-xl border border-[#E96A6A]/30 bg-[#E96A6A]/10 p-4 text-sm font-semibold text-[#9F3030]">
                        {errorFicha.mensaje}
                      </p>
                    )}
                    {mensajeFicha && (
                      <p role="status" className="rounded-xl border border-[#5B9CD8]/30 bg-[#5B9CD8]/10 p-4 text-sm font-semibold">
                        {mensajeFicha}
                      </p>
                    )}

                    {!puedeContinuarAPago && (
                      <div role="status" className="rounded-xl border border-[#F5D372]/70 bg-[#F5D372]/20 p-4 text-sm">
                        <p className="font-semibold">Para habilitar «Continuar a pago»:</p>
                        <ul className="mt-2 list-disc space-y-1 pl-5">
                          {motivosBloqueoPago.map((motivo) => <li key={motivo}>{motivo}</li>)}
                        </ul>
                        {documentosObligatoriosFaltantes.length > 0 && (
                          <p className="mt-2">Adjunta todos los documentos obligatorios para continuar a Flow.</p>
                        )}
                      </div>
                    )}

                    <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-between">
                      <button
                        type="submit"
                        disabled={fichaSoloLectura || guardandoFicha || !fichaModificada}
                        className="rounded-xl border border-[#5B9CD8] bg-white px-5 py-3 text-sm font-bold text-[#1A2C42] disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {guardandoFicha ? 'Guardando...' : 'Guardar ficha'}
                      </button>
                      <button
                        type="button"
                        onClick={continuarAPago}
                        disabled={!puedeContinuarAPago || resumenLoading}
                        className="rounded-xl bg-[#5B9CD8] px-5 py-3 text-sm font-bold text-white transition-colors hover:bg-[#4B8ECB] disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        Continuar a pago
                      </button>
                    </div>
                  </form>
                ) : null}

                <div className="mt-8 flex flex-col-reverse gap-3 sm:flex-row sm:justify-between">
                  <button
                    type="button"
                    onClick={() => setEtapa('seleccion')}
                    className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-bold text-[#1A2C42] transition-colors hover:bg-slate-50"
                  >
                    <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                    Volver a horarios
                  </button>
                  <div className="flex flex-col gap-3 sm:flex-row">
                    {resumen?.estado !== 'pago_pendiente' && (
                      <button
                        type="button"
                        onClick={cancelarProceso}
                        className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#E96A6A]/40 px-5 py-3 text-sm font-bold text-[#9F3030] transition-colors hover:bg-[#E96A6A]/10"
                      >
                        <X className="h-4 w-4" aria-hidden="true" />
                        Cancelar
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div className="mt-6 rounded-2xl border border-slate-200 p-5">
                <h3 className="font-bold">Resumen de horarios elegidos</h3>
                <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                  {subjects.map((subject) => {
                    const selectedKey = selecciones[subject]
                    const selectedOption = (opcionesPorAsignatura[subject] ?? [])
                      .find((option) => option.key === selectedKey)
                    return (
                      <li key={subject} className="rounded-lg bg-[#F8FBFD] p-3 text-sm">
                        <span className="font-semibold">{subject}:</span>{' '}
                        {selectedOption?.horario ?? 'Sin selección'}
                      </li>
                    )
                  })}
                </ul>
              </div>
            </section>
          ) : (
            <>
              <div className="mx-auto mt-10 max-w-sm">
                <label htmlFor="nivel" className="mb-2 block text-sm font-bold">
                  Nivel del estudiante
                </label>
                <select
                  id="nivel"
                  value={nivel}
                  onChange={(event) => seleccionarNivel(event.target.value)}
                  disabled={Boolean(reserva) || recuperandoReserva}
                  className="w-full rounded-xl border border-slate-300 bg-[#F8FBFD] p-3 text-sm"
                >
                  {niveles.map((option) => <option key={option} value={option}>{option}</option>)}
                </select>
              </div>

              {(reserva || recuperandoReserva) && (
                <p role="status" className="mx-auto mt-4 max-w-2xl rounded-xl border border-[#F5D372]/70 bg-[#F5D372]/20 p-4 text-sm">
                  Volver conserva la reserva y su TTL. Para cambiar horarios, cancela esta reserva y comienza otra; el sistema no tiene una operación que cambie sus bloques manteniendo el mismo vencimiento.
                </p>
              )}

              <div className="mt-10 space-y-8">
                {subjects.map((subject) => {
                  const options = opcionesPorAsignatura[subject] ?? []

                  return (
                    <fieldset key={subject} className="border-t border-slate-200 pt-6">
                      <legend className="px-2 text-lg font-bold">{subject}</legend>
                      {options.length === 0 ? (
                        <p className="mt-3 rounded-xl bg-[#F8FBFD] p-4 text-sm text-[var(--brand-subtext)]">
                          No hay horarios publicados para esta asignatura y nivel.
                        </p>
                      ) : (
                        <div role="radiogroup" className="mt-4 grid gap-3 md:grid-cols-2">
                          {options.map((option) => {
                            const full = option.cuposDisponibles === 0
                            const selected = selecciones[subject] === option.key
                            const horarioYaSeleccionado = !selected && subjects.some((otherSubject) => {
                              if (otherSubject === subject) return false

                              const selectedOption = (opcionesPorAsignatura[otherSubject] ?? [])
                                .find((candidate) => candidate.key === selecciones[otherSubject])

                              return selectedOption !== undefined
                                && horariosSeCruzan(selectedOption.horario, option.horario)
                            })

                            return (
                              <button
                                type="button"
                                role="radio"
                                key={option.key}
                                aria-checked={selected}
                                disabled={Boolean(reserva) || recuperandoReserva || (full && !selected) || horarioYaSeleccionado}
                                onClick={() => {
                                  setSelecciones((current) => {
                                    if (current[subject] === option.key) {
                                      const next = { ...current }
                                      delete next[subject]
                                      return next
                                    }

                                    return { ...current, [subject]: option.key }
                                  })
                                  setNotice(null)
                                  setActionError(null)
                                }}
                                className={`flex cursor-pointer gap-3 rounded-2xl border p-4 text-left transition-colors ${
                                  selected
                                    ? 'border-[#4B8ECB] bg-[#5B9CD8]/10'
                                    : 'border-slate-200 hover:border-[#5B9CD8]/60'
                                } ${(Boolean(reserva) || recuperandoReserva || ((full || horarioYaSeleccionado) && !selected)) ? 'cursor-not-allowed opacity-70' : ''}`}
                              >
                                <span
                                  aria-hidden="true"
                                  className={`mt-1 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
                                    selected ? 'border-[#4B8ECB]' : 'border-slate-400'
                                  }`}
                                >
                                  {selected && <span className="h-2 w-2 rounded-full bg-[#4B8ECB]" />}
                                </span>
                                <span className="min-w-0 flex-1">
                                  <span className="block font-semibold">{option.horario}</span>
                                  <span className={`mt-2 block text-xs font-semibold ${full ? 'text-[#9F3030]' : 'text-[#3D7A56]'}`}>
                                    Quedan {option.cuposDisponibles} cupos libres
                                  </span>
                                  <span className="mt-1 block text-xs text-[var(--brand-subtext)]">
                                    Cupos calculados al momento; se vuelven a validar al reservar.
                                  </span>
                                  {horarioYaSeleccionado && (
                                    <span className="mt-1 block text-xs text-[#9F3030]">
                                      Este horario se cruza con otro ramo seleccionado.
                                    </span>
                                  )}
                                  {full && (
                                    <span className="mt-1 block text-xs text-[var(--brand-subtext)]">
                                      Puedes volver a revisar en 5 a 10 minutos; no se garantiza que se libere un cupo.
                                    </span>
                                  )}
                                </span>
                              </button>
                            )
                          })}
                        </div>
                      )}
                    </fieldset>
                  )
                })}
              </div>

              <div className="mt-10 rounded-2xl border border-slate-200 bg-[#F8FBFD] p-5">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-sm text-[var(--brand-subtext)]">
                    Asignaturas seleccionadas: <strong className="text-[#1A2C42]">{Object.keys(selecciones).length} de {subjects.length}</strong>
                  </p>
                  <button
                    type="button"
                    onClick={confirmarSeleccion}
                    disabled={!seleccionCompleta || creatingReservation}
                    className="rounded-xl bg-[#5B9CD8] px-5 py-3 text-sm font-bold text-white transition-colors hover:bg-[#4B8ECB] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {creatingReservation
                      ? 'Creando reserva...'
                      : reserva
                        ? 'Volver a documentos'
                        : recuperandoReserva
                          ? 'Recuperar reserva'
                          : 'Reservar y continuar'}
                  </button>
                </div>
                <div className="mt-4 flex flex-col-reverse gap-3 sm:flex-row sm:justify-between">
                  <Link
                    href="/"
                    className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-bold text-[#1A2C42] transition-colors hover:bg-slate-50"
                  >
                    <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                    Volver al inicio
                  </Link>
                  {!reserva && !recuperandoReserva && (
                    <button
                      type="button"
                      onClick={() => setEtapa('requisitos')}
                      className="inline-flex items-center justify-center rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-bold text-[#1A2C42] transition-colors hover:bg-slate-50"
                    >
                      Volver a requisitos
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={cancelarProceso}
                    disabled={Object.keys(selecciones).length === 0 || creatingReservation}
                    className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#E96A6A]/40 px-5 py-3 text-sm font-bold text-[#9F3030] transition-colors hover:bg-[#E96A6A]/10 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                    {reserva || recuperandoReserva ? 'Cancelar reserva' : 'Cancelar selección'}
                  </button>
                </div>
                {notice && (
                  <p role="status" className="mt-4 rounded-xl border border-[#5B9CD8]/30 bg-[#5B9CD8]/10 p-4 text-sm">
                    <Clock3 className="mr-2 inline h-4 w-4" aria-hidden="true" />
                    {notice}
                  </p>
                )}
              </div>
            </>
          )}

          {actionError && (
            <p role="alert" className="mx-auto mt-6 max-w-3xl rounded-xl border border-[#E96A6A]/30 bg-[#E96A6A]/10 p-4 text-sm font-semibold text-[#9F3030]">
              {actionError}
            </p>
          )}

          <div className="mt-10 border-t border-slate-200 pt-6 text-center">
            <p className="text-sm text-[var(--brand-subtext)]">
              ¿Tienes consultas sobre el programa?
            </p>
            <Link
              href="/#contacto"
              className="mt-4 inline-flex rounded-xl bg-white px-5 py-3 text-sm font-bold text-[#4B8ECB] ring-1 ring-slate-300 transition-colors hover:bg-[#F8FBFD]"
            >
              Ir a contacto
            </Link>
          </div>
        </section>

        <p className="py-6 text-center text-xs text-[var(--brand-subtext)]">
          © 2027 Escuela Virtual Escencia
        </p>
      </div>
    </main>
  )
}
