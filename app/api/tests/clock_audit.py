# ruff: noqa: E501
"""Wall-clock audit tool (test-only). With PH_FAKE_NOW=<ISO instant> in the environment, `datetime.now()` / `utcnow()` and `time.time()` read that
instant (and then run forward in real time) in the app and in the tests, so a test that depends on today's date can be shown to fail at, for
example, 00:30 Eastern. Load it with `-p clock_audit` and `PYTHONPATH=tests` (the plugin is imported before pytest adds any path, so the directory has to be on
the path already); without the variable it does nothing.

    PH_FAKE_NOW=2026-12-02T05:30:00Z PYTHONPATH=tests uv run pytest -p clock_audit ...      (00:30 Eastern)
    PH_FAKE_NOW=2026-12-02T04:30:00Z PYTHONPATH=tests uv run pytest -p clock_audit ...      (23:30 Eastern, Dec 1)
"""

from __future__ import annotations

import os
import sys
import time as _time
from datetime import UTC, datetime, tzinfo
from typing import Any

_FAKE = os.environ.get("PH_FAKE_NOW")
_REAL_DT = datetime
_REAL_TIME = _time.time
_T0 = _REAL_TIME()


def _now_utc() -> datetime:
    start = _REAL_DT.fromisoformat((_FAKE or "").replace("Z", "+00:00"))
    return start + (_REAL_DT.fromtimestamp(_REAL_TIME(), UTC) - _REAL_DT.fromtimestamp(_T0, UTC))


class _Meta(type(_REAL_DT)):  # type: ignore[misc]
    def __instancecheck__(cls, obj: Any) -> bool:
        return isinstance(obj, _REAL_DT)

    def __subclasscheck__(cls, sub: type) -> bool:
        return issubclass(sub, _REAL_DT)


class FakeDatetime(_REAL_DT, metaclass=_Meta):
    @classmethod
    def now(cls, tz: tzinfo | None = None) -> datetime:  # type: ignore[override]
        n = _now_utc()
        return n.astimezone(tz) if tz is not None else n.replace(tzinfo=None)

    @classmethod
    def utcnow(cls) -> datetime:  # type: ignore[override]
        return _now_utc().replace(tzinfo=None)


def _patch() -> None:
    for name, mod in list(sys.modules.items()):
        if mod is None or not (
            name.startswith("parlayhitters_api")
            or name.startswith("test_")
            or name in ("conftest", "live_harness", "hostile_gen")
        ):
            continue
        if getattr(mod, "datetime", None) is _REAL_DT:
            mod.datetime = FakeDatetime  # type: ignore[attr-defined]


def pytest_configure(config: Any) -> None:
    if _FAKE:
        _time.time = lambda: _now_utc().timestamp()


def pytest_runtest_setup(item: Any) -> None:
    if _FAKE:
        _patch()
