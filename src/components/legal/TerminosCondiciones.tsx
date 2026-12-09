import { CORREO_ADMINISTRACION, DESCUENTO_HERMANO, VALORES_2027, formatoClp } from '@/config/legal'

// Texto de "Términos y Condiciones Generales de Inscripción y Servicios
// Educativos". Se usa en la página /terminos-y-condiciones y en la ventana
// que se abre desde la ficha de matrícula.

const P = VALORES_2027.primerCiclo
const S = VALORES_2027.segundoCiclo

const claseTitulo = 'mt-6 mb-2 text-base font-bold text-[#1A2C42] sm:text-lg'
const claseParrafo = 'mb-3 text-sm leading-relaxed text-slate-700 sm:text-[15px]'

export default function TerminosCondiciones({ mostrarEncabezado = true }: { mostrarEncabezado?: boolean }) {
  return (
    <div className="text-left">
      {mostrarEncabezado && (
        <header className="mb-4 text-center">
          <p className="text-lg font-extrabold uppercase tracking-tight text-[#1A2C42] sm:text-xl">
            Términos y Condiciones Generales de Inscripción y Servicios Educativos
          </p>
          <p className="mt-1 text-sm font-semibold text-[#4B8ECB]">&quot;Colegio Virtual Esencia SpA&quot;</p>
        </header>
      )}

      <h3 className={claseTitulo}>1. Identificación del Prestador</h3>
      <p className={claseParrafo}>
        El presente sitio web y la plataforma educativa virtual son operados por Colegio Virtual FIDECS SpA, RUT
        78.550.688-K, nombre de fantasía &quot;Esencia SpA&quot;, representada legalmente por María Isabel Sáez Vila, con
        domicilio comercial en Av. Vicuña Mackenna Poniente N° 6843, oficina 206, comuna de La Florida, Región
        Metropolitana, correo de contacto{' '}
        <a href={`mailto:${CORREO_ADMINISTRACION}`} className="font-semibold text-[#4B8ECB] underline">
          {CORREO_ADMINISTRACION}
        </a>
        .
      </p>

      <h3 className={claseTitulo}>2. Naturaleza del Servicio</h3>
      <p className={claseParrafo}>
        &quot;Esencia SpA&quot; ofrece programas de preparación académica en modalidad online (clases en vivo, talleres y
        material de estudio digital) orientados a estudiantes que rendirán exámenes libres de validación de estudios
        ante el Ministerio de Educación (MINEDUC) en los niveles de 1° Básico a 4° Medio.{' '}
        <strong>Se deja expresa constancia de que el establecimiento no otorga certificación oficial directa</strong>,
        correspondiendo al apoderado o estudiante realizar el trámite de inscripción y rendición de exámenes libres en
        las fechas y sedes dispuestas por el MINEDUC.
      </p>

      <h3 className={claseTitulo}>3. Valores y Modalidades de Pago (Año Académico 2027)</h3>
      <p className={claseParrafo}>
        Los valores vigentes para el programa anual 2027 según nivel educacional son los siguientes:
      </p>
      <ul className="mb-3 list-disc space-y-1 pl-6 text-sm leading-relaxed text-slate-700 sm:text-[15px]">
        <li>
          <strong>{P.niveles}:</strong> Matrícula Anual de <strong>{formatoClp(P.matricula)}</strong> y Arancel Anual de{' '}
          <strong>{formatoClp(P.arancel)}</strong>.
        </li>
        <li>
          <strong>{S.niveles}:</strong> Matrícula Anual de <strong>{formatoClp(S.matricula)}</strong> y Arancel Anual
          de <strong>{formatoClp(S.arancel)}</strong>.
        </li>
      </ul>
      <p className={claseParrafo}>
        El contratante podrá optar libremente entre dos modalidades de pago al momento de realizar su inscripción en
        la plataforma:
      </p>
      <p className={claseParrafo}>
        <strong>Modalidad A – Reserva con Matrícula (Dos Hitos):</strong> El contratante abona inicialmente el valor de
        la <strong>Matrícula Anual</strong> ({formatoClp(P.matricula)} o {formatoClp(S.matricula)} según nivel) entre el{' '}
        <strong>1 de diciembre de 2026 y el 31 de diciembre de 2026</strong> para asegurar su cupo. Una vez confirmada
        la apertura del año académico, deberá pagar la totalidad del <strong>Arancel Anual 2027</strong> (
        {formatoClp(P.arancel)} o {formatoClp(S.arancel)} según nivel) en un solo pago entre el{' '}
        <strong>16 y el 31 de enero de 2027</strong>, al contado (transferencia o débito) o en cuotas pactadas
        directamente con su entidad bancaria mediante tarjeta de crédito. La falta de pago del arancel anual dentro del
        plazo indicado facultará a la plataforma para liberar el cupo sin derecho a restitución de la matrícula.
      </p>
      <p className={claseParrafo}>
        <strong>Modalidad B – Pago Total Anticipado (Matrícula + Arancel en un solo acto):</strong> El contratante paga
        conjuntamente el valor de la Matrícula y el Arancel Anual 2027 en una sola transacción al momento de inscribirse
        (al contado o mediante tarjeta de crédito).
      </p>
      <p className={claseParrafo}>
        <strong>Beneficio por hermanos:</strong> A partir del segundo estudiante matriculado por un mismo apoderado
        (identificado por su RUN, IPA o pasaporte), el Arancel Anual 2027 de cada hermano adicional tiene un descuento
        del {DESCUENTO_HERMANO.porcentaje}%. El beneficio se aplica al estudiante que se matricula en segundo lugar o
        posterior, no se aplica a la Matrícula Anual y se mantiene mientras el hermano que lo origina conserve su
        matrícula vigente. El monto con descuento se indica en el contrato de cada estudiante.
      </p>
      <p className={claseParrafo}>
        Se deja expresa constancia de que <strong>Esencia SpA</strong> no otorga crédito directo ni cobra mensualidades
        durante el año académico.
      </p>

      <h3 className={claseTitulo}>4. Condición de Apertura y Garantía de Devolución del 100%</h3>
      <p className={claseParrafo}>
        El inicio efectivo de las clases programado para <strong>marzo de 2027</strong> queda sujeto al cumplimiento de
        un quórum mínimo de alumnos matriculados al <strong>15 de enero de 2027</strong>. En caso de que a dicha fecha
        no se alcance el quórum mínimo para dar inicio al año académico o a un nivel específico,{' '}
        <strong>Esencia SpA</strong> notificará formalmente esta situación al correo electrónico registrado por el
        contratante a más tardar el <strong>18 de enero de 2027</strong>, procediendo a la{' '}
        <strong>restitución íntegra (100%) de todos los montos pagados</strong> (sea únicamente la matrícula en Modalidad
        A, o la suma total de matrícula más arancel en Modalidad B), sin descuentos ni penalidades, dentro de un plazo
        máximo de <strong>5 días hábiles</strong> mediante transferencia electrónica a la cuenta bancaria indicada por
        el contratante.
      </p>

      <h3 className={claseTitulo}>5. Derecho a Retracto y Política de No Devolución Posterior</h3>
      <p className={claseParrafo}>
        <strong>Derecho a retracto legal:</strong> De conformidad con el artículo 3° bis de la Ley N° 19.496 sobre
        Protección de los Derechos de los Consumidores, el contratante podrá poner término unilateralmente al contrato
        dentro del plazo de <strong>10 días corridos</strong> contados desde la fecha de contratación, siempre que no
        haya accedido a los contenidos digitales, ni iniciado las clases. Para ejercerlo, deberá enviar un correo a{' '}
        <a href={`mailto:${CORREO_ADMINISTRACION}`} className="font-semibold text-[#4B8ECB] underline">
          {CORREO_ADMINISTRACION}
        </a>{' '}
        adjuntando su comprobante de pago.
      </p>
      <p className={claseParrafo}>
        <strong>Política de pago único anual:</strong> Una vez confirmada la apertura del año académico después del 15
        de enero de 2027 y pagado el Arancel Anual 2027, no procederán devoluciones parciales ni totales por retiro
        voluntario del estudiante durante el año, atendida la naturaleza de pago anual anticipado y reserva exclusiva de
        cupo docente.
      </p>

      <h3 className={claseTitulo}>6. Propiedad Intelectual y Uso de la Plataforma</h3>
      <p className={claseParrafo}>
        El acceso al aula virtual es personal e intransferible para el alumno inscrito. Queda estrictamente prohibida la
        reproducción, grabación no autorizada, difusión o comercialización de las clases en vivo, guías, evaluaciones y
        materiales digitales protegidos por derechos de autor de <strong>Esencia SpA</strong>.
      </p>

      <h3 id="datos-personales" className={claseTitulo}>7. Protección de Datos Personales</h3>
      <p className={claseParrafo}>
        De conformidad con la Ley N° 19.628 sobre Protección de la Vida Privada, los datos personales del estudiante y
        del apoderado serán tratados de forma estrictamente confidencial y utilizados exclusivamente para la gestión
        académica, administrativa, tributaria y de eventuales reembolsos asociados al servicio contratado.
      </p>

      <h3 className={claseTitulo}>8. Aceptación Electrónica</h3>
      <p className={claseParrafo}>
        El contratante declara haber leído, comprendido y aceptado íntegramente los presentes Términos y Condiciones al
        marcar la casilla de aceptación en el proceso de pago, constituyendo dicha acción consentimiento válido para todos
        los efectos legales conforme a la Ley N° 19.799.
      </p>
    </div>
  )
}
