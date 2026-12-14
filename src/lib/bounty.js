// Reads, formatting and validation for the GitHub Issue Bounty Escrow
// contract (contracts/github_issue_bounty_escrow.py).
// The UI mirrors the contract's guards so it only offers actions the contract
// will accept. Everything here is pure except the read* helpers, which take
// an already-created genlayer-js client. The contract is the source of truth:
// UI gating (disabled buttons) is a convenience only — the contract reverts
// anything it will not accept.

// ---------- contract constants (keep in sync with github_issue_bounty_escrow.py)

export const BOUNTY_STATUSES = ["OPEN", "RESOLVED", "NOT_RESOLVED", "RELEASED", "REFUNDED"];
export const CHECK_OUTCOMES = ["OPEN", "RESOLVED", "NOT_RESOLVED", "UNREADABLE"];
export const DEADLINE_DAYS_MIN = 1;
export const DEADLINE_DAYS_MAX = 365;
export const MIN_CHECK_INTERVAL_S = 3600; // one check per hour per bounty
export const MIN_CREATE_INTERVAL_S = 60; // one new bounty per minute per sponsor
export const MAX_BOUNTIES = 500;
export const MAX_BOUNTIES_PER_SPONSOR = 10;
export const REFUND_GRACE_DAYS = 30;
export const LIST_PAGE_SIZE = 10; // list_bounties caps limit at 50
export const LIST_LIMIT_MAX = 50;

export const DEMO_EXAMPLE = {
  issue_url: "https://github.com/gosof32/genlayer-github-issue-bounty-escrow/issues/1",
  deadline_days: 30,
  escrow_gen: "1",
};

// ---------- formatting

export function fmtTs(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? String(iso) : d.toLocaleString();
}

// ISO timestamp -> "in 3 days" / "2 hours ago" / "deadline passed".
export function deadlineRelative(iso, nowMs = Date.now()) {
  if (!iso) return "";
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return "";
  const diffS = Math.round((t - nowMs) / 1000);
  if (diffS <= 0) return "deadline passed";
  const units = [["day", 86400], ["hour", 3600], ["minute", 60], ["second", 1]];
  for (const [name, secs] of units) {
    if (diffS >= secs) {
      const v = Math.floor(diffS / secs);
      return `in ${v} ${name}${v === 1 ? "" : "s"}`;
    }
  }
  return "in a moment";
}

export function shortAddr(a) {
  return a ? `${a.slice(0, 6)}…${a.slice(-4)}` : "";
}

// Wei (u256, may arrive as string/BigInt/number) -> "1.5 GEN".
export function fmtGen(wei) {
  let v;
  try {
    v = BigInt(wei ?? 0);
  } catch {
    return "—";
  }
  const neg = v < 0n;
  if (neg) v = -v;
  const whole = v / 10n ** 18n;
  const frac = (v % 10n ** 18n).toString().padStart(18, "0").replace(/0+$/, "");
  return `${neg ? "-" : ""}${whole.toString()}${frac ? `.${frac}` : ""} GEN`;
}

// genlayer-js read results can contain BigInt (u256) and Map values.
// Convert them to plain JSON-safe values before rendering or stringifying.
export function plain(v) {
  if (typeof v === "bigint") return v.toString();
  if (v instanceof Map) return Object.fromEntries([...v.entries()].map(([k, x]) => [k, plain(x)]));
  if (Array.isArray(v)) return v.map(plain);
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, plain(x)]));
  return v;
}

// ---------- text for statuses and check outcomes

export const STATUS_TEXT = {
  OPEN: "Open — escrow locked; check() reads the issue by validator consensus",
  RESOLVED: "Resolved — issue closed as completed inside the window; anyone can release to the hunter",
  NOT_RESOLVED: "Not resolved — issue closed without completion in the window; sponsor can refund",
  RELEASED: "Released — escrow paid to the hunter. Final",
  REFUNDED: "Refunded — escrow returned to the sponsor. Final",
};

export const STATUS_TONE = {
  OPEN: "warn",
  RESOLVED: "good",
  NOT_RESOLVED: "bad",
  RELEASED: "good",
  REFUNDED: "mute",
};

export const OUTCOME_TEXT = {
  OPEN: "Issue still open",
  RESOLVED: "Issue closed as completed inside the window",
  NOT_RESOLVED: "Issue closed without completion inside the window",
  UNREADABLE: "GitHub API could not be read — nothing paid or refunded",
};

export const OUTCOME_TONE = { OPEN: "warn", RESOLVED: "good", NOT_RESOLVED: "bad", UNREADABLE: "mute" };

// ---------- reads (client is a genlayer-js client; address is the contract)

export async function readContract(client, address, functionName, args = []) {
  const raw = await client.readContract({ address, functionName, args, stateStatus: "accepted" });
  return plain(raw);
}

export const readStats = (client, address) => readContract(client, address, "get_stats", []);
export const readConfig = (client, address) => readContract(client, address, "get_config", []);
export const readBounty = (client, address, id) => readContract(client, address, "get_bounty", [id]);
export const listBounties = (client, address, offset = 0, limit = LIST_PAGE_SIZE) =>
  readContract(client, address, "list_bounties", [offset, limit]);
export const bountiesOf = (client, address, sponsor) =>
  readContract(client, address, "bounties_of", [sponsor]);
export const readCheckHistory = (client, address, id) =>
  readContract(client, address, "get_check_history", [id]);
export const validateIssueUrlOnChain = (client, address, url) =>
  readContract(client, address, "validate_issue_url", [url]);

// The write returns an int (create_bounty) or a dict; the receipt's
// returnValue carries it as a string. Parse it back, or null.
export function parseWriteReturn(value) {
  if (value == null || value === "") return null;
  if (typeof value === "object") return value;
  const s = String(value).trim();
  if (/^-?\d+$/.test(s)) return Number(s);
  try {
    const parsed = JSON.parse(s);
    return parsed && typeof parsed === "object" ? parsed : parsed;
  } catch {
    return null;
  }
}

// ---------- validation (mirrors the contract's guards)

const ADDRESS_RE = /^0x[0-9a-fA-F]{40}$/;
const ZERO_ADDRESS = "0x" + "0".repeat(40);
// Strictly https://github.com/{owner}/{repo}/issues/{number} — same regex as the contract.
const ISSUE_URL_RE =
  /^https:\/\/github\.com\/([A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?)\/([A-Za-z0-9_.-]{1,100})\/issues\/([1-9][0-9]*)$/;

export function validateBountyId(id) {
  const n = Number(id);
  if (!Number.isInteger(n) || n < 1) throw new Error("Bounty ID must be a whole number of 1 or more.");
  return n;
}

export function validateHunterAddress(raw) {
  const s = String(raw ?? "").trim();
  if (!ADDRESS_RE.test(s)) throw new Error("Hunter must be a 0x address (40 hex characters).");
  if (s.toLowerCase() === ZERO_ADDRESS) throw new Error("Hunter must not be the zero address.");
  return s;
}

export function validateIssueUrl(raw) {
  const u = String(raw ?? "").trim();
  const m = ISSUE_URL_RE.exec(u);
  if (!m) throw new Error("Issue URL must be https://github.com/{owner}/{repo}/issues/{number} (no PR URLs, query or fragment).");
  const [, owner, repo, number] = m;
  if (repo === "." || repo === ".." || repo.endsWith(".git") || owner.includes("--")) {
    throw new Error("Issue URL must be https://github.com/{owner}/{repo}/issues/{number}.");
  }
  return { issueUrl: u, owner, repo, issueNumber: Number(number) };
}

export function validateDeadlineDays(raw) {
  const n = Number(raw);
  if (!Number.isInteger(n) || n < DEADLINE_DAYS_MIN || n > DEADLINE_DAYS_MAX) {
    throw new Error(`Deadline must be a whole number of days, ${DEADLINE_DAYS_MIN}-${DEADLINE_DAYS_MAX}.`);
  }
  return n;
}

// Decimal GEN string -> wei BigInt. Rejects exponent notation, signs, >18 decimals, zero.
export function parseGenToWei(raw) {
  const s = String(raw ?? "").trim();
  if (!/^\d+(\.\d+)?$/.test(s)) throw new Error("Escrow must be a positive GEN amount, e.g. 1 or 0.5.");
  const [whole, frac = ""] = s.split(".");
  if (frac.length > 18) throw new Error("Escrow has too many decimal places (max 18).");
  const wei = BigInt(whole) * 10n ** 18n + BigInt(frac.padEnd(18, "0") || "0");
  if (wei <= 0n) throw new Error("Escrow must be greater than 0 GEN — send the escrow with create_bounty.");
  return wei;
}

// Validate the whole create form; returns the cleaned values the contract takes.
export function validateCreateForm(f) {
  const hunter = validateHunterAddress(f.hunter);
  const { issueUrl, owner, repo, issueNumber } = validateIssueUrl(f.issueUrl);
  const deadlineDays = validateDeadlineDays(f.deadlineDays);
  const escrowWei = parseGenToWei(f.escrowGen);
  return { hunter, issueUrl, owner, repo, issueNumber, deadlineDays, escrowWei };
}
