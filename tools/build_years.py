# -*- coding: utf-8 -*-
"""원본 CSV -> schools.csv + year/2026.csv + year/2027.csv + year/index.json"""
import csv, io, os, re, json, sys
sys.stdout.reconfigure(encoding='utf-8')

# 경로는 이 파일 위치에서 구한다. 임시 폴더를 가리키면 그 폴더가 비워질 때
# 중간 산출물이 사라져서 처음부터 다시 만들어야 한다 — 실제로 한 번 그랬다.
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
SRC = os.path.join(ROOT, 'data', '대구초등학교_데이터_좌표완료.csv')
DATA = os.path.join(ROOT, 'data')
YEAR = os.path.join(DATA, 'year')

plan = json.load(io.open(os.path.join(HERE, 'plan2027.json'), encoding='utf-8'))
# 2027 연구학교 신규 지정 (tools/parse_research2027.py가 만든다)
research_new = json.load(io.open(
    os.path.join(HERE, r'research2027.json'), encoding='utf-8'))
# 공문 뒤에 알려진 추가 지정. 출처가 달라 파일을 갈라 둔다.
for k, v in json.load(io.open(
        os.path.join(HERE, r'research2027_extra.json'),
        encoding='utf-8')).items():
    if not k.startswith('_'):
        research_new[k] = v
movein = {x['school_name']: x for x in
          json.load(io.open(os.path.join(HERE, 'movein.json'), encoding='utf-8'))}
# IB 단계 변경 (관심 -> 후보 같은 승격). 공문 파일이 아니라 따로 받은 것이다.
ib_extra = {k: v for k, v in json.load(io.open(
    os.path.join(HERE, 'ib2027_extra.json'), encoding='utf-8')).items()
    if not k.startswith('_')}

# 학교 이름이 바뀌는 경우. 공문·만기자 자료는 옛 이름으로 적혀 있어서
# 맞추는 일은 옛 이름으로 하고, 화면에 나갈 schools.csv에만 새 이름을 쓴다.
RENAME = {'대구부계초등학교': '대구군위초등학교 부계캠퍼스'}

rows = list(csv.DictReader(io.open(SRC, encoding='utf-8-sig')))
assert len(rows) == 233, len(rows)

ID_COLS = ['school_code', 'school_name', 'district', 'address',
           'latitude', 'longitude']
YEAR_COLS = [
    'school_code', 'grade_class',
    'class_regular', 'class_special', 'class_total', 'class_special_now',
    'class_g1', 'class_g2', 'class_g3', 'class_g4', 'class_g5', 'class_g6',
    'student_g1', 'student_g2', 'student_g3', 'student_g4', 'student_g5',
    'student_g6', 'student_total', 'head_teacher',
    'research_topic', 'research_from', 'research_to',
    'ib_stage', 'ib_from',
    'future_from', 'future_to', 'future_basis',
    'quota', 'manggi', 'movein',
    'movein_health', 'movein_nutrition', 'movein_library', 'movein_counsel',
    'merged', 'campus_of', 'suspended',
]


def s(v):
    if v is None:
        return ''
    return str(v).strip()


def i(v):
    v = s(v)
    return int(v) if re.fullmatch(r'-?\d+', v) else None


def has_v(v):
    return s(v) != ''


# ── 원본 열이 하나도 빠지지 않는지 먼저 센다 ──────────────────────────
src_cols = set(rows[0].keys())
derived = {'research_year', 'research_total_years',
           'future_year', 'future_total_years'}   # 연도로 바뀌는 열
covered = set(ID_COLS) | (set(YEAR_COLS) - {
    'research_from', 'research_to', 'ib_from',
    'future_from', 'future_to', 'future_basis',
    'quota', 'manggi', 'movein', 'movein_health', 'movein_nutrition',
    'movein_library', 'movein_counsel', 'merged'}) | derived
missing = src_cols - covered
print('원본 열 %d개 / 옮기지 않은 열: %s' % (len(src_cols), missing or '없음'))
assert not missing, missing

# ── schools.csv ─────────────────────────────────────────────────────
os.makedirs(YEAR, exist_ok=True)
with io.open(os.path.join(DATA, 'schools.csv'), 'w', encoding='utf-8',
             newline='') as f:
    w = csv.DictWriter(f, ID_COLS)
    w.writeheader()
    for r in rows:
        row = {c: s(r[c]) for c in ID_COLS}
        row['school_name'] = RENAME.get(row['school_name'], row['school_name'])
        w.writerow(row)
print('schools.csv  %d행' % len(rows))
for a, b in RENAME.items():
    print('   이름 변경: %s -> %s' % (a, b))

# ── year/2026.csv — 연차를 연도로 바꾼다 ────────────────────────────
Y26 = 2026
y2026 = []
for r in rows:
    o = {c: '' for c in YEAR_COLS}
    o['school_code'] = s(r['school_code'])
    for c in ('grade_class', 'class_regular', 'class_special', 'class_total',
              'class_special_now', 'student_total', 'head_teacher',
              'research_topic', 'ib_stage'):
        o[c] = s(r[c])
    for g in range(1, 7):
        o['class_g%d' % g] = s(r['class_g%d' % g])
        o['student_g%d' % g] = s(r['student_g%d' % g])

    ry, rt = i(r['research_year']), i(r['research_total_years'])
    if o['research_topic'] and ry and rt:
        o['research_from'] = Y26 - ry + 1
        o['research_to'] = Y26 - ry + rt

    fy, ft = i(r['future_year']), i(r['future_total_years'])
    if fy and ft:
        o['future_from'] = Y26 - fy + 1
        o['future_to'] = Y26 - fy + ft
        o['future_basis'] = '지정'
    y2026.append(o)


def write_year(path, data):
    with io.open(path, 'w', encoding='utf-8', newline='') as f:
        w = csv.DictWriter(f, YEAR_COLS)
        w.writeheader()
        for o in data:
            w.writerow(o)


write_year(os.path.join(YEAR, '2026.csv'), y2026)
print('year/2026.csv  %d행' % len(y2026))

# ── year/2027.csv ───────────────────────────────────────────────────
Y27 = 2027
by_code = {s(r['school_code']): r for r in rows}
code_of = {s(r['school_name']): s(r['school_code']) for r in rows}
y26_by_code = {o['school_code']: o for o in y2026}

FUTURE_NEW = ['경동초', '신월초', '남도초', '신흥초', '남산초', '용계초',
              '대청초', '용전초', '동문초', '입석초', '범어초', '장산초']
IB_NEW5 = ['군위초', '테크노초', '삼덕초', '삼영초', '영선초']
ZERO4 = ['대구구암초등학교', '대구대남초등학교',
         '대구진천초등학교', '서대구초등학교']
MERGED = '대구장성초등학교'

name_idx = {re.sub(r'\s+', '', re.sub(r'\(.*?\)', '', s(r['school_name']))): r
            for r in rows}


def by_short(short):
    for g in (short + '등학교', '대구' + short + '등학교'):
        if g in name_idx:
            return name_idx[g]
    return None


future_new_codes = {s(by_short(n)['school_code']) for n in FUTURE_NEW}
ib5_codes = {s(by_short(n)['school_code']) for n in IB_NEW5}
# IB 월드학교 가운데 공립만 (국립 2곳 제외)
world_codes = {s(r['school_code']) for r in rows
               if s(r['ib_stage']) == '월드' and '(국립)' not in r['school_name']}

# 분교·캠퍼스 -> 본교. 급지는 본교와 같고 인사도 본교에서 난다.
nm_of = {s(r['school_code']): s(r['school_name']) for r in rows}
code_by_name = {s(r['school_name']): s(r['school_code']) for r in rows}

# 2027 군위 재편. 이름만 보고는 알 수 없어 손으로 적는다.
#  - 부계초가 군위초의 캠퍼스가 된다 (이름에 '캠퍼스'가 없으므로 자동 감지 불가)
#  - 부계초의 분교 둘은 휴교한다 (급지도 본교 연결도 없어진다)
SUSPENDED = {'대구부계초등학교 고매캠퍼스': Y27,
             '대구부계초등학교 의흥캠퍼스': Y27}
CAMPUS_EXTRA = {'대구부계초등학교': '대구군위초등학교'}

CAMPUS_OF = {}
for r in rows:
    n = s(r['school_name'])
    if n in SUSPENDED:
        continue                       # 휴교하는 곳은 본교에 잇지 않는다
    if n in CAMPUS_EXTRA:
        CAMPUS_OF[s(r['school_code'])] = code_by_name[CAMPUS_EXTRA[n]]
        continue
    m = re.match(r'^(.*초등학교)\s*\S*캠퍼스$', n)
    if m and m.group(1) in code_by_name:
        CAMPUS_OF[s(r['school_code'])] = code_by_name[m.group(1)]

SUSPENDED_CODES = {code_by_name[n]: y for n, y in SUSPENDED.items()}
print('캠퍼스 -> 본교:', {nm_of[k]: nm_of[v] for k, v in CAMPUS_OF.items()})
print('휴교:', sorted(SUSPENDED))

y2027 = []
stat = {'급지': 0, '캠퍼스': 0, '휴교': 0,
        '연구계속': 0, '연구신규': 0, '미래계속': 0, '미래신규': 0,
        'IB월드미래': 0, '전입': 0, '자료없음': 0, '0명': 0}
for r in rows:
    code = s(r['school_code'])
    name = s(r['school_name'])
    prev = y26_by_code[code]
    o = {c: '' for c in YEAR_COLS}
    o['school_code'] = code

    # 급지 — 2027 공문 그대로. 학급·학생·보직은 2027 공시 전이라 비워 둔다
    g27 = plan['grade'].get(name)
    if code in SUSPENDED_CODES:
        # 휴교하는 학교는 급지도 본교 연결도 없다. 지도에서도 회색으로 뺀다.
        o['suspended'] = SUSPENDED_CODES[code]
        stat['휴교'] += 1
    elif code in CAMPUS_OF:
        # 캠퍼스는 본교와 같은 급지다. 공문에 제 이름이 적혀 있어도
        # 본교 것을 따른다 — 인사가 본교에서 나기 때문이다.
        main = CAMPUS_OF[code]
        o['grade_class'] = plan['grade'].get(nm_of[main], '')
        o['campus_of'] = nm_of[main]
        stat['캠퍼스'] += 1
    elif g27:
        o['grade_class'] = g27
        stat['급지'] += 1

    # 연구학교 — 2027 지정 발표가 났으므로 규칙대로 가른다.
    # 기간이 끝나면 그냥 종료라 옮기지 않고, 공문의 신규 지정을 더한다.
    # (발표 전에는 가를 수 없어 끝난 곳도 그대로 옮겼었다)
    rt = i(prev['research_to'])
    if code in research_new:
        n = research_new[code]
        o['research_topic'] = n['topic']
        o['research_from'] = n['from']
        o['research_to'] = n['to']
        stat['연구신규'] += 1
    elif prev['research_topic'] and rt and rt >= Y27:
        o['research_topic'] = prev['research_topic']
        o['research_from'] = prev['research_from']
        o['research_to'] = prev['research_to']
        stat['연구계속'] += 1

    # IB — 단계만 옮긴다. 인증 기간은 학교마다 달라서 적지 않는다.
    # 공문의 다섯 곳에 2027을 적어봤지만, 그것은 '미래학교가 시작되는 해'지
    # IB 인증이 시작된 해가 아니었다. 모르는 것을 적지 않는다.
    o['ib_stage'] = ib_extra[code]['stage'] if code in ib_extra else prev['ib_stage']

    # 미래학교 — ① 이어짐 ② 2027 신규 지정 ③ IB 월드학교 자격
    #
    # 지정 기간이 2026에 끝나는 곳도 그대로 옮긴다. 거의 대부분 재지정되기
    # 때문이다. 재지정 발표가 나면 그때 기간을 고쳐 적는다.
    # (연구학교는 다르다 — 기간이 끝나면 그냥 끝이라 옮기지 않는다)
    if has_v(prev['future_basis']):
        o['future_from'] = prev['future_from']
        o['future_to'] = prev['future_to']
        o['future_basis'] = '지정'
        stat['미래계속'] += 1
    elif code in future_new_codes:
        o['future_from'], o['future_to'] = Y27, 2031
        o['future_basis'] = '지정'
        stat['미래신규'] += 1
    elif code in world_codes and not o['research_topic']:
        # 월드학교 자격으로 받는 미래학교. 연구학교가 미래학교보다 우선이라
        # 그 해 연구학교인 곳에는 붙이지 않는다.
        # 기간은 적지 않는다 — IB 인증 기간이 학교마다 다르고, 공문의 다섯
        # 곳만 2027을 적으면 같은 처지인 네 곳과 표기가 어긋난다.
        o['future_basis'] = 'IB월드'
        stat['IB월드미래'] += 1

    # 전입 가능 인원
    if name == MERGED:
        o['merged'] = Y27
    elif name in movein:
        m = movein[name]
        o['quota'] = m['jeongwon']
        o['manggi'] = m['manggi']
        o['movein'] = m['movein']
        o['movein_health'] = m['etc']['보건']
        o['movein_nutrition'] = m['etc']['영양']
        o['movein_library'] = m['etc']['사서']
        o['movein_counsel'] = m['etc']['상담']
        stat['전입'] += 1
        if m['movein'] == 0:
            stat['0명'] += 1
    elif name in ZERO4:
        o['movein'] = 0
        stat['0명'] += 1
    else:
        stat['자료없음'] += 1          # 국립·사립 6 + 캠퍼스 2

    y2027.append(o)

write_year(os.path.join(YEAR, '2027.csv'), y2027)
print('year/2027.csv  %d행' % len(y2027))
print('  ', stat)

# 기준일은 화면 왼쪽 아래에 뜨고, CSV 캐시를 터는 꼬리표로도 쓰인다.
# 자료를 새로 만든 날로 적는다.
import datetime
now = datetime.datetime.now()
json.dump({'latest': 2027, 'years': [2027, 2026],
           # updated는 화면에 보이는 기준일, rev는 캐시를 터는 꼬리표다.
           # 같은 날 다시 만들어도 rev가 바뀌어야 브라우저가 새 파일을 받는다.
           'updated': now.strftime('%Y.%m.%d'),
           'rev': now.strftime('%Y%m%d%H%M')},
          io.open(os.path.join(YEAR, 'index.json'), 'w', encoding='utf-8'),
          ensure_ascii=False, indent=1)

# ── 검증 ────────────────────────────────────────────────────────────
print('\n===== 검증 =====')
ok = True


def chk(label, cond, detail=''):
    global ok
    print(('  OK   ' if cond else '  실패 ') + label + ('  ' + detail if detail else ''))
    ok = ok and cond


chk('schools.csv 233행', len(rows) == 233)
chk('2026 233행', len(y2026) == 233)
chk('2027 233행', len(y2027) == 233)
chk('학교코드 중복 없음', len({o['school_code'] for o in y2027}) == 233)

# 2026 연차->연도 역산이 원본과 맞는가
bad = []
for r in rows:
    o = y26_by_code[s(r['school_code'])]
    fy, ft = i(r['future_year']), i(r['future_total_years'])
    if fy and ft:
        if i(o['future_to']) - i(o['future_from']) + 1 != ft:
            bad.append(r['school_name'])
chk('2026 미래학교 기간 길이 = 총 지정연수', not bad, str(bad[:3]))

# 공문의 224곳 가운데 하나(부계초)는 캠퍼스로 빠져 본교 급지를 따른다
chk('2027 급지 224곳 = 직접 223 + 캠퍼스 1',
    stat['급지'] + stat['캠퍼스'] == 224,
    '직접%d 캠퍼스%d' % (stat['급지'], stat['캠퍼스']))
chk('2027 미래학교 53+12+11=76',
    stat['미래계속'] + stat['미래신규'] + stat['IB월드미래'] == 76,
    '계속%d 신규%d IB%d' % (stat['미래계속'], stat['미래신규'], stat['IB월드미래']))
chk('2026 미래학교 53곳이 모두 2027로 넘어감',
    stat['미래계속'] == sum(1 for o in y2026 if str(o['future_basis']).strip()),
    '넘어간 수 %d' % stat['미래계속'])
chk('공문에 없는 IB월드 자격에는 연구학교가 섞이지 않음',
    not [o for o in y2027
         if str(o['future_basis']).strip() == 'IB월드'
         and str(o['research_topic']).strip()
         and o['school_code'] not in ib5_codes])
# IB 인증 기간은 학교마다 달라서 적지 않는다. 월드학교 자격으로 받는
# 미래학교도 마찬가지다 — 공문의 다섯 곳에만 연도를 적으면 같은 처지인
# 네 곳과 표기가 어긋난다.
chk('IB 인증 기간은 적지 않는다',
    not [o for o in y2027 if str(o['ib_from']).strip()])
chk('IB월드 자격 미래학교에는 기간을 적지 않는다',
    not [o for o in y2027
         if str(o['future_basis']).strip() == 'IB월드'
         and (str(o['future_from']).strip() or str(o['future_to']).strip())])
# 2027 군위 재편 — 부계초가 군위초의 캠퍼스가 되고 분교 둘은 휴교한다
chk('캠퍼스는 부계초 1곳, 본교는 군위초',
    [o for o in y2027 if str(o['campus_of']).strip()] and
    all(str(o['campus_of']).strip() == '대구군위초등학교'
        and str(o['grade_class']).strip() == '라'
        for o in y2027 if str(o['campus_of']).strip()),
    '캠퍼스 %d곳' % stat['캠퍼스'])
chk('휴교 2곳은 급지도 본교 연결도 없다',
    stat['휴교'] == 2
    and not [o for o in y2027 if str(o['suspended']).strip()
             and (str(o['grade_class']).strip() or str(o['campus_of']).strip())],
    '휴교 %d곳' % stat['휴교'])
chk('2027 연구학교 44 = 이어짐 25 + 신규 19',
    stat['연구계속'] + stat['연구신규'] == 44,
    '이어짐%d 신규%d' % (stat['연구계속'], stat['연구신규']))
chk('끝난 연구학교는 2027로 넘어오지 않음',
    not [o for o in y2027
         if str(o['research_topic']).strip()
         and i(o['research_to']) and i(o['research_to']) < Y27])
chk('전입가능 자료 220곳', stat['전입'] == 220, '실제 %d' % stat['전입'])
chk('전입가능 0명 19곳', stat['0명'] == 19, '실제 %d' % stat['0명'])
chk('자료없음 8곳', stat['자료없음'] == 8, '실제 %d' % stat['자료없음'])

merged_row = next(o for o in y2027 if o['school_code'] == code_of[MERGED])
chk('장성초 merged=2027', str(merged_row['merged']) == '2027')
chk('장성초 전입 비어 있음', merged_row['movein'] == '')

# 샘플 두 곳을 눈으로
for nm in ('대구테크노초등학교', '대구논공초등학교'):
    c = code_of[nm]
    a, b = y26_by_code[c], next(o for o in y2027 if o['school_code'] == c)
    print('\n  [%s]' % nm)
    print('    2026 급지 %s · 연구 %s~%s · 미래 %s~%s(%s) · IB %s'
          % (a['grade_class'], a['research_from'], a['research_to'],
             a['future_from'], a['future_to'], a['future_basis'], a['ib_stage']))
    print('    2027 급지 %s · 연구 %s~%s · 미래 %s~%s(%s) · IB %s(%s) · 전입 %s'
          % (b['grade_class'], b['research_from'], b['research_to'],
             b['future_from'], b['future_to'], b['future_basis'],
             b['ib_stage'], b['ib_from'], b['movein']))

print('\n전체:', 'OK' if ok else '실패 있음')
