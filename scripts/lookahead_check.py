#!/usr/bin/env python3
"""回測「有沒有偷看未來」自動檢查（尾大師 12/18 22:22 選卡批准，方法見 20261218_三項方法草案_待批准.md 第 3 項）。

做法：挑 3 個切點日 T。把每檔股票 T 之後的價量全部換成亂數走勢，重跑訊號；
T 當天和之前的訊號必須「一筆都不變」。有變＝程式用到了 T 之後的資料＝偷看未來 → 標紅、不送審。

用法：
  python -I lookahead_check.py <日線資料夾（可多個用 ; 隔開）> [--selftest]
  日線欄位同 Drive「十年日線」：code,name,date,market,o,h,l,c,vol,chg,value
檢查的訊號：
  box   = 3 年箱子突破（多年盤整突破；直接呼叫 box_scan.py 的 scan，和每日掃描同一份程式）
  nzi   = N 字：突破一年新高且量 ≥1.5 倍 → 休息 3～30 天、回檔不超過 15% → 再創新高（同 12/18 十年回測 nb.py）
  stack = 多層疊加的價格層（大盤多頭以外的價格／量條件：強於大盤 20 日、均線多頭排列、量 2 倍）
  bad   = 故意寫錯的版本（用到明天收盤），檢查要抓得到
--selftest：用亂數產生的假資料跑一次（不需要真資料），確認程式本身能分辨對錯。
"""
import sys, os, glob, importlib.util
import numpy as np, pandas as pd

HERE = os.path.dirname(os.path.abspath(__file__))

def _load_box():
    for p in [os.path.join(HERE, 'box_scan.py'), r'D:\StockScanner\programs\up\box_scan.py',
              '/mnt/project-files/管家/空頭狂飆接手/程式/box_scan.py']:
        if os.path.exists(p):
            spec = importlib.util.spec_from_file_location('box_scan', p)
            m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m); return m, p
    sys.exit('找不到 box_scan.py')

def load(dirs):
    fs = []
    for d in dirs.split(';'):
        fs += glob.glob(os.path.join(d.strip(), '*.csv'))
    use = ['code', 'name', 'date', 'o', 'h', 'l', 'c', 'vol', 'chg', 'value']
    parts = []
    for f in sorted(fs):
        try:
            x = pd.read_csv(f, encoding='utf-8-sig', dtype={'code': str}, usecols=lambda c: c in use)
        except Exception as e:
            print('略過', f, e, file=sys.stderr); continue
        parts.append(x)
    d = pd.concat(parts, ignore_index=True)
    d['code'] = d.code.astype(str).str.strip()
    d = d[d.code.str.fullmatch(r'[1-9]\d{3}')]
    for c in ['o', 'h', 'l', 'c', 'vol', 'chg', 'value']:
        if c in d: d[c] = pd.to_numeric(d[c].astype(str).str.replace(',', ''), errors='coerce')
    d['date'] = pd.to_datetime(d.date)
    return d.drop_duplicates(['code', 'date'], keep='last').sort_values(['code', 'date']).reset_index(drop=True)

def _base(d):
    d = d.sort_values(['code', 'date']).reset_index(drop=True).copy()
    prev = d.c - d.chg
    d['ret'] = np.where((prev > 0) & d.c.notna(), d.chg / prev, np.nan)
    d.loc[d.ret.abs() > 0.105, 'ret'] = np.nan
    d['dirty'] = d.ret.isna()
    g = d.groupby('code', sort=False)
    d['adj'] = np.exp(g.ret.transform(lambda s: np.log1p(s.fillna(0)).cumsum()))
    d['vavg20'] = g.vol.transform(lambda s: s.shift(1).rolling(20, min_periods=15).mean())
    d['val20'] = g.value.transform(lambda s: s.rolling(20, min_periods=15).mean())
    d['dirtyL'] = g.dirty.transform(lambda s: s.astype(float).rolling(60, min_periods=1).max())
    return d

def sig_box(d, box):
    x = box.scan(d.sort_values(['code', 'date']).reset_index(drop=True).copy())
    return set(zip(x.code, x.date))

def sig_nzi(d):
    d = _base(d); g = d.groupby('code', sort=False)
    d['hi250'] = g.adj.transform(lambda s: s.shift(1).rolling(250, min_periods=250).max())
    d['brk'] = (d.adj > d.hi250) & (d.vol >= 1.5 * d.vavg20)
    ok = (d.c >= 10) & (d.val20 >= 2e7) & (d.dirtyL == 0)
    out = set()
    for c, s in d.groupby('code', sort=False):
        a = s.adj.values; b = s.brk.values; dt = s.date.values; okv = ok.loc[s.index].values; n = len(s); i = 0
        while i < n:
            if not b[i]: i += 1; continue
            H = a[i]; Hi = i; j = i + 1; got = None
            while j < n and j - i <= 60:
                if a[j] > H:
                    rest = j - Hi - 1
                    lo = a[Hi + 1:j].min() if rest > 0 else H
                    if 3 <= rest <= 30 and lo >= 0.85 * H and lo < H: got = j; break
                    H = a[j]; Hi = j
                j += 1
            if got is not None:
                if okv[got]: out.add((c, pd.Timestamp(dt[got])))
                i = max(got + 1, got + 20)
            else:
                i = j if j > i else i + 1
    return out

def sig_stack(d):
    d = _base(d); g = d.groupby('code', sort=False)
    for n in [5, 10, 20, 60]:
        d[f'ma{n}'] = g.adj.transform(lambda s, n=n: s.rolling(n, min_periods=n).mean())
    d['r20'] = g.adj.pct_change(20, fill_method=None)
    mk = d.groupby('date').ret.mean().fillna(0)           # 用全市場平均當大盤（檢查用）
    ix = np.exp(np.log1p(mk).cumsum()); tr20 = ix.pct_change(20)
    d['rs20'] = (d.r20 - d.date.map(tr20)) * 100
    m = (d.rs20 >= 10) & (d.ma5 > d.ma10) & (d.ma10 > d.ma20) & (d.ma20 > d.ma60) & (d.vol >= 2 * d.vavg20) & (d.dirtyL == 0)
    x = d[m]; return set(zip(x.code, x.date))

def sig_bad(d):
    """故意錯：今天收盤 < 明天收盤 就當訊號（偷看明天）。"""
    d = _base(d); g = d.groupby('code', sort=False)
    d['nxt'] = g.adj.shift(-1)
    x = d[(d.nxt > d.adj * 1.03) & (d.dirtyL == 0)]; return set(zip(x.code, x.date))

def scramble(d, T, seed):
    """T 之後每檔換成亂數走勢（T 當天和之前一格不動）。"""
    rng = np.random.default_rng(seed); d = d.sort_values(['code', 'date']).reset_index(drop=True).copy()
    after = d.date > T
    for c, idx in d[after].groupby('code').groups.items():
        idx = np.array(sorted(idx))
        before = d.index[(d.code == c) & (~after)]
        last = d.at[before[-1], 'c'] if len(before) else d.at[idx[0], 'c']
        if not np.isfinite(last) or last <= 0: last = 50.0
        r = np.clip(rng.normal(0.002, 0.03, len(idx)), -0.095, 0.095)
        c_ = last * np.cumprod(1 + r); p_ = np.r_[last, c_[:-1]]
        tick = np.where(c_ < 50, 0.05, 0.5)
        c_ = np.round(c_ / tick) * tick; chg = c_ - p_
        vol = np.abs(rng.normal(1, 0.6, len(idx))) * max(np.nanmedian(d.loc[before[-60:], 'vol']) if len(before) else 1000, 1)
        d.loc[idx, 'c'] = c_; d.loc[idx, 'chg'] = chg; d.loc[idx, 'o'] = p_
        d.loc[idx, 'h'] = np.maximum(p_, c_) * 1.01; d.loc[idx, 'l'] = np.minimum(p_, c_) * 0.99
        d.loc[idx, 'vol'] = vol; d.loc[idx, 'value'] = c_ * vol * 1000
    return d

def check(d, fns, cuts):
    res = []
    for name, fn in fns:
        full = fn(d)
        for k, T in enumerate(cuts):
            a = {s for s in full if s[1] <= T}
            b = {s for s in fn(scramble(d, T, 100 + k)) if s[1] <= T}
            diff = a ^ b
            res.append(dict(訊號=name, 切點=T.date(), 切點前訊號數=len(a), 不一致=len(diff),
                            結果='通過' if not diff else '❌偷看未來', 例子=';'.join(f'{c}@{t.date()}' for c, t in sorted(diff)[:3])))
    return pd.DataFrame(res)

def fake(n_codes=40, n_days=1300, seed=1):
    rng = np.random.default_rng(seed); dates = pd.bdate_range('2021-01-04', periods=n_days); rows = []
    for i in range(n_codes):
        c0 = rng.uniform(20, 200); r = rng.normal(0.0005, 0.025, n_days)
        r[rng.integers(300, n_days - 100, 3)] += 0.08          # 製造幾次突破
        r = np.clip(r, -0.095, 0.095); c = c0 * np.cumprod(1 + r); p = np.r_[c0, c[:-1]]
        vol = np.abs(rng.normal(3000, 1500, n_days)) * (1 + 3 * (r > 0.05))
        rows.append(pd.DataFrame(dict(code=str(1101 + i), name=f'假{i}', date=dates, o=p, h=np.maximum(p, c) * 1.01,
                                      l=np.minimum(p, c) * 0.99, c=c, chg=c - p, vol=vol, value=c * vol * 1000)))
    return pd.concat(rows, ignore_index=True)

def main():
    box, bp = _load_box()
    if '--selftest' in sys.argv:
        d = fake(); print('自我測試：假資料', d.code.nunique(), '檔', d.date.min().date(), '～', d.date.max().date())
    else:
        d = load(sys.argv[1]); print('真資料', d.code.nunique(), '檔', d.date.min().date(), '～', d.date.max().date())
    days = np.sort(d.date.unique()); n = len(days)
    cuts = [pd.Timestamp(days[int(n * q)]) for q in (0.55, 0.75, 0.9)]
    fns = [('3年箱子突破', lambda x: sig_box(x, box)), ('N字', sig_nzi), ('多層疊加價格層', sig_stack), ('故意錯的版本', sig_bad)]
    r = check(d, fns, cuts)
    print('box_scan 來源：', bp); print(r.to_string(index=False))
    good = r[r.訊號 != '故意錯的版本']; bad = r[r.訊號 == '故意錯的版本']
    ok = (good.結果 == '通過').all() and (bad.結果 != '通過').all()
    print('總結：', '✅ 檢查程式有效，三支回測都沒偷看未來' if ok else '❌ 有問題，見上表')
    out = os.path.join(os.getcwd(), '偷看未來檢查結果.csv'); r.to_csv(out, index=False, encoding='utf-8-sig'); print('→', out)
    return 0 if ok else 1

if __name__ == '__main__':
    sys.exit(main())
