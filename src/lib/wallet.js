import { createClient } from "genlayer-js";
import { studionet } from "genlayer-js/chains";
import { describeReceipt, isTerminalStatus } from "./tx.js";
import { CHAIN_ID_HEX, NETWORK, RPC_URL, EXPLORER_BASE } from "../config.js";

// Read-only client: no account, no key.
export function createReadClient() {
  return createClient({ chain: studionet });
}

export function getInjectedProvider() {
  return typeof window !== "undefined" ? window.ethereum ?? null : null;
}

// User-controlled signing: the wallet (MetaMask or any EIP-1193 wallet) holds the key and
// approves each transaction. The app never sees or stores a private key.
export async function connectWallet(provider = getInjectedProvider(), makeClient = createClient) {
  if (!provider) throw new Error("No browser wallet found. Install MetaMask (or another EIP-1193 wallet) to sign transactions.");
  const accounts = await provider.request({ method: "eth_requestAccounts" });
  if (!Array.isArray(accounts) || accounts.length === 0) throw new Error("Wallet did not authorize any account.");
  const address = String(accounts[0]).toLowerCase();
  const client = makeClient({ chain: studionet, account: address, provider });
  await ensureStudionet(provider, client);
  return { address, client, provider };
}

export const STUDIONET_PARAMS = {
  chainId: CHAIN_ID_HEX,
  chainName: "GenLayer Studionet",
  rpcUrls: [RPC_URL],
  nativeCurrency: { name: "GEN", symbol: "GEN", decimals: 18 },
  blockExplorerUrls: [EXPLORER_BASE],
};

// Switch the wallet to Studionet. Preferred path is the SDK's client.connect()
// (it adds the network if missing); falls back to the standard EIP-1193 calls,
// so it works on MetaMask and any other EIP-1193 wallet.
export async function ensureStudionet(provider, writeClient) {
  if (writeClient?.connect) {
    try {
      await writeClient.connect(NETWORK);
      return "switched";
    } catch (e) {
      // Fall through to the standard EIP-1193 calls below.
      if (typeof console !== "undefined") console.warn("client.connect failed, falling back to wallet_switchEthereumChain:", e);
    }
  }
  try {
    await provider.request({
      method: "wallet_switchEthereumChain",
      params: [{ chainId: CHAIN_ID_HEX }],
    });
    return "switched";
  } catch (e) {
    if (e?.code !== 4902) throw e;
    await provider.request({
      method: "wallet_addEthereumChain",
      params: [STUDIONET_PARAMS],
    });
    await provider.request({
      method: "wallet_switchEthereumChain",
      params: [{ chainId: CHAIN_ID_HEX }],
    });
    return "added";
  }
}

// Poll getTransaction until the transaction reaches a terminal status.
// Up to 150 polls x 5s (~12 min), then give up — the transaction may still finalize.
export async function waitFinal(readClient, hash, onPoll, { polls = 150, intervalMs = 5000 } = {}) {
  for (let i = 0; i < polls; i++) {
    const tx = await readClient.getTransaction({ hash });
    const d = describeReceipt(tx);
    onPoll?.(d);
    if (isTerminalStatus(d.status)) return d;
    await new Promise((r) => setTimeout(r, intervalMs));
  }
  throw new Error("Timed out waiting for finalization (10+ min). The transaction may still finalize — check its hash on the explorer.");
}

// Sends a write, signed by the user's wallet, and resolves only once it is
// FINALIZED with consensus agreement and a successful execution.
// Phases reported through onUpdate: signing -> pending (submitted) -> finalized.
// If the chain's fee policy rejects a fee-less write, retry once with an
// estimated fee preset (documented SDK behaviour).
export async function writeAndFinalize({
  walletClient,
  readClient,
  address,
  account,
  functionName,
  args,
  value = 0n,
  onUpdate,
  waitForFinalFn = waitFinal,
}) {
  if (!walletClient) throw new Error("Connect your wallet first.");
  onUpdate?.({ phase: "signing" });
  let hash;
  try {
    hash = await walletClient.writeContract({ address, functionName, args, value });
  } catch (e) {
    if (/fee/i.test(e?.message || "")) {
      onUpdate?.({ phase: "fee-retry" });
      const est = await walletClient.estimateTransactionFeesForWrite({ account: account ?? walletClient.account, address, functionName, args });
      hash = await walletClient.writeContract({
        address,
        functionName,
        args,
        value,
        fees: { distribution: est.distribution, messageAllocations: est.messageAllocations, feeValue: est.feeValue },
      });
    } else {
      throw e;
    }
  }
  onUpdate?.({ phase: "pending", hash });
  const result = await waitForFinalFn(readClient, hash, (d) => onUpdate?.({ phase: "poll", hash, receipt: d }));
  onUpdate?.({ phase: "finalized", hash, result });
  return { hash, result };
}

export { NETWORK };
