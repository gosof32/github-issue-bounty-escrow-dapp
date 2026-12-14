// Helpers to interpret GenLayer transaction receipts.
// A transaction hash is NOT success: success means the transaction reached
// FINALIZED, consensus agreed, and the contract execution returned normally.
// Tolerant of the SDK's alternate field spellings (statusName/status_name,
// resultName/result_name, consensus_data/consensusData, txExecutionResultName).

const GOOD_CONSENSUS = new Set(["AGREE", "MAJORITY_AGREE"]);
export const TERMINAL_TX = ["FINALIZED", "CANCELED", "UNDETERMINED", "LEADER_TIMEOUT", "VALIDATORS_TIMEOUT"];

function leaderReceipt(receipt) {
  const lr = receipt?.consensus_data?.leader_receipt ?? receipt?.consensusData?.leaderReceipt;
  if (Array.isArray(lr)) return lr[0];
  return lr ?? null;
}

function parseLeaderResult(leader) {
  const raw = leader?.result;
  if (raw == null) return { kind: null, readable: null };
  let obj = raw;
  if (typeof raw === "string") {
    try {
      obj = JSON.parse(raw);
    } catch {
      return { kind: null, readable: raw };
    }
  }
  return { kind: obj?.status ?? null, readable: obj?.payload?.readable ?? obj?.payload ?? null };
}

export function describeReceipt(receipt) {
  if (!receipt || typeof receipt !== "object") {
    return { ok: false, status: null, execution: null, consensus: null, returnValue: null, error: "No receipt returned" };
  }
  const status = receipt.statusName ?? receipt.status_name ?? receipt.status ?? null;
  const consensus = receipt.resultName ?? receipt.result_name ?? receipt.result ?? null;
  const leader = leaderReceipt(receipt);
  const parsed = parseLeaderResult(leader);

  let execution = null;
  if (receipt.txExecutionResultName) {
    execution = receipt.txExecutionResultName === "FINISHED_WITH_RETURN" ? "SUCCESS" : receipt.txExecutionResultName;
  } else if (leader?.execution_result) {
    execution = leader.execution_result;
  } else if (leader?.executionResult) {
    execution = leader.executionResult;
  }
  if (execution === null && typeof parsed.readable === "string") {
    // Some receipts carry no execution field but a readable return payload.
    execution = "SUCCESS";
  }

  let returnValue = parsed.readable;
  if (returnValue && typeof returnValue !== "string") returnValue = JSON.stringify(returnValue);

  let error = null;
  if (status !== "FINALIZED") error = `Transaction not finalized (status: ${status ?? "unknown"})`;
  else if (consensus && !GOOD_CONSENSUS.has(consensus)) error = `Consensus failed (${consensus})`;
  else if (execution !== "SUCCESS") {
    error = `Contract execution failed (${execution ?? "result unavailable"})`;
    if (returnValue) error += `: ${returnValue}`;
  } else if (parsed.kind && parsed.kind !== "return") {
    error = `Contract execution failed: ${returnValue ?? parsed.kind}`;
  }

  return { ok: error === null, status, execution, consensus, returnValue, error };
}

export function isTerminalStatus(status) {
  return TERMINAL_TX.includes(String(status ?? "").toUpperCase());
}
