export default function DashboardLoading() {
  return (
    <section
      className="notice-panel"
      role="status"
      aria-live="polite"
      aria-label="Loading workspace"
    >
      <b>Loading workspace…</b>
      <p>Fetching the latest student, fee and dashboard records.</p>
    </section>
  );
}
