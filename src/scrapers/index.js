const { scrapeGoogleFlights } = require('./googleFlights');
const { scrapeNaverFlight } = require('./naverFlight');
const { scrapeKayak } = require('./kayak');
const { scrapeSkyscanner } = require('./skyscanner');

const SCRAPERS = [
  { name: 'Google Flights', fn: scrapeGoogleFlights },
  { name: '네이버 항공', fn: scrapeNaverFlight },
  { name: 'Kayak', fn: scrapeKayak },
  { name: 'Skyscanner', fn: scrapeSkyscanner },
];

const TIMEOUT = parseInt(process.env.REQUEST_TIMEOUT, 10) || 15000;

function withTimeout(promise, ms, siteName) {
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      const result = [{ site: siteName, status: 'timeout', error: `${ms / 1000}초 초과` }];
      console.warn(`⏱  [TIMEOUT] ${siteName} — ${ms / 1000}초 초과`);
      resolve(result);
    }, ms);

    promise
      .then((result) => {
        clearTimeout(timer);
        resolve(result);
      })
      .catch((err) => {
        clearTimeout(timer);
        console.error(`💥 [ERROR] ${siteName} — ${err.message}`);
        resolve([{ site: siteName, status: 'error', error: err.message }]);
      });
  });
}

function logScraperResult(siteName, items) {
  const successes = items.filter((i) => i.status === 'success');
  const failures  = items.filter((i) => i.status !== 'success');

  if (successes.length === 0) {
    const reason = failures[0]?.error || '알 수 없는 오류';
    const icon   = failures[0]?.status === 'timeout' ? '⏱ ' : '❌';
    console.error(`${icon} [${siteName}] 결과 0개 — ${reason}`);
  } else {
    const prices = successes
      .map((i) => i.priceDisplay || `₩${i.price?.toLocaleString()}`)
      .join(', ');
    console.log(`✅ [${siteName}] ${successes.length}개 결과 — ${prices}`);
  }
}

/**
 * 모든 스크래퍼를 병렬로 실행하여 결과를 합산
 * @param {object} params - { from, to, date, passengers }
 * @param {function} [onResult] - 결과 하나씩 스트리밍 콜백 (SSE용)
 * @returns {{ results: Array, errors: Array }}
 */
async function runAllScrapers(params, onResult) {
  console.log(`\n🔍 검색 시작: ${params.from} → ${params.to} | ${params.date} | ${params.passengers}명`);
  console.log(`   스크래퍼: ${SCRAPERS.map((s) => s.name).join(', ')}\n`);

  const scraperPromises = SCRAPERS.map(({ name, fn }) =>
    withTimeout(fn(params), TIMEOUT, name)
  );

  const allResults = [];
  const errors = [];

  if (onResult) {
    // 스트리밍 모드: 완료된 스크래퍼부터 순차 콜백
    const promises = scraperPromises.map((p) =>
      p.then((items) => {
        logScraperResult(items[0]?.site || '?', items);
        items.forEach((item) => {
          if (item.status === 'success') {
            allResults.push(item);
            onResult({ type: 'result', data: item });
          } else {
            errors.push(item);
            onResult({ type: 'error', data: item });
          }
        });
      })
    );
    await Promise.all(promises);
  } else {
    // 일반 모드: 모든 완료 대기
    const settled = await Promise.allSettled(scraperPromises);
    settled.forEach(({ status, value }) => {
      if (status === 'fulfilled') {
        logScraperResult(value[0]?.site || '?', value);
        value.forEach((item) => {
          if (item.status === 'success') {
            allResults.push(item);
          } else {
            errors.push(item);
          }
        });
      }
    });
  }

  console.log(`\n📊 수집 완료 — 성공 ${allResults.length}개 / 실패 ${errors.length}개`);
  if (allResults.length === 0) {
    console.error('⚠️  모든 스크래퍼에서 결과를 가져오지 못했습니다.\n');
  }

  return { results: allResults, errors };
}

module.exports = { runAllScrapers, SCRAPERS };
