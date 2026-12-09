'use client'

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import Link from 'next/link'
import {
  ArrowLeft,
  Camera,
  CheckCircle2,
  Clock3,
  FileText,
  LockKeyhole,
  RefreshCw,
  X,
} from 'lucide-react'
import { getSupabaseClient } from '@/lib/supabase'
import TerminosModal from '@/components/legal/TerminosModal'
import PasosMatricula from '@/components/matricula/PasosMatricula'
import RelojReserva from '@/components/matricula/RelojReserva'
import {
  ANIO_ESCOLAR_MATRICULA,
  evaluarEdad,
  gradoDesdeNivel,
  nivelesSugeridos,
  MINUTOS_RESERVA,
  ordenarNiveles,
} from '@/lib/matricula/reglas-matricula'
import { DESCUENTO_HERMANO } from '@/config/legal'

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
const DRAFT_STORAGE_KEY = 'escencia-matricula-draft'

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

interface BorradorFicha {
  reserva_id: string
  ficha: FichaMatricula
  fecha_nacimiento: string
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

interface DescuentoArancel {
  estado: 'aplicado' | 'previsto' | 'no_aplica'
  porcentaje: number
  arancel_lista: number | null
  descuento_clp: number
  arancel_final: number | null
}

interface ResumenMatricula {
  nivel: string
  estado: string
  lista_para_pagar: boolean
  matricula_clp: number
  descuento_arancel: DescuentoArancel | null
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

function parseDescuentoArancel(value: unknown): DescuentoArancel | null {
  if (!isRecord(value)) return null
  if (
    (value.estado !== 'aplicado' && value.estado !== 'previsto' && value.estado !== 'no_aplica')
    || typeof value.porcentaje !== 'number'
    || !Number.isFinite(value.porcentaje)
    || typeof value.descuento_clp !== 'number'
    || !Number.isFinite(value.descuento_clp)
    || (typeof value.arancel_lista !== 'number' && value.arancel_lista !== null)
    || (typeof value.arancel_final !== 'number' && value.arancel_final !== null)
  ) return null

  return {
    estado: value.estado,
    porcentaje: value.porcentaje,
    arancel_lista: value.arancel_lista,
    descuento_clp: value.descuento_clp,
    arancel_final: value.arancel_final,
  }
}

function esDescuentoArancelVisible(
  value: DescuentoArancel | null,
): value is DescuentoArancel & { arancel_lista: number; arancel_final: number } {
  return value !== null
    && (value.estado === 'previsto' || value.estado === 'aplicado')
    && typeof value.arancel_lista === 'number'
    && typeof value.arancel_final === 'number'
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

function parseBorradorFicha(value: unknown, reservaId: string): BorradorFicha | null {
  if (
    !isRecord(value)
    || value.reserva_id !== reservaId
    || typeof value.fecha_nacimiento !== 'string'
    || !isRecord(value.ficha)
  ) return null

  return {
    reserva_id: reservaId,
    ficha: parseFicha(value.ficha),
    fecha_nacimiento: value.fecha_nacimiento,
  }
}

function guardarBorradorFicha(reservaId: string, ficha: FichaMatricula, fechaNacimiento: string) {
  try {
    sessionStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify({
      reserva_id: reservaId,
      ficha,
      fecha_nacimiento: fechaNacimiento,
    } satisfies BorradorFicha))
    return true
  } catch {
    return false
  }
}

function quitarBorradorFicha() {
  try {
    sessionStorage.removeItem(DRAFT_STORAGE_KEY)
    return true
  } catch {
    return false
  }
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

function formatLocalDate(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

function normalizarHorario(horario: string) {
  return horario
    .trim()
    .replace(/\s+/g, ' ')
    .toLocaleLowerCase('es-CL')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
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
    diaEtiqueta: match[1].trim(),
    inicio,
    termino,
  }
}

function formatHorario(horario: string) {
  const tramo = getTramoHorario(horario)
  if (!tramo) return horario

  const horaInicio = `${String(Math.floor(tramo.inicio / 60)).padStart(2, '0')}:${String(tramo.inicio % 60).padStart(2, '0')}`
  const horaTermino = `${String(Math.floor(tramo.termino / 60)).padStart(2, '0')}:${String(tramo.termino % 60).padStart(2, '0')}`
  return `${tramo.diaEtiqueta} ${horaInicio} – ${horaTermino}`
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

function obtenerNivelesDisponibles(bloques: DisponibilidadHorario[]) {
  const asignaturasPorNivel = new Map<string, Set<string>>()
  for (const bloque of bloques) {
    if (!subjects.includes(bloque.asignatura)) continue
    const asignaturas = asignaturasPorNivel.get(bloque.nivel) ?? new Set<string>()
    asignaturas.add(bloque.asignatura)
    asignaturasPorNivel.set(bloque.nivel, asignaturas)
  }

  return ordenarNiveles(
    Array.from(asignaturasPorNivel)
      .filter(([nivel, asignaturas]) => gradoDesdeNivel(nivel) !== null
        && subjects.every((asignatura) => asignaturas.has(asignatura)))
      .map(([nivel]) => nivel),
  )
}

export default function MatriculaPage() {
  const [bloques, setBloques] = useState<DisponibilidadHorario[]>([])
  const [nivel, setNivel] = useState('')
  const [selecciones, setSelecciones] = useState<Record<string, string>>({})
  const [etapa, setEtapa] = useState<'curso' | 'seleccion' | 'ficha' | 'documentos' | 'pago' | 'confirmada'>('curso')
  const [fechaNacimiento, setFechaNacimiento] = useState('')
  const [fechaMaxima, setFechaMaxima] = useState('')
  const [currentYear, setCurrentYear] = useState<number | null>(null)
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
  const inputsCamaraDocumentoRef = useRef<Record<string, HTMLInputElement | null>>({})

  useEffect(() => {
    setCurrentYear(new Date().getFullYear())
  }, [])

  useEffect(() => {
    setFechaMaxima(formatLocalDate(new Date()))
  }, [])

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
      const availableLevels = obtenerNivelesDisponibles(publishedBlocks)
      setNivel((current) => current && availableLevels.includes(current)
        ? current
        : '')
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
            descuento_arancel: parseDescuentoArancel(data.descuento_arancel),
            consentimiento_guardado: data.consentimiento_guardado,
            datos: data.datos,
            documentos: parseDocumentos(data.documentos ?? []),
            documentos_faltantes: missingDocuments,
          })
          let borrador: BorradorFicha | null = null
          try {
            const storedDraft = sessionStorage.getItem(DRAFT_STORAGE_KEY)
            borrador = storedDraft
              ? parseBorradorFicha(JSON.parse(storedDraft) as unknown, reservationId)
              : null
          } catch {
            console.error('No se pudo recuperar el borrador local de matrícula.')
          }
          const datosGuardados = parseFicha(data.datos)
          const fechaGuardada = borrador?.fecha_nacimiento
            || datosGuardados.estudiante_fecha_nacimiento
            || fechaNacimiento
          setFicha({
            ...datosGuardados,
            ...(borrador?.ficha ?? {}),
            estudiante_fecha_nacimiento: fechaGuardada,
            consentimiento: borrador
              ? borrador.ficha.consentimiento
              : data.consentimiento_guardado,
          })
          setFechaNacimiento(fechaGuardada)
          setFichaModificada(Boolean(borrador))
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
  }, [fechaNacimiento, reservationId, resumenRefresh])

  useEffect(() => {
    if (!reserva || !resumen || !['ficha', 'documentos'].includes(etapa)) return

    if (!guardarBorradorFicha(reserva.id, ficha, fechaNacimiento)) {
      console.error('No se pudo guardar el borrador local de matrícula.')
      setNotice('No pudimos guardar el borrador en esta sesión. No cierres esta pestaña antes de continuar.')
    }
  }, [etapa, fechaNacimiento, ficha, reserva, resumen])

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
                if (!quitarBorradorFicha()) {
                  console.error('No se pudo limpiar el borrador local de matrícula.')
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
                const etapaGuardada = parsed.etapa
                setEtapa(result.estado === 'pago_pendiente'
                  ? 'pago'
                  : etapaGuardada === 'ficha'
                    || etapaGuardada === 'documentos'
                    || etapaGuardada === 'pago'
                    ? etapaGuardada
                    : 'ficha')
                reservationToRecover.current = null
              } else {
                localStorage.removeItem(FLOW_STORAGE_KEY)
                if (!quitarBorradorFicha()) {
                  console.error('No se pudo limpiar el borrador local de matrícula.')
                }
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
              setNotice('No pudimos verificar la reserva. Puedes reintentar para continuar con los mismos horarios.')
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
            setEtapa('curso')
            setNotice('Recuperamos tu selección. Para continuar, vuelve a escribir la fecha de nacimiento.')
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
      if (!quitarBorradorFicha()) {
        console.error('No se pudo limpiar el borrador local de matrícula.')
      }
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

  const nivelesDisponibles = useMemo(
    () => obtenerNivelesDisponibles(bloques),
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

  const arancelCurso = aranceles.find((arancel) => arancel.nivel === nivel)
  const arancelAnual = aranceles.find((arancel) => arancel.nivel === (resumen?.nivel ?? nivel))?.arancel_clp
  const descuentoArancel = resumen?.descuento_arancel ?? null
  const descuentoArancelVisible = esDescuentoArancelVisible(descuentoArancel)
    ? descuentoArancel
    : null
  const resultadoEdad = nivel && fechaNacimiento ? evaluarEdad(nivel, fechaNacimiento) : null
  const resultadoEdadFicha = resumen && ficha.estudiante_fecha_nacimiento
    ? evaluarEdad(resumen.nivel, ficha.estudiante_fecha_nacimiento)
    : null
  const cursosSugeridos = resultadoEdad?.estado === 'no_corresponde' && resultadoEdad.edad !== null
    ? nivelesSugeridos(resultadoEdad.edad, nivelesDisponibles)
    : []
  const catalogosListos = !catalogosLoading
    && !catalogosError
    && tiposDocumento.length > 0
    && aranceles.length > 0
  const puedeContinuarASeleccion = resultadoEdad?.estado === 'ok' && catalogosListos
  const cantidadSeleccionada = subjects.filter((subject) => Boolean(selecciones[subject])).length
  const horariosElegidos = subjects.flatMap((subject) => {
    const option = (opcionesPorAsignatura[subject] ?? [])
      .find((candidate) => candidate.key === selecciones[subject])
    if (!option) return []
    const tramo = getTramoHorario(option.horario)
    return tramo ? [{ asignatura: subject, horario: option.horario, ...tramo }] : []
  })
  const horariosPorDia = new Map<string, typeof horariosElegidos>()
  for (const horario of horariosElegidos) {
    const delDia = horariosPorDia.get(horario.dia) ?? []
    delDia.push(horario)
    horariosPorDia.set(horario.dia, delDia)
  }
  for (const delDia of horariosPorDia.values()) {
    delDia.sort((a, b) => a.inicio - b.inicio)
  }
  const diasPrincipales = [
    { clave: 'lunes', nombre: 'Lunes' },
    { clave: 'martes', nombre: 'Martes' },
    { clave: 'miercoles', nombre: 'Miércoles' },
    { clave: 'jueves', nombre: 'Jueves' },
    { clave: 'viernes', nombre: 'Viernes' },
  ]
  const diasAdicionales = [
    { clave: 'sabado', nombre: 'Sábado' },
    { clave: 'domingo', nombre: 'Domingo' },
  ].filter(({ clave }) => horariosPorDia.has(clave))
  const otrosDias = Array.from(horariosPorDia.keys())
    .filter((dia) => ![...diasPrincipales, ...diasAdicionales].some((item) => item.clave === dia))
    .map((clave) => ({
      clave,
      nombre: horariosPorDia.get(clave)?.[0]?.diaEtiqueta ?? clave,
    }))
  const diasSemana = [...diasPrincipales, ...diasAdicionales, ...otrosDias]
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
  const tiposDocumentoSubidos = tiposDocumento.filter((tipo) =>
    resumen?.documentos.some((documento) => documento.tipo === tipo.codigo)).length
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
  const fichaPendienteGuardar = fichaModificada
    || !isRecord(resumen?.datos)
    || !resumen?.consentimiento_guardado
  const puedeContinuarAPago = Boolean(reserva)
    && segundosRestantes > 0
    && fichaCompleta
    && !catalogosLoading
    && !catalogosError
    && tiposDocumento.length > 0
    && documentosObligatoriosFaltantes.length === 0
    && !fichaModificada
    && !fichaSoloLectura
  const puedeContinuarDesdeDocumentos = Boolean(reserva)
    && segundosRestantes > 0
    && fichaCompleta
    && !catalogosLoading
    && !catalogosError
    && tiposDocumento.length > 0
    && documentosObligatoriosFaltantes.length === 0
    && !fichaSoloLectura

  const seleccionarNivel = (newLevel: string) => {
    if (reserva || recuperandoReserva) return
    setNivel(newLevel)
    setSelecciones({})
    setNotice(null)
    setReservaVencida(false)
    setActionError(null)
  }

  const confirmarSeleccion = async () => {
    if (!seleccionCompleta) return
    if (reserva) {
      setEtapa('ficha')
      return
    }
    if (!recuperandoReserva) {
      if (!fechaNacimiento) {
        setEtapa('curso')
        setNotice('Recuperamos tu selección. Para continuar, vuelve a escribir la fecha de nacimiento.')
        return
      }
      const edadActual = evaluarEdad(nivel, fechaNacimiento)
      if (edadActual.estado !== 'ok') {
        setEtapa('curso')
        setActionError(edadActual.mensaje)
        return
      }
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
          ...(fechaNacimiento ? { fecha_nacimiento: fechaNacimiento } : {}),
        }),
        cache: 'no-store',
      })
      const result: unknown = await response.json()

      if (!response.ok || !isRecord(result)) {
        const campo = isRecord(result) && typeof result.campo === 'string'
          ? result.campo
          : null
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
        if (campo === 'fecha_nacimiento') {
          setEtapa('curso')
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
      const fichaConFecha = { ...ficha, estudiante_fecha_nacimiento: fechaNacimiento }
      setFicha(fichaConFecha)
      if (!guardarBorradorFicha(activeReservation.id, fichaConFecha, fechaNacimiento)) {
        console.error('No se pudo guardar el borrador local de matrícula.')
        setNotice('No pudimos guardar el borrador en esta sesión. No cierres esta pestaña antes de continuar.')
      }
      setReserva(activeReservation)
      setReservaVencida(false)
      setRecuperandoReserva(false)
      setEtapa('ficha')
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

  const guardarFicha = async () => {
    if (!reserva || fichaSoloLectura) return false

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
        if (campo && campo !== 'consentimiento') setEtapa('ficha')
        return false
      }

      setMensajeFicha(typeof result.mensaje === 'string'
        ? result.mensaje
        : 'Ficha guardada correctamente.')
      setFichaModificada(false)
      setResumenRefresh((current) => current + 1)
      return true
    } catch {
      console.error('No se pudo guardar la ficha de matrícula.')
      setErrorFicha({
        mensaje: 'No pudimos conectar con el servicio de matrícula. Intenta nuevamente.',
        campo: null,
      })
      return false
    } finally {
      setGuardandoFicha(false)
    }
  }

  const avanzarDesdeFicha = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (fichaSoloLectura) return

    setMensajeFicha(null)
    setErrorFicha(null)
    if (resultadoEdadFicha?.estado !== 'ok') {
      setErrorFicha({
        mensaje: resultadoEdadFicha?.mensaje ?? 'No se pudo validar la fecha de nacimiento.',
        campo: 'estudiante_fecha_nacimiento',
      })
      return
    }

    if (reserva && !guardarBorradorFicha(reserva.id, ficha, fechaNacimiento)) {
      setErrorFicha({
        mensaje: 'No pudimos guardar el borrador en esta sesión. Intenta nuevamente.',
        campo: null,
      })
      return
    }
    setEtapa('documentos')
  }

  const avanzarDesdeDocumentos = async () => {
    if (!puedeContinuarDesdeDocumentos || guardandoFicha) return
    setErrorFicha(null)
    setMensajeFicha(null)
    const necesitaGuardar = fichaPendienteGuardar
    if (necesitaGuardar && !(await guardarFicha())) return

    if (!quitarBorradorFicha()) {
      console.error('No se pudo limpiar el borrador local de matrícula.')
      setErrorFicha({
        mensaje: 'No pudimos limpiar el borrador local de esta sesión. Intenta nuevamente.',
        campo: null,
      })
      return
    }
    setEtapa('pago')
  }

  useEffect(() => {
    if (!errorFicha?.campo) return
    document.getElementById(errorFicha.campo)?.focus()
  }, [errorFicha, etapa])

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
        onChange={(event) => {
          if (campo !== 'estudiante_fecha_nacimiento') {
            actualizarCampoFicha(campo, event.target.value)
          }
        }}
        disabled={fichaSoloLectura || guardandoFicha}
        readOnly={campo === 'estudiante_fecha_nacimiento'}
        aria-readonly={campo === 'estudiante_fecha_nacimiento'}
        tabIndex={campo === 'estudiante_fecha_nacimiento' ? 0 : undefined}
        onKeyDown={(event) => {
          if (campo === 'estudiante_fecha_nacimiento' && event.key !== 'Tab') {
            event.preventDefault()
          }
        }}
        min={campo === 'estudiante_fecha_nacimiento' ? '1920-01-01' : undefined}
        max={campo === 'estudiante_fecha_nacimiento' ? fechaMaxima : undefined}
        aria-invalid={
          errorFicha?.campo === campo
          || (campo === 'estudiante_fecha_nacimiento'
            && resultadoEdadFicha !== null
            && resultadoEdadFicha.estado !== 'ok')
        }
        aria-describedby={[
          errorFicha?.campo === campo ? `${campo}-error` : '',
          campo === 'estudiante_fecha_nacimiento' && resultadoEdadFicha ? `${campo}-edad` : '',
        ].filter(Boolean).join(' ') || undefined}
        className={`mt-2 w-full rounded-xl border border-slate-300 p-3 text-sm font-normal disabled:bg-slate-100 ${
          campo === 'estudiante_fecha_nacimiento'
            ? 'pointer-events-none cursor-not-allowed bg-slate-100'
            : 'bg-white'
        }`}
      />
      {campo === 'estudiante_fecha_nacimiento' && resultadoEdadFicha && (
        <span
          id={`${campo}-edad`}
          aria-live="polite"
          className={`mt-1 block text-xs font-medium ${
            resultadoEdadFicha.estado === 'ok' ? 'text-[#285F45]' : 'text-[#9F3030]'
          }`}
        >
          {resultadoEdadFicha.estado === 'ok'
            ? `Corresponde a ${resumen?.nivel} (${resultadoEdadFicha.edad} años al 31-03-${ANIO_ESCOLAR_MATRICULA}).`
            : resultadoEdadFicha.mensaje}
        </span>
      )}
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
    if (!quitarBorradorFicha()) {
      console.error('No se pudo limpiar el borrador local de matrícula.')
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

  const pasoActual: 1 | 2 | 3 | 4 | 5 | 6 = etapa === 'curso'
    ? 1
    : etapa === 'seleccion'
      ? 2
      : etapa === 'ficha'
        ? 3
        : etapa === 'documentos'
          ? 4
          : etapa === 'pago'
            ? 5
            : 6
  const botonPrincipalSeleccion = () => (
    <button
      type="button"
      onClick={() => void confirmarSeleccion()}
      disabled={cantidadSeleccionada !== subjects.length || creatingReservation}
      className="w-full rounded-xl bg-[#2E6DA4] px-5 py-3.5 text-sm font-bold text-white transition-colors hover:bg-[#1F5683] disabled:cursor-not-allowed disabled:opacity-50"
    >
      {creatingReservation
        ? 'Creando reserva…'
        : reserva
          ? 'Volver a la ficha'
          : recuperandoReserva
            ? 'Recuperar reserva'
            : cantidadSeleccionada < subjects.length
              ? `Elige ${subjects.length - cantidadSeleccionada} más para continuar`
              : 'Apartar cupos y continuar'}
    </button>
  )

  return (
    <main className="min-h-screen bg-[#EAF2F8] px-4 py-10 text-[#1A2C42] sm:px-6 lg:px-8">
      <div className="mx-auto max-w-5xl">
        <section className="mt-8 rounded-3xl bg-white p-6 shadow-sm sm:p-10">
          <header className="grid grid-cols-2 items-center gap-3 sm:grid-cols-[1fr_auto_1fr]">
            <Link
              href="/"
              className="row-start-2 inline-flex items-center gap-2 text-sm font-semibold text-[#4B8ECB] transition-colors hover:text-[#1A2C42] sm:col-start-1 sm:row-start-1"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Volver al inicio
            </Link>
            <p className="col-span-2 text-center text-base font-extrabold text-[#1A2C42] sm:col-span-1 sm:col-start-2 sm:row-start-1 sm:text-lg">
              Colegio Virtual Esencia
            </p>
            <div className="col-start-2 row-start-2 justify-self-end sm:col-start-3 sm:row-start-1">
              {reserva ? (
                <RelojReserva segundos={segundosRestantes} />
              ) : (
                <span className="inline-flex rounded-full bg-[#F5D372]/30 px-3 py-2 text-xs font-bold text-[#1A2C42] sm:px-4 sm:text-sm">
                  Matrícula {ANIO_ESCOLAR_MATRICULA}
                </span>
              )}
            </div>
          </header>

          <PasosMatricula actual={pasoActual} />

          <div className="mx-auto mt-8 max-w-3xl text-center">
            <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">
              {etapa === 'curso'
                ? '¿Para quién es la matrícula?'
                : etapa === 'seleccion'
                  ? 'Elige un horario para cada asignatura'
                  : etapa === 'ficha'
                      ? 'Ficha del estudiante y apoderado'
                      : etapa === 'documentos'
                        ? 'Sube los documentos'
                    : etapa === 'confirmada'
                      ? 'Matrícula confirmada'
                      : etapa === 'pago'
                          ? 'Revisa y paga la matrícula'
                          : 'Ficha del estudiante y apoderado'}
            </h1>
            <p className="mt-4 text-sm leading-6 text-[var(--brand-subtext)] sm:text-base">
              {etapa === 'curso'
                ? 'Elige el curso y escribe la fecha de nacimiento del estudiante. Revisamos que el curso corresponda a su edad antes de apartar cupos.'
                : etapa === 'seleccion'
                  ? `${nivel} · 5 asignaturas obligatorias. Los cupos se confirman al apartar; si un horario se llena mientras eliges, te avisamos.`
                  : etapa === 'ficha'
                      ? 'Todos los campos son obligatorios salvo los que dicen “opcional”. Si recargas la página, lo guardado y el tiempo se mantienen.'
                      : etapa === 'documentos'
                        ? 'PDF, JPG o PNG de hasta 10 MB. Una foto clara tomada con el celular también sirve.'
                    : etapa === 'confirmada'
                      ? 'El pago se confirmó correctamente.'
                      : etapa === 'pago'
                          ? 'Revisa que todo esté bien. Al pagar te llevamos a Flow para pagar con tarjeta.'
                          : 'Todos los campos son obligatorios salvo los que dicen “opcional”. Si recargas la página, lo guardado y el tiempo se mantienen.'}
            </p>
          </div>

          {loading || !restauracionCompleta ? (
            <div className="flex items-center justify-center gap-3 py-16 text-sm text-[var(--brand-subtext)]" role="status">
              <RefreshCw className="h-5 w-5 animate-spin" aria-hidden="true" />
              Cargando horarios...
            </div>
          ) : error ? (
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
          ) : etapa === 'curso' ? (
            <section className="mx-auto mt-10 max-w-5xl" aria-labelledby="curso-title">
              <div className="grid gap-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(280px,0.7fr)]">
                <div className="space-y-6 rounded-2xl border border-slate-200 bg-[#F8FBFD] p-5 sm:p-8">
                  <div>
                    <label htmlFor="nivel" className="mb-2 block text-sm font-bold">Curso al que postula</label>
                    <select
                      id="nivel"
                      value={nivel}
                      onChange={(event) => seleccionarNivel(event.target.value)}
                      disabled={Boolean(reserva) || recuperandoReserva}
                      className="w-full rounded-xl border border-slate-300 bg-white p-3 text-sm disabled:bg-slate-100"
                    >
                      <option value="">Selecciona un curso</option>
                      {nivelesDisponibles.map((option) => (
                        <option key={option} value={option}>{option}</option>
                      ))}
                    </select>
                    {reserva && (
                      <p className="mt-2 text-xs text-[var(--brand-subtext)]">
                        Para cambiar el curso, cancela la reserva.
                      </p>
                    )}
                    {nivelesDisponibles.length === 0 && !loading && (
                      <p className="mt-3 text-sm text-[var(--brand-subtext)]">
                        Aún no hay cursos con horarios publicados. Vuelve a revisar más adelante.
                      </p>
                    )}
                  </div>

                  <div>
                    <label htmlFor="fecha-nacimiento-curso" className="mb-2 block text-sm font-bold">
                      Fecha de nacimiento del estudiante
                    </label>
                    <input
                      id="fecha-nacimiento-curso"
                      type="date"
                      min="1920-01-01"
                      max={fechaMaxima}
                      value={fechaNacimiento}
                      onChange={(event) => {
                        setFechaNacimiento(event.target.value)
                        setActionError(null)
                      }}
                      className="w-full rounded-xl border border-slate-300 bg-white p-3 text-sm"
                    />
                  </div>

                  <div aria-live="polite" aria-atomic="true" className="min-h-24">
                    {!nivel || !fechaNacimiento ? (
                      <p className="rounded-xl bg-slate-100 p-4 text-sm text-[#44556B]">
                        Completa el curso y la fecha para revisar la edad.
                      </p>
                    ) : resultadoEdad?.estado === 'ok' ? (
                      <div className="rounded-xl border border-[#3D7A56]/40 bg-[#3D7A56]/10 p-4">
                        <h2 className="font-bold text-[#285F45]">Corresponde a {nivel}</h2>
                        <p className="mt-1 text-sm text-[#285F45]">{resultadoEdad.mensaje}</p>
                      </div>
                    ) : resultadoEdad?.estado === 'no_corresponde' ? (
                      <div className="space-y-3 rounded-xl border border-[#E96A6A]/40 bg-[#E96A6A]/10 p-4">
                        <p className="text-sm font-semibold text-[#9F3030]">{resultadoEdad.mensaje}</p>
                        <div>
                          <p className="text-sm font-semibold">Cursos que le corresponden:</p>
                          <div className="mt-2 flex flex-wrap gap-2">
                            {cursosSugeridos.map((cursoSugerido) => (
                              <button
                                key={cursoSugerido}
                                type="button"
                                onClick={() => seleccionarNivel(cursoSugerido)}
                                className="rounded-lg border border-[#2E6DA4] bg-white px-3 py-2 text-sm font-semibold text-[#1F5683] hover:bg-[#EAF2F8]"
                              >
                                {cursoSugerido}
                              </button>
                            ))}
                          </div>
                        </div>
                        <p className="text-sm">
                          ¿Es un caso especial (NEE o estudios interrumpidos)?{' '}
                          <Link href="/soporte?motivo=edad" className="font-semibold text-[#1F5683] underline">
                            Escríbenos y lo revisamos
                          </Link>
                          .
                        </p>
                      </div>
                    ) : resultadoEdad?.estado === 'mayor_de_edad' ? (
                      <div className="space-y-3 rounded-xl border border-[#E96A6A]/40 bg-[#E96A6A]/10 p-4">
                        <p className="text-sm font-semibold text-[#9F3030]">{resultadoEdad.mensaje}</p>
                        <a
                          href="https://www.ayudamineduc.cl/ficha/examenes-libres-mayores-de-18-anos-12"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-block text-sm font-semibold text-[#1F5683] underline"
                        >
                          exámenes libres para mayores de 18 años
                        </a>
                      </div>
                    ) : (
                      <p className="rounded-xl border border-[#F5D372]/70 bg-[#F5D372]/20 p-4 text-sm text-[#1A2C42]">
                        {resultadoEdad?.mensaje}
                      </p>
                    )}
                  </div>

                  <div className="space-y-2">
                    <button
                      type="button"
                      onClick={() => {
                        if (puedeContinuarASeleccion) {
                          setNotice(null)
                          setActionError(null)
                          setEtapa('seleccion')
                        }
                      }}
                      disabled={!puedeContinuarASeleccion}
                      className="w-full rounded-xl bg-[#2E6DA4] px-5 py-3.5 text-sm font-bold text-white transition-colors hover:bg-[#1F5683] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      Continuar a horarios
                    </button>
                    <p className="text-center text-xs text-[var(--brand-subtext)]">
                      El reloj aún no corre. Parte al apartar horarios.
                    </p>
                  </div>
                </div>

                <aside className="space-y-6">
                  <section className="rounded-2xl border border-slate-200 bg-white p-5">
                    <h2 className="text-lg font-bold">Valores</h2>
                    {!nivel ? (
                      <p className="mt-3 text-sm text-[var(--brand-subtext)]">Elige un curso para ver sus valores.</p>
                    ) : arancelCurso ? (
                      <div className="mt-3 space-y-2 text-sm">
                        <p>
                          Matrícula · se paga hoy con tarjeta:{' '}
                          <strong>{formatClp(arancelCurso.matricula_clp)}</strong>
                        </p>
                        <p>
                          Arancel anual · en enero, al contado o en cuotas:{' '}
                          <strong>{formatClp(arancelCurso.arancel_clp)}</strong>
                        </p>
                      </div>
                    ) : (
                      <p className="mt-3 text-sm text-[var(--brand-subtext)]">Valor no publicado</p>
                    )}
                    <p className="mt-3 text-xs leading-relaxed text-[var(--brand-subtext)]">
                      Hermanos: desde el segundo hijo, {DESCUENTO_HERMANO.porcentaje}% de descuento en el arancel anual
                      (mismo apoderado). La matrícula no tiene descuento.
                    </p>
                  </section>

                  <section className="rounded-2xl border border-slate-200 bg-white p-5">
                    <h2 className="text-lg font-bold">Ten a mano</h2>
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
                      <ul className="mt-3 space-y-2 text-sm">
                        {tiposDocumento.map((documento) => (
                          <li key={documento.codigo}>
                            {documento.nombre}{documento.obligatorio ? '' : ' (opcional)'}
                          </li>
                        ))}
                      </ul>
                    )}
                    <div className="mt-4 space-y-2 text-sm text-[var(--brand-subtext)]">
                      <p>PDF, JPG o PNG, hasta 10 MB cada uno.</p>
                      <p>Datos: estudiante, apoderado y un contacto de emergencia.</p>
                      <p>Pago: tarjeta de débito o crédito (Flow).</p>
                    </div>
                  </section>

                  <p className="rounded-xl border border-[#F5D372]/70 bg-[#F5D372]/20 p-4 text-sm leading-6">
                    {MINUTOS_RESERVA} minutos para terminar. Al apartar horarios tendrás {MINUTOS_RESERVA} minutos para la ficha, los documentos y el pago. Si se acaba el tiempo, los cupos se liberan.
                  </p>
                </aside>
              </div>
            </section>
          ) : etapa === 'pago' ? (
            <section className="mx-auto mt-10 max-w-5xl" aria-label="Revisión y pago de matrícula">
              <div className="grid gap-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(300px,0.7fr)]">
                <div className="space-y-5">
                  <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <h2 className="text-lg font-bold">Estudiante</h2>
                        <dl className="mt-3 space-y-2 text-sm">
                          <div><dt className="inline font-semibold">Nombre: </dt><dd className="inline">{ficha.estudiante_nombre || 'No informado'}</dd></div>
                          <div><dt className="inline font-semibold">Curso: </dt><dd className="inline">{resumen?.nivel ?? nivel}</dd></div>
                          <div><dt className="inline font-semibold">Apoderado: </dt><dd className="inline">{ficha.apoderado_nombre || 'No informado'}</dd></div>
                        </dl>
                      </div>
                      {resumen?.estado === 'activa' && (
                        <button
                          type="button"
                          onClick={() => setEtapa('ficha')}
                          className="shrink-0 text-sm font-semibold text-[#1F5683] underline"
                        >
                          Editar ficha
                        </button>
                      )}
                    </div>
                    {resultadoEdadFicha?.estado === 'ok' && (
                      <p className="mt-4 rounded-xl border border-[#3D7A56]/30 bg-[#3D7A56]/10 p-3 text-sm font-semibold text-[#285F45]">
                        Edad revisada: {resultadoEdadFicha.edad} años al 31 de marzo de {ANIO_ESCOLAR_MATRICULA}, corresponde a {resumen?.nivel}.
                      </p>
                    )}
                  </section>

                  <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
                    <h2 className="text-lg font-bold">Clases</h2>
                    <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                      {subjects.map((subject) => {
                        const selectedOption = (opcionesPorAsignatura[subject] ?? [])
                          .find((option) => option.key === selecciones[subject])
                        return (
                          <li key={subject} className="rounded-lg bg-[#F8FBFD] p-3 text-sm">
                            <span className="font-semibold">{subject}:</span>{' '}
                            {selectedOption ? formatHorario(selectedOption.horario) : 'Sin selección'}
                          </li>
                        )
                      })}
                    </ul>
                  </section>

                  <section className="flex items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
                    <h2 className="font-bold">
                      Documentos: {tiposDocumentoSubidos} de {tiposDocumento.length} subidos
                    </h2>
                    <button
                      type="button"
                      onClick={() => setEtapa('documentos')}
                      className="shrink-0 text-sm font-semibold text-[#1F5683] underline"
                    >
                      Ver documentos
                    </button>
                  </section>
                </div>

                <aside className="h-fit space-y-5 rounded-2xl border border-slate-200 bg-[#F8FBFD] p-5 sm:p-6">
                  <div className="flex items-center gap-3">
                    <Clock3 className="h-5 w-5 text-[#4B8ECB]" aria-hidden="true" />
                    <h2 className="text-lg font-bold">Pago de hoy</h2>
                  </div>
                  <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 text-sm">
                    <p>Matrícula {resumen?.nivel ?? nivel}: <strong>{resumen ? formatClp(resumen.matricula_clp) : 'Cargando valor…'}</strong></p>
                    <p className="border-t border-slate-200 pt-3 text-base font-bold">
                      Total hoy <span className="float-right">{resumen ? formatClp(resumen.matricula_clp) : '—'}</span>
                    </p>
                  </div>
                  <div className="space-y-2">
                    <p className="rounded-xl border border-slate-200 bg-white p-4 text-sm leading-6">
                      Arancel anual:{' '}
                      {descuentoArancelVisible ? (
                        <>
                          <s>
                            <span className="sr-only">valor normal </span>
                            {formatClp(descuentoArancelVisible.arancel_lista)}
                          </s>{' '}
                          <strong>{formatClp(descuentoArancelVisible.arancel_final)}</strong>{' '}
                          ({descuentoArancelVisible.porcentaje}% de descuento por hermano)
                      </>
                      ) : (
                        <strong>{typeof arancelAnual === 'number' ? formatClp(arancelAnual) : 'No disponible'}</strong>
                      )}
                      , se paga en enero {ficha.forma_pago_arancel === 'cuotas' ? 'en cuotas con tarjeta de crédito' : 'al contado'} (elegido en la ficha).
                    </p>
                    {descuentoArancelVisible ? (
                      <p className="text-xs leading-relaxed text-green-700">
                        Ya tienes otro hijo matriculado con este apoderado.
                      </p>
                    ) : (
                      <p className="text-xs leading-relaxed text-[var(--brand-subtext)]">
                        ¿Ya matriculaste a un hermano con el mismo RUN de apoderado? El arancel tendrá{' '}
                        {DESCUENTO_HERMANO.porcentaje}% de descuento: se aplica al confirmar el pago y lo verás en el contrato.
                      </p>
                    )}
                  </div>
                  <div role="status" className="rounded-xl border border-[#F5D372]/70 bg-[#F5D372]/20 p-4 text-sm">
                    {reserva
                      ? `Tu reserva vence a las ${new Date(reserva.expiresAt).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' })}. Quedan ${formatTime(segundosRestantes)}.`
                      : 'No hay una reserva vigente para iniciar el pago.'}
                  </div>
                  <p className="flex gap-2 text-xs leading-5 text-[var(--brand-subtext)]">
                    <LockKeyhole className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    Pago seguro con Flow, con tarjeta de débito o crédito. Al presionar, tus cupos quedan guardados 10 minutos más y tendrás 8 para completar el pago en Flow. No cierres la ventana.
                  </p>
                  {actionError && etapa !== 'pago' && (
                    <p role="alert" className="rounded-xl border border-[#E96A6A]/30 bg-[#E96A6A]/10 p-3 text-sm font-semibold text-[#9F3030]">
                      {actionError}
                    </p>
                  )}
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
                    className="w-full rounded-xl bg-[#2E6DA4] px-5 py-3.5 text-sm font-bold text-white transition-colors hover:bg-[#1F5683] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {iniciandoPago
                      ? 'Conectando con Flow…'
                      : `Pagar ${resumen ? formatClp(resumen.matricula_clp) : ''} con tarjeta`}
                  </button>
                  <button
                    type="button"
                    onClick={() => setEtapa('documentos')}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-bold text-[#1A2C42] transition-colors hover:bg-slate-50"
                  >
                    <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                    Volver a documentos
                  </button>
                </aside>
              </div>
            </section>
          ) : etapa === 'documentos' ? (
            <section className="mx-auto mt-10 max-w-5xl" aria-label="Subida de documentos">
              <div className="rounded-2xl border border-slate-200 bg-[#F8FBFD] p-6 sm:p-8">
                <div className="flex items-start gap-4">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#5B9CD8]/10 text-[#4B8ECB]">
                    <FileText className="h-6 w-6" aria-hidden="true" />
                  </span>
                  <div>
                    <h2 className="text-lg font-bold">Sube los documentos</h2>
                    <p className="mt-2 text-sm leading-6 text-[var(--brand-subtext)]">
                      PDF, JPG o PNG de hasta 10 MB. Una foto clara tomada con el celular también sirve.
                    </p>
                  </div>
                </div>

                {resumenLoading ? (
                  <p role="status" className="mt-6 text-sm text-[var(--brand-subtext)]">Cargando los documentos...</p>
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
                  <div className="mt-6 space-y-6">
                    <div className="rounded-xl border border-slate-200 bg-white p-4">
                      <div className="flex items-center justify-between gap-4 text-sm">
                        <p className="font-bold">{tiposDocumentoSubidos} de {tiposDocumento.length} listos</p>
                        <p className="text-[var(--brand-subtext)]">{resumen.documentos.length} archivo(s)</p>
                      </div>
                      <div
                        role="progressbar"
                        aria-label="Progreso de documentos"
                        aria-valuemin={0}
                        aria-valuemax={tiposDocumento.length}
                        aria-valuenow={tiposDocumentoSubidos}
                        className="mt-3 h-2 overflow-hidden rounded-full bg-slate-200"
                      >
                        <span
                          className="block h-full rounded-full bg-[#3D7A56] transition-[width]"
                          style={{
                            width: tiposDocumento.length > 0
                              ? `${Math.round(tiposDocumentoSubidos / tiposDocumento.length * 100)}%`
                              : '0%',
                          }}
                        />
                      </div>
                    </div>

                    {catalogosLoading ? (
                      <p role="status" className="text-sm text-[var(--brand-subtext)]">Cargando los tipos de documento...</p>
                    ) : catalogosError ? (
                      <div role="alert" className="rounded-xl border border-[#E96A6A]/30 bg-[#E96A6A]/10 p-4">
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
                      <div className="grid gap-4 sm:grid-cols-2">
                        {tiposDocumento.map((tipo) => {
                          const archivos = resumen.documentos.filter((documento) => documento.tipo === tipo.codigo)
                          const limiteAlcanzado = archivos.length >= tipo.max_archivos
                          const subiendo = subiendoTipoDocumento === tipo.codigo
                          const bloqueado = fichaSoloLectura
                            || limiteAlcanzado
                            || subiendoTipoDocumento !== null
                            || eliminandoDocumentoId !== null

                          return (
                            <article key={tipo.codigo} className="flex flex-col rounded-xl border border-slate-200 bg-white p-4">
                              <div className="flex items-start justify-between gap-3">
                                <div>
                                  <h3 className="font-bold">{tipo.nombre}</h3>
                                  {tipo.ayuda && (
                                    <p className="mt-1 text-sm text-[var(--brand-subtext)]">{tipo.ayuda}</p>
                                  )}
                                </div>
                                <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-bold ${
                                  tipo.obligatorio
                                    ? 'bg-[#F5D372]/30 text-[#5D4800]'
                                    : 'bg-slate-100 text-[#44556B]'
                                }`}>
                                  {tipo.obligatorio ? 'Obligatorio' : 'Opcional'}
                                </span>
                              </div>
                              <p className="mt-2 text-xs text-[var(--brand-subtext)]">
                                Hasta {tipo.max_archivos} archivo{tipo.max_archivos === 1 ? '' : 's'}
                              </p>
                              <p className={`mt-3 text-sm font-semibold ${
                                subiendo ? 'text-[#1F5683]' : archivos.length > 0 ? 'text-[#285F45]' : 'text-[#44556B]'
                              }`} role={subiendo ? 'status' : undefined}>
                                {subiendo ? 'Subiendo…' : archivos.length > 0 ? 'Listo' : 'Pendiente'}
                              </p>

                              {archivos.length > 0 ? (
                                <ul className="mt-3 space-y-2">
                                  {archivos.map((documento) => (
                                    <li
                                      key={documento.id}
                                      className="flex flex-col gap-2 rounded-lg bg-[#F8FBFD] p-3 text-sm sm:flex-row sm:items-center sm:justify-between"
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
                                        disabled={fichaSoloLectura || subiendoTipoDocumento !== null || eliminandoDocumentoId !== null}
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

                              <div className="mt-auto flex flex-wrap gap-2 pt-4">
                                <input
                                  ref={(element) => {
                                    inputsDocumentoRef.current[tipo.codigo] = element
                                  }}
                                  type="file"
                                  accept="application/pdf,image/jpeg,image/png"
                                  className="sr-only"
                                  aria-label={`Subir archivo para ${tipo.nombre}`}
                                  aria-required={tipo.obligatorio}
                                  disabled={bloqueado}
                                  onChange={(event) => {
                                    const file = event.target.files?.[0]
                                    event.target.value = ''
                                    if (file) void subirDocumento(tipo, file)
                                  }}
                                />
                                <input
                                  ref={(element) => {
                                    inputsCamaraDocumentoRef.current[tipo.codigo] = element
                                  }}
                                  type="file"
                                  accept="image/jpeg,image/png"
                                  capture="environment"
                                  className="sr-only"
                                  aria-label={`Tomar foto para ${tipo.nombre}`}
                                  disabled={bloqueado}
                                  onChange={(event) => {
                                    const file = event.target.files?.[0]
                                    event.target.value = ''
                                    if (file) void subirDocumento(tipo, file)
                                  }}
                                />
                                <button
                                  type="button"
                                  onClick={() => inputsDocumentoRef.current[tipo.codigo]?.click()}
                                  disabled={bloqueado}
                                  className="rounded-lg bg-[#2E6DA4] px-4 py-2 text-sm font-bold text-white transition-colors hover:bg-[#1F5683] disabled:cursor-not-allowed disabled:opacity-50"
                                >
                                  {subiendo ? 'Subiendo…' : 'Subir archivo'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => inputsCamaraDocumentoRef.current[tipo.codigo]?.click()}
                                  disabled={bloqueado}
                                  className="rounded-lg border border-[#2E6DA4] bg-white px-4 py-2 text-sm font-bold text-[#1F5683] transition-colors hover:bg-[#EAF2F8] disabled:cursor-not-allowed disabled:opacity-50 sm:hidden"
                                >
                                  <Camera className="mr-1 inline h-4 w-4" aria-hidden="true" />
                                  Tomar foto
                                </button>
                              </div>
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
                    )}

                    <div className="rounded-xl border border-slate-200 bg-white p-5">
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
                            className="font-semibold text-[#1F5683] underline"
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

                    {mensajeFicha && (
                      <p role="status" className="rounded-xl border border-[#5B9CD8]/30 bg-[#5B9CD8]/10 p-4 text-sm font-semibold">
                        {mensajeFicha}
                      </p>
                    )}
                    {errorFicha && errorFicha.campo === null && (
                      <p role="alert" className="rounded-xl border border-[#E96A6A]/30 bg-[#E96A6A]/10 p-4 text-sm font-semibold text-[#9F3030]">
                        {errorFicha.mensaje}
                      </p>
                    )}

                    {!puedeContinuarDesdeDocumentos && (
                      <p role="status" className="rounded-xl border border-[#F5D372]/70 bg-[#F5D372]/20 p-4 text-sm">
                        {documentosObligatoriosFaltantes.length > 0
                          ? `Falta: ${documentosObligatoriosFaltantes.map(({ nombre }) => nombre).join(', ')}.`
                          : camposFichaPendientes.length > 0
                            ? (
                                <>
                                  Falta completar la ficha.{' '}
                                  <button
                                    type="button"
                                    onClick={() => setEtapa('ficha')}
                                    className="font-semibold text-[#1F5683] underline"
                                  >
                                    Volver a la ficha
                                  </button>
                                </>
                              )
                            : !ficha.consentimiento
                              ? 'Falta: aceptar los Términos y Condiciones.'
                              : fichaPendienteGuardar
                                ? (
                                    <>
                                      Falta guardar la ficha.{' '}
                                      <button
                                        type="button"
                                        onClick={() => setEtapa('ficha')}
                                        className="font-semibold text-[#1F5683] underline"
                                      >
                                        Volver a la ficha
                                      </button>
                                    </>
                                  )
                                : 'No se puede continuar mientras la reserva no esté activa.'}
                      </p>
                    )}

                    <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-between">
                      <button
                        type="button"
                        onClick={() => setEtapa('ficha')}
                        className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-bold text-[#1A2C42] transition-colors hover:bg-slate-50"
                      >
                        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                        Volver a la ficha
                      </button>
                      <button
                        type="button"
                        onClick={() => void avanzarDesdeDocumentos()}
                        disabled={!puedeContinuarDesdeDocumentos || guardandoFicha}
                        className="rounded-xl bg-[#2E6DA4] px-5 py-3.5 text-sm font-bold text-white transition-colors hover:bg-[#1F5683] disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {guardandoFicha ? 'Guardando…' : 'Continuar al pago'}
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>
            </section>
          ) : etapa === 'ficha' ? (
            <section className="mx-auto mt-10 max-w-5xl" aria-labelledby="ficha-title">
              <div className="rounded-2xl border border-slate-200 bg-[#F8FBFD] p-6 sm:p-8">
                <div className="flex items-start gap-4">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#5B9CD8]/10 text-[#4B8ECB]">
                    <FileText className="h-6 w-6" aria-hidden="true" />
                  </span>
                  <div>
                    <h2 id="ficha-title" className="text-lg font-bold">Ficha del estudiante y apoderado</h2>
                    <p className="mt-2 text-sm leading-6 text-[var(--brand-subtext)]">
                      Todos los campos son obligatorios salvo los que dicen “opcional”. Si recargas la página, lo guardado y el tiempo se mantienen.
                    </p>
                  </div>
                </div>

                <div className="mt-6 rounded-xl border border-[#F5D372]/70 bg-[#F5D372]/20 p-4 text-sm">
                  {reserva
                    ? `Tus cupos están apartados hasta las ${new Date(reserva.expiresAt).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' })}. Si recargas la página, lo guardado y el tiempo se mantienen.`
                    : 'No hay una reserva vigente; los cupos no están apartados.'}
                </div>

                <div className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(280px,0.7fr)]">
                  <div>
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
                  <form onSubmit={avanzarDesdeFicha} className="space-y-5">
                    {resumen.estado !== 'activa' && (
                      <p role="status" className="rounded-xl border border-[#F5D372]/70 bg-[#F5D372]/20 p-4 text-sm">
                        La reserva está en estado «{resumen.estado}». La ficha queda en solo lectura.
                      </p>
                    )}

                    <div className="rounded-xl border border-slate-200 bg-white p-5">
                      <p className="text-sm font-semibold">Curso al que postula</p>
                      <p className="mt-2 rounded-lg bg-[#F8FBFD] p-3 text-sm">{resumen.nivel}</p>
                    </div>

                    <fieldset disabled={fichaSoloLectura || guardandoFicha} className="space-y-6 rounded-xl border border-slate-200 bg-white p-5">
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

                    <fieldset disabled={fichaSoloLectura || guardandoFicha} className="space-y-6 rounded-xl border border-slate-200 bg-white p-5">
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
                      <p className="text-xs text-[var(--brand-subtext)]">
                        ¿Ya matriculaste a otro hijo? Usa el mismo documento y correo de apoderado: desde el segundo
                        hermano, el arancel anual tiene {DESCUENTO_HERMANO.porcentaje}% de descuento.
                      </p>
                    </fieldset>

                    <fieldset disabled={fichaSoloLectura || guardandoFicha} className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
                      <legend className="text-lg font-bold">Contacto de emergencia</legend>
                      <div className="grid gap-4 sm:grid-cols-2">
                        {renderCampoTexto('emergencia_nombre', 'Nombre completo')}
                        {renderCampoTexto('emergencia_telefono', 'Teléfono', 'tel')}
                        {renderCampoTexto('emergencia_parentesco', 'Parentesco (opcional)', 'text', false)}
                      </div>
                    </fieldset>

                    <fieldset disabled={fichaSoloLectura || guardandoFicha} className="rounded-xl border border-slate-200 bg-white p-5">
                      <legend className="text-lg font-bold">Arancel anual · se paga en enero</legend>
                      <div className="mt-3 grid gap-3 sm:grid-cols-2">
                        {[
                          { value: 'contado', label: 'Al contado' },
                          { value: 'cuotas', label: 'En cuotas con tarjeta de crédito' },
                        ].map((option) => (
                          <label
                            key={option.value}
                            className={`flex cursor-pointer items-center gap-3 rounded-xl border p-4 text-sm ${
                              ficha.forma_pago_arancel === option.value
                                ? 'border-[#2E6DA4] bg-[#EAF2F8]'
                                : 'border-slate-200 bg-white'
                            }`}
                          >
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

                    {errorFicha && errorFicha.campo === null && (
                      <p role="alert" className="rounded-xl border border-[#E96A6A]/30 bg-[#E96A6A]/10 p-4 text-sm font-semibold text-[#9F3030]">
                        {errorFicha.mensaje}
                      </p>
                    )}

                    <div className="flex flex-col gap-3">
                      <button
                        type="submit"
                        disabled={fichaSoloLectura}
                        className="rounded-xl bg-[#2E6DA4] px-5 py-3.5 text-sm font-bold text-white transition-colors hover:bg-[#1F5683] disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        Guardar y continuar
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
                        Cancelar matrícula y liberar los cupos
                      </button>
                    )}
                  </div>
                </div>

                  </div>
                  <aside className="h-fit space-y-4 rounded-2xl border border-slate-200 bg-white p-5 lg:sticky lg:top-6">
                    <h3 className="text-lg font-bold">Tu selección</h3>
                    <p className="text-sm"><span className="font-semibold">Curso:</span> {resumen?.nivel ?? nivel}</p>
                    <ul className="space-y-2">
                      {subjects.map((subject) => {
                        const selectedOption = (opcionesPorAsignatura[subject] ?? [])
                          .find((option) => option.key === selecciones[subject])
                        return (
                          <li key={subject} className="rounded-lg bg-[#F8FBFD] p-3 text-sm">
                            <span className="font-semibold">{subject}:</span>{' '}
                            {selectedOption ? formatHorario(selectedOption.horario) : 'Sin selección'}
                          </li>
                        )
                      })}
                    </ul>
                    <p className="rounded-xl border border-[#F5D372]/70 bg-[#F5D372]/20 p-4 text-sm leading-6">
                      {reserva
                        ? `Tus cupos están apartados hasta las ${new Date(reserva.expiresAt).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' })}. Si se acaba el tiempo, se liberan y puedes empezar de nuevo.`
                        : 'No hay una reserva vigente; los cupos no están apartados.'}
                    </p>
                  </aside>
                </div>
              </div>
            </section>
          ) : etapa === 'seleccion' ? (
            <section className="mx-auto mt-10 max-w-5xl pb-24 sm:pb-0" aria-labelledby="horarios-title">
              {(reserva || recuperandoReserva) && (
                <p role="status" className="mb-6 rounded-xl border border-[#F5D372]/70 bg-[#F5D372]/20 p-4 text-sm">
                  Para cambiar horarios hay que cancelar esta reserva y empezar de nuevo.
                </p>
              )}

              <div className="grid gap-6 lg:grid-cols-[minmax(0,1.35fr)_minmax(280px,0.65fr)]">
                <div className="space-y-5">
                  <h2 id="horarios-title" className="sr-only">Horarios por asignatura</h2>
                {subjects.map((subject) => {
                  const options = opcionesPorAsignatura[subject] ?? []
                  const eligioAsignatura = Boolean(selecciones[subject])

                  return (
                    <article key={subject} className="rounded-2xl border border-slate-200 bg-[#F8FBFD] p-5">
                      <div className="flex items-center justify-between gap-3">
                        <h3 className="text-lg font-bold">{subject}</h3>
                        <span className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold ${
                          eligioAsignatura ? 'bg-[#3D7A56]/10 text-[#285F45]' : 'bg-slate-100 text-[#44556B]'
                        }`}>
                          {eligioAsignatura ? 'Elegido' : 'Falta elegir'}
                        </span>
                      </div>
                      {options.length === 0 ? (
                        <p className="mt-3 rounded-xl bg-[#F8FBFD] p-4 text-sm text-[var(--brand-subtext)]">
                          No hay horarios publicados para esta asignatura y nivel.
                        </p>
                      ) : (
                        <div role="radiogroup" aria-label={`Horarios de ${subject}`} className="mt-4 grid gap-3 md:grid-cols-2">
                          {options.map((option) => {
                            const full = option.cuposDisponibles === 0
                            const selected = selecciones[subject] === option.key
                            const asignaturaEnCruce = !selected && subjects.find((otherSubject) => {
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
                                disabled={Boolean(reserva) || recuperandoReserva || (!selected && (full || Boolean(asignaturaEnCruce)))}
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
                                className={`flex cursor-pointer gap-3 rounded-xl border p-4 text-left transition-colors ${
                                  selected
                                    ? 'border-[#4B8ECB] bg-[#5B9CD8]/10'
                                    : 'border-slate-200 hover:border-[#5B9CD8]/60'
                                } ${(Boolean(reserva) || recuperandoReserva || (!selected && (full || Boolean(asignaturaEnCruce)))) ? 'cursor-not-allowed opacity-70' : ''}`}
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
                                  <span className="block font-semibold">{formatHorario(option.horario)}</span>
                                  <span className={`mt-2 block text-xs font-semibold ${
                                    full || asignaturaEnCruce ? 'text-[#9F3030]' : 'text-[#3D7A56]'
                                  }`}>
                                    {full
                                      ? 'Sin cupos'
                                      : asignaturaEnCruce
                                        ? `Se cruza con ${asignaturaEnCruce}`
                                        : `Quedan ${option.cuposDisponibles} cupos libres`}
                                  </span>
                                </span>
                              </button>
                            )
                          })}
                        </div>
                      )}
                    </article>
                  )
                })}
              </div>

                <aside className="h-fit space-y-5 rounded-2xl border border-slate-200 bg-[#F8FBFD] p-5 lg:sticky lg:top-6">
                  <div className="flex items-center justify-between gap-3">
                    <h2 className="text-lg font-bold">Tu semana</h2>
                    <p className="text-sm font-bold text-[#1A2C42]">{cantidadSeleccionada} de 5</p>
                  </div>
                  <div
                    aria-label={`${cantidadSeleccionada} de 5 asignaturas elegidas`}
                    className="flex gap-1.5"
                  >
                    {subjects.map((subject, indice) => (
                      <span
                        key={subject}
                        aria-hidden="true"
                        className={`h-1.5 flex-1 rounded-full ${
                          indice < cantidadSeleccionada ? 'bg-[#3D7A56]' : 'bg-slate-300'
                        }`}
                      />
                    ))}
                  </div>

                  <div className="space-y-3">
                    {diasSemana.map((dia) => {
                      const horariosDelDia = horariosPorDia.get(dia.clave) ?? []
                      return (
                        <section key={dia.clave} className="rounded-xl bg-white p-3">
                          <h3 className="text-sm font-bold">{dia.nombre}</h3>
                          {horariosDelDia.length === 0 ? (
                            <p className="mt-1 text-xs text-[var(--brand-subtext)]">Sin clases</p>
                          ) : (
                            <ul className="mt-2 space-y-2">
                              {horariosDelDia.map((horario) => (
                                <li key={`${horario.asignatura}-${horario.horario}`} className="text-xs">
                                  <span className="font-semibold">{horario.asignatura}</span>
                                  <span className="mt-0.5 block text-[var(--brand-subtext)]">
                                    {formatHorario(horario.horario)}
                                  </span>
                                </li>
                              ))}
                            </ul>
                          )}
                        </section>
                      )
                    })}
                  </div>

                  <p className="rounded-xl border border-[#F5D372]/70 bg-[#F5D372]/20 p-4 text-sm leading-6">
                    Al apartar, los cupos quedan guardados por {MINUTOS_RESERVA} minutos para completar la ficha, los documentos y el pago.
                  </p>
                  {botonPrincipalSeleccion()}
                </aside>
              </div>

              <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
                {!reserva && !recuperandoReserva && (
                  <button
                    type="button"
                    onClick={() => {
                      setActionError(null)
                      setEtapa('curso')
                    }}
                    className="text-sm font-semibold text-[#1F5683] underline underline-offset-2"
                  >
                    Cambiar curso o fecha
                  </button>
                )}
                <button
                  type="button"
                  onClick={cancelarProceso}
                  disabled={cantidadSeleccionada === 0 || creatingReservation}
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#E96A6A]/40 px-5 py-3 text-sm font-bold text-[#9F3030] transition-colors hover:bg-[#E96A6A]/10 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                  {reserva || recuperandoReserva ? 'Cancelar reserva' : 'Cancelar selección'}
                </button>
              </div>

              <div className="sticky bottom-0 z-20 -mx-6 mt-6 space-y-2 border-t border-slate-200 bg-white/95 px-6 py-4 shadow-[0_-8px_24px_rgba(26,44,66,0.12)] backdrop-blur sm:hidden">
                <p className="text-center text-sm font-semibold">
                  {cantidadSeleccionada} de 5 elegidas
                </p>
                {botonPrincipalSeleccion()}
              </div>
            </section>
          ) : null}

          {notice && etapa !== 'confirmada' && (
            <p role="status" className="mx-auto mt-6 max-w-3xl rounded-xl border border-[#5B9CD8]/30 bg-[#5B9CD8]/10 p-4 text-sm">
              <Clock3 className="mr-2 inline h-4 w-4" aria-hidden="true" />
              {notice}
            </p>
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
            <p className="mt-4 text-sm text-[var(--brand-subtext)]">
              ¿Tuviste un problema?{' '}
              <Link href="/soporte" className="font-semibold text-[#1F5683] underline underline-offset-2">
                Reportar un problema
              </Link>
            </p>
          </div>
        </section>

        <p className="py-6 text-center text-xs text-[var(--brand-subtext)]">
          © {currentYear ?? ''} Colegio Virtual Esencia
        </p>
      </div>
    </main>
  )
}
