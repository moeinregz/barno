export function Grid({ children }) {
  return <div className="recipient-fields" role="region" aria-label="جزئیات گیرنده">{children}</div>;
}

export function Column({ children, wide = false }) {
  return <div className={`recipient-column${wide ? " recipient-column-wide" : ""}`}>{children}</div>;
}

export function Cell({ label, tone = "", children }) {
  const empty = children === undefined || children === null || children === "";
  return (
    <div className={`recipient-field ${tone}`}>
      <div className="recipient-label">{label}</div>
      <div className="recipient-value" title={typeof children === "string" ? children : undefined}>
        {empty ? <span className="font-normal text-ink-soft">—</span> : children}
      </div>
    </div>
  );
}

// The compact drawers display normal values inline. Exceptional text gets an
// explicit, keyboard-accessible disclosure instead of growing every column
// into a large empty card; the full original value is retained unchanged.
export function CompactCell({ label, children }) {
  const long = typeof children === "string" && children.length > 110;
  return <Cell label={label} tone="recipient-readonly-inline">
    {long ? <details className="recipient-long-value">
      <summary>
        <span className="recipient-note-preview">{children.slice(0, 58)}… </span>
        <span className="recipient-note-expand">نمایش کامل</span>
        <span className="recipient-note-collapse">بستن</span>
      </summary>
      <div className="recipient-note-full">{children}</div>
    </details> : children}
  </Cell>;
}
