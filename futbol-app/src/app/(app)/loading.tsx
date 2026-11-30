export default function Loading() {
  return (
    <div aria-busy="true" aria-label="Cargando" className="space-y-4">
      <div className="skeleton h-8 w-48 rounded-lg" />
      <div className="skeleton h-4 w-64 rounded" />
      {[0, 1, 2].map((i) => (
        <div key={i} className="skeleton h-36 rounded-2xl" />
      ))}
    </div>
  );
}
