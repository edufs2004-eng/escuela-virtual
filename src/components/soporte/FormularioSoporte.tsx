'use client'

import Link from 'next/link'
import { useEffect, useState, type FormEvent } from 'react'
import { MOTIVOS_SOPORTE, type CodigoMotivoSoporte } from '@/config/soporte'

const NIVELES = [
  '1° Básico',
  '2° Básico',
  '3° Básico',
  '4° Básico',
  '5° Básico',
  '6° Básico',
  '7° Básico',
  '8° Básico',
  'I Medio',
  'II Medio',
  'III Medio',
  'IV Medio',
]

const claseCampo =
  'w-full rounded-xl border border-slate-300 bg-[#EAF2F8] p-3 text-sm transition-all focus:outline-none focus:ring-2 focus:ring-[#5B9CD8]'

type CampoFormulario = 'motivo' | 'titulo' | 'descripcion' | 'nombre' | 'correo' | 'telefono' | 'nivel'

interface FormularioSoporteProps {
  motivoInicial?: CodigoMotivoSoporte
  referencia?: string
}

function esRegistro(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

export default function FormularioSoporte({
  motivoInicial,
  referencia,
}: FormularioSoporteProps) {
  const [motivo, setMotivo] = useState<CodigoMotivoSoporte | ''>(motivoInicial ?? '')
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [campoError, setCampoError] = useState<CampoFormulario | null>(null)
  const [correoEnviado, setCorreoEnviado] = useState<string | null>(null)

  useEffect(() => {
    if (!campoError) return
    const id = campoError === 'motivo' ? 'soporte-motivo-pago' : `soporte-${campoError}`
    document.getElementById(id)?.focus()
  }, [campoError])

  const enviar = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError(null)
    setCampoError(null)

    if (!motivo) {
      setError('Elige la razón del problema.')
      setCampoError('motivo')
      return
    }

    const form = event.currentTarget
    const formData = new FormData(form)
    const titulo = String(formData.get('titulo') ?? '').trim()
    if (motivo === 'otro' && (titulo.length < 3 || titulo.length > 80)) {
      setError('Escribe la razón del problema.')
      setCampoError('titulo')
      return
    }

    setEnviando(true)
    try {
      const response = await fetch('/api/soporte', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          motivo,
          titulo,
          descripcion: formData.get('descripcion'),
          nombre: formData.get('nombre'),
          correo: formData.get('correo'),
          telefono: formData.get('telefono'),
          nivel: formData.get('nivel'),
          referencia,
          sitio_web: formData.get('sitio_web'),
        }),
        cache: 'no-store',
      })
      const result: unknown = await response.json()

      if (!response.ok) {
        const mensaje = esRegistro(result) && typeof result.error === 'string'
          ? result.error
          : 'No pudimos enviar tu reporte. Intenta nuevamente.'
        const camposValidos: CampoFormulario[] = [
          'motivo', 'titulo', 'descripcion', 'nombre', 'correo', 'telefono', 'nivel',
        ]
        const campo = esRegistro(result)
          && typeof result.campo === 'string'
          && camposValidos.includes(result.campo as CampoFormulario)
          ? result.campo as CampoFormulario
          : null
        setError(mensaje)
        setCampoError(campo)
        return
      }

      setCorreoEnviado(String(formData.get('correo') ?? '').trim())
    } catch {
      setError('No pudimos conectar con el servicio de soporte. Intenta nuevamente.')
    } finally {
      setEnviando(false)
    }
  }

  const enviarOtroReporte = () => {
    setCorreoEnviado(null)
    setMotivo('')
    setError(null)
    setCampoError(null)
  }

  return (
    <div className="mx-auto max-w-[760px] space-y-6">
      {correoEnviado !== null ? (
        <section
          role="status"
          className="space-y-5 rounded-3xl border border-slate-200 bg-white p-8 text-center text-[#1A2C42] shadow-xl"
        >
          <h1 className="text-2xl font-extrabold">Recibimos tu reporte</h1>
          <p>Te responderemos a {correoEnviado} lo antes posible.</p>
          <button
            type="button"
            onClick={enviarOtroReporte}
            className="rounded-xl bg-[#2E6DA4] px-6 py-3.5 font-bold text-white transition-colors hover:bg-[#1F5683] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1F5683]"
          >
            Enviar otro reporte
          </button>
        </section>
      ) : (
        <form
          onSubmit={enviar}
          className="space-y-6 rounded-3xl border border-slate-200 bg-white p-6 text-left text-[#1A2C42] shadow-xl sm:p-8"
        >
          <header className="space-y-2">
            <h1 className="text-2xl font-extrabold sm:text-3xl">Reportar un problema</h1>
            <p className="text-sm leading-relaxed text-[var(--brand-subtext)]">
              Cuéntanos qué pasó con tu matrícula o tu pago. Te responderemos al correo que indiques.
            </p>
          </header>

          {referencia && (
            <p className="rounded-xl bg-[#EAF2F8] p-3 text-sm font-semibold">
              Referencia del pago: {referencia.slice(0, 8)}
            </p>
          )}

          {error && (
            <p role="alert" className="rounded-xl border border-[#E96A6A]/30 bg-[#E96A6A]/10 p-4 text-sm font-semibold text-[#9F3030]">
              {error}
            </p>
          )}

          <fieldset
            aria-invalid={campoError === 'motivo'}
            className={`space-y-3 rounded-2xl border p-4 sm:p-5 ${campoError === 'motivo' ? 'border-[#9F3030]' : 'border-slate-200'}`}
          >
            <legend className="px-1 text-sm font-bold">Razón del problema (obligatorio)</legend>
            <div className="grid gap-3 sm:grid-cols-2">
              {MOTIVOS_SOPORTE.map((opcion, indice) => (
                <label
                  key={opcion.codigo}
                  className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 text-sm transition-colors ${
                    motivo === opcion.codigo
                      ? 'border-[#2E6DA4] bg-[#EAF2F8]'
                      : 'border-slate-200 hover:border-[#5B9CD8]'
                  }`}
                >
                  <input
                    id={indice === 0 ? 'soporte-motivo-pago' : `soporte-motivo-${opcion.codigo}`}
                    type="radio"
                    name="motivo"
                    value={opcion.codigo}
                    checked={motivo === opcion.codigo}
                    onChange={() => setMotivo(opcion.codigo)}
                    aria-invalid={campoError === 'motivo'}
                    className="mt-0.5 h-4 w-4 accent-[#2E6DA4]"
                  />
                  <span>{opcion.texto}</span>
                </label>
              ))}
            </div>
          </fieldset>

          {motivo === 'otro' && (
            <div>
              <label htmlFor="soporte-titulo" className="mb-1.5 block text-xs font-bold">
                Escribe la razón del problema
              </label>
              <input
                id="soporte-titulo"
                name="titulo"
                type="text"
                maxLength={80}
                aria-invalid={campoError === 'titulo'}
                className={claseCampo}
                placeholder="Ej.: No me llegó el correo para crear la contraseña"
              />
            </div>
          )}

          <div>
            <label htmlFor="soporte-descripcion" className="mb-1.5 block text-xs font-bold">
              Descripción (opcional)
            </label>
            <textarea
              id="soporte-descripcion"
              name="descripcion"
              rows={5}
              maxLength={3000}
              aria-invalid={campoError === 'descripcion'}
              className={claseCampo}
              placeholder="Por ejemplo: qué estabas haciendo, qué mensaje apareció y a qué hora."
            />
          </div>

          <fieldset className="space-y-5 rounded-2xl border border-slate-200 p-4 sm:p-5">
            <legend className="px-1 text-sm font-bold">Tus datos</legend>
            <div className="grid gap-5 md:grid-cols-2">
              <div>
                <label htmlFor="soporte-nombre" className="mb-1.5 block text-xs font-bold">
                  Nombre del apoderado
                </label>
                <input
                  id="soporte-nombre"
                  name="nombre"
                  type="text"
                  autoComplete="name"
                  required
                  minLength={3}
                  maxLength={120}
                  aria-invalid={campoError === 'nombre'}
                  className={claseCampo}
                  placeholder="Ej. Constanza Silva"
                />
              </div>
              <div>
                <label htmlFor="soporte-correo" className="mb-1.5 block text-xs font-bold">
                  Correo electrónico
                </label>
                <input
                  id="soporte-correo"
                  name="correo"
                  type="email"
                  autoComplete="email"
                  required
                  maxLength={254}
                  aria-invalid={campoError === 'correo'}
                  className={claseCampo}
                  placeholder="ejemplo@correo.cl"
                />
              </div>
              <div>
                <label htmlFor="soporte-telefono" className="mb-1.5 block text-xs font-bold">
                  Teléfono (opcional)
                </label>
                <input
                  id="soporte-telefono"
                  name="telefono"
                  type="tel"
                  autoComplete="tel"
                  maxLength={30}
                  aria-invalid={campoError === 'telefono'}
                  className={claseCampo}
                  placeholder="+56 9 1234 5678"
                />
              </div>
              <div>
                <label htmlFor="soporte-nivel" className="mb-1.5 block text-xs font-bold">
                  Curso del estudiante
                </label>
                <select
                  id="soporte-nivel"
                  name="nivel"
                  required
                  aria-invalid={campoError === 'nivel'}
                  className={claseCampo}
                >
                  {NIVELES.map((nivel) => <option key={nivel}>{nivel}</option>)}
                </select>
              </div>
            </div>
          </fieldset>

          <div
            className="absolute -left-[10000px] top-auto h-px w-px overflow-hidden"
            aria-hidden="true"
          >
            <label htmlFor="soporte-sitio-web">Sitio web</label>
            <input
              id="soporte-sitio-web"
              name="sitio_web"
              type="text"
              tabIndex={-1}
              autoComplete="off"
            />
          </div>

          <button
            type="submit"
            disabled={enviando}
            className="w-full cursor-pointer rounded-xl bg-[#2E6DA4] py-3.5 text-base font-bold text-white shadow-md transition-colors hover:bg-[#1F5683] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1F5683] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {enviando ? 'Enviando…' : 'Enviar reporte'}
          </button>
        </form>
      )}

      <p className="text-center text-sm text-[#1A2C42]">
        ¿Es una consulta general sobre el colegio? Usa el{' '}
        <Link href="/#contacto" className="font-semibold text-[#1F5683] underline underline-offset-2 hover:text-[#1A2C42]">
          formulario de contacto
        </Link>
        .
      </p>
    </div>
  )
}
