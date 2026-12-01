"""DIST_RECAL harness: synthetic tests only (no repo data, no outcome)."""

from __future__ import annotations

import datetime as dt
import itertools
from pathlib import Path

import numpy as np
import polars as pl
import pytest

from research.eval import dist_recal_eval as dr


def _grid(n: int = 40, seed: int = 0) -> np.ndarray:
    rng = np.random.default_rng(seed)
    c = rng.uniform(2, 20, n)
    s = rng.uniform(1, 6, n)
    z = np.sort(rng.standard_normal(dr.NQ))
    return dr.hist_q199(c, s, z)


# ---------------------------------------------------------------- identity cases


def test_k_identity_and_m_identity() -> None:
    q = _grid()
    q19 = dr.q19_from_q199(q)
    a0p = dr.q199_from_q19(q19)
    cs, ss = dr.centre_scale(q19)
    cell = np.zeros(len(q), int)
    zm = np.full(len(q), np.nan)
    out = dr.apply_k(a0p, cs, ss, cell, zm, dr.KParams())
    assert np.array_equal(out, a0p)
    assert dr.apply_m(a0p, None) is a0p


def test_m_with_uniform_g_is_identity_up_to_interpolation() -> None:
    q = dr.q199_from_q19(dr.q19_from_q199(_grid()))
    u = np.linspace(0, 1, 10_001)
    out = dr.apply_m(q, (u, np.clip(u, dr.EPS, 1 - dr.EPS)))
    assert np.abs(out - q).max() < 1e-6


def test_rebuild_reproduces_a_grid_linear_in_tau() -> None:
    q19 = np.tile(10.0 + 20.0 * dr.TAU19, (3, 1))
    q = dr.q199_from_q19(q19)
    assert np.allclose(q, 10.0 + 20.0 * dr.CRPS_TAUS)


def test_survival_matches_integer_support() -> None:
    q = _grid(10)
    qi = dr.integer_q(q)
    sv = dr.survival(q, 40)
    for k in range(1, 41):
        assert np.allclose(sv[:, k - 1], (qi >= k).mean(axis=1))


def test_p_play_cells() -> None:
    st = np.array([0.0, 0.0, 0.0, 1.0, 1.0, 1.0])
    m = np.array([10.0, 20.0, 30.0, 10.0, 20.0, 30.0])
    assert dr.cells(st, m).tolist() == [0, 1, 2, 3, 3, 4]


# ---------------------------------------- walk-forward boundary (planted future)


def test_window_excludes_block_start_and_weights_refuse_future() -> None:
    d = np.array(["2024-10-30", "2024-10-31", "2024-11-01", "2024-11-02"], dtype="datetime64[D]")
    s0 = np.datetime64("2024-11-01")
    m = dr.window_mask(d, s0)
    assert m.tolist() == [True, True, False, False]
    w = dr.weights(d[m], s0)
    assert w[1] > w[0]
    with pytest.raises(dr.RuleError):
        dr.weights(d, s0)


def test_planted_future_leaves_k_and_m_fits_identical() -> None:
    rng = np.random.default_rng(1)
    q = dr.q199_from_q19(dr.q19_from_q199(_grid(300, 2)))
    cs, ss = dr.centre_scale(dr.q19_from_q199(q))
    d = np.array("2024-10-01", dtype="datetime64[D]") + rng.integers(0, 60, 300)
    y = np.ceil(q[np.arange(300), rng.integers(0, dr.NQ, 300)] - 0.5).clip(0)
    s0 = np.datetime64("2024-11-01")
    wm = dr.window_mask(d, s0)
    y2 = y.copy()
    y2[~wm] = 1e6
    cell = np.zeros(300, int)
    zm = np.full(300, np.nan)
    w = dr.weights(d[wm], s0)
    k1 = dr.fit_k(q[wm], cs[wm], ss[wm], cell[wm], zm[wm], y[wm], w, maxiter=3).vec()
    k2 = dr.fit_k(q[wm], cs[wm], ss[wm], cell[wm], zm[wm], y2[wm], w, maxiter=3).vec()
    assert np.array_equal(k1, k2)
    sv = dr.survival(q[wm], 60)
    g1 = dr.fit_m(dr.randomised_pit(sv, y[wm], np.random.default_rng(0)), w)
    g2 = dr.fit_m(dr.randomised_pit(sv, y2[wm], np.random.default_rng(0)), w)
    assert np.array_equal(g1[1], g2[1])


def test_randomised_pit_is_uniform_for_calibrated_draws() -> None:
    rng = np.random.default_rng(3)
    q = _grid(2000, 4)
    y = np.ceil(q[np.arange(2000), rng.integers(0, dr.NQ, 2000)] - 0.5).clip(0)
    pit = dr.randomised_pit(dr.survival(q, 80), y, rng)
    assert np.abs(dr.pit_coverage(pit) - dr.TAU19).max() < 0.04


# ---------------------------------------------------------------- verdict words (R4)


def _expected(failed: set[str], arm: str, invalid: set[str]) -> str:
    if failed & invalid:
        return "INVALID"
    if "C3" in failed:
        return "NOT_FIXED"
    line_ok = not ({"C1", "C2"} & failed)
    if line_ok and ({"D1", "D3", "D4"} & failed or (arm == "K" and "G5" in failed)):
        return "LINE_ONLY"
    if failed:
        return "NOT_HONEST"
    return "HONEST_DIST"


@pytest.mark.parametrize("arm", ["K", "M"])
def test_every_stage1_failure_combination_has_its_word(arm: str) -> None:
    binding = [c for c in dr.STAGE1_BINDING if arm == "K" or c not in dr.K_ONLY]
    for r in range(len(binding) + 1):
        for failed in itertools.combinations(binding, r):
            fs = set(failed)
            passed = {c: c not in fs for c in binding}
            assert dr.verdict(passed, 1, arm) == _expected(fs, arm, set())


def test_every_stage2_failure_combination_has_its_word() -> None:
    binding = list(dr.STAGE2_BINDING)
    for r in range(len(binding) + 1):
        for failed in itertools.combinations(binding, r):
            fs = set(failed)
            passed = {c: c not in fs for c in binding}
            assert dr.verdict(passed, 2, "K") == _expected(fs, "K", set())


def test_named_cases() -> None:
    allp = {c: True for c in dr.STAGE1_BINDING}
    assert dr.verdict(allp, 1, "K", d2_passed=True) == "HONEST_DIST_SHARPER"
    g = dict(allp, G1=False, G2=False, G3=False, G4=False)
    assert dr.verdict(g, 1, "K") == "NOT_HONEST"
    assert dr.verdict(dict(allp, C2=False), 1, "K", invalid={"C2"}) == "INVALID"
    assert dr.verdict(allp, 1, "K", positive_control_passed=True) == "INVALID"
    assert dr.verdict(dict(allp, G5=False), 1, "K") == "LINE_ONLY"
    with pytest.raises(dr.RuleError):
        dr.verdict({"C1": True}, 1, "K")
    s2 = {c: True for c in dr.STAGE2_BINDING if c != "G6"}
    assert dr.verdict(s2, 2, "K", g6_kept=False) == "HONEST_DIST"


# ---------------------------------------- G1 shuffle keeps (date, stat) groups


def test_shuffle_within_keeps_groups() -> None:
    rng = np.random.default_rng(5)
    groups = rng.integers(0, 7, 500)
    u = rng.standard_normal(500)
    out = dr.shuffle_within(u, groups, seed=1)
    for g in np.unique(groups):
        assert sorted(out[groups == g].tolist()) == sorted(u[groups == g].tolist())
    assert not np.array_equal(out, u)
    assert np.array_equal(out, dr.shuffle_within(u, groups, seed=1))
    assert tuple(range(1, 51)) == dr.SHUFFLE_SEEDS


def test_g1_needs_exactly_fifty() -> None:
    with pytest.raises(dr.RuleError):
        dr.check_g1(-0.01, np.zeros(49))
    ok, info = dr.check_g1(-0.01, np.random.default_rng(0).normal(0, 0.001, 50))
    assert ok and info["gap"] < 0


# ---------------------------------------------------------------- anchor drops exchanges


def _quotes(book: str, point: float, player: int = 1) -> list[dict[str, object]]:
    return [
        {
            "game_id": "g1",
            "snapshot_kind": "t60",
            "snapshot_ts": dt.datetime(2024, 1, 1),
            "requested_at": dt.datetime(2024, 1, 1),
            "book": book,
            "market": "player_points",
            "player_name": "x",
            "player_id": player,
            "side": side,
            "point": point,
            "price_american": -110,
        }
        for side in ("over", "under")
    ]


def test_anchor_drops_exchanges() -> None:
    rows = _quotes("draftkings", 20.5) + _quotes("fanduel", 20.5)
    for ex in ("kalshi", "polymarket", "novig", "prophetx", "betopenly", "circasports"):
        rows += _quotes(ex, 24.5)
    q = pl.DataFrame(rows)
    a = dr.consensus_anchor(q)
    assert a.height == 1 and float(a["line"][0]) == 20.5 and int(a["n_books"][0]) == 2
    assert set(dr.EXCHANGES).isdisjoint(dr.SPORTSBOOKS)


def test_anchor_keeps_half_points_only() -> None:
    q = pl.DataFrame(_quotes("draftkings", 20.0) + _quotes("fanduel", 20.0))
    assert dr.consensus_anchor(q).height == 0


def test_newest_pretip_live_quote() -> None:
    base = {
        "game_id": "g",
        "player_id": 1,
        "market": "player_points",
        "book": "draftkings",
        "side": "over",
        "point": 20.5,
    }
    t = dt.datetime(2026, 12, 1, 1, 0)
    live = pl.DataFrame(
        [
            {
                **base,
                "snapshot_kind": "t60",
                "received_at": t - dt.timedelta(minutes=70),
                "tipoff": t,
                "price_american": -110,
            },
            {
                **base,
                "snapshot_kind": "t60",
                "received_at": t - dt.timedelta(minutes=61),
                "tipoff": t,
                "price_american": -120,
            },
            {
                **base,
                "snapshot_kind": "t60",
                "received_at": t + dt.timedelta(minutes=1),
                "tipoff": t,
                "price_american": -300,
            },
        ]
    )
    out = dr.newest_pretip(live)
    assert out.height == 1 and int(out["price_american"][0]) == -120


# ---------------------------------------------------------------- refusal flag


def test_refuses_without_line_cal_live_result(tmp_path: Path) -> None:
    doc = tmp_path / "DIST_RECAL.md"
    doc.write_text("rule text\n\n=== RESULTS BELOW ===\n")
    sha = dr.rule_sha(doc)

    def ok(c: str, p: tuple[str, ...]) -> bool:
        return True

    def no(c: str, p: tuple[str, ...]) -> bool:
        return False

    with pytest.raises(dr.RuleError):
        dr.require_real_outcome_ok(sha, None, doc, ok)
    with pytest.raises(dr.RuleError):
        dr.require_real_outcome_ok(sha, "abc123", doc, no)
    with pytest.raises(dr.RuleError):
        dr.require_real_outcome_ok("0" * 64, "abc123", doc, ok)
    with pytest.raises(dr.RuleError):
        dr.require_real_outcome_ok(sha, "abc123", tmp_path / "missing.md", ok)
    dr.require_real_outcome_ok(sha, "abc123", doc, ok)


def test_holdout_refused() -> None:
    with pytest.raises(dr.RuleError):
        dr.guard_season(2025)
    with pytest.raises(dr.RuleError):
        dr.load_oof(2025, Path("."))


# ---------------------------------------------------------------- scoring pieces


def test_c1_and_g6_pass_on_calibrated_synthetic() -> None:
    rng = np.random.default_rng(7)
    n = 20_000
    p = rng.uniform(0.2, 0.8, n)
    legs = dr.LineLegs(
        game=rng.integers(0, 800, n).astype(str),
        stat=np.array(dr.STATS)[rng.integers(0, 4, n)],
        side=dr.lean_side(p),
        role=rng.integers(0, 2, n),
        cell=rng.integers(0, 5, n),
        p_arm=p,
        p_base=p,
        over=(rng.random(n) < p).astype(float),
    )
    boot = dr.GameBoot(legs.game, B=200)
    assert dr.check_c1(legs, boot, 2)[0]
    assert dr.check_g6(legs, boot)[0]
    bad = dr.LineLegs(**{**legs.__dict__, "p_arm": np.clip(p + 0.1, 0, 1)})
    assert not dr.check_c1(bad, boot, 2)[0]


def test_sized_pass_rate_runs_on_synthetic_outcomes_only() -> None:
    rng = np.random.default_rng(8)
    p = rng.uniform(0.3, 0.7, 3000)
    game = rng.integers(0, 150, 3000).astype(str)

    def chk(y: np.ndarray, boot: dr.GameBoot) -> bool:
        return dr.point_within(boot.mean(y - p), 0.03)

    assert dr.sized_pass_rate(p, game, chk, draws=50) >= 0.9
