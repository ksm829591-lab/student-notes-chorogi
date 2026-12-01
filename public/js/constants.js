/**
 * 앱 전체에서 함께 쓰는 고정 목록
 */

/** 감정 아이콘 (PRD 4장). Firestore 에는 label(한글)이 배열로 저장됩니다. */
export const EMOTIONS = [
  { emoji: '😍', label: '좋아요', color: '#FFE0E6' },
  { emoji: '😮', label: '신기해요', color: '#E0F2FF' },
  { emoji: '🥰', label: '귀여워요', color: '#FFE8F3' },
  { emoji: '😨', label: '무서워요', color: '#E8E6FF' },
  { emoji: '😖', label: '징그러워요', color: '#E6F5D9' },
  { emoji: '😢', label: '슬퍼요', color: '#DDEBFA' },
  { emoji: '🤔', label: '궁금해요', color: '#FFF4D1' },
  { emoji: '😆', label: '재미있어요', color: '#FFEBD6' },
];

export const emotionEmoji = (label) => EMOTIONS.find((e) => e.label === label)?.emoji || '🙂';

/** 글을 못 읽는 아이도 누를 수 있는 '빠른 선택' 관찰 대상 */
export const QUICK_PICKS = [
  { emoji: '🌸', label: '꽃' },
  { emoji: '🍃', label: '나뭇잎' },
  { emoji: '🌳', label: '나무' },
  { emoji: '🐜', label: '개미' },
  { emoji: '🐞', label: '무당벌레' },
  { emoji: '🦋', label: '나비' },
  { emoji: '🐌', label: '달팽이' },
  { emoji: '🐛', label: '애벌레' },
  { emoji: '🐝', label: '벌' },
  { emoji: '🐦', label: '새' },
  { emoji: '🍄', label: '버섯' },
  { emoji: '🪨', label: '돌멩이' },
];

/** 학생 프로필 아이콘 (아이가 자기 기기를 알아보기 쉽도록) */
export const AVATARS = ['🐞', '🦋', '🐝', '🐌', '🐸', '🐿️', '🐢', '🦔', '🐥', '🐰', '🦊', '🐻', '🐼', '🐨', '🦁', '🐳'];

/** 엑셀 열 순서 (PRD 5-7) */
export const EXCEL_COLUMNS = [
  '학생 이름', '학급', '작성 날짜', '관찰 대상', '감정', '관찰 내용',
  '음성 텍스트', '사진 링크', '음성 링크', '생성 시간',
];
