const express = require('express');
const router = express.Router();
const { resolveAirportCode } = require('../utils/airportCodes');
const { formatPrice } = require('../utils/priceParser');
const cache = require('../utils/cache');
const { runAllScrapers, SCRAPERS } = require('../scrapers/index');

/**
 * 파라미터 유효성 검사
 */
function validateParams({ from, to, date, passengers }) {
  if (!from) return '출발지(from)를 입력해주세요.';
  if (!to) return '도착지(to)를 입력해주세요.';
  if (!date) return '출발 날짜(date)를 입력해주세요.';

  const fromCode = resolveAirportCode(from);
  const toCode = resolveAirportCode(to);

  if (!fromCode) return `지원하지 않는 출발지입니다: "${from}"`;
  if (!toCode) return `지원하지 않는 도착지입니다: "${to}"`;

  const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
  if (!dateRegex.test(date)) return '날짜 형식이 올바르지 않습니다 (YYYY-MM-DD).';

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const inputDate = new Date(date);
  if (inputDate < today) return '오늘 이후 날짜를 입력해주세요.';

  const pax = parseInt(passengers, 10);
  if (isNaN(pax) || pax < 1 || pax > 9) return '인원수는 1~9명이어야 합니다.';

  return null;
}

function buildResponse(from, to, date, passengers, results, errors) {
  const sorted = results
    .filter((r) => r.price != null)
    .sort((a, b) => a.price - b.price)
    .map((r, i) => ({ rank: i + 1, ...r }));

  const lowest = sorted[0] || null;

  return {
    success: true,
    searchInfo: {
      from,
      to,
      date,
      passengers: parseInt(passengers, 10),
      searchedAt: new Date().toISOString(),
    },
    results: sorted,
    lowestPrice: lowest
      ? { site: lowest.site, price: lowest.price, priceDisplay: lowest.priceDisplay, url: lowest.url }
      : null,
    errors,
  };
}

/**
 * GET /api/search
 * 일반 JSON 응답
 */
router.get('/search', async (req, res) => {
  const { from, to, date, passengers = 1 } = req.query;

  const error = validateParams({ from, to, date, passengers });
  if (error) return res.status(400).json({ success: false, error });

  const fromCode = resolveAirportCode(from);
  const toCode = resolveAirportCode(to);
  const pax = parseInt(passengers, 10);

  // 캐시 확인
  const cached = cache.get(fromCode, toCode, date, pax);
  if (cached) {
    return res.json({ ...cached, cached: true });
  }

  try {
    const { results, errors } = await runAllScrapers({
      from: fromCode,
      to: toCode,
      date,
      passengers: pax,
    });

    if (results.length === 0) {
      return res.status(500).json({
        success: false,
        error: '모든 사이트에서 데이터를 가져오지 못했습니다. 잠시 후 다시 시도해주세요.',
        errors,
      });
    }

    const response = buildResponse(fromCode, toCode, date, pax, results, errors);
    cache.set(fromCode, toCode, date, pax, response);
    res.json(response);
  } catch (err) {
    console.error('[API /search] 오류:', err);
    res.status(500).json({ success: false, error: '서버 오류가 발생했습니다.' });
  }
});

/**
 * GET /api/search/stream
 * Server-Sent Events로 결과 실시간 스트리밍
 */
router.get('/search/stream', async (req, res) => {
  const { from, to, date, passengers = 1 } = req.query;

  const error = validateParams({ from, to, date, passengers });
  if (error) {
    res.setHeader('Content-Type', 'text/event-stream');
    res.write(`data: ${JSON.stringify({ type: 'error', error })}\n\n`);
    return res.end();
  }

  const fromCode = resolveAirportCode(from);
  const toCode = resolveAirportCode(to);
  const pax = parseInt(passengers, 10);

  // SSE 헤더 설정
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();

  const send = (data) => {
    res.write(`data: ${JSON.stringify(data)}\n\n`);
  };

  // 캐시 확인
  const cached = cache.get(fromCode, toCode, date, pax);
  if (cached) {
    send({ type: 'start', total: SCRAPERS.length, cached: true });
    cached.results.forEach((r) => send({ type: 'result', data: r }));
    cached.errors.forEach((e) => send({ type: 'error', data: e }));
    send({ type: 'done', lowestPrice: cached.lowestPrice });
    return res.end();
  }

  send({ type: 'start', total: SCRAPERS.length });

  const allResults = [];
  const allErrors = [];

  try {
    await runAllScrapers(
      { from: fromCode, to: toCode, date, passengers: pax },
      ({ type, data }) => {
        if (type === 'result') allResults.push(data);
        if (type === 'error') allErrors.push(data);
        send({ type, data });
      }
    );

    const sorted = allResults
      .filter((r) => r.price != null)
      .sort((a, b) => a.price - b.price)
      .map((r, i) => ({ rank: i + 1, ...r }));

    const lowest = sorted[0] || null;

    const response = buildResponse(fromCode, toCode, date, pax, allResults, allErrors);
    cache.set(fromCode, toCode, date, pax, response);

    send({
      type: 'done',
      lowestPrice: lowest
        ? { site: lowest.site, price: lowest.price, priceDisplay: lowest.priceDisplay, url: lowest.url }
        : null,
      sortedResults: sorted,
    });
  } catch (err) {
    console.error('[API /search/stream] 오류:', err);
    send({ type: 'fatal', error: '서버 오류가 발생했습니다.' });
  }

  res.end();
});

module.exports = router;
