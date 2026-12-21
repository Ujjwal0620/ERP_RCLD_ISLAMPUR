export default function Loading() {
  return (
    <div className="page-stack" aria-busy="true">
      <div className="surface-card" style={{ padding: 24 }}>
        <div className="skeleton-line" style={{ width: 240, height: 28, marginBottom: 8 }} />
        <div className="skeleton-line" style={{ width: 420, height: 14 }} />
      </div>
      <div className="surface-card" style={{ padding: 20, minHeight: 280 }}>
        <div className="skeleton-line" style={{ width: "100%", height: 44, marginBottom: 14 }} />
        <div className="skeleton-line" style={{ width: "100%", height: 44, marginBottom: 14 }} />
        <div className="skeleton-line" style={{ width: "60%", height: 44 }} />
      </div>
    </div>
  );
}
