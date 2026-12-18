#!/usr/bin/env python3
"""看板「入選後表現記分板」（尾大師 12/18 22:22 選卡批准，方法見 20261218_三項方法草案_待批准.md 第 2 項）。
【歷史統計，不是投資建議】

用法：
  python -I scoreboard.py <日線資料夾;…> <股期保證金_最新.csv> <輸出資料夾> [--hist <board/data/hist 資料夾>] [--rev <月營收.csv>]
  --hist：看板每天的 YYYY-MM-DD.json（實際紀錄；各組 codes＝有股期、noStf＝沒股期）
  --rev ：月營收長表，欄位要有 代號、年月(YYYY-MM 或 YYYYMM)、營收；有給才回補「營收訊號」十年
十年回補：3年箱子突破（box_scan.scan）、N字（lookahead_check.sig_nzi）、營收訊號 R1＋R2A＋R3（有 --rev 才做）
  多頭名單、空頭&狂飆的選股程式在 a 帳號，這裡沒有 → 只算實際紀錄。
報酬：訊號日收盤進（rc）、隔天開盤進（ro，開盤漲 ≥9.5% 買不到不算），抱 3／5／10 個交易日收盤出，
      用還原價；扣成本 0.585%（手續費來回＋證交稅）；持有期間有不乾淨的日子（除權息異常、停牌）就不算。
對照「隨便買」：同一天全部有股期個股的平均（空頭組的隨便買是做多的數字，看的時候要反過來）。空頭組報酬以放空計。訓練 2016～2021、驗證 2022～。
輸出：記分板.json（給看板）、記分板_審核.md（五段審核草稿）、逐筆.csv
"""
import sys, os, json, glob, importlib.util, argparse
import numpy as np, pandas as pd
HERE = os.path.dirname(os.path.abspath(__file__))
COST = 0.00585
H = [3, 5, 10]

def _mod(name, cands):
    for p in cands:
        if os.path.exists(p):
            s = importlib.util.spec_from_file_location(name, p); m = importlib.util.module_from_spec(s); s.loader.exec_module(m); return m
    sys.exit('找不到 ' + name)

lk = _mod('lookahead_check', [os.path.join(HERE, 'lookahead_check.py')])

def fut_set(p):
    x = pd.read_csv(p, encoding='utf-8-sig', dtype=str)
    col = '代號' if '代號' in x else x.columns[0]
    return set(x[col].dropna().str.strip())

def prices(d):
    d = lk._base(d); g = d.groupby('code', sort=False)
    d['k'] = d.adj / d.c
    d['o1'] = g.o.shift(-1); d['k1'] = g.k.shift(-1)
    for h in H:
        d[f'aF{h}'] = g.adj.shift(-h)
        d[f'dF{h}'] = g.dirty.transform(lambda s, h=h: s.astype(float)[::-1].rolling(h, min_periods=1).max()[::-1].shift(-1))
        clean = d[f'dF{h}'] == 0
        d[f'rc{h}'] = np.where(clean, d[f'aF{h}'] / d.adj - 1 - COST, np.nan)
        d[f'ro{h}'] = np.where(clean & (d.o1 / d.c - 1 < 0.095), d[f'aF{h}'] / (d.o1 * d.k1) - 1 - COST, np.nan)
    return d

def rev_signal(rev, d):
    r = pd.read_csv(rev, encoding='utf-8-sig', dtype=str)
    cc = {c: c for c in r.columns}
    code = next(c for c in r.columns if c in ('代號', 'code')); ym = next(c for c in r.columns if c in ('年月', 'ym', '營收年月'))
    rv = next(c for c in r.columns if c in ('營收', 'rev', '當月營收'))
    r = pd.DataFrame({'code': r[code].str.strip(), 'ym': pd.PeriodIndex(r[ym].str.replace('-', '').str[:6], freq='M'),
                      'rev': pd.to_numeric(r[rv].str.replace(',', ''), errors='coerce')}).dropna()
    r = r.drop_duplicates(['code', 'ym'], keep='last').sort_values(['code', 'ym'])
    g = r.groupby('code')
    r['yoy'] = r.rev / g.rev.shift(12) - 1
    r['R1'] = r.rev >= g.rev.transform(lambda s: s.shift(1).rolling(11, min_periods=11).max())
    y1, y2 = g.yoy.shift(1), g.yoy.shift(2)
    r['R2A'] = (r.yoy > y1) & (y1 > y2) & (r.yoy > 0)
    mu = g.yoy.transform(lambda s: s.shift(1).rolling(12, min_periods=12).mean())
    sd = g.yoy.transform(lambda s: s.shift(1).rolling(12, min_periods=12).std())
    r['sur'] = (r.yoy - mu) / sd
    r['R3'] = (r.groupby('ym').sur.rank(pct=True) >= 0.8) & (r.yoy > 0)
    hit = r[r.R1 & r.R2A & r.R3].copy()
    # 法定公布期限：次月 10 日；保守用「次月 11 日當天或之後第一個交易日」收盤進
    days = np.sort(d.date.unique())
    t = (hit.ym + 1).dt.to_timestamp() + pd.Timedelta(days=10)
    pos = np.searchsorted(days, t.values)
    hit = hit[pos < len(days)]; hit['date'] = days[pos[pos < len(days)]]
    return set(zip(hit.code, pd.to_datetime(hit.date)))

def stat(s):
    s = s.dropna(); return dict(n=int(len(s)), 勝率=round((s > 0).mean() * 100, 1) if len(s) else None,
                                平均=round(s.mean() * 100, 2) if len(s) else None, 最差=round(s.min() * 100, 1) if len(s) else None)

def summarize(ev, d, fut, label):
    rows = []
    rnd = d[d.code.isin(fut)]
    for grp, x in ev.groupby('組'):
        for stf in ['有股期', '沒股期']:
            y = x[x.股期 == stf]
            if not len(y): continue
            rr = rnd[rnd.date.isin(y.date.unique())]
            for per, m, mr in [('訓練2016-2021', y.date.dt.year <= 2021, rr.date.dt.year <= 2021),
                               ('驗證2022-', y.date.dt.year >= 2022, rr.date.dt.year >= 2022), ('全部', y.date.notna(), rr.date.notna())]:
                for h in H:
                    for k in ['rc', 'ro']:
                        a = stat(y[m][f'{k}{h}']); b = stat(rr[mr][f'{k}{h}'])
                        rows.append(dict(來源=label, 組=grp, 股期=stf, 期間=per, 天=h, 進場='收盤' if k == 'rc' else '隔天開盤',
                                         **a, 隨便買勝率=b['勝率'], 隨便買平均=b['平均']))
    return pd.DataFrame(rows)

def main():
    ap = argparse.ArgumentParser(); ap.add_argument('dirs'); ap.add_argument('fut'); ap.add_argument('out')
    ap.add_argument('--hist'); ap.add_argument('--rev'); ap.add_argument('--fake', action='store_true')
    a = ap.parse_args(); os.makedirs(a.out, exist_ok=True)
    if a.fake:
        raw = lk.fake(n_codes=60, n_days=2600); fut = set(raw.code.unique()[:40])
    else:
        raw = lk.load(a.dirs); fut = fut_set(a.fut)
    d = prices(raw); key = d.set_index(['code', 'date'])
    print('日線', d.code.nunique(), '檔', d.date.min().date(), '～', d.date.max().date())
    cols = ['c'] + [f'{k}{h}' for k in ['rc', 'ro'] for h in H]
    evs = []
    box = lk._load_box()[0]
    for grp, sig in [('3年箱子突破', lk.sig_box(raw, box)), ('N字', lk.sig_nzi(raw))] + \
                    ([('營收訊號提前關注', rev_signal(a.rev, d))] if a.rev else []):
        idx = [s for s in sig if s in key.index]
        x = key.loc[idx, cols].reset_index(); x['組'] = grp; x['來源'] = '十年回補'
        x['股期'] = np.where(x.code.isin(fut), '有股期', '沒股期'); evs.append(x)
        print(f'十年回補 {grp}: {len(x)} 筆')
    back = pd.concat(evs, ignore_index=True) if evs else pd.DataFrame()
    live = pd.DataFrame()
    if a.hist:
        rows = []
        for f in sorted(glob.glob(os.path.join(a.hist, '2*.json'))):
            j = json.load(open(f, encoding='utf-8')); dt = pd.Timestamp(j['date'])
            for g in j['groups']:
                for c in g.get('codes', []): rows.append((c, dt, g['name'], '有股期'))
                for c in g.get('noStf', []): rows.append((c, dt, g['name'], '沒股期'))
        L = pd.DataFrame(rows, columns=['code', 'date', '組', '股期']).drop_duplicates(['code', 'date', '組'])
        live = L.merge(d[['code', 'date'] + cols], on=['code', 'date'], how='left'); live['來源'] = '實際紀錄'
        sh = live.組.str.contains('空頭')   # 空頭組看跌：放空報酬＝−(漲跌)−成本
        for k in ['rc', 'ro']:
            for h in H: live.loc[sh, f'{k}{h}'] = -(live.loc[sh, f'{k}{h}'] + COST) - COST
        print('實際紀錄', len(live), '筆，', live.date.nunique(), '天')
    S = pd.concat([summarize(back, d, fut, '十年回補') if len(back) else pd.DataFrame(),
                   summarize(live, d, fut, '實際紀錄') if len(live) else pd.DataFrame()], ignore_index=True)
    allev = pd.concat([back, live], ignore_index=True)
    allev.to_csv(os.path.join(a.out, '逐筆.csv'), index=False, encoding='utf-8-sig')
    S.to_csv(os.path.join(a.out, '記分板_統計.csv'), index=False, encoding='utf-8-sig')
    board = {'built': pd.Timestamp.now().strftime('%Y-%m-%d %H:%M'), 'note': '歷史統計，不是投資建議；扣成本 0.585%；收盤進場',
             'rows': S[(S.進場 == '收盤') & (S.期間 == '全部')].drop(columns=['進場', '期間']).to_dict('records')}
    json.dump(board, open(os.path.join(a.out, '記分板.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1, default=str)
    show = S[(S.進場 == '收盤') & (S.期間 != '全部')]
    print(show.to_string(index=False))
    print('→', a.out)

if __name__ == '__main__':
    main()
