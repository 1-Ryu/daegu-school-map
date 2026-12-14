# -*- coding: utf-8 -*-
"""2027 급지.hwpx -> 학교별 2027 급지 · 근무기간 · 미래학교 · IB월드 · 폐교"""
import zipfile, sys, io, re, csv, json
import os
import xml.etree.ElementTree as ET
sys.stdout.reconfigure(encoding='utf-8')

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
SRC = os.path.join(ROOT, 'data', '2027 급지.hwpx')
OUR = os.path.join(ROOT, 'data', '대구초등학교_데이터_좌표완료.csv')
GRADES = ('가', '나', '다', '라')

z = zipfile.ZipFile(SRC)
sec = ET.fromstring(z.read('Contents/section0.xml'))
tg = lambda e: e.tag.split('}')[-1]


def cell(tc):
    return re.sub(r'\s+', ' ',
                  ''.join(x for n in tc.iter() if tg(n) == 't'
                          for x in n.itertext())).strip()


tbls = []
for ch in sec.iter():
    if tg(ch) == 'tbl':
        tbls.append([[cell(tc) for tc in tr if tg(tc) == 'tc']
                     for tr in ch if tg(tr) == 'tr'])

# 표 순서: 0 제목 / 1 동부 / 2 서부 / 3 남부 / 4 달성 / 5 군위 / 6 미래 / 7 IB
OFFICE = {1: '동부', 2: '서부', 3: '남부', 4: '달성', 5: '군위'}

grade27, worktime, closing = {}, {}, set()
counts = {}


def names_in(s):
    """'경동 남산' · '관문초, 달서초' · '월배. 와룡' · '(장성)' 모두 가른다"""
    for raw in re.split(r'[,\s]+|(?<=[가-힣])\.(?=\s|$)', s):
        n = (raw or '').strip().rstrip('.')
        if not n:
            continue
        closed = n.startswith('(') and n.endswith(')')
        n = re.sub(r'\(.*?\)', '', n).replace('*', '').strip()
        if not n or n in ('초',):
            continue
        if not n.endswith('초'):
            n += '초'
        yield n, closed


for ti, office in OFFICE.items():
    cur = None
    for row in tbls[ti]:
        if not row:
            continue
        head = row[0].strip()
        if head in GRADES:
            cur = head
            body, tail = row[1:-2], row[-2:]
            # 마지막 두 칸이 숫자(학교수, 근무기간)면 떼어낸다
            if len(row) >= 3 and re.match(r'^\d', row[-1]) and re.match(r'^\d', row[-2]):
                worktime[(office, cur)] = int(re.match(r'\d+', row[-1]).group())
                counts[(office, cur)] = row[-2]
            else:
                body = row[1:]
        elif head in ('구역', '구분구역', '학 교 명') or not cur:
            continue
        else:
            body = row            # 동부 표의 이어지는 줄
        for c in body:
            if re.fullmatch(r'[\d()]+', c.strip()):
                continue
            for nm, closed in names_in(c):
                grade27[nm] = (cur, office)
                if closed:
                    closing.add(nm)

print('2027 급지 잡힌 학교:', len(grade27))
for office in OFFICE.values():
    per = {g: sum(1 for v in grade27.values() if v == (g, office)) for g in GRADES}
    exp = {g: counts.get((office, g), '-') for g in GRADES}
    print('  %-3s 파싱 %s / 문서 %s | 근무기간 %s'
          % (office, per, exp,
             {g: worktime.get((office, g), '-') for g in GRADES}))
print('폐교 예정:', closing)

# ── 미래학교 / IB월드 (표 6, 7) ─────────────────────────────────────
def flat(t):
    seen = []
    for row in t:
        for c in row:
            for n in re.findall(r'[가-힣]{2,4}초', c):
                if n not in seen:
                    seen.append(n)
    return seen


future, ibworld = flat(tbls[6]), flat(tbls[7])
print('\n2027 미래학교(%d): %s' % (len(future), future))
print('IB월드스쿨(%d): %s' % (len(ibworld), ibworld))

# ── 우리 233곳과 맞추기 ─────────────────────────────────────────────
with io.open(OUR, encoding='utf-8-sig') as f:
    schools = list(csv.DictReader(f))
ours = {}
for s in schools:
    ours.setdefault(re.sub(r'\s+', '', re.sub(r'\(.*?\)', '', s['school_name'])), []).append(s)


def find(short):
    for guess in (short + '등학교', '대구' + short + '등학교'):
        hit = ours.get(guess)
        if hit and len(hit) == 1:
            return hit[0]
    return None


res, missed = {}, []
for short, (g, office) in grade27.items():
    s = find(short)
    if s:
        res[s['school_name']] = (g, office, short in closing)
    else:
        missed.append(short)
print('\n급지 매칭: %d / %d | 못 찾음: %s' % (len(res), len(grade27), missed))

up, down, same = [], [], 0
for s in schools:
    hit = res.get(s['school_name'])
    g26 = (s['grade_class'] or '').strip()
    if not hit or not g26:
        continue
    g27 = hit[0]
    if g27 == g26:
        same += 1
    elif GRADES.index(g27) < GRADES.index(g26):
        up.append((s['school_name'], g26, g27))
    else:
        down.append((s['school_name'], g26, g27))

print('\n2026 → 2027 급지')
print('  그대로 %d · 상향 %d · 하향 %d' % (same, len(up), len(down)))
print('  [상향]')
for x in up:
    print('     %-22s %s → %s' % x)
print('  [하향]')
for x in down:
    print('     %-22s %s → %s' % x)

nog = [s['school_name'] for s in schools if s['school_name'] not in res]
print('\n2027 표에 없는 우리 학교(%d):' % len(nog))
for n in nog:
    print('    ', n)

json.dump({'grade': {k: v[0] for k, v in res.items()},
           'office': {k: v[1] for k, v in res.items()},
           'closing': [k for k, v in res.items() if v[2]],
           'worktime': {'%s|%s' % k: v for k, v in worktime.items()},
           'future': future, 'ibworld': ibworld,
           'up': up, 'down': down},
          io.open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'plan2027.json'), 'w', encoding='utf-8'),
          ensure_ascii=False, indent=1)
print('\n-> plan2027.json 저장')
