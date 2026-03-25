const axios = require('axios');
const cheerio = require('cheerio');
const puppeteer = require('puppeteer');
const { parsePrice, formatPrice } = require('../utils/priceParser');

const TIMEOUT = parseInt(process.env.REQUEST_TIMEOUT, 10) || 15000;
const HEADLESS = process.env.PUPPETEER_HEADLESS !== 'false';
const USER_AGENT =
  process.env.USER_AGENT ||
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

async function scrapeSkyscanner({ from, to, date, passengers = 1 }) {
  console.log(`  → [Skyscanner] 스크래핑 시작 (${from}→${to}, ${date})`);
  // 날짜를 YYMMDD 형식으로 변환
  const dateParts = date.split('-');
  const dateShort = `${dateParts[0].slice(2)}${dateParts[1]}${dateParts[2]}`;
  const url = `https://www.skyscanner.co.kr/transport/flights/${from}/${to}/${dateShort}/`;

  // 1차 시도: axios
  try {
    const result = await scrapeViaAxios(url, from, to, date, passengers);
    if (result && result.length > 0) return result;
    console.warn('  ⚠️  [Skyscanner] axios 결과 0개 — Puppeteer fallback 시도');
  } catch (err) {
    console.warn(`  ⚠️  [Skyscanner] axios 실패: ${err.message} — Puppeteer fallback 시도`);
  }

  // 2차 시도: Puppeteer
  return scrapeViaPuppeteer(url, from, to, date, passengers);
}

async function scrapeViaAxios(url, from, to, date, passengers) {
  const { data } = await axios.get(url, {
    headers: {
      'User-Agent': USER_AGENT,
      'Accept-Language': 'ko-KR,ko;q=0.9',
      Accept: 'text/html,application/xhtml+xml',
    },
    timeout: TIMEOUT,
  });

  const $ = cheerio.load(data);
  const items = [];

  $('[class*="Price_mainPriceContainer"], [class*="BpkPrice"], [data-testid*="price"]').each((i, el) => {
    if (i >= 3) return false;
    const priceText = $(el).text().trim();
    if (priceText) items.push({ priceText });
  });

  if (items.length === 0) return [];

  return items.map((r) => {
    const price = parsePrice(r.priceText);
    return {
      site: 'Skyscanner',
      price,
      currency: 'KRW',
      priceDisplay: price ? formatPrice(price) : r.priceText,
      airline: '항공사 정보 없음',
      departureTime: '-',
      arrivalTime: '-',
      duration: '-',
      url,
      logo: 'skyscanner',
      status: 'success',
    };
  });
}

async function scrapeViaPuppeteer(url, from, to, date, passengers) {
  let browser;
  try {
    browser = await puppeteer.launch({
      executablePath: process.env.PUPPETEER_EXECUTABLE_PATH || undefined,
      headless: HEADLESS,
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-blink-features=AutomationControlled',
      ],
    });

    const page = await browser.newPage();
    await page.setUserAgent(USER_AGENT);
    await page.setViewport({ width: 1280, height: 800 });

    // 내부 API 응답 인터셉트
    const capturedPrices = [];
    page.on('response', async (response) => {
      const resUrl = response.url();
      if (
        resUrl.includes('/apiservices/v3/flights') ||
        resUrl.includes('skyscanner') && resUrl.includes('pricing')
      ) {
        try {
          const json = await response.json();
          const itineraries =
            json?.content?.results?.itineraries ||
            json?.itineraries ||
            [];
          Object.values(itineraries).forEach((item) => {
            const price = item?.price?.raw || item?.pricingOptions?.[0]?.price?.raw;
            if (price && capturedPrices.length < 3) {
              capturedPrices.push({
                price: Math.round(price),
                priceDisplay: formatPrice(Math.round(price)),
              });
            }
          });
        } catch (_) {}
      }
    });

    await page.goto(url, { waitUntil: 'networkidle2', timeout: TIMEOUT });
    await page.waitForTimeout(4000);

    if (capturedPrices.length > 0) {
      return capturedPrices.map((r) => ({
        site: 'Skyscanner',
        price: r.price,
        currency: 'KRW',
        priceDisplay: r.priceDisplay,
        airline: '항공사 정보 없음',
        departureTime: '-',
        arrivalTime: '-',
        duration: '-',
        url,
        logo: 'skyscanner',
        status: 'success',
      }));
    }

    // DOM 직접 파싱
    const results = await page.evaluate(() => {
      const items = [];
      const selectors = [
        '[class*="Price_mainPriceContainer"]',
        '[data-testid*="price"]',
        '[class*="BpkPrice"]',
        '[class*="price"]',
      ];

      for (const sel of selectors) {
        const els = document.querySelectorAll(sel);
        if (els.length > 0) {
          els.forEach((el, i) => {
            if (i < 3) items.push({ priceText: el.textContent.trim() });
          });
          break;
        }
      }
      return items;
    });

    if (results.length === 0) {
      console.warn(`  ⚠️  [Skyscanner] DOM에서 가격 요소를 찾지 못했습니다 (URL: ${url})`);
      return [{
        site: 'Skyscanner',
        status: 'error',
        error: '결과를 파싱하지 못했습니다',
        url,
      }];
    }

    return results
      .filter((r) => r.priceText)
      .map((r) => {
        const price = parsePrice(r.priceText);
        return {
          site: 'Skyscanner',
          price,
          currency: 'KRW',
          priceDisplay: price ? formatPrice(price) : r.priceText,
          airline: '항공사 정보 없음',
          departureTime: '-',
          arrivalTime: '-',
          duration: '-',
          url,
          logo: 'skyscanner',
          status: 'success',
        };
      });
  } catch (err) {
    const isTimeout = err.name === 'TimeoutError' || err.message.includes('timeout');
    console.error(`  ❌ [Skyscanner] ${isTimeout ? '타임아웃' : '오류'}: ${err.message}`);
    return [{
      site: 'Skyscanner',
      status: isTimeout ? 'timeout' : 'error',
      error: isTimeout ? '15초 초과' : err.message,
    }];
  } finally {
    if (browser) await browser.close();
  }
}

module.exports = { scrapeSkyscanner };
