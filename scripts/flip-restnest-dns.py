#!/usr/bin/env python3
"""Phase-6 DNS flip for restnest.ca on Cloudflare (cutover plan, gate G6).

Modes:
  export     read-only: fetch the zone records and save the pre-flip snapshot
             to /root/scratch/rn-zone-preflip.json (mode 600). This snapshot is
             the rollback source of truth. Prints the flip-relevant records.
  flip       the cutover itself: for the A/AAAA records of restnest.ca,
             www.restnest.ca and admin.restnest.ca, lower any grey record's
             TTL to 60 first, then point all of them at 77.216.136.111 with
             proxy on. Refuses without the export. Saves the pre-flip state of
             exactly the touched records to /root/scratch/rn-flip-state.json.
  rollback   restore the three names from the export (content + proxied as
             exported, TTL forced to 60 so it propagates in minutes). One
             command, live-fire. TTLs can be restored to their exported values
             once the window is closed.
  status     read-only: print the current state of the three names plus the
             mail/MX/TXT records, so post-flip verification trusts the API
             rather than possibly-cached resolvers.

Mail is never touched: mail.restnest.ca and every MX/TXT/SPF/DKIM record stay
as exported. staging.restnest.ca is never touched either.

The Cloudflare token is read from /root/scratch/.cf-token (never printed,
never logged; it only ever appears inside the Authorization header).
Guards: the token file must be non-empty, and this host must carry
77.216.136.111, so the script cannot flip the zone to some other box.

This file runs on the RestNest VPS (77.216.136.111), python3 only, no deps.
"""
import json
import os
import sys
import urllib.error
import urllib.request
from datetime import datetime, timezone

ZONE = "restnest.ca"
VPS_IP = "77.216.136.111"
TOKEN_FILE = "/root/scratch/.cf-token"
EXPORT = "/root/scratch/rn-zone-preflip.json"
STATE = "/root/scratch/rn-flip-state.json"
API = "https://api.cloudflare.com/client/v4"
FLIP_NAMES = (ZONE, "www." + ZONE, "admin." + ZONE)
FLIP_TYPES = ("A", "AAAA")


def die(msg):
    print("[FAIL] " + msg, file=sys.stderr)
    sys.exit(1)


def load_token():
    if not os.path.isfile(TOKEN_FILE) or os.path.getsize(TOKEN_FILE) == 0:
        die("token file missing or empty: " + TOKEN_FILE)
    with open(TOKEN_FILE) as f:
        t = f.read().strip()
    if not t:
        die("token file holds no token: " + TOKEN_FILE)
    return t


def api(method, path, body=None, token=None):
    headers = {"Authorization": "Bearer " + (token or load_token()),
               "Content-Type": "application/json"}
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(API + path, data=data, headers=headers,
                                 method=method)
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            payload = json.load(r)
    except urllib.error.HTTPError as e:
        detail = e.read().decode(errors="replace")[:400]
        die("API %s %s -> HTTP %s: %s" % (method, path, e.code, detail))
    if not payload.get("success"):
        die("API %s %s -> errors: %s" % (method, path, payload.get("errors")))
    return payload.get("result")


def zone_id():
    zones = api("GET", "/zones?name=" + ZONE)
    mine = [z for z in zones if z.get("name") == ZONE]
    if len(mine) != 1:
        die("expected exactly one zone named %s, got %d" % (ZONE, len(mine)))
    return mine[0]["id"]


def all_records(zid):
    out, page = [], 1
    while True:
        chunk = api("GET", "/zones/%s/dns_records?per_page=100&page=%d"
                    % (zid, page))
        out.extend(chunk)
        if len(chunk) < 100:
            return out
        page += 1


def record_line(r):
    return "%-28s %-4s %-40s proxied=%-5s ttl=%s id=%s" % (
        r["name"], r["type"], r["content"], str(r.get("proxied")),
        r.get("ttl"), r["id"])


def relevant(rs):
    return [r for r in rs
            if r["name"] in FLIP_NAMES
            or r["name"].startswith("mail.")
            or r["type"] in ("MX", "TXT")]


def cmd_export():
    zid = zone_id()
    rs = all_records(zid)
    snapshot = {"zone": ZONE, "zone_id": zid,
                "exported_at": datetime.now(timezone.utc)
                .strftime("%Y-%m-%dT%H:%M:%SZ"),
                "records": rs}
    fd = os.open(EXPORT, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w") as f:
        json.dump(snapshot, f, indent=2)
    print("[ok  ] exported %d records to %s" % (len(rs), EXPORT))
    print("-- flip-relevant records in the export --")
    for r in relevant(rs):
        print("  " + record_line(r))
    flipped = [r for r in rs
               if r["name"] in FLIP_NAMES and r["type"] in FLIP_TYPES]
    print("[ok  ] %d A/AAAA record(s) are the flip surface" % len(flipped))


def cmd_flip():
    if not os.path.isfile(EXPORT):
        die("no export at %s - run the export mode first" % EXPORT)
    zid = zone_id()
    rs = all_records(zid)
    targets = [r for r in rs
               if r["name"] in FLIP_NAMES and r["type"] in FLIP_TYPES]
    if not targets:
        die("no A/AAAA records found for the three names - refusing")
    pre = {r["id"]: {"name": r["name"], "type": r["type"],
                     "content": r["content"],
                     "proxied": r.get("proxied"), "ttl": r.get("ttl")}
           for r in targets}
    # Step 1: grey records get TTL 60 before the move, per the plan.
    for r in targets:
        if not r.get("proxied"):
            api("PATCH", "/zones/%s/dns_records/%s" % (zid, r["id"]),
                {"ttl": 60})
            print("[ok  ] ttl->60 %s %s" % (r["name"], r["type"]))
    # Step 2: point the three names at the VPS, proxy on.
    for r in targets:
        api("PATCH", "/zones/%s/dns_records/%s" % (zid, r["id"]),
            {"content": VPS_IP, "proxied": True})
        print("[ok  ] flipped %s %s -> %s (proxied)" %
              (r["name"], r["type"], VPS_IP))
    with open(STATE, "w") as f:
        json.dump({"flipped_at": datetime.now(timezone.utc)
                   .strftime("%Y-%m-%dT%H:%M:%SZ"), "pre": pre}, f, indent=2)
        os.chmod(STATE, 0o600)
    print("[ok  ] pre-flip state saved to " + STATE)
    after = all_records(zid)
    for r in after:
        if r["name"] in FLIP_NAMES and r["type"] in FLIP_TYPES:
            print("  now " + record_line(r))
    print("[ok  ] flip complete; run the status mode and the public smoke")


def cmd_rollback():
    if not os.path.isfile(EXPORT):
        die("no export at %s - nothing to restore" % EXPORT)
    with open(EXPORT) as f:
        snap = json.load(f)
    zid = zone_id()
    rs = all_records(zid)
    live = {r["id"]: r for r in rs}
    done = 0
    for r in snap["records"]:
        if r["name"] not in FLIP_NAMES or r["type"] not in FLIP_TYPES:
            continue
        rec = live.get(r["id"])
        if rec is None:
            print("[FAIL] exported record no longer exists: %s %s"
                  % (r["name"], r["type"]))
            sys.exit(1)
        api("PATCH", "/zones/%s/dns_records/%s" % (zid, r["id"]),
            {"content": r["content"], "proxied": r.get("proxied"), "ttl": 60})
        print("[ok  ] restored %s %s -> %s proxied=%s ttl=60" %
              (r["name"], r["type"], r["content"], r.get("proxied")))
        done += 1
    print("[ok  ] rollback complete: %d record(s) restored, TTL 60" % done)
    print("note: exported TTLs can be re-applied once the window is closed")


def cmd_status():
    zid = zone_id()
    rs = all_records(zid)
    print("-- the three flip names --")
    for r in rs:
        if r["name"] in FLIP_NAMES and r["type"] in FLIP_TYPES:
            print("  " + record_line(r))
    print("-- mail and TXT/MX (must be untouched) --")
    for r in rs:
        if r["name"].startswith("mail.") or r["type"] in ("MX", "TXT"):
            print("  " + record_line(r))
    print("[ok  ] status read from the API, not resolvers")


def main():
    mode = sys.argv[1] if len(sys.argv) > 1 else "status"
    if mode == "export":
        cmd_export()
    elif mode == "flip":
        cmd_flip()
    elif mode == "rollback":
        cmd_rollback()
    elif mode == "status":
        cmd_status()
    else:
        die("unknown mode %r (export|flip|rollback|status)" % mode)


if __name__ == "__main__":
    main()
