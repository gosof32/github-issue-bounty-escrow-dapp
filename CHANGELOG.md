# Changelog — GitHub Issue Bounty Escrow dApp

## 1.0.0 — 2026-12-14

- Initial release: Vite + React 18 frontend for the GitHub Issue Bounty
  Escrow contract (`0xb4a4fD8DEC6B9480ec288C7487e3EA7a3aB6416D`, Studionet,
  deployed 2026-12-14).
- Read-only, no wallet: stats, config, recent bounties (paginated, newest
  first), bounty detail with check history; demo bounty #1 (1 GEN escrow,
  check returned OPEN) loads by default.
- Wallet writes: create bounty (hunter, issue URL, deadline days, escrow GEN),
  check, release, refund. Buttons gated on status as a convenience only; the
  contract is the source of truth.
- Status badges for OPEN / RESOLVED / NOT_RESOLVED / RELEASED / REFUNDED,
  human-readable deadlines, tx log with full lifecycle.
- `npm test` (validation + GEN-parsing node tests) and
  `npm run smoke:studionet` (read-only check against the live contract).
- Contract source included verbatim under `contracts/` (sha256-verified).
