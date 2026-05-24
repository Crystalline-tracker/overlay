/**
 * archive(LocalStorage) → 대시보드 통계 계산.
 */

function buildLastMatchStat(m) {
  const s = (m.my_team.players || []).find(p => p.is_self) || {};
  const sec = m.duration_seconds || 0;
  const min = Math.max(sec / 60, 1);
  const dmg = s.damage_dealt || 0;
  const heal = s.healing_done || 0;
  const guardUses = m.guard_uses || 0;
  const guardMit = m.guard_mitigated || 0;
  const maxHp = m.self_max_hp || 0;
  return {
    date: m.date,
    time: m.time,
    map: m.map,
    job: s.job || '?',
    result: m.result,
    duration: m.duration_display || '-',
    k: s.k || 0,
    d: s.d || 0,
    a: s.a || 0,
    kda_ratio: ((s.k + s.a) / Math.max(s.d, 1)).toFixed(2),
    dpm: Math.round(dmg / min),
    hpm: Math.round(heal / min),
    guard_uses: guardUses,
    guard_mitigated: guardMit,
    guard_per_use: guardUses ? Math.round(guardMit / guardUses) : 0,
    guard_hp_ratio: maxHp ? (guardMit / maxHp).toFixed(1) : '0',
  };
}

window.calculateStats = function(modeFilter = 'cc') {
  const archive = window.MatchTracker.loadArchive();
  let matches = archive.matches || [];
  if (modeFilter) {
    matches = matches.filter(m => (m.mode || 'unknown') === modeFilter);
  }

  const total = matches.length;
  const wins = matches.filter(m => m.result === 'win').length;
  const losses = total - wins;

  // 본인 누적
  let selfK = 0, selfD = 0, selfA = 0;
  let selfDD = 0, selfHD = 0, selfCarry = 0, totalSec = 0;
  let guardUses = 0, guardMitigated = 0;
  let totalMaxHp = 0, hpCount = 0;
  const streak = [];

  for (const m of matches) {
    const s = (m.my_team.players || []).find(p => p.is_self);
    if (!s) continue;
    selfK += s.k || 0;
    selfD += s.d || 0;
    selfA += s.a || 0;
    selfDD += s.damage_dealt || 0;
    selfHD += s.healing_done || 0;
    selfCarry += s.carry_seconds || 0;
    totalSec += m.duration_seconds || 0;
    guardUses += m.guard_uses || 0;
    guardMitigated += m.guard_mitigated || 0;
    if (m.self_max_hp) { totalMaxHp += m.self_max_hp; hpCount++; }
    streak.push(m.result === 'win' ? 'W' : 'L');
  }
  const avgMaxHp = hpCount ? totalMaxHp / hpCount : 0;

  const totalMin = Math.max(totalSec / 60, 1);

  // 현재 스트릭
  let streakStr = '-';
  if (streak.length) {
    const cur = streak[streak.length - 1];
    let count = 0;
    for (let i = streak.length - 1; i >= 0; i--) {
      if (streak[i] === cur) count++;
      else break;
    }
    streakStr = `${count}${cur === 'W' ? '연승' : '연패'}`;
  }

  // 직업별 (last_played 시각도 추적)
  const byJob = {};
  for (const m of matches) {
    const s = (m.my_team.players || []).find(p => p.is_self);
    if (!s) continue;
    const job = s.job || '?';
    if (!byJob[job]) {
      byJob[job] = {
        matches: 0, wins: 0, k: 0, d: 0, a: 0,
        damage: 0, healing: 0, duration_sec: 0,
        guard_uses: 0, guard_mit: 0,
        last_played: '',
      };
    }
    byJob[job].matches++;
    if (m.result === 'win') byJob[job].wins++;
    byJob[job].k += s.k || 0;
    byJob[job].d += s.d || 0;
    byJob[job].a += s.a || 0;
    byJob[job].damage += s.damage_dealt || 0;
    byJob[job].healing += s.healing_done || 0;
    byJob[job].duration_sec += m.duration_seconds || 0;
    byJob[job].guard_uses += m.guard_uses || 0;
    byJob[job].guard_mit += m.guard_mitigated || 0;
    const ts = `${m.date} ${m.time}`;
    if (ts > byJob[job].last_played) byJob[job].last_played = ts;
  }
  const jobStats = Object.entries(byJob)
    .map(([job, s]) => {
      const min = Math.max(s.duration_sec / 60, 1);
      return {
        job,
        matches: s.matches,
        wins: s.wins,
        losses: s.matches - s.wins,
        winrate: s.matches ? `${(s.wins / s.matches * 100).toFixed(1)}%` : '-',
        avg_k: (s.k / s.matches).toFixed(1),
        avg_d: (s.d / s.matches).toFixed(1),
        avg_a: (s.a / s.matches).toFixed(1),
        kda_ratio: ((s.k + s.a) / Math.max(s.d, 1)).toFixed(2),
        dpm: Math.round(s.damage / min),
        hpm: Math.round(s.healing / min),
        guard_per_match: (s.guard_uses / s.matches).toFixed(1),
        guard_per_use: s.guard_uses ? Math.round(s.guard_mit / s.guard_uses) : 0,
        last_played: s.last_played,
      };
    });
  // 두 가지 정렬: 최근 플레이 / 매치 수
  const jobsByRecent = [...jobStats].sort((a, b) => b.last_played.localeCompare(a.last_played));
  const jobsByMatches = [...jobStats].sort((a, b) => b.matches - a.matches);

  // 맵별 (직업별 승률도 추적 → 호버 툴팁용)
  const byMap = {};
  for (const m of matches) {
    const mp = m.map || '?';
    if (!byMap[mp]) byMap[mp] = { matches: 0, wins: 0, byJob: {} };
    byMap[mp].matches++;
    if (m.result === 'win') byMap[mp].wins++;
    const sp = (m.my_team.players || []).find(p => p.is_self);
    if (sp) {
      const job = sp.job || '?';
      if (!byMap[mp].byJob[job]) byMap[mp].byJob[job] = { matches: 0, wins: 0 };
      byMap[mp].byJob[job].matches++;
      if (m.result === 'win') byMap[mp].byJob[job].wins++;
    }
  }
  const mapStats = Object.entries(byMap)
    .sort((a, b) => b[1].matches - a[1].matches)
    .map(([map, s]) => {
      // 직업별 승률 (해당 맵에서만) — 매치 수 무관, 모두 포함
      const jobsWr = Object.entries(s.byJob)
        .map(([job, js]) => ({
          job,
          matches: js.matches,
          wr_num: js.matches ? js.wins / js.matches : 0,
          wr: js.matches ? `${Math.round(js.wins / js.matches * 100)}%` : '-',
        }))
        .sort((a, b) => b.wr_num - a.wr_num);
      const top_jobs = jobsWr.slice(0, 3);
      // 하위 = 상위 3개 제외 후 가장 낮은 순으로 최대 3개
      const remainder = jobsWr.slice(3);
      const bottom_jobs = remainder.slice(-3).reverse();
      return {
        map,
        matches: s.matches,
        wins: s.wins,
        losses: s.matches - s.wins,
        winrate: s.matches ? `${(s.wins / s.matches * 100).toFixed(1)}%` : '-',
        top_jobs,
        bottom_jobs,
      };
    });

  // 최근 10매치를 매치별 상세 정보 객체 배열로 (툴팁용)
  const recent10Detailed = matches.slice(-10).reverse().map(m => {
    const sp = (m.my_team.players || []).find(p => p.is_self) || {};
    const dur = m.duration_seconds || 0;
    const min = Math.max(dur / 60, 1);
    return {
      result: m.result === 'win' ? 'W' : 'L',
      date: m.date,
      time: m.time,
      map: m.map,
      job: sp.job || '?',
      k: sp.k || 0,
      d: sp.d || 0,
      a: sp.a || 0,
      duration: m.duration_display || '-',
      dpm: Math.round((sp.damage_dealt || 0) / min),
      hpm: Math.round((sp.healing_done || 0) / min),
    };
  });

  return {
    last_update: new Date().toISOString().slice(0, 19).replace('T', ' '),
    total_matches: total,
    wins, losses,
    winrate: total ? `${(wins / total * 100).toFixed(1)}%` : '-',
    streak: streakStr,
    recent10: recent10Detailed,
    self: {
      k: selfK, d: selfD, a: selfA,
      avg_k: total ? (selfK / total).toFixed(1) : '0',
      avg_d: total ? (selfD / total).toFixed(1) : '0',
      avg_a: total ? (selfA / total).toFixed(1) : '0',
      kda_ratio: ((selfK + selfA) / Math.max(selfD, 1)).toFixed(2),
      dpm: Math.round(selfDD / totalMin),
      hpm: Math.round(selfHD / totalMin),
      guard_uses: guardUses,
      guard_mitigated: guardMitigated,
      guard_per_match: total ? (guardUses / total).toFixed(1) : '0',
      guard_per_use: guardUses ? Math.round(guardMitigated / guardUses) : 0,        // C: 가드당 평균 경감
      guard_hp_ratio: avgMaxHp ? (guardMitigated / total / avgMaxHp).toFixed(1) : '0',  // B: 매치당 체력 N개분
      avg_max_hp: Math.round(avgMaxHp),
    },
    last_match: matches.length ? buildLastMatchStat(matches[matches.length - 1]) : null,
    jobs: jobsByMatches,           // 기본 (전체 보기용)
    jobs_recent: jobsByRecent,     // 최근 사용 순
    maps: mapStats,
  };
};
