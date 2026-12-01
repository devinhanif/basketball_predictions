"""Independent check of the team-win maths (read-only; never loads season 2025).

For three same-game cases from an export it computes, by numerical quadrature of the bivariate normal (scipy.integrate.quad over the margin
latent, the leg's latent as a normal cdf, no code shared with the app's engine):
  P(win) = the checked win chance (win_probs p_home, latest primary row), P(leg) from the combo grid, P(leg and win) with the threshold
  t = Phi^-1(1 - p_home) on the margin latent and the stored own_margin correlation, sign +1 for the home team's player, -1 for the away team's.
Writes the cases and the numbers to the JSON path given (argv[2]); a vitest reads it and compares the TypeScript engine to 4 decimals.

usage: uv run python app/web/scripts/verify_win_maths.py <export dir> <out.json>
"""
import json
import sys
from pathlib import Path

import duckdb
from scipy import integrate
from scipy.stats import norm

exp = Path(sys.argv[1])
combo = json.loads(next(exp.glob("combo_*.json")).read_text())
con = duckdb.connect(str(exp / "export.duckdb"), read_only=True)
corr = {(r[0], r[1], r[2]): r[3] for r in combo["shared"]["corr"]}
rho_own = {s: corr.get(("own_margin", s, "margin"), corr.get(("own_margin", "margin", s))) for s in ("pts", "reb", "ast", "fg3m")}


def p_home(gid):
    row = con.execute(
        "select p_home from win_probs where game_id=? and is_latest and is_primary and not comparison_only order by made_at desc limit 1", [gid]
    ).fetchone()
    return None if row is None else float(row[0])


def surv(grid, k):
    j = k - grid["k0"]
    return 1.0 if k < grid["k0"] else (0.0 if j >= len(grid["surv"]) else grid["surv"][j])


def joint(t, a, rho, side_home):
    """P(z_m > t [home wins] or z_m <= t [away wins], z_leg > a) for corr(z_m, z_leg) = rho."""
    s = (1 - rho * rho) ** 0.5
    f = lambda z: norm.pdf(z) * norm.sf((a - rho * z) / s)  # noqa: E731
    lo, hi = (t, 12.0) if side_home else (-12.0, t)
    return integrate.quad(f, lo, hi, epsabs=1e-13, epsrel=1e-13)[0]


cases = []
for g in combo["games"]:
    ph = p_home(g["game_id"])
    if ph is None:
        continue
    for side_home, team in ((True, g["home_team"]), (False, g["away_team"])):
        for p in g["players"]:
            if p["team"] != team:
                continue
            for stat in ("pts", "reb"):
                grid = p["stats"].get(stat)
                if grid is None or grid["main_line"] is None:
                    continue
                k = int(grid["main_line"] // 1) + 1
                s = surv(grid, k)
                if not (0.3 < s < 0.7):
                    continue
                t = float(norm.ppf(1 - ph))
                a = float(norm.ppf(1 - s))
                sign = 1.0 if side_home else -1.0
                rho = sign * rho_own[stat]
                # P(leg and the player's own team wins): home player, z_m > t, corr +own; away player, z_m <= t, corr -own
                pj = joint(t, a, rho, side_home)
                cases.append({
                    "game_id": g["game_id"], "team": team, "home": side_home, "player_id": p["player_id"], "name": p["name"], "stat": stat,
                    "line": grid["main_line"], "p_home": ph, "p_win": ph if side_home else 1 - ph, "p_leg": s, "p_leg_and_win": pj,
                    "p_leg_given_win": pj / (ph if side_home else 1 - ph),
                })
                break
            else:
                continue
            break
chosen, seen = [], set()
for c in cases:
    if c["game_id"] in seen:
        continue
    seen.add(c["game_id"])
    chosen.append(c)
    if len(chosen) == 3:
        break
# make sure both an away-team case and a home-team case appear
away = next((c for c in cases if not c["home"] and c["game_id"] not in seen), None)
if away is not None and all(c["home"] for c in chosen):
    chosen[-1] = away
Path(sys.argv[2]).write_text(json.dumps(chosen, indent=1))
print(json.dumps(chosen, indent=1))
