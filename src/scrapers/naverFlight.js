const axios = require('axios');
const puppeteer = require('puppeteer');
const { parsePrice, formatPrice } = require('../utils/priceParser');

const TIMEOUT = parseInt(process.env.REQUEST_TIMEOUT, 10) || 15000;
const HEADLESS = process.env.PUPPETEER_HEADLESS !== 'false';
const USER_AGENT =
  process.env.USER_AGENT ||
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

async function scrapeNaverFlight({ from, to, date, passengers = 1 }) {
  console.log(`  → [네이버 항공] 스크래핑 시작 (${from}→${to}, ${date})`);

  // 1차 시도: 네이버 항공 내부 API
  try {
    const result = await scrapeViaApi({ from, to, date, passengers });
    if (result && result.length > 0) return result;
    console.warn('  ⚠️  [네이버 항공] API 결과 0개 — Puppeteer fallback 시도');
  } catch (err) {
    console.warn(`  ⚠️  [네이버 항공] API 실패: ${err.message} — Puppeteer fallback 시도`);
  }

  // 2차 시도: Puppeteer
  return scrapeViaPuppeteer({ from, to, date, passengers });
}

async function scrapeViaApi({ from, to, date, passengers }) {
  const depDate = date.replace(/-/g, '');
  const od = `${from}${to}`;

  const { data } = await axios.post(
    'https://airline-api.naver.com/graphql',
    {
      operationName: 'getInternationalList',
      query: `
        query getInternationalList($input: InternationalListInput!) {
          internationalList(input: $input) {
            results {
              airlines { name }
              price { adult }
              schedules {
                departure { time }
                arrival { time }
                duration
              }
            }
          }
        }
      `,
      variables: {
        input: {
          od,
          depDate,
          paxInfo: { adultCount: passengers },
          wayType: 'OW',
          fareType: 'Y',
        },
      },
    },
    {
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': USER_AGENT,
        Referer: 'https://flight.naver.com/',
      },
      timeout: TIMEOUT,
    }
  );

  const results = data?.data?.internationalList?.results || [];
  if (results.length === 0) return [];

  return results.slice(0, 3).map((r) => {
    const price = r.price?.adult || null;
    const schedule = r.schedules?.[0] || {};
    return {
      site: '네이버 항공',
      price,
      currency: 'KRW',
      priceDisplay: price ? formatPrice(price) : '가격 없음',
      airline: r.airlines?.[0]?.name || '항공사 정보 없음',
      departureTime: schedule.departure?.time || '-',
      arrivalTime: schedule.arrival?.time || '-',
      duration: schedule.duration ? `${Math.floor(schedule.duration / 60)}h ${schedule.duration % 60}m` : '-',
      url: `https://flight.naver.com/flights/international/${from}-${to}-${date.replace(/-/g, '')}?adult=${passengers}`,
      logo: 'naver-flight',
      status: 'success',
    };
  });
}

async function scrapeViaPuppeteer({ from, to, date, passengers }) {
  let browser;
  try {
    browser = await puppeteer.launch({
      executablePath: process.env.PUPPETEER_EXECUTABLE_PATH || undefined,
      headless: HEADLESS,
      args: ['--no-sandbox', '--disable-setuid-sandbox'],
    });

    const page = await browser.newPage();
    await page.setUserAgent(USER_AGENT);
    await page.setViewport({ width: 1280, height: 800 });

    const depDate = date.replace(/-/g, '');
    const url = `https://flight.naver.com/flights/international/${from}-${to}-${depDate}?adult=${passengers}`;

    await page.goto(url, { waitUntil: 'networkidle2', timeout: TIMEOUT });
    await page.waitForTimeout(3000);

    const results = await page.evaluate(() => {
      const items = [];
      const priceEls = document.querySelectorAll(
        '[class*="IndividualFlight_price"], [class*="price__"], [class*="Price"]'
      );

      priceEls.forEach((el, idx) => {
        if (idx >= 3) return;
        const text = el.textContent.trim();
        if (text) items.push({ priceText: text });
      });

      return items;
    });

    if (results.length === 0) {
      console.warn(`  ⚠️  [네이버 항공] DOM에서 가격 요소를 찾지 못했습니다 (URL: ${url})`);
      return [{
        site: '네이버 항공',
        status: 'error',
        error: '결과를 파싱하지 못했습니다',
        url: `https://flight.naver.com/flights/international/${from}-${to}-${depDate}`,
      }];
    }

    return results.slice(0, 3).map((r) => {
      const price = parsePrice(r.priceText);
      return {
        site: '네이버 항공',
        price,
        currency: 'KRW',
        priceDisplay: price ? formatPrice(price) : r.priceText,
        airline: '항공사 정보 없음',
        departureTime: '-',
        arrivalTime: '-',
        duration: '-',
        url: `https://flight.naver.com/flights/international/${from}-${to}-${depDate}?adult=${passengers}`,
        logo: 'naver-flight',
        status: 'success',
      };
    });
  } catch (err) {
    const isTimeout = err.name === 'TimeoutError' || err.message.includes('timeout');
    console.error(`  ❌ [네이버 항공] ${isTimeout ? '타임아웃' : '오류'}: ${err.message}`);
    return [{
      site: '네이버 항공',
      status: isTimeout ? 'timeout' : 'error',
      error: isTimeout ? '15초 초과' : err.message,
    }];
  } finally {
    if (browser) await browser.close();
  }
}

module.exports = { scrapeNaverFlight };
