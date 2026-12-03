# Flujo de matrícula y regla de edad · instrucciones para Copilot

Colegio Virtual Esencia · 3 de diciembre de 2026 · versión 2 (con las respuestas sobre documentos, tiempo y soporte)
**Visual aprobada:** https://claude.ai/artifact/Jm5p31jkAJqCxeeTxmqV5Q (incluye la pantalla de soporte)
**Ubicación sugerida en el repositorio:** `docs/desarrollo/mejora-flujo-matricula.md`

---

## Antes de empezar: qué cambia y qué no

**Supabase: un solo cambio, de datos y a mano.** Marcar los 4 documentos como obligatorios en el Table Editor (Paso 0, dos minutos). No cambian tablas, funciones SQL, políticas ni Storage, y Copilot no toca nada de Supabase: todo lo demás es código del sitio (Next.js) y las funciones se siguen llamando igual que hoy.

**No cambian:** el pago con Flow, las cookies de la reserva, los correos que ya se envían, la creación de la cuenta del alumno, el panel de administración, el panel del alumno, la tarea diaria ni la forma de apartar cupos.

**Sí cambia:**

1. Ya no se puede matricular a un estudiante cuya edad no corresponde al curso, ni a mayores de 18. El servidor lo revisa al apartar cupos, al guardar la ficha y antes de pagar.
2. Los 4 documentos pasan a ser obligatorios para pagar (Paso 0).
3. Nuevo formulario «Reportar un problema» en `/soporte`, que llega por correo a administración.
4. Las pantallas de `/matricula` (6 pasos con barra de avance, reloj visible y textos sin términos técnicos) y los títulos y enlaces de ayuda de la página de resultado del pago.

**Qué notará alguien que esté a mitad de una matrícula cuando se publique:** si ya apartó cupos en un curso que no corresponde a la edad del estudiante, no podrá guardar la ficha ni pagar; tendrá que cancelar y elegir el curso correcto. Si le faltan documentos, tendrá que subirlos antes de pagar. Las matrículas ya pagadas no se tocan.

**Decisiones (3 de diciembre):**

- **Documentos:** obligatorios. El sistema ya revisa el formato (PDF, JPG o PNG), el tamaño (hasta 10 MB), que el archivo exista y el máximo por documento. Que sea el documento correcto no se puede revisar de forma automática sin enviar documentos de menores a un servicio externo, así que se revisa a mano en el panel de administración (ver Paso 0).
- **Tiempo:** ya funciona como pediste y no se cambia. La familia tiene 15 minutos para la ficha, los documentos y llegar al pago. Al presionar «Pagar», los cupos quedan guardados 10 minutos más: 8 para pagar en Flow y 2 de margen para que llegue la aprobación. Si Flow aprueba un pago fuera de ese plazo, queda «en revisión» en el panel, como hoy.
- **Casos especiales y problemas:** formulario de soporte con la razón del problema obligatoria («No se procesó el pago», «No se pudo crear la contraseña», «Caso especial de edad (NEE o estudios interrumpidos)» u «Otro», donde la persona escribe la razón) y la descripción opcional. El asunto del correo sale de la razón elegida.
- **Cursos de prueba:** deben llamarse como un curso real, por ejemplo «1.º Medio prueba». Un curso llamado solo «Prueba» queda bloqueado por la regla.

## Orden de trabajo

| # | Qué | Qué hace | ¿Se puede publicar solo? |
|---|---|---|---|
| 0 | A mano en Supabase | Marca los 4 documentos como obligatorios | Sí, cuando quieras |
| A | Prompt A · Regla de edad en el servidor | Archivo con la regla y su prueba; revisión de edad en 3 rutas del servidor. Sin cambios de pantalla. | Sí |
| B | Prompt B · Formulario de soporte | Página /soporte, envío por correo y enlace desde el formulario de contacto | Sí |
| C | Prompt C · Pasos 1 y 2 | Curso y edad, horarios, barra de pasos, reloj y textos | Sí |
| D | Prompt D · Pasos 3, 4 y 5 | Ficha, documentos y revisar/pagar, cada uno en su paso | Sí |
| E | Prompt E · Paso 6 y enlaces de ayuda | Barra de pasos en la página de resultado, enlaces a soporte y nombre del colegio | Sí |

Después de cada prompt: `npm run build` sin errores → revisar en un Preview de Vercel → commit y push → recién ahí el siguiente prompt.

**Si algo sale mal:** cada prompt queda en su propio commit. En Vercel → Deployments → el deploy anterior → **Instant Rollback**. Como los prompts no tocan la base de datos, volver atrás no deja nada a medias. El Paso 0 se revierte aparte, poniendo FALSE.

## La regla (referencia)

Edad cumplida al **31 de marzo de 2027** (criterio del MINEDUC para exámenes libres de menores de 18). Se acepta la edad esperada del curso **±1 año**, con mínimo 6 años (1.º Básico) y máximo 17 (menores de 18).

| Curso | Edad permitida al 31-03-2027 | Nacidos entre |
|---|---|---|
| 1.º Básico | 6 – 7 | 01-04-2019 y 31-03-2021 |
| 2.º Básico | 6 – 8 | 01-04-2018 y 31-03-2021 |
| 3.º Básico | 7 – 9 | 01-04-2017 y 31-03-2020 |
| 4.º Básico | 8 – 10 | 01-04-2016 y 31-03-2019 |
| 5.º Básico | 9 – 11 | 01-04-2015 y 31-03-2018 |
| 6.º Básico | 10 – 12 | 01-04-2014 y 31-03-2017 |
| 7.º Básico | 11 – 13 | 01-04-2013 y 31-03-2016 |
| 8.º Básico | 12 – 14 | 01-04-2012 y 31-03-2015 |
| 1.º Medio | 13 – 15 | 01-04-2011 y 31-03-2014 |
| 2.º Medio | 14 – 16 | 01-04-2010 y 31-03-2013 |
| 3.º Medio | 15 – 17 | 01-04-2009 y 31-03-2012 |
| 4.º Medio | 16 – 17 | 01-04-2009 y 31-03-2011 |

El estudiante de más edad que se puede matricular nació el 1 de abril de 2009. Para el año 2028 basta con cambiar `ANIO_ESCOLAR_MATRICULA` en `src/lib/matricula/reglas-matricula.ts`.

---

## Paso 0 · A mano en Supabase: documentos obligatorios (2 minutos)

1. Supabase → **Table Editor** → tabla `tipos_documento_matricula`.
2. En las 4 filas, columna `obligatorio`: cambia a **TRUE** y guarda.
3. Listo. Desde ese momento el sitio pide los 4 documentos antes de pagar, y el servidor también lo exige: si falta alguno, el pago responde «Faltan documentos: …». Funciona con la página actual y con la nueva, así que se puede hacer antes o después de los prompts. Para volver atrás, se pone FALSE.

**Opcional, en la misma tabla, columna `ayuda`** (texto que la familia ve bajo cada documento, para que suba el correcto):

| codigo | ayuda |
|---|---|
| identidad_estudiante | Foto o PDF de la cédula por ambos lados, o el certificado de nacimiento. |
| identidad_apoderado | Ambos lados de la cédula. Que se lean el nombre y el RUN. |
| certificado_notas | Certificado anual de estudios del último curso aprobado. |
| residencia | Certificado de residencia o una boleta reciente de luz, agua o gas a nombre del apoderado. |

**Revisión manual de los documentos:** cada semana, o cuando entre una matrícula nueva, en el panel de administración → Alumnos → abrir la ficha → Documentos → «Ver». Si algo no corresponde, escribir al apoderado (su correo y teléfono están en la misma ficha).

---

## Prompt A · Regla de edad en el servidor

````text
Lee AGENTS.md. Implementa SOLO este cambio. Antes de editar, muéstrame el plan con los archivos que vas a tocar. Si algo de este prompt no calza con el código que ves, detente y pregúntame.

PROHIBIDO en este trabajo: cambiar cualquier cosa de Supabase (SQL, migraciones, funciones, políticas, datos, Storage) o de la carpeta supabase/. Tampoco toques login, admin, alumno, la página de resultado, Flow, correos, cron, cookies ni lo que se guarda en localStorage. No cambies pantallas: eso viene en otro prompt.

Objetivo: que el servidor rechace matrículas cuya edad no corresponde al curso.
Regla: edad cumplida al 31 de marzo del año escolar (2027), como el MINEDUC. Edad esperada: 1.º Básico 6 años … 4.º Medio 17 (curso 1 a 12 → curso + 5). Se acepta la edad esperada ±1, con mínimo 6 y máximo 17.

1) Crea src/lib/matricula/reglas-matricula.ts con EXACTAMENTE este contenido. No le agregues imports: también lo usa una prueba con node.

```ts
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
```

2) Crea src/lib/matricula/reglas-matricula.test.mjs con EXACTAMENTE este contenido y ejecútalo con
   node --experimental-strip-types --test src/lib/matricula/reglas-matricula.test.mjs
   (con Node 23.6 o superior también funciona sin esa opción). Deben pasar las 5 pruebas.

```js
import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  edadAlCorte,
  evaluarEdad,
  gradoDesdeNivel,
  nivelesSugeridos,
  ordenarNiveles,
  rangoEdad,
} from './reglas-matricula.ts'

const NIVELES = [
  '1.º Básico', '2.º Básico', '3.º Básico', '4.º Básico', '5.º Básico', '6.º Básico',
  '7.º Básico', '8.º Básico', '1.º Medio', '2.º Medio', '3.º Medio', '4.º Medio',
]
const HOY = new Date(2026, 11, 3)

test('reconoce los nombres de curso', () => {
  NIVELES.forEach((nivel, indice) => assert.equal(gradoDesdeNivel(nivel), indice + 1, nivel))
  assert.equal(gradoDesdeNivel('1° básico'), 1)
  assert.equal(gradoDesdeNivel('1ro basico'), 1)
  assert.equal(gradoDesdeNivel('Primero Básico'), 1)
  assert.equal(gradoDesdeNivel('IV Medio'), 12)
  assert.equal(gradoDesdeNivel('iii medio'), 11)
  assert.equal(gradoDesdeNivel('I Medio'), 9)
  assert.equal(gradoDesdeNivel('4 medio'), 12)
  assert.equal(gradoDesdeNivel('cuarto medio'), 12)
  assert.equal(gradoDesdeNivel('1.º Medio prueba'), 9)
  assert.equal(gradoDesdeNivel('Prueba'), null)
  assert.equal(gradoDesdeNivel('9.º Básico'), null)
  assert.equal(gradoDesdeNivel('5.º Medio'), null)
})

test('tabla de edades permitidas al 31 de marzo', () => {
  const esperado = [
    [6, 7], [6, 8], [7, 9], [8, 10], [9, 11], [10, 12],
    [11, 13], [12, 14], [13, 15], [14, 16], [15, 17], [16, 17],
  ]
  esperado.forEach(([minima, maxima], indice) => {
    const rango = rangoEdad(indice + 1)
    assert.deepEqual([rango.minima, rango.maxima], [minima, maxima], NIVELES[indice])
  })
})

test('edad cumplida al 31 de marzo de 2027', () => {
  assert.equal(edadAlCorte('2012-08-14', 2027, HOY), 14)
  assert.equal(edadAlCorte('2009-03-31', 2027, HOY), 18)
  assert.equal(edadAlCorte('2009-04-01', 2027, HOY), 17)
  assert.equal(edadAlCorte('2012-02-30', 2027, HOY), null)
  assert.equal(edadAlCorte('14-08-2012', 2027, HOY), null)
  assert.equal(edadAlCorte('2027-01-01', 2027, HOY), null)
  assert.equal(edadAlCorte('1900-01-01', 2027, HOY), null)
})

test('casos de la regla', () => {
  assert.equal(evaluarEdad('1.º Medio', '2012-08-14', 2027, HOY).estado, 'ok')

  const quinceEnPrimero = evaluarEdad('1.º Básico', '2011-06-01', 2027, HOY)
  assert.equal(quinceEnPrimero.estado, 'no_corresponde')
  assert.equal(quinceEnPrimero.edad, 15)
  assert.deepEqual(nivelesSugeridos(15, NIVELES), ['1.º Medio', '2.º Medio', '3.º Medio'])

  assert.equal(evaluarEdad('4.º Medio', '2008-09-15', 2027, HOY).estado, 'mayor_de_edad')
  assert.equal(evaluarEdad('4.º Medio', '2009-03-31', 2027, HOY).estado, 'mayor_de_edad')
  assert.equal(evaluarEdad('4.º Medio', '2009-04-01', 2027, HOY).estado, 'ok')
  assert.equal(evaluarEdad('1.º Básico', '2021-03-31', 2027, HOY).estado, 'ok')
  assert.equal(evaluarEdad('1.º Básico', '2021-04-01', 2027, HOY).estado, 'muy_pequeno')
  assert.equal(evaluarEdad('1.º Básico', '2019-03-31', 2027, HOY).estado, 'no_corresponde')
  assert.equal(evaluarEdad('1.º Básico', '2012-02-30', 2027, HOY).estado, 'fecha_invalida')
  assert.equal(evaluarEdad('Prueba', '2012-08-14', 2027, HOY).estado, 'nivel_sin_regla')
  assert.equal(evaluarEdad('2.º Medio', '1996-05-10', 2027, HOY).estado, 'mayor_de_edad')
})

test('ordena los cursos de 1.º Básico a 4.º Medio', () => {
  assert.deepEqual(ordenarNiveles(['8.º Básico', '1.º Medio', 'Prueba', '2.º Básico']), [
    '2.º Básico', '8.º Básico', '1.º Medio', 'Prueba',
  ])
})
```

3) src/app/api/matricula/reservas/route.ts (crear reserva):
   a. Borra la constante local TTL_RESERVA_MS y en su lugar usa MINUTOS_RESERVA * 60 * 1000, importando MINUTOS_RESERVA desde '@/lib/matricula/reglas-matricula'. Es el mismo valor (15 minutos).
   b. Acepta en el cuerpo un campo OPCIONAL fecha_nacimiento. Si viene y no es un string de máximo 10 caracteres → 400 { error: 'Revisa la fecha de nacimiento del estudiante.', campo: 'fecha_nacimiento' }.
   c. Solo cuando se va a crear una reserva NUEVA, es decir, después del bloque de recuperarReservaIdempotente (que debe quedar igual) y antes de consultar los horarios: si vino fecha_nacimiento, calcula evaluarEdad(payload.nivel, fecha_nacimiento); si estado !== 'ok' → 409 { error: resultado.mensaje, campo: 'fecha_nacimiento' }.
   d. Si no viene fecha_nacimiento, todo sigue como hoy. Así la recuperación de una reserva ya creada sigue funcionando y la página actual no se rompe.
   e. No guardes la fecha en ninguna parte ni la escribas en logs.

4) src/app/api/matricula/reservas/[id]/datos/route.ts, acción 'guardar', ANTES de rpc('guardar_datos_matricula'):
   a. Llama rpc('resumen_matricula', { p_reserva_id: id, p_token_acceso: token }) y toma la primera fila igual que ya lo hace la acción 'resumen'. Error con code 'P0002' o sin fila → 404 { error: 'La reserva indicada no existe.' }. Otro error, o nivel que no sea string → 502 { error: 'No se pudo guardar la ficha. Intenta nuevamente.' } y console.error solo con { code }.
   b. Si datos.estudiante_fecha_nacimiento es un string con forma AAAA-MM-DD: resultado = evaluarEdad(resumen.nivel, esa fecha). Si resultado.estado !== 'ok' → 409 { error: resultado.mensaje, campo: 'estudiante_fecha_nacimiento' } y NO llames guardar_datos_matricula.
   c. Si la fecha falta o tiene otra forma, no hagas nada aquí: guardar_datos_matricula ya responde su propio mensaje.
   d. La acción 'resumen' queda igual.

5) src/app/api/matricula/reservas/[id]/pago/route.ts, ANTES de rpc('preparar_pago_flow') y después de leer el token:
   a. Llama rpc('resumen_matricula', { p_reserva_id: id, p_token_acceso: token }) y toma la primera fila. Error con code 'P0002' o sin fila → 404 { error: 'La reserva indicada no existe.' }. Otro error → 502 { error: 'No se pudo preparar el pago. Intenta nuevamente.' } y console.error solo con { code }.
   b. Si resumen.datos es un objeto con estudiante_fecha_nacimiento string: resultado = evaluarEdad(resumen.nivel, esa fecha). Si estado !== 'ok' → 409 { error: resultado.mensaje + ' Corrige la fecha en la ficha o cancela la reserva para elegir otro curso.' } sin crear ninguna orden.
   c. Si datos es null, sigue como hoy: preparar_pago_flow ya rechaza la falta de ficha.
   d. El resto de la ruta queda igual (cookie, orden reutilizada, Flow, registrar_orden_flow y manejo de errores).

Criterios:
- La prueba del punto 2 pasa y npm run build termina sin errores.
- En un Preview, con la página actual (todavía sin cambios de pantalla): 1.º Medio con fecha de nacimiento 14-08-2012 → la ficha se guarda como siempre; con 10-05-2020 → aparece «1.º Medio no corresponde a su edad…» junto al campo de fecha de nacimiento y la ficha no se guarda.
- Apartar horarios sigue funcionando igual (la página actual no envía fecha_nacimiento).
- Un pago de prueba en Flow sandbox con una ficha válida funciona igual que antes.
Al terminar: informe con archivos tocados, cambios, pruebas hechas y pendientes.
````

---

## Prompt B · Formulario de soporte

Antes de usarlo, mira la pantalla «Soporte · Reportar un problema» en la visual.

````text
Lee AGENTS.md. Implementa SOLO esto. Antes de editar, muéstrame el plan con los archivos que vas a tocar. Si algo no calza con el código, detente y pregúntame.

PROHIBIDO: cambiar Supabase (SQL, migraciones, funciones, políticas, datos) o supabase/; cambiar el formulario de contacto actual (src/components/inicio/FormularioContacto.tsx) o su ruta (src/app/api/contacto/route.ts); tocar login, admin, alumno, matrícula, Flow o cookies. Los reportes NO se guardan en ninguna base de datos: solo se envían por correo.

Objetivo: un formulario de soporte para que las familias reporten problemas (pago que no se procesó, contraseña que no se pudo crear, caso especial de edad u otro). Llega por correo a administración, igual que el formulario de contacto.

1) Crea src/config/soporte.ts con la única lista de razones (la usan la página y la ruta):
   export const MOTIVOS_SOPORTE = [
     { codigo: 'pago', texto: 'No se procesó el pago' },
     { codigo: 'contrasena', texto: 'No se pudo crear la contraseña' },
     { codigo: 'edad', texto: 'Caso especial de edad (NEE o estudios interrumpidos)' },
     { codigo: 'otro', texto: 'Otro' },
   ] as const
   export type CodigoMotivoSoporte = (typeof MOTIVOS_SOPORTE)[number]['codigo']

2) Crea POST src/app/api/soporte/route.ts con el mismo patrón que src/app/api/contacto/route.ts (isSameOriginRequest, leerJsonLimitado con 16384, una función escaparHtml propia, enviarCorreo a CORREO_ADMINISTRACION con replyTo = correo de la familia):
   - Campos:
     · motivo: obligatorio, uno de los códigos de MOTIVOS_SOPORTE.
     · titulo: obligatorio solo si motivo es 'otro', de 3 a 80 caracteres. Con otro motivo se ignora.
     · descripcion: opcional, máximo 3000 caracteres.
     · nombre (3 a 120), correo (válido, máximo 254), telefono (opcional, máximo 30) y nivel (2 a 40): igual que en contacto.
     · referencia: opcional. Si es un UUID válido según esUuid (src/lib/server/matricula-reservas.ts) se incluye en el correo; si no, se ignora.
     · sitio_web: campo trampa contra robots. Si viene con texto, responde 200 { enviado: true } sin enviar nada.
   - Errores 400 con { error, campo }: motivo → «Elige la razón del problema.»; titulo → «Escribe la razón del problema.»; descripcion → «La descripción es demasiado larga.»; nombre, correo, telefono y nivel con los mismos mensajes que contacto.
   - Asunto: «Soporte Esencia: <texto de la razón> – <nombre>». Si la razón es 'otro': «Soporte Esencia: Otro: <titulo> – <nombre>».
   - Cuerpo, en HTML escapado y en texto plano, en este orden: Razón del problema, Razón escrita (solo si es 'otro'), Descripción (o «Sin descripción»), Nombre del apoderado, Correo, Teléfono (o «No informado»), Curso del estudiante y Referencia del pago (solo si vino).
   - Si el envío falla: console.error solo con { code } y 502 { error: 'No pudimos enviar tu reporte. Intenta nuevamente.' }. Si sale bien: 200 { enviado: true }.
   - No escribas en logs el nombre, el correo ni la descripción.

3) Página src/app/soporte/page.tsx (componente de servidor) con el mismo encabezado y pie que src/app/examenes-libres/page.tsx y metadata title «Soporte | Colegio Virtual Esencia», description «Reporta un problema con tu matrícula o tu pago.». Lee searchParams igual que src/app/matricula/resultado/page.tsx (como promesa y dentro de Suspense): motivo (solo si es un código de MOTIVOS_SOPORTE) y pago (solo si esUuid). Pásalos como props al componente cliente del punto 4: { motivoInicial?: CodigoMotivoSoporte; referencia?: string }.

4) Componente cliente src/components/soporte/FormularioSoporte.tsx, sobre fondo #EAF2F8 con una tarjeta blanca de ancho máximo 760 px; campos con el mismo estilo que FormularioContacto; botón con fondo #2E6DA4 y hover #1F5683:
   - Título «Reportar un problema». Texto «Cuéntanos qué pasó con tu matrícula o tu pago. Te responderemos al correo que indiques.»
   - Si llegó referencia: una línea «Referencia del pago: <primeros 8 caracteres>». Se envía completa en el campo referencia.
   - fieldset con legend «Razón del problema (obligatorio)»: las 4 razones como tarjetas con radio, dos por fila en escritorio y una en celular. motivoInicial queda marcado; si no viene, ninguna.
   - Si se elige «Otro», aparece el campo obligatorio «Escribe la razón del problema» (maxLength 80) con el placeholder «Ej.: No me llegó el correo para crear la contraseña».
   - «Descripción (opcional)»: textarea de 5 filas, maxLength 3000, placeholder «Por ejemplo: qué estabas haciendo, qué mensaje apareció y a qué hora.»
   - fieldset «Tus datos»: «Nombre del apoderado», «Correo electrónico», «Teléfono (opcional)» y «Curso del estudiante» (copia la lista NIVELES de FormularioContacto; no modifiques ese archivo).
   - Campo trampa sitio_web oculto a la vista: fuera de la pantalla, tabIndex={-1}, autoComplete="off" y aria-hidden="true".
   - Botón «Enviar reporte» («Enviando…» mientras espera). Si sale bien, en lugar del formulario: «Recibimos tu reporte» y «Te responderemos a <correo> lo antes posible.», con un botón «Enviar otro reporte» que vuelve a mostrar el formulario vacío. Si hay error: el mensaje del servidor en un aviso rojo; si trae campo, marca ese campo con aria-invalid="true" y dale foco.
   - Al final: «¿Es una consulta general sobre el colegio? Usa el formulario de contacto.» con enlace a /#contacto.
   - No guardes nada en localStorage ni lo escribas en console.

5) src/app/page.tsx, sección id="contacto": debajo del texto introductorio agrega «¿Tuviste un problema con tu matrícula o tu pago? Reporta un problema», con «Reporta un problema» enlazado a /soporte (con buen contraste sobre el fondo oscuro). No cambies nada más de la página.

Criterios:
- /soporte?motivo=pago abre con «No se procesó el pago» marcado; /soporte?motivo=xyz abre sin razón marcada.
- Sin razón, no se envía y se marca el campo. Con «Otro» y sin razón escrita, no se envía y se marca ese campo. Sin descripción, se envía igual.
- El correo llega a administración con el asunto correcto, y al responderlo la respuesta va al correo de la familia.
- El formulario de contacto de la página de inicio sigue funcionando igual.
- npm run build sin errores.
Al terminar: informe con archivos tocados, cambios, pruebas hechas y pendientes.
````

---

## Prompt C · Pasos 1 y 2 (curso y edad, horarios)

````text
Lee AGENTS.md y src/lib/matricula/reglas-matricula.ts (creado en el prompt A). Implementa SOLO esto. Antes de editar, muéstrame el plan con los archivos que vas a tocar. Si algo no calza con el código, detente y pregúntame.

PROHIBIDO: cambiar Supabase (SQL, migraciones, funciones, políticas, datos) o supabase/; cambiar rutas de la API (salvo enviar fecha_nacimiento al crear la reserva); tocar Flow, login, admin, alumno o la página de resultado. MANTENER: la recuperación de reservas desde localStorage (FLOW_STORAGE_KEY y PENDING_STORAGE_KEY, con el mismo formato), la clave de idempotencia, la cancelación y las cookies. La fecha de nacimiento NO se guarda en localStorage, sessionStorage, la URL ni en console: vive solo en el estado de React.

1) Crea src/components/matricula/PasosMatricula.tsx. Props: { actual: 1 | 2 | 3 | 4 | 5 | 6 }. Pasos: Curso, Horarios, Ficha, Documentos, Pago, Cuenta. Solo muestra (sin enlaces).
   - <nav aria-label="Pasos de la matrícula"> con <ol>. Paso actual: aria-current="step", círculo #2E6DA4 con el número en blanco y texto en negrita. Completados: círculo #3D7A56 con un check de lucide-react. Pendientes: círculo con borde gris y texto #44556B.
   - Debajo de 640 px, en vez de la lista: «Paso X de 6 · <nombre>» y una barra de 6 segmentos (completados verdes, actual azul, pendientes grises).

2) Crea src/components/matricula/RelojReserva.tsx. Props: { segundos: number }. Píldora con fondo #1A2C42, texto blanco y el tiempo en #F5D372: «Cupos apartados · quedan mm:ss». role="timer". Con 120 segundos o menos, fondo #9F3030 y un aviso aria-live="polite", una sola vez: «Quedan 2 minutos para terminar».

3) src/app/matricula/MatriculaClient.tsx — etapas:
   - Reemplaza 'requisitos' por 'curso'. Orden: 'curso' → 'seleccion' → 'ficha' → 'documentos' → 'pago', más 'confirmada' como hoy.
   - En este prompt, el contenido que hoy tiene la etapa 'documentos' (ficha + documentos juntos) pasa TAL CUAL a la etapa 'ficha'. La etapa 'documentos' nueva todavía no tiene contenido propio: el prompt siguiente separa ficha y documentos. Mientras tanto, nada navega a 'documentos'.
   - En la restauración desde localStorage: reserva 'activa' → 'ficha'; 'pago_pendiente' → 'pago'.
   - Al crear la reserva, ir a 'ficha'.
   - En cargarBloques, no preseleccionar un nivel: conserva el actual si sigue publicado; si no, ''.

4) Etapa 'curso' (paso 1):
   - Título «¿Para quién es la matrícula?» y texto «Elige el curso y escribe la fecha de nacimiento del estudiante. Revisamos que el curso corresponda a su edad antes de apartar cupos.»
   - Select «Curso al que postula» con una opción vacía «Selecciona un curso». Opciones: solo los niveles que tienen publicadas las 5 asignaturas obligatorias en disponibilidad_matricula, ordenados con ordenarNiveles(). Los niveles con gradoDesdeNivel(nivel) === null no aparecen. Si no queda ninguno: «Aún no hay cursos con horarios publicados. Vuelve a revisar más adelante.» Si hay una reserva vigente, el select queda deshabilitado con el texto «Para cambiar el curso, cancela la reserva.»
   - Input type="date" «Fecha de nacimiento del estudiante» (min 1920-01-01, max hoy). Guárdala en un estado fechaNacimiento.
   - Resultado en vivo con evaluarEdad(nivel, fechaNacimiento), dentro de un contenedor aria-live="polite":
     · sin curso o sin fecha → texto gris «Completa el curso y la fecha para revisar la edad.»
     · 'ok' → recuadro verde con el título «Corresponde a <nivel>» y el mensaje.
     · 'no_corresponde' → recuadro rojo con el mensaje; debajo «Cursos que le corresponden:» y un botón por cada nivel de nivelesSugeridos(edad, nivelesDisponibles), que al presionarlo cambia el select (con la misma lógica de seleccionarNivel); y la línea «¿Es un caso especial (NEE o estudios interrumpidos)? Escríbenos y lo revisamos.» con «Escríbenos y lo revisamos» enlazado a /soporte?motivo=edad (el formulario del prompt B).
     · 'mayor_de_edad' → recuadro rojo con el mensaje y el enlace «exámenes libres para mayores de 18 años» a https://www.ayudamineduc.cl/ficha/examenes-libres-mayores-de-18-anos-12 (target="_blank" rel="noopener noreferrer").
     · 'muy_pequeno', 'fecha_invalida' o 'nivel_sin_regla' → recuadro amarillo con el mensaje.
   - Botón principal «Continuar a horarios», habilitado solo con estado 'ok' y con los catálogos cargados (las mismas condiciones que hoy tiene «Tengo todo, continuar»). Debajo, en gris: «El reloj aún no corre. Parte al apartar horarios.»
   - Columna derecha (debajo en celular), con lo que hoy muestra la etapa de requisitos:
     · «Valores»: del curso elegido, desde aranceles_nivel: «Matrícula · se paga hoy con tarjeta» y «Arancel anual · en enero, al contado o en cuotas». Sin curso: «Elige un curso para ver sus valores.» Si el curso no tiene precio: «Valor no publicado».
     · «Ten a mano»: los nombres de tipos_documento_matricula; si obligatorio es false, agrega « (opcional)». Luego «PDF, JPG o PNG, hasta 10 MB cada uno.», «Datos: estudiante, apoderado y un contacto de emergencia.» y «Pago: tarjeta de débito o crédito (Flow).» Si los catálogos fallan, el mismo mensaje y botón Reintentar de hoy.
     · Recuadro amarillo: «<MINUTOS_RESERVA> minutos para terminar. Al apartar horarios tendrás <MINUTOS_RESERVA> minutos para la ficha, los documentos y el pago. Si se acaba el tiempo, los cupos se liberan.»
   - Si se restauró una selección pendiente (PENDING_STORAGE_KEY) y no hay fecha en memoria, la etapa 'curso' muestra el nivel ya elegido y el aviso «Recuperamos tu selección. Para continuar, vuelve a escribir la fecha de nacimiento.» Al continuar, las selecciones se mantienen.
   - Si falla la carga de horarios, la etapa 'curso' muestra el mismo mensaje de error con el botón Reintentar que existe hoy.

5) Etapa 'seleccion' (paso 2):
   - Título «Elige un horario para cada asignatura». Subtítulo «<nivel> · 5 asignaturas obligatorias. Los cupos se confirman al apartar; si un horario se llena mientras eliges, te avisamos.» Quita de esta etapa el select de nivel: el curso se cambia con el enlace «Cambiar curso o fecha», que vuelve a 'curso' (solo si no hay reserva).
   - Una tarjeta por asignatura con el nombre y la etiqueta «Elegido» (verde) o «Falta elegir» (gris). Los horarios son botones con el mismo comportamiento de hoy (seleccionar, deseleccionar, role="radio" dentro de un radiogroup). Cada botón muestra «<Día> HH:MM – HH:MM» y debajo «Quedan X cupos libres» (mantén esta frase, sin total), «Sin cupos» o «Se cruza con <asignatura>»; estos dos últimos, deshabilitados.
   - Quita de cada tarjeta «Cupos calculados al momento; se vuelven a validar al reservar.» y «Puedes volver a revisar en 5 a 10 minutos…». Esa idea queda solo en el subtítulo.
   - Panel «Tu semana» a la derecha en escritorio (debajo en pantallas chicas): las clases elegidas por día, de lunes a viernes (sábado y domingo solo si hay clases), ordenadas por hora con getTramoHorario; los días sin clases dicen «Sin clases». Encima, «X de 5» y una barra de 5 segmentos. Luego el recuadro amarillo «Al apartar, los cupos quedan guardados por <MINUTOS_RESERVA> minutos para completar la ficha, los documentos y el pago.» y el botón principal:
     · con menos de 5 elegidas: deshabilitado, «Elige N más para continuar»;
     · con 5 y sin reserva: «Apartar cupos y continuar» (requiere evaluarEdad en estado 'ok'; si no hay fecha en memoria, vuelve a 'curso' con el aviso del punto 4);
     · recuperando una reserva: «Recuperar reserva» (no exige la fecha);
     · con reserva vigente: «Volver a la ficha».
     Debajo, el enlace «Cambiar curso o fecha» (reemplaza al botón «Volver a requisitos») y el botón «Cancelar selección» / «Cancelar reserva» que existe hoy.
   - Debajo de 640 px, además, una barra fija abajo (position: sticky; bottom: 0) con «X de 5 elegidas» y el mismo botón principal; agrega espacio inferior para que no tape contenido.
   - confirmarSeleccion: envía también fecha_nacimiento en el cuerpo de POST /api/matricula/reservas cuando haya fecha en memoria. Si la respuesta trae campo === 'fecha_nacimiento', vuelve a 'curso' y muestra ese mensaje en el recuadro rojo.

6) Textos y estilo en todas las etapas de /matricula:
   - Encabezado: a la izquierda «Volver al inicio» (igual que hoy); al centro «Colegio Virtual Esencia»; a la derecha <RelojReserva segundos={segundosRestantes} /> si hay reserva, o el distintivo «Matrícula <ANIO_ESCOLAR_MATRICULA>» si no hay. Debajo, <PasosMatricula> (curso=1, seleccion=2, ficha=3, documentos=4, pago=5, confirmada=6).
   - Quita de la pantalla el ID de la reserva y las palabras «TTL», «persistida» y «persistido». El recuadro azul superior con «Los cupos consideran matrículas confirmadas…» se elimina. «Volver conserva la reserva y su TTL…» pasa a «Para cambiar horarios hay que cancelar esta reserva y empezar de nuevo.» «Se recuperó una solicitud pendiente. Continúa para completar la verificación sin reiniciar su TTL.» pasa a «Recuperamos tu selección. Para continuar, vuelve a escribir la fecha de nacimiento.» En el recuadro de la etapa 'ficha', en vez de «Reserva <estado>: <id>. Tiempo restante… El vencimiento persistido no se reinicia al volver o recargar.», muestra «Tus cupos están apartados hasta las HH:MM. Si recargas la página, lo guardado y el tiempo se mantienen.»
   - Botones principales: fondo #2E6DA4 y hover #1F5683 (el azul actual #5B9CD8 no da contraste suficiente con texto blanco). El resto de la paleta queda igual.
   - Pie de página: «© <año actual> Colegio Virtual Esencia».
   - Al final de la página, junto a «¿Tienes consultas sobre el programa? Ir a contacto», agrega «¿Tuviste un problema? Reportar un problema» con enlace a /soporte.

Criterios:
- No hay curso preseleccionado y los cursos salen en orden (1.º Básico … 4.º Medio); 8.º Básico no aparece mientras no tenga sus 5 asignaturas.
- 1.º Básico con 01-06-2011 → recuadro rojo y sugerencias (solo cursos con horarios publicados). 15-09-2008 → aviso de mayores de 18 con el enlace del MINEDUC. 1.º Medio con 14-08-2012 → se puede continuar.
- Con 5 horarios se aparta la reserva, aparece el reloj arriba y se llega a la ficha.
- Recargar en el paso 2 sin reserva recupera la selección y pide de nuevo la fecha. Recargar con reserva vuelve a la ficha con el reloj correcto.
- Cancelar libera los cupos como hoy. En localStorage no se guarda nada nuevo.
- En un celular de 390 px nada queda tapado por la barra inferior.
- npm run build sin errores.
Al terminar: informe con archivos tocados, cambios, pruebas hechas y pendientes.
````

---

## Prompt D · Pasos 3, 4 y 5 (ficha, documentos, revisar y pagar)

````text
Lee AGENTS.md y src/lib/matricula/reglas-matricula.ts. Implementa SOLO esto. Antes de editar, muéstrame el plan. Si algo no calza con el código, detente y pregúntame.

PROHIBIDO: cambiar Supabase o supabase/, las rutas de la API, Flow, las cookies, el formato de localStorage, login, admin, alumno o la página de resultado. Usa las mismas llamadas y validaciones que ya existen en MatriculaClient.tsx (guardarFicha, subirDocumento, quitarDocumento, iniciarPagoFlow, cancelarProceso); solo cambia cómo se reparten en pantalla.

1) Etapa 'ficha' (paso 3), sin la parte de documentos:
   - Título «Ficha del estudiante y apoderado». Texto «Todos los campos son obligatorios salvo los que dicen “opcional”. Si recargas la página, lo guardado y el tiempo se mantienen.»
   - Tarjetas blancas separadas: «Estudiante», «Apoderado», «Contacto de emergencia» y «Arancel anual · se paga en enero» (las dos opciones como tarjetas seleccionables), más el consentimiento con el mismo texto y el mismo modal de Términos y Condiciones de hoy.
   - Fecha de nacimiento: si la ficha guardada no tiene fecha, rellénala con la del paso 1 (estado de React). Debajo del campo, en vivo con evaluarEdad(resumen.nivel, fecha): 'ok' → texto verde «Corresponde a <nivel> (<edad> años al 31-03-<año>).»; otro estado → el mensaje en rojo y aria-invalid="true".
   - Un solo botón principal «Guardar y continuar». Haz que guardarFicha devuelva true o false sin cambiar lo que envía. Si hay cambios o la ficha nunca se guardó, guarda y, si salió bien, pasa a 'documentos'. Si no hay cambios y ya está guardada (resumen.datos existe y consentimiento_guardado es true), pasa directo. Si el servidor responde un error con campo, muéstralo bajo ese campo, dale foco (los inputs ya tienen id igual al nombre del campo) y no avances.
   - Quita el botón «Guardar ficha» y la lista amarilla que empieza con "Para habilitar «Continuar a pago»".
   - Botón secundario «Volver a horarios». Debajo, un enlace-botón rojo «Cancelar matrícula y liberar los cupos» (usa cancelarProceso); se oculta si la reserva está en pago_pendiente, como hoy.
   - Columna derecha: «Tu selección» (curso y las 5 clases con día y hora) y «Tus cupos están apartados hasta las HH:MM. Si se acaba el tiempo, se liberan y puedes empezar de nuevo.»

2) Etapa 'documentos' (paso 4):
   - Título «Sube los documentos». Texto «PDF, JPG o PNG de hasta 10 MB. Una foto clara tomada con el celular también sirve.»
   - Indicador «X de N listos» con una barra (N = cantidad de tipos de documento; X = tipos con al menos un archivo).
   - Una tarjeta por tipo de documento, dos columnas en escritorio y una en celular: nombre; «Obligatorio» u «Opcional» según tipos_documento_matricula.obligatorio; «hasta <max_archivos> archivos»; estado «Listo», «Pendiente» o «Subiendo…»; los archivos subidos con su tamaño y el botón «Quitar»; y el botón «Subir archivo». Debajo de 640 px, además, un botón «Tomar foto» (input type="file" accept="image/jpeg,image/png" capture="environment") que usa la misma subida y la misma validación. Mismos mensajes de error y éxito de hoy.
   - Botones «Volver a la ficha» y «Continuar al pago». «Continuar al pago» se habilita con las mismas condiciones de hoy (puedeContinuarAPago). Si falta algo, en vez de la lista larga, una sola línea: «Falta: <documentos obligatorios pendientes>» o «Falta guardar la ficha» (con un enlace que vuelve a la ficha).

3) Etapa 'pago' (paso 5):
   - Título «Revisa y paga la matrícula». Texto «Revisa que todo esté bien. Al pagar te llevamos a Flow para pagar con tarjeta.»
   - Tarjeta «Estudiante»: nombre del estudiante, curso y nombre del apoderado (del estado ficha), el enlace «Editar ficha» (vuelve a 'ficha'; solo si la reserva está 'activa') y una franja verde «Edad revisada: <edad> años al 31 de marzo de <año>, corresponde a <nivel>.» calculada con evaluarEdad.
   - Tarjeta «Clases»: las 5 asignaturas con día y hora. Tarjeta «Documentos: X de N subidos» con el enlace «Ver documentos».
   - Columna «Pago de hoy»: «Matrícula <nivel>» con resumen.matricula_clp, «Total hoy», un recuadro «Arancel anual: $X, se paga en enero <al contado o en cuotas con tarjeta de crédito, según forma_pago_arancel> (elegido en la ficha).», y el botón «Pagar $X con tarjeta» que llama iniciarPagoFlow (con «Conectando con Flow…» mientras espera). Texto chico con un candado: «Pago seguro con Flow, con tarjeta de débito o crédito. Al presionar, tus cupos quedan guardados 10 minutos más y tendrás 8 para completar el pago en Flow. No cierres la ventana.» Enlace «Volver a documentos». (Esos plazos ya los aplica el servidor: no los cambies.)
   - Si el servidor responde un error (por ejemplo, el de la edad), muéstralo justo arriba del botón.

4) Reloj y recarga:
   - <RelojReserva> se ve en 'ficha', 'documentos' y 'pago'.
   - Al restaurar una reserva 'activa' desde FLOW_STORAGE_KEY, usa la etapa guardada en ese mismo objeto si es 'ficha', 'documentos' o 'pago'; si no, 'ficha'. 'pago_pendiente' sigue yendo a 'pago'. El formato de lo guardado no cambia.

Criterios:
- Ficha válida → pasa a documentos con un clic. Un RUN o teléfono inválido muestra el error junto al campo y le da foco.
- Cambiar la fecha a una que no corresponde y presionar «Guardar y continuar» muestra el error del servidor en ese campo.
- Recargar en los pasos 3, 4 o 5 vuelve al mismo paso con la ficha, los documentos y el reloj.
- Subir y quitar documentos funciona igual que hoy; en celular aparece «Tomar foto».
- Un pago en Flow sandbox funciona igual que antes y llega a la página de resultado.
- npm run build sin errores.
Al terminar: informe con archivos tocados, cambios, pruebas hechas y pendientes.
````

---

## Prompt E · Paso 6, enlaces de ayuda y títulos

````text
Lee AGENTS.md. Implementa SOLO esto. Antes de editar, muéstrame el plan.

PROHIBIDO: cambiar Supabase, las rutas de la API o la lógica de src/app/matricula/resultado/ResultadoPagoClient.tsx y de src/app/cuenta/activar/ActivarCuentaClient.tsx (consultas, estados, datos para devoluciones, contraseña y llamadas). Solo cambian el encabezado, textos, enlaces y colores.

1) ResultadoPagoClient.tsx:
   - Cuando el pago está aprobado (paymentApproved), muestra <PasosMatricula actual={6} /> arriba del recuadro blanco. Con otros estados no se muestra.
   - «Paso 1 de 2 · Datos para devoluciones» pasa a «Paso 6.1 · Datos para devoluciones».
   - «Paso 2 de 2 · Contraseña del estudiante» pasa a «Paso 6.2 · Contraseña del estudiante».
   - Enlaces al formulario de soporte (prompt B). Usa pagoId para el parámetro pago; si pagoId es null, omite «&pago=…»:
     · En el aviso de cuenta no disponible, el enlace «contacto del colegio» (/#contacto) pasa a «soporte del colegio», con href /soporte?motivo=contrasena&pago=<pagoId>.
     · Debajo de «El pago no se completó.» y de «No pudimos iniciar el pago…»: «¿Se descontó dinero o algo falló? Reporta un problema», con «Reporta un problema» enlazado a /soporte?motivo=pago&pago=<pagoId>.
     · Debajo de «No se pudo consultar la activación de la cuenta del estudiante.»: «Reporta un problema», enlazado a /soporte?motivo=contrasena&pago=<pagoId>.
     · En «Este pago fue devuelto. Si tienes dudas, contacta al colegio.», «contacta al colegio» enlaza a /soporte?motivo=otro&pago=<pagoId>.
   - Botones principales con fondo #2E6DA4 y hover #1F5683, como en /matricula.
2) src/app/cuenta/activar/ActivarCuentaClient.tsx: donde se muestra el mensaje «El enlace ya no es válido o ya se usó. Pide uno nuevo al colegio.», agrega debajo el enlace «Pedir ayuda para crear la contraseña» a /soporte?motivo=contrasena. No cambies nada más.
3) Títulos de la pestaña del navegador:
   - src/app/matricula/page.tsx → title «Matrícula | Colegio Virtual Esencia» y description «Matrícula en línea de Colegio Virtual Esencia: curso, horarios, ficha, documentos y pago.»
   - src/app/matricula/resultado/page.tsx → title «Resultado del pago | Colegio Virtual Esencia».

Criterios: después de un pago en sandbox, los datos para devoluciones y la contraseña funcionan igual que antes; un pago rechazado en sandbox muestra el enlace «Reporta un problema» y abre /soporte con «No se procesó el pago» marcado y la referencia del pago; npm run build sin errores.
Al terminar: informe con archivos tocados, cambios, pruebas hechas y pendientes.
````

---

## Prueba final (en un Preview de Vercel, con Flow sandbox)

| # | Prueba | Qué debe pasar |
|---|---|---|
| 0 | Con el Paso 0 hecho, llegar a documentos sin subir nada | «Continuar al pago» no se habilita y dice qué documentos faltan. |
| 1 | Abrir /matricula | Ningún curso preseleccionado; cursos en orden; solo los que tienen las 5 asignaturas. |
| 2 | 1.º Básico + 01-06-2011 | Recuadro rojo («tendrá 15 años») y sugerencias de media; no deja continuar. |
| 3 | Cualquier curso + 15-09-2008 | Aviso de mayores de 18 con enlace al MINEDUC. |
| 4 | 1.º Medio + 14-08-2012 → 5 horarios → «Apartar cupos» | Aparece el reloj y se llega a la ficha. |
| 5 | En la ficha, cambiar la fecha a 10-05-2020 y continuar | Error del servidor junto a la fecha; no avanza. |
| 6 | Ficha válida → documentos → pago | Cada paso en su pantalla; el resumen muestra «Edad revisada». |
| 7 | Recargar en los pasos 2, 3, 4 y 5 | Vuelve al paso correcto; en el 2 sin reserva pide otra vez la fecha. |
| 8 | Pagar en sandbox | Resultado con «Paso 6.1» y «Paso 6.2»; la cuenta se crea igual que antes. |
| 9 | Cancelar en la ficha | Cupos liberados, como hoy. |
| 10 | Celular de 390 px | Barra de pasos compacta, barra inferior en horarios, «Tomar foto» en documentos. |
| 11 | Panel de administración | Las matrículas de pruebas anteriores se ven igual que antes. |
| 12 | Rechazar un pago en sandbox → «Reporta un problema» | /soporte abre con «No se procesó el pago» marcado y la referencia; el correo llega con el asunto «Soporte Esencia: No se procesó el pago – <nombre>». |
| 13 | /soporte con «Otro» y sin escribir la razón | No se envía; marca el campo. Sin descripción, sí se envía. |
| 14 | Caso especial desde el paso 1 | El enlace abre /soporte con «Caso especial de edad» marcado. |
| 15 | Formulario de contacto del inicio | Sigue enviando igual que antes y muestra el enlace a «Reporta un problema». |

## Fuera de este trabajo (para después)

- **Funciones antiguas abiertas en Supabase:** `reservar_cupo_temporal` (dos versiones) y `limpiar_reservas_expiradas` se pueden ejecutar con la clave pública y la app ya no las usa. Cerrarlas requiere un SQL corto; queda para cuando decidas tocar Supabase.
- **Límite de reservas por persona:** hoy un script podría tener todos los cupos apartados. Se puede frenar con un captcha (Cloudflare Turnstile) antes de «Apartar cupos», sin SQL.
- **Reportes de soporte en el panel:** por ahora llegan al correo de administración. Para verlos y responderlos desde el panel (pestaña «Boletines») hacen falta tablas nuevas en Supabase.
- **Revisión automática del contenido de los documentos:** requeriría enviar documentos de menores a un servicio externo. Por ahora, revisión manual (Paso 0).
