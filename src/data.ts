export interface Keypose { t: number; type: 'hold' | 'transition'; label: string }
export interface Judgment { t: number; title: string; body: string }
export interface Job {
  id: 'bakasana' | 'warrior3';
  title: string;
  subtitle: string;
  video: string;
  landmarks: string;
  anim: string;
  duration: number;
  usableEnd: number;
  detection: string;
  keyposes: Keypose[];
  judgments: Judgment[];
  notes: string[];
}

export const JOBS: Job[] = [
  {
    id: 'bakasana',
    title: '바카사나',
    subtitle: '측면 · 검출 100% · 리그 변환 완료',
    video: '/videos/bakasana.mp4',
    landmarks: '/data/bakasana-landmarks.json',
    anim: '/data/bakasana-anim.json',
    duration: 24.7,
    usableEnd: 20.67,
    detection: '248/248 프레임 (100%)',
    keyposes: [
      { t: 0.58, type: 'hold', label: '오프닝 완성' },
      { t: 5.17, type: 'transition', label: '무게중심 이동' },
      { t: 6.5, type: 'transition', label: '선반 형성' },
      { t: 8.5, type: 'transition', label: '진입' },
      { t: 10.25, type: 'transition', label: '줌인 구간' },
      { t: 17.83, type: 'hold', label: '최종 바카사나' },
    ],
    judgments: [
      { t: 0.58, title: '바카사나(카카사나) 확정', body: '오프닝 완성 자세.' },
      { t: 5.17, title: '진입 동작', body: '쪼그려 앉은 준비 자세에서 무게중심 전방 이동, 팔꿈치 선반 형성 구간. 아사나 이름 없음.' },
      { t: 17.83, title: '최종 바카사나 확정', body: '팔꿈치 125°, 무릎 80°, 고관절 23°. 무릎이 위팔 선반에 얹힌 형태 정확. 손가락은 프리셋.' },
    ],
    notes: [
      '가까운 쪽 visibility 0.89~1.00, 먼 쪽 0.11~0.12(추정). 대칭 자세라 미러링으로 보완.',
      '척추 굴곡은 어깨-골반 거리 단축으로 자동 추정 (최종 약 40°).',
      '무릎-위팔 접촉 제약 적용, 접촉 부하는 체중 대비 추정 지수.',
    ],
  },
  {
    id: 'warrior3',
    title: '전사 3 변형',
    subtitle: '정면 · 검출 98.7% · 든 다리 검출 실패',
    video: '/videos/warrior3.mp4',
    landmarks: '/data/warrior3-landmarks.json',
    anim: '/data/warrior3-anim.json',
    duration: 16.8,
    usableEnd: 12.83,
    detection: '152/154 프레임 (98.7%)',
    keyposes: [
      { t: 0.5, type: 'hold', label: '한 다리 균형' },
      { t: 3.5, type: 'transition', label: '상체 숙이기' },
      { t: 5.17, type: 'hold', label: '대각선 팔 균형' },
      { t: 11.75, type: 'hold', label: '최종 자세' },
    ],
    judgments: [
      { t: 0.5, title: '한 다리 균형 시작', body: '시작 자세.' },
      { t: 5.17, title: '비라바드라사나 III 진입 추정', body: '대각선 팔 균형.' },
      { t: 11.75, title: '아사나 확정 불가 [확인 필요]', body: '든 다리를 접어 발을 반대쪽 어깨 뒤에 거는 변형으로 보이나, 든 다리 무릎·정강이·발 검출 실패.' },
    ],
    notes: [
      '최종 자세 든 다리 소실, 일부 프레임 발목이 오버레이 캐릭터로 끌림.',
      '리그 변환은 0~2.5초 부분만 가능, 이후는 변환 불가.',
      '척추 굴곡 추정 데이터 없음.',
    ],
  },
];

export const STEPS = ['영상 입력', '포즈 추출', '보정', '키포즈', 'LLM 판정', '리깅 적용', '사용자 확인'];
