// GitHub Issue Bounty Escrow contract on GenLayer Studionet.
// Override with VITE_CONTRACT_ADDRESS to point the app at your own deployment.
// Reference deployment from gosof32/genlayer-github-issue-bounty-escrow,
// deployed 2026-12-14 via GenLayer Studio
// (deploy tx 0xd7d3c0268cba9180822177a0d137246a689f4d3108762f467f4fb3d45f36137f).
export const DEFAULT_CONTRACT = "0xb4a4fD8DEC6B9480ec288C7487e3EA7a3aB6416D";
export const CONTRACT_ADDRESS = ((import.meta.env?.VITE_CONTRACT_ADDRESS ?? "").trim() || DEFAULT_CONTRACT);
export const NETWORK = "studionet";
export const CHAIN_ID = 61999;
export const CHAIN_ID_HEX = "0xF22F"; // 61999
export const RPC_URL = "https://studio.genlayer.com/api";
export const EXPLORER_BASE = "https://explorer-studio.genlayer.com";
export const CONTRACT_REPO = "https://github.com/gosof32/genlayer-github-issue-bounty-escrow";
export const APP_REPO = "https://github.com/gosof32/github-issue-bounty-escrow-dapp";

// Demo bounty #1 created at deploy time (2026-12-14): 1 GEN escrow on
// https://github.com/gosof32/genlayer-github-issue-bounty-escrow/issues/1,
// 30-day deadline; check(1) returned OPEN by consensus.
export const DEMO_BOUNTY_ID = 1;
export const DEMO_ISSUE_URL = "https://github.com/gosof32/genlayer-github-issue-bounty-escrow/issues/1";
