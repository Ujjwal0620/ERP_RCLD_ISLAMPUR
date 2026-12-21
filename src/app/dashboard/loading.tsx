export default function Loading() {
  return (
    <div className="page-stack" aria-busy="true" aria-live="polite">
      <div className="surface-card" style={{ padding: 24 }}>
        <div className="skeleton-line" style={{ width: 180, height: 14, marginBottom: 12 }} />
        <div className="skeleton-line" style={{ width: 320, height: 28, marginBottom: 8 }} />
        <div className="skeleton-line" style={{ width: 420, height: 14 }} />
      </div>
      <div className="kpi-strip kpi-strip-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="kpi-card">
            <div className="skeleton-line" style={{ width: 90, height: 12, marginBottom: 10 }} />
            <div className="skeleton-line" style={{ width: 110, height: 28 }} />
          </div>
        ))}
      </div>
      <div className="surface-card" style={{ padding: 24, minHeight: 220 }}>
        <div className="skeleton-line" style={{ width: 160, height: 14, marginBottom: 16 }} />
        <div className="skeleton-line" style={{ width: "100%", height: 12, marginBottom: 10 }} />
        <div className="skeleton-line" style={{ width: "100%", height: 12, marginBottom: 10 }} />
        <div className="skeleton-line" style={{ width: "80%", height: 12 }} />
      </div>
    </div>
  );
}
