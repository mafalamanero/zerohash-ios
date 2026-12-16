import assert from "node:assert";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { loadWithdraw, rehome, SEL } from "./withdraw-shim.mjs";

const classifySendEntry = loadWithdraw().internals.classifySendEntry;

const WITHDRAW_SOURCE = readFileSync(
  new URL("../../../Sources/ZerohashSDK/Platforms/Coinbase/withdraw.js", import.meta.url),
  "utf8"
);

const entry = (overrides = {}) =>
  rehome(
    classifySendEntry({
      recipient: false,
      previousTransfer: false,
      deviceMismatch: false,
      riskOverview: false,
      policyRestriction: false,
      holdModal: false,
      ...overrides,
    }) ?? { entry: null }
  );

test("a mounted recipient step is entered directly", () => {
  assert.deepStrictEqual(entry({ recipient: true }), { entry: "deep-link" });
});

test("a recipient step outranks a blocker", () => {
  assert.deepStrictEqual(
    entry({
      recipient: true,
      previousTransfer: true,
      deviceMismatch: true,
      riskOverview: true,
      policyRestriction: true,
      holdModal: true
    }),
    { entry: "deep-link" }
  );
});

test("a prior transfer blocking the send is reported on landing", () => {
  assert.deepStrictEqual(entry({ previousTransfer: true }), { entry: "pending-transfer" });
});

test("a device mismatch and a risk overview for a pending send are reported on landing", () => {
  assert.deepStrictEqual(entry({ deviceMismatch: true }), { entry: "device-mismatch" });
  assert.deepStrictEqual(entry({ riskOverview: true }), { entry: "risk-overview" });
});

test("the risk overview counts only with its start challenge or cancel button", () => {
  const probe = (present) => rehome(loadWithdraw({ present }).internals.probeSendEntry());

  assert.strictEqual(probe([SEL.STEP_RISK_OVERVIEW, SEL.RISK_START_CHALLENGE]).riskOverview, true);
  assert.strictEqual(probe([SEL.STEP_RISK_OVERVIEW, SEL.RISK_CANCEL_TRANSFER]).riskOverview, true);
  assert.strictEqual(probe([SEL.STEP_RISK_OVERVIEW]).riskOverview, false);
  assert.strictEqual(probe([SEL.STEP_DEVICE_MISMATCH]).deviceMismatch, true);
});

test("a device mismatch and a risk overview stop the send at once as a pending transfer", async () => {
  for (const present of [
    [SEL.STEP_DEVICE_MISMATCH],
    [SEL.STEP_RISK_OVERVIEW, SEL.RISK_START_CHALLENGE],
    [SEL.STEP_RISK_OVERVIEW, SEL.RISK_CANCEL_TRANSFER],
  ]) {
    const { internals } = loadWithdraw({ present });

    await assert.rejects(internals.openSendModal([]), /^Error: withdraw\/pending-transfer:/, present.join(" + "));
  }
});

test("a policy restriction stops the send at once with the requirement that the preflight read", async () => {
  const { internals } = loadWithdraw({ present: [SEL.POLICY_RESTRICTION] });

  assert.deepStrictEqual(entry({ policyRestriction: true }), { entry: "policy-restriction" });
  await assert.rejects(
    internals.openSendModal(["COMPONENT_EXPERIENCE_TERMS_OF_SERVICE"]),
    /^Error: withdraw\/account-action-required: COMPONENT_EXPERIENCE_TERMS_OF_SERVICE$/
  );
  await assert.rejects(internals.openSendModal([]), /^Error: withdraw\/account-action-required: unknown$/);
});

test("start rejects a policy restriction as account_action_required for every preflight that is not IDV", async () => {
  const PARAMS = { address: "0xabc", asset: "ETH", network: "ethereum", amount: "max" };
  const gateAnswering = (authorization) => ({
    readAuthorization: async () => authorization,
    blockedReasonForAuthorization: async () => null
  });
  const preflights = {
    "another requirement": gateAnswering({ status: "other-requirement", nextSteps: null, componentIds: ["COMPONENT_EXPERIENCE_TERMS_OF_SERVICE"] }),
    clear: gateAnswering({ status: "clear", nextSteps: null, componentIds: [] }),
    "no gate": undefined
  };

  for (const [label, gate] of Object.entries(preflights)) {
    const { window } = loadWithdraw({ present: [SEL.POLICY_RESTRICTION] });
    window.__zhCoinbaseIdv = gate;

    assert.deepStrictEqual(
      rehome(await window.__zhWithdraw.start(PARAMS)),
      { state: "rejected", reason: "account_action_required" },
      label
    );
  }
});

test("a funds-on-hold modal is reported", () => {
  assert.deepStrictEqual(entry({ holdModal: true }), { entry: "funds-not-available" });
});

test("nothing recognised yet keeps the poll waiting", () => {
  assert.strictEqual(
    classifySendEntry({
      recipient: false,
      previousTransfer: false,
      deviceMismatch: false,
      riskOverview: false,
      policyRestriction: false,
      holdModal: false
    }),
    null
  );
});

test("no dashboard click-through remains in the asset", () => {
  for (const gone of [
    "findSendTrigger",
    "openSendModalStandard",
    "openSendModalAdvance",
    "QUICK_ACTION_SEND",
    "TRANSFER_DROPDOWN_BUTTON",
    "BOTTOM_DRAWER_BUTTON",
    "ICON_SEND_CRYPTO",
  ]) {
    assert.ok(!WITHDRAW_SOURCE.includes(gone), gone + " should be gone");
  }
});

test("failing to mount names the URL and the selector", () => {
  assert.ok(WITHDRAW_SOURCE.includes("withdraw/send-step-not-mounted"));
  assert.ok(WITHDRAW_SOURCE.includes('SEND_URL + " " + SEL.RECIPIENT_INPUT'));
});

test("the entry decision is exposed for the flow to use", () => {
  const { internals } = loadWithdraw();
  assert.strictEqual(typeof internals.classifySendEntry, "function");
  assert.strictEqual(typeof internals.probeSendEntry, "function");
});
