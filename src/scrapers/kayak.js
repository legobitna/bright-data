const puppeteer = require('puppeteer');
const { parsePrice, formatPrice } = require('../utils/priceParser');

const TIMEOUT = 30000;
const HEADLESS = process.env.PUPPETEER_HEADLESS !== 'false';
const USER_AGENT =
  process.env.USER_AGENT ||
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

function randomDelay(min = 1000, max = 3000) {
  return new Promise((resolve) =>
    setTimeout(resolve, Math.floor(Math.random() * (max - min)) + min)
  );
}

async function scrapeKayak({ from, to, date, passengers = 1 }) {
  console.log(`  → [Kayak] 스크래핑 시작 (${from}→${to}, ${date})`);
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
    await page.setExtraHTTPHeaders({
      'Accept-Language': 'ko-KR,ko;q=0.9,en-US;q=0.8,en;q=0.7',
      Accept:
        'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
      'Accept-Encoding': 'gzip, deflate, br',
    });

    const url = `https://www.kayak.co.kr/flights/${from}-${to}/${date}/${passengers}adults`;
    await page.goto(url, { waitUntil: 'networkidle2', timeout: TIMEOUT });

    await randomDelay(6000, 8000);

    // 가격 요소 대기
    await page
      .waitForSelector('[class*="price-text"], [class*="Base-picker-value"], [class*="f8F1-price"]', {
        timeout: 10000,
      })
      .catch(() => null);

    const results = await page.evaluate(() => {
      const items = [];
      const priceSelectors = [
        '[class*="price-text"]',
        '[class*="Base-picker-value"]',
        '[class*="f8F1-price"]',
        '[class*="price"]',
      ];

      let priceEls = [];
      for (const sel of priceSelectors) {
        const els = document.querySelectorAll(sel);
        if (els.length > 0) {
          priceEls = Array.from(els);
          break;
        }
      }

      // 결과 카드에서 항공사, 시간 함께 추출
      const cards = document.querySelectorAll(
        '[class*="resultWrapper"], [class*="Flights-Results-FlightResultItem"]'
      );

      if (cards.length > 0) {
        cards.forEach((card, idx) => {
          if (idx >= 3) return;
          const priceEl = card.querySelector('[class*="price-text"], [class*="price"]');
          const airlineEl = card.querySelector('[class*="codeshares-tooltip"], [class*="airline-name"], img[alt]');
          const depEl = card.querySelector('[class*="depart-time"]');
          const arrEl = card.querySelector('[class*="arrival-time"]');
          const durationEl = card.querySelector('[class*="duration-text"]');

          items.push({
            priceText: priceEl?.textContent?.trim() || '',
            airline: airlineEl?.getAttribute('alt') || airlineEl?.textContent?.trim() || '',
            departureTime: depEl?.textContent?.trim() || '-',
            arrivalTime: arrEl?.textContent?.trim() || '-',
            duration: durationEl?.textContent?.trim() || '-',
          });
        });
      } else {
        priceEls.slice(0, 3).forEach((el) => {
          items.push({ priceText: el.textContent.trim() });
        });
      }

      return items;
    });

    const currentUrl = page.url();

    if (results.length === 0) {
      console.warn(`  ⚠️  [Kayak] DOM에서 가격 요소를 찾지 못했습니다 — 봇 감지 가능성 (URL: ${currentUrl})`);
      return [{
        site: 'Kayak',
        status: 'error',
        error: '결과를 파싱하지 못했습니다 (봇 감지 가능성)',
        url: currentUrl,
      }];
    }

    return results
      .filter((r) => r.priceText)
      .map((r) => ({ ...r, _price: parsePrice(r.priceText) || Infinity }))
      .sort((a, b) => a._price - b._price)
      .slice(0, 3)
      .map((r) => {
        const price = parsePrice(r.priceText);
        return {
          site: 'Kayak',
          price,
          currency: 'KRW',
          priceDisplay: price ? formatPrice(price) : r.priceText,
          airline: r.airline || '항공사 정보 없음',
          departureTime: r.departureTime || '-',
          arrivalTime: r.arrivalTime || '-',
          duration: r.duration || '-',
          url: currentUrl,
          logo: 'kayak',
          status: 'success',
        };
      });
  } catch (err) {
    const isTimeout = err.name === 'TimeoutError' || err.message.includes('timeout');
    console.error(`  ❌ [Kayak] ${isTimeout ? '타임아웃' : '오류'}: ${err.message}`);
    return [{
      site: 'Kayak',
      status: isTimeout ? 'timeout' : 'error',
      error: isTimeout ? '15초 초과' : err.message,
    }];
  } finally {
    if (browser) await browser.close();
  }
}

module.exports = { scrapeKayak };
