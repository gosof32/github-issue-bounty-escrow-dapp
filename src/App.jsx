import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CONTRACT_ADDRESS, CHAIN_ID, EXPLORER_BASE, CONTRACT_REPO, APP_REPO, DEMO_BOUNTY_ID } from "./config.js";
import { createReadClient, connectWallet, writeAndFinalize } from "./lib/wallet.js";
import {
  DEMO_EXAMPLE,
  LIST_PAGE_SIZE,
  readStats,
  readConfig,
  readBounty,
  listBounties,
  bountiesOf,
  readCheckHistory,
  validateCreateForm,
  validateBountyId,
  parseWriteReturn,
  shortAddr,
  fmtGen,
  fmtTs,
} from "./lib/bounty.js";
import BountyCard from "./components/BountyCard.jsx";
import TxLog from "./components/TxLog.jsx";

let logSeq = 0;

export default function App() {
  const readClient = useMemo(() => createReadClient(), []);
  const [wallet, setWallet] = useState(null); // { address, client, provider }
  const [walletError, setWalletError] = useState("");
  const [stats, setStats] = useState(null);
  const [config, setConfig] = useState(null);
  const [loadError, setLoadError] = useState("");
  const [txLog, setTxLog] = useState([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");

  // Create form
  const [form, setForm] = useState({
    hunter: "",
    issueUrl: DEMO_EXAMPLE.issue_url,
    deadlineDays: String(DEMO_EXAMPLE.deadline_days),
    escrowGen: DEMO_EXAMPLE.escrow_gen,
  });
  const [formError, setFormError] = useState("");

  // Lookup
  const [lookupId, setLookupId] = useState(String(DEMO_BOUNTY_ID));
  const [detail, setDetail] = useState(null);
  const [history, setHistory] = useState([]);
  const [detailError, setDetailError] = useState("");
  const [detailLoading, setDetailLoading] = useState(false);

  // My bounties + recent list (newest page first)
  const [mine, setMine] = useState([]);
  const [recent, setRecent] = useState([]);
  const [recentOffset, setRecentOffset] = useState(null);
  const [listError, setListError] = useState("");

  const busyRef = useRef(false);
  const setBusyBoth = (v) => {
    busyRef.current = v;
    setBusy(v);
  };

  const upsertLog = useCallback((id, patch) => {
    setTxLog((prev) => {
      const i = prev.findIndex((e) => e.id === id);
      if (i < 0) return [{ id, ...patch }, ...prev].slice(0, 20);
      const next = [...prev];
      next[i] = { ...next[i], ...patch };
      return next;
    });
  }, []);

  const refreshStats = useCallback(async () => {
    try {
      const [s, c] = await Promise.all([
        readStats(readClient, CONTRACT_ADDRESS),
        readConfig(readClient, CONTRACT_ADDRESS),
      ]);
      setStats(s);
      setConfig(c);
      setLoadError("");
      return s;
    } catch (e) {
      setLoadError(`Could not read the contract (${e?.message ?? e}). The Studionet RPC may be unreachable from here — retry in a moment.`);
      return null;
    }
  }, [readClient]);

  useEffect(() => {
    refreshStats();
  }, [refreshStats]);

  // list_bounties is ascending by id; the newest page starts at total - page.
  const refreshRecent = useCallback(
    async (offset = null) => {
      try {
        let off = offset;
        if (off == null) {
          const s = await readStats(readClient, CONTRACT_ADDRESS);
          off = Math.max(0, Number(s.bounties ?? 0) - LIST_PAGE_SIZE);
        }
        const list = await listBounties(readClient, CONTRACT_ADDRESS, off, LIST_PAGE_SIZE);
        setRecent([...list].reverse());
        setRecentOffset(off);
      } catch (e) {
        setListError(`Could not list bounties: ${e?.message ?? e}`);
      }
    },
    [readClient],
  );

  useEffect(() => {
    refreshRecent(null);
  }, [refreshRecent]);

  const loadDetail = useCallback(
    async (id) => {
      const n = validateBountyId(id);
      setDetailLoading(true);
      setDetailError("");
      try {
        const [b, h] = await Promise.all([
          readBounty(readClient, CONTRACT_ADDRESS, n),
          readCheckHistory(readClient, CONTRACT_ADDRESS, n),
        ]);
        setDetail(b);
        setHistory(h);
      } catch (e) {
        setDetail(null);
        setHistory([]);
        setDetailError(`Bounty #${n}: ${e?.message ?? e}`);
      } finally {
        setDetailLoading(false);
      }
    },
    [readClient],
  );

  useEffect(() => {
    loadDetail(DEMO_BOUNTY_ID);
  }, [loadDetail]);

  const refreshMine = useCallback(async () => {
    if (!wallet?.address) {
      setMine([]);
      return;
    }
    try {
      setMine(await bountiesOf(readClient, CONTRACT_ADDRESS, wallet.address));
    } catch (e) {
      setListError(`Could not list your bounties: ${e?.message ?? e}`);
    }
  }, [readClient, wallet]);

  useEffect(() => {
    refreshMine();
  }, [refreshMine]);

  const onConnect = async () => {
    setWalletError("");
    try {
      const w = await connectWallet();
      setWallet(w);
      setForm((f) => (f.hunter ? f : { ...f, hunter: w.address }));
    } catch (e) {
      setWalletError(e?.message ?? String(e));
    }
  };

  const onDisconnect = () => setWallet(null);

  async function runWrite({ label, functionName, args, value = 0n, after }) {
    if (!wallet?.client) {
      setWalletError("Connect your wallet first.");
      return null;
    }
    if (busyRef.current) return null;
    setBusyBoth(true);
    setNotice("");
    const id = ++logSeq;
    upsertLog(id, { label, phase: "signing", tone: "mute" });
    try {
      const { hash, result } = await writeAndFinalize({
        walletClient: wallet.client,
        readClient,
        address: CONTRACT_ADDRESS,
        account: wallet.address,
        functionName,
        args,
        value,
        onUpdate: (u) => {
          if (u.phase === "pending" || u.phase === "poll") {
            upsertLog(id, { phase: u.phase, hash: u.hash, tone: "mute" });
          } else if (u.phase === "fee-retry") {
            upsertLog(id, { phase: "fee-retry", tone: "warn" });
          } else if (u.phase === "finalized") {
            upsertLog(id, {
              phase: "finalized",
              hash: u.hash,
              tone: "good",
              detail: u.result?.returnValue ? `Returned: ${u.result.returnValue}` : undefined,
            });
          }
        },
      });
      if (!result?.ok) throw new Error(result?.error ?? "Transaction did not finalize successfully.");
      const returned = parseWriteReturn(result.returnValue);
      if (after) await after({ hash, result, returned });
      await refreshStats();
      await refreshRecent(null);
      await refreshMine();
      return { hash, result, returned };
    } catch (e) {
      upsertLog(id, { phase: "error", tone: "bad", error: e?.message ?? String(e) });
      return null;
    } finally {
      setBusyBoth(false);
    }
  }

  const onCreate = async (e) => {
    e.preventDefault();
    setFormError("");
    let clean;
    try {
      clean = validateCreateForm(form);
    } catch (err) {
      setFormError(err?.message ?? String(err));
      return;
    }
    const res = await runWrite({
      label: `Create bounty: ${fmtGen(clean.escrowWei)} on ${clean.owner}/${clean.repo}#${clean.issueNumber} (${clean.deadlineDays}d)`,
      functionName: "create_bounty",
      args: [clean.hunter, clean.issueUrl, clean.deadlineDays],
      value: clean.escrowWei,
      after: async ({ returned }) => {
        const bid = typeof returned === "number" ? returned : returned?.bounty_id ?? returned?.id;
        setNotice(
          bid
            ? `Bounty #${bid} created — ${fmtGen(clean.escrowWei)} escrowed for ${clean.owner}/${clean.repo}#${clean.issueNumber}. Anyone can check() it.`
            : "Bounty created (id not parsed from the receipt — look it up below).",
        );
        if (bid) {
          setLookupId(String(bid));
          await loadDetail(bid);
        }
      },
    });
    if (res === null) setFormError("Create failed — see the transaction log below.");
  };

  const onCheck = async (bountyId) => {
    const bid = validateBountyId(bountyId);
    await runWrite({
      label: `Check bounty #${bid} (validator consensus on the GitHub issue)`,
      functionName: "check",
      args: [bid],
      after: async ({ returned }) => {
        setNotice(
          returned?.outcome
            ? `Bounty #${bid}: check outcome ${returned.outcome}${returned.reason ? ` (reason: ${returned.reason})` : ""} — status ${returned.state_after ?? ""}.`
            : `Check of bounty #${bid} finalized.`,
        );
        await loadDetail(bid);
      },
    });
  };

  const onRelease = async (bountyId) => {
    const bid = validateBountyId(bountyId);
    await runWrite({
      label: `Release bounty #${bid} to hunter`,
      functionName: "release",
      args: [bid],
      after: async ({ returned }) => {
        setNotice(
          returned?.amount != null
            ? `Bounty #${bid} released — ${fmtGen(returned.amount)} paid to ${returned.hunter ?? "the hunter"}.`
            : `Bounty #${bid} released.`,
        );
        await loadDetail(bid);
      },
    });
  };

  const onRefund = async (bountyId) => {
    const bid = validateBountyId(bountyId);
    await runWrite({
      label: `Refund bounty #${bid} to sponsor`,
      functionName: "refund",
      args: [bid],
      after: async ({ returned }) => {
        setNotice(
          returned?.refunded != null
            ? `Bounty #${bid} refunded — ${fmtGen(returned.refunded)} back to the sponsor.`
            : `Bounty #${bid} refunded.`,
        );
        await loadDetail(bid);
      },
    });
  };

  const fillDemo = () =>
    setForm({
      hunter: wallet?.address ?? "",
      issueUrl: DEMO_EXAMPLE.issue_url,
      deadlineDays: String(DEMO_EXAMPLE.deadline_days),
      escrowGen: DEMO_EXAMPLE.escrow_gen,
    });

  return (
    <div className="page">
      <header className="hero">
        <h1>GitHub Issue Bounty Escrow</h1>
        <p className="lede">
          A sponsor escrows GEN against one public GitHub issue and names the hunter payout
          address up front. Anyone can call <strong>check()</strong> — GenLayer validators fetch
          the GitHub API and must agree by <strong>strict equality, no LLM</strong>. Closed as
          completed inside the window means the hunter gets paid, even if the check runs after
          the deadline; closed not planned means the sponsor refunds. No admin keys, no fees.
        </p>
        <div className="contract-line">
          <span>Contract (Studionet, chain {CHAIN_ID})</span>
          <code className="mono">{CONTRACT_ADDRESS}</code>
          <a href={`${EXPLORER_BASE}/address/${CONTRACT_ADDRESS}`} target="_blank" rel="noreferrer">Explorer</a>
          <a href={CONTRACT_REPO} target="_blank" rel="noreferrer">Contract source</a>
        </div>
      </header>

      {loadError && <div className="banner bad">{loadError}</div>}
      {notice && <div className="banner good">{notice}</div>}

      <section className="panel wallet-panel">
        <h2>Wallet</h2>
        {wallet ? (
          <div className="wallet-connected">
            <span>
              Connected: <strong className="mono">{wallet.address}</strong> (Studionet)
            </span>
            <button type="button" onClick={onDisconnect}>Disconnect</button>
          </div>
        ) : (
          <div className="wallet-connect">
            <p>Reading works without a wallet. Connect an EIP-1193 wallet (MetaMask or similar) to create bounties, check, release or refund. The app switches it to GenLayer Studionet (chain 61999). Your key never leaves the wallet.</p>
            <button type="button" onClick={onConnect}>Connect wallet</button>
          </div>
        )}
        {walletError && <div className="error">{walletError}</div>}
      </section>

      {stats && (
        <section className="panel stats-panel">
          <h2>On-chain stats</h2>
          <div className="stat-grid">
            <div><strong>{stats.bounties}</strong><span>bounties</span></div>
            <div><strong>{fmtGen(stats.locked_escrow)}</strong><span>locked escrow</span></div>
            <div><strong>{stats.checks ?? 0}</strong><span>checks</span></div>
            <div><strong>{stats.resolved ?? 0}</strong><span>resolved</span></div>
            <div><strong>{stats.releases ?? 0}</strong><span>releases</span></div>
            <div><strong>{stats.refunds ?? 0}</strong><span>refunds</span></div>
          </div>
          {stats.by_status && (
            <p className="hint">
              By status: {Object.entries(stats.by_status).map(([k, v]) => `${k} ${v}`).join(" · ")}
            </p>
          )}
          {config && (
            <p className="hint">
              Limits: max {config.max_bounties} bounties · {config.max_bounties_per_sponsor} open per sponsor ·
              one new bounty per {config.min_create_interval_s}s per sponsor · one check per{" "}
              {Math.round(config.min_check_interval_s / 60)} min per bounty · deadline{" "}
              {config.deadline_days_min}-{config.deadline_days_max} days · refund grace{" "}
              {config.refund_grace_days} days past deadline.
            </p>
          )}
        </section>
      )}

      <section className="panel">
        <h2>Create a bounty</h2>
        <form onSubmit={onCreate} className="form">
          <label>
            Hunter payout address (fixed at creation — the escrow can only ever go here or back to you)
            <input
              value={form.hunter}
              onChange={(e) => setForm({ ...form, hunter: e.target.value })}
              placeholder="0x…"
              spellCheck={false}
            />
          </label>
          <label>
            GitHub issue URL (public repo, exact issue — no PR URLs, query or fragment)
            <input
              value={form.issueUrl}
              onChange={(e) => setForm({ ...form, issueUrl: e.target.value })}
              placeholder="https://github.com/owner/repo/issues/1"
              spellCheck={false}
            />
          </label>
          <div className="form-row">
            <label>
              Deadline (days from now, 1-365)
              <input
                value={form.deadlineDays}
                onChange={(e) => setForm({ ...form, deadlineDays: e.target.value })}
                inputMode="numeric"
                placeholder="30"
              />
            </label>
            <label>
              Escrow (GEN, sent with the transaction)
              <input
                value={form.escrowGen}
                onChange={(e) => setForm({ ...form, escrowGen: e.target.value })}
                inputMode="decimal"
                placeholder="1"
              />
            </label>
          </div>
          <p className="hint">
            Completion counts only if the issue is closed as <em>completed</em> inside the window
            [creation, deadline]. A check after the deadline still pays the hunter for an in-window
            completion — you cannot wait out the clock. Refund needs the issue closed without
            completion, or a post-deadline check reading it still open, or deadline + 30-day grace.
            GitHub closure is the payment signal: the contract cannot judge code quality or who did
            the work, so agree the payout address with the hunter first. Public repos only.
          </p>
          <div className="actions">
            <button type="submit" disabled={busy || !wallet}>
              {wallet ? "Create bounty (escrow GEN)" : "Connect wallet to create"}
            </button>
            <button type="button" onClick={fillDemo} disabled={busy}>Fill demo example</button>
          </div>
          {formError && <div className="error">{formError}</div>}
        </form>
      </section>

      <section className="panel">
        <h2>Look up a bounty</h2>
        <form
          className="lookup"
          onSubmit={(e) => {
            e.preventDefault();
            loadDetail(lookupId);
          }}
        >
          <input
            value={lookupId}
            onChange={(e) => setLookupId(e.target.value)}
            placeholder="Bounty ID"
            inputMode="numeric"
            aria-label="Bounty ID"
          />
          <button type="submit" disabled={detailLoading}>Look up</button>
          <button
            type="button"
            disabled={detailLoading}
            onClick={() => {
              setLookupId(String(DEMO_BOUNTY_ID));
              loadDetail(DEMO_BOUNTY_ID);
            }}
          >
            Demo #1
          </button>
        </form>
        {detailLoading && <p className="hint">Loading…</p>}
        {detailError && <div className="error">{detailError}</div>}
        {detail && (
          <BountyCard
            b={detail}
            history={history}
            busy={busy}
            walletAddress={wallet?.address}
            onCheck={onCheck}
            onRelease={onRelease}
            onRefund={onRefund}
          />
        )}
      </section>

      {wallet && mine.length > 0 && (
        <section className="panel">
          <h2>Your open bounties (as sponsor)</h2>
          {mine.map((b) => (
            <div key={b.id} className="mine-row">
              <span>
                <strong>#{b.id}</strong> · {b.status} · {fmtGen(b.escrow)} · {b.owner}/{b.repo}#{b.issue_number} ·
                deadline {fmtTs(b.deadline_at)}
              </span>
              <button type="button" onClick={() => { setLookupId(String(b.id)); loadDetail(b.id); }}>Open</button>
            </div>
          ))}
        </section>
      )}

      {recent.length > 0 && (
        <section className="panel">
          <h2>Recent bounties</h2>
          {recent.map((b) => (
            <div key={b.id} className="mine-row">
              <span>
                <strong>#{b.id}</strong> · {b.status} · {fmtGen(b.escrow)} · {b.owner}/{b.repo}#{b.issue_number} ·
                sponsor {shortAddr(b.sponsor)} · hunter {shortAddr(b.hunter)}
              </span>
              <button type="button" onClick={() => { setLookupId(String(b.id)); loadDetail(b.id); }}>Open</button>
            </div>
          ))}
          {recentOffset > 0 && (
            <div className="actions">
              <button type="button" onClick={() => refreshRecent(Math.max(0, recentOffset - LIST_PAGE_SIZE))}>
                Show older
              </button>
            </div>
          )}
        </section>
      )}
      {listError && <div className="error">{listError}</div>}

      <section className="panel">
        <h2>Transactions</h2>
        <TxLog entries={txLog} />
      </section>

      <footer className="footer">
        <p>
          GitHub Issue Bounty Escrow — contract{" "}
          <a href={CONTRACT_REPO} target="_blank" rel="noreferrer">gosof32/genlayer-github-issue-bounty-escrow</a>{" "}
          (84 direct-mode tests, all passing) · this app{" "}
          <a href={APP_REPO} target="_blank" rel="noreferrer">gosof32/github-issue-bounty-escrow-dapp</a>.
          A payout only means something if sponsor and hunter accept GitHub closure as the signal.
          Testnet only — Studionet GEN has no value.
        </p>
      </footer>
    </div>
  );
}
