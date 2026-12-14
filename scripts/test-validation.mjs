// Node tests for the validation/formatting helpers in src/lib/bounty.js.
// Pure functions only — no network, no wallet, no deps.
//   npm test            (or: node scripts/test-validation.mjs)
import {
  validateBountyId,
  validateHunterAddress,
  validateIssueUrl,
  validateDeadlineDays,
  parseGenToWei,
  validateCreateForm,
  fmtGen,
  parseWriteReturn,
} from "../src/lib/bounty.js";

let passed = 0;
let failed = 0;
const check = (name, cond) => {
  if (cond) {
    passed += 1;
    console.log(`ok - ${name}`);
  } else {
    failed += 1;
    console.log(`FAIL - ${name}`);
  }
};
const throws = (name, fn) => {
  try {
    fn();
    check(name, false);
  } catch {
    check(name, true);
  }
};

const HUNTER = "0x23b978d74e73f77988e61558b4aa543Ea19E957e";
const ISSUE = "https://github.com/gosof32/genlayer-github-issue-bounty-escrow/issues/1";

// --- bounty id / hunter
check("validateBountyId accepts 1", validateBountyId("1") === 1);
throws("validateBountyId rejects 0", () => validateBountyId(0));
throws("validateBountyId rejects 1.5", () => validateBountyId(1.5));
check("validateHunterAddress accepts a real address", validateHunterAddress(HUNTER) === HUNTER);
throws("validateHunterAddress rejects the zero address", () =>
  validateHunterAddress("0x" + "0".repeat(40)));
throws("validateHunterAddress rejects short hex", () => validateHunterAddress("0x123"));
throws("validateHunterAddress rejects empty", () => validateHunterAddress(""));

// --- issue URL (mirrors the contract regex)
check(
  "validateIssueUrl parses the demo issue",
  (() => {
    const r = validateIssueUrl(ISSUE);
    return r.owner === "gosof32" && r.repo === "genlayer-github-issue-bounty-escrow" && r.issueNumber === 1;
  })(),
);
throws("validateIssueUrl rejects a PR URL", () =>
  validateIssueUrl("https://github.com/gosof32/repo/pull/1"));
throws("validateIssueUrl rejects query junk", () => validateIssueUrl(ISSUE + "?x=1"));
throws("validateIssueUrl rejects a fragment", () => validateIssueUrl(ISSUE + "#comment"));
throws("validateIssueUrl rejects http", () =>
  validateIssueUrl("http://github.com/gosof32/repo/issues/1"));
throws("validateIssueUrl rejects www host", () =>
  validateIssueUrl("https://www.github.com/gosof32/repo/issues/1"));
throws("validateIssueUrl rejects non-GitHub host", () =>
  validateIssueUrl("https://gitlab.com/gosof32/repo/issues/1"));
throws("validateIssueUrl rejects issue 0", () =>
  validateIssueUrl("https://github.com/gosof32/repo/issues/0"));
throws("validateIssueUrl rejects a .git repo", () =>
  validateIssueUrl("https://github.com/gosof32/repo.git/issues/1"));
throws("validateIssueUrl rejects double-hyphen owner", () =>
  validateIssueUrl("https://github.com/go--sof/repo/issues/1"));

// --- deadline days
check("validateDeadlineDays accepts 30", validateDeadlineDays("30") === 30);
check("validateDeadlineDays accepts bounds 1 and 365",
  validateDeadlineDays(1) === 1 && validateDeadlineDays(365) === 365);
throws("validateDeadlineDays rejects 0", () => validateDeadlineDays(0));
throws("validateDeadlineDays rejects 366", () => validateDeadlineDays(366));
throws("validateDeadlineDays rejects 1.5", () => validateDeadlineDays(1.5));

// --- GEN parsing / formatting
check("parseGenToWei('1') is 1e18", parseGenToWei("1") === 10n ** 18n);
check("parseGenToWei('0.5') is 5e17", parseGenToWei("0.5") === 5n * 10n ** 17n);
check("parseGenToWei('0.000001') is 1e12", parseGenToWei("0.000001") === 10n ** 12n);
throws("parseGenToWei rejects 0", () => parseGenToWei("0"));
throws("parseGenToWei rejects negative", () => parseGenToWei("-1"));
throws("parseGenToWei rejects exponent notation", () => parseGenToWei("1e3"));
throws("parseGenToWei rejects >18 decimals", () => parseGenToWei("0.0000000000000000001"));
throws("parseGenToWei rejects empty", () => parseGenToWei(""));
check("fmtGen(1e18) is '1 GEN'", fmtGen("1000000000000000000") === "1 GEN");
check("fmtGen(1.5e18) is '1.5 GEN'", fmtGen(1500000000000000000n) === "1.5 GEN");
check("fmtGen(0) is '0 GEN'", fmtGen(0) === "0 GEN");

// --- whole form
const goodForm = { hunter: HUNTER, issueUrl: ISSUE, deadlineDays: "30", escrowGen: "1" };
check(
  "validateCreateForm accepts the demo form",
  (() => {
    const c = validateCreateForm(goodForm);
    return c.hunter === HUNTER && c.issueUrl === ISSUE && c.deadlineDays === 30 && c.escrowWei === 10n ** 18n;
  })(),
);
throws("validateCreateForm rejects a bad hunter", () =>
  validateCreateForm({ ...goodForm, hunter: "0x123" }));
throws("validateCreateForm rejects a PR URL", () =>
  validateCreateForm({ ...goodForm, issueUrl: "https://github.com/gosof32/repo/pull/2" }));
throws("validateCreateForm rejects zero escrow", () =>
  validateCreateForm({ ...goodForm, escrowGen: "0" }));

// --- write return parsing
check("parseWriteReturn parses a bounty id", parseWriteReturn("2") === 2);
check("parseWriteReturn parses a dict", parseWriteReturn('{"outcome":"OPEN"}')?.outcome === "OPEN");
check("parseWriteReturn of empty is null", parseWriteReturn("") === null);

console.log(`\n${passed} passed, ${failed} failed`);
console.log(failed === 0 ? "TEST OK" : "TEST FAILED");
process.exit(failed === 0 ? 0 : 1);
