'use client'

import { useEffect, useState } from 'react'

export interface ClaseHorario {
  bloque_id: string
  nivel: string
  asignatura: string
  horario: string
  dia_numero: number | null
  dia: string | null
  hora_inicio: string | null
  hora_fin: string | null
  profesor: string | null
  classroom_url: string | null
}

const DIAS_SEMANA = [
  { numero: 1, nombre: 'Lunes' },
  { numero: 2, nombre: 'Martes' },
  { numero: 3, nombre: 'Miércoles' },
  { numero: 4, nombre: 'Jueves' },
  { numero: 5, nombre: 'Viernes' },
  { numero: 6, nombre: 'Sábado' },
  { numero: 7, nombre: 'Domingo' },
]

const DIA_HOY_SANTIAGO: Record<string, number> = {
  Monday: 1,
  Tuesday: 2,
  Wednesday: 3,
  Thursday: 4,
  Friday: 5,
  Saturday: 6,
  Sunday: 7,
}

function diaActualEnSantiago(): number | null {
  const nombreDia = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Santiago',
    weekday: 'long',
  }).format(new Date())
  return DIA_HOY_SANTIAGO[nombreDia] ?? null
}

function obtenerUrlSegura(value: string | null): string | null {
  if (!value) return null

  try {
    const url = new URL(value)
    if (url.protocol === 'https:' || url.protocol === 'http:') {
      return url.toString()
    }
  } catch {
    return null
  }
  return null
}

function ClaseCard({
  clase,
  horario,
}: {
  clase: ClaseHorario
  horario: string
}) {
  const classroomUrl = obtenerUrlSegura(clase.classroom_url)

  return (
    <article className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
      <h4 className="break-words text-sm font-bold text-[#1A2C42]">{clase.asignatura}</h4>
      <p className="mt-2 text-sm font-semibold tabular-nums text-slate-700">{horario}</p>
      {clase.profesor !== null && (
        <p className="mt-2 break-words text-xs text-slate-600">Profesor: {clase.profesor}</p>
      )}
      {classroomUrl ? (
        <a
          href={classroomUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-3 flex min-h-10 w-full items-center justify-center rounded-lg bg-[#5B9CD8] px-2 py-2 text-center text-xs font-bold text-white transition-colors hover:bg-[#4B8ECB] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4B8ECB]"
        >
          Entrar a Classroom
        </a>
      ) : (
        <p className="mt-3 text-xs text-slate-500">Enlace de Classroom: próximamente</p>
      )}
    </article>
  )
}

export default function CalendarioSemanal({ clases }: { clases: ClaseHorario[] }) {
  const [diaHoy, setDiaHoy] = useState<number | null>(null)

  useEffect(() => {
    const actualizarDia = () => setDiaHoy(diaActualEnSantiago())
    actualizarDia()
    const intervalId = window.setInterval(actualizarDia, 60_000)
    return () => window.clearInterval(intervalId)
  }, [])

  const clasesPorDia = new Map<number, ClaseHorario[]>()
  for (const dia of DIAS_SEMANA) clasesPorDia.set(dia.numero, [])
  const otrosHorarios: ClaseHorario[] = []

  for (const clase of clases) {
    if (clase.dia_numero === null) {
      otrosHorarios.push(clase)
    } else {
      clasesPorDia.get(clase.dia_numero)?.push(clase)
    }
  }

  for (const clasesDelDia of clasesPorDia.values()) {
    clasesDelDia.sort((a, b) => (a.hora_inicio ?? '').localeCompare(b.hora_inicio ?? ''))
  }

  return (
    <div>
      <div
        aria-label="Calendario semanal de clases"
        className="grid grid-cols-1 gap-3 lg:grid-cols-7"
      >
        {DIAS_SEMANA.map(({ numero, nombre }) => {
          const esHoy = diaHoy === numero
          const clasesDelDia = clasesPorDia.get(numero) ?? []

          return (
            <section
              key={numero}
              aria-label={`Clases del ${nombre}${esHoy ? ', hoy' : ''}`}
              className={`min-w-0 rounded-2xl border p-3 ${
                esHoy
                  ? 'border-[#4B8ECB] bg-[#EAF2F8] ring-2 ring-[#4B8ECB]/20'
                  : 'border-slate-200 bg-slate-50'
              }`}
            >
              <h3 className="flex min-h-8 items-center justify-between gap-2 text-sm font-bold text-[#1A2C42]">
                <span>{nombre}</span>
                {esHoy && (
                  <span className="rounded-full bg-[#4B8ECB] px-2 py-1 text-[10px] font-bold uppercase tracking-wide text-white">
                    Hoy
                  </span>
                )}
              </h3>
              <div className="mt-3 space-y-3">
                {clasesDelDia.length > 0 ? (
                  clasesDelDia.map((clase) => (
                    <ClaseCard
                      key={clase.bloque_id}
                      clase={clase}
                      horario={clase.hora_inicio && clase.hora_fin
                        ? `${clase.hora_inicio} – ${clase.hora_fin}`
                        : clase.horario}
                    />
                  ))
                ) : (
                  <p className="rounded-xl bg-white px-3 py-4 text-center text-xs text-slate-500">
                    Sin clases
                  </p>
                )}
              </div>
            </section>
          )
        })}
      </div>

      {otrosHorarios.length > 0 && (
        <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
          <h3 className="text-base font-bold text-[#1A2C42]">Otros horarios</h3>
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {otrosHorarios.map((clase) => (
              <ClaseCard
                key={clase.bloque_id}
                clase={clase}
                horario={clase.horario}
              />
            ))}
          </div>
        </section>
      )}
    </div>
  )
}
