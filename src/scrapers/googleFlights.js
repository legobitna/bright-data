const puppeteer = require('puppeteer');
const { parsePrice, formatPrice } = require('../utils/priceParser');

const TIMEOUT = parseInt(process.env.REQUEST_TIMEOUT, 10) || 15000;
const HEADLESS = process.env.PUPPETEER_HEADLESS !== 'false';

async function scrapeGoogleFlights({ from, to, date, passengers = 1 }) {
  console.log(`  → [Google Flights] 스크래핑 시작 (${from}→${to}, ${date})`);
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
    await page.setUserAgent(
      process.env.USER_AGENT ||
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
    );
    await page.setViewport({ width: 1280, height: 800 });

    // Google Flights URL 직접 구성 (tfs 파라미터)
    const dateFormatted = date.replace(/-/g, '');
    const url = `https://www.google.com/travel/flights/search?tfs=CBwQAhoeEgoyMDI1LTA2LTAxagcIARIDSUNOcgcIARIDTlJUGAAoAUICCAFSAmVu&hl=ko`;

    await page.goto(
      `https://www.google.com/travel/flights?hl=ko`,
      { waitUntil: 'domcontentloaded', timeout: TIMEOUT }
    );

    // 출발지 입력
    await page.waitForSelector('input[placeholder*="출발지"], input[aria-label*="출발지"], [data-placeholder*="Where from"]', {
      timeout: 10000,
    }).catch(() => null);

    // 출발지 필드 클릭 및 입력
    const fromSelectors = [
      'input[placeholder*="출발지"]',
      '[aria-label*="출발지"]',
      'input[aria-label*="Where from"]',
      '[data-placeholder*="Where from"]',
    ];
    for (const sel of fromSelectors) {
      const el = await page.$(sel);
      if (el) {
        await el.click({ clickCount: 3 });
        await el.type(from, { delay: 80 });
        break;
      }
    }

    await page.waitForTimeout(1500);

    // 자동완성 첫 번째 항목 클릭
    const firstSuggestion = await page.$(
      '[role="option"]:first-child, li[data-ved]:first-child, [jsname="wQNmvb"]:first-child'
    );
    if (firstSuggestion) await firstSuggestion.click();

    await page.waitForTimeout(800);

    // 도착지 입력
    const toSelectors = [
      'input[placeholder*="목적지"]',
      '[aria-label*="목적지"]',
      'input[aria-label*="Where to"]',
    ];
    for (const sel of toSelectors) {
      const el = await page.$(sel);
      if (el) {
        await el.click({ clickCount: 3 });
        await el.type(to, { delay: 80 });
        break;
      }
    }

    await page.waitForTimeout(1500);
    const firstToSuggestion = await page.$(
      '[role="option"]:first-child, li[data-ved]:first-child, [jsname="wQNmvb"]:first-child'
    );
    if (firstToSuggestion) await firstToSuggestion.click();

    await page.waitForTimeout(800);

    // 날짜 선택 (날짜 필드 클릭)
    const dateSelectors = [
      'input[placeholder*="출발"]',
      '[aria-label*="출발일"]',
      '[data-placeholder*="Departure"]',
    ];
    for (const sel of dateSelectors) {
      const el = await page.$(sel);
      if (el) {
        await el.click();
        break;
      }
    }

    await page.waitForTimeout(1000);

    // 날짜 직접 입력 시도
    const [year, month, day] = date.split('-');
    const targetDate = `${parseInt(month)}월 ${parseInt(day)}일`;

    const dateButtons = await page.$$('[data-iso]');
    for (const btn of dateButtons) {
      const iso = await page.evaluate((el) => el.getAttribute('data-iso'), btn);
      if (iso === date) {
        await btn.click();
        break;
      }
    }

    await page.waitForTimeout(800);

    // 검색 버튼 클릭
    const searchBtnSelectors = [
      'button[aria-label*="검색"]',
      'button[jsname="vLv7Lb"]',
      '[aria-label*="Search"]',
    ];
    for (const sel of searchBtnSelectors) {
      const el = await page.$(sel);
      if (el) {
        await el.click();
        break;
      }
    }

    await page.waitForTimeout(4000);

    // 결과 파싱
    const results = await page.evaluate(() => {
      const items = [];
      // Google Flights 결과 셀렉터 (다양한 버전 대응)
      const priceEls = document.querySelectorAll(
        '[class*="YMlIz"], [class*="FpEdX"], [data-gs] [class*="price"]'
      );

      priceEls.forEach((el, idx) => {
        if (idx >= 3) return;
        const text = el.innerText || el.textContent || '';
        if (text.trim()) {
          items.push({ priceText: text.trim() });
        }
      });

      // 더 넓은 셀렉터로 재시도
      if (items.length === 0) {
        const allText = document.querySelectorAll('[jsname] span');
        allText.forEach((el) => {
          const t = el.textContent.trim();
          if (t.includes('₩') || t.includes('원')) {
            if (items.length < 3) items.push({ priceText: t });
          }
        });
      }

      return items;
    });

    const currentUrl = page.url();

    if (results.length === 0) {
      console.warn(`  ⚠️  [Google Flights] DOM에서 가격 요소를 찾지 못했습니다 (URL: ${currentUrl})`);
      return [{
        site: 'Google Flights',
        status: 'error',
        error: '결과를 파싱하지 못했습니다',
        url: currentUrl,
      }];
    }

    return results.slice(0, 3).map((r) => {
      const price = parsePrice(r.priceText);
      return {
        site: 'Google Flights',
        price,
        currency: 'KRW',
        priceDisplay: price ? formatPrice(price) : r.priceText,
        airline: r.airline || '항공사 정보 없음',
        departureTime: r.departureTime || '-',
        arrivalTime: r.arrivalTime || '-',
        duration: r.duration || '-',
        url: currentUrl,
        logo: 'google-flights',
        status: 'success',
      };
    });
  } catch (err) {
    const isTimeout = err.name === 'TimeoutError' || err.message.includes('timeout');
    console.error(`  ❌ [Google Flights] ${isTimeout ? '타임아웃' : '오류'}: ${err.message}`);
    return [{
      site: 'Google Flights',
      status: isTimeout ? 'timeout' : 'error',
      error: isTimeout ? '15초 초과' : err.message,
    }];
  } finally {
    if (browser) await browser.close();
  }
}

module.exports = { scrapeGoogleFlights };
