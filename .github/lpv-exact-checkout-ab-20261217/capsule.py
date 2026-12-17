#!/usr/bin/env python3
"""Lowpoly Vault no-deploy checkout trial, locked to actual push M and PR #221.

Commands: python3 capsule.py {probe,full,exact} /fresh/result [--case push|pr]
          python3 capsule.py compare /result/full /result/exact
          python3 capsule.py selftest
An isolated Actions job can supply --prechecked-repo and --checkout-observation.
Run arms separately in fresh filesystem/cache contexts; retain evidence, not build bytes,
between arms if the runner is disk-constrained. No production workflow or deploy tool is used.
Python >=3.11, Git 2.56.1, Node 22.23.4 and npm lockfile. Default disk guard is deliberately conservative.
"""
import argparse
import datetime as dt
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import stat
import subprocess
import sys
import time

ORIGIN = "https://github.com/s010s/lowpoly-vault.git"
BEFORE = "6e7eb3d5da306478f6ae97ee3562b8dc81354009"
PUSH = "bc2642936f70273cf4c66d6a6e66a58c582c4c03"
PR = "f29893466764506af0d0d90659c34b3a0216e573"
BASES = dict(size="dfa8877b3a74959ce514c4c1dea93351d1a4f952",
             material="5255c1c99fe9c87864155ae6654fc91ec8e7cf5f",
             delivery="44a9d6a0c56920658369b374a0aa4b458e7845f0")
TREE = "061e29ab3f734378edc9c70df3acefc51ee79c5c"
N_TRACKED = 49552
BRANCH = "refs/remotes/origin/main"
REF_PREFIX = "refs/lpv-bench/"
MANIFEST = "assets/manifest.json"
RESOURCES = "site/public/gallery/resources.json"

def need(ok, why):
    if not ok:
        raise RuntimeError(why)

def json_out(path, row):
    path.write_text(json.dumps(row, ensure_ascii=True, sort_keys=True, indent=2) + "\n", encoding="utf-8")

def read_json(path):
    return json.loads(path.read_bytes())

def sha(path):
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()

def diff_base(kind, payload, current):
    """Never turn a missing push/PR comparison into ci-code-tests' conservative fallback."""
    if kind == "push":
        need(payload.get("after") == current, "Push event has different after SHA")
        base = payload.get("before")
    elif kind == "pr":
        pr = payload.get("pull_request") or {}
        need(payload.get("number") == 221 and pr.get("number") == 221, "Unexpected PR")
        need(pr.get("merge_commit_sha") == current, "Wrong checked PR merge SHA (not its branch head)")
        base = (pr.get("base") or {}).get("sha")
    else:
        raise RuntimeError("Unknown event type")
    need(isinstance(base, str) and re.fullmatch(r"[0-9a-f]{40}", base) and int(base, 16) and base != current,
         "Fail closed: event missing exact nonzero base")
    return base

def make_case(kind):
    if kind == "push":
        head = PUSH
        event = dict(before=BEFORE, after=head, ref="refs/heads/main")
    else:
        head = PR
        event = dict(number=221, pull_request=dict(
            number=221, base=dict(sha=BEFORE, ref="main"),
            head=dict(sha="6937192c9452e3f49845581093c2799f87048589", ref="feat/catalog-quality-20261215"),
            merge_commit_sha=head))
    return head, event, dict(current=head, base=diff_base(kind, event, head), **BASES)

def canonical_candidate(data, head):
    need(data.get("status") == "PASS" and data.get("source_commit") == head, "Wrong candidate / failed delivery")
    need(data.get("evidence") == "LOCAL_BUILT_DIST" and data.get("baseline_commit") == BASES["delivery"],
         "Delivery did not use the real built fixture and exact legacy baseline")
    need(data.get("total_catalog_ids") == data.get("selected_count") == data.get("passed") == len(data["models"]) == 1000
         and data.get("failed") == 0 and all(x["status"] == "PASS" for x in data["models"]), "Incomplete delivery report")
    for key in ("started_at", "finished_at"):
        dt.datetime.fromisoformat(data.pop(key))
    return data

def trees_hash(path, cache):
    """Hash every regular file. Reuse verified same inode only for Cloudflare hardlinks."""
    need(path.is_dir() and not path.is_symlink(), f"Missing output tree: {path}")
    out = {}
    for d, dirs, files in os.walk(path):
        for sub in dirs:
            need(not (Path(d) / sub).is_symlink(), f"Symlink output directory: {sub!r}")
        for sub in files:
            p = Path(d) / sub
            s = p.lstat()
            need(stat.S_ISREG(s.st_mode), f"Nonregular output file: {p!s}")
            key = (s.st_dev, s.st_ino, s.st_size, s.st_mtime_ns)
            if key not in cache:
                cache[key] = sha(p)
            out[p.relative_to(path).as_posix()] = [s.st_size, s.st_mode & 0o777, cache[key]]
    need(out, f"No produced files in {path.name}")
    return out

class Trial:
    def __init__(self, where, mode, kind, min_gib, prechecked=None, checkout_observation=None):
        self.where = Path(where).absolute()
        self.mode, self.kind = mode, kind
        self.head, self.event, self.pins = make_case(kind)
        need(self.where.parent.is_dir() and not self.where.exists() and not self.where.is_symlink(),
             "Use a nonexistent leaf directory with an existing parent; do not point at a real workspace")
        self.free = shutil.disk_usage(self.where.parent).free
        need(self.free >= min_gib * 2**30, f"Disk guard: {self.free / 2**30:.2f} GiB free, policy requires {min_gib} GiB")
        self.where.mkdir(mode=0o700)
        self.action_observation = None
        if prechecked:
            self.repo = Path(prechecked).resolve()
            need(mode in ("full", "exact") and self.repo.name == "lpv-ab-source" and
                 self.repo != self.where and (self.repo / ".git").is_dir() and not (self.repo / ".git").is_symlink(),
                 "Supply only the isolated complete Actions checkout named lpv-ab-source")
            need(checkout_observation and Path(checkout_observation).is_file(), "Missing action checkout timing")
            self.action_observation = read_json(Path(checkout_observation))
        else:
            need(checkout_observation is None, "Checkout observation without prechecked checkout")
            self.repo = self.where / "repo"
            self.repo.mkdir()
        self.env = {"PATH": os.environ["PATH"], "HOME": str(self.where / "isolated-home"),
                    "GIT_CONFIG_GLOBAL": "/dev/null", "GIT_CONFIG_NOSYSTEM": "1",
                    "GIT_TERMINAL_PROMPT": "0", "GIT_NO_REPLACE_OBJECTS": "1",
                    "NPM_CONFIG_CACHE": str(self.where / "isolated-npm-cache"),
                    "NPM_CONFIG_REGISTRY": "https://registry.npmjs.org/",
                    "NPM_CONFIG_AUDIT": "false", "NPM_CONFIG_FUND": "false",
                    "LANG": "C.UTF-8", "LC_ALL": "C.UTF-8", "TZ": "UTC", "CI": "true",
                    "SITE_BASE": "/lowpoly-vault/", "SITE_ORIGIN": "https://leon-made-this.work",
                    "GITHUB_SHA": self.head, "GITHUB_EVENT_NAME": "pull_request" if kind == "pr" else "push",
                    "GITHUB_EVENT_PATH": str(self.where / "event.json")}
        for key in ("HTTPS_PROXY", "HTTP_PROXY", "NO_PROXY", "https_proxy", "http_proxy", "no_proxy",
                    "SSL_CERT_FILE", "SSL_CERT_DIR", "CURL_CA_BUNDLE", "NODE_EXTRA_CA_CERTS"):
            if key in os.environ:
                self.env[key] = os.environ[key]
        (self.where / "isolated-home").mkdir()
        json_out(Path(self.env["GITHUB_EVENT_PATH"]), self.event)
        self.timings = {}

    def run(self, args, *, offline=True, log=None, ok=(0,), timeout=None):
        env = self.env.copy()
        if offline:
            env.update(GIT_NO_LAZY_FETCH="1", GIT_ALLOW_PROTOCOL="")
        started = time.monotonic()
        if log:
            with (self.where / log).open("ab") as f:
                p = subprocess.run(args, cwd=self.repo, env=env, stdout=f, stderr=subprocess.STDOUT, timeout=timeout)
            self.timings[log] = self.timings.get(log, 0) + (time.monotonic() - started)
        else:
            p = subprocess.run(args, cwd=self.repo, env=env, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=timeout)
        if p.returncode not in ok:
            detail = ("see " + log) if log else p.stderr.decode("utf-8", "replace")[-1600:]
            raise RuntimeError(f"Exit {p.returncode} for {args[:4]!r}: {detail}")
        return p

    def git(self, *args, **kw):
        return self.run(["git", "-c", "protocol.version=2", *args], **kw)

    def run_capture(self, *args):
        return self.run(list(args)).stdout.decode("utf-8").strip()

    def commit(self, sha1):
        r = self.git("rev-parse", "--verify", sha1 + "^{commit}", ok=(0, 128))
        need(r.returncode == 0 and r.stdout.decode().strip() == sha1, "Fail closed: exact commit unavailable " + sha1)

    def read_inputs(self):
        for commit in self.pins.values():
            self.commit(commit)
        for sha1 in list(BASES.values()) + [self.head]:
            data = json.loads(self.git("show", sha1 + ":" + MANIFEST).stdout)
            need(isinstance(data.get("assets"), list) and data["assets"], "Missing or empty exact manifest: " + sha1)
        r = json.loads(self.git("show", self.head + ":" + RESOURCES).stdout)
        need(r.get("posters") and r.get("files"), "Missing current exact resources")
        return self.git("diff", "--name-only", self.pins["base"], "HEAD").stdout.decode("utf-8").strip().splitlines()

    def setup(self):
        self.git("init", "-q")
        self.git("config", "core.hooksPath", "/dev/null")
        self.git("config", "gc.auto", "0")
        self.git("remote", "add", "origin", ORIGIN)
        self.git("config", "remote.origin.pushurl", "file:///dev/null")

    def verify_ref(self, name, sha1):
        need(self.git("rev-parse", "--verify", REF_PREFIX + name).stdout.decode().strip() == sha1,
             "Fail closed: fetched ref is a different SHA: " + name)
        self.commit(sha1)

    def partial(self, pins):
        self.git("config", "remote.origin.promisor", "true")
        self.git("config", "remote.origin.partialclonefilter", "blob:none")
        args = ["fetch", "--atomic", "--depth=1", "--no-tags", "--no-recurse-submodules", "--filter=blob:none", "origin"]
        refs = [f"+{sha1}:{REF_PREFIX}{name}" for name, sha1 in pins.items()]
        self.git(*args, *refs, offline=False, log="metadata-fetch.log", timeout=120)
        log = (self.where / "metadata-fetch.log").read_text(errors="replace")
        need("filtering not recognized" not in log.lower() and "filtering not supported" not in log.lower(),
             "Fetch server did not honor a blobless metadata transfer")
        need(any((self.repo / ".git/objects/pack").glob("*.promisor")), "No promised metadata pack")
        for name, sha1 in pins.items():
            self.verify_ref(name, sha1)

    def fetch(self):
        if self.mode == "probe":
            self.partial(self.pins)
            need(self.git("rev-parse", REF_PREFIX+"current^{tree}").stdout.decode().strip() == TREE, "Wrong current tree")
            paths = self.git("ls-tree", "-r", "-z", REF_PREFIX+"current").stdout.count(b"\0")
            need(paths == N_TRACKED, f"Unexpected tracked count {paths}")
            paths_changed = self.git("diff", "--name-only", self.pins["base"], self.head).stdout.decode().strip().splitlines()
            json_out(self.where / "probe.json", dict(pins=self.pins, paths=paths, changed=paths_changed,
                     metadata_seconds=self.timings["metadata-fetch.log"], object_stat=self.object_stats(),
                     qualification="Metadata / diffs only, not full checkout or build"))
            return
        if self.action_observation is not None:
            actual_shallow = self.git("rev-parse", "--is-shallow-repository").stdout.strip()
            need(actual_shallow == (b"true" if self.mode == "exact" else b"false"), "Wrong Actions checkout depth for arm")
            need(self.git("rev-parse", "HEAD").stdout.decode().strip() == self.head, "Actions checked out wrong SHA")
            need(self.git("status", "--porcelain=v1").stdout == b"", "Actions checkout was not pristine")
            self.git("config", "core.hooksPath", "/dev/null")
            self.git("config", "gc.auto", "0")
            self.git("config", "remote.origin.pushurl", "file:///dev/null")
            # Do not consume inherited auth headers or change the first acquisition mode.
            need(self.git("config", "--local", "--get-regexp", r"\.extraheader$", ok=(0, 1)).returncode == 1,
                 "Credential persisted by initial checkout")
            if self.mode == "exact":
                self.partial({k: v for k, v in self.pins.items() if k != "current"})
        elif self.mode == "full":
            specs = ["+refs/heads/*:refs/remotes/origin/*", "+refs/tags/*:refs/tags/*"]
            if self.kind == "pr":
                specs.append(f"+{self.head}:refs/remotes/pull/221/merge")
            self.git("fetch", "--prune", "--no-recurse-submodules", "origin", *specs,
                     offline=False, log="snapshot-fetch.log", timeout=2700)
            # v4 fetches additional exact target if the branch tip has moved. Do not use a new SHA.
            expect_ref = "refs/remotes/pull/221/merge" if self.kind == "pr" else BRANCH
            got = self.git("rev-parse", "--verify", expect_ref, ok=(0, 128)).stdout.decode().strip()
            if got != self.head:
                self.git("fetch", "--no-tags", "--no-recurse-submodules", "origin",
                         f"+{self.head}:{REF_PREFIX}current", offline=False, log="snapshot-fetch.log", timeout=900)
                self.verify_ref("current", self.head)
        else:
            # HEAD is intentionally UNFILTERED and fetched FIRST in a pristine repo.
            # Fetching an unfiltered ref after promising that commit may otherwise be a no-op.
            args = ["fetch", "--atomic", "--depth=1", "--no-tags", "--no-recurse-submodules", "origin"]
            try:
                self.git(*args, f"+{self.head}:{REF_PREFIX}current", offline=False, log="snapshot-fetch.log", timeout=1800)
            except RuntimeError:
                if self.kind != "pr":
                    raise
                self.git(*args, f"+refs/pull/221/merge:{REF_PREFIX}current", offline=False,
                         log="snapshot-fetch.log", timeout=1800)
            self.verify_ref("current", self.head)
            # PR/push diff base and the three independent legacy trees only, no branch/tag sweep.
            self.partial({k: v for k, v in self.pins.items() if k != "current"})
        self.commit(self.head)
        if self.action_observation is None:
            self.git("checkout", "-f", "--detach", self.head, log="checkout.log", timeout=900)
        if self.mode == "exact":
            # Materialize the three manifests and any historical blobs that the UNMODIFIED
            # Git diffs require (including inexact rename detection). Count this acquisition.
            for sha1 in BASES.values():
                self.git("show", sha1 + ":" + MANIFEST, offline=False, log="legacy-inputs.log", timeout=180)
            self.git("diff", "--name-only", self.pins["base"], "HEAD",
                     offline=False, log="legacy-inputs.log", timeout=300)
            for label in ("size", "material"):
                self.git("diff", "--name-only", "-z", BASES[label], "--",
                         offline=False, log="legacy-inputs.log", timeout=300)
        need(self.git("rev-parse", "HEAD^{tree}").stdout.decode().strip() == TREE, "Changed current tree")
        need(self.git("rev-parse", "HEAD").stdout.decode().strip() == self.head, "Wrong checked-out commit")
        tree = self.git("ls-tree", "-r", "-z", "HEAD").stdout.split(b"\0")[:-1]
        entries = self.git("ls-files", "-v", "-z").stdout.split(b"\0")[:-1]
        need(len(tree) == len(entries) == N_TRACKED and all(e.startswith(b"H ") for e in entries),
             "Sparse/index flags or wrong path count")
        need({e[2:] for e in entries} == {t.split(b"\t", 1)[1] for t in tree}, "Tree/index path mismatch")
        for entry in entries:
            p = os.fsdecode(entry[2:])
            need(stat.S_ISREG((self.repo / p).lstat().st_mode), "Missing/nonregular tracked input " + p)
        self.git("diff", "--quiet", "HEAD", "--")
        self.git("status", "--porcelain=v1", "-uno")  # tracked cleanliness covered by the diff above
        # Exercise the fail-closed guard without allowing a network or a test/build side effect.
        try:
            self.commit("f" * 40)
        except RuntimeError as e:
            need(str(e).startswith("Fail closed:"), f"Negative test produced wrong failure: {e}")
        else:
            raise RuntimeError("Missing exact baseline did not block")
        expected_paths = self.read_inputs()
        for label in ("size", "material"):
            g = BASES[label]
            self.git("ls-tree", "-r", "--name-only", "-z", g)
            d = self.git("diff", "--name-only", "-z", g, "--").stdout
            (self.where / f"{label}-changed.z").write_bytes(d)
        return expected_paths

    def object_stats(self):
        return dict(count_objects=self.git("count-objects", "-vH").stdout.decode().strip(),
                    refs=len(self.git("for-each-ref", "--format=%(refname)").stdout.splitlines()),
                    git_dir_disk_bytes=int(self.run(["du", "-sB1", ".git"]).stdout.split()[0]))

    def verify(self):
        if self.action_observation is None:
            self.setup()
        if self.mode == "probe":
            self.fetch()
            return
        ver = self.run_capture("node", "-v")
        need(ver == "v22.23.4", "Use the real CI Node 22.23.4 before downloading assets: " + ver)
        wall = time.monotonic()
        changed = self.fetch()
        prerequisites_seconds = time.monotonic() - wall
        initial_checkout_seconds = (float(self.action_observation["elapsed_ns"]) / 1e9 if self.action_observation else None)
        need(initial_checkout_seconds is None or initial_checkout_seconds > 0, "Invalid Actions checkout timing")
        checkout_seconds = prerequisites_seconds + (initial_checkout_seconds or 0)
        objects = self.object_stats()
        self.run(["npm", "ci", "--ignore-scripts"], offline=False, log="npm-ci.log", timeout=300)
        self.run(["node", "site/ci-code-tests.mjs"], log="code-gate.log", timeout=600)
        plan = json.loads((self.where / "code-gate.log").read_text().splitlines()[0])
        need(plan["changed"] == changed and len(changed) == 12 and plan["tests"] == []
             and plan["model_qa"] == "NOT_REPEATED", "Changed-code gate used wrong diff or fallback")
        self.run(["npm", "run", "build:cloudflare"], log="build-gate.log", timeout=1200)
        self.run(["node", "--test", "site/ci-release-delivery-candidate.test.mjs"], log="verifier-gate.log", timeout=180)
        self.git("diff", "--quiet", "HEAD", "--")
        tap = (self.where / "verifier-gate.log").read_text().splitlines()
        tap_keep = [x for x in tap if re.match(r"^(?:ok \d+|not ok \d+|# (?:tests|pass|fail|skipped) \d+)", x)]
        need("# pass 8" in tap_keep and "# fail 0" in tap_keep and "# skipped 0" in tap_keep, "Incomplete verifier fixtures")
        check = self.repo / "qa/candidate-delivery/report.json"
        candidate = canonical_candidate(read_json(check), self.head)
        json_out(self.where / "delivery-compare.json", candidate)
        shutil.copyfile(check, self.where / "delivery-original.json")
        simple = read_json(self.repo / "qa/ci-timings/simple-build.json")
        need(simple.get("status") == "PASS" and simple.get("models") == 1000, "Incomplete real build")
        simple.pop("seconds")
        build = self.repo / "dist"
        for label, file in (("size", "glb-byte-budget.json"), ("material", "glb-material-gate.json")):
            gate = read_json(build / file)
            need(gate.get("changed_count") == 1000 and gate.get("baseline_commit") == BASES[label], "Wrong real " + label + " scope")
        release = read_json(build / "release-build.json")
        need(release.get("source_commit") == self.head and release.get("models") == 1000, "Wrong built marker")
        cache = {}
        dist = trees_hash(build, cache)
        worker = trees_hash(self.repo / "dist-cloudflare", cache)
        expected_worker = {"lowpoly-vault/" + p: v for p, v in dist.items()
                           if p not in ("glb-byte-budget.json", "glb-material-gate.json")}
        need(worker == expected_worker, "Worker payload is not the verified built tree minus the internal reports")
        json_out(self.where / "dist-sha256.json", dist)
        json_out(self.where / "worker-sha256.json", worker)
        json_out(self.where / "checks.json", dict(case=self.kind, pins=self.pins, source_tree=TREE, tracked=N_TRACKED,
                 node=ver, npm=self.run_capture("npm", "-v"), git=self.run_capture("git", "--version"),
                 npm_lock=sha(self.repo / "package-lock.json"), code=plan, build=simple, fixture_tap=tap_keep,
                 negative_exact_commit="PASS_CLOSED", dist_files=len(dist), worker_files=len(worker),
                 time_fields_excluded=["started_at", "finished_at", "seconds", "fixture TAP duration_ms"]))
        json_out(self.where / "trial.json", dict(mode=self.mode, case=self.kind, free_before=self.free, pack=objects,
                 wall_checkout_and_prerequisites_seconds=checkout_seconds,
                 initial_checkout_observation=self.action_observation, steps_seconds=self.timings,
                 free_after=shutil.disk_usage(self.where).free))
        print(json.dumps(dict(mode=self.mode, case=self.kind, checks="PASS", dist_files=len(dist),
                              worker_files=len(worker), checkout_seconds=checkout_seconds)))

def compare(a, b):
    a, b = Path(a), Path(b)
    full, exact = read_json(a / "trial.json"), read_json(b / "trial.json")
    need(full["mode"] == "full" and exact["mode"] == "exact" and full["case"] == exact["case"], "Different comparison arms/events")
    names = ("checks.json", "size-changed.z", "material-changed.z", "delivery-compare.json",
             "dist-sha256.json", "worker-sha256.json")
    mismatches = [name for name in names if sha(a / name) != sha(b / name)]
    need(not mismatches, "Different outputs: " + ", ".join(mismatches))
    print(json.dumps(dict(qualification="MATCH, real original three gates + both full output trees; no deployment",
                          case=full["case"], parity_artifacts={n:sha(a/n) for n in names}, full=full, exact=exact), indent=2))

def selftest():
    for case in ("push", "pr"):
        h, e, pin = make_case(case)
        need(diff_base(case, e, h) == BEFORE, "bad case")
        for bad in (None, "0"*40, h, "not a commit"):
            if case == "push":
                e["before"] = bad
            else:
                e["pull_request"]["base"]["sha"] = bad
                e["before"] = BEFORE
            try:
                diff_base(case, e, h)
            except RuntimeError:
                pass
            else:
                raise RuntimeError("Untrusted diff base succeeded")
    f = dict(status="PASS", source_commit=PUSH, baseline_commit=BASES["delivery"], evidence="LOCAL_BUILT_DIST",
             total_catalog_ids=1000, selected_count=1000, passed=1000, failed=0,
             models=[dict(status="PASS")]*1000,
             started_at="2026-12-17T01:00:00Z", finished_at="2026-12-17T01:00:30Z")
    x = canonical_candidate(f, PUSH)
    need("models" in x and "finished_at" not in x and "baseline_commit" in x, "Wrong report exclusions")
    print("PASS: push before/PR base, 8 refusal cases, canonical report")

def main():
    command = argparse.ArgumentParser()
    command.add_argument("mode", choices=("probe", "full", "exact", "compare", "selftest"))
    command.add_argument("path", nargs="?")
    command.add_argument("right", nargs="?")
    command.add_argument("--case", default="push", choices=("push", "pr"))
    command.add_argument("--min-free-gib", type=float)
    command.add_argument("--prechecked-repo")
    command.add_argument("--checkout-observation")
    opt = command.parse_args()
    os.umask(0o022)
    if opt.mode == "selftest":
        selftest()
    elif opt.mode == "compare":
        need(opt.path and opt.right, "Both evidence directories required")
        compare(opt.path, opt.right)
    else:
        need(opt.path, "New result leaf required")
        default = dict(probe=0.1, exact=24, full=60)[opt.mode]
        guard = default if opt.min_free_gib is None else opt.min_free_gib
        need(guard >= 0.1, "Disk guard may not be disabled")
        Trial(opt.path, opt.mode, opt.case, guard, opt.prechecked_repo, opt.checkout_observation).verify()

if __name__ == "__main__":
    try:
        main()
    except (RuntimeError, subprocess.TimeoutExpired) as e:
        sys.exit(str(e))
