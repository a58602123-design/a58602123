#!/usr/bin/env python3
"""看板「新資訊」頁的資料：老師推薦（影片、FB 粉專）解讀＋重點圖，新到舊。

12/18 22:49 尾大師：整理出來的新資訊，有空點進 app 就看得到 → 選股看板加一頁「新資訊」。

用法：python3 -I scripts/build_feed.py <輸入資料夾>
輸入資料夾裡放（每晚流程和 build_board.py 用同一個資料夾）：
  老師推薦.csv（日期,來源,代號,名稱,看法,說法,出處；沒有就讀 repo 的 data/老師推薦.csv）
  新資訊圖/（重點圖，檔名 YYYYMMDD_來源_主題_重點圖.png；可無）
  股期.csv（股期保證金_最新.csv，標每檔有沒有股票期貨；可無）
輸出：board/data/feed.json、board/feed-img/*.jpg（重點圖轉成 JPEG，手機載入快）

同一天、同一來源、同一出處的列合成一則；重點圖照「日期＋來源」對到那則，同一天同來源有好幾則時再看主題字有沒有出現在出處裡。
對不到的重點圖（例如盤後回顧，沒點名個股）自己成一則。只放公開的講者觀點與重點，不放持股。
"""
import csv, json, os, re, sys

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
URL = re.compile(r'https?://\S+')


def rd(path):
    if not os.path.exists(path): return []
    with open(path, encoding='utf-8-sig') as f:
        return [{(k or '').strip(): (v or '').strip() for k, v in r.items()} for r in csv.DictReader(f)]


def main(src):
    tp = os.path.join(src, '老師推薦.csv')
    if not os.path.exists(tp): tp = os.path.join(ROOT, 'data', '老師推薦.csv')
    rows = rd(tp)
    stf = {r.get('代號') for r in rd(os.path.join(src, '股期.csv')) if r.get('代號')}

    items, idx = [], {}
    for r in rows:
        if not r.get('代號') or not r.get('日期'): continue
        key = (r['日期'], r['來源'], r.get('出處', ''))
        if key not in idx:
            src_txt = r.get('出處', '')
            m = URL.search(src_txt)
            title = URL.sub('', src_txt).strip()
            title = re.sub(r'（[^（）]*\.md）', '', title).strip()   # 拿掉內部檔名
            idx[key] = len(items)
            items.append({'d': r['日期'], 'src': r['來源'], 'title': title or r['來源'], 'url': m.group(0) if m else '',
                          'stocks': [], 'img': ''})
        it = items[idx[key]]
        if any(s['code'] == r['代號'] for s in it['stocks']): continue
        it['stocks'].append({'code': r['代號'], 'name': r.get('名稱', ''), 'view': r.get('看法', ''), 'say': r.get('說法', ''),
                             'stf': (r['代號'] in stf) if stf else None})

    # 重點圖
    imgdir = os.path.join(src, '新資訊圖')
    outdir = os.path.join(ROOT, 'board', 'feed-img')
    if os.path.isdir(imgdir):
        os.makedirs(outdir, exist_ok=True)
        imgs = []
        for fn in sorted(os.listdir(imgdir)):
            m = re.match(r'^(\d{8})_([^_]+)_(.+?)(?:_重點圖)?\.(png|jpe?g)$', fn)
            if not m: continue
            d = '%s-%s-%s' % (m.group(1)[:4], m.group(1)[4:6], m.group(1)[6:])
            out = stable_name(fn)
            conv(os.path.join(imgdir, fn), os.path.join(outdir, out))
            imgs.append({'d': d, 'who': m.group(2), 'topic': m.group(3), 'src': 'feed-img/' + out, 'it': None})
        def free(im): return [it for it in items if it['d'] == im['d'] and it['src'] == im['who'] and not it['img']]
        # 第一輪：主題裡任兩個連續字出現在出處標題裡（例如「欣興」「美光」）
        for im in imgs:
            t = im['topic']; hit = [it for it in free(im) if any(t[i:i + 2] in it['title'] for i in range(len(t) - 1))]
            if hit: hit[0]['img'] = im['src']; im['it'] = hit[0]
        # 第二輪：同一天同來源只剩一則、一張圖，就配在一起
        for im in imgs:
            if im['it']: continue
            left = [x for x in imgs if not x['it'] and x['d'] == im['d'] and x['who'] == im['who']]
            fr = free(im)
            if len(fr) == 1 and len(left) == 1: fr[0]['img'] = im['src']; im['it'] = fr[0]
        for im in imgs:
            if not im['it']:
                items.append({'d': im['d'], 'src': im['who'], 'title': im['topic'], 'url': '', 'stocks': [], 'img': im['src']})

    items.sort(key=lambda x: (x['d'], bool(x['img'])), reverse=True)
    out = {'items': items, 'n': len(items)}
    with open(os.path.join(ROOT, 'board', 'data', 'feed.json'), 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, separators=(',', ':'))
    print('新資訊 %d 則（有重點圖 %d 則）' % (len(items), sum(1 for x in items if x['img'])))


def stable_name(fn):
    """圖檔名改成只有英數字（網址不用編碼）：日期＋檔名的 sha1 前 8 碼，同一張圖每次都同名。"""
    import hashlib
    return fn[:8] + '_' + hashlib.sha1(fn.encode('utf-8')).hexdigest()[:8] + '.jpg'


def conv(a, b):
    if os.path.exists(b) and os.path.getmtime(b) >= os.path.getmtime(a): return
    try:
        from PIL import Image
        im = Image.open(a).convert('RGB')
        if im.width > 1080: im = im.resize((1080, round(im.height * 1080 / im.width)))
        im.save(b, 'JPEG', quality=82)
    except ImportError:
        import shutil; shutil.copyfile(a, b)


if __name__ == '__main__':
    main(sys.argv[1] if len(sys.argv) > 1 else '.')
