export default function Loading() {
  return (
    <div className="page-stack" aria-busy="true">
      <div className="surface-card" style={{ padding: 24 }}>
        <div className="skeleton-line" style={{ width: 220, height: 28, marginBottom: 8 }} />
        <div className="skeleton-line" style={{ width: 340, height: 14 }} />
      </div>
      <div className="surface-card" style={{ padding: 20, minHeight: 320 }}>
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} className="skeleton-line" style={{ width: "100%", height: 16, marginBottom: 12, opacity: 1 - i * 0.07 }} />
        ))}
      </div>
    </div>
  );
}
