#!/usr/bin/env python3
"""FinMind 第二來源核對（尾大師 12/18 22:22 選卡批准，方法見 20261218_三項方法草案_待批准.md 第 1 項）。
只用 Python 內建 urllib，不安裝任何套件；不註冊、不帶 token（免費額度，限速時自動等）。

用法：
  python -I finmind_check.py <我們的月營收.csv> <股期保證金_最新.csv> <輸出資料夾> [--ym 2026-11] [--inst-days 5] [--inst-n 30]
  月營收.csv 要有 代號、年月、營收 三欄（欄名可為 code/ym/rev）。
做什麼：
  1. 月營收：有股期的個股全部，向 FinMind TaiwanStockMonthRevenue 取 --ym 那個月，跟我們的檔逐檔比。
     單位自動判斷（元／千元：用中位數比值），差異 0（換算後完全相等）才算對得上。
  2. 三大法人：抽 --inst-n 檔有股期個股（固定亂數種子，可重現），取最近 --inst-days 個交易日
     TaiwanStockInstitutionalInvestorsBuySell，存成 FinMind_法人.csv（外資、投信、自營商買賣超股數），
     由執行的人跟 T86 原檔逐欄比（T86 欄位格式在小主機程式裡）。
輸出：FinMind核對_月營收.csv、FinMind_法人.csv、FinMind核對摘要.md
"""
import sys, os, csv, json, time, random, argparse, urllib.request, urllib.parse
API = 'https://api.finmindtrade.com/api/v4/data'

def get(dataset, sid, start, end=None):
    q = {'dataset': dataset, 'data_id': sid, 'start_date': start}
    if end: q['end_date'] = end
    url = API + '?' + urllib.parse.urlencode(q)
    for t in range(6):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'stock-check/1.0'}), timeout=30) as r:
                j = json.load(r)
            if j.get('status') == 200: return j.get('data', [])
            if j.get('status') in (402, 429): print('限速，等 60 秒', file=sys.stderr); time.sleep(60); continue
            print('FinMind 回', j.get('status'), j.get('msg'), sid, file=sys.stderr); return None
        except Exception as e:
            print('連線失敗', sid, e, file=sys.stderr); time.sleep(5 * (t + 1))
    return None

def rd(p):
    with open(p, encoding='utf-8-sig') as f: return list(csv.DictReader(f))

def pick(r, *names):
    for n in names:
        if n in r and r[n] not in (None, ''): return r[n].strip()
    return ''

def main():
    ap = argparse.ArgumentParser(); ap.add_argument('rev'); ap.add_argument('fut'); ap.add_argument('out')
    ap.add_argument('--ym', default='2026-11'); ap.add_argument('--inst-days', type=int, default=5); ap.add_argument('--inst-n', type=int, default=30)
    a = ap.parse_args(); os.makedirs(a.out, exist_ok=True)
    fut = sorted({pick(r, '代號', 'code') for r in rd(a.fut)} - {''})
    ym = a.ym.replace('-', '')[:6]
    ours = {}
    for r in rd(a.rev):
        if pick(r, '年月', 'ym', '營收年月').replace('-', '')[:6] == ym:
            v = pick(r, '營收', 'rev', '當月營收').replace(',', '')
            try: ours[pick(r, '代號', 'code')] = float(v)
            except ValueError: pass
    y, m = int(ym[:4]), int(ym[4:])
    nxt = f'{y + (m == 12)}-{(m % 12) + 1:02d}-01'
    rows = []
    for i, sid in enumerate(fut):
        data = get('TaiwanStockMonthRevenue', sid, nxt, nxt[:8] + '28')
        fm = None
        if data:
            for x in data:
                if int(x.get('revenue_year', 0)) == y and int(x.get('revenue_month', 0)) == m: fm = float(x['revenue'])
        rows.append(dict(代號=sid, 我們=ours.get(sid), FinMind=fm))
        if i % 50 == 49: print('月營收', i + 1, '/', len(fut), file=sys.stderr)
        time.sleep(0.3)
    both = [r for r in rows if r['我們'] and r['FinMind']]
    ratios = sorted(r['FinMind'] / r['我們'] for r in both)
    unit = 1.0
    if ratios:
        med = ratios[len(ratios) // 2]; unit = 1000.0 if 500 < med < 2000 else 1.0
    for r in rows:
        if r['我們'] is None or r['FinMind'] is None: r['結果'] = '缺：' + ('我們沒有' if r['我們'] is None else 'FinMind 沒有')
        else:
            r['我們換算元'] = r['我們'] * unit; diff = r['FinMind'] - r['我們換算元']
            r['差異元'] = diff; r['結果'] = '對得上' if abs(diff) < 0.5 * unit else '不一致'
    with open(os.path.join(a.out, 'FinMind核對_月營收.csv'), 'w', newline='', encoding='utf-8-sig') as f:
        w = csv.DictWriter(f, fieldnames=['代號', '我們', '我們換算元', 'FinMind', '差異元', '結果']); w.writeheader(); w.writerows(rows)
    ok = sum(r['結果'] == '對得上' for r in rows); bad = [r['代號'] for r in rows if r['結果'] == '不一致']
    miss = [r['代號'] + r['結果'][1:] for r in rows if r['結果'].startswith('缺')]
    # 法人
    random.seed(20261218); samp = sorted(random.sample(fut, min(a.inst_n, len(fut))))
    end = time.strftime('%Y-%m-%d'); start = time.strftime('%Y-%m-%d', time.localtime(time.time() - 14 * 86400))
    inst = []
    for sid in samp:
        data = get('TaiwanStockInstitutionalInvestorsBuySell', sid, start, end) or []
        for x in data: inst.append(dict(代號=sid, 日期=x['date'], 身分=x['name'], 買=x['buy'], 賣=x['sell'], 買賣超=int(x['buy']) - int(x['sell'])))
        time.sleep(0.3)
    days = sorted({r['日期'] for r in inst})[-a.inst_days:]
    inst = [r for r in inst if r['日期'] in days]
    with open(os.path.join(a.out, 'FinMind_法人.csv'), 'w', newline='', encoding='utf-8-sig') as f:
        w = csv.DictWriter(f, fieldnames=['代號', '日期', '身分', '買', '賣', '買賣超']); w.writeheader(); w.writerows(inst)
    rate = ok / len(both) * 100 if both else 0
    md = [f'# FinMind 第二來源核對｜{time.strftime("%Y-%m-%d %H:%M")}',
          f'月營收 {a.ym}：有股期 {len(fut)} 檔，兩邊都有 {len(both)} 檔，對得上 {ok} 檔（{rate:.1f}%），單位判斷：我們的檔是{"千元" if unit == 1000 else "元"}。',
          f'不一致 {len(bad)} 檔：{"、".join(bad) or "無"}（要用公開資訊觀測站當第三方裁定）',
          f'缺資料 {len(miss)} 檔：{"、".join(miss[:40]) or "無"}',
          f'三大法人：抽 {len(samp)} 檔（{"、".join(samp)}），最近 {len(days)} 個交易日 {days[0] if days else "-"}～{days[-1] if days else "-"}，共 {len(inst)} 列 → FinMind_法人.csv，待和 T86 逐欄比。',
          '來源：FinMind 開放資料 api.finmindtrade.com（TaiwanStockMonthRevenue、TaiwanStockInstitutionalInvestorsBuySell）']
    open(os.path.join(a.out, 'FinMind核對摘要.md'), 'w', encoding='utf-8').write('\n\n'.join(md) + '\n')
    print('\n'.join(md))

if __name__ == '__main__':
    main()
