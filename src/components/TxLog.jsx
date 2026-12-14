import { EXPLORER_BASE } from "../config.js";

const PHASE_LABEL = {
  signing: "Waiting for wallet signature…",
  "fee-retry": "Fee-less write rejected — retrying with estimated fees…",
  pending: "Submitted — waiting for finalization…",
  poll: "Submitted — waiting for finalization…",
  finalized: "Finalized",
  error: "Failed",
};

export default function TxLog({ entries }) {
  if (!entries || entries.length === 0) {
    return (
      <div className="txlog empty">
        No transactions yet. Writes appear here from signature to finalization — a hash alone is
        not success; success means FINALIZED with consensus agreement and a normal execution.
      </div>
    );
  }
  return (
    <ul className="txlog">
      {entries.map((e) => (
        <li key={e.id} className={`txlog-item tone-${e.tone ?? "mute"}`}>
          <div className="txlog-head">
            <strong>{e.label}</strong>
            <span className="txlog-phase">{PHASE_LABEL[e.phase] ?? e.phase}</span>
          </div>
          {e.hash && (
            <div className="txlog-hash">
              tx{" "}
              <a href={`${EXPLORER_BASE}/tx/${e.hash}`} target="_blank" rel="noreferrer">
                {e.hash.slice(0, 10)}…{e.hash.slice(-8)}
              </a>
            </div>
          )}
          {e.detail && <div className="txlog-detail">{e.detail}</div>}
          {e.error && <div className="txlog-error">{e.error}</div>}
        </li>
      ))}
    </ul>
  );
}
