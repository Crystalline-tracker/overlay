# Crystalline Tracker

FFXIV 크리스탈라인 컨플릭트(크컨) 라이브 전적 트래커 — ACT OverlayPlugin용.

## 🚀 설치 (1분)

ACT가 이미 설치되어 있고 OverlayPlugin이 활성화돼있다고 가정합니다.

1. ACT → **Plugins** 탭 → **OverlayPlugin.dll**
2. 좌측 **[New]** 클릭
3. 설정:
   - **Name**: 크컨 통계 (자유)
   - **Type**: MiniParse
   - **URL**:
     ```
     https://crystalline-tracker.github.io/overlay/dashboard.html
     ```
4. **OK** → 화면 우상단에 작은 위젯 등장
5. 드래그로 위치 조정, 우클릭 → **Lock Overlay** 고정

끝. 추가 설치 없음.

## 🎮 사용

### 접힌 상태 (작은 위젯)
- 승률 · 최근 10경기 W/L 표시
- 매치 진행 중: 🔴 빨간 원 + 실시간 KDA + 경과시간
- 클릭 → 펼친 풀 통계

### 펼친 상태
- **종합**: 승률 · KDA비율 · 연승/연패
- **본인 누적**: 매치 · 승/패 · K/D/A · DPM · HPM · 가드 효율
- **마지막 매치**: 종료 직후 자동 표시, 누적 평균 대비 비교 화살표
- **직업별**: 최근 5개 / 전체 토글
- **맵별**: 매치 수 · 승률
- **W/L 셀 hover**: 해당 매치 맵 · 직업 · KDA
- **직업 행 hover**: 가드 횟수 · DPM · HPM
- **맵 행 hover**: 해당 맵에서 직업별 승률 상위 3 · 하위 3

### 라이브 매치
- 인스턴스 진입 → "전투 시작 대기" 메시지 감지 → -30초 카운트다운
- 첫 액션 발생 → 실제 매치 타이머 시작
- 시리즈 경험치 메시지 감지 → 자동 매치 저장 + 통계 갱신

## 📊 데이터 정확도

| 항목 | 정확도 | 비고 |
|---|---|---|
| 승/패 | 100% | 시리즈 경험치 메시지 기준 |
| K/D | 100% | 사망 이벤트 (코드 25) |
| 어시 | 8초 윈도우 추정 | 게임과 ±1 정도 |
| DPM/HPM | 95%+ | raw 데미지 디코딩 |
| 가드 효율 | 90% 가정 (×9) | 경감량 = taken × 9 |

## 💾 데이터 저장

- 본인 PC의 브라우저 LocalStorage (key: `cc_stats_archive_v1`)
- 매치 데이터는 **본인 PC에만** 저장됨. 외부 전송 없음.
- 백업: F12 콘솔에서 `localStorage.getItem('cc_stats_archive_v1')` → JSON 복사
- 초기화: 위젯 우하단 **archive 리셋** 버튼 (확인 다이얼로그 1회)

## 🐛 문제 해결

| 증상 | 해결 |
|---|---|
| 위젯 안 보임 | ACT에서 overlay 우클릭 → Reload Overlay |
| "본인 캐릭터 감지 중..." 계속 | 매치 1회 진행 후 자동 인식 |
| 매치 종료해도 통계 안 갱신 | F12 콘솔에서 `[tracker]` 로그 확인 |
| 캐릭터명이 잘못됨 | F12 콘솔: `localStorage.removeItem('cc_stats_self_name'); location.reload()` |

## 🛠️ 동작 원리

- ACT가 FFXIV 네트워크 패킷 캡처
- OverlayPlugin이 LogLine 이벤트로 푸시
- 오버레이 JS가 실시간 처리:
  - 시리즈 경험치 메시지 → 매치 종료 감지
  - 가드 버프(BEE) → 가드 사용 추적
  - 사망 이벤트 → K/D 카운트
  - 데미지 이벤트 → DPM/HPM 계산
- 매치 종료 시 LocalStorage에 자동 저장

백그라운드 프로세스 0개. 게임 클라이언트 변조 X. ACT 표준 API 사용.

## 📜 라이선스

비상업 개인 사용 자유. ACT는 별도 (https://advancedcombattracker.com).
