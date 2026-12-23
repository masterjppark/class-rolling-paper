/* 쪽지 내용 거르기
 * - block: 욕설·비속어 → 보낼 수 없음 (backend/Code.gs 의 BLOCK_WORDS 와 같은 목록)
 * - warn : 친구가 속상할 수 있는 말 → 한 번 더 확인
 * 띄어쓰기·숫자·기호를 끼워 넣어도 걸리도록 한글·영문 글자만 남겨 비교합니다.
 * 단어 목록 방식이라 모든 표현을 막지는 못하므로, 선생님의 확인과 함께 씁니다.
 */
(function () {
  const BLOCK = [
    '시발', '씨발', '씨빨', '시빨', '씨바', '씨팔', '시팔', '쓰발', 'ㅅㅂ', 'ㅆㅂ', 'ㅅ발', '시ㅂ', '씨ㅂ',
    '씹새', '씹할', '씹창', '씹년', '씹놈',
    '병신', '븅신', '빙신', '병쉰', 'ㅂㅅ', '등신',
    '좆', '존나', '졸라', 'ㅈㄴ', 'ㅈㄹ', '지랄', '염병', '엠창', '엿먹',
    '개새끼', '개새', '개색', '개쌔', '새끼', '쌔끼', '색히', '섀끼',
    '니미', '느금', '니애미', '애미',
    '미친놈', '미친년', '미친새', '미친개', '또라이', '똘아이', '썅', '쌍년', '쌍놈',
    'fuck', 'shit', 'bitch', 'ssibal', 'sibal', 'tlqkf', 'qudtls',
  ];
  const WARN = [
    '미친', '미쳤', '꺼져', '꺼지', '닥쳐', '닥치', '죽어', '죽여', '뒤져', '디져', '뒤질',
    '멍청', '바보', '찐따', '왕따', '못생', '돼지', '뚱뚱', '한심', '재수없', '더러워', '역겨', '짜증나',
    '싫어해', '꼴보기', 'ㅗ', '애비', '느그', '니엄마',
  ];
  // 욕설 글자를 품고 있지만 괜찮은 낱말
  const ALLOW = ['시발점', '시발역', '시바견', '새끼손가락', '새끼발가락', '애비뉴', '느그적', '바보온달'];

  function norm(text) {
    let s = String(text || '').toLowerCase().replace(/[^가-힣ㄱ-ㅎㅏ-ㅣa-z]/g, '');
    ALLOW.forEach(w => { s = s.split(w).join(''); });
    return s;
  }
  function found(s, list) { return list.filter(w => s.indexOf(w) >= 0); }
  function mask(w) { return w.length <= 1 ? '*' : w[0] + '*'.repeat(w.length - 1); }

  window.RP_FILTER = {
    BLOCK, WARN, ALLOW, norm, mask,
    /** @returns {{level:'block'|'warn'|null, words:string[]}} */
    check(...texts) {
      const s = norm(texts.join(' '));
      const b = found(s, BLOCK);
      if (b.length) return { level: 'block', words: b };
      const w = found(s, WARN);
      return w.length ? { level: 'warn', words: w } : { level: null, words: [] };
    },
  };
})();
