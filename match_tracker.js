/**
 * 매치 추적기.
 * ACT OverlayPlugin의 LogLine 이벤트를 받아서 매치 데이터 실시간 누적.
 * 매치 종료(시리즈 경험치) 시 LocalStorage 저장.
 */

(function() {
'use strict';

const STORAGE_KEY = 'cc_stats_archive_v1';
const SELF_NAME_KEY = 'cc_stats_self_name';

// ── 현재 매치 컨텍스트 ──
let currentMatch = null;
let selfName = localStorage.getItem(SELF_NAME_KEY) || null;

function emptyMatch(zoneId) {
  const zone = window.getZoneInfo(zoneId) || { name: `?(${zoneId})`, mode: 'unknown' };
  return {
    zone_id: zoneId,
    map: zone.name,
    mode: zone.mode,
    zone_enter_ts: null,       // 영역 진입 시각 (라이브 모드 ON 트리거)
    battle_warning_ts: null,   // "전투 시작 대기" 메시지 시각 (-30초 카운트다운 시작점)
    start_ts: null,            // 첫 액션 시각 (인게임 매치 타이머 시작과 일치)
    end_ts: null,
    players: {},                 // actor_id → { name, job, world }
    kills_by_actor: {},
    deaths_by_actor: {},
    assists_by_actor: {},
    death_events: [],            // {ts, victim, killer}
    attacks: [],                 // {ts, src, tgt}
    damage_dealt_by: {},
    damage_taken_by: {},
    healing_by: {},
    self_attacked: new Set(),
    attacked_self: new Set(),
    series_exp: null,

    // 가드 추적
    guard_active_until: 0,       // 가드 active 종료 시각 (초)
    guard_uses: 0,               // 가드 사용 횟수
    guard_taken_during: 0,       // 가드 active일 때 본인이 받은 피해 합계
    // 본인 max HP (가드 효율 계산용)
    self_max_hp: 0,
  };
}

function parseTs(s) {
  return new Date(s).getTime() / 1000;
}

// ── ACT raw 데미지/회복 디코딩 ──
// dmgHex의 처음 4글자(2byte)를 little-endian으로 정수 변환
function decodeAmount(dmgHex) {
  if (!dmgHex || dmgHex.length < 4) return 0;
  const swap = dmgHex.slice(2, 4) + dmgHex.slice(0, 2);
  const v = parseInt(swap, 16);
  return isNaN(v) ? 0 : v;
}

// ── 본인 캐릭터 식별 ──
function detectSelf(parts) {
  // 코드 02 (Set Primary Player)
  if (parts[0] === '02' && parts.length >= 4) {
    const name = parts[3];
    if (name && name !== selfName) {
      selfName = name;
      localStorage.setItem(SELF_NAME_KEY, name);
      console.log('[tracker] 본인 캐릭터 감지:', name);
    }
  }
}

// ── 새 매치 시작 ──
function startMatch(zoneId, ts) {
  if (currentMatch) finalizeMatch();
  currentMatch = emptyMatch(zoneId);
  currentMatch.zone_enter_ts = ts;  // 영역 진입 시각 (인게임 카운트다운 30초 포함) — start_ts fallback용
  // start_ts는 첫 21/22 액션 발생 시 설정 (카운트다운 중엔 액션 불가 → 인게임 타이머와 일치)
  console.log('[tracker] 매치 시작:', currentMatch.map);
}

// ── 매치 종료 ──
function finalizeMatch() {
  if (!currentMatch || !selfName) {
    currentMatch = null;
    return;
  }
  if (!currentMatch.series_exp) {
    // 미완료 매치 (영역 떠나서 강제 종료) — 저장 X
    console.log('[tracker] 매치 강제 종료 (시리즈 경험치 없음)');
    currentMatch = null;
    return;
  }

  // 어시스트 계산
  const assistsBy = {};
  for (const ev of currentMatch.death_events) {
    const windowStart = ev.ts - window.ASSIST_WINDOW_SEC;
    const assisters = new Set();
    for (const atk of currentMatch.attacks) {
      if (atk.ts >= windowStart && atk.ts <= ev.ts && atk.tgt === ev.victim) {
        if (atk.src !== ev.killer && atk.src !== ev.victim) {
          assisters.add(atk.src);
        }
      }
    }
    for (const a of assisters) {
      assistsBy[a] = (assistsBy[a] || 0) + 1;
    }
  }
  currentMatch.assists_by_actor = assistsBy;

  // 결과 판정
  const result = window.judgeResult(currentMatch.series_exp);

  // 팀 식별
  const enemies = new Set([
    ...currentMatch.self_attacked,
    ...currentMatch.attacked_self,
  ]);
  enemies.delete(selfName);

  const myTeam = [];
  const enemyTeam = [];
  for (const aid in currentMatch.players) {
    const p = currentMatch.players[aid];
    const playerData = {
      name: p.name,
      job: p.job,
      world: p.world,
      is_self: p.name === selfName,
      k: currentMatch.kills_by_actor[p.name] || 0,
      d: currentMatch.deaths_by_actor[p.name] || 0,
      a: currentMatch.assists_by_actor[p.name] || 0,
      damage_dealt: p.name === selfName ? (currentMatch.damage_dealt_by[selfName] || 0) : 0,
      healing_done: currentMatch.healing_by[p.name] || 0,
      carry_seconds: 0,
    };
    if (enemies.has(p.name)) enemyTeam.push(playerData);
    else myTeam.push(playerData);
  }

  // 본인이 my_team에 없으면 추가
  if (!myTeam.some(p => p.is_self) && selfName) {
    const selfP = currentMatch.players[
      Object.keys(currentMatch.players).find(aid => currentMatch.players[aid].name === selfName)
    ];
    if (selfP) {
      myTeam.unshift({
        name: selfName,
        job: selfP.job,
        world: selfP.world,
        is_self: true,
        k: currentMatch.kills_by_actor[selfName] || 0,
        d: currentMatch.deaths_by_actor[selfName] || 0,
        a: currentMatch.assists_by_actor[selfName] || 0,
        damage_dealt: currentMatch.damage_dealt_by[selfName] || 0,
        healing_done: currentMatch.healing_by[selfName] || 0,
        carry_seconds: 0,
      });
    }
  }

  // 모드 보정 (인원수)
  let mode = currentMatch.mode;
  if (mode === 'unknown') {
    const n = Object.keys(currentMatch.players).length;
    if (n === 10) mode = 'cc';
    else if (n >= 60) mode = 'fl';
    else if (n >= 40) mode = 'rw';
  }

  // start_ts (첫 액션 시각) 우선, 없으면 zone_enter_ts(영역 진입), 그것도 없으면 현재 시각
  const startTsSec = currentMatch.start_ts || currentMatch.zone_enter_ts;
  const startTs = startTsSec ? new Date(startTsSec * 1000) : new Date();
  const endTs = currentMatch.end_ts ? new Date(currentMatch.end_ts * 1000) : new Date();
  const durSec = Math.max(1, Math.round((endTs - startTs) / 1000));

  // date/time은 로컬 시간대 기준으로 통일 (toISOString은 UTC라 자정 전후 날짜가 어긋남)
  const pad = (n) => String(n).padStart(2, '0');
  const localDate = `${endTs.getFullYear()}-${pad(endTs.getMonth()+1)}-${pad(endTs.getDate())}`;
  const localTime = `${pad(endTs.getHours())}:${pad(endTs.getMinutes())}`;
  const localStamp = localDate.replace(/-/g, '') + pad(endTs.getHours()) + pad(endTs.getMinutes()) + pad(endTs.getSeconds());

  const matchJson = {
    match_id: 'live_' + localStamp,
    date: localDate,
    time: localTime,
    map: currentMatch.map,
    mode: mode,
    queue: '캐주얼',
    result: result,
    duration_seconds: durSec,
    duration_display: `${Math.floor(durSec/60)}:${String(durSec%60).padStart(2, '0')}`,
    series_exp: currentMatch.series_exp,
    guard_uses: currentMatch.guard_uses,
    guard_taken: currentMatch.guard_taken_during,
    guard_mitigated: currentMatch.guard_taken_during * 9,  // 가드 90% 감소 → 경감량 = ×9
    self_max_hp: currentMatch.self_max_hp,
    my_team: {
      team_name: '?',
      progress: null,
      kills_total: myTeam.reduce((s, p) => s + p.k, 0),
      deaths_total: myTeam.reduce((s, p) => s + p.d, 0),
      assists_total: myTeam.reduce((s, p) => s + p.a, 0),
      players: myTeam,
    },
    enemy_team: {
      team_name: '?',
      progress: null,
      kills_total: enemyTeam.reduce((s, p) => s + p.k, 0),
      deaths_total: enemyTeam.reduce((s, p) => s + p.d, 0),
      assists_total: enemyTeam.reduce((s, p) => s + p.a, 0),
      players: enemyTeam,
    },
    notes: '라이브 추출 (ACT 이벤트)',
    source: 'live',
  };

  saveMatch(matchJson);
  console.log('[tracker] 매치 종료 + 저장:', matchJson.map, result);

  // UI 갱신 콜백
  if (typeof window.onMatchSaved === 'function') {
    window.onMatchSaved(matchJson);
  }

  currentMatch = null;
}

// ── LocalStorage 영구 저장 ──
function loadArchive() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { matches: [] };
    return JSON.parse(raw);
  } catch (e) {
    console.error('archive 로드 실패:', e);
    return { matches: [] };
  }
}

function saveArchive(archive) {
  archive.last_update = new Date().toISOString();
  archive.total_count = archive.matches.length;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(archive));
}

function saveMatch(matchJson) {
  const archive = loadArchive();
  // 중복 방지 (date + time + map)
  const key = `${matchJson.date}_${matchJson.time}_${matchJson.map}`;
  const idx = archive.matches.findIndex(
    m => `${m.date}_${m.time}_${m.map}` === key
  );
  if (idx >= 0) {
    archive.matches[idx] = matchJson;
  } else {
    archive.matches.push(matchJson);
  }
  archive.matches.sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));
  saveArchive(archive);
}

// ── 외부 export ──
window.MatchTracker = {
  loadArchive, saveArchive, saveMatch,
  getCurrentMatch: () => currentMatch,
  getSelfName: () => selfName,
  setSelfName: (n) => { selfName = n; localStorage.setItem(SELF_NAME_KEY, n); },
  importFromJSON: (matches) => {
    const archive = loadArchive();
    let added = 0;
    for (const m of matches) {
      const key = `${m.date}_${m.time}_${m.map}`;
      if (!archive.matches.some(x => `${x.date}_${x.time}_${x.map}` === key)) {
        archive.matches.push(m);
        added++;
      }
    }
    archive.matches.sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));
    saveArchive(archive);
    return added;
  },
  clearArchive: () => localStorage.removeItem(STORAGE_KEY),
};

// ── LogLine 핸들러 ──
window.onLogLine = function(parts) {
  if (!parts || parts.length < 2) return;
  const code = parts[0];

  detectSelf(parts);

  // 영역 변경 (코드 01)
  if (code === '01' && parts.length >= 3) {
    const zid = (parts[2] || '').toUpperCase();
    const zone = window.getZoneInfo(zid);
    if (zone) {
      startMatch(zid, parts[1] ? parseTs(parts[1]) : Date.now() / 1000);
    } else {
      // PvP 영역 아님 (도시) → 진행 중 매치 종료
      if (currentMatch) finalizeMatch();
    }
    return;
  }

  if (!currentMatch) return;

  // 플레이어 추가 (코드 03)
  if (code === '03' && parts.length >= 9) {
    const aid = parts[2];
    const name = parts[3];
    // 매번 덮어쓰기 — 매치 시작 전 직업 변경한 케이스 대응 (CC는 매치 중 직업 변경 불가)
    if (aid && aid.startsWith('10') && aid.length === 8) {
      currentMatch.players[aid] = {
        name: name,
        job: window.getJobName(parts[4] || ''),
        world: parts[8] || '?',
      };
    }
    // 본인 maxHP 추출 (parts[11])
    if (name === selfName && parts.length > 11) {
      const mhp = parseInt(parts[11]) || 0;
      if (mhp > currentMatch.self_max_hp) currentMatch.self_max_hp = mhp;
    }
    return;
  }

  // 사망 이벤트 (코드 25)
  if (code === '25' && parts.length >= 6) {
    const ts = parseTs(parts[1]);
    const victim = parts[3];
    const killer = parts[5];
    currentMatch.death_events.push({ ts, victim, killer });
    currentMatch.deaths_by_actor[victim] = (currentMatch.deaths_by_actor[victim] || 0) + 1;
    if (killer && killer !== victim) {
      currentMatch.kills_by_actor[killer] = (currentMatch.kills_by_actor[killer] || 0) + 1;
    }
    return;
  }

  // 액션 사용 (코드 21/22) — 어시 추적 + 팀 식별 + raw 디코딩 데미지/회복
  if ((code === '21' || code === '22') && parts.length >= 10) {
    if (!currentMatch.start_ts) currentMatch.start_ts = parseTs(parts[1]);
    const ts = parseTs(parts[1]);
    const src = parts[3];
    const tgt = parts[7];
    const flags = parts[8] || '0';
    const dmgHex = parts[9] || '0';

    if (src && tgt && src !== tgt) {
      currentMatch.attacks.push({ ts, src, tgt });
    }
    // 본인 관여 → 적 식별
    if (src === selfName && tgt !== selfName) {
      currentMatch.self_attacked.add(tgt);
    }
    if (tgt === selfName && src !== selfName) {
      currentMatch.attacked_self.add(src);
    }

    // === Raw 데미지/회복 디코딩 ===
    const value = decodeAmount(dmgHex);
    if (value > 0) {
      const actionType = flags.charAt(0);
      const isDamage = actionType === '1' || actionType === '3';
      const isHeal = actionType === '4';

      if (isDamage) {
        if (src === selfName) {
          currentMatch.damage_dealt_by[selfName] = (currentMatch.damage_dealt_by[selfName] || 0) + value;
        }
        if (tgt === selfName && src !== selfName) {
          currentMatch.damage_taken_by[selfName] = (currentMatch.damage_taken_by[selfName] || 0) + value;
          // 가드 active 중 받은 피해
          if (ts <= currentMatch.guard_active_until) {
            currentMatch.guard_taken_during += value;
          }
        }
      } else if (isHeal) {
        currentMatch.healing_by[src] = (currentMatch.healing_by[src] || 0) + value;
      }
    }
    return;
  }

  // 상태 효과 (코드 26) — 가드 부여 추적
  // 26|ts|statusId|statusName|duration|sourceId|sourceName|targetId|targetName|...
  if (code === '26' && parts.length >= 9) {
    const statusId = (parts[2] || '').toUpperCase();
    const duration = parseFloat(parts[4]) || 0;
    const targetName = parts[8];
    if (statusId === 'BEE' && targetName === selfName) {
      const ts = parseTs(parts[1]);
      currentMatch.guard_active_until = Math.max(currentMatch.guard_active_until, ts + duration);
      currentMatch.guard_uses++;
    }
    return;
  }

  // 30|ts|statusId|... → 상태 해제 (가드 조기 종료 — 다른 액션·재사용 케이스)
  if (code === '30' && parts.length >= 9) {
    const statusId = (parts[2] || '').toUpperCase();
    const targetName = parts[8];
    if (statusId === 'BEE' && targetName === selfName) {
      const ts = parseTs(parts[1]);
      if (currentMatch.guard_active_until && ts < currentMatch.guard_active_until) {
        currentMatch.guard_active_until = ts;
      }
    }
    return;
  }

  // 채팅 메시지 (코드 00)
  if (code === '00' && parts.length >= 5) {
    const ch = parts[2];
    const text = parts[4] || '';

    // 시리즈 경험치 = 매치 결과
    if (text.includes('시리즈 경험치') && selfName && text.includes(selfName)) {
      const m = text.match(/경험치를 (\d+)/);
      if (m) {
        currentMatch.series_exp = parseInt(m[1]);
        currentMatch.end_ts = parseTs(parts[1]);
        finalizeMatch();
        return;
      }
    }

    // 전투 시작 대기 메시지 → -30초 카운트다운 시작점
    if (text.includes('전투가 시작될 때까지') && !currentMatch.battle_warning_ts) {
      currentMatch.battle_warning_ts = parseTs(parts[1]);
      console.log('[tracker] 전투 시작 카운트다운 (-30s)');
    }

    // 데미지 메시지로 팀 식별 보조 (수치는 raw 디코딩 사용, 메시지는 적/아군 판별만)
    let m = text.match(/(\S+?)에게 피해를 \d+ 주었습니다/);
    if (m && window.DMG_CHANNELS.DEALT_BY_SELF.includes(ch)) {
      currentMatch.self_attacked.add(m[1]);
    }

    // 처치 메시지 → 팀 식별 강화
    m = text.match(/(\S+?)(?:이|가)\s+(\S+?)을?(?:를)?\s+쓰러뜨렸/);
    if (m) {
      const killer = m[1];
      const victim = m[2];
      if (killer === selfName) currentMatch.self_attacked.add(victim);
      else if (victim === selfName) currentMatch.attacked_self.add(killer);
    }
  }
};

// ── ACT OverlayPlugin 이벤트 등록 ──
function attachListener() {
  if (typeof addOverlayListener !== 'undefined') {
    addOverlayListener('LogLine', (e) => {
      // OverlayPlugin은 line을 이미 split된 array로 보냄. legacy string도 처리.
      const parts = Array.isArray(e.line) ? e.line : (e.rawLine || e.line || '').split('|');
      window.onLogLine(parts);
    });
    // ChangePrimaryPlayer = 본인 캐릭터 변경 (ACT 시작 후에도 발생)
    addOverlayListener('ChangePrimaryPlayer', (e) => {
      if (e.charName) {
        if (e.charName !== selfName) {
          selfName = e.charName;
          localStorage.setItem(SELF_NAME_KEY, e.charName);
          console.log('[tracker] 본인 캐릭터 (ChangePrimaryPlayer):', e.charName);
        }
      }
    });
    if (typeof startOverlayEvents === 'function') startOverlayEvents();
    console.log('[tracker] LogLine 리스너 등록');
  } else if (typeof OverlayPluginApi !== 'undefined') {
    document.addEventListener('onLogEvent', (e) => {
      for (const line of (e.detail.logs || [])) {
        window.onLogLine(line.split('|'));
      }
    });
    console.log('[tracker] LogLine 리스너 등록 (OverlayPluginApi)');
  } else {
    console.log('[tracker] OverlayPlugin 미감지');
  }

  // OverlayPluginApi.callHandler 로 즉시 본인 정보 조회 시도
  if (typeof callOverlayHandler === 'function') {
    callOverlayHandler({ call: 'getCombatants' }).then((r) => {
      if (r && r.combatants) {
        const me = r.combatants.find(c => c.OwnerID === 0 && c.Type === 1);
        // 위 조건이 맞을지 모름 — 백업 시도일 뿐
      }
    }).catch(() => {});
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', attachListener);
} else {
  attachListener();
}

})();
