/* ══════════════════════════════════════════════════════════════
   학교어디 — 대구 초등학교 지도
   ══════════════════════════════════════════════════════════════ */

var map = new naver.maps.Map('map', {
    center: new naver.maps.LatLng(35.8714354, 128.601445),
    zoom: 12,
    mapDataControl: false,
    scaleControl: false
});

/* ── 급지 색 ───────────────────────────────────────────────────
   한 계열 안에서 밝기를 네 단계로 고르게 벌린다. 색을 구분하지 못해도
   진하기만으로 순서가 읽히게 하려는 것이다.
   숫자는 네 단계 모두 흰색으로 통일했다. 다·라는 배경이 밝아 대비가 낮으므로
   (다 2.1:1, 라 1.4:1) 숫자가 흐리게 보인다면 글자에 외곽선을 넣어야 한다. */
var GRADE_TONE = {
    '가': { b: '#A6390F', f: '#ffffff' },
    '나': { b: '#E4622C', f: '#ffffff' },
    '다': { b: '#F59F55', f: '#ffffff' },
    '라': { b: '#FBD7AE', f: '#ffffff' },
    '':   { b: '#C6C0B6', f: '#ffffff' }    // 급지가 없는 국립·사립
};
var GRADES = ['가', '나', '다', '라'];
/* 거를 때는 '급지 없음'도 한 칸으로 센다. 국립·사립·통폐합 예정교가
   여기 들어간다. 급지가 없다고 검사에서 빼면 늘 지도에 남는다. */
var GRADE_FILTER = GRADES.concat(['없음']);

function toneFor(g) { return GRADE_TONE[g || ''] || GRADE_TONE['']; }

/* 지원청 구역 색. 강조색과 싸우지 않도록 채도를 낮춰 잡았다. */
var DISTRICT_COLORS = {
    '동부': '#D4694A', '서부': '#6E8F7A', '남부': '#8A7CA8',
    '달성': '#C9A25B', '군위': '#7A8B9E'
};

/* ── 마커 아이콘 ───────────────────────────────────────────────
   HTML(content) 마커는 마커마다 DOM이 생겨서 수백 개가 깔리면 확대/축소 때
   재배치 비용이 커진다. 이미지 아이콘은 1개 노드로 끝나므로 SVG를 주소로 만들어 쓴다.

   머리를 크게, 꼬리를 짧게 잡아 뭉툭하고 둥근 물방울을 만든다.
   반지름 15.5 원의 중심 (18,18)에서 끝점 (18,40.5)로 접선을 그은 모양이라,
   머리와 전체 높이의 비가 0.83으로 시안의 둥근 핀과 같다.
   (꼬리를 길게 빼면 뾰족하고 날카로워 보인다) */
var PIN_W = 36, PIN_H = 44, PIN_TIP = 42;
var PIN_PATH = 'M6.76 28.68A15.5 15.5 0 1 1 29.24 28.68L18 40.5Z';
var pinCache = {};

function pinUrl(grade, count, selected, merged) {
    var key = (grade || '-') + '|' + count + '|' + (selected ? 's' : 'n') +
              (merged ? '|m' : '');
    if (pinCache[key]) return pinCache[key];

    /* 통폐합 예정교는 급지 색을 쓰지 않는다. 국립·사립과 같은 회색이되
       한 단계 더 흐리게 해서, 지도를 훑을 때 자연스럽게 뒤로 물러나게 한다.
       둘은 같은 뜻을 지닌다 — 일반 전보 대상이 아니다. */
    var t = merged ? toneFor('') : toneFor(grade);
    var svg =
        '<svg xmlns="http://www.w3.org/2000/svg" width="' + PIN_W + '" height="' + PIN_H + '" viewBox="0 0 36 44"' +
            (merged ? ' opacity="0.62"' : '') + '>' +
        '<path d="' + PIN_PATH + '" fill="' + t.b + '" ' +
            'stroke="' + (selected ? '#1A1A17' : '#ffffff') + '" ' +
            'stroke-width="' + (selected ? 3 : 2.6) + '" stroke-linejoin="round"/>' +
        '<text x="18" y="22.6" text-anchor="middle" font-family="sans-serif" ' +
            'font-size="13.5" font-weight="700" fill="' + t.f + '">' + count + '</text>' +
        '</svg>';

    pinCache[key] = 'data:image/svg+xml;charset=UTF-8,' + encodeURIComponent(svg);
    return pinCache[key];
}

function pinIcon(grade, count, selected, merged) {
    var scale = selected ? 1.25 : 1;
    var w = Math.round(PIN_W * scale), h = Math.round(PIN_H * scale);
    return {
        url: pinUrl(grade, count, selected, merged),
        size: new naver.maps.Size(w, h),
        scaledSize: new naver.maps.Size(w, h),
        // 좌표를 가리키는 것은 그림의 아래 끝이 아니라 꼬리 끝점이다.
        anchor: new naver.maps.Point(Math.round(w / 2), Math.round(PIN_TIP * scale))
    };
}

/* ── 지원청 경계선 ────────────────────────────────────────────── */
var boundaryPolygons = [];
var boundaryOn = false;
var mapUrl = "https://raw.githubusercontent.com/southkorea/southkorea-maps/master/kostat/2013/json/skorea_municipalities_geo.json";

var GU_TO_DISTRICT = {
    '중구': '동부', '동구': '동부', '수성구': '동부',
    '서구': '서부', '북구': '서부',
    '남구': '남부', '달서구': '남부',
    '달성군': '달성', '군위군': '군위'
};

/* 원본 경계선은 전국 지도용이라 점이 아주 촘촘하다. 대구만 추려도 26,000개가 넘는데,
   켜둔 채로 지도를 움직이면 그 점을 매 프레임 다시 그리느라 화면이 끊긴다.
   화면에서 구분되지 않을 만큼만(약 20m) 점을 솎아낸다.
   재귀 대신 스택을 쓴다. 9,000점짜리 구역에서 호출이 깊어질 수 있다. */
var SIMPLIFY_TOLERANCE = 0.0002;   // 위도 1도 ≈ 111km 이므로 약 22m

function simplifyRing(pts, tol) {
    if (pts.length < 3) return pts;

    var keep = new Uint8Array(pts.length);
    keep[0] = keep[pts.length - 1] = 1;
    var stack = [[0, pts.length - 1]];
    var tol2 = tol * tol;

    while (stack.length) {
        var seg = stack.pop(), first = seg[0], last = seg[1];
        if (last - first < 2) continue;

        var ax = pts[first][0], ay = pts[first][1];
        var dx = pts[last][0] - ax, dy = pts[last][1] - ay;
        var len2 = dx * dx + dy * dy;
        var maxD = -1, idx = -1;

        for (var i = first + 1; i < last; i++) {
            var px = pts[i][0] - ax, py = pts[i][1] - ay, d;
            if (len2 === 0) {
                d = px * px + py * py;
            } else {
                var t = (px * dx + py * dy) / len2;
                t = t < 0 ? 0 : (t > 1 ? 1 : t);
                var cx = px - t * dx, cy = py - t * dy;
                d = cx * cx + cy * cy;
            }
            if (d > maxD) { maxD = d; idx = i; }
        }

        if (maxD > tol2 && idx > -1) {
            keep[idx] = 1;
            stack.push([first, idx], [idx, last]);
        }
    }

    var out = [];
    for (var j = 0; j < pts.length; j++) if (keep[j]) out.push(pts[j]);
    return out;
}

fetch(mapUrl)
    .then(function(response) {
        if (!response.ok) throw new Error("지도 데이터를 불러오지 못했습니다.");
        return response.json();
    })
    .then(function(geojson) {
        var daeguFeatures = geojson.features.filter(function(f) {
            var code = f.properties.code || "";
            var name = f.properties.name || "";
            return code.startsWith('22') || name === '군위군';
        });

        daeguFeatures.forEach(function(feature) {
            var guName = feature.properties.name;
            var color = DISTRICT_COLORS[GU_TO_DISTRICT[guName]] || '#9E9E96';
            var coords = feature.geometry.coordinates;

            function drawSinglePolygon(coordinateArray) {
                var path = simplifyRing(coordinateArray, SIMPLIFY_TOLERANCE).map(function(coord) {
                    return new naver.maps.LatLng(coord[1], coord[0]);
                });
                // 지도에는 미리 붙여두고 보이기만 끈다. 붙였다 떼는 데는 30ms가 걸리는데
                // setVisible은 즉시 처리되어, 미는 동안 껐다 켜도 걸리지 않는다.
                boundaryPolygons.push(new naver.maps.Polygon({
                    map: map,
                    visible: false,
                    paths: [path],
                    fillColor: color, fillOpacity: 0.13,
                    strokeColor: color, strokeOpacity: 0.75, strokeWeight: 2
                }));
            }

            if (feature.geometry.type === 'Polygon') {
                drawSinglePolygon(coords[0]);
            } else if (feature.geometry.type === 'MultiPolygon') {
                coords.forEach(function(polygon) { drawSinglePolygon(polygon[0]); });
            }
        });
    })
    .catch(function(error) {
        console.error("경계선을 불러오지 못했습니다:", error);
    });

/* 경계선은 SVG 도형으로 그려진다. 화면을 덮는 큰 도형 10개를 매 프레임 다시 칠하는
   셈이라, 점을 90% 줄여도 칠할 면적은 그대로여서 폰에서는 미는 동안 끊긴다.
   움직이는 중에는 감추고 멈췄을 때만 보여준다. 지도를 미는 동안 경계선이 잠깐
   사라지지만, 어차피 그때는 보고 있지 않다. */
var boundaryShown = false;

function showBoundaries(v) {
    if (boundaryShown === v || boundaryPolygons.length === 0) return;
    boundaryShown = v;
    boundaryPolygons.forEach(function(p) { p.setVisible(v); });
}

function toggleBoundaries() {
    boundaryOn = !boundaryOn;
    showBoundaries(boundaryOn);
    renderChips();   // 필터 안 '지원청 구역' 칩의 켜짐 표시를 맞춘다
}

naver.maps.Event.addListener(map, 'dragstart', function() { showBoundaries(false); });
naver.maps.Event.addListener(map, 'zoom_changed', function() { showBoundaries(false); });

/* ── 학교 데이터 ──────────────────────────────────────────────── */
/* 보여주는 해와 바로 앞 해. year/index.json이 정하므로 코드는 안 고친다. */
var YEAR_NOW = null;
var YEAR_PREV = null;

var schoolDataMap = {};
var allEntries = [];
var visibleEntries = [];
var clusterMarkers = [];
var selectedEntry = null;

var ZOOM_DISTRICT = 11;
var ZOOM_SCHOOL = 13;

function has(v) {
    return v !== null && v !== undefined && String(v).trim() !== '' && String(v) !== '-';
}

/* 지정 기간을 연도로 적는다. 끝이 없으면 '2027~'로 열어 둔다.
   한 해짜리는 '2026–2026'이 아니라 '2026'으로 적는다. */
function span(from, to) {
    if (!has(from)) return '';
    var a = String(from).trim();
    if (!has(to)) return a + '~';
    var b = String(to).trim();
    return a === b ? a : a + '–' + b;
}

function createClusterMarker(position, label, count, color, sizePx, zoomTo) {
    var marker = new naver.maps.Marker({
        position: position,
        map: map,
        icon: {
            content: '<div class="cluster marker-fade" style="width:' + sizePx + 'px;height:' + sizePx +
                     'px;background:' + color + '">' +
                     '<div class="cl-name">' + label + '</div>' +
                     '<div class="cl-num">' + count + '</div></div>',
            size: new naver.maps.Size(sizePx, sizePx),
            anchor: new naver.maps.Point(sizePx / 2, sizePx / 2)
        },
        zIndex: 100
    });

    naver.maps.Event.addListener(marker, 'click', function() {
        map.setCenter(position);
        map.setZoom(zoomTo);
    });

    clusterMarkers.push(marker);
}

function groupCenter(entries) {
    var sumLat = 0, sumLng = 0;
    entries.forEach(function(e) {
        var pos = e.marker.getPosition();
        sumLat += pos.lat(); sumLng += pos.lng();
    });
    return new naver.maps.LatLng(sumLat / entries.length, sumLng / entries.length);
}

function currentLevel() {
    var zoom = map.getZoom();
    if (zoom >= ZOOM_SCHOOL) return 'school';
    if (zoom >= ZOOM_DISTRICT) return 'district';
    return 'city';
}

// 같은 단계 안에서 줌만 움직일 때는 다시 그리지 않는다. (마커 수백 개를 지웠다 붙이면 깜빡인다)
var renderedLevel = null;
var shownSchools = [];

// 화면 밖 마커까지 지도에 올려두면, 네이버가 확대/축소 매 프레임마다 그 위치를 전부
// 다시 계산하느라 지도 전체가 버벅인다. 보이는 영역(+여유분)만 올린다.
function schoolsInView() {
    var b = map.getBounds();
    var sw = b.getSW(), ne = b.getNE();
    var padLat = (ne.lat() - sw.lat()) * 0.25;
    var padLng = (ne.lng() - sw.lng()) * 0.25;

    return visibleEntries.filter(function(e) {
        var p = e.marker.getPosition();
        return p.lat() >= sw.lat() - padLat && p.lat() <= ne.lat() + padLat &&
               p.lng() >= sw.lng() - padLng && p.lng() <= ne.lng() + padLng;
    });
}

// 전부 지웠다 다시 붙이면 화면이 튀므로, 들어온 것과 나간 것만 손댄다.
function syncSchoolMarkers() {
    var next = schoolsInView();
    var nextSet = new Set(next);
    var prevSet = new Set(shownSchools);

    shownSchools.forEach(function(e) { if (!nextSet.has(e)) e.marker.setMap(null); });
    next.forEach(function(e) { if (!prevSet.has(e)) e.marker.setMap(map); });

    shownSchools = next;
    lastSync = { lat: map.getCenter().lat(), lng: map.getCenter().lng(), zoom: map.getZoom() };
}

// 지도를 조금만 움직여도 매번 233개를 훑고 마커를 붙였다 떼면, 폰에서는 손가락을 뗀
// 직후에 화면이 멈칫한다. 화면 밖 여유분(25%)을 절반쯤 소진했을 때만 다시 계산한다.
var lastSync = null;

function needsSync() {
    if (!lastSync || lastSync.zoom !== map.getZoom()) return true;
    var b = map.getBounds(), sw = b.getSW(), ne = b.getNE();
    var c = map.getCenter();
    return Math.abs(c.lat() - lastSync.lat) > (ne.lat() - sw.lat()) * 0.12 ||
           Math.abs(c.lng() - lastSync.lng) > (ne.lng() - sw.lng()) * 0.12;
}

// 이동이 끝나는 순간은 사용자가 화면을 가장 주시하는 때다. 그 프레임을 붙잡지 않도록
// 한가할 때로 미룬다. (마커가 조금 늦게 채워지는 편이 멈칫하는 것보다 낫다)
var syncScheduled = false;

function scheduleSchoolSync() {
    if (syncScheduled) return;
    syncScheduled = true;

    var run = function() {
        syncScheduled = false;
        if (currentLevel() === 'school') syncSchoolMarkers();
    };

    if (window.requestIdleCallback) requestIdleCallback(run, { timeout: 300 });
    else setTimeout(run, 0);
}

function hideAllSchools() {
    shownSchools.forEach(function(e) { e.marker.setMap(null); });
    shownSchools = [];
}

function renderMarkers(force) {
    var level = currentLevel();
    var levelChanged = level !== renderedLevel;

    if (level === 'school') {
        if (levelChanged) {
            clusterMarkers.forEach(function(m) { m.setMap(null); });
            clusterMarkers = [];
        }
        renderedLevel = level;

        if (force || levelChanged) syncSchoolMarkers();
        else if (needsSync()) scheduleSchoolSync();
        return;
    }

    if (!force && !levelChanged) return;
    renderedLevel = level;

    clusterMarkers.forEach(function(m) { m.setMap(null); });
    clusterMarkers = [];
    hideAllSchools();

    if (visibleEntries.length === 0) return;

    if (level === 'district') {
        var groups = {};
        visibleEntries.forEach(function(e) {
            var d = e.rawData['district'] || '기타';
            (groups[d] = groups[d] || []).push(e);
        });
        Object.keys(groups).forEach(function(d) {
            var members = groups[d];
            createClusterMarker(groupCenter(members), d, members.length,
                                DISTRICT_COLORS[d] || '#9E9E96', 62, ZOOM_SCHOOL);
        });
    } else {
        createClusterMarker(groupCenter(visibleEntries), '대구', visibleEntries.length,
                            '#8A4A12', 84, ZOOM_DISTRICT);
    }
}

// zoom_changed는 확대/축소 애니메이션 '도중에' 발생해서, 그때 마커를 갈아끼우면 화면이 튄다.
// idle은 지도 움직임이 완전히 끝난 뒤에 한 번만 발생하므로 교체가 자연스럽다.
naver.maps.Event.addListener(map, 'idle', function() {
    renderMarkers();
    showBoundaries(boundaryOn);
});
/* 시트를 닫아도 경로선은 남긴다. 폰에서는 시트가 화면을 거의 덮어서,
   닫은 뒤라야 비로소 길을 볼 수 있기 때문이다.
   지도 빈 곳을 누르는 것은 '그만 보겠다'는 뜻이라 그때 지운다. */
/* 집을 찍을 때 좌표는 네이버가 준 것을 먼저 쓴다. 지도 내부 변환으로 계산해서
   확대·이동 애니메이션 도중에도 어긋나지 않기 때문이다. */
var fallbackPick = null;

function cancelFallbackPick() {
    if (fallbackPick) { clearTimeout(fallbackPick); fallbackPick = null; }
}

naver.maps.Event.addListener(map, 'click', function(e) {
    if (pickingHome) {
        cancelFallbackPick();          // 네이버가 왔으니 아래 예비 경로는 버린다
        setHome(e.coord);
        return;
    }
    closePanels();
    closeSheetByTap();
});

/* 예비 경로 — 네이버 지도는 터치 기기로 인식하면 마우스 입력을 흘려보내서,
   기기에 따라 'click'이 아예 올라오지 않는다. 그러면 눌러도 아무 일이 없다.
   그래서 탭을 직접 받아 두되, 네이버가 먼저 오면 그쪽에 자리를 내준다.
   화면 좌표 환산은 지도가 움직이는 중에 어긋날 수 있어 차선이다. */
(function() {
    var el = document.getElementById('map');
    var down = null;
    var touching = 0;

    el.addEventListener('pointerdown', function(e) {
        touching++;
        // 두 손가락 이상이면 확대·축소다. 그 손가락을 집으로 삼으면 안 된다
        down = (touching === 1 && e.isPrimary)
            ? { id: e.pointerId, x: e.clientX, y: e.clientY, t: Date.now() }
            : null;
    }, true);

    function release(e) {
        touching = Math.max(0, touching - 1);
        var d = down;
        if (!d || d.id !== e.pointerId) return;
        down = null;
        if (!pickingHome || e.type !== 'pointerup') return;
        // 끌었거나 오래 누른 것은 '여기로 정한다'는 뜻이 아니다
        if (Math.abs(e.clientX - d.x) + Math.abs(e.clientY - d.y) > 10) return;
        if (Date.now() - d.t > 700) return;

        var x = e.clientX, y = e.clientY;
        cancelFallbackPick();
        // 네이버 click이 올라오는지 잠깐 기다린다. 오면 그쪽이 이긴다
        fallbackPick = setTimeout(function() {
            fallbackPick = null;
            if (!pickingHome) return;
            var r = el.getBoundingClientRect();
            var coord = map.getProjection().fromOffsetToCoord(
                new naver.maps.Point(x - r.left, y - r.top));
            if (coord) setHome(coord);
        }, 200);
    }

    el.addEventListener('pointerup', release, true);
    el.addEventListener('pointercancel', release, true);
})();

/* 길게 누르기(longtap)로도 집을 옮길 수 있게 해봤지만, 기기에 따라 지도가
   그 동작을 드래그 시작으로 먹어버려 반응하지 않는다. 되는지 안 되는지
   확신할 수 없는 조작은 두지 않는다. 집은 버튼으로만 정한다. */

/* ── 네이버 길찾기 연결 ────────────────────────────────────────
   소요시간을 직접 계산하지 않고 출발지·도착지 좌표만 네이버에 넘긴다. (API 키·요금 없음)
   모바일 앱 스킴(nmap://)은 네이버 공식 문서에 명시된 방식이지만,
   PC 웹 주소는 네이버가 "공식 지원하지 않는다"고 답변한 비공식 형식이라 언젠가 바뀔 수 있다.
   그때 이 두 함수만 고치면 되도록 여기에 모아둔다. */
var NAVER_APP_NAME = 'schoolmap.web';
var homePosition = null;  // 나중에 '우리집 위치' 기능이 붙으면 {lat, lng}가 들어간다.

function buildNaverAppUrl(mode, lat, lng, name) {
    var params = 'dlat=' + lat + '&dlng=' + lng + '&dname=' + encodeURIComponent(name);
    if (homePosition) {
        params = 'slat=' + homePosition.lat + '&slng=' + homePosition.lng +
                 '&sname=' + encodeURIComponent('우리집') + '&' + params;
    }
    return 'nmap://route/' + mode + '?' + params + '&appname=' + NAVER_APP_NAME;
}

function buildNaverWebUrl(lat, lng, name) {
    var params = 'elng=' + lng + '&elat=' + lat + '&etext=' + encodeURIComponent(name) + '&menu=route';
    if (homePosition) {
        params = 'slng=' + homePosition.lng + '&slat=' + homePosition.lat +
                 '&stext=' + encodeURIComponent('우리집') + '&' + params;
    }
    return 'https://map.naver.com/index.nhn?' + params;
}

function openNaverRoute(mode, lat, lng, name) {
    var webUrl = buildNaverWebUrl(lat, lng, name);
    var isMobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);

    if (!isMobile) {
        // 새 탭으로 열어야 보던 지도(필터·줌 상태)가 그대로 남는다.
        window.open(webUrl, '_blank');
        return;
    }

    // 앱이 없으면 스킴 호출이 아무 일도 일으키지 않으므로, 잠시 뒤 웹으로 넘긴다.
    // 앱이 떴다면 화면이 가려져(document.hidden) 이 타이머는 무시된다.
    setTimeout(function() {
        if (!document.hidden) window.location.href = webUrl;
    }, 1200);
    window.location.href = buildNaverAppUrl(mode, lat, lng, name);
}

/* ── 안내 문구 ────────────────────────────────────────────────── */
var toastTimer = null;
function toast(msg) {
    var el = document.getElementById('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function() { el.classList.remove('show'); }, 2400);
}

/* ── 우리집 위치 ──────────────────────────────────────────────
   좌표는 브라우저에만 저장한다. 서버에 올리지 않으니 로그인도 필요 없고,
   집 주소를 우리가 보관하지도 않는다. 대신 기기마다 따로 저장되고,
   브라우저 데이터를 지우면 사라진다. */
var HOME_KEY = 'schoolmap.home';
var homeMarker = null;
var pickingHome = false;

function loadHome() {
    try {
        var v = JSON.parse(localStorage.getItem(HOME_KEY));
        if (v && isFinite(v.lat) && isFinite(v.lng)) homePosition = v;
    } catch (e) { /* 저장소를 못 쓰는 브라우저면 그냥 없는 것으로 둔다 */ }
}

function saveHome() {
    try {
        if (homePosition) localStorage.setItem(HOME_KEY, JSON.stringify(homePosition));
        else localStorage.removeItem(HOME_KEY);
    } catch (e) {}
}

/* 직선거리(하버사인). 소요시간으로 환산하지 않는다 —
   도로 우회·신호·정체를 반영하지 못해 틀린 값을 정확한 척 보여주게 된다. */
function distanceKm(a, b) {
    var R = 6371, toRad = Math.PI / 180;
    var dLat = (b.lat - a.lat) * toRad, dLng = (b.lng - a.lng) * toRad;
    var la1 = a.lat * toRad, la2 = b.lat * toRad;
    var h = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
            Math.cos(la1) * Math.cos(la2) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return 2 * R * Math.asin(Math.sqrt(h));
}

function distanceTo(data) {
    if (!homePosition) return null;
    return distanceKm(homePosition, { lat: data['latitude'], lng: data['longitude'] });
}

var HOME_ICON = 'data:image/svg+xml;charset=UTF-8,' + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="48" viewBox="0 0 36 44">' +
    '<path d="M6.76 28.68A15.5 15.5 0 1 1 29.24 28.68L18 40.5Z" fill="#3E3A34" ' +
        'stroke="#ffffff" stroke-width="2.6" stroke-linejoin="round"/>' +
    '<path d="M11.5 18.2 18 12.5l6.5 5.7V25a.8.8 0 0 1-.8.8h-11a.8.8 0 0 1-.8-.8z" ' +
        'fill="none" stroke="#ffffff" stroke-width="2.1" stroke-linejoin="round"/></svg>');

function renderHome() {
    if (!homePosition) {
        if (homeMarker) { homeMarker.setMap(null); homeMarker = null; }
        return;
    }
    var pos = new naver.maps.LatLng(homePosition.lat, homePosition.lng);
    if (homeMarker) {
        homeMarker.setPosition(pos);
    } else {
        homeMarker = new naver.maps.Marker({
            position: pos, map: map, zIndex: 300, title: '우리집',
            icon: {
                url: HOME_ICON,
                size: new naver.maps.Size(40, 48),
                scaledSize: new naver.maps.Size(40, 48),
                anchor: new naver.maps.Point(20, 46)
            }
        });
    }
}

/* 집을 찍으려면 시트를 닫아야 하는데, 닫으면 보던 학교가 해제된다.
   집만 바꾸려던 것이지 보던 것을 그만두려던 게 아니므로, 찍기 전에
   무엇을 보고 있었는지 붙잡아뒀다가 끝나면 그리로 돌아간다. */
var pickReturnEntry = null;

function startPickHome() {
    pickingHome = true;
    pickReturnEntry = selectedEntry;      // closeSheet가 지우기 전에 붙잡는다
    document.body.classList.add('picking');
    document.getElementById('pickbar').classList.add('show');
    closePanels();
    closeSheet();
    clearRoute();                         // 집이 바뀌면 이 경로는 의미가 없다
}

function cancelPickHome() {
    pickingHome = false;
    document.body.classList.remove('picking');
    document.getElementById('pickbar').classList.remove('show');

    var back = pickReturnEntry;
    pickReturnEntry = null;
    // 취소했으면 원래 경로가 그대로, 새로 찍었으면 새 집 기준으로 다시 계산된다.
    if (back) selectSchool(back);
}

function setHome(coord) {
    homePosition = { lat: coord.lat(), lng: coord.lng() };
    saveHome();
    renderHome();
    updateHomeUI();
    cancelPickHome();
}

function updateHomeUI() {
    document.getElementById('homeBtn').classList.toggle('set', !!homePosition);
}

/* ── 자동차 소요시간 ──────────────────────────────────────────
   학교를 열 때 그 학교 하나만 물어본다. 233곳을 한꺼번에 계산하지 않는다.
   같은 집·같은 학교는 다시 묻지 않도록 기억해둔다. */
var commuteCache = {};
var commuteSeq = 0;

function homeKey() {
    return homePosition ? homePosition.lat.toFixed(5) + ',' + homePosition.lng.toFixed(5) : '';
}

/* 경로선은 두 겹으로 그린다. 흰 선을 밑에 깔아야 도로 위에서도 경계가 보인다.
   지도 앱들이 쓰는 방식이고, 한 겹만 그리면 비슷한 색 도로에 묻힌다. */
var routeLines = [];

function clearRoute() {
    routeLines.forEach(function(l) { l.setMap(null); });
    routeLines = [];
}

function drawRoute(path) {
    clearRoute();
    if (!path || path.length < 2) return;

    // 경계선과 달리 아주 조금만 솎아낸다. 경계선은 넓은 구역의 테두리라
    // 22m쯤 어긋나도 안 보이지만, 경로선은 도로 위에 얹혀 있어야 해서
    // 그만큼 어긋나면 길을 벗어나 보인다. 여기서는 3m 기준으로 잡는다.
    // 어차피 한 경로는 점이 수백 개뿐이라 채움도 없어 가볍다.
    var pts = simplifyRing(path, 0.00003).map(function(c) {
        return new naver.maps.LatLng(c[1], c[0]);
    });

    // 더 굵게 하지는 않는다. 유턴처럼 같은 길을 왕복하는 구간에서는 가는 길과
    // 오는 길이 몇 픽셀 차이로 나란히 놓이는데, 선이 두꺼울수록 둘이 하나로
    // 뭉쳐 보인다. 굵기로는 왕복을 드러낼 수 없고 오히려 덮어버린다.
    [{ color: '#ffffff', weight: 11, z: 60 },
     { color: '#B84A22', weight: 6.5, z: 61 }].forEach(function(s) {
        routeLines.push(new naver.maps.Polyline({
            map: map, path: pts, zIndex: s.z,
            strokeColor: s.color, strokeWeight: s.weight,
            strokeOpacity: 0.95, strokeLineCap: 'round', strokeLineJoin: 'round'
        }));
    });
}

function showCommute(v) {
    var main = document.getElementById('sCommute');
    var note = document.getElementById('sCommuteNote');

    if (!v) {
        // 키가 아직 없거나 경로를 못 찾은 경우다. 실패를 알리기보다 원래 쓰던
        // 안내로 돌아간다. 사용자는 길찾기로 확인하면 되고, 놀랄 이유가 없다.
        main.textContent = '우리집에서 출발';
        note.textContent = '길찾기를 누르면 우리집이 출발지로 채워집니다.';
    } else {
        main.textContent = '지금 출발하면 ' + v.minutes + '분 · ' + v.km.toFixed(1) + 'km';
        // 통행료는 있을 때만 적는다. 없는 경로에까지 '0원'을 띄우면 잔소리가 된다.
        note.textContent = (v.toll ? '통행료 ' + v.toll.toLocaleString('ko-KR') + '원 · ' : '') +
                           '실시간 교통 기준이라 시간대에 따라 달라집니다.';
    }
}

function fetchCommute(entry) {
    var s = entry.rawData;
    var key = homeKey() + '|' + s['school_name'];

    if (commuteCache[key] !== undefined) {
        commuteSeq++;                     // 늦게 도착할 이전 응답을 무시시킨다
        showCommute(commuteCache[key]);
        drawRoute(commuteCache[key] && commuteCache[key].path);
        return;
    }

    var seq = ++commuteSeq;
    clearRoute();
    document.getElementById('sCommute').textContent = '소요시간 확인 중…';
    document.getElementById('sCommuteNote').textContent = '우리집에서 자동차로';

    fetch('/api/commute?slat=' + homePosition.lat + '&slng=' + homePosition.lng +
          '&dlat=' + s['latitude'] + '&dlng=' + s['longitude'])
        .then(function(r) { return r.json(); })
        .then(function(d) {
            // 기다리는 사이 다른 학교를 열었으면 그 화면을 덮어쓰지 않는다.
            if (seq !== commuteSeq) return;
            var v = (d && d.ok) ? { minutes: d.minutes, km: d.km, toll: d.toll, path: d.path } : null;
            commuteCache[key] = v;
            showCommute(v);
            drawRoute(v && v.path);
        })
        .catch(function() {
            if (seq === commuteSeq) showCommute(null);
        });
}

function clearHome() {
    homePosition = null;
    saveHome();
    renderHome();
    clearRoute();
    updateHomeUI();
    if (selectedEntry) fillSheet(selectedEntry);
    toast('우리집 위치를 지웠어요. 다시 누르면 정할 수 있어요.');
}

/* ── 시트 ─────────────────────────────────────────────────────
   단계를 두지 않는다. 열면 크게 열리고 닫는 것만 있다.
   끌기는 손잡이·제목에서만 받고, 내용 영역은 브라우저에 맡겨야 스크롤이 부드럽다. */
var sheet = document.getElementById('sheet');
var scrim = document.getElementById('scrim');
var sheetScroll = sheet.querySelector('.sheet-scroll');
var sheetTop = sheet.querySelector('.sheet-top');
var sheetOpen = false, dragY = 0, sheetH = 0;

function isWide() { return window.matchMedia('(min-width: 880px)').matches; }
function measureSheet() { sheetH = sheet.offsetHeight; }
measureSheet();

function settleSheet(open, animate) {
    sheetOpen = open;
    sheet.classList.toggle('animate', animate !== false);
    if (isWide()) {
        sheet.style.transform = open ? 'translateX(0)' : 'translateX(calc(-100% - 32px))';
    } else {
        // 닫은 위치를 픽셀로 굳히면 안 된다. 폰에서 주소창이 숨겨지면 화면이 커지고
        // 시트도 함께 커지는데 내려둔 거리는 그대로라 아래에 띠가 남는다.
        sheet.style.transform = open ? 'translateY(0)' : 'translateY(100%)';
        dragY = open ? 0 : sheet.offsetHeight;
    }
    scrim.classList.toggle('show', open);
    sheet.setAttribute('aria-hidden', open ? 'false' : 'true');
    if (!open) sheetScroll.scrollTop = 0;
    else sheetOpenedAt = Date.now();
}

/* 폰에서는 지도를 한 번 누르면 브라우저가 클릭 신호를 조금 늦게 한 번 더 보낸다.
   그 사이 시트가 열려 어두운 막이 화면을 덮으면, 늦게 도착한 클릭이 막에 떨어져
   방금 연 시트를 그대로 닫아버린다. (집을 찍으면 경로만 남고 시트가 사라지던 증상)
   시트를 띄운 바로 그 손짓이 뒤늦게 도착한 것이니 닫으라는 뜻일 리가 없다.

   '바깥을 눌러 닫기'에만 건다. X 버튼과 손잡이 끌기는 그대로여서,
   이 유예 때문에 시트를 못 닫는 상황은 생기지 않는다. */
var sheetOpenedAt = 0;

function closeSheetByTap() {
    if (Date.now() - sheetOpenedAt < 350) return;
    closeSheet();
    clearRoute();
}

window.addEventListener('resize', function() { measureSheet(); settleSheet(sheetOpen, false); });

function openSheet() {
    measureSheet();
    if (!sheetOpen) {
        // 닫힌 자리에서 출발해야 올라오는 것처럼 보인다. 애니메이션 없이 먼저 세워둔다.
        sheet.classList.remove('animate');
        sheet.style.transform = 'translateY(100%)';
        void sheet.offsetHeight;
    }
    // 다음 프레임에 열어야 시작 위치가 반영된 뒤 애니메이션이 걸린다.
    // 다만 화면이 안 그려지는 상황에서는 프레임이 오지 않으므로 시간으로도 한 번 더 건다.
    var fired = false;
    var go = function() {
        if (fired) return;
        fired = true;
        settleSheet(true, true);
    };
    requestAnimationFrame(go);
    setTimeout(go, 60);
}

function closeSheet() {
    settleSheet(false, true);
    if (selectedEntry) {
        var e = selectedEntry;
        selectedEntry = null;
        e.marker.setIcon(pinIcon(e.rawData['grade_class'], e.rawData['class_total'], false, has(e.rawData['merged'])));
        e.marker.setZIndex(50);
    }
}

document.getElementById('closeBtn').addEventListener('click', closeSheet);
scrim.addEventListener('click', closeSheetByTap);

/* 끌어서 닫기 */
var drag = null;

sheetTop.addEventListener('pointerdown', function(e) {
    if (isWide() || e.target.closest('#closeBtn')) return;
    drag = { y0: e.clientY, last: e.clientY, t: e.timeStamp, v: 0, moved: false };
    sheet.classList.remove('animate');
    sheetTop.setPointerCapture(e.pointerId);
});

sheetTop.addEventListener('pointermove', function(e) {
    if (!drag) return;
    var dy = e.clientY - drag.y0;
    if (Math.abs(dy) > 3) drag.moved = true;

    var dt = e.timeStamp - drag.t;
    if (dt > 0) { drag.v = (e.clientY - drag.last) / dt; drag.last = e.clientY; drag.t = e.timeStamp; }

    dragY = dy < 0 ? dy * 0.22 : dy;   // 위로는 저항을 걸어 끝을 알린다
    sheet.style.transform = 'translateY(' + dragY + 'px)';
    e.preventDefault();
});

function endDrag() {
    if (!drag) return;
    var v = drag.v, moved = drag.moved;
    drag = null;
    if (!moved) return;
    if (dragY > sheetH * 0.28 || v > 0.5) closeSheet();
    else settleSheet(true, true);
}
sheetTop.addEventListener('pointerup', endDrag);
sheetTop.addEventListener('pointercancel', endDrag);

/* ── 시트 내용 ────────────────────────────────────────────────── */
function fillSheet(entry) {
    var s = entry.rawData;
    var name = String(s['school_name']);

    document.getElementById('sName').textContent = name.replace(/\((국립|사립)\)/, '');
    document.getElementById('sAddr').textContent = String(s['address'] || '').trim();

    /* 통폐합 예정교는 학교명보다 먼저 알려야 한다. 희망해도 갈 수 없는 곳이라
       아래 내용을 아무리 읽어도 소용이 없기 때문이다. */
    var mergeBand = document.getElementById('sMerge');
    if (has(s['merged'])) {
        mergeBand.innerHTML = s['merged'] + ' 통폐합 예정' +
            '<em>전보 희망 대상이 아닙니다</em>';
        mergeBand.hidden = false;
    } else {
        mergeBand.hidden = true;
    }

    var badges = [];
    if (has(s['district'])) badges.push({ t: s['district'] + '교육지원청', c: '' });
    if (has(s['grade_class'])) {
        badges.push({ t: YEAR_NOW + ' ' + s['grade_class'] + '급지', c: 'key' });
    }
    if (name.indexOf('(국립)') > -1) badges.push({ t: '국립', c: '' });
    if (name.indexOf('(사립)') > -1) badges.push({ t: '사립', c: '' });
    /* 뱃지는 '지금 무엇인가'만 짧게 말한다. 기간은 아래 줄과 연혁이 맡는다.
       대용부설은 연구학교이긴 하나 성격이 달라서 이름 그대로 적는다. */
    if (has(s['research_topic'])) {
        var topic = String(s['research_topic']).trim();
        badges.push({ t: topic === '대용부설' ? '대용부설' : '연구학교', c: 'warm' });
    }
    if (has(s['ib_stage'])) badges.push({ t: 'IB ' + String(s['ib_stage']).trim() + '학교', c: 'warm' });
    if (has(s['future_basis'])) badges.push({ t: '미래학교', c: 'warm' });

    document.getElementById('sBadges').innerHTML = badges.map(function(b) {
        return '<span class="badge ' + b.c + '">' + b.t + '</span>';
    }).join('');

    /* 2027.3.1. 전입 가능 인원.
       0명과 '자료 없음'은 끝까지 가른다. 0명은 자리가 없다는 사실이고
       자료 없음은 우리가 모른다는 뜻이라, 섞으면 갈 수 있는 학교를
       못 간다고 알려주는 셈이 된다. */
    var mv = document.getElementById('sMoveIn');
    var mvNum = document.getElementById('sMoveInNum');
    var mvNote = document.getElementById('sMoveInNote');
    document.getElementById('sMoveInLab').textContent = YEAR_NOW + '.3.1. 전입 가능 인원';
    if (has(s['merged'])) {
        mv.className = 'movein merge';
        mvNum.innerHTML = '해당 없음';
        mvNote.textContent = '';
    } else if (has(s['campus_of'])) {
        // 캠퍼스는 따로 발령이 나지 않는다. 어디로 가야 하는지를 알려준다.
        mv.className = 'movein merge';
        mvNum.innerHTML = '본교 발령';
        mvNote.textContent = s['campus_of'] + ' 업무분장에 의함';
    } else if (has(s['movein'])) {
        var n = parseInt(s['movein'], 10) || 0;
        mv.className = 'movein ' + (n > 0 ? 'on' : 'zero');
        mvNum.innerHTML = n + '<u>명</u>';
        mvNote.textContent = '교원 수급 상황에 따라 달라질 수 있음';
    } else {
        mv.className = 'movein none';
        mvNum.innerHTML = '자료 없음';
        mvNote.textContent = '공립 전보 대상이 아닙니다';
    }

    // 직선거리는 적지 않는다. 대구는 강과 산 때문에 직선거리와 실제 경로가
    // 한쪽으로 크게 어긋나서, 학교를 고르는 근거로 쓸 수 없다.
    if (homePosition) {
        document.getElementById('sSetHome').textContent = '변경';
        fetchCommute(entry);
    } else {
        commuteSeq++;
        document.getElementById('sCommute').textContent = '우리집을 정해두면 편해요';
        document.getElementById('sCommuteNote').textContent =
            '학교까지 자동차로 몇 분인지 바로 볼 수 있어요.';
        document.getElementById('sSetHome').textContent = '설정';
    }

    /* 학급수·학생수·보직교사는 학교알리미 2026년 공시에서 온 값이다.
       총 학급은 저장된 값이 아니라 학년별 합 + 특수학급으로 계산한다.
       그래야 아래 표의 숫자와 화면 안에서 항상 맞아떨어진다. */
    var cls = [], stu = [];
    for (var g = 1; g <= 6; g++) {
        cls.push(parseInt(s['class_g' + g], 10) || 0);
        stu.push(parseInt(s['student_g' + g], 10) || 0);
    }
    var special = parseInt(s['class_special_now'], 10) || 0;
    var clsSum = cls.reduce(function(a, b) { return a + b; }, 0);
    var head = parseInt(s['head_teacher'], 10);

    /* 어느 해 값인지를 제목 앞에 적는다. 올해 공시가 아직이면 지난해 값을
       쓰는데, 2026 값을 2027이라고 말하지 않으려는 것이다. */
    var f = s.__filled || {};
    var clsYear = f['class_g1'] || f['class_special_now'] || YEAR_NOW;
    var headYear = f['head_teacher'] || YEAR_NOW;

    /* 연도는 제목 위에 따로 올린다. 한 줄에 붙이면 좁은 폰에서
       '2026 총 학급(특수)'가 칸을 넘는다. */
    function statK(year, label) {
        return '<div class="k"><i>' + year + '</i>' + label + '</div>';
    }

    document.getElementById('sStats').innerHTML =
        '<div class="stat">' + statK(YEAR_NOW, '급지') + '<div class="v">' +
            (has(s['grade_class']) ? s['grade_class'] : '—') + '</div></div>' +
        '<div class="stat">' + statK(clsYear, '총 학급(특수)') + '<div class="v">' +
            (clsSum + special) + '<u>학급(' + special + ')</u></div></div>' +
        '<div class="stat">' + statK(headYear, '보직교사') + '<div class="v">' +
            (isFinite(head) ? head : '—') + '<u>명</u></div></div>';

    // 소수점이 0이면 떼어낸다. 18.0이 아니라 18로 적는다.
    function avg(students, classes) {
        if (!classes) return null;
        var v = Math.round(students / classes * 10) / 10;
        return (v % 1 === 0 ? v.toFixed(0) : v.toFixed(1)) + '명';
    }

    var body = '';
    for (var i = 0; i < 6; i++) {
        var a = avg(stu[i], cls[i]);
        body += '<tr><td>' + (i + 1) + '학년</td>' +
                '<td class="' + (cls[i] === 0 ? 'none' : '') + '">' +
                    (cls[i] === 0 ? '없음' : cls[i]) + '</td>' +
                '<td class="' + (a ? '' : 'none') + '">' + (a || '—') + '</td></tr>';
    }
    /* 표의 숫자도 어느 해 공시인지 밝힌다. 다만 연도를 칸마다 붙이면
       좁은 폰에서 머리글이 쪼개지므로, 표 위에 한 번만 적는다. */
    var gradeYear = f['class_g1'] || f['student_g1'] || YEAR_NOW;
    document.getElementById('sGradesCap').textContent = gradeYear + ' 공시';
    document.getElementById('sGrades').innerHTML =
        '<thead><tr><th>학년</th><th>학급수</th>' +
        '<th>학급당 평균 학생 수</th></tr></thead>' +
        '<tbody>' + body + '</tbody>';

    function row(k, on, v) {
        return '<div class="row"><div class="k">' + k + '</div>' +
               '<div class="v' + (on ? '' : ' off') + '">' + (on ? v : '해당 없음') + '</div></div>';
    }

    /* 연차가 아니라 연도로 적는다. '5/5년차'는 내년에도 이어지는지를
       숨기지만 '2022–2026'은 드러낸다. 전보를 쓰는 교사에게
       '내년에도 연구학교인가'는 업무량을 가르는 질문이다. */
    var researchVal = s['research_topic'] +
        (has(s['research_from']) ? '<small>' + span(s['research_from'], s['research_to']) + '</small>' : '');

    // IB 인증 기간은 학교마다 달라 적지 않는다
    var ibVal = String(s['ib_stage']).trim() + '학교';

    var futureVal = (String(s['future_basis']).trim() === 'IB월드'
            ? 'IB 월드학교 자격' : '지정') +
        // 시작 연도를 모르는 월드학교는 아무 말도 덧붙이지 않는다.
        // '미상'이라고 적으면 모른다는 사실만 커 보이고 쓸모는 없다.
        (has(s['future_from'])
            ? '<small>' + span(s['future_from'], s['future_to']) + '</small>' : '');

    document.getElementById('sRows').innerHTML =
        row('연구학교', has(s['research_topic']), researchVal) +
        row('IB학교', has(s['ib_stage']), ibVal) +
        row('미래학교', has(s['future_basis']), futureVal);

    fillHistory(s);

    var lat = s['latitude'], lng = s['longitude'];
    document.getElementById('routeCar').onclick = function() { openNaverRoute('car', lat, lng, name); };
    document.getElementById('routeBus').onclick = function() { openNaverRoute('public', lat, lng, name); };
}

/* ── 연혁 ──────────────────────────────────────────────────────
   해마다 파일이 쌓이므로, 지난해와 올해를 나란히 놓기만 하면 된다.
   무엇이 끝나고 무엇이 새로 붙었는지는 두 해를 견줘서 그 자리에서 가른다.
   저장해 두지 않는 이유는 틀릴 수 있는 값을 하나 더 만들지 않기 위해서다. */
function fillHistory(s) {
    var box = document.getElementById('sHistory');
    var prev = s.__prev;
    if (!prev || !YEAR_PREV) { box.hidden = true; return; }

    /* 그 해 파일에 실제로 들어 있는 값만 쓴다. 지난해 값으로 메운 칸은
       그 해의 값이 아니므로 그 줄에 적지 않는다. */
    function classes(row) {
        var n = 0, any = false;
        for (var g = 1; g <= 6; g++) {
            if (has(row['class_g' + g])) any = true;
            n += parseInt(row['class_g' + g], 10) || 0;
        }
        if (!any) return null;
        return n + (parseInt(row['class_special_now'], 10) || 0);
    }

    /* 한 해짜리 지정은 기간을 적지 않는다. 줄 앞머리에 이미 그 해가 있어서
       '2026  연구학교(교육과정) 2026'이 되면 같은 말을 두 번 하는 꼴이다. */
    function period(from, to) {
        if (has(from) && has(to) && String(from).trim() === String(to).trim()) return '';
        return span(from, to);
    }

    function marks(row, skipClasses) {
        var m = {};
        if (has(row['grade_class'])) m.grade = String(row['grade_class']).trim();
        if (has(row['research_topic'])) {
            m.research = ('연구학교(' + String(row['research_topic']).trim() + ') ' +
                          period(row['research_from'], row['research_to'])).trim();
        }
        if (has(row['ib_stage'])) m.ib = 'IB ' + String(row['ib_stage']).trim();
        if (has(row['future_basis'])) {
            m.future = ('미래학교 ' + period(row['future_from'], row['future_to'])).trim();
        }
        if (!skipClasses) {
            var c = classes(row);
            if (c !== null) m.cls = c + '학급';
        }
        return m;
    }

    /* 연혁은 지난 해만 싣는다. 올해 값은 바로 위 뱃지·통계·지정 줄에
       이미 다 있어서, 여기 또 적으면 같은 말을 두 번 하게 된다.
       게다가 기간이 2026에 끝난 미래학교를 2027 칸에 적으면
       '2027 · 미래학교 2022–2026'처럼 읽는 사람이 멈칫한다. */
    var a = marks(prev, false);
    var now = marks(s, true);

    function tag(t, cls) {
        return '<span class="tag ' + cls + '">' + t + '</span>';
    }

    function line(year, m) {
        var out = '';
        if (m.grade) {
            // 올해와 다른 급지였으면 눈에 띄게 둔다
            var moved = now.grade && now.grade !== m.grade;
            out += tag(m.grade + '급지', moved ? 'move' : '');
        }
        ['research', 'ib', 'future'].forEach(function(k) {
            if (m[k]) out += tag(m[k], 'on');
        });
        if (m.cls) out += tag(m.cls, '');
        if (!out) out = '<span class="tag">자료 없음</span>';
        return '<div class="hrow"><div class="hy">' + year + '</div>' +
               '<div class="hb">' + out + '</div></div>';
    }

    box.innerHTML = '<div class="hcap">연혁</div>' + line(YEAR_PREV, a);
    box.hidden = false;
}

function selectSchool(entry) {
    if (selectedEntry && selectedEntry !== entry) {
        var p = selectedEntry;
        p.marker.setIcon(pinIcon(p.rawData['grade_class'], p.rawData['class_total'], false, has(p.rawData['merged'])));
        p.marker.setZIndex(50);
    }
    selectedEntry = entry;
    entry.marker.setIcon(pinIcon(entry.rawData['grade_class'], entry.rawData['class_total'], true, has(entry.rawData['merged'])));
    entry.marker.setZIndex(200);

    closePanels();
    fillSheet(entry);
    openSheet();
}

/* ── 데이터 불러오기 ───────────────────────────────────────────
   배포(Vercel)에서는 templates/index.html이 루트로 서빙되어 ../data 상대경로가 어긋난다.
   GitHub raw 절대주소를 쓰면 배포와 로컬 양쪽에서 같은 파일을 바라본다.
   데이터를 수정했을 때는 GitHub에도 올려야 배포본에 반영된다. */
/* 로컬에서는 아직 GitHub에 없는 파일도 봐야 해서 상대경로를 쓴다.
   저장소 루트에서 서버를 띄우고 /templates/index.html 로 연다. */
var LOCAL = location.hostname === 'localhost' || location.hostname === '127.0.0.1';
var BASE = LOCAL
    ? '../data/'
    : 'https://raw.githubusercontent.com/1-Ryu/daegu-school-map/refs/heads/main/data/';

/* 올해 파일에 아직 안 들어온 값만 지난해 값으로 메운다.
   급지·지정·전입가능은 절대 넣지 않는다 — 2027에 끝난 연구학교가
   2026 값으로 되살아나면 없는 지정을 있다고 말하는 셈이 된다. */
var FALLBACK_COLS = ['class_regular', 'class_special', 'class_total',
    'class_special_now', 'student_total', 'head_teacher'];
for (var _g = 1; _g <= 6; _g++) {
    FALLBACK_COLS.push('class_g' + _g, 'student_g' + _g);
}

function parseCsv(url) {
    return new Promise(function(resolve, reject) {
        Papa.parse(url, {
            download: true, header: true, dynamicTyping: true,
            complete: function(r) { resolve(r.data); },
            error: reject
        });
    });
}

function blank(v) {
    return v === '' || v === null || v === undefined;
}

function indexByCode(rows) {
    var m = {};
    rows.forEach(function(r) {
        var c = r && r['school_code'];
        if (c !== '' && c !== null && c !== undefined) m[String(c)] = r;
    });
    return m;
}

/* 어떤 해를 보여줄지는 index.json이 정한다.
   내년에는 2028.csv를 올리고 그 파일의 숫자만 바꾸면 된다. */
/* index.json은 늘 새로 받는다. 작아서 값이 싸고, 이 파일이 낡으면
   자료를 갈아도 옛 해가 계속 보인다 — 조용히 틀리는 쪽이라 가장 나쁘다.
   CSV는 index.json의 updated를 꼬리표로 달아, 기준일이 바뀔 때만 다시 받는다. */
fetch(BASE + 'year/index.json', { cache: 'no-store' })
    .then(function(r) { return r.json(); })
    .then(function(idx) {
        // rev는 자료를 새로 만들 때마다 바뀐다. 기준일(updated)은 날짜뿐이라
        // 같은 날 다시 만들면 안 바뀌어서 캐시 꼬리표로 쓸 수 없다.
        var rev = idx.rev || String(idx.updated || '').replace(/\D/g, '');
        var bust = rev ? '?v=' + rev : '';
        var cur = idx.latest;
        var prev = (idx.years || []).filter(function(y) { return y < cur; })[0];
        YEAR_NOW = cur;
        YEAR_PREV = prev || null;

        // 기준일도 index.json이 들고 있다. 자료를 갈 때 그 파일만 고치면 된다.
        var stamp = document.getElementById('dataStamp');
        if (stamp && idx.updated) {
            // 'V. 2026-12-03' — 판올림 표시처럼 짧게
            stamp.textContent = 'V. ' + String(idx.updated).replace(/\./g, '-');
        }

        return Promise.all([
            parseCsv(BASE + 'schools.csv' + bust),
            parseCsv(BASE + 'year/' + cur + '.csv' + bust),
            prev ? parseCsv(BASE + 'year/' + prev + '.csv' + bust) : Promise.resolve([])
        ]);
    })
    .then(function(res) {
        var curByCode = indexByCode(res[1]);
        var prevByCode = indexByCode(res[2]);

        res[0].forEach(function(base) {
            var lat = base['latitude'], lng = base['longitude'];
            var name = base['school_name'];
            if (!lat || !lng || !name) return;

            var code = String(base['school_code']);
            var cur = curByCode[code], old = prevByCode[code];
            if (!cur) return;                       // 그 해에 없던 학교

            var school = {};
            Object.keys(base).forEach(function(k) { school[k] = base[k]; });
            Object.keys(cur).forEach(function(k) { school[k] = cur[k]; });

            var filled = {};
            if (old) {
                FALLBACK_COLS.forEach(function(k) {
                    if (blank(school[k]) && !blank(old[k])) {
                        school[k] = old[k];
                        filled[k] = YEAR_PREV;
                    }
                });
            }
            school.__filled = filled;
            school.__prev = old || null;

            var marker = new naver.maps.Marker({
                position: new naver.maps.LatLng(lat, lng),
                map: null,
                icon: pinIcon(school['grade_class'], school['class_total'],
                              false, has(school['merged'])),
                zIndex: has(school['merged']) ? 40 : 50
            });

            var entry = { marker: marker, rawData: school };
            schoolDataMap[name] = entry;
            allEntries.push(entry);

            naver.maps.Event.addListener(marker, 'click', function() {
                if (selectedEntry === entry && sheetOpen) closeSheet();
                else selectSchool(entry);
            });
        });

        visibleEntries = allEntries.slice();
        renderMarkers(true);
    })
    .catch(function() {
        toast('학교 데이터를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.');
    });

/* ── 상단 검색 ────────────────────────────────────────────────── */
var searchInput = document.getElementById('searchInput');
var searchField = document.getElementById('searchfield');
var searchList = document.getElementById('searchlist');
var filterPanel = document.getElementById('filterpanel');

function closePanels() {
    searchList.classList.remove('show');
    filterPanel.classList.remove('show');
    document.getElementById('filterBtn').classList.remove('on');
}

function renderSearchList(q) {
    var hits = allEntries.filter(function(e) {
        return !q || String(e.rawData['school_name']).indexOf(q) > -1;
    }).slice(0, 40);

    searchList.innerHTML = hits.length === 0
        ? '<div class="empty">일치하는 학교가 없습니다</div>'
        : hits.map(function(e) {
              var s = e.rawData;
              return '<button data-name="' + String(s['school_name']).replace(/"/g, '&quot;') + '">' +
                     '<i style="background:' + toneFor(s['grade_class']).b + '"></i>' +
                     String(s['school_name']).replace(/\((국립|사립)\)/, '') +
                     '<em>' + s['class_total'] + '학급</em></button>';
          }).join('');

    filterPanel.classList.remove('show');
    document.getElementById('filterBtn').classList.remove('on');
    searchList.classList.add('show');
}

searchInput.addEventListener('focus', function() { renderSearchList(searchInput.value.trim()); });
searchInput.addEventListener('input', function() {
    searchField.classList.toggle('filled', searchInput.value.length > 0);
    renderSearchList(searchInput.value.trim());
});
document.getElementById('searchClear').addEventListener('click', function() {
    searchInput.value = '';
    searchField.classList.remove('filled');
    closePanels();
});

searchList.addEventListener('click', function(e) {
    var btn = e.target.closest('button[data-name]');
    if (!btn) return;
    var entry = schoolDataMap[btn.dataset.name];
    if (!entry) return;

    closePanels();
    searchInput.blur();

    map.setCenter(entry.marker.getPosition());
    map.setZoom(15);
    // 마커 교체는 미뤄서 처리되므로, 검색은 시트를 열기 전에 즉시 갱신해준다.
    renderMarkers(true);
    selectSchool(entry);
});

document.addEventListener('pointerdown', function(e) {
    if (!e.target.closest('#topbar')) closePanels();
}, true);

/* ── 필터 ─────────────────────────────────────────────────────── */
var DISTRICTS = ['동부', '서부', '남부', '달성', '군위'];

/* 지원청과 급지는 여러 개를 함께 고를 수 있어 목록으로 담는다.
   켜져 있는 것이 곧 '보고 있는 것'이라, 처음에는 모두 켜둔다. */
var DEFAULTS = {
    districts: DISTRICTS.slice(),
    grades: GRADE_FILTER.slice(),
    minClass: 1,
    research: '미설정',
    ib: '미설정',
    future: '미설정',
    mode: 'and'
};
var filters = JSON.parse(JSON.stringify(DEFAULTS));

/* 항목 이름은 [저장값, 화면표시] 순이다. IB는 칸이 6개라 '지정교/미지정교'를
   그대로 쓰면 폰에서 한 줄에 안 들어간다. 묶음 제목이 이미 'IB학교'라
   '지정/미지정'만으로도 뜻이 통해서 짧게 적는다. */
var CHIP_SETS = {
    fResearch: { key: 'research', items: [['미설정', '전체'], ['지정교', '지정'], ['미지정교', '미지정']] },
    fIb:       { key: 'ib',       items: [['미설정', '전체'], ['지정교', '지정'], ['관심', '관심'],
                                          ['후보', '후보'], ['월드', '월드'], ['미지정교', '미지정']] },
    fFuture:   { key: 'future',   items: [['미설정', '전체'], ['지정교', '지정'], ['미지정교', '미지정']] },
    fMode:     { key: 'mode',     items: [['and', '모두 만족'], ['or', '하나라도']] }
};

function renderChips() {
    Object.keys(CHIP_SETS).forEach(function(id) {
        var set = CHIP_SETS[id];
        document.getElementById(id).innerHTML = set.items.map(function(it) {
            var val = Array.isArray(it) ? it[0] : it;
            var label = Array.isArray(it) ? it[1] : it;
            var on = filters[set.key] === val;
            return '<button class="fchip' + (on ? ' on' : '') + '" data-set="' + id + '" data-val="' + val + '">' + label + '</button>';
        }).join('');
    });

    // 켜진 것이 곧 보고 있는 것이다. 지원청도 여러 개를 함께 고를 수 있다.
    document.getElementById('fDistrict').innerHTML = DISTRICTS.map(function(d) {
        var on = filters.districts.indexOf(d) > -1;
        return '<button class="fchip' + (on ? ' on' : '') + '" data-district="' + d + '">' + d + '</button>';
    }).join('') +
    // 지원청 구역은 학교를 거르는 조건이 아니라 지도에 겹쳐 볼 것을 정하는 스위치다.
    // 지원청별 구분이라는 뜻이 같아 이 줄 끝에 두되, 오른쪽 끝으로 밀어 조건 칩과 구분한다.
    '<button class="fchip bd' + (boundaryOn ? ' on' : '') + '" id="boundaryChip" ' +
    'title="지도에 지원청 경계선 표시">구역</button>';

    /* 급지 칩은 색 견본을 함께 보여준다. 이것이 곧 마커 색의 범례다.
       '급지 없음'도 칩으로 둔다. 국립·사립·통폐합 예정교는 급지가 없는데,
       칩이 없으면 급지를 좁혀도 이 학교들만 계속 지도에 남아 있었다. */
    var allOn = filters.grades.length === GRADE_FILTER.length;
    document.getElementById('fGrade').innerHTML =
        '<button class="fchip grade' + (allOn ? ' on' : '') + '" data-grade-all="1">전체</button>' +
        GRADE_FILTER.map(function(g) {
            var on = filters.grades.indexOf(g) > -1;
            var label = g === '없음' ? '급지 없음' : g + '급지';
            return '<button class="fchip grade' + (on ? ' on' : '') + '" data-grade="' + g + '">' +
                   '<i class="sw" style="background:' + toneFor(g === '없음' ? '' : g).b + '"></i>' +
                   label + '</button>';
        }).join('');
}

function activeFilterCount() {
    var n = 0;
    if (filters.districts.length !== DISTRICTS.length) n++;
    if (filters.grades.length !== GRADE_FILTER.length) n++;
    if (filters.minClass > 1) n++;
    if (filters.research !== '미설정') n++;
    if (filters.ib !== '미설정') n++;
    if (filters.future !== '미설정') n++;
    return n;
}

function updateFilterBadge() {
    var n = activeFilterCount();
    document.getElementById('filterCount').textContent = n;
    document.getElementById('filterCount').style.display = n === 0 ? 'none' : '';
    // 걸린 조건이 없으면 초기화 버튼을 숨겨 검색창에 자리를 내준다.
    document.getElementById('resetBtn').hidden = n === 0;
}

filterPanel.addEventListener('click', function(e) {
    var chip = e.target.closest('.fchip');
    if (!chip) return;

    if (chip.id === 'boundaryChip') { toggleBoundaries(); return; }

    function toggleIn(list, v) {
        var i = list.indexOf(v);
        if (i > -1) list.splice(i, 1);
        else list.push(v);
    }

    if (chip.dataset.gradeAll) {
        // '전체'는 켜고 끄는 것이 아니라 한 번에 다 켜는 단추다
        filters.grades = GRADE_FILTER.slice();
    } else if (chip.dataset.grade) {
        toggleIn(filters.grades, chip.dataset.grade);
    } else if (chip.dataset.district) {
        toggleIn(filters.districts, chip.dataset.district);
    } else {
        filters[CHIP_SETS[chip.dataset.set].key] = chip.dataset.val;
    }

    renderChips();
    updateFilterBadge();
    applyFilters();
});

var classRange = document.getElementById('fClass');
classRange.addEventListener('input', function() {
    filters.minClass = parseInt(classRange.value, 10);
    document.getElementById('fClassVal').textContent =
        filters.minClass <= 1 ? '전체' : filters.minClass + '학급';
    updateFilterBadge();
});
classRange.addEventListener('change', applyFilters);


/* 집 버튼은 세 상태를 오간다.
   없음 → 찍기 시작 / 찍는 중 → 취소 / 있음 → 지움
   옮기는 것은 시트의 '변경'으로 한 번에 된다. */
document.getElementById('homeBtn').addEventListener('click', function() {
    if (pickingHome) cancelPickHome();
    else if (homePosition) clearHome();
    else startPickHome();
});
document.getElementById('pickCancel').addEventListener('click', cancelPickHome);
document.getElementById('sSetHome').addEventListener('click', startPickHome);

function applyFilters() {
    var matched = [];

    allEntries.forEach(function(entry) {
        var data = entry.rawData;
        var isMatch = true;

        if (filters.districts.indexOf(String(data['district']).trim()) === -1) isMatch = false;
        var gKey = has(data['grade_class']) ? String(data['grade_class']).trim() : '없음';
        if (filters.grades.indexOf(gKey) === -1) isMatch = false;

        var total = parseInt(data['class_total'], 10);
        if (!isNaN(total) && total < filters.minClass) isMatch = false;

        if (isMatch) {
            var activeCount = 0, passCount = 0;

            if (filters.research !== '미설정') {
                activeCount++;
                var hasResearch = has(data['research_topic']);
                if ((filters.research === '지정교' && hasResearch) ||
                    (filters.research === '미지정교' && !hasResearch)) passCount++;
            }

            if (filters.ib !== '미설정') {
                activeCount++;
                var hasIB = has(data['ib_stage']);
                var passIB;
                if (filters.ib === '지정교') passIB = hasIB;
                else if (filters.ib === '미지정교') passIB = !hasIB;
                else passIB = hasIB && String(data['ib_stage']).indexOf(filters.ib) > -1;
                if (passIB) passCount++;
            }

            if (filters.future !== '미설정') {
                activeCount++;
                // 연차 열이 연도 열로 바뀌었다. 지정 여부는 future_basis로 본다
                var hasFuture = has(data['future_basis']);
                if ((filters.future === '지정교' && hasFuture) ||
                    (filters.future === '미지정교' && !hasFuture)) passCount++;
            }

            if (activeCount > 0) {
                if (filters.mode === 'and' && passCount < activeCount) isMatch = false;
                if (filters.mode === 'or' && passCount === 0) isMatch = false;
            }
        }

        if (isMatch) matched.push(entry);
    });

    visibleEntries = matched;

    // 걸러진 학교의 시트가 열려 있으면 닫는다.
    if (selectedEntry && matched.indexOf(selectedEntry) === -1) { closeSheet(); clearRoute(); }

    renderMarkers(true);
}

function resetFilters() {
    filters = JSON.parse(JSON.stringify(DEFAULTS));
    classRange.value = 1;
    document.getElementById('fClassVal').textContent = '전체';
    renderChips();
    updateFilterBadge();
    applyFilters();
}

document.getElementById('filterBtn').addEventListener('click', function() {
    var show = !filterPanel.classList.contains('show');
    closePanels();
    if (show) {
        filterPanel.classList.add('show');
        this.classList.add('on');
    }
});
document.getElementById('fApply').addEventListener('click', function() {
    closePanels();
    toast(visibleEntries.length + '개 학교');
});
document.getElementById('fReset').addEventListener('click', resetFilters);
document.getElementById('resetBtn').addEventListener('click', function() {
    resetFilters();
    toast('조건을 모두 해제했습니다.');
});

loadHome();
renderHome();
updateHomeUI();
renderChips();
updateFilterBadge();
settleSheet(false, false);
