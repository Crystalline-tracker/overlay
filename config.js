/**
 * 크컨 분석 룰 (JS 버전).
 * Python config/ 와 동일한 데이터. 변경 시 양쪽 모두 동기화.
 */

// ── PvP 영역 매핑 ──
window.PVP_ZONES = {
  '408': { name: '팔라이스트라', mode: 'cc' },
  '409': { name: '화산심장', mode: 'cc' },
  '40A': { name: '절정의 구름', mode: 'cc' },
  '45C': { name: '동방어전', mode: 'cc' },
  '472': { name: '붉은사막', mode: 'cc' },
  '50D': { name: '바닷가 전투장', mode: 'cc' },
  '54D': { name: '하르모니아 전쟁도서관', mode: 'cc' },
};

// ── 직업 ID (hex) → 한국명 ──
window.JOBS = {
  '13': '나이트', '14': '몽크', '15': '전사', '16': '용기사', '17': '음유시인',
  '18': '백마도사', '19': '흑마도사', '1A': '비술사', '1B': '소환사', '1C': '학자',
  '1D': '도적', '1E': '닌자', '1F': '기공사', '20': '암흑기사', '21': '점성술사',
  '22': '사무라이', '23': '적마도사', '24': '청마도사', '25': '총검사', '26': '무도가',
  '27': '리퍼', '28': '현자', '29': '바이퍼', '2A': '픽토맨서',
};

// ── 시리즈 경험치 → 승/패 ──
window.judgeResult = function(exp) {
  if (exp === 900) return 'win';
  if (exp === 700) return 'loss';
  if (exp >= 800) return 'win';
  return 'loss';
};

// ── 어시 윈도우 (초) ──
window.ASSIST_WINDOW_SEC = 8;

// ── 데미지 채널 코드 ──
window.DMG_CHANNELS = {
  TAKEN_BY_SELF: ['30A9'],
  DEALT_BY_SELF: ['1329', '4129', '0F29'],
  TAKEN_BY_ALLY: ['3129', '4029'],
};

// ── 직업명 헬퍼 ──
window.getJobName = function(hex) {
  return window.JOBS[hex.toUpperCase()] || `?(${hex})`;
};

// ── 영역 정보 ──
window.getZoneInfo = function(zid) {
  return window.PVP_ZONES[zid.toUpperCase()] || null;
};
