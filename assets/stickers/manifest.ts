// 번들된 스티커 PNG 목록 — 카테고리별로 정리
// Metro 번들러는 require()에 동적 경로를 허용하지 않아서, 새 스티커를 추가할 때마다
// 이 파일에도 같이 등록해야 함 (폴더만 스캔해서 자동 로드하는 방식은 RN에서 불가능)
export type StickerEntry = { key: string; source: number };
export type StickerCategory = { key: string; label: string; stickers: StickerEntry[] };

export const STICKER_CATEGORIES: StickerCategory[] = [
  {
    key: 'weather',
    label: '날씨',
    stickers: [
      { key: 'weather/cloud', source: require('./weather/cloud.png') },
    ],
  },
  {
    key: 'winter',
    label: '겨울',
    stickers: [
      { key: 'winter/snowman', source: require('./winter/snowman.png') },
    ],
  },
  {
    key: 'food',
    label: '음식',
    stickers: [
      { key: 'food/apple', source: require('./food/apple.png') },
      { key: 'food/watermelon', source: require('./food/watermelon.png') },
    ],
  },
];

// 스티커 키(board_items.data.source에 저장된 값) → 번들 이미지 리소스
export function resolveSticker(key: string): number | null {
  for (const category of STICKER_CATEGORIES) {
    const found = category.stickers.find((s) => s.key === key);
    if (found) return found.source;
  }
  return null;
}
