# GitHub Issue Bounty Escrow — dApp

A sponsor escrows GEN against one public GitHub issue and names the hunter
payout address up front. Anyone can call **check()** — GenLayer validators
fetch the GitHub REST API and must agree by **strict equality, no LLM**.
Closed as *completed* inside the window means the hunter gets paid, even if
the check runs after the deadline; closed *not planned* means the sponsor
refunds. This is the frontend for the Intelligent Contract in
[`gosof32/genlayer-github-issue-bounty-escrow`](https://github.com/gosof32/genlayer-github-issue-bounty-escrow)
(contract source included in `contracts/`, sha256-verified identical).

- **Deployed contract (Studionet, chain 61999):**
  [`0xb4a4fD8DEC6B9480ec288C7487e3EA7a3aB6416D`](https://explorer-studio.genlayer.com/address/0xb4a4fD8DEC6B9480ec288C7487e3EA7a3aB6416D)
  (deployed 2026-12-14 via GenLayer Studio; no constructor args; deploy tx
  `0xd7d3c0268cba9180822177a0d137246a689f4d3108762f467f4fb3d45f36137f`).
- **Demo bounty #1** is live on that contract: 1 GEN escrowed on
  [issue #1 of the contract repo](https://github.com/gosof32/genlayer-github-issue-bounty-escrow/issues/1),
  30-day deadline; `check(1)` returned **OPEN** by consensus on 2026-12-14.
  The app loads it by default — click **Demo #1**.

## What it does

- **Read-only, no wallet needed** — on-chain stats, contract config, recent
  bounties (paginated, newest first), and any bounty's detail with its full
  check history. Demo bounty #1 loads by default.
- **Connect wallet** on Studionet (chain 61999) via any EIP-1193 wallet. The
  app adds / switches the network for you; your key never leaves the wallet.
- **Create a bounty** — hunter payout address, exact GitHub issue URL,
  deadline in days (1–365), escrow amount in GEN sent with the transaction.
  The form validates exactly what the contract validates. One-click
  **Fill demo example**.
- **Check** (anyone, `OPEN`/`NOT_RESOLVED`, once per hour per bounty) —
  validators fetch the GitHub API and agree on
  `(outcome, state, state_reason, closed_at, html_url)`.
- **Release** (anyone, `RESOLVED` only) — pays the full escrow to the hunter,
  exactly once.
- **Refund** (sponsor only) — when the issue closed without completion, or a
  post-deadline check reads it still open, or deadline + 30-day grace passed.
- **Your open bounties** (as sponsor) and a **full transaction lifecycle in
  the log**: signing → submitted → polling → FINALIZED, with the explorer
  link and the contract's return value. A hash alone is never shown as
  success — success means FINALIZED with consensus agreement and a normal
  execution. Errors (including the chain's fee-policy rejection, retried once
  with estimated fees) are shown in full.
- Action buttons are gated on status as a convenience only; the contract is
  the source of truth and reverts anything it will not accept.

## How the contract settles a bounty

`check(bounty_id)` runs validator consensus on the GitHub REST API issue
endpoint derived from the stored URL. The leader parses the JSON
deterministically — no model — and validators repeat the read and vote yes
only if the canonical tuple `(outcome, state, state_reason, closed_at,
html_url)` is strictly equal to their own. The body is never hashed
(comments/`updated_at` churn would break equality).

- Closed `completed` with `created_at <= closed_at <= deadline` → **RESOLVED**;
  anyone can `release()` the full escrow to the hunter. A check after the
  deadline still pays an in-window completion, so a sponsor cannot wait out
  the clock. RESOLVED is final — reopening the issue does not claw it back.
- Closed `not_planned`/`duplicate`, completed late, or still open past the
  deadline → sponsor `refund()`, but only after a post-deadline check reads
  the issue open, so an earned bounty cannot be rugged.
- **UNREADABLE** (rate limit, private repo, outage) never pays or refunds;
  past deadline + 30 days refund opens anyway so funds cannot lock forever.

## Run locally

```sh
npm install
npm run dev        # http://localhost:5173
```

Point the app at your own deployment with `VITE_CONTRACT_ADDRESS` (see `.env.example`).

## Build

```sh
npm run build      # outputs dist/
npm run preview    # serve the production build locally
```

## Tests

```sh
npm test           # node tests: form validation + GEN parsing (no network)
```

The contract itself has 84 direct-mode tests in the contract repo
(`gosof32/genlayer-github-issue-bounty-escrow`, `tests/direct/`).

## Smoke test (read-only, against the live contract)

```sh
npm run smoke:studionet
```

Reads config, stats, demo bounty #1 and its check history from Studionet and
asserts the known values (1 GEN escrow, demo issue URL, at least one check).
No wallet, no key, no writes.

## Deploy (Vercel)

The user deploys this repo to Vercel himself (no automated deploys):

1. Push this repo to GitHub (`gosof32/github-issue-bounty-escrow-dapp`).
2. In Vercel: **Add New → Project → Import** the repo.
3. Framework preset: **Vite**. Build command `npm run build`, output directory `dist`.
4. No environment variables needed (the contract address is hard-wired in
   `src/config.js`; set `VITE_CONTRACT_ADDRESS` only to point at a different deployment).
5. Deploy. The build uses relative paths (`base: "./"`), so it also works on any static host.

## Repo layout

```
contracts/github_issue_bounty_escrow.py  # the contract (verbatim copy, sha256-verified)
public/favicon.svg
scripts/smoke-read.mjs                   # read-only smoke test vs live Studionet contract
scripts/test-validation.mjs              # node tests: form validation + GEN parsing
src/config.js                            # contract address, Studionet, explorer, repo links
src/main.jsx                             # React entrypoint
src/App.jsx                              # wallet, stats, create form, lookup, lists, tx log
src/components/BountyCard.jsx            # bounty detail + history + check/release/refund
src/components/TxLog.jsx                 # transaction lifecycle log
src/lib/wallet.js                        # connect, Studionet switch, write + finalize
src/lib/tx.js                            # receipt interpretation (FINALIZED + consensus)
src/lib/bounty.js                        # reads, formatting, validation (mirrors the contract)
src/styles.css
```

## Limits, stated honestly

- **GitHub closure is the payment signal.** The contract cannot judge code
  quality or who did the work — the payout address is fixed at creation, so
  sponsor and hunter must agree it up front.
- **Public repos only.** The API is read without auth; private issues are
  UNREADABLE, and unauthenticated rate limits can delay checks (never mis-pay).
- **One new bounty per minute per sponsor**, at most 10 open per sponsor,
  500 bounties total; one check per hour per bounty.
- **Studionet only, testnet GEN has no value.**
