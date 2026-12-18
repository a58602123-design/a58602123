#!/usr/bin/env python3
"""把每日報告資料（Drive 每日報告資料/YYYYMMDD）轉成公開選股網頁用的 board/data/latest.json。

用法：python3 scripts/build_board.py <輸入資料夾> <YYYYMMDD>
輸入資料夾裡放（檔名固定，從 Drive 讀出後存成 UTF-8）：
  收盤.csv、大盤開關.csv、多頭雙榜.csv、搜股2.csv（可無）、空頭.csv（空頭分析總表轉成的 CSV，可無）、
  看板指標.csv（小主機產的技術/籌碼/基本面指標，可無；沒有時網頁那些欄顯示「—」）
  箱子突破.csv（3 年箱子突破訊號，代號,名稱,訊號日,訊號收盤,箱頂,箱底；可無）
  長抱60日.csv 或 長抱60日_YYYYMMDD.csv（先基本面再線型，日期,代號,名稱,有股期,線型,基本面說明,大盤,收盤；可無）
  營收月表.csv（revenue_signal.py 一起寫，全部股票當月營收年增、月增；可無）
  營收訊號.csv（scripts/revenue_signal.py 從月營收檔算的 R1＋R2A＋R3 三條全中名單，可無）
  老師推薦.csv（日期,來源,代號,名稱,看法,說法,出處；輸入資料夾沒有就讀 repo 的 data/老師推薦.csv）
  老師推薦訊號.csv（scripts/teacher_picks.py 產的 N 字線型狀態；可無，沒有就只標老師數、盤中照漲幅量比判斷開始飆漲）
  新資訊圖/（重點圖 YYYYMMDD_來源_主題_重點圖.png；新資訊頁用，可無；見 scripts/build_feed.py）
  股期.csv（Drive 每日報告資料 最上層 股期保證金_最新.csv；各組分兩排：有股票期貨在前、沒有的放第二排 noStf）
  twse.csv、tpex.csv（小主機抓的上市、上櫃全市場收盤，欄位 code,name,o,h,l,c,chg,vol；可無）
持股資料一律不讀、不輸出。

防呆（2026-12-14 起）：
  - 名單裡不是股票代號的列（例如「（今日無，不湊數）」）不當成股票，改成族群的備註。
  - 選股名單、族群裡缺收盤或漲跌的股票，用 twse.csv／tpex.csv 補（只補空的欄位）。
  - 補完還缺的，列進輸出的 missing，網頁標「收盤資料未到」，並在終端機印警告。

每次寫完 latest.json 都會存一份到 board/data/hist/YYYY-MM-DD.json（網頁選日期看以前的看板用）；
只把新的看板指標套進已產好的 latest.json：python3 scripts/build_board.py --ind board/data/latest.json <看板指標.csv>
手動改過 latest.json 後補存：python3 scripts/build_board.py --archive board/data/latest.json

只修一份已產好的 latest.json（不重跑整份）：
  python3 scripts/build_board.py --patch <latest.json> <放 twse.csv、tpex.csv 的資料夾>
"""
import glob, csv, json, sys, os, re, datetime

def rd(path):
    if not os.path.exists(path):
        return []
    with open(path, encoding='utf-8-sig') as f:
        rows = list(csv.DictReader(f))
    out = []
    for r in rows:
        out.append({(k or '').strip().replace('\\', ''): (v or '').strip().replace('\\', '') for k, v in r.items()})
    return out

def short_from_md(path):
    """空頭分析_YYYYMMDD.md 的「| 標的 | 總分 | 技術面 | 籌碼面 | 法人面 | 基本面 | 新聞面 |」總表。"""
    if not os.path.exists(path):
        return []
    out, on = [], False
    for line in open(path, encoding='utf-8-sig'):
        t = line.strip().replace('\\', '')
        if t.startswith('| 標的'):
            on = True; continue
        if not on: continue
        if not t.startswith('|'): break
        cells = [c.strip() for c in t.strip('|').split('|')]
        if len(cells) < 6 or set(cells[0]) <= set('-: '): continue
        code, _, name = cells[0].partition(' ')
        out.append({'代號': code, '名稱': name, '總分': cells[1], '技術面': cells[2], '籌碼面': cells[3], '法人面': cells[4], '基本面': cells[5], '新聞面': cells[6] if len(cells) > 6 else ''})
    return out

CODE_RE = re.compile(r'^[0-9]{4}[0-9A-Z]{0,2}$')
def is_code(c):
    return bool(CODE_RE.match((c or '').strip()))

def note_of(c):
    return re.sub(r'^[（(]|[）)]$', '', (c or '').strip())

def add_note(old, board, c):
    # 名單檔裡「（今日無，不湊數）」這類列不是股票，改成群組註記，並寫明是哪一榜
    b = (board or '').strip()
    t = (b + '榜：' if b else '') + note_of(c)
    return t if not old else (old if t in old else old + '；' + t)

def join_note(old, t):
    return t if not old else old + '；' + t

def num(v):
    if v is None: return None
    v = str(v).replace(',', '').replace('+', '').replace('%', '').strip()
    if v in ('', '-', '—', 'nan', 'None'): return None
    try: return float(v)
    except ValueError: return None

GROUP_COLORS = {'NAND': '#3b6fd8', 'PCB材料': '#d9822b', 'PCB板廠': '#c0504d', 'CPO': '#7a4fc9', 'TPU': '#1f9a8a'}

# 只留正式新聞：論壇貼文（CMoney 股市爆料同學會）、個股報價／概覽頁一律不放
NOT_NEWS_URL = re.compile(r'cmoney\.tw/forum/|/quote/|cmoney\.tw/finance/|tw\.stock\.yahoo\.com/quote')
NOT_NEWS_TITLE = re.compile(r'股市爆料同學會|即時報價|股價走勢|個股概覽|討論區|爆料')
def not_news(r):
    return bool(NOT_NEWS_URL.search(r.get('連結', '')) or NOT_NEWS_TITLE.search(r.get('標題', '')))


def apply_ind(stocks, market, ind):
    """看板指標.csv 的技術、籌碼、基本面欄位寫進各股（和 TAIEX、TPEx）。"""
    # 指標檔：技術、籌碼、基本面
    F = {'close': '收盤', 'pct': '漲跌%', 'vr': '量比', 'ma5': 'MA5', 'ma20': 'MA20', 'ma60': 'MA60', 'ma240': 'MA240',
         'ytd': '今年以來%', 'offHigh': '距一年高點%', 'r20': '近20日漲幅%', 'f5': '外資5日', 'i5': '投信5日', 'd5': '自營5日',
         'm5': '融資5日增減', 'pe': '本益比', 'pb': '股價淨值比', 'dy': '殖利率%', 'revYoY': '月營收年增%', 'revCumYoY': '累計營收年增%',
         'gm': '毛利率%', 'om': '營益率%', 'eps': '今年累計EPS', 'epsYoY': 'EPS年增%', 'mcap': '市值',
         'gmLY': '去年同期毛利率', 'omLY': '去年同期營益率', 'eps4q': '近四季EPS', 'pe5y': '近五年本益比中位數',
         'turn': '週轉率', 'tv': '成交值', 'dt': '當沖率', 'fT': '外資今日', 'iT': '投信今日', 'dT': '自營今日',
         'hi20': '近20日最高收盤', 'lo20': '近20日最低收盤', 'adv': '上漲家數', 'dec': '下跌家數', 'lu': '漲停家數', 'ld': '跌停家數'}
    TXT = {'disp': '注意處置', 'dispEnd': '處置迄日', 'conf': '法說會日期'}
    def pick(row, label):
        for k in row:
            if k.startswith(label): return row[k]
        return None
    for code, row in ind.items():
        tgt = market.get(code) if code in ('TAIEX', 'TPEx') else stocks.get(code)
        if tgt is None: continue
        for key, label in F.items():
            v = num(pick(row, label))
            if v is not None and (tgt.get(key) is None or key not in ('close', 'pct') or (key == 'pct' and tgt.get('pctNote'))):
                tgt[key] = v
                if key == 'pct' and tgt.get('pctNote'): tgt['pctNote'] = '除權息日，漲跌照官方參考價計算'
        for key, label in TXT.items():
            v = (pick(row, label) or '').strip()
            if key == 'disp' and v not in ('注', '處', '候'): v = ''
            if key in ('dispEnd', 'conf') and not re.match(r'^\d{4}-\d{2}-\d{2}$', v): v = ''
            if v: tgt[key] = v
        rm = pick(row, '營收月份')
        if rm: tgt['revMonth'] = rm
        wk = pick(row, '近一年週收盤')
        if wk: tgt['spark'] = [float(x) for x in wk.split('|') if num(x) is not None]
        if not tgt.get('market') and row.get('市場'): tgt['market'] = row['市場']



def derive(stocks, market):
    """站上均線、離月線這些由收盤和均線算出來的欄位。"""
    for s in list(stocks.values()) + [v for k, v in market.items() if k in ('TAIEX', 'TPEx')]:
        c = s.get('close')
        for k in ('ma20', 'ma60', 'ma240'):
            if c is not None and s.get(k) is not None:
                s[k.replace('ma', 'up')] = c >= s[k]
        if c is not None and s.get('ma20'):
            s['offMa20'] = round((c / s['ma20'] - 1) * 100, 2)



def reind(path, csv_path):
    """只把新的看板指標.csv 重新套進已產好的 latest.json（12/18：箱子突破、營收訊號的股票補上技術、籌碼、基本面）。"""
    with open(path, encoding='utf-8') as f: d = json.load(f)
    ind = {r['代號']: r for r in rd(csv_path) if r.get('代號')}
    apply_ind(d['stocks'], d['market'], ind)
    derive(d['stocks'], d['market'])
    d['hasIndicators'] = d.get('hasIndicators') or bool(ind)
    miss = [c for g in d['groups'] for c in g['codes'] + g.get('noStf', []) if c not in ind and c in d['stocks']]
    with open(path, 'w', encoding='utf-8') as f: json.dump(d, f, ensure_ascii=False, separators=(',', ':'))
    print('指標套用 %d 檔；名單裡指標檔沒有的：%s' % (len(ind), sorted(set(miss)) or '無'))

def main(src, ymd):
    close = rd(os.path.join(src, '收盤.csv'))
    sw = rd(os.path.join(src, '大盤開關.csv'))
    dual = rd(os.path.join(src, '多頭雙榜.csv'))
    sg2 = rd(os.path.join(src, '搜股2.csv'))
    short = rd(os.path.join(src, '空頭.csv')) or short_from_md(os.path.join(src, '空頭分析.md'))
    ind = {r['代號']: r for r in rd(os.path.join(src, '看板指標.csv')) if r.get('代號')}
    # 12/18 22:43 尾大師：「新闻不用抓了，抓着也不是我想要看的。」→ 不讀看板消息／看板新聞，也不從空頭分析的新聞面補
    news_rows = []

    stocks, groups, order = {}, {}, []
    market = {}

    def base(code, name, mkt=''):
        s = stocks.setdefault(code, {'code': code, 'name': name, 'market': mkt})
        if name and not s.get('name'): s['name'] = name
        if mkt and not s.get('market'): s['market'] = mkt
        return s

    for r in close:
        code = r['代號']
        if r['類別'] == '指數':
            market[code] = {'name': r['名稱'], 'close': num(r['收盤']), 'chg': num(r['漲跌']), 'pct': num(r['漲跌%'])}
            continue
        s = base(code, r['名稱'], r['市場'])
        s['close'] = num(r['收盤']); s['chg'] = num(r['漲跌']); s['pct'] = num(r['漲跌%'])
        s['vol'] = num(r.get('成交量_張'))
        note = r.get('備註', '')
        if s['pct'] is None and note:
            m = re.search(r'（([+-]?[0-9.]+)%）', note)
            if m: s['pct'] = float(m.group(1)); s['pctNote'] = '官方不比價，改用與前一交易日收盤差'
        g = r['族群'] or '其他'
        if g not in groups:
            groups[g] = {'id': g, 'name': g, 'kind': 'industry', 'color': GROUP_COLORS.get(g, '#5b6573'), 'codes': []}
            order.append(g)
        groups[g]['codes'].append(code)

    if sw:
        r = sw[0]
        market['switch'] = {'state': r.get('大盤狀態'), 'season': r.get('季線'), 'on': r.get('開關'),
                            'ma20': num(r.get('加權MA20')), 'ma60': num(r.get('加權MA60')), 'r20': num(r.get('加權近20日漲幅%'))}

    # 多頭名單：多頭雙榜（現行版）＋搜股2，同一檔合併標籤
    if dual or sg2:
        g = {'id': '多頭名單', 'name': '多頭名單', 'kind': 'long', 'color': '#d93a3a', 'codes': []}
        for r in dual:
            if not is_code(r.get('代號')):
                if (r.get('代號') or '').strip(): g['note'] = add_note(g.get('note'), r.get('榜別'), r['代號'])
                continue
            s = base(r['代號'], r['名稱'])
            if s.get('close') is None: s['close'] = num(r['收盤'])
            s.setdefault('picks', []).append({'src': r['來源'], 'board': r['榜別'], 'rank': num(r['排名']), 'pattern': r['型態'],
                                               'score': num(r['R4分']), 'trigger': num(r['觸發／突破價']), 'stop': num(r['失效價']), 'vr': num(r['量比'])})
            if r['代號'] not in g['codes']: g['codes'].append(r['代號'])
        for r in sg2:
            code = r.get('代碼') or r.get('代號')
            if not is_code(code):
                if (code or '').strip(): g['note'] = add_note(g.get('note'), '搜股2 ' + (r.get('榜') or ''), code)
                continue
            s = base(code, r['名稱'])
            if not any(p['src'] == '搜股2' for p in s.get('picks', [])):
                s.setdefault('picks', []).append({'src': '搜股2', 'board': r['榜'], 'rank': num(r['排名']), 'pattern': r['型態'],
                                                   'score': num((r.get('總分') or '').split('/')[0]), 'trigger': num(r.get('突破價')), 'stop': num(r.get('失效價')), 'vr': num(r.get('量比'))})
            if code not in g['codes']: g['codes'].append(code)
        groups[g['id']] = g; order.insert(0, g['id'])

    if short:
        g = {'id': '空頭&狂飆', 'name': '空頭&狂飆', 'kind': 'short', 'color': '#1f9d55', 'codes': []}
        for r in short:
            if not is_code(r.get('代號')):
                if (r.get('代號') or '').strip(): g['note'] = note_of(r['代號'])
                continue
            s = base(r['代號'], r['名稱'])
            m = re.search(r'停損 ([0-9.]+)', r['技術面'])
            s['short'] = {'score': num(r['總分']), 'tech': r['技術面'], 'chip': r['籌碼面'], 'inst': r['法人面'], 'fund': r['基本面'],
                          'stop': float(m.group(1)) if m else None}
            g['codes'].append(r['代號'])
        groups[g['id']] = g; order.insert(1 if '多頭名單' in groups else 0, g['id'])

    # 12/17 22:48 尾大師選卡「加一頁，先監控」：營收訊號提前關注＝R1＋R2A＋R3 三條全中、有股票期貨的個股。
    # 營收訊號.csv 由 scripts/revenue_signal.py 每晚從月營收檔算（新月份營收公布齊了就自動換月）。
    revsig = rd(os.path.join(src, '營收訊號.csv'))
    if revsig:
        g = {'id': '營收訊號', 'name': '營收訊號提前關注', 'kind': 'revenue', 'color': '#b45309', 'codes': [],
             'month': revsig[0].get('營收年月', ''),
             'hold': '10 日', 'win': '十年勝率 48.8%／45.9%（訓練／驗證，大盤多頭才進），扣成本平均 +1.15%／+0.60%，贏隨便買 +0.52%／+0.10%'}
        for r in revsig:
            if not is_code(r.get('代號')): continue
            s = base(r['代號'], r['名稱'], r.get('市場', ''))
            if s.get('close') is None: s['close'] = num(r.get('收盤'))
            s['revsig'] = {'ym': r.get('營收年月', ''), 'yoy': num(r.get('年增率%')), 'mom': num(r.get('月增率%')), 'sur': num(r.get('驚喜分數'))}
            g['codes'].append(r['代號'])
        groups[g['id']] = g; order.insert(2 if '空頭&狂飆' in groups else 1, g['id'])

    # 12/18 20:43 尾大師：「3 年箱子突破、抱 60 日」也加進看板，註明持有天期、十年勝率。
    # 箱子突破.csv（代號,名稱,訊號日,訊號收盤,箱頂,箱底）：箱子＝前 750 交易日還原收盤最高÷最低−1 ≤80%，收盤突破箱頂；
    # 同一檔一年只算第一次。只列訊號日起還在 60 個交易日持有期內的（用 90 個日曆天近似）。
    box = rd(os.path.join(src, '箱子突破.csv'))
    if box:
        today = datetime.date(int(ymd[:4]), int(ymd[4:6]), int(ymd[6:8]))
        g = {'id': '箱子突破', 'name': '3年箱子突破', 'kind': 'box', 'color': '#6d28d9', 'codes': [],
             'hold': '60 日', 'win': '十年勝率 66.2%／64.2%（訓練／驗證），大盤多頭時 62.8%／69.0%；扣成本平均 +5.47%／+10.54%，隨便買 +5.24%／+5.27%；抱 3～10 日沒有優勢'}
        last = None
        for r in sorted(box, key=lambda r: r.get('訊號日', '')):
            if not is_code(r.get('代號')): continue
            try: d = datetime.date.fromisoformat(r['訊號日'])
            except ValueError: continue
            last = r
            if (today - d).days > 90 or d > today: continue
            s = base(r['代號'], r['名稱'])
            s['box'] = {'d': r['訊號日'], 'c': num(r.get('訊號收盤')), 'hi': num(r.get('箱頂')), 'lo': num(r.get('箱底'))}
            if r['代號'] not in g['codes']: g['codes'].append(r['代號'])
        if last: g['last'] = '%s %s（%s）' % (last['名稱'], last['代號'], last['訊號日'])
        groups[g['id']] = g; order.insert(3 if '營收訊號' in groups else 2, g['id'])

    # 12/19 06:35 尾大師選卡「2 進掃描」：「先基本面再線型、抱 60 日」進選股看板，標「長抱 60 日」。
    # 長抱60日.csv 或 長抱60日_YYYYMMDD.csv（空頭&狂飆每天收盤後產；日期,代號,名稱,有股期,線型,基本面說明,大盤,收盤）。
    # 基本面關：近 3 個月營收年增都 >0、平均 ≥15%、最新月創 11 個月新高；線型任一：N字／華固型／ANT型。只列 90 個日曆天內（約 60 個交易日持有期）。
    lp = os.path.join(src, '長抱60日.csv')
    if not os.path.exists(lp):
        cand = sorted(glob.glob(os.path.join(src, '長抱60日_*.csv')))
        lp = cand[-1] if cand else lp
    lrows = rd(lp)
    if os.path.exists(lp):  # 只有標題列（0 檔）也要顯示這一組，寫「今天 0 檔」
        today = datetime.date(int(ymd[:4]), int(ymd[4:6]), int(ymd[6:8]))
        g = {'id': '長抱60日', 'name': '長抱 60 日', 'kind': 'long60', 'color': '#0e7490', 'codes': [],
             'hold': '60 日', 'win': '十年勝率 61.1%／61.0%（訓練／驗證），扣成本平均 +12.8%／+15.6%，隨便買 54.6%／52.5%、+4.0%／+5.2%；最差 −61%，未測停損'}
        last = None
        for r in sorted(lrows, key=lambda r: r.get('日期', '')):
            if not is_code(r.get('代號')): continue
            try: d = datetime.date.fromisoformat(r['日期'])
            except ValueError: continue
            last = r
            if (today - d).days > 90 or d > today: continue
            s = base(r['代號'], r['名稱'])
            s['l60'] = {'d': r['日期'], 'trig': r.get('線型', ''), 'fund': r.get('基本面說明', ''), 'mkt': r.get('大盤', ''), 'c': num(r.get('收盤'))}
            if r['代號'] in g['codes']: g['codes'].remove(r['代號'])
            g['codes'].insert(0, r['代號'])  # 最新的排前面
        if last: g['last'] = '%s %s（%s）' % (last['名稱'], last['代號'], last['日期'])
        n_today = sum(1 for r in lrows if r.get('日期') == today.isoformat() and is_code(r.get('代號')))
        g['note'] = '今天 %d 檔' % n_today + ('' if g['codes'] else '，60 日持有期內也沒有')
        groups[g['id']] = g
        order.insert(order.index('箱子突破') + 1 if '箱子突破' in order else 2, g['id'])

    # 12/18 22:03 尾大師：於晨、Vic 等老師一樣有推薦的要特別標記（⭐）；線型到 N 字或開始飆漲要特別提醒。
    # 只算最近 90 天；同一位老師同一檔只算最新一次；看多老師 ≥2 位＝特別推薦。「提及」不算看多，但一樣列出、一樣判斷線型。
    tp = os.path.join(src, '老師推薦.csv')
    if not os.path.exists(tp): tp = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'data', '老師推薦.csv')
    trows = rd(tp)
    if trows:
        today = datetime.date(int(ymd[:4]), int(ymd[4:6]), int(ymd[6:8]))
        last = {}
        for r in trows:
            try: d = datetime.date.fromisoformat(r.get('日期', ''))
            except ValueError: continue
            if not is_code(r.get('代號')) or d > today or (today - d).days > 90: continue
            k = (r['代號'], r.get('來源', ''))
            if k not in last or r['日期'] >= last[k]['日期']: last[k] = r
        sig = {r['代號']: r for r in rd(os.path.join(src, '老師推薦訊號.csv')) if r.get('代號')}
        g = {'id': '老師推薦', 'name': '老師推薦', 'kind': 'teacher', 'color': '#c2410c', 'codes': [],
             'hold': '3～5 日',
             'win': 'N 字十年回測（訓練／驗證）5 日勝率 44%／48%，和隨便買差不多；抱 60 日 58%／63% 才明顯贏'}
        for (code, src_), r in sorted(last.items(), key=lambda kv: kv[1]['日期'], reverse=True):
            s = base(code, r.get('名稱', ''))
            rec = s.setdefault('rec', {'bull': [], 'bear': [], 'mid': [], 'items': []})
            v = r.get('看法', '')
            rec['bull' if v == '看多' else 'bear' if v == '看空' else 'mid'].append(src_)
            rec['items'].append({'d': r['日期'], 'src': src_, 'view': v, 't': r.get('說法', ''), 'from': r.get('出處', '')})
        for code, s in stocks.items():
            rec = s.get('rec')
            if not rec: continue
            rec['n'] = len(rec['bull'])
            x = sig.get(code)
            if x:
                rec['nz'] = x.get('線型狀態', ''); rec['nzPx'] = num(x.get('再突破價')); rec['nzDate'] = x.get('日期', '')
            if rec['bull'] or rec['mid']: g['codes'].append(code)
        g['codes'].sort(key=lambda c: (-stocks[c]['rec']['n'], c))
        if sig: g['sigDate'] = next(iter(sig.values())).get('日期', '')
        # 12/19 尾大師選卡「⭐ 旁邊標上可靠度」：老師可靠度.csv（來源,燈號,說明）
        rp = os.path.join(src, '老師可靠度.csv')
        if not os.path.exists(rp): rp = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'data', '老師可靠度.csv')
        g['rel'] = {r['來源']: {'light': r.get('燈號', ''), 't': r.get('說明', '')} for r in rd(rp) if r.get('來源')}
        groups[g['id']] = g; order.insert(0, g['id'])

    # 12/17 尾大師：選股名單（多頭名單、空頭&狂飆）只列有股票期貨的個股；21:39 追蹤族群（NAND、CPO…）也一樣。
    # 標的清單＝空頭&狂飆每日產的 股期保證金_最新.csv（期交所交易標的清單＋保證金），「代號」欄是標的證券代號。
    # 清單沒到就不濾，但在名單備註寫明，終端機也印警告（不用舊清單硬濾）。
    stf_rows = rd(os.path.join(src, '股期.csv'))
    stf = {r.get('代號') for r in stf_rows if r.get('代號')}
    for gid in list(groups):
        g = groups[gid]
        if not stf:
            g['note'] = join_note(g.get('note'), '股票期貨標的清單未到，今天沒有篩選')
            print('警告：股期.csv 沒有資料，%s 沒有篩選股票期貨' % gid, file=sys.stderr)
            continue
        drop = [c for c in g['codes'] if c not in stf]
        g['codes'] = [c for c in g['codes'] if c in stf]
        # 12/18 12:24 尾大師：「分第一排是有股票期货，第二排是没有股票期货…要注明」
        # → 沒有股期的不丟掉，放進 noStf，網頁在第二排標「沒有股票期貨」；平均、漲跌家數只算有股期的。
        if drop: g['noStf'] = drop
    # 每檔附當月營收年增、月增（營收月表.csv＝revenue_signal.py 從月營收檔算的全部股票；看板指標沒有的才補）
    for r in rd(os.path.join(src, '營收月表.csv')):
        s = stocks.get(r.get('代號'))
        if s is None: continue
        s['revM'] = {'ym': r.get('營收年月', ''), 'yoy': num(r.get('年增率%')), 'mom': num(r.get('月增率%'))}

    apply_ind(stocks, market, ind)

    fill_from_market(stocks, groups, src)

    derive(stocks, market)

    sources = [
        {'name': '收盤、漲跌', 'from': '證交所、櫃買中心每日收盤（每日報告 20:07 收盤回報）'},
        {'name': '大盤開關、多頭雙榜、搜股2、空頭&狂飆', 'from': '空頭&狂飆專用-Python 每日產出（證交所、櫃買中心資料計算）'},
    ]
    if trows:
        sources.append({'name': '老師推薦', 'from': '於晨都在、股市V他命（黎志建）YouTube；萬寶投顧研究部、價值股雷達 FB（講者觀點，日期與出處見個股頁）'})
    if news_rows:
        sources.append({'name': '消息面', 'from': '公開資訊觀測站重大訊息、各媒體新聞標題（每則附日期與來源）'})
    if ind:
        sources.append({'name': '均線、一年走勢、法人、融資、本益比、營收、毛利率、EPS',
                        'from': '證交所、櫃買中心、公開資訊觀測站（毛利率為今年前三季累計；融資 5 日算到前一交易日）'})
    out = {'date': f'{ymd[:4]}-{ymd[4:6]}-{ymd[6:]}', 'built': datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=8))).strftime('%Y-%m-%d %H:%M'),
           'hasIndicators': bool(ind), 'market': market, 'groups': [groups[g] for g in order], 'stocks': stocks, 'sources': sources}
    out['missing'] = check_missing(out)
    return out

def read_market(src):
    """小主機抓的全市場收盤：twse.csv（上市）、tpex.csv（上櫃），也接受 twse_YYYYMMDD.csv 這種檔名。"""
    m = {}
    if not src or not os.path.isdir(src):
        return m
    for fn in sorted(os.listdir(src)):
        low = fn.lower()
        if not low.endswith('.csv'): continue
        mk = '上市' if low.startswith('twse') and 'inst' not in low else '上櫃' if low.startswith('tpex') and 'inst' not in low else None
        if not mk: continue
        for r in rd(os.path.join(src, fn)):
            code = (r.get('code') or '').strip()
            c, chg = num(r.get('c')), num(r.get('chg'))
            if not is_code(code) or c is None or c <= 0: continue
            m[code] = {'name': r.get('name', ''), 'market': mk, 'close': c, 'chg': chg, 'vol': num(r.get('vol'))}
    return m

def fill_from_market(stocks, groups, src):
    """選股名單、族群裡缺收盤或漲跌的股票，用全市場收盤補空的欄位（不覆蓋已有的數字）。"""
    m = read_market(src)
    if not m: return 0
    n = 0
    listed = {c for g in groups.values() for c in g['codes'] + g.get('noStf', [])}
    for code in listed:
        s, r = stocks.get(code), m.get(code)
        if s is None or r is None: continue
        if s.get('close') is not None and s.get('pct') is not None: continue
        if s.get('close') is None: s['close'] = r['close']
        if abs(s['close'] - r['close']) > 1e-9: continue   # 兩邊收盤不一致就不補漲跌，留給 missing 標出來
        if s.get('chg') is None: s['chg'] = r['chg']
        prev = r['close'] - r['chg'] if r['chg'] is not None else None
        if s.get('pct') is None and prev and prev > 0: s['pct'] = round(r['chg'] / prev * 100, 2)
        if s.get('vol') is None: s['vol'] = r['vol']
        if not s.get('name'): s['name'] = r['name']
        if not s.get('market'): s['market'] = r['market']
        n += 1
    return n

def check_missing(out):
    miss = []
    for g in out['groups']:
        for c in g['codes']:
            s = out['stocks'].get(c) or {}
            if s.get('close') is None or s.get('pct') is None:
                if c not in miss: miss.append(c)
    if miss:
        print('警告：這些股票還缺收盤或漲跌，網頁會標「收盤資料未到」：', ' '.join(f"{c}{(out['stocks'].get(c) or {}).get('name','')}" for c in miss), file=sys.stderr)
    return miss

def patch(path, src):
    """修一份已產好的 latest.json：拿掉不是代號的列、用全市場收盤補缺的欄位、重算均線位置與 missing。"""
    with open(path, encoding='utf-8') as f:
        out = json.load(f)
    stocks = out['stocks']
    for g in out['groups']:
        keep = []
        for c in g['codes']:
            if is_code(c): keep.append(c)
            else:
                if c.strip(): g['note'] = note_of(c)
                stocks.pop(c, None)
        g['codes'] = keep
    n = fill_from_market(stocks, {g['id']: g for g in out['groups']}, src)
    for s in stocks.values():
        c = s.get('close')
        for k in ('ma20', 'ma60', 'ma240'):
            if c is not None and s.get(k) is not None: s[k.replace('ma', 'up')] = c >= s[k]
        if c is not None and s.get('ma20'): s['offMa20'] = round((c / s['ma20'] - 1) * 100, 2)
    out['missing'] = check_missing(out)
    out['patched'] = datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=8))).strftime('%Y-%m-%d %H:%M')
    with open(path, 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, separators=(',', ':'))
    print('patched', n, 'stocks; missing', len(out['missing']))

def archive(latest):
    """12/18 尾大師：要能選日期看以前的看板。把 latest.json 存一份到 board/data/hist/YYYY-MM-DD.json，
    並更新 hist/index.json（日期新到舊）。同一天重跑就覆蓋那一天。"""
    with open(latest, encoding='utf-8') as f:
        d = json.load(f)
    day = d.get('date')
    if not re.match(r'^\d{4}-\d{2}-\d{2}$', day or ''):
        print('警告：latest.json 沒有 date，不存歷史', file=sys.stderr); return
    hd = os.path.join(os.path.dirname(os.path.abspath(latest)), 'hist')
    os.makedirs(hd, exist_ok=True)
    with open(os.path.join(hd, day + '.json'), 'w', encoding='utf-8') as f:
        json.dump(d, f, ensure_ascii=False, separators=(',', ':'))
    days = sorted({fn[:-5] for fn in os.listdir(hd) if re.match(r'^\d{4}-\d{2}-\d{2}\.json$', fn)}, reverse=True)
    with open(os.path.join(hd, 'index.json'), 'w', encoding='utf-8') as f:
        json.dump({'dates': days}, f, ensure_ascii=False)
    print('歷史看板已存 %s，共 %d 天' % (day, len(days)))
    appear(hd, days)

def appear(hd, days):
    """12/18 22:53 尾大師：日期變多後要好選 → 個股頁列出「這檔哪幾天上過哪一組」。
    掃全部 hist/日期.json 產 hist/appear.json：{"g":{組id:組名}, "s":{代號:[[日期, 當天收盤, [組id…]], …新到舊]}}。"""
    gn, st = {}, {}
    for day in days:  # 新到舊
        try:
            with open(os.path.join(hd, day + '.json'), encoding='utf-8') as f:
                d = json.load(f)
        except Exception as e:
            print('警告：讀不到 %s：%s' % (day, e), file=sys.stderr); continue
        stocks, by = d.get('stocks') or {}, {}
        for g in d.get('groups') or []:
            gid = g.get('id')
            if not gid: continue
            gn.setdefault(gid, g.get('name') or gid)
            for c in list(g.get('codes') or []) + list(g.get('noStf') or []):
                by.setdefault(c, [])
                if gid not in by[c]: by[c].append(gid)
        for c, gs in by.items():
            cl = (stocks.get(c) or {}).get('close')
            st.setdefault(c, []).append([day, cl if isinstance(cl, (int, float)) else None, gs])
    with open(os.path.join(hd, 'appear.json'), 'w', encoding='utf-8') as f:
        json.dump({'g': gn, 's': st}, f, ensure_ascii=False, separators=(',', ':'))
    print('上榜紀錄 %d 檔' % len(st))

if __name__ == '__main__':
    if sys.argv[1] == '--patch':
        patch(sys.argv[2], sys.argv[3]); archive(sys.argv[2]); sys.exit(0)
    if sys.argv[1] == '--ind':
        reind(sys.argv[2], sys.argv[3]); archive(sys.argv[2]); sys.exit(0)
    if sys.argv[1] == '--archive':
        archive(sys.argv[2]); sys.exit(0)
    src, ymd = sys.argv[1], sys.argv[2]
    out = main(src, ymd)
    dst = sys.argv[3] if len(sys.argv) > 3 else os.path.join(os.path.dirname(__file__), '..', 'board', 'data', 'latest.json')
    with open(dst, 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, separators=(',', ':'))
    print('groups', [(g['name'], len(g['codes'])) for g in out['groups']], 'stocks', len(out['stocks']), 'ind', out['hasIndicators'])
    archive(dst)
    # 12/18 新資訊頁：同一個輸入資料夾的 老師推薦.csv＋新資訊圖/ → board/data/feed.json（失敗不影響看板）
    try:
        sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
        import build_feed; build_feed.main(src)
    except Exception as e:
        print('警告：新資訊頁沒更新：%s' % e, file=sys.stderr)
