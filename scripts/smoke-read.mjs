// Read-only smoke test against the live GitHub Issue Bounty Escrow contract on
// GenLayer Studionet. Uses the same read helpers as the app. No wallet, no key, no writes.
//   npm run smoke:studionet            (or: node scripts/smoke-read.mjs [contractAddress])
import { createClient } from "genlayer-js";
import { studionet } from "genlayer-js/chains";
import {
  readConfig,
  readStats,
  readBounty,
  readCheckHistory,
  fmtGen,
} from "../src/lib/bounty.js";

const address = process.argv[2] || process.env.CONTRACT_ADDRESS || "0xb4a4fD8DEC6B9480ec288C7487e3EA7a3aB6416D";
const client = createClient({ chain: studionet });

let ok = true;
const fail = (msg) => {
  ok = false;
  console.log(`✗ ${msg}`);
};

const config = await readConfig(client, address);
console.log(
  `config: deadline ${config.deadline_days_min}-${config.deadline_days_max} days · ` +
    `check interval ${config.min_check_interval_s}s · create interval ${config.min_create_interval_s}s · ` +
    `max ${config.max_bounties} bounties / ${config.max_bounties_per_sponsor} per sponsor · ` +
    `grace ${config.refund_grace_days} days · states ${(config.bounty_states ?? []).join("/")}`,
);
if (Number(config.deadline_days_min) !== 1) fail("deadline_days_min mismatch (expected 1)");
if (Number(config.deadline_days_max) !== 365) fail("deadline_days_max mismatch (expected 365)");
if (Number(config.min_check_interval_s) !== 3600) fail("min_check_interval_s mismatch (expected 3600)");
if (Number(config.min_create_interval_s) !== 60) fail("min_create_interval_s mismatch (expected 60)");
if (Number(config.max_bounties) !== 500) fail("max_bounties mismatch (expected 500)");
if (Number(config.max_bounties_per_sponsor) !== 10) fail("max_bounties_per_sponsor mismatch (expected 10)");
if (Number(config.refund_grace_days) !== 30) fail("refund_grace_days mismatch (expected 30)");

const stats = await readStats(client, address);
console.log(
  `stats: ${stats.bounties} bounties (${Object.entries(stats.by_status ?? {}).map(([k, v]) => `${k} ${v}`).join(", ")}), ` +
    `locked ${fmtGen(stats.locked_escrow)}, ${stats.checks} checks ` +
    `(${stats.checks_open} open, ${stats.checks_resolved} resolved, ${stats.checks_not_resolved} not resolved, ${stats.checks_unreadable} unreadable), ` +
    `${stats.releases} releases, ${stats.refunds} refunds`,
);
if (Number(stats.bounties) < 1) fail("expected at least 1 bounty (demo #1)");
if (Number(stats.checks) < 1) fail("expected at least 1 check (demo check(1))");

// Bounty #1 is the live demo created at deploy time (2026-12-14): 1 GEN escrow
// on the contract repo's issue #1, 30-day deadline; check(1) returned OPEN.
const b = await readBounty(client, address, 1);
console.log(
  `bounty #1: ${b.status} · escrow ${fmtGen(b.escrow)} · ${b.issue_url} · ` +
    `sponsor ${b.sponsor} · hunter ${b.hunter} · created ${b.created_at} · deadline ${b.deadline_at} · ` +
    `checks ${b.check_count} · last outcome ${b.last_outcome || "—"} (${b.last_reason || "—"})`,
);
if (b.issue_url !== "https://github.com/gosof32/genlayer-github-issue-bounty-escrow/issues/1") {
  fail(`bounty #1 issue_url = ${b.issue_url}`);
}
if (String(b.escrow) !== "1000000000000000000") fail(`bounty #1 escrow = ${b.escrow} (expected 1 GEN in wei)`);
if (Number(b.check_count) < 1) fail("bounty #1 check_count < 1 (expected the demo check)");

const history = await readCheckHistory(client, address, 1);
console.log(`history #1: ${history.length} entr${history.length === 1 ? "y" : "ies"}` +
  (history[0] ? ` · newest: outcome ${history[0].outcome}, reason ${history[0].reason}, HTTP ${history[0].http_status}, at ${history[0].at}` : ""));
if (history.length < 1) fail("bounty #1 check history is empty");

console.log(ok ? "SMOKE OK" : "SMOKE MISMATCH");
process.exit(ok ? 0 : 1);
