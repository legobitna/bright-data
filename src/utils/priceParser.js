/**
 * 다양한 형태의 가격 문자열을 숫자(KRW 기준)로 변환
 */
function parsePrice(priceStr) {
  if (typeof priceStr === 'number') return priceStr;
  if (!priceStr || typeof priceStr !== 'string') return null;

  let str = priceStr.trim();

  // ₩245K 형태 처리
  if (/[Kk]$/.test(str)) {
    const num = parseFloat(str.replace(/[^0-9.]/g, ''));
    if (!isNaN(num)) return Math.round(num * 1000);
  }

  // 통화 기호/텍스트 제거 후 숫자 추출
  const cleaned = str.replace(/[₩￦원KRW$USD,\s]/gi, '');
  const num = parseFloat(cleaned);

  if (isNaN(num)) return null;

  return Math.round(num);
}

/**
 * 숫자를 한국 원화 표시 문자열로 변환
 */
function formatPrice(price, currency = 'KRW') {
  if (typeof price !== 'number' || isNaN(price)) return '가격 없음';
  if (currency === 'KRW') {
    return `₩${price.toLocaleString('ko-KR')}`;
  }
  return `${price.toLocaleString()}`;
}

module.exports = { parsePrice, formatPrice };
