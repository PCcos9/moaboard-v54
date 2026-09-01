// 보드 논리 캔버스 크기 프리셋
//
// 저장되는 건 프리셋 키가 아니라 실제 논리 크기(boards.canvas_width/canvas_height)다 —
// 렌더링·줌·이미지 저장 전부 구체적인 숫자를 쓰기 때문. 프리셋은 생성 화면의 편의일 뿐이다.
// 자유 입력을 두지 않는 이유: 이상한 비율과 복잡한 UI를 부른다.
//
// 폭을 1080으로 통일해서 어느 프리셋이든 브러시 굵기·폰트 크기 같은 논리 단위 상수가
// 같은 체감 크기로 보이게 한다 (constants/canvasUnits.ts 참고).

export type CanvasPreset = {
  key: string;
  label: string;
  ratioLabel: string;
  width: number;
  height: number;
  hint: string;
};

export const CANVAS_PRESETS: CanvasPreset[] = [
  { key: 'diary', label: '다이어리', ratioLabel: '3:4', width: 1080, height: 1440, hint: '기본' },
  { key: 'story', label: '스토리', ratioLabel: '9:16', width: 1080, height: 1920, hint: '스토리 공유' },
  { key: 'square', label: '정사각', ratioLabel: '1:1', width: 1080, height: 1080, hint: '피드 포스트' },
];

// 다이어리가 핵심 유스케이스라 기본값. 08_canvas_size.sql의 컬럼 default와 같은 값이어야 한다
export const DEFAULT_CANVAS_PRESET = CANVAS_PRESETS[0];
