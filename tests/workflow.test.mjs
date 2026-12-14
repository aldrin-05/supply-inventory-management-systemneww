import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
const js = readFileSync(new URL("../src/app.js", import.meta.url), "utf8");
function demo() {
  const store = () => {
    const m = {};
    return {
      getItem: (k) => m[k] ?? null,
      setItem: (k, v) => (m[k] = String(v)),
      removeItem: (k) => delete m[k],
    };
  };
  const ui = {
    window: {},
    navigator: {},
    localStorage: {},
    sessionStorage: store(),
    document: {
      getElementById: (id) => ui[id],
      body: { classList: { add() {}, remove() {} } },
    },
  };
  for (const id of "brand account gate menu crumb screenArea modal f pick result query reasonField err decision releaseBlock item itemCode operation amount preview scan0 scan3".split(
    " ",
  ))
    ui[id] = { value: "", selectedIndex: 0, textContent: "" };
  ui.f.querySelector = () => ({ checked: true });
  ui.modal.showModal = () => (ui.modal.open = true);
  ui.modal.close = () => (ui.modal.open = false);
  runInNewContext(js, ui);
  ui.submit = () => ui.f.onsubmit({ preventDefault() {} });
  ui.state = () => JSON.parse(ui.localStorage.supplydesk2);
  return ui;
}
test("nobody is signed in until they pick an account, and switching needs sign-out", () => {
  const u = demo();
  assert.match(u.gate.innerHTML, /requester2/);
  u.signIn("supervisor");
  assert.match(u.account.innerHTML, /supervisor · Supervisor/);
  u.signIn("supply-staff"); // ignored while signed in
  assert.match(u.account.innerHTML, /supervisor · Supervisor/);
  u.signOut();
  assert.equal(u.sessionStorage.getItem("supplydesk-user"), null);
  u.signIn("supply-staff");
  assert.match(u.account.innerHTML, /supply-staff · Supply staff/);
});
test("approve and release is one step, wrong codes change nothing, and stock drops once", () => {
  const u = demo();
  u.signIn("supervisor");
  u.go(1);
  u.detail(0);
  u.reasonField.value = "Reviewed";
  u.decision.value = "Approved";
  u.scan0.value = "SUP-002";
  u.submit();
  assert.match(u.err.textContent, /mismatch/);
  assert.equal(u.state().req[0].s, "Pending");
  assert.equal(u.state().items[0].q, 62);
  u.scan0.value = "SUP-001";
  u.submit();
  assert.match(u.screenArea.innerHTML, /approved and released\. Stock deducted: Bond paper A4 62 → 61/);
  assert.equal(u.state().req[0].s, "Released");
  assert.equal(u.state().items[0].q, 61);
  assert.equal(u.state().log.filter((l) => l.type === "Issue" && l.ref === "REQ-1060").length, 1);
});
test("rejecting leaves stock alone and supply staff cannot approve", () => {
  const u = demo();
  u.signIn("supervisor");
  u.go(1);
  u.detail(0);
  u.reasonField.value = "Duplicate";
  u.decision.value = "Rejected";
  u.submit();
  assert.equal(u.state().req[0].s, "Rejected");
  assert.equal(u.state().items[0].q, 62);
  u.signOut();
  u.signIn("supply-staff");
  u.go(1);
  u.detail(3);
  assert.doesNotMatch(u.f.innerHTML, /Decision/);
});
test("a shortage on the second line leaves all saved records unchanged", () => {
  const u = demo();
  u.signIn("supply-staff");
  const data = u.state();
  data.req[0].s = "Approved";
  data.req[0].a = [
    [0, 1],
    [3, 1],
  ];
  u.localStorage.supplydesk2 = JSON.stringify(data);
  u.go(1);
  u.detail(0);
  u.scan0.value = "SUP-001";
  u.scan3.value = "SUP-004";
  u.submit();
  assert.match(u.err.textContent, /Insufficient/);
  assert.deepEqual(u.state(), data);
});
test("a requester sees only requests from their own account", () => {
  const u = demo();
  u.signIn("requester");
  u.go(1);
  assert.match(u.result.innerHTML, /REQ-1060/); // owned by requester
  assert.doesNotMatch(u.result.innerHTML, /REQ-1055/); // owned by requester2, same department
  assert.doesNotMatch(u.result.innerHTML, /REQ-1059/); // another department
  u.signOut();
  u.signIn("requester2");
  u.go(1);
  assert.match(u.result.innerHTML, /REQ-1055/);
  assert.doesNotMatch(u.result.innerHTML, /REQ-1060/);
});
test("stock in and stock out change the balance and are logged", () => {
  const u = demo();
  u.signIn("supply-staff");
  u.stock(0, "in");
  u.item.value = "0";
  u.operation.value = "Receipt";
  u.amount.value = "10";
  u.reasonField.value = "Delivery DR-1";
  u.submit();
  assert.equal(u.state().items[0].q, 72);
  u.stock(0, "out");
  u.item.value = "0";
  u.operation.value = "Stock out";
  u.amount.value = "5";
  u.reasonField.value = "Damaged";
  u.submit();
  assert.equal(u.state().items[0].q, 67);
  assert.equal(u.state().log[0].type, "Stock out");
  assert.equal(u.state().log[0].q, -5);
  u.stock(3, "out"); // Printer ink is out of stock
  u.item.value = "3";
  u.operation.value = "Stock out";
  u.amount.value = "1";
  u.reasonField.value = "Test";
  u.submit();
  assert.match(u.err.textContent, /Insufficient/);
  assert.equal(u.state().items[3].q, 0);
});
test("the report explains the forecast and the errors", () => {
  const u = demo();
  u.signIn("supervisor");
  u.go(4);
  assert.match(u.result.innerHTML, /SES MAE/);
  assert.match(u.result.innerHTML, /Naive MAE/);
  assert.match(u.result.innerHTML, /What to do/);
  assert.match(u.result.innerHTML, /Lower is better/);
});
test("typing an item code picks the item and a wrong code is refused", () => {
  const u = demo();
  u.signIn("supervisor");
  u.stock(0, "in");
  u.itemCode.value = "SUP-002";
  u.syncCode();
  assert.equal(u.item.value, 1);
  u.operation.value = "Receipt";
  u.amount.value = "4";
  u.reasonField.value = "Delivery DR-2";
  u.submit();
  assert.equal(u.state().items[1].q, 12);
  u.stock(0, "in");
  u.item.value = "0";
  u.itemCode.value = "SUP-005";
  u.operation.value = "Receipt";
  u.amount.value = "1";
  u.reasonField.value = "x";
  u.submit();
  assert.match(u.err.textContent, /does not match/);
});
test("a scanned item opens a locked stock window for stock in or out", () => {
  const u = demo();
  u.signIn("supply-staff");
  u.stock(2, "scan");
  assert.doesNotMatch(u.f.innerHTML, /<select id="?item/);
  assert.match(u.f.innerHTML, /SUP-003/);
  assert.match(u.f.innerHTML, /Stock in<\/option>/);
  u.operation.value = "Stock out";
  u.amount.value = "10";
  u.reasonField.value = "Damaged";
  u.submit();
  assert.equal(u.state().items[2].q, 120);
});
