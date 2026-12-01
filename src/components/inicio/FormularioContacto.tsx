'use client'

import { useState, type FormEvent } from 'react'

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
  'w-full bg-[#EAF2F8] border border-slate-300 rounded-xl p-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#5B9CD8] transition-all'

export default function FormularioContacto() {
  const [enviando, setEnviando] = useState(false)
  const [mensaje, setMensaje] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const enviar = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setEnviando(true)
    setMensaje(null)
    setError(null)

    const form = event.currentTarget
    const formData = new FormData(form)
    try {
      const response = await fetch('/api/contacto', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nombre: formData.get('nombre'),
          correo: formData.get('correo'),
          telefono: formData.get('telefono'),
          nivel: formData.get('nivel'),
          mensaje: formData.get('mensaje'),
        }),
        cache: 'no-store',
      })
      const result: unknown = await response.json()
      if (!response.ok) {
        setError(
          typeof result === 'object'
            && result !== null
            && 'error' in result
            && typeof result.error === 'string'
            ? result.error
            : 'No pudimos enviar tu consulta. Intenta nuevamente.',
        )
        return
      }

      form.reset()
      setMensaje('Tu consulta fue enviada. El equipo administrativo te contactará pronto.')
    } catch {
      setError('No pudimos conectar con el servicio de consultas. Intenta nuevamente.')
    } finally {
      setEnviando(false)
    }
  }

  return (
    <form
      onSubmit={enviar}
      className="bg-white text-[#1A2C42] p-8 rounded-3xl shadow-xl text-left space-y-5 border border-slate-200"
    >
      <div className="grid md:grid-cols-2 gap-5">
        <div>
          <label htmlFor="contacto-nombre" className="block text-xs font-bold text-[#1A2C42] mb-1.5">
            Nombre del Apoderado
          </label>
          <input
            id="contacto-nombre"
            name="nombre"
            type="text"
            autoComplete="name"
            className={claseCampo}
            placeholder="Ej. Constanza Silva"
            required
          />
        </div>
        <div>
          <label htmlFor="contacto-correo" className="block text-xs font-bold text-[#1A2C42] mb-1.5">
            Correo Electrónico
          </label>
          <input
            id="contacto-correo"
            name="correo"
            type="email"
            autoComplete="email"
            className={claseCampo}
            placeholder="ejemplo@correo.cl"
            required
          />
        </div>
      </div>

      <div className="grid md:grid-cols-2 gap-5">
        <div>
          <label htmlFor="contacto-telefono" className="block text-xs font-bold text-[#1A2C42] mb-1.5">
            Teléfono de Contacto
          </label>
          <input
            id="contacto-telefono"
            name="telefono"
            type="tel"
            autoComplete="tel"
            className={claseCampo}
            placeholder="+56 9 1234 5678"
          />
        </div>
        <div>
          <label htmlFor="contacto-nivel" className="block text-xs font-bold text-[#1A2C42] mb-1.5">
            Nivel Educativo de Interés
          </label>
          <select id="contacto-nivel" name="nivel" className={claseCampo} required>
            {NIVELES.map((nivel) => (
              <option key={nivel}>{nivel}</option>
            ))}
          </select>
        </div>
      </div>

      <div>
        <label htmlFor="contacto-mensaje" className="block text-xs font-bold text-[#1A2C42] mb-1.5">
          Mensaje o Consulta Especial
        </label>
        <textarea
          id="contacto-mensaje"
          name="mensaje"
          rows={4}
          className={claseCampo}
          placeholder="Cuéntanos si requieres nivelación, apoyo psicopedagógico o consultas de horarios..."
        />
      </div>

      {error && (
        <p role="alert" className="rounded-xl border border-[#E96A6A]/30 bg-[#E96A6A]/10 p-4 text-sm font-semibold text-[#9F3030]">
          {error}
        </p>
      )}
      {mensaje && (
        <p role="status" className="rounded-xl border border-[#71C997]/40 bg-[#71C997]/10 p-4 text-sm font-semibold text-[#285F45]">
          {mensaje}
        </p>
      )}

      <button
        type="submit"
        disabled={enviando}
        className="w-full bg-[#5B9CD8] hover:bg-[#4B8ECB] text-white font-bold py-3.5 rounded-xl transition-all shadow-md hover:shadow-lg active:scale-95 text-base cursor-pointer disabled:cursor-not-allowed disabled:opacity-60"
      >
        {enviando ? 'Enviando...' : 'Enviar Consulta'}
      </button>
    </form>
  )
}
