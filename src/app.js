const names = [
    "Overview",
    "Requests",
    "Inventory",
    "Stock movements",
    "Reports",
    "Audit trail",
  ],
  paths = [
    "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
    "M8 4H5v18h14V4h-3M8 2h8v4H8zM9 11h6M9 16h6",
    "M2 7l10-5 10 5v10l-10 5-10-5zM2 7l10 5 10-5M12 12v10M7 5l10 5",
    "M3 7h18l-5-5M21 17H3l5 5",
    "M4 20V10h3v10zM11 20V4h3v16zM18 20v-7h3v7z",
    "M3 11a9 9 0 1 1 2 7M3 5v6h6M12 7v6l4 2",
    "M12 3L2 21h20zM12 10v4m0 3v1",
    "M4 12l5 5L20 6",
  ];
function icon(i) {
  return (
    '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round"><path d="' +
    paths[i] +
    '"/></svg>'
  );
}
brand.innerHTML = "<i class=primary>" + icon(2) + "</i> SupplyDesk";
const key = "supplydesk2",
  now = () => Date.now(),
  day = 86400000,
  date = (t) =>
    new Date(t).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    }),
  esc = (x) =>
    String(x)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;"),
  dept = [
    "Registrar",
    "College of Engineering",
    "Human Resources",
    "University Library",
    "Finance Office",
  ],
  code = (i) => "SUP-" + String(i + 1).padStart(3, "0");
function seed() {
  let items = [
      "Bond paper A4",
      "Ballpoint pen • black",
      "Manila folder",
      "Printer ink • black",
      "Staples No. 35",
      "Sticky notes",
      "Whiteboard marker",
      "Envelope • long",
      "Packing tape",
      "Binder clips",
      "Scissors",
      "Correction tape",
    ].map((n, i) => ({
      n,
      u: "ream box piece bottle box pad piece piece roll box pair piece".split(
        " ",
      )[i],
      q: [62, 8, 130, 0, 38, 50, 6, 95, 44, 32, 27, 55][i],
      min: 10,
    })),
    req = [],
    log = [];
  for (let j = 0; j < 60; j++) {
    let i = j % 12,
      t = now() - Math.floor(j / 2) * day,
      id = "REQ-" + (1060 - j),
      q = (j % 5) + 1,
      s =
        [
          "Pending",
          "Approved",
          "Released",
          "Pending",
          "Approved",
          "Rejected",
          "Pending",
          "Approved",
        ][j] || "Released";
    req.push({
      id,
      t,
      d: dept[j % 5],
      u: j % 5 ? "sample-user" : Math.floor(j / 5) % 2 ? "requester2" : "requester",
      s,
      a: [[i, q]],
      why: "Department office supplies",
      note: s === "Rejected" ? "Duplicate allocation" : "",
    });
    if (s === "Released")
      log.push({ t, i, q: -q, type: "Issue", ref: id, r: "Supply staff" });
    if (j % 4 === 0)
      log.push({
        t,
        i: 2,
        q: 5,
        type: "Receipt",
        ref: "Sample delivery",
        r: "Supply staff",
      });
  }
  items.forEach((x, i) =>
    log.push({
      i,
      t: now() - 30 * day,
      q: x.q - log.filter((l) => l.i === i).reduce((a, b) => a + b.q, 0),
      type: "Opening",
      ref: "Sample balance",
      r: "Supply staff",
    }),
  );
  return { items, req, log };
}
/* ---------- Accounts, access rules and business rules ---------- */
const ROLES = ["Supply staff", "Requester", "Supervisor"],
  accounts = [
    { username: "requester", role: "Requester", department: "Registrar" },
    { username: "requester2", role: "Requester", department: "Registrar" },
    { username: "supervisor", role: "Supervisor" },
    { username: "supply-staff", role: "Supply staff" },
  ],
  sessionKey = "supplydesk-user",
  historyTypes = ["Submitted", "Approved", "Rejected", "Released", "Issue"];
let me = null,
  flash = null;
const canStock = () => me && (me.role === "Supply staff" || me.role === "Supervisor");
function check(v, msg) {
  if (!v) throw Error(msg);
}
// A requester only sees requests submitted from their own account.
function visible(d, u) {
  return u.role === "Requester" ? d.req.filter((x) => x.u === u.username) : d.req;
}
function visibleLog(d, u) {
  if (u.role !== "Requester") return d.log;
  const ids = new Set(visible(d, u).map((x) => x.id));
  return d.log.filter((l) => ids.has(l.ref) && historyTypes.includes(l.type));
}
const label = (t) => (t === "Receipt" ? "Stock in" : t);
// Rules shared by the forms. Every function validates first,
// then changes the data, so a refused action never leaves a partial change.
const E = {
  log(d, u, type, ref, i, q) {
    d.log.unshift({ type, ref, i, q, t: now(), r: u.role, actor: u.username });
  },
  as(u, ...roles) {
    check(u, "Sign in required");
    check(roles.includes(u.role), "Permission denied for " + u.role + " accounts.");
  },
  why(text) {
    text = String(text ?? "").trim();
    check(text && text.length <= 160, "Enter a reason or reference (up to 160 characters).");
    return text;
  },
  item(d, i) {
    check(Number.isInteger(i) && d.items[i], "Unknown supply item");
    return d.items[i];
  },
  submit(d, u, lines, why) {
    E.as(u, "Requester");
    why = E.why(why);
    check(
      Array.isArray(lines) &&
        lines.length &&
        new Set(lines.map((v) => v[0])).size === lines.length &&
        lines.every(([i, q]) => d.items[i] && Number.isInteger(q) && q > 0 && q <= 99999),
      "Choose distinct items with positive quantities.",
    );
    const id = "REQ-" + (1001 + d.req.length);
    d.req.unshift({ a: lines, id, why, d: u.department, u: u.username, s: "Pending", t: now() });
    E.log(d, u, "Submitted", id);
    return id;
  },
  decide(d, u, id, kind, why) {
    E.as(u, "Supervisor");
    why = E.why(why);
    const r = d.req.find((x) => x.id === id);
    check(r && r.s === "Pending", "Only pending requests can be decided.");
    check(kind === "Approved" || kind === "Rejected", "Choose Approved or Rejected.");
    r.note = why;
    r.s = kind;
    E.log(d, u, kind, id);
  },
  // Approval alone never touches stock. Release does, automatically and all-or-nothing. A supervisor's Approve and release does both in one step.
  release(d, u, id, codes, confirmed) {
    E.as(u, "Supply staff", "Supervisor");
    const r = d.req.find((x) => x.id === id);
    check(r && r.s === "Approved", "Only approved requests can be released.");
    check(confirmed === true, "Confirm physical handover first.");
    check(Array.isArray(codes) && codes.length === r.a.length, "Enter a code for every item.");
    r.a.forEach(([i], k) =>
      check(
        String(codes[k]).trim().toUpperCase() === code(i),
        "Code mismatch for " + d.items[i].n,
      ),
    );
    r.a.forEach(([i, q]) =>
      check(
        d.items[i].q >= q,
        "Insufficient stock for " + d.items[i].n + ". No items released.",
      ),
    );
    r.a.forEach(([i, q]) => {
      d.items[i].q -= q;
      E.log(d, u, "Issue", id, i, -q);
    });
    r.s = "Released";
    E.log(d, u, "Released", id);
  },
  stockIn(d, u, i, q, ref) {
    E.as(u, "Supply staff", "Supervisor");
    const x = E.item(d, i);
    ref = E.why(ref);
    check(Number.isInteger(q) && q > 0 && q <= 99999, "Enter a positive whole quantity.");
    x.q += q;
    E.log(d, u, "Receipt", ref, i, q);
  },
  stockOut(d, u, i, q, ref) {
    E.as(u, "Supply staff", "Supervisor");
    const x = E.item(d, i);
    ref = E.why(ref);
    check(Number.isInteger(q) && q > 0 && q <= 99999, "Enter a positive whole quantity.");
    check(x.q >= q, "Insufficient stock. Only " + x.q + " " + x.u + " on hand.");
    x.q -= q;
    E.log(d, u, "Stock out", ref, i, -q);
  },
  adjust(d, u, i, q, ref) {
    E.as(u, "Supply staff", "Supervisor");
    const x = E.item(d, i);
    ref = E.why(ref);
    check(Number.isInteger(q) && q !== 0 && Math.abs(q) <= 99999, "Enter a non-zero whole quantity.");
    check(x.q + q >= 0, "Stock cannot fall below zero.");
    x.q += q;
    E.log(d, u, "Adjustment", ref, i, q);
  },
  setMin(d, u, i, q, ref) {
    E.as(u, "Supply staff", "Supervisor");
    const x = E.item(d, i);
    ref = E.why(ref);
    check(Number.isInteger(q) && q >= 0 && q <= 99999, "Enter a whole number, 0 or more.");
    E.log(d, u, "Minimum " + x.min + " → " + q, ref, i);
    x.min = q;
  },
};

/* ---------- Sign-in. Switching accounts requires signing out first ---------- */
const postgres = window.postgresMode;
let snapshot;
async function syncDatabase(command) {
  const response = await fetch(
    "/api/state",
    command
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(command),
        }
      : { cache: "no-store" },
  );
  const next = await response.json();
  if (response.status === 401) location.replace("/");
  if (!response.ok) throw Error(next.error);
  snapshot = next;
}
if (!postgres && !localStorage[key]) localStorage[key] = JSON.stringify(seed());
function showGate() {
  document.body.classList.add("locked");
  gate.innerHTML =
    '<div class="gateBox"><b>SupplyDesk</b><h1>Sign in</h1><p>Standalone demo with simulated accounts. Records stay in this browser. To use a different account, sign out first, then sign in again.</p>' +
    accounts
      .map(
        (a) =>
          "<button type=button class=acct onclick=\"signIn('" +
          a.username +
          "')\"><b>" +
          a.username +
          "</b><small>" +
          a.role +
          (a.department ? " · " + a.department : "") +
          "</small></button>",
      )
      .join("") +
    "</div>";
}
function signIn(name) {
  if (me) return; // already signed in: sign out first
  const a = accounts.find((x) => x.username === name);
  if (!a) return;
  sessionStorage.setItem(sessionKey, name);
  me = a;
  boot();
}
function signOut() {
  sessionStorage.removeItem(sessionKey);
  me = null;
  flash = null;
  showGate();
}
function boot() {
  document.body.classList.remove("locked");
  account.innerHTML =
    "<b>" +
    esc(me.username) +
    " · " +
    esc(me.role) +
    "</b>" +
    (postgres
      ? '<form method="post" action="/logout" style="margin:0"><button>Sign out</button></form>'
      : '<button type=button onclick="signOut()">Sign out</button>');
  go(0);
}

let db, page, R, requests, raw, rows;
const btn = (n, a, c = "link") =>
    '<button type=button class="' +
    c +
    '" onclick="' +
    a +
    '">' +
    n +
    "</button>",
  badge = (s, c = s) => '<span class="' + c + '">● &nbsp;' + s + "</span>",
  opts = (a) =>
    a
      .map((x) =>
        Array.isArray(x)
          ? '<option value="' + x[0] + '">' + x[1] + "</option>"
          : "<option>" + x + "</option>",
      )
      .join(""),
  low = (x) => x.q <= x.min;
function table(h, a) {
  return (
    "<table><tr><th>" +
    h.split("|").join("</th><th>") +
    "</th></tr>" +
    a.map((r) => "<tr><td>" + r.join("</td><td>") + "</td></tr>").join("") +
    "</table>" +
    (a.length ? "" : "<article>No matching records</article>")
  );
}
function go(p, filter = "All") {
  if (!me || (postgres && !snapshot)) return;
  raw = postgres ? JSON.stringify(snapshot.data) : localStorage[key];
  db = JSON.parse(raw);
  R = ROLES.indexOf(me.role);
  page = p;
  requests = visible(db, me);
  menu.innerHTML =
    "<small> &nbsp; WORKSPACE</small>" +
    names
      .slice(0, R === 1 ? 3 : 6)
      .map((n, i) => btn(icon(i) + n, "go(" + i + ")", i === p ? "active" : ""))
      .join("");
  crumb.innerHTML = "Workspace &nbsp; / &nbsp; <b>" + names[p] + "</b>";
  screenArea.innerHTML =
    '<div class="row wrap"><div><h1>' +
    names[p] +
    "</h1><p>" +
    [
      date(now()) +
        " &nbsp;·&nbsp; " +
        (R === 1 ? esc(me.department) : "University Supply Office"),
      R === 1
        ? "Only requests submitted from your account are shown."
        : "Track department requests from submission to release.",
      canStock()
        ? "Look up supplies by name. Scan a QR label to stock that item in or out."
        : "Look up supplies by name or scan a code into the search field.",
      "Every stock in, stock out and release. Approved requests deduct stock automatically when released.",
      "What to reorder and when, based on supplies actually released (SES α = 0.3).",
      "Recorded actions. Sample history includes stock postings.",
    ][p] +
    "</p></div>" +
    (canStock() && [0, 2, 3].includes(p)
      ? btn("＋ Stock in", "stock(0,'in')", "primary") +
        btn("－ Stock out", "stock(0,'out')", "primary")
      : R === 1 && p < 2
        ? btn("＋ New request", "newReq()", "primary")
        : p === 4
          ? btn("Export CSV", "downloadReport()", "primary")
          : "") +
    "</div>";
  if (flash && now() - flash.t < 8000 && flash.page === p)
    screenArea.innerHTML +=
      '<address><article role=status style="color:#087c64">✔ &nbsp;' +
      esc(flash.text) +
      "</article></address>";
  if (!p) return overview();
  screenArea.innerHTML +=
    '<div id=filters><input type=search id=query placeholder="Search ' +
    names[p].toLowerCase() +
    '" oninput="list()"> <select aria-label="Filter" id=pick onchange="list()">' +
    opts([
      "All",
      ...[
        [],
        ["Pending", "Approved", "Released", "Rejected"],
        ["Needs attention", "In stock"],
        [["Receipt", "Stock in"], "Stock out", "Issue", "Adjustment", "Opening"],
        [],
        [],
      ][p],
    ]) +
    "</select> " +
    (p === 2
      ? btn("Scan QR", "scanItem()", "primary") +
        " " +
        btn("QR labels", "window.openQrLabels()", "")
      : "") +
    "</div><address id=result></address>";
  pick.value = filter;
  pick.hidden = p > 3;
  list();
}
function requestTable(a) {
  return table(
    "Request ID|Department|" +
      (R === 1 ? "" : "Requested by|") +
      "Supplies|Submitted|Status|",
    a.map((x) => [
      btn(x.id, "detail(" + db.req.indexOf(x) + ")"),
      x.d,
      ...(R === 1 ? [] : [esc(x.u || "Sample data")]),
      db.items[x.a[0][0]].n + (x.a.length > 1 ? " +" + (x.a.length - 1) : ""),
      date(x.t),
      badge(x.s),
      btn("View →", "detail(" + db.req.indexOf(x) + ")"),
    ]),
  );
}
function overview() {
  let alerts = db.items.filter(low),
    count = (s) => requests.filter((x) => x.s === s).length;
  screenArea.innerHTML +=
    "<div class=grid>" +
    ["Supply items", "Pending approval", "Ready for release", "Stock alerts"]
      .map((n, i) =>
        btn(
          "<div class=row>" +
            n +
            "<i class=" +
            ["blue", "purple", "green", "orange"][i] +
            ">" +
            icon([2, 1, 7, 6][i]) +
            "</i></div><b>" +
            [
              db.items.length,
              count("Pending"),
              count("Approved"),
              alerts.length,
            ][i] +
            "</b>",
          [
            "go(2)",
            "go(1,'Pending')",
            "go(1,'Approved')",
            "go(2,'Needs attention')",
          ][i],
          "card",
        ),
      )
      .join("") +
    '</div><div class="grid split"><address><article><h2>' +
    (R === 1 ? "Your request activity" : "Stock activity") +
    "</h2><small>Last 7 days</small></article>" +
    chart() +
    "</address><address><article><h2>Stock alerts</h2>" +
    btn("View all →", "go(2,'Needs attention')") +
    "</article>" +
    (alerts
      .sort((a, b) => a.q - b.q)
      .slice(0, 3)
      .map(
        (x) =>
          '<article style="border-top:1px solid #eee"><div><b>' +
          x.n +
          "</b><small>" +
          code(db.items.indexOf(x)) +
          " · Minimum " +
          x.min +
          "</small></div>" +
          badge(x.q ? x.q + " left" : "Out of stock", x.q ? "orange" : "red") +
          "</article>",
      )
      .join("") || "<article>All items above minimum</article>") +
    "</address></div><address><article><h2>" +
    (R === 1 ? "Your recent requests" : "Recent requests") +
    "</h2>" +
    btn("View all →", "go(1)") +
    "</article>" +
    requestTable(requests.slice(0, 5)) +
    "</address>";
}
function chart() {
  let logs = visibleLog(db, me),
    days = Array.from({ length: 7 }, (_, i) => date(now() - (6 - i) * day)),
    a = days.map((d) =>
      [["Receipt"], ["Issue", "Stock out"]].map(
        (ks) => logs.filter((x) => date(x.t) === d && ks.includes(x.type)).length,
      ),
    ),
    m = Math.max(2, ...a.flat());
  return (
    '<div style="padding:0 20px;color:#66748a;font-size:12px">Movements &nbsp; <b style="color:#3265de">● Stock in</b> &nbsp; <b style="color:#098573">● Issues &amp; stock out</b><div style="display:flex;margin:24px 0 38px;height:144px;background:repeating-linear-gradient(#e8edf4 0 1px,transparent 1px 48px);border-bottom:1px solid #ddd">' +
    a
      .map(
        (v, i) =>
          '<div style="flex:1;text-align:center"><div style="height:100%;display:flex;align-items:end;justify-content:center;gap:4px">' +
          v
            .map(
              (q, j) =>
                '<div style="width:24%;max-width:22px;border-radius:4px 4px 0 0;background:' +
                (j ? "#16ad99" : "#386ce5") +
                ";height:" +
                (100 * q) / m +
                '%"><div style="transform:translateY(-17px)">' +
                (q || "") +
                "</div></div>",
            )
            .join("") +
          "</div><small>" +
          days[i].split(",")[0] +
          "</small></div>",
      )
      .join("") +
    "</div></div>"
  );
}

/* ---------- Reports: forecast in plain language ---------- */
const head =
    "Code|Item|Balance|Minimum|4 weeks ago|3 weeks ago|2 weeks ago|Last week|Forecast next week|Weeks of stock left|Suggested order|What to do|SES MAE|Naive MAE|More accurate",
  ACTION = 11,
  legend =
    '<div class=legend><b>How to read this report.</b> Only supplies actually released to requesters count as demand. Requests that were not released are ignored.<ul>' +
    "<li><b>Forecast next week</b>: units we expect to be released next week. It weighs recent weeks more heavily (Simple Exponential Smoothing, α = 0.3). It is advice, not an automatic order.</li>" +
    "<li><b>Weeks of stock left</b>: balance ÷ forecast. Under 1 week means you may run out before the next delivery.</li>" +
    "<li><b>Suggested order</b>: 4 weeks of forecast demand + minimum stock − balance. Zero means no order is needed.</li>" +
    "<li><b>SES MAE</b>: how far off the forecast was, on average, in units per week, when tested on the last 3 weeks. Lower is better. Example: 2.00 means the forecast is usually off by about 2 units.</li>" +
    "<li><b>Naive MAE</b>: the same error if we simply guessed “next week = last week”. If SES MAE is lower, the forecast beats that simple guess, so trust the forecast. If it is higher, use last week’s usage as your guide.</li>" +
    "<li><b>More accurate</b> compares the two errors. “Not enough history” means fewer than 2 weeks had releases, so the forecast is only a rough guide.</li></ul></div>";
function report(x, i) {
  let w = [0, 0, 0, 0],
    t = new Date();
  t.setHours(0, 0, 0, 0);
  t.setDate(t.getDate() - ((t.getDay() + 6) % 7));
  for (let l of db.log) {
    let j = 4 + Math.floor((l.t - t) / (7 * day));
    if (l.i === i && l.type === "Issue" && j >= 0 && j < 4) w[j] -= l.q;
  }
  let a = w[0],
    e = 0,
    b = 0;
  for (let j = 1; j < 4; j++) {
    e += Math.abs(w[j] - a);
    b += Math.abs(w[j] - w[j - 1]);
    a = 0.3 * w[j] + 0.7 * a;
  }
  const ses = e / 3,
    naive = b / 3,
    weeks = a > 0 ? x.q / a : null,
    active = w.filter((v) => v > 0).length;
  let act, cls;
  if (!x.q) {
    act = "Order now: out of stock";
    cls = "red";
  } else if (!active) {
    act = low(x) ? "Low stock: restock to minimum" : "No recent use: no action";
    cls = low(x) ? "orange" : "green";
  } else if (weeks < 1) {
    act = "Order now: runs out within a week";
    cls = "red";
  } else if (weeks < 2) {
    act = "Order soon: under 2 weeks left";
    cls = "orange";
  } else if (low(x)) {
    act = "Order soon: at or below minimum";
    cls = "orange";
  } else {
    act = "Stock is enough";
    cls = "green";
  }
  const r = [
    code(i),
    x.n,
    x.q + " " + x.u,
    x.min,
    ...w,
    a.toFixed(1),
    weeks === null ? "No demand" : weeks.toFixed(1),
    Math.max(0, Math.ceil(a * 4 + x.min - x.q)),
    act,
    ses.toFixed(2),
    naive.toFixed(2),
    active < 2
      ? "Not enough history"
      : ses < naive
        ? "Forecast (SES)"
        : ses > naive
          ? "Last week’s use"
          : "Same",
  ];
  r.cls = cls;
  return r;
}
function downloadReport() {
  const q = (v) => '"' + String(v).replaceAll('"', '""') + '"';
  let a = document.createElement("a");
  a.href =
    "data:text/csv;charset=utf-8," +
    encodeURIComponent(
      "\ufeff" +
        [head.split("|"), ...rows].map((r) => r.map(q).join(",")).join("\r\n"),
    );
  a.download = "stock-report.csv";
  a.click();
}
function list() {
  let match = (r) =>
      r.join(" ").toLowerCase().includes(query.value.trim().toLowerCase()),
    ok = (v) => pick.value === "All" || pick.value === v;
  if (page === 1)
    result.innerHTML = requestTable(
      requests.filter(
        (x) =>
          ok(x.s) &&
          match([
            x.id,
            x.d,
            x.u || "",
            ...x.a.map(([i]) => db.items[i].n + " " + code(i)),
          ]),
      ),
    );
  if (page === 2)
    result.innerHTML = table(
      "Code|Item|Unit|Balance|Minimum|Status|",
      db.items.flatMap((x, i) =>
        match([code(i), x.n]) && ok(low(x) ? "Needs attention" : "In stock")
          ? [
              [
                code(i),
                x.n,
                x.u,
                x.q,
                x.min,
                badge(
                  !x.q ? "Out of stock" : low(x) ? "Low stock" : "In stock",
                  !x.q ? "red" : low(x) ? "orange" : "green",
                ),
                canStock()
                  ? btn("Stock in", "stock(" + i + ",'in')") +
                    btn("Stock out", "stock(" + i + ",'out')") +
                    btn("Manage", "stock(" + i + ",'manage')")
                  : "",
              ],
            ]
          : [],
      ),
    );
  if (page === 4) {
    rows = db.items.map(report).filter(match);
    result.innerHTML =
      legend +
      table(
        head,
        rows.map((r) =>
          r.map((v, k) => (k === ACTION ? badge(v, r.cls) : v)),
        ),
      );
  }
  if (page === 3 || page === 5)
    result.innerHTML = table(
      "Date & time|Role|Action|Item|Change|Reference / reason",
      db.log
        .filter((l) => page === 5 || (l.q != null && ok(l.type)))
        .map((l) => [
          new Date(l.t).toLocaleString(),
          esc(l.r) + (l.actor ? "<small>" + esc(l.actor) + "</small>" : ""),
          label(l.type),
          db.items[l.i]?.n || "—",
          l.q > 0 ? "+" + l.q : (l.q ?? "—"),
          esc(l.ref),
        ])
        .filter(match),
    );
}
function openForm(title, body, buttonLabel, action) {
  f.innerHTML =
    "<div class=row><h2>" +
    title +
    "</h2>" +
    btn("Close", "modal.close()") +
    "</div><hr>" +
    body +
    "<p id=err role=alert></p>" +
    (buttonLabel ? "<button class=primary>" + buttonLabel + "</button>" : "");
  let version = raw;
  const revision = snapshot?.revision;
  f.onsubmit = (e) => {
    e.preventDefault();
    let commit = async () => {
      if (!modal.open || !action) return;
      try {
        if (!postgres && localStorage[key] !== version)
          throw Error("Records changed. Close and reopen this form.");
        db = JSON.parse(version);
        const out = action();
        if (!out) return;
        const { flash: text, commands, ...command } = out;
        if (postgres) {
          f.inert = true;
          modal.oncancel = (event) => event.preventDefault();
          try {
            let rev = revision;
            for (const c of commands || [command]) {
              await syncDatabase({
                ...c,
                revision: rev,
                username: snapshot.user.username,
              });
              rev = snapshot.revision;
            }
          } finally {
            f.inert = false;
            modal.oncancel = null;
          }
        } else localStorage[key] = JSON.stringify(db);
        if (text) flash = { text, page, t: now() };
        modal.close();
        go(page);
      } catch (e) {
        err.textContent = e.message;
      }
    };
    !postgres && navigator.locks
      ? navigator.locks.request(key, commit)
      : commit();
  };
  modal.showModal();
}
modal.onclose = () => go(page);
window.onstorage = () => {
  if (!modal.open) go(page);
};
const reason =
    '<label>Reason or reference<input id=reasonField required maxlength=160 pattern=".*\\S.*"></label>',
  catalog = () =>
    db.items
      .map(
        (x, i) =>
          '<option value="' +
          i +
          '">' +
          code(i) +
          " · " +
          x.n +
          " (" +
          x.u +
          ")</option>",
      )
      .join("");
function stockPreview() {
  const x = db.items[+item.value],
    q = Number(amount.value),
    op = operation.value;
  if (!x || amount.value === "" || !Number.isInteger(q))
    return (preview.textContent = "");
  const n = op === "Stock out" ? x.q - q : x.q + q;
  preview.textContent =
    op === "Change minimum"
      ? "Alert threshold " + x.min + " → " + q
      : "Balance " + x.q + " → " + n + " " + x.u + (n < 0 ? " (not allowed)" : "");
}
function syncCode() {
  const v = itemCode.value.trim().toUpperCase(),
    k = db.items.findIndex((_, i) => code(i) === v);
  if (k >= 0) {
    item.value = k;
    stockPreview();
  }
}
// mode "scan" opens the same window with the scanned item fixed (locked).
function stock(i = 0, mode = "manage") {
  const locked = mode === "scan",
    ops = {
      in: ["Receipt"],
      out: ["Stock out"],
      manage: ["Adjustment", "Change minimum"],
      scan: [["Receipt", "Stock in"], "Stock out"],
    }[mode],
    title = { in: "Stock in", out: "Stock out", manage: "Manage stock", scan: "Scanned item" }[mode],
    qty = { in: "Quantity received", out: "Quantity taken out", manage: "Quantity", scan: "Quantity" }[mode],
    why = {
      in: "Delivery or reference (e.g. delivery receipt no.)",
      out: "Reason (e.g. damaged, expired, internal use)",
      manage: "Reason or reference",
      scan: "Reference or reason (e.g. delivery receipt no., damaged)",
    }[mode];
  openForm(
    title,
    (locked
      ? "<label>Supply (from scan)<input disabled value=\"" +
        esc(code(i) + " · " + db.items[i].n + " (" + db.items[i].u + ")") +
        '"></label><input id=item type=hidden value="' +
        i +
        '">'
      : "<label>Supply<select id=item onchange=\"itemCode.value=code(+item.value);stockPreview()\">" +
        catalog() +
        "</select></label><label>Item code<input id=itemCode placeholder=\"SUP-001\" maxlength=20 autocomplete=off oninput=syncCode()></label>") +
      (ops.length > 1
        ? "<label>" +
          (locked ? "Stock in or stock out" : "Action") +
          "<select id=operation onchange=stockPreview()>" +
          opts(ops) +
          "</select></label>"
        : '<input id=operation type=hidden value="' + ops[0] + '">') +
      "<label>" +
      qty +
      "<input id=amount type=number required oninput=stockPreview() min=" +
      (mode === "manage" ? -99999 : 1) +
      " max=99999></label><p id=preview></p>" +
      (mode === "manage"
        ? "<p>Use a signed change for adjustments. For a minimum, enter the new alert threshold.</p>"
        : mode === "out"
          ? "<p>Stock out is for items leaving the office without a request (damage, expiry, internal use). Approved requests are released from the Requests page, where the supervisor can approve and release in one step.</p>"
          : "") +
      reason.replace("Reason or reference", why),
    "Save " + (locked ? "stock change" : title.toLowerCase()),
    () => {
      let j = +item.value,
        x = db.items[j],
        q = +amount.value,
        ref = reasonField.value,
        op = operation.value,
        text = (op === "Receipt" ? "Stock in" : op) + ": " + x.n + " balance " + x.q + " → ";
      if (!locked) {
        const typed = itemCode.value.trim().toUpperCase();
        check(!typed || typed === code(j), "Item code " + typed + " does not match " + code(j) + " · " + x.n + ".");
      }
      if (op === "Receipt") E.stockIn(db, me, j, q, ref);
      else if (op === "Stock out") E.stockOut(db, me, j, q, ref);
      else if (op === "Adjustment") E.adjust(db, me, j, q, ref);
      else E.setMin(db, me, j, q, ref);
      return {
        kind: op,
        i: j,
        q,
        reason: ref.trim(),
        flash:
          op === "Change minimum"
            ? "Minimum updated for " + x.n + "."
            : text + x.q + " " + x.u + ".",
      };
    },
  );
  item.value = i;
  if (!locked) itemCode.value = code(i);
  stockPreview();
}
function line() {
  lines.insertAdjacentHTML(
    "beforeend",
    "<div class=row><select aria-label=Supply>" +
      catalog() +
      '</select><input aria-label=Quantity style="width:90px" type=number required min=1 max=99999 value=1>' +
      btn("Remove", "this.parentNode.remove()") +
      "</div>",
  );
}
function newReq() {
  openForm(
    "New request · " + esc(me.department),
    "<div id=lines></div>" + btn("＋ Add item", "line()") + reason,
    "Submit request",
    () => {
      let a = Array.from(lines.children, (l) => [
          +l.children[0].value,
          +l.children[1].value,
        ]),
        why = reasonField.value;
      E.submit(db, me, a, why);
      return { kind: "Submitted", lines: a, reason: why.trim() };
    },
  );
  line();
}
function detail(j) {
  let x = db.req[j],
    review = R === 2 && x.s === "Pending",
    issue = canStock() && x.s === "Approved",
    open = x.s === "Pending" || x.s === "Approved";
  const handover = () =>
    "<p>Scan or type each item’s code to confirm it is the right item. Stock is deducted automatically when you confirm the release.</p>" +
    x.a
      .map(
        ([i]) =>
          "<label>" +
          db.items[i].n +
          '<input placeholder="Scan or type ' +
          code(i) +
          '" id="scan' +
          i +
          '"></label>' +
          btn("Scan QR · " + code(i), "scanItem(" + i + ")", ""),
      )
      .join("") +
    '<label><input style="display:inline;width:auto" type=checkbox> I confirm physical handover of all quantities.</label>';
  openForm(
    x.id + " &nbsp; " + badge(x.s),
    "<b>" +
      esc(x.d) +
      "</b>" +
      (R === 1 ? "" : "<small>Requested by " + esc(x.u || "Sample data") + "</small>") +
      "<p>" +
      esc(x.why) +
      "</p><address>" +
      table(
        "Supply|Requested|On hand|" + (open ? "After release" : "Issued"),
        x.a.map(([i, q]) => [
          db.items[i].n +
            "<small>" +
            code(i) +
            " · " +
            db.items[i].u +
            "</small>",
          q,
          db.items[i].q,
          open
            ? db.items[i].q >= q
              ? db.items[i].q - q
              : badge("Short by " + (q - db.items[i].q), "red")
            : x.s === "Released"
              ? q
              : 0,
        ]),
      ) +
      "</address><p>" +
      esc(x.note || "") +
      "</p>" +
      db.log
        .filter((l) => l.ref === x.id && l.type !== "Issue")
        .map(
          (l) =>
            "<small>" +
            l.type +
            " · " +
            l.r +
            " · " +
            new Date(l.t).toLocaleString() +
            "</small>",
        )
        .join("") +
      (review
        ? "<label>Decision<select id=decision onchange=\"releaseBlock.hidden=this.value==='Rejected'\">" +
          opts([["Approved", "Approve and release"], ["Rejected", "Reject"]]) +
          "</select></label><div id=releaseBlock>" +
          handover() +
          "</div>" +
          reason
        : issue
          ? handover()
          : ""),
    review ? "Confirm decision" : issue ? "Confirm release" : "",
    () => {
      let y = db.req[j];
      if (review) {
        const why = reasonField.value.trim();
        if (decision.value === "Rejected") {
          E.decide(db, me, y.id, "Rejected", why);
          return {
            kind: "Rejected",
            id: y.id,
            reason: why,
            flash: y.id + " rejected. Stock is not changed.",
          };
        }
        const codes = y.a.map(([i]) =>
            document.getElementById("scan" + i).value.trim().toUpperCase(),
          ),
          box = f.querySelector("input[type=checkbox]"),
          moves = y.a.map(
            ([i, q]) =>
              db.items[i].n + " " + db.items[i].q + " → " + (db.items[i].q - q),
          );
        // Both steps run on the local copy first, so nothing is sent if either fails.
        E.decide(db, me, y.id, "Approved", why);
        E.release(db, me, y.id, codes, !!box?.checked);
        return {
          commands: [
            { kind: "Approved", id: y.id, reason: why },
            { kind: "Released", id: y.id, confirmed: true, codes },
          ],
          flash:
            y.id + " approved and released. Stock deducted: " + moves.join("; ") + ".",
        };
      }
      if (!issue) return;
      const codes = y.a.map(([i]) =>
          document.getElementById("scan" + i).value.trim().toUpperCase(),
        ),
        box = f.querySelector("input[type=checkbox]"),
        moves = y.a.map(
          ([i, q]) =>
            db.items[i].n + " " + db.items[i].q + " → " + (db.items[i].q - q),
        );
      E.release(db, me, y.id, codes, !!box?.checked);
      return {
        kind: "Released",
        id: y.id,
        confirmed: true,
        codes,
        flash:
          y.id + " released. Stock deducted automatically: " + moves.join("; ") + ".",
      };
    },
  );
}

/* ---------- Start ---------- */
if (postgres) {
  document.querySelector("footer small").textContent =
    "Sample data · Local PostgreSQL";
  crumb.insertAdjacentHTML(
    "afterend",
    '<button onclick="location.reload()">PostgreSQL · Refresh</button>',
  );
  window.addEventListener("pageshow", (e) => {
    if (e.persisted) location.reload();
  });
  syncDatabase()
    .then(() => {
      me = snapshot.user;
      boot();
    })
    .catch(() => {
      screenArea.textContent =
        "Cannot load PostgreSQL records. Check the local server and refresh.";
    });
} else {
  me =
    accounts.find((a) => a.username === sessionStorage.getItem(sessionKey)) ||
    null;
  me ? boot() : showGate();
}
