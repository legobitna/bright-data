# ✈️ FlightDeal — 항공권 최저가 비교기

Google Flights, 네이버 항공, Kayak, Skyscanner 4개 사이트의 가격을 동시에 수집하여 최저가 순으로 비교해주는 서비스입니다.

## 실행 방법

```bash
# 1. 의존성 설치
npm install

# 2. 환경변수 파일 생성
cp .env.example .env

# 3. 개발 서버 실행
npm run dev

# 4. 브라우저에서 접속
# http://localhost:3000
```

## 기능

- 출발지/도착지 한글 도시명 또는 IATA 코드 입력 지원
- 4개 사이트 동시 스크래핑 (Promise.allSettled 병렬 실행)
- Server-Sent Events(SSE)로 결과 실시간 스트리밍
- 메모리 캐시(5분) — 동일 검색 재요청 즉시 응답
- 가격 오름차순 자동 정렬 및 최저가 배지 표시

## 환경변수

| 변수명 | 기본값 | 설명 |
|--------|--------|------|
| `PORT` | 3000 | 서버 포트 |
| `CACHE_TTL` | 300 | 캐시 유지 시간(초) |
| `USER_AGENT` | Chrome 120 | HTTP 요청에 사용할 User-Agent |
| `PUPPETEER_HEADLESS` | true | Puppeteer headless 모드 여부 |
| `REQUEST_TIMEOUT` | 15000 | 스크래퍼 타임아웃(ms) |

## API 엔드포인트

### 일반 JSON 검색
```
GET /api/search?from=ICN&to=NRT&date=2025-06-01&passengers=1
```

### SSE 스트리밍 검색
```
GET /api/search/stream?from=ICN&to=NRT&date=2025-06-01&passengers=1
```

## ⚠️ 알려진 한계 및 주의사항

### 1. 차단 가능성

Kayak, Skyscanner는 봇 감지가 강해서 일정 횟수 이상 요청 시 차단될 수 있습니다.  
로컬 개발 환경에서는 개인 IP를 사용하므로 어느 정도 동작하지만 클라우드 서버 배포 시 즉시 차단될 수 있습니다.  
이를 해결하려면 **Bright Data 레지덴셜 프록시** 연동이 필요합니다.

### 2. 실시간성

캐시(5분) 사용으로 완전한 실시간이 아닐 수 있습니다. 실제 예약 전 반드시 해당 사이트에서 재확인이 필요합니다.

### 3. 법적 고지

이 프로젝트는 교육/데모 목적으로 제작되었습니다. 각 사이트의 이용약관을 확인 후 사용하세요.

---

## 업그레이드 가이드 — Bright Data 프록시 연동

로컬에서 차단이 발생하면 Bright Data 레지덴셜 프록시를 연동하세요.

각 스크래퍼 파일의 Puppeteer 초기화 부분을 아래와 같이 수정합니다.

```javascript
// Before (Bright Data 없음)
const browser = await puppeteer.launch({ headless: true });

// After (Bright Data 프록시 적용)
const browser = await puppeteer.launch({
  headless: true,
  args: [
    '--proxy-server=brd.superproxy.io:22225',
  ]
});
const page = await browser.newPage();
await page.authenticate({
  username: 'brd-customer-XXXXX-zone-residential',
  password: 'YOUR_PASSWORD'
});
```

`.env` 파일에 아래 변수를 추가하세요:

```env
BRIGHT_DATA_HOST=brd.superproxy.io
BRIGHT_DATA_PORT=22225
BRIGHT_DATA_USERNAME=brd-customer-XXXXX-zone-residential
BRIGHT_DATA_PASSWORD=YOUR_PASSWORD
```
