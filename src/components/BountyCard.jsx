import { EXPLORER_BASE } from "../config.js";
import {
  fmtTs,
  fmtGen,
  deadlineRelative,
  shortAddr,
  STATUS_TEXT,
  STATUS_TONE,
  OUTCOME_TONE,
} from "../lib/bounty.js";

// Bounty detail + check history. Buttons are gated on status as a convenience
// only — the contract reverts anything it will not accept, so a stale UI can
// never pay or refund a bounty the contract would refuse.
export default function BountyCard({ b, history, busy, walletAddress, onCheck, onRelease, onRefund }) {
  if (!b) return null;
  const canCheck = b.status === "OPEN" || b.status === "NOT_RESOLVED";
  const canRelease = b.status === "RESOLVED";
  const isSponsor = walletAddress && b.sponsor && walletAddress.toLowerCase() === b.sponsor.toLowerCase();
  const canRefund = Boolean(b.refundable) && isSponsor;

  return (
    <div className="card">
      <div className="sub-head">
        <h3>Bounty #{b.id}</h3>
        <span className={`badge tone-${STATUS_TONE[b.status] ?? "mute"}`}>{b.status}</span>
        {b.last_outcome && (
          <span className={`badge tone-${OUTCOME_TONE[b.last_outcome] ?? "mute"}`}>
            last check: {b.last_outcome}
          </span>
        )}
      </div>
      <p className="sub-state-text">{STATUS_TEXT[b.status] ?? ""}</p>
      <p>
        <strong>{fmtGen(b.escrow)}</strong> escrowed on{" "}
        <a href={b.issue_url} target="_blank" rel="noreferrer">
          {b.owner}/{b.repo}#{b.issue_number}
        </a>
      </p>
      <div className="fields">
        <div>
          <span className="field-label">Issue</span>
          <span className="field-value">
            <a href={b.issue_url} target="_blank" rel="noreferrer">{b.issue_url}</a>
          </span>
        </div>
        <div>
          <span className="field-label">Escrow</span>
          <span className="field-value">{fmtGen(b.escrow)} <span className="mono">({b.escrow} wei)</span></span>
        </div>
        <div>
          <span className="field-label">Sponsor</span>
          <span className="field-value mono">{shortAddr(b.sponsor)} ({b.sponsor})</span>
        </div>
        <div>
          <span className="field-label">Hunter (payout)</span>
          <span className="field-value mono">{shortAddr(b.hunter)} ({b.hunter})</span>
        </div>
        <div>
          <span className="field-label">Created</span>
          <span className="field-value">{fmtTs(b.created_at)}</span>
        </div>
        <div>
          <span className="field-label">Deadline</span>
          <span className="field-value">
            {fmtTs(b.deadline_at)} ({deadlineRelative(b.deadline_at)})
            {b.deadline_passed ? " · passed" : ""}
          </span>
        </div>
        <div>
          <span className="field-label">Checks</span>
          <span className="field-value">
            {b.check_count}
            {b.last_check_at ? ` · last ${fmtTs(b.last_check_at)}` : " · none yet"}
          </span>
        </div>
        {b.last_issue_state && (
          <div>
            <span className="field-label">Last issue state</span>
            <span className="field-value mono">
              {b.last_issue_state}
              {b.last_state_reason ? ` / ${b.last_state_reason}` : ""}
              {b.last_closed_at ? ` · closed ${fmtTs(b.last_closed_at)}` : ""}
            </span>
          </div>
        )}
        {b.last_reason && (
          <div>
            <span className="field-label">Last check reason</span>
            <span className="field-value mono">{b.last_reason}</span>
          </div>
        )}
        {b.ended_reason && (
          <div>
            <span className="field-label">Ended</span>
            <span className="field-value">{fmtTs(b.ended_at)} — {b.ended_reason}</span>
          </div>
        )}
      </div>

      <div className="actions">
        <button
          type="button"
          onClick={() => onCheck(b.id)}
          disabled={busy || !canCheck}
          title={
            canCheck
              ? "Validators fetch the GitHub API and must agree on the issue state (once per hour per bounty)"
              : `Bounty is ${b.status} — only OPEN or NOT_RESOLVED bounties can be checked`
          }
        >
          Check issue
        </button>
        <button
          type="button"
          onClick={() => onRelease(b.id)}
          disabled={busy || !canRelease}
          title={
            canRelease
              ? "Pay the full escrow to the hunter (anyone can call this, once)"
              : `Bounty is ${b.status} — release needs RESOLVED`
          }
        >
          Release to hunter
        </button>
        <button
          type="button"
          className="danger"
          onClick={() => onRefund(b.id)}
          disabled={busy || !canRefund}
          title={
            !b.refundable
              ? "Refund needs NOT_RESOLVED, or a post-deadline check reading the issue open, or deadline + 30-day grace"
              : !isSponsor
                ? "Only the sponsor can refund — connect the sponsor wallet"
                : "Reclaim the escrow as sponsor"
          }
        >
          Refund sponsor
        </button>
        <span className="hint">
          {b.status === "OPEN" &&
            "Open: check reads the issue by consensus. A completion inside the window resolves it — even if the check runs after the deadline."}
          {b.status === "RESOLVED" && "Resolved: release pays the hunter in full, exactly once."}
          {b.status === "NOT_RESOLVED" &&
            "Not resolved: sponsor can refund, or check again if the issue was reopened and completed in the window."}
          {(b.status === "RELEASED" || b.status === "REFUNDED") && "Final state — no further action is possible on this bounty."}
        </span>
      </div>

      {history && history.length > 0 && (
        <details className="history" open>
          <summary>Check history ({history.length}, newest first)</summary>
          <ul>
            {history.map((h) => (
              <li key={h.n}>
                <strong>#{h.n}</strong> · {fmtTs(h.at)} ·{" "}
                <span className={`badge tone-${OUTCOME_TONE[h.outcome] ?? "mute"}`}>{h.outcome}</span>{" "}
                <span className="mono">
                  reason {h.reason}
                  {h.issue_state ? ` · issue ${h.issue_state}` : ""}
                  {h.state_reason ? `/${h.state_reason}` : ""}
                  {h.closed_at ? ` · closed ${fmtTs(h.closed_at)}` : ""}
                  {h.http_status ? ` · HTTP ${h.http_status}` : ""}
                </span>{" "}
                · {h.state_before} → {h.state_after} · by {shortAddr(h.by)}
              </li>
            ))}
          </ul>
        </details>
      )}
      <p className="hint">
        View on explorer:{" "}
        <a href={`${EXPLORER_BASE}/address/${b.sponsor}`} target="_blank" rel="noreferrer">
          sponsor {shortAddr(b.sponsor)}
        </a>{" "}
        ·{" "}
        <a href={`${EXPLORER_BASE}/address/${b.hunter}`} target="_blank" rel="noreferrer">
          hunter {shortAddr(b.hunter)}
        </a>
      </p>
    </div>
  );
}
