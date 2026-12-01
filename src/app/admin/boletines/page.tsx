export default function AdminBoletinesPage() {
  return (
    <div className="space-y-5">
      <header>
        <p className="text-sm font-semibold text-[#4B8ECB]">Administración</p>
        <h1 className="mt-1 text-2xl font-extrabold text-[#1A2C42] sm:text-3xl">Boletines</h1>
      </header>
      <section
        aria-label="Próximamente"
        className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8"
      >
        <h2 className="text-lg font-bold text-[#1A2C42]">Próximamente</h2>
        <p className="mt-2 text-sm leading-6 text-slate-600">
          Aquí podrás publicar avisos para los alumnos y responder solicitudes de las familias (consultas, cambios de horario, retiros y reclamos).
        </p>
      </section>
    </div>
  )
}
