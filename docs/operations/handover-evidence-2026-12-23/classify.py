import csv, subprocess, sys, collections

REPO = "/Users/hudsonargollo/Desktop/PROJECTS/RESTNEST/.scratch/rn-remove-pages"
TIP = "4c0db83cc364e22259d5434cd9b196a1839858df"

rows = []
with open("/Users/hudsonargollo/Desktop/PROJECTS/RESTNEST/.scratch/rn-handover/box-paths.tsv") as fh:
    for line in fh:
        line = line.rstrip("\n")
        if not line:
            continue
        parts = line.split("\t")
        if len(parts) != 3:
            sys.exit("bad row: %r" % line)
        rows.append(parts)

print("rows=%d" % len(rows))

# cross-check the two artefacts agree on every blob sha
hashes = {}
with open("/Users/hudsonargollo/Desktop/PROJECTS/RESTNEST/.scratch/rn-handover/box-blob-hashes.txt") as fh:
    for line in fh:
        line = line.rstrip("\n")
        if not line:
            continue
        st, sha, path = line.split(" ", 2)
        hashes[path] = sha

mismatch = [p for st, sha, p in rows if hashes.get(p) != sha]
print("tsv-vs-hashfile mismatches=%d %r" % (len(mismatch), mismatch[:5]))

def tip_blob(path):
    r = subprocess.run(
        ["git", "-C", REPO, "rev-parse", "--verify", "--quiet", "%s:%s" % (TIP, path)],
        capture_output=True, text=True,
    )
    out = r.stdout.strip()
    return out if out else None

buckets = collections.OrderedDict()
for st, sha, path in rows:
    tip = tip_blob(path)
    if tip is None:
        key = "absent_from_their_tip"
    elif tip == sha:
        key = "identical"
    else:
        key = "differs"
    buckets.setdefault(key, []).append((st, path))

for k, v in buckets.items():
    print("%s = %d" % (k, len(v)))
    for st, path in sorted(v, key=lambda x: x[1]):
        print("   %-14s %s" % (st, path))

print("total=%d" % sum(len(v) for v in buckets.values()))