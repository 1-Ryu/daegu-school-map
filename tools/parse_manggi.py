# -*- coding: utf-8 -*-
"""2027.2.28.자 초등학교 만기자 현황 PDF → 학교별 전입가능 인원"""
import re, csv, io, sys, json
sys.stdout.reconfigure(encoding='utf-8')
from pypdf import PdfReader

PDF = r'C:\Users\USER\Downloads\(붙임) 2027.2.28.자 초등학교 만기자 현황.pdf'
CSV = r'C:\Users\USER\Desktop\daegu-school-map\data\대구초등학교_데이터_좌표완료.csv'

# 지원청 교번 교명 + 숫자 12개
ROW = re.compile(r'^(동부|서부|남부|달성|군위)\s+(\d+)\s+(\S+?)\s+((?:\d+\s+){11}\d+)\s*$')

rows = []
reader = PdfReader(PDF)
for p in reader.pages:
    for line in p.extract_text().split('\n'):
        m = ROW.match(line.strip())
        if not m:
            continue
        office, no, name, nums = m.group(1), int(m.group(2)), m.group(3), m.group(4).split()
        n = [int(x) for x in nums]
        jeongwon, nam, yeo, a, b, bokjik, gita, movein = n[0], n[1], n[2], n[3], n[4], n[5], n[6], n[7]
        health, nutri, lib, counsel = n[8], n[9], n[10], n[11]
        c = bokjik + gita
        rows.append({
            'office': office, 'no': no, 'short': name,
            'jeongwon': jeongwon, 'manggi': a, 'b': b, 'c': c,
            'movein': movein, 'calc_ok': (a + b - c == movein),
            'etc': {'보건': health, '영양': nutri, '사서': lib, '상담': counsel},
        })

print('PDF 학교 수:', len(rows))
bad = [r for r in rows if not r['calc_ok']]
print('a+b-c 검산 불일치:', len(bad))
for r in bad[:5]:
    print('   ', r['office'], r['short'], r['manggi'], r['b'], r['c'], '->', r['movein'])
print('지원청별:', {o: sum(1 for r in rows if r['office'] == o)
                   for o in ['동부', '서부', '남부', '달성', '군위']})

# ── 우리 CSV와 이름 맞추기 ────────────────────────────────────────────
with io.open(CSV, encoding='utf-8-sig') as f:
    schools = list(csv.DictReader(f))


def clean(full):
    """'계성초등학교(사립)' -> '계성초등학교' — 괄호와 공백만 턴다"""
    return re.sub(r'\s+', '', re.sub(r'\(.*?\)', '', full)).strip()


# 전체 이름 그대로 색인한다. 줄임말을 늘려서 맞추지, 전체 이름을 줄이지 않는다
ours = {}
for s in schools:
    ours.setdefault(clean(s['school_name']), []).append(s)

dup = {k: v for k, v in ours.items() if len(v) > 1}
print('\n우리 쪽 이름 충돌:', len(dup))
for k, v in dup.items():
    print('   ', k, '->', [x['school_name'] for x in v])

matched, unmatched = [], []
for r in rows:
    # '논공초' -> '논공초등학교' / '대구논공초등학교' 둘 다 시도한다.
    # '대구초'처럼 대구가 이름의 일부인 학교가 있어 접두사를 떼면 안 된다
    cand = None
    for guess in (r['short'] + '등학교', '대구' + r['short'] + '등학교'):
        hit = ours.get(guess)
        if hit and len(hit) == 1:
            cand = hit[0]
            break
    if cand:
        matched.append((r, cand))
    else:
        unmatched.append(r)

print('\n붙은 학교:', len(matched), '/', len(rows))
print('못 붙은 PDF 학교:', len(unmatched))
for r in unmatched:
    print('   ', r['office'], r['no'], r['short'])

used = {c['school_name'] for _, c in matched}
missing = [s for s in schools if s['school_name'] not in used]
print('\nPDF에 없는 우리 학교:', len(missing))
for s in missing:
    print('   ', s['school_name'], '| 급지:', repr(s['grade_class']), '| 지원청:', s['district'])

json.dump([{'school_name': c['school_name'], 'school_code': c['school_code'],
            'movein': r['movein'], 'manggi': r['manggi'], 'jeongwon': r['jeongwon'],
            'etc': r['etc']} for r, c in matched],
          io.open(r'C:\Users\USER\AppData\Local\Temp\claude\cf98ffb255e3f4c0'
                  r'\1d36241a-8d6d-4168-887d-6de657aa8884\scratchpad\movein.json',
                  'w', encoding='utf-8'), ensure_ascii=False, indent=1)

mv = [r['movein'] for r, _ in matched]
print('\n전입가능 인원 분포')
print('  0명:', sum(1 for x in mv if x == 0))
print('  1-2명:', sum(1 for x in mv if 1 <= x <= 2))
print('  3-5명:', sum(1 for x in mv if 3 <= x <= 5))
print('  6명 이상:', sum(1 for x in mv if x >= 6))
print('  최대:', max(mv), '/ 합계:', sum(mv))
