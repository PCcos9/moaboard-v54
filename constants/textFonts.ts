// 텍스트 꾸미기에서 고를 수 있는 폰트 4종
// Pretendard는 구글 폰트가 아니라 여기서 바로 설치할 수 없어서, 비슷한 역할의 무료 구글 폰트로 대체함
import { Jua_400Regular } from '@expo-google-fonts/jua';
// @expo-google-fonts 패키지를 그냥 import하면 그 폰트의 굵기가 전부 번들에 딸려 들어와서
// (예: NotoSansKR 9종 × 6MB), 실제 쓰는 파일 하나만 직접 require — app/_layout.tsx와 동일한 이유
const NotoSansKR_400Regular = require('@expo-google-fonts/noto-sans-kr/400Regular/NotoSansKR_400Regular.ttf');
const Gaegu_400Regular = require('@expo-google-fonts/gaegu/400Regular/Gaegu_400Regular.ttf');
const DoHyeon_400Regular = require('@expo-google-fonts/do-hyeon/400Regular/DoHyeon_400Regular.ttf');

export type TextFontKey = 'default' | 'handwriting' | 'cute' | 'bold';

// asset: Skia useFont()에 바로 넘기는 폰트 파일 리소스
// rnFontFamily: RN <Text>에서 미리보기용으로 쓰는 등록된 폰트 이름(app/_layout.tsx의 useFonts 키와 동일해야 함)
export const TEXT_FONTS: { key: TextFontKey; label: string; asset: number; rnFontFamily: string }[] = [
  { key: 'default', label: '기본', asset: NotoSansKR_400Regular, rnFontFamily: 'NotoSansKR_400Regular' },
  { key: 'handwriting', label: '손글씨', asset: Gaegu_400Regular, rnFontFamily: 'Gaegu_400Regular' },
  { key: 'cute', label: '귀여운', asset: Jua_400Regular, rnFontFamily: 'Jua_400Regular' },
  { key: 'bold', label: '강조', asset: DoHyeon_400Regular, rnFontFamily: 'DoHyeon_400Regular' },
];

export function resolveTextFont(key: string): number {
  return TEXT_FONTS.find((f) => f.key === key)?.asset ?? TEXT_FONTS[0].asset;
}

export function resolveRNFontFamily(key: string): string {
  return TEXT_FONTS.find((f) => f.key === key)?.rnFontFamily ?? TEXT_FONTS[0].rnFontFamily;
}
