#!/usr/bin/env python3
"""老師推薦：算「幾位老師看多」、N 字線型、開始飆漲，給看板和提醒用。

尾大師 12/18 22:03：於晨、Vic（黎志建）等老師一樣有推薦的，要特別標記；
線型到他要的那種（N 字：突破新高→休息整理→再突破）或開始飆漲時要特別提醒。

用法：
  python3 -I scripts/teacher_picks.py <老師推薦.csv> <日線資料夾，可多個用 ; 隔開> <輸出 老師推薦訊號.csv> [日期 YYYY-MM-DD]
      [--stf 股期保證金_最新.csv] [--rev 月營收_合併_含可用日.csv.gz]
  --stf：標「有股期」（尾大師 12/18 22:07：主要做股票期貨），有股期的排前面、優先提醒。
  --rev：附最新一期月營收年增率（只用「可用日」≤ 今天的月份，不偷看）。
  日線資料夾內所有 *.csv（全市場日線_YYYY_MM.csv、全市場日線_YYYYMMDD.csv），欄位 code,name,date,o,h,l,c,vol,chg。
  至少要有最近約 320 個交易日（一年新高要 250 天，再加 60 天找突破）。

老師推薦.csv 欄位：日期,來源,代號,名稱,看法（看多／中性／看空）,說法,出處
  - 只算最近 90 天內的推薦；同一位老師同一檔只算一次，以最新一次的看法為準。
  - 看多老師數 ≥2 ＝「特別推薦」（⭐）。

條件（和 12/18 N 字十年回測同一套定義，回測審核檔 N字突破休息再突破_十年回測審核_20261218.md）：
  - 突破：還原收盤 > 前 250 個交易日最高，且當天量 ≥ 20 日均量 1.5 倍。
  - 休息：突破後最高點之後 3～30 個交易日沒有再創高，這段最低收盤 ≥ 最高點 × 0.85。
  - 再突破（N字成立）：收盤 > 這波最高點。
  - 休息中（等再突破）：突破後還在休息、天數 ≤30、回檔 ≤15%；列出「再突破價」＝這波最高收盤。
  - 開始飆漲：當天漲幅 ≥5% 且成交量 ≥ 20 日均量 2 倍。
  還原收盤用每日漲跌 chg÷昨收 連乘；單日 |報酬|>10.5% 當成不乾淨，該檔該段不判斷。
看法「提及」＝影片講到、沒明說看多或看空，不算進看多老師數，但一樣判斷線型、會提醒。
輸出欄：日期,代號,名稱,有股期,看多老師數,看多老師,看空老師,最近推薦日,特別推薦,線型狀態,再突破價,今日收盤,今日漲跌%,量比,開始飆漲,提醒
"""
import sys, os, glob, csv, datetime
import pandas as pd, numpy as np

DAYS = 90

def picks(path, today):
    rows = list(csv.DictReader(open(path, encoding='utf-8-sig')))
    last = {}
    for r in rows:
        try: d = datetime.date.fromisoformat(r['日期'].strip())
        except ValueError: continue
        if (today - d).days > DAYS or d > today: continue
        k = (r['代號'].strip(), r['來源'].strip())
        if k not in last or d >= last[k][0]: last[k] = (d, r)
    out = {}
    for (code, src), (d, r) in last.items():
        o = out.setdefault(code, {'名稱': r['名稱'].strip(), 'bull': [], 'bear': [], 'mid': [], 'last': d, 'say': []})
        o['say'].append('%s（%s）%s' % (src, r['看法'].strip(), r.get('說法', '').strip()))
        v = r['看法'].strip()
        (o['bull'] if v == '看多' else o['bear'] if v == '看空' else o['mid']).append(src)
        o['last'] = max(o['last'], d)
    return out

def load(dirs, codes):
    fs = []
    for d in dirs.split(';'): fs += glob.glob(os.path.join(d.strip(), '*.csv'))
    use = ['code', 'name', 'date', 'c', 'vol', 'chg']
    parts = []
    for f in sorted(fs):
        x = pd.read_csv(f, encoding='utf-8-sig', dtype={'code': str}, usecols=lambda c: c in use)
        x['code'] = x.code.astype(str).str.strip()
        parts.append(x[x.code.isin(codes)])
    d = pd.concat(parts, ignore_index=True)
    for c in ['c', 'vol', 'chg']: d[c] = pd.to_numeric(d[c], errors='coerce')
    d['date'] = pd.to_datetime(d.date)
    return d.drop_duplicates(['code', 'date'], keep='last').sort_values(['code', 'date']).reset_index(drop=True)

def nstate(s):
    """回傳 (狀態, 再突破價) ；只看最後一天。"""
    s = s.reset_index(drop=True).copy()
    # 個別日子漲跌欄空白（例：群聯 12/15 檔案缺 chg）就用前一天收盤補；補完單日超過 ±10.5% 仍當不乾淨
    s['chg'] = s.chg.fillna(s.c - s.c.shift(1))
    prev = s.c - s.chg
    ret = np.where((prev > 0) & s.c.notna(), s.chg / prev, np.nan)
    ret = pd.Series(ret)
    dirty = ret.isna() | (ret.abs() > 0.105)
    adj = np.exp(np.log1p(ret.where(~dirty, 0)).cumsum()).values
    vavg = s.vol.shift(1).rolling(20, min_periods=20).mean().values
    hi250 = pd.Series(adj).shift(1).rolling(250, min_periods=250).max().values
    n = len(s); last = n - 1
    if n < 260 or dirty.iloc[-60:].any(): return ('資料不足', None)
    brk = (adj > hi250) & (s.vol.values >= 1.5 * vavg)
    # 從最後 90 天內最近一次突破往後走，看今天在哪個階段
    st, px = '沒有', None
    i = max(250, n - 90)
    while i <= last:
        if not brk[i]: i += 1; continue
        H, Hi, j = adj[i], i, i + 1
        while j <= last and j - i <= 60:
            if adj[j] > H:
                rest = j - Hi - 1
                lo = adj[Hi + 1:j].min() if rest > 0 else H
                if 3 <= rest <= 30 and lo >= 0.85 * H:
                    if j == last: return ('N字成立', s.c.iloc[Hi])
                    break
                H, Hi = adj[j], j
            j += 1
        if j > last and j - i <= 61:
            rest = last - Hi
            lo = adj[Hi + 1:last + 1].min() if rest > 0 else H
            if Hi == last: st, px = '剛突破新高', s.c.iloc[Hi]
            elif rest <= 30 and lo >= 0.85 * H: st, px = '休息中' if rest >= 3 else '剛突破新高', s.c.iloc[Hi]
            else: st, px = '沒有', None
            return (st, px)
        i = j if j > i else i + 1
    return (st, px)

def stf_codes(path):
    if not path: return None
    return {(r.get('代號') or '').strip() for r in csv.DictReader(open(path, encoding='utf-8-sig')) if (r.get('代號') or '').strip()}

def rev_latest(path, codes, today):
    if not path: return {}
    import gzip, io
    fh = io.TextIOWrapper(gzip.open(path), encoding='utf-8-sig') if path.endswith('.gz') else open(path, encoding='utf-8-sig')
    out = {}
    lim = int(today.strftime('%Y%m%d'))
    for r in csv.DictReader(fh):
        c = (r.get('代號') or '').strip()
        if c not in codes: continue
        try: ok = int(float(r.get('可用日（回測用）') or 0)) <= lim
        except ValueError: ok = False
        if ok and (c not in out or r['年月'] > out[c][0]): out[c] = (r['年月'], r.get('年增率%', ''))
    return out

def main(pf, dirs, outp, day=None, stf=None, rev=None):
    today = datetime.date.fromisoformat(day) if day else datetime.date.today()
    P = picks(pf, today)
    S = stf_codes(stf); R = rev_latest(rev, set(P), today)
    d = load(dirs, set(P))
    d = d[d.date <= pd.Timestamp(today)]
    rows = []
    for code, p in P.items():
        s = d[d.code == code]
        st, px, c, pct, vr, boom = '沒有資料', None, None, None, None, False
        if len(s):
            st, px = nstate(s)
            c = s.c.iloc[-1]; ch = s.chg.iloc[-1]
            if ch != ch and len(s) > 1: ch = c - s.c.iloc[-2]
            prev = c - ch
            pct = round(ch / prev * 100, 2) if prev > 0 else None
            va = s.vol.iloc[-21:-1].mean() if len(s) > 21 else None
            vr = round(s.vol.iloc[-1] / va, 2) if va else None
            boom = bool(pct is not None and vr is not None and pct >= 5 and vr >= 2)
            if s.date.iloc[-1].date() != today: st = '今日無資料'; boom = False
        sp = len(p['bull']) >= 2
        alert = []
        if st == 'N字成立': alert.append('N字再突破')
        if boom: alert.append('開始飆漲')
        rv = R.get(code)
        rows.append({'日期': today.isoformat(), '代號': code, '名稱': p['名稱'], '有股期': '' if S is None else ('有' if code in S else '沒有'), '看多老師數': len(p['bull']), '看多老師': '、'.join(sorted(p['bull'])),
                     '看空老師': '、'.join(sorted(p['bear'])), '最近推薦日': p['last'].isoformat(), '特別推薦': '是' if sp else '',
                     '線型狀態': st, '再突破價': '' if px is None else px, '今日收盤': '' if c is None else c,
                     '今日漲跌%': '' if pct is None else pct, '量比': '' if vr is None else vr,
                     '開始飆漲': '是' if boom else '', '提醒': '、'.join(alert),
                     '營收年月': rv[0] if rv else '', '營收年增%': rv[1] if rv else '', '老師說法': '；'.join(p['say'])})
    rows.sort(key=lambda r: (r['有股期'] != '有', -r['看多老師數'], r['代號']))
    with open(outp, 'w', encoding='utf-8-sig', newline='') as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0].keys())); w.writeheader(); w.writerows(rows)
    return rows

if __name__ == '__main__':
    a = sys.argv[1:]; kw = {}
    for f in ('--stf', '--rev'):
        if f in a: i = a.index(f); kw[f[2:]] = a[i + 1]; del a[i:i + 2]
    if len(a) < 3: print(__doc__); sys.exit(1)
    for r in main(*a[:4], **kw):
        print(r['代號'], r['名稱'], r['有股期'], r['看多老師數'], r['看多老師'], '|', r['線型狀態'], r['再突破價'], '|', r['今日漲跌%'], r['量比'], r['提醒'], '| 營收', r['營收年月'], r['營收年增%'])
