const airportMap = {
  // 한국
  '서울': ['ICN', 'GMP'],
  '인천': ['ICN'],
  '김포': ['GMP'],
  '부산': ['PUS'],
  '제주': ['CJU'],
  '대구': ['TAE'],

  // 일본
  '도쿄': ['NRT', 'HND'],
  '나리타': ['NRT'],
  '하네다': ['HND'],
  '오사카': ['KIX', 'ITM'],
  '삿포로': ['CTS'],
  '후쿠오카': ['FUK'],
  '나고야': ['NGO'],

  // 동남아
  '방콕': ['BKK', 'DMK'],
  '싱가포르': ['SIN'],
  '발리': ['DPS'],
  '세부': ['CEB'],
  '다낭': ['DAD'],
  '호치민': ['SGN'],
  '하노이': ['HAN'],
  '쿠알라룸푸르': ['KUL'],
  '마닐라': ['MNL'],

  // 중국
  '베이징': ['PEK', 'PKX'],
  '상하이': ['PVG', 'SHA'],
  '홍콩': ['HKG'],

  // 미주/유럽
  '뉴욕': ['JFK', 'EWR', 'LGA'],
  '로스앤젤레스': ['LAX'],
  '샌프란시스코': ['SFO'],
  '런던': ['LHR', 'LGW'],
  '파리': ['CDG', 'ORY'],
  '프랑크푸르트': ['FRA'],
};

/**
 * 입력값을 IATA 공항 코드로 변환
 * - 3글자 영문: 그대로 대문자 반환
 * - 한글 도시명: 매핑 테이블에서 첫 번째 코드 반환
 * - 매핑 없으면 null 반환
 */
function resolveAirportCode(input) {
  if (!input || typeof input !== 'string') return null;

  const trimmed = input.trim();

  // 3글자 영문 코드인 경우
  if (/^[A-Za-z]{3}$/.test(trimmed)) {
    return trimmed.toUpperCase();
  }

  // 한글 도시명 매핑
  const codes = airportMap[trimmed];
  if (codes && codes.length > 0) {
    return codes[0];
  }

  return null;
}

module.exports = { airportMap, resolveAirportCode };
