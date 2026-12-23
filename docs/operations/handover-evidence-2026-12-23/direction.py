import subprocess, collections

REPO = "/Users/hudsonargollo/Desktop/PROJECTS/RESTNEST/.scratch/rn-remove-pages"
BASE = "1f09ce78149d4df2c9137134c1142bd48ca55978"   # box production HEAD (detached)
TIP = "4c0db83cc364e22259d5434cd9b196a1839858df"    # RestNestHQ/restnest main

rows = []
for line in open("/Users/hudsonargollo/Desktop/PROJECTS/RESTNEST/.scratch/rn-handover/box-paths.tsv"):
    line = line.rstrip("\n")
    if line:
        st, sha, path = line.split("\t")
        rows.append((st, sha, path))


def blob(rev, path):
    r = subprocess.run(
        ["git", "-C", REPO, "rev-parse", "--verify", "--quiet", "%s:%s" % (rev, path)],
        capture_output=True, text=True,
    )
    return r.stdout.strip() or None


buckets = collections.OrderedDict()
for st, sha, path in rows:
    b = blob(BASE, path)
    t = blob(TIP, path)
    if b is None and t is None:
        key = "new_in_nothing"
    elif b is None:
        key = "box_only_added"
    elif sha == b and t == b:
        key = "same_everywhere"
    elif sha == b:
        key = "box_at_base_their_side_moved"
    elif sha == t:
        key = "box_matches_their_tip"
    elif b == t:
        key = "box_edited_base_and_tip_agree"
    else:
        key = "box_edited_and_their_side_moved"
    buckets.setdefault(key, []).append((st, path, sha))

for k in sorted(buckets, key=lambda k: -len(buckets[k])):
    v = buckets[k]
    print("%-34s %d" % (k, len(v)))
    for st, path, sha in sorted(v, key=lambda x: x[1]):
        print("      %-14s %s" % (st, path))
    print()

print("total=%d" % sum(len(v) for v in buckets.values()))