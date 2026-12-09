export function Grid({ title, children }) {
  return (
    <section className="recipient-section">
      <h3 className="recipient-section-title">{title}</h3>
      <div className="recipient-fields">{children}</div>
    </section>
  );
}

export function Cell({ label, span = 2, tone = "", children }) {
  const empty = children === undefined || children === null || children === "";
  return (
    <div className={`recipient-field ${tone}`} style={{ "--field-span": span, "--field-span-small": span > 2 ? 2 : 1 }}>
      <div className="recipient-label">{label}</div>
      <div className="recipient-value">{empty ? <span className="font-normal text-ink-soft">—</span> : children}</div>
    </div>
  );
}
