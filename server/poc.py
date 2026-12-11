"""SupplyDesk POC. Run with python server/poc.py while local PostgreSQL is running."""

import json
import subprocess
import sys
import unittest
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
from uuid import uuid4

import psycopg
import auth
from app import ROOT, app, initialize

BASE = "http://127.0.0.1:8080"
POST = dict(base_url=BASE, headers={"Origin": BASE})


def configure(schema):
    app.config["DB"] = dict(
        host="127.0.0.1",
        port=55432,
        dbname="postgres",
        user="desk",
        password=(ROOT.parent / "supplydesk-data/password").read_text(),
        options="-csearch_path=" + schema,
        connect_timeout=5,
    )


def login(name, password):
    client = app.test_client()
    response = client.post(
        "/login", data=dict(username=name, password=password), **POST
    )
    if response.status_code != 303:
        raise RuntimeError("Test sign-in failed")
    return client


def read(client):
    response = client.get("/api/state", base_url=BASE)
    if response.status_code != 200:
        raise RuntimeError("Cannot read test records")
    return response.json


def status(data, ref):
    return next(r["s"] for r in data["req"] if r["id"] == ref)


def history(data, ref):
    return [l for l in reversed(data["log"]) if l["ref"] == ref]


class Scenarios(unittest.TestCase):
    def setUp(self):
        self.schema = "poc_" + uuid4().hex
        configure(self.schema)
        admin = psycopg.connect(**app.config["DB"], autocommit=True)
        self.addCleanup(admin.close)
        admin.execute("CREATE SCHEMA " + self.schema)
        self.addCleanup(admin.execute, "DROP SCHEMA " + self.schema + " CASCADE")
        initialize()
        self.passwords = {}
        self.clients = {}
        for name, role in [
            ("requester", "Requester"),
            ("requester2", "Requester"),
            ("reviewer", "Supervisor"),
            ("staff", "Supply staff"),
            ("manager", "Management"),
        ]:
            password = self.passwords[name] = uuid4().hex
            with admin.transaction():
                auth.provision(
                    admin,
                    name,
                    password,
                    role,
                    "Registrar" if name.startswith("requester") else None,
                )
            self.clients[name] = login(name, password)

    def snapshot(self):
        return read(self.clients["manager"])

    def send(self, name, kind, expected=200, **args):
        response = self.clients[name].post(
            "/api/state",
            **POST,
            json=dict(
                username=name, kind=kind, revision=self.snapshot()["revision"], **args
            )
        )
        self.assertEqual(response.status_code, expected, response.json.get("error"))
        return response.json

    def approve(self, lines):
        new = self.send("requester", "Submitted", lines=lines, reason="POC supplies")[
            "data"
        ]["req"][0]
        self.assertEqual(
            (new["s"], new["a"], new["d"], new["u"]),
            ("Pending", lines, "Registrar", "requester"),
        )
        self.send("reviewer", "Approved", id=new["id"], reason="Reviewed")
        return new["id"]

    def release(self, ref, codes=("SUP-001",), expected=200, confirmed=True):
        return self.send(
            "staff",
            "Released",
            expected,
            id=ref,
            codes=list(codes),
            confirmed=confirmed,
        )

    def test_01_approval(self):
        before = self.snapshot()["data"]
        ref = self.approve([[0, 3]])
        after = self.snapshot()["data"]
        self.assertEqual(status(after, ref), "Approved")
        self.assertEqual(after["items"], before["items"])
        self.assertEqual(
            [e["type"] for e in history(after, ref)], ["Submitted", "Approved"]
        )

    def test_02_permissions(self):
        self.assertEqual(
            app.test_client().get("/api/state", base_url=BASE).status_code, 401
        )
        self.send(
            "requester",
            "Approved",
            403,
            id="REQ-1060",
            reason="Test",
            role="Supervisor",
        )
        self.send("manager", "Receipt", 403, i=0, q=1, reason="Test")
        # Two requesters in the same department must not see each other's requests.
        own = self.send("requester", "Submitted", lines=[[0, 1]], reason="Mine")
        mine = own["data"]["req"][0]["id"]
        other = self.send("requester2", "Submitted", lines=[[1, 1]], reason="Theirs")
        theirs = other["data"]["req"][0]["id"]
        before = self.snapshot()
        self.assertTrue(len(before["data"]["req"]) > 2)
        for name, ref, foreign in (
            ("requester", mine, theirs),
            ("requester2", theirs, mine),
        ):
            scoped = read(self.clients[name])["data"]
            self.assertEqual([r["id"] for r in scoped["req"]], [ref])
            self.assertTrue(all(e["ref"] == ref for e in scoped["log"]))
            self.assertNotIn(foreign, json.dumps(scoped))
        self.assertEqual(before, self.snapshot())

    def test_02b_sign_out_before_switching(self):
        # While signed in, a second sign-in cannot swap the account.
        self.clients["requester"].post(
            "/login",
            data=dict(username="manager", password=self.passwords["manager"]),
            **POST,
        )
        user = read(self.clients["requester"])["user"]
        self.assertEqual(user["username"], "requester")
        self.clients["requester"].post("/logout", **POST)
        self.assertEqual(
            self.clients["requester"].get("/api/state", base_url=BASE).status_code, 401
        )
        again = login("manager", self.passwords["manager"])
        self.assertEqual(read(again)["user"]["username"], "manager")

    def test_03_item_verification(self):
        ref = self.approve([[0, 1]])
        before = self.snapshot()
        self.release(ref, ["SUP-002"], 400)
        self.release(ref, expected=400, confirmed=False)
        self.assertEqual(before, self.snapshot())
        self.release(ref)
        self.assertEqual(status(self.snapshot()["data"], ref), "Released")
        subprocess.run(
            [sys.executable, ROOT / "tests/qr_browser.py"], check=True, timeout=60
        )

    def test_04_shortage(self):
        ref = self.approve([[0, 3], [1, 2]])
        self.send("staff", "Adjustment", i=1, q=-7, reason="Count correction")
        before = self.snapshot()
        self.assertEqual(status(before["data"], ref), "Approved")
        self.assertEqual(before["data"]["items"][1]["q"], 1)
        error = self.release(ref, ["SUP-001", "SUP-002"], 400)
        self.assertEqual(error["error"], "Insufficient stock")
        self.assertEqual(before, self.snapshot())

    def test_05_concurrent_release(self):
        ref = self.approve([[0, 3], [1, 2]])
        clients = [self.clients["staff"], login("staff", self.passwords["staff"])]
        codes = ["SUP-001", "SUP-002"]
        gate = Barrier(2)

        def attempt(client):
            revision = read(client)["revision"]
            gate.wait(timeout=10)
            return client.post(
                "/api/state",
                **POST,
                json=dict(
                    username="staff",
                    revision=revision,
                    id=ref,
                    kind="Released",
                    codes=codes,
                    confirmed=True,
                )
            ).status_code

        with ThreadPoolExecutor(2) as pool:
            self.assertEqual(sorted(pool.map(attempt, clients)), [200, 409])
        after = self.snapshot()
        self.release(ref, codes, 400)
        self.assertEqual(self.snapshot(), after)
        data = after["data"]
        self.assertEqual(status(data, ref), "Released")
        self.assertEqual([x["q"] for x in data["items"][:2]], [59, 6])
        events = history(data, ref)
        self.assertEqual(
            [e["type"] for e in events],
            ["Submitted", "Approved", "Issue", "Issue", "Released"],
        )
        self.assertEqual(
            [(e["i"], e["q"]) for e in events if e["type"] == "Issue"],
            [(0, -3), (1, -2)],
        )

    def test_06_competing_requests(self):
        self.send("staff", "Adjustment", i=0, q=-57, reason="Set test balance to five")
        first, second = self.approve([[0, 4]]), self.approve([[0, 4]])
        self.assertEqual(self.snapshot()["data"]["items"][0]["q"], 5)
        self.release(first)
        after = self.snapshot()
        self.assertEqual(after["data"]["items"][0]["q"], 1)
        self.assertEqual(status(after["data"], first), "Released")
        self.assertEqual(status(after["data"], second), "Approved")
        self.assertEqual(
            self.release(second, expected=400)["error"], "Insufficient stock"
        )
        self.assertEqual(after, self.snapshot())

    def test_08_stock_in_and_out(self):
        start = self.snapshot()["data"]["items"][0]["q"]
        self.send("staff", "Receipt", i=0, q=10, reason="Delivery DR-1")
        self.send("staff", "Stock out", i=0, q=4, reason="Damaged")
        data = self.snapshot()["data"]
        self.assertEqual(data["items"][0]["q"], start + 6)
        self.assertEqual([e["q"] for e in data["log"][:2]], [-4, 10])
        self.assertEqual(data["log"][0]["type"], "Stock out")
        self.send("staff", "Stock out", 400, i=0, q=start + 7, reason="Too many")
        self.send("staff", "Stock out", 400, i=0, q=0, reason="Zero")
        self.send("manager", "Stock out", 403, i=0, q=1, reason="No")
        self.send("requester", "Stock out", 403, i=0, q=1, reason="No")
        self.assertEqual(self.snapshot()["data"]["items"][0]["q"], start + 6)

    def test_07_persistence(self):
        ref = self.approve([[0, 3]])
        self.release(ref)
        # Start a fresh API process against the same isolated schema.
        script = """import json,sys,poc
schema,password=json.load(sys.stdin)
poc.configure(schema)
poc.initialize()
print(json.dumps(poc.read(poc.login('manager',password))))"""
        saved = json.loads(
            subprocess.check_output(
                [sys.executable, "-c", script],
                cwd=ROOT / "server",
                input=json.dumps([self.schema, self.passwords["manager"]]).encode(),
                timeout=30,
            )
        )
        self.assertEqual(saved, self.snapshot())
        data = saved["data"]
        self.assertEqual(status(data, ref), "Released")
        self.assertEqual(data["items"][0]["q"], 59)
        events = history(data, ref)
        self.assertEqual(
            [(e["type"], e["actor"]) for e in events],
            [
                ("Submitted", "requester"),
                ("Approved", "reviewer"),
                ("Issue", "staff"),
                ("Released", "staff"),
            ],
        )
        self.assertEqual(events[2]["q"], -3)
        self.assertTrue(all(e["t"] > 0 for e in events))


if __name__ == "__main__":
    unittest.main(verbosity=2)
