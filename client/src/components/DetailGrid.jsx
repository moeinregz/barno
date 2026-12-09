import { Children } from "react";

export function Grid({ children }) {
  const cells = Children.toArray(children);
  const columns = Math.ceil(cells.length / 2);
  return (
    <div className="recipient-table-scroll" tabIndex={0} role="region" aria-label="جزئیات گیرنده">
      <table className="recipient-fields" aria-label="جزئیات گیرنده">
        <tbody>
          <tr>{cells.slice(0, columns)}</tr>
          {cells.length > columns && <tr>{cells.slice(columns)}</tr>}
        </tbody>
      </table>
    </div>
  );
}

export function Cell({ label, wide = false, tone = "", children }) {
  const empty = children === undefined || children === null || children === "";
  return (
    <td className={`recipient-field ${wide ? "recipient-field-wide" : ""} ${tone}`}>
      <div className="recipient-label">{label}</div>
      <div className="recipient-value" title={typeof children === "string" ? children : undefined}>
        {empty ? <span className="font-normal text-ink-soft">—</span> : children}
      </div>
    </td>
  );
}
