"""ops/nba_daily.sh morning: the off-machine copy of data/checkpoints is two steps.

Snapshots (``<look>_<date>*``) are write-once and copied with ``rclone copy --immutable``,
so a snapshot changed after its first upload fails the step loudly. ``checkpoint_log.jsonl``
is append-only (one line per look, nba/daily/checkpoint.py): copied ``--immutable`` it failed
rc 6 every morning from 2026-11-20, the day the second look (L30) appended to it. It is
excluded from the immutable copy and copied on its own, with every replaced remote version
moved to a dated history folder first.
"""

from __future__ import annotations

import json
import os
import shutil
import subprocess
from pathlib import Path

import pytest

SCRIPT_PATH = Path(__file__).resolve().parents[2] / "ops" / "nba_daily.sh"
REAL_RCLONE = shutil.which("rclone") or (
    "/opt/homebrew/bin/rclone" if Path("/opt/homebrew/bin/rclone").exists() else None
)


def _morning(root: Path, tmp: Path, rclone_body: str) -> dict[str, list[str]]:
    """Run the real script in ``root`` with a stub uv (every step ok) and an rclone stub body.
    Returns the steps file as {step: [rc, ok|failed]}."""
    uv, rclone = tmp / "uv", tmp / "rclone"
    uv.write_text("#!/bin/sh\nexit 0\n")
    rclone.write_text("#!/bin/sh\n" + rclone_body)
    for f in (uv, rclone):
        f.chmod(0o755)
    env = {"PATH": os.environ["PATH"], "NBA_ROOT": str(root), "NBA_UV": str(uv),
           "NBA_RCLONE": str(rclone)}  # fmt: skip
    p = subprocess.run(["sh", str(SCRIPT_PATH), "morning"], env=env, capture_output=True, text=True)
    assert p.returncode == 0, p.stderr
    lines = (root / "data/ops/heartbeat/daily-morning.steps").read_text().splitlines()
    return {x.split()[0]: x.split()[1:] for x in lines[1:]}


def _checkpoints(root: Path) -> Path:
    d = root / "data/checkpoints"
    d.mkdir(parents=True, exist_ok=True)
    (root / "registry_store").mkdir(exist_ok=True)
    (d / "L14_2026-11-02.json").write_text('{"a": 1}\n')
    (d / "L14_2026-11-02_pairs_win.parquet").write_text("pairs\n")
    (d / "checkpoint_log.jsonl").write_text('{"look": "L14"}\n')
    return d


def test_snapshots_immutable_log_separate_and_both_exempt_from_the_export_gate(
    tmp_path: Path,
) -> None:
    from nba.ops.app_export import _is_drive_backup

    root = tmp_path / "root"
    _checkpoints(root)
    steps = _morning(root, tmp_path, f'echo "$*" >> "{tmp_path}/rclone_calls"\nexit 0\n')
    calls = (tmp_path / "rclone_calls").read_text().splitlines()
    snap = [c for c in calls if c.endswith("gdrive:nba_backups/checkpoints")]
    log = [c for c in calls if "checkpoint_log.jsonl gdrive:" in c]
    assert len(snap) == 1 and len(log) == 1, calls
    # the guard stays on the snapshots, the log is the only thing taken out of it
    assert snap[0].startswith("copy --immutable --exclude /checkpoint_log.jsonl ")
    # the log: never --immutable, never sync, and the replaced remote copy goes to a history folder
    assert "--immutable" not in log[0] and "sync" not in log[0]
    assert log[0].startswith(
        "copyto --backup-dir gdrive:nba_backups/checkpoint_log_history --suffix -"
    )
    assert log[0].endswith(
        "data/checkpoints/checkpoint_log.jsonl gdrive:nba_backups/checkpoints/checkpoint_log.jsonl"
    )
    assert steps["backup_checkpoints_drive"] == ["0", "ok"]
    assert steps["backup_checkpoint_log_drive"] == ["0", "ok"]
    # both names match the app-export exemption for off-machine copies
    assert _is_drive_backup("backup_checkpoints_drive")
    assert _is_drive_backup("backup_checkpoint_log_drive")


def test_no_log_step_without_a_log(tmp_path: Path) -> None:
    root = tmp_path / "root"
    (_checkpoints(root) / "checkpoint_log.jsonl").unlink()
    steps = _morning(root, tmp_path, "exit 0\n")
    assert "backup_checkpoints_drive" in steps and "backup_checkpoint_log_drive" not in steps
    alerts = (root / "data/ops/ALERTS.md").read_text().splitlines()
    missing = [a for a in alerts if "checkpoint_log.jsonl is missing" in a]
    assert len(missing) == 1 and "backup_checkpoint_log_drive skipped" in missing[0]
    assert not [a for a in alerts if "failed" in a]  # one line, not a failed step


def test_present_log_raises_no_missing_alert(tmp_path: Path) -> None:
    root = tmp_path / "root"
    _checkpoints(root)
    _morning(root, tmp_path, "exit 0\n")
    alerts = root / "data/ops/ALERTS.md"
    assert not alerts.exists() or "is missing" not in alerts.read_text()


@pytest.mark.skipif(REAL_RCLONE is None, reason="rclone not installed")
def test_real_rclone_on_a_local_remote(tmp_path: Path) -> None:
    """The script's own commands on real rclone, ``gdrive:`` mapped to a local folder."""
    remote = tmp_path / "remote"
    remote.mkdir()
    body = (
        'for a; do shift; case "$a" in gdrive:*) a="' + str(remote) + '/${a#gdrive:}";; esac; '
        'set -- "$@" "$a"; done\n'
        f'exec "{REAL_RCLONE}" "$@"\n'
    )
    root = tmp_path / "root"
    d = _checkpoints(root)
    hb = root / "data/ops/heartbeat/daily-morning.json"

    steps = _morning(root, tmp_path, body)  # day 1: first upload
    assert steps["backup_checkpoints_drive"] == ["0", "ok"]
    assert steps["backup_checkpoint_log_drive"] == ["0", "ok"]

    # day 2: a new look appends to the log and writes new snapshots (the 2026-11-20 shape)
    with (d / "checkpoint_log.jsonl").open("a") as f:
        f.write('{"look": "L30"}\n')
    (d / "L30_2026-11-19.json").write_text('{"b": 2}\n')
    steps = _morning(root, tmp_path, body)
    assert steps["backup_checkpoints_drive"] == ["0", "ok"]
    assert steps["backup_checkpoint_log_drive"] == ["0", "ok"]
    assert json.loads(hb.read_text())["rc"] == 0
    up = remote / "nba_backups"
    assert (up / "checkpoints/checkpoint_log.jsonl").read_text().count("\n") == 2
    assert (up / "checkpoints/L30_2026-11-19.json").exists()
    history = list((up / "checkpoint_log_history").glob("checkpoint_log-*.jsonl"))
    assert [h.read_text() for h in history] == ['{"look": "L14"}\n']  # the replaced version is kept

    # a snapshot changed after its first upload still fails loudly, and the remote copy is untouched
    (d / "L14_2026-11-02_pairs_win.parquet").write_text("tampered\n")
    steps = _morning(root, tmp_path, body)
    assert steps["backup_checkpoints_drive"] == ["6", "failed"]
    assert (up / "checkpoints/L14_2026-11-02_pairs_win.parquet").read_text() == "pairs\n"
    assert json.loads(hb.read_text())["rc"] == 6
    assert "backup_checkpoints_drive failed (rc=6)" in (root / "data/ops/ALERTS.md").read_text()
