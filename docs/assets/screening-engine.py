"""Generate the synthetic, date-aligned stock screening demo payload."""

import argparse
from datetime import date, timedelta
import json
from math import floor, isfinite, sin
from pathlib import Path
from random import Random
from statistics import mean


MODES = ("常态行情", "普涨行情", "行情缺口")
PERCENTILES = (30, 45, 60)
MARKETS = ("上证指数", "创业板指", "科创 50")
SECTORS = ("半导体", "工业设备", "新能源", "医药", "软件服务", "消费")
PRICE_LIMITS = (10, 20, 20)
FIELDS = ("open", "close", "volume", "amount", "turnover")
FIELD_NAMES = dict(zip(FIELDS, ("开盘价", "收盘价", "成交量", "成交额", "换手率")))
REVIEW_REASON = {"halt": "当日停牌", "st": "ST 样本", "new": "上市不足 60 个交易日"}


def trading_days():
    end = date(2026, 7, 24)
    days = [end - timedelta(days=i) for i in range(50)]
    return [d.isoformat() for d in reversed(days) if d.weekday() < 5][-30:]


def percentile(values, p):
    ordered = sorted(values)
    position = (len(ordered) - 1) * p / 100
    first = floor(position)
    return ordered[first] + (ordered[min(first + 1, len(ordered) - 1)] - ordered[first]) * (position - first)


def reference_bars(count, seed, final_move):
    rng = Random(seed)
    closes = [100.0]
    for t in range(1, count):
        change = final_move if t == count - 1 else 0.22 * sin(t / 3) + rng.uniform(-0.7, 0.85)
        closes.append(round(closes[-1] * (1 + change / 100), 4))
    return closes


def samples(days, mode):
    moves = (5.7, 4.8, 8.8, 7.9, -0.5, 5.3, 7.0, 6.0, -1.2, 0.8, -0.8, 8.5,
             1.8, 3.7, 7.7, 4.8, 1.4, 5.3, 3.2, -0.5, 3.0, 0.2, -0.9, 5.5)
    signal_volume = (1.72, 1.21, 1.62, 1.23, 1.22, 0.66, 1.09, 1.53, 0.94, 0.76, 1.43, 1.33,
                     0.78, 0.86, 0.67, 1.25, 0.86, 1.43, 1.11, 1.18, 1.24, 0.91, 1.27, 1.4)
    marked = {20: "halt", 21: "st", 22: "new", 23: "missing"}
    result = []
    for i, move in enumerate(moves):
        rng = Random(2047 + i * 23)
        board = i % 3
        liquid_base = 5200 + ((i + 8) * 7919) % 19000
        float_shares = liquid_base * (21 + (i * 13) % 42)
        last = 12 + (i * 7) % 24
        history = []
        for t, day in enumerate(days):
            is_last = t == len(days) - 1
            if is_last:
                day_move = move if mode != "普涨行情" else min(PRICE_LIMITS[board] - 0.3, move + 4.6)
                ratio = signal_volume[i] if mode != "普涨行情" else max(signal_volume[i], 1.35)
                volume = round(mean(x["volume"] for x in history[-5:]) * ratio, 2)
            else:
                day_move = 0.15 + 0.6 * sin((t + i) / 3) + rng.uniform(-2.4, 3.1)
                if (t * 9 + i * 3) % 11 <= 1:
                    day_move += PRICE_LIMITS[board] * 0.36
                volume = round(liquid_base * max(0.45, rng.uniform(0.66, 1.32) + day_move * 0.05), 2)
            close = round(last * (1 + day_move / 100), 2)
            row = {"date": day, "open": round(last * 1.002, 2), "close": close, "volume": volume,
                   "amount": round(close * volume / 10000, 3), "turnover": round(100 * volume / float_shares, 3),
                   "quality": marked.get(i, "ok") if is_last else "ok"}
            if is_last and (i == 23 or mode == "行情缺口" and i in (0, 2, 11, 15)):
                row["quality"] = "missing"
                row["volume"] = None
            history.append(row)
            last = close
        result.append({"id": f"DEMO-{i + 1:02d}", "name": f"{SECTORS[i % 6]}样本 {i // 6 + 1}",
                       "sector": SECTORS[i % 6], "market": MARKETS[board], "limit": PRICE_LIMITS[board], "history": history})
    return result


def quality_error(row):
    if row["quality"] in REVIEW_REASON:
        return REVIEW_REASON[row["quality"]]
    missing = [FIELD_NAMES[key] for key in FIELDS if row.get(key) is None]
    if missing:
        return "缺少" + "、".join(missing) + "，隔离并记录异常"
    invalid = [FIELD_NAMES[key] for key in FIELDS
               if not isfinite(row[key]) or row[key] < 0 or (key in ("open", "close") and row[key] == 0)]
    return "、".join(invalid) + "数值异常，隔离并记录异常" if invalid else ""


def indicators(bars, t):
    history = bars[t - 5:t]
    if t < 5 or any(quality_error(row) for row in history):
        return None
    volume_mean = mean(row["volume"] for row in history)
    if volume_mean == 0:
        return None
    day = bars[t]
    return {"pct": round(100 * (day["close"] / history[-1]["close"] - 1), 2),
            "ratio": round(day["volume"] / volume_mean, 2),
            "delta": round(day["turnover"] - mean(r["turnover"] for r in history), 2)}


def evaluate(universe, t, p):
    recent = [row for stock in universe for row in stock["history"][t - 5:t] if not quality_error(row)]
    threshold = {key: round(percentile([r[key] for r in recent], p), 3) for key in ("amount", "turnover")}
    trace, candidates = [], []
    for stock in universe:
        bars = stock["history"]
        day = bars[t]
        result = {"id": stock["id"], "name": stock["name"], "sector": stock["sector"], "market": stock["market"],
                  "day": day, "limit": stock["limit"]}
        invalid = quality_error(day)
        if invalid:
            trace.append({**result, "stage": "数据隔离", "reason": invalid})
            continue
        metrics = indicators(bars, t)
        if metrics is None:
            trace.append({**result, "stage": "数据隔离", "reason": "此前 5 日有效行情或均量不足，无法计算衍生指标"})
            continue
        pct, ratio, delta = (metrics[key] for key in ("pct", "ratio", "delta"))
        distance = round(stock["limit"] - pct, 2)
        result.update(pct=pct, ratio=ratio, delta=delta, distance=distance)
        if any(day[key] < value for key, value in threshold.items()):
            unmet = [label for key, label in (("amount", "成交额"), ("turnover", "换手率")) if day[key] < threshold[key]]
            trace.append({**result, "stage": "门槛以下", "reason": "、".join(unmet) + "低于分位门槛"})
            continue
        if pct >= stock["limit"] * 0.4 and ratio >= 1.15:
            signal, reason = "量价同升", "涨幅达到合成涨停幅度的 40%，量比至少 1.15"
        elif pct > 0 and ratio < 0.9:
            signal, reason = "量价背离", "价格上涨、成交量低于近 5 日均量的 90%"
        elif pct > 0 and delta >= 0.2:
            signal, reason = "换手抬升", "价格上涨，换手率较近 5 日均值增加至少 0.20 个百分点"
        else:
            trace.append({**result, "stage": "无组合信号", "reason": "通过流动性门槛，未触发组合信号"})
            continue
        candidate = {**result, "stage": "候选", "signal": signal, "reason": reason}
        trace.append(candidate)
        candidates.append(candidate)
    priorities = {"量价同升": 0, "换手抬升": 1, "量价背离": 2}
    candidates.sort(key=lambda row: (priorities[row["signal"]], row["distance"], -row["ratio"], row["id"]))
    stages = [len(universe), sum(r["stage"] != "数据隔离" for r in trace),
              sum(r["stage"] in ("候选", "无组合信号") for r in trace), len(candidates)]
    return {"threshold": threshold, "trace": trace, "candidates": [r["id"] for r in candidates], "stages": stages}


def comparison(days, close, market, sector):
    output = {}
    for length in (5, 10, 20):
        window = slice(-(length + 1), None)
        series = [[round(value / bars[window][0] * 100, 3) for value in bars[window]]
                  for bars in (close, market, sector)]
        moves = [round(line[-1] - 100, 2) for line in series]
        output[length] = {"dates": days[window], "series": series, "returns": moves,
                          "excess": [round(moves[0] - moves[1], 2), round(moves[0] - moves[2], 2)]}
    return output


def trend_history(days, bars, market, sector):
    close = [row["close"] for row in bars]
    series = {"price_change": [], "volume": [], "volume_ratio": [], "turnover": [],
              "market_excess": [], "industry_excess": []}
    for t in range(len(days) - 21, len(days)):
        item = bars[t]
        metrics = indicators(bars, t) if not quality_error(item) else None
        series["price_change"].append(metrics["pct"] if metrics else None)
        series["volume"].append(item["volume"])
        series["volume_ratio"].append(metrics["ratio"] if metrics else None)
        series["turnover"].append(item["turnover"])
        for key, benchmark in (("market_excess", market), ("industry_excess", sector)):
            values = [close[t], close[t - 5], benchmark[t], benchmark[t - 5]]
            excess = (values[0] / values[1] - values[2] / values[3]) * 100
            series[key].append(round(excess, 2))
    return {"dates": days[-21:], **series}


def build():
    days = trading_days()
    sessions = []
    for mode in MODES:
        universe = samples(days, mode)
        last = len(days) - 1
        variants = {}
        for p in PERCENTILES:
            run = evaluate(universe, last, p)
            baseline = [evaluate(universe, t, p)["stages"][-1] for t in range(last - 10, last)]
            low, high = max(0, floor(percentile(baseline, 10)) - 1), floor(percentile(baseline, 90)) + 1
            run.update(baseline=[low, high], counts=baseline + [run["stages"][-1]],
                       alert=not low <= run["stages"][-1] <= high)
            variants[p] = run
        market = {key: reference_bars(len(days), 70 + i, 2.9 - i * 0.3 if mode == "普涨行情" else 0.7 + i * 0.3)
                  for i, key in enumerate(MARKETS)}
        sector = {key: reference_bars(len(days), 90 + i, 3.8 - i * 0.28 if mode == "普涨行情" else 0.8 + i * 0.23)
                  for i, key in enumerate(SECTORS)}
        comparisons = {s["id"]: comparison(days, [b["close"] for b in s["history"]], market[s["market"]], sector[s["sector"]])
                       for s in universe if not quality_error(s["history"][-1])}
        trends = {s["id"]: trend_history(days, s["history"], market[s["market"]], sector[s["sector"]])
                  for s in universe if s["id"] in comparisons}
        sessions.append({"name": mode, "variants": variants, "comparisons": comparisons, "trends": trends})
    return {"date": days[-1], "monitor_dates": days[-11:], "source": "可复现的合成行情", "sessions": sessions}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--browser", type=Path, help="Write the data bundle read by the demo page.")
    arg = parser.parse_args()
    payload = json.dumps(build(), ensure_ascii=False, separators=(",", ":"))
    if arg.browser:
        arg.browser.write_text(f"window.SCREENING_SAMPLES = {payload};\n", encoding="utf-8")
    else:
        print(payload)
