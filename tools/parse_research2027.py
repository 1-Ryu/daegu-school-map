# -*- coding: utf-8 -*-
"""2027 연구학교 지정.hwpx -> research2027.json

표 한 장이 전부다. 지정 기간이 모두 2027로 시작하므로 '신규 지정' 목록이고,
2026에서 이어지는 연구학교는 여기 없다. 그래서 이어지는 곳은 지난해 파일에서
가져오고, 이 목록은 더한다.
"""
import zipfile, re, sys, io, csv, json, os
import xml.etree.ElementTree as ET
sys.stdout.reconfigure(encoding='utf-8')

ROOT = r'C:\Users\USER\Desktop\daegu-school-map'
SRC = os.path.join(ROOT, r'data\2027 연구학교.hwpx')
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'research2027.json')

z = zipfile.ZipFile(SRC)
sec = ET.fromstring(z.read('Contents/section0.xml'))
tg = lambda e: e.tag.split('}')[-1]


def cell(tc):
    return re.sub(r'\s+', ' ', ''.join(x for n in tc.iter() if tg(n) == 't'
                                       for x in n.itertext())).strip()


rows = []
for ch in sec.iter():
    if tg(ch) != 'tbl':
        continue
    for tr in ch:
        if tg(tr) != 'tr':
            continue
        c = [cell(tc) for tc in tr if tg(tc) == 'tc']
        c = [x for x in c if x != '']
        # [번호, 학교명, 지정기간, 연구주제]
        if len(c) < 4 or not re.fullmatch(r'\d+', c[0]):
            continue
        no, name, period, topic = c[0], c[1], c[2], c[3]
        m = re.match(r'(\d{4})(?:\s*[-–~]\s*(\d{4}))?$', period)
        if not m:
            print('기간을 못 읽음:', c)
            continue
        rows.append({'short': name, 'from': int(m.group(1)),
                     'to': int(m.group(2) or m.group(1)), 'topic': topic})

print('2027 신규 연구학교:', len(rows), '곳')
for r in rows:
    print('   %-8s %s–%s  %s' % (r['short'], r['from'], r['to'], r['topic']))

# ── 우리 학교 이름과 맞춘다 ─────────────────────────────────────────
schools = list(csv.DictReader(io.open(os.path.join(ROOT, r'data\schools.csv'),
                                      encoding='utf-8-sig')))
idx = {}
for s in schools:
    key = re.sub(r'\s+', '', re.sub(r'\(.*?\)', '', s['school_name']))
    idx.setdefault(key, []).append(s)


def find(short):
    # '논공초' -> '논공초등학교' / '대구논공초등학교'. 줄임말을 늘려서 맞춘다.
    for guess in (short + '등학교', '대구' + short + '등학교'):
        hit = idx.get(guess)
        if hit and len(hit) == 1:
            return hit[0]
    return None


out, missed = {}, []
for r in rows:
    s = find(r['short'])
    if s:
        out[s['school_code']] = {'topic': r['topic'], 'from': r['from'], 'to': r['to'],
                                 'name': s['school_name']}
    else:
        missed.append(r['short'])

print('\n매칭: %d / %d' % (len(out), len(rows)))
if missed:
    print('못 찾음:', missed)

json.dump(out, io.open(OUT, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print('->', OUT)
