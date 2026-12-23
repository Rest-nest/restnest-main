#!/usr/bin/env bash
# Control for the Cloudflare-edge SYN-loss measurement: the same TCP handshake, interleaved
# across destinations that do and do not terminate at Cloudflare. Every slow connect in
# every run so far has been 1.00-1.09 s, which is one lost SYN recovered by the kernel's
# 1 s initial retransmit -- not congestion, not a slow server. What is still unknown is
# whether the loss belongs to a destination or to a moment: the first sequential version
# produced rates that rose monotonically through the run, which is what a burst looks like
# when each destination only gets measured during its own block.
#
# Usage: N=100 GAP=0.1 bash /root/scratch/rn-tcp-control.sh
set -uo pipefail
N="${N:-40}"
GAP="${GAP:-0.15}"

python3 - "$N" "$GAP" <<'PY'
# -*- coding: utf-8 -*-
import socket
import sys
import time

n = int(sys.argv[1])
gap = float(sys.argv[2])

# "self" connects to this box's own listener: the same kernel TCP stack, no wire.
def local_ipv4():
    """The box's own address, so 'self' exercises the real listener and not just loopback.
    Falls back to 127.0.0.1 if the hostname does not resolve -- a control that cannot run
    is worse than a weaker one."""
    try:
        return socket.gethostbyname(socket.gethostname())
    except OSError:
        return "127.0.0.1"


# (label, host, port). A target with no host or no port is reported as skipped rather than
# measured: the first version passed port None for the default gateway and printed
# "40/40 failed", which reads like a finding and was a bug in the script.
targets = [
    ("self", local_ipv4(), 443),
    ("google-dns", "8.8.8.8", 53),
    ("quad9-dns", "9.9.9.9", 53),
    ("cf-dns", "1.1.1.1", 53),
    ("cf-edge-a", "104.21.81.117", 443),
    ("cf-edge-b", "172.67.159.208", 443),
    ("github-443", "github.com", 443),
]

resolved = []
for label, host, port in targets:
    if not host or not port:
        print("%-12s skipped (no address or port)" % label)
        continue
    try:
        ip = host if host.replace(".", "").isdigit() else socket.gethostbyname(host)
    except OSError as exc:
        print("%-12s skipped (%s)" % (label, exc))
        continue
    resolved.append((label, ip, port, [], 0))

# Interleave, not sequential. The first version measured each destination for its whole
# block, so a loss episode lasting thirty seconds landed entirely on whichever targets ran
# late and looked like a per-destination property: the >=0.5s counts rose monotonically
# through the run (0, 0, 2, 7, 6, 11, 10). Round-robin gives every destination the same
# window, so a burst equalises the rates and a real path difference does not.
for _ in range(n):
    for label, ip, port, times, fails in resolved:
        t0 = time.monotonic()
        try:
            s = socket.create_connection((ip, port), timeout=3)
            s.close()
            times.append((time.monotonic() - t0, t0))
        except OSError:
            fails += 1
            times.append((None, t0))
        time.sleep(gap)

print()
for label, ip, port, times, fails in resolved:
    ok = sorted(t for t, _ in times if t is not None)
    if not ok:
        print("%-12s %-16s no successful connects (%d/%d failed)" % (label, ip, fails, len(times)))
        continue
    slow = [(t, at) for t, at in times if t is not None and t >= 0.5]
    span = max(at for _, at in times) - min(at for _, at in times)
    print("%-12s %-16s n=%d failed=%d p50=%.3f p95=%.3f max=%.3f >=0.5s=%d (%.1f%%) span=%.0fs"
          % (label, ip, len(times), fails, ok[len(ok) // 2],
             ok[max(0, int(len(ok) * 0.95) - 1)], ok[-1], len(slow),
             100.0 * len(slow) / len(ok), span))
    if slow:
        print("               slow at: %s"
              % ", ".join("%.3f (t+%.0fs)" % (t, at - min(a for _, a in times))
                          for t, at in sorted(slow, key=lambda x: x[1])))
PY
echo "control rc=$?"