// Reglas de la matrícula en línea de Colegio Virtual Esencia.
// Para cambiar el año escolar o los límites, edita SOLO las constantes de este bloque.
// Este archivo no importa nada: lo usan la página /matricula, las rutas del servidor
// y la prueba reglas-matricula.test.mjs (que se ejecuta con node).

/** Año escolar de la matrícula. La edad se mide cumplida al 31 de marzo de este año (criterio MINEDUC). */
export const ANIO_ESCOLAR_MATRICULA = 2027
/** Años de diferencia permitidos respecto de la edad esperada del curso (±). */
export const EDAD_TOLERANCIA = 1
/** Edad mínima al 31 de marzo para cualquier curso (1.º Básico la exige el MINEDUC). */
export const EDAD_MINIMA_PRIMERO_BASICO = 6
/** Edad máxima al 31 de marzo para cualquier curso (menores de 18). */
export const EDAD_MAXIMA = 17
/** Minutos que quedan apartados los cupos al elegir los horarios. */
export const MINUTOS_RESERVA = 15

export type EstadoEdad =
  | 'ok'
  | 'no_corresponde'
  | 'mayor_de_edad'
  | 'muy_pequeno'
  | 'fecha_invalida'
  | 'nivel_sin_regla'

export interface RangoEdad {
  esperada: number
  minima: number
  maxima: number
}

export interface ResultadoEdad {
  estado: EstadoEdad
  edad: number | null
  minima: number | null
  maxima: number | null
  mensaje: string
}

const NUMEROS_EN_PALABRAS: Record<string, number> = {
  primero: 1,
  primer: 1,
  segundo: 2,
  tercero: 3,
  tercer: 3,
  cuarto: 4,
  quinto: 5,
  sexto: 6,
  septimo: 7,
  setimo: 7,
  octavo: 8,
}

const NUMEROS_ROMANOS: Record<string, number> = { i: 1, ii: 2, iii: 3, iv: 4 }

// Reconoce "1.º Básico", "1° básico", "1ro básico", "primero básico", "I medio", "IV Medio",
// "4 medio" o "cuarto medio", aunque el nombre tenga texto extra ("1.º Medio prueba").
const PATRON_NIVEL =
  /(?:^|[^a-z0-9])(\d{1,2}|iv|i{1,3}|primero|primer|segundo|tercero|tercer|cuarto|quinto|sexto|septimo|setimo|octavo)\s*\.?\s*(?:[\u00ba\u00b0]|(?:ero|ro|o|do|to|vo|mo|no|er)(?![a-z]))?\s*\.?\s*(basico|basica|medio|media)(?![a-z])/

function normalizar(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

/** Curso como número de 1 (1.º Básico) a 12 (4.º Medio). null si el nombre no se reconoce. */
export function gradoDesdeNivel(nivel: string): number | null {
  const coincidencia = PATRON_NIVEL.exec(normalizar(nivel))
  if (!coincidencia) return null

  const token = coincidencia[1]
  const numero = /^\d+$/.test(token)
    ? Number(token)
    : NUMEROS_ROMANOS[token] ?? NUMEROS_EN_PALABRAS[token] ?? null
  if (numero === null) return null

  if (coincidencia[2].startsWith('medi')) {
    return numero >= 1 && numero <= 4 ? 8 + numero : null
  }
  return numero >= 1 && numero <= 8 ? numero : null
}

/**
 * Edad cumplida al 31 de marzo del año escolar. Solo acepta 'AAAA-MM-DD' con una fecha real.
 * No usa new Date('AAAA-MM-DD') para evitar corrimientos por zona horaria.
 * null si la fecha es inválida, anterior a 1920 o posterior a hoy.
 */
export function edadAlCorte(
  fechaIso: string,
  anio: number = ANIO_ESCOLAR_MATRICULA,
  hoy: Date = new Date(),
): number | null {
  const partes = /^(\d{4})-(\d{2})-(\d{2})$/.exec(fechaIso)
  if (!partes) return null

  const year = Number(partes[1])
  const mes = Number(partes[2])
  const dia = Number(partes[3])
  if (year < 1920) return null

  const fecha = new Date(Date.UTC(year, mes - 1, dia))
  if (
    fecha.getUTCFullYear() !== year
    || fecha.getUTCMonth() !== mes - 1
    || fecha.getUTCDate() !== dia
  ) return null

  const hoyUtc = Date.UTC(hoy.getFullYear(), hoy.getMonth(), hoy.getDate())
  if (fecha.getTime() > hoyUtc) return null

  // Quien nace después de marzo todavía no cumple años al 31 de marzo.
  return anio - year - (mes > 3 ? 1 : 0)
}

/** Edad esperada (tabla MINEDUC) y rango permitido para un curso de 1 a 12. */
export function rangoEdad(grado: number): RangoEdad {
  const esperada = grado + 5
  return {
    esperada,
    minima: Math.max(esperada - EDAD_TOLERANCIA, EDAD_MINIMA_PRIMERO_BASICO),
    maxima: Math.min(esperada + EDAD_TOLERANCIA, EDAD_MAXIMA),
  }
}

/** Revisa si la fecha de nacimiento corresponde al curso. El mensaje sirve tal cual para la familia. */
export function evaluarEdad(
  nivel: string,
  fechaIso: string,
  anio: number = ANIO_ESCOLAR_MATRICULA,
  hoy: Date = new Date(),
): ResultadoEdad {
  const grado = gradoDesdeNivel(nivel)
  if (grado === null) {
    return {
      estado: 'nivel_sin_regla',
      edad: null,
      minima: null,
      maxima: null,
      mensaje: 'Este curso no tiene una regla de edad configurada. Escríbenos para revisarlo.',
    }
  }

  const { minima, maxima } = rangoEdad(grado)
  const edad = edadAlCorte(fechaIso, anio, hoy)
  if (edad === null) {
    return { estado: 'fecha_invalida', edad, minima, maxima, mensaje: 'Revisa la fecha de nacimiento del estudiante.' }
  }
  if (edad > EDAD_MAXIMA) {
    return {
      estado: 'mayor_de_edad',
      edad,
      minima,
      maxima,
      mensaje: `Colegio Virtual Esencia atiende a estudiantes menores de ${EDAD_MAXIMA + 1} años. Al 31 de marzo de ${anio} tendrá ${edad} años.`,
    }
  }
  if (edad < EDAD_MINIMA_PRIMERO_BASICO) {
    return {
      estado: 'muy_pequeno',
      edad,
      minima,
      maxima,
      mensaje: `Aún no tiene la edad para 1.º Básico: debe tener ${EDAD_MINIMA_PRIMERO_BASICO} años cumplidos al 31 de marzo de ${anio}.`,
    }
  }
  if (edad < minima || edad > maxima) {
    return {
      estado: 'no_corresponde',
      edad,
      minima,
      maxima,
      mensaje: `${nivel} no corresponde a su edad. Al 31 de marzo de ${anio} tendrá ${edad} años, y este curso es para estudiantes de ${minima} a ${maxima} años.`,
    }
  }
  return {
    estado: 'ok',
    edad,
    minima,
    maxima,
    mensaje: `Corresponde a ${nivel}: tendrá ${edad} años al 31 de marzo de ${anio}.`,
  }
}

/** Ordena por curso (1.º Básico … 4.º Medio); los nombres sin regla quedan al final. */
export function ordenarNiveles(niveles: string[]): string[] {
  return [...niveles].sort((a, b) => {
    const gradoA = gradoDesdeNivel(a) ?? 99
    const gradoB = gradoDesdeNivel(b) ?? 99
    return gradoA - gradoB || a.localeCompare(b, 'es')
  })
}

/** De la lista recibida, los cursos que aceptan esa edad, en orden. */
export function nivelesSugeridos(edad: number, niveles: string[]): string[] {
  return ordenarNiveles(niveles).filter((nivel) => {
    const grado = gradoDesdeNivel(nivel)
    if (grado === null) return false
    const { minima, maxima } = rangoEdad(grado)
    return edad >= minima && edad <= maxima
  })
}
