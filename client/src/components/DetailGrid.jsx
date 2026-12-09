export function Grid({ children }) {
  return <div className="recipient-fields" role="region" aria-label="جزئیات گیرنده">{children}</div>;
}

export function Cell({ label, wide = false, tone = "", children }) {
  const empty = children === undefined || children === null || children === "";
  return (
    <div className={`recipient-field ${wide ? "recipient-field-wide" : ""} ${tone}`}>
      <div className="recipient-label">{label}</div>
      <div className="recipient-value" title={typeof children === "string" ? children : undefined}>
        {empty ? <span className="font-normal text-ink-soft">—</span> : children}
      </div>
    </div>
  );
}
