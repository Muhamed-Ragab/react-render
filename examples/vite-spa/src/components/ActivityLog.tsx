export interface ActivityLogProps {
  entries: string[];
  onClear: () => void;
}

export function ActivityLog({ entries, onClear }: ActivityLogProps) {
  return (
    <section
      style={{
        marginTop: "1rem",
        padding: "1rem",
        borderRadius: "8px",
        border: "1px solid #d1d5db",
        background: "#f9fafb",
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <h3 style={{ margin: 0, fontSize: "1rem" }}>DI Activity Log</h3>
        <button type="button" onClick={onClear} disabled={entries.length === 0}>
          Clear
        </button>
      </div>
      {entries.length === 0 ? (
        <p style={{ margin: "0.5rem 0 0", color: "#6b7280", fontSize: "0.9rem" }}>
          Trigger a payment or select an order to see injected services in action.
        </p>
      ) : (
        <ul
          style={{
            margin: "0.6rem 0 0",
            paddingLeft: "1.2rem",
            fontFamily: "monospace",
            fontSize: "0.85rem",
          }}
        >
          {entries.map((entry, idx) => (
            <li key={`${idx}-${entry}`}>{entry}</li>
          ))}
        </ul>
      )}
    </section>
  );
}
