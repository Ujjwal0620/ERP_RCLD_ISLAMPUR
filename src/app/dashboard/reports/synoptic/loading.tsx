export default function Loading() {
  return (
    <div className="page-stack" aria-busy="true">
      <div className="surface-card" style={{ padding: 24 }}>
        <div className="skeleton-line" style={{ width: 300, height: 28, marginBottom: 8 }} />
        <div className="skeleton-line" style={{ width: 420, height: 14 }} />
      </div>
      <div className="surface-card" style={{ padding: 20, minHeight: 360 }}>
        {Array.from({ length: 10 }).map((_, i) => (
          <div key={i} className="skeleton-line" style={{ width: "100%", height: 14, marginBottom: 10, opacity: 1 - i * 0.05 }} />
        ))}
      </div>
    </div>
  );
}
