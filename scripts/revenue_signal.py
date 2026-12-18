#!/usr/bin/env python3
"""營收訊號提前關注名單：R1＋R2A＋R3 三條全中（定義照 12/9 交辦、12/11 尾大師選「1 進觀察」）。

用法：python3 scripts/revenue_signal.py <月營收_合併_含可用日.csv(.gz)> <放 twse.csv、tpex.csv 的資料夾> <輸出 CSV> [YYYY-MM]
  - R1 營收創 12 個月新高：當月營收 ≥ 前 11 個月最大值
  - R2A 年增率連續加速：YoY(t) > YoY(t−1) > YoY(t−2)，且 YoY(t) > 0
  - R3 營收驚喜前 20%＋年增>0：驚喜＝(YoY(t) − 前 12 個月 YoY 平均) ÷ 前 12 個月 YoY 標準差，全部 4 碼股票排名前 20%
  - 價格門檻：當日收盤 ≥10、當日成交值 ≥2 千萬（原定義是 20 日均成交值，這裡用單日近似）
  - 月份預設：資料裡最新、而且有 ≥800 家公布的月份（每月 10 日前公布不齊時，沿用上個月）
輸出欄：代號,名稱,市場,營收年月,收盤,成交值億,年增率%,月增率%,驚喜分數,R1,R2A,R3
另外在輸出 CSV 同資料夾寫 營收月表.csv（全部 4 碼股票該月的 年增率%、月增率%，給看板每檔附營收用）
"""
import csv, gzip, io, os, sys, statistics as st

def opn(p):
    return io.TextIOWrapper(gzip.open(p), encoding='utf-8-sig') if p.endswith('.gz') else open(p, encoding='utf-8-sig')

def f(v):
    try: return float(v)
    except (TypeError, ValueError): return None

def prev(ym, k):
    y, m = int(ym[:4]), int(ym[5:7]) - k
    while m <= 0: y -= 1; m += 12
    return '%04d-%02d' % (y, m)

def market(src):
    out = {}
    for fn, mk in (('twse.csv', '上市'), ('tpex.csv', '上櫃')):
        p = os.path.join(src, fn)
        if not os.path.exists(p): continue
        for r in csv.DictReader(open(p, encoding='utf-8-sig')):
            c, v = f(r.get('c')), f(r.get('vol'))
            if c is None: continue
            out[r['code'].strip()] = {'name': r.get('name', '').strip(), 'mk': mk, 'c': c, 'tv': c * (v or 0) * 1000}
    return out

def main(rev_path, mkt_dir, out_path, ym=None):
    rev, yoy, cnt = {}, {}, {}
    for r in csv.DictReader(opn(rev_path)):
        code = (r.get('代號') or '').strip()
        if len(code) != 4 or not code.isdigit(): continue
        a = r['年月']
        rev.setdefault(code, {})[a] = f(r.get('當月營收'))
        yoy.setdefault(code, {})[a] = f(r.get('年增率%'))
        cnt[a] = cnt.get(a, 0) + 1
    if not ym:
        ym = max(a for a, n in cnt.items() if n >= 800)
    rows = []
    for code in rev:
        R, Y = rev[code], yoy[code]
        y0 = Y.get(ym); r0 = R.get(ym)
        if y0 is None or r0 is None: continue
        past = [R.get(prev(ym, k)) for k in range(1, 12)]
        r1 = all(x is not None for x in past) and r0 >= max(past)
        y1, y2 = Y.get(prev(ym, 1)), Y.get(prev(ym, 2))
        r2a = y1 is not None and y2 is not None and y0 > y1 > y2 and y0 > 0
        py = [Y.get(prev(ym, k)) for k in range(1, 13)]
        sur = None
        if all(x is not None for x in py):
            sd = st.stdev(py)
            if sd > 0: sur = (y0 - st.mean(py)) / sd
        rp = R.get(prev(ym, 1))
        mom = (r0 / rp - 1) * 100 if rp else None
        rows.append({'code': code, 'yoy': y0, 'mom': mom, 'sur': sur, 'R1': r1, 'R2A': r2a})
    ranked = sorted([x for x in rows if x['sur'] is not None], key=lambda x: -x['sur'])
    cut = int(len(ranked) * 0.2)
    top = {x['code'] for x in ranked[:cut]}
    mk = market(mkt_dir)
    hits = []
    for x in rows:
        x['R3'] = x['code'] in top and x['yoy'] > 0
        m = mk.get(x['code'])
        if not (x['R1'] and x['R2A'] and x['R3']) or not m: continue
        if m['c'] < 10 or m['tv'] < 2e7: continue
        hits.append((x, m))
    hits.sort(key=lambda t: -t[0]['sur'])
    with open(out_path, 'w', encoding='utf-8', newline='') as fo:
        w = csv.writer(fo)
        w.writerow(['代號', '名稱', '市場', '營收年月', '收盤', '成交值億', '年增率%', '月增率%', '驚喜分數', 'R1', 'R2A', 'R3'])
        for x, m in hits:
            w.writerow([x['code'], m['name'], m['mk'], ym, m['c'], round(m['tv'] / 1e8, 2), x['yoy'], '' if x['mom'] is None else round(x['mom'], 1), round(x['sur'], 2), 1, 1, 1])
    with open(os.path.join(os.path.dirname(os.path.abspath(out_path)), '營收月表.csv'), 'w', encoding='utf-8', newline='') as fo:
        w = csv.writer(fo)
        w.writerow(['代號', '營收年月', '年增率%', '月增率%'])
        for x in rows:
            w.writerow([x['code'], ym, x['yoy'], '' if x['mom'] is None else round(x['mom'], 1)])
    print('營收月份 %s：%d 家有營收、R3 前 20%% 取 %d 家，三條全中且過價量門檻 %d 檔' % (ym, len(rows), cut, len(hits)))

if __name__ == '__main__':
    main(*sys.argv[1:5])
