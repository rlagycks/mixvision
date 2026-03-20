# 구현 계획: "나만의 버틀러" AR 컵 인식 하이브리드 아키텍처

> 기반 스펙: `docs/ar_hybrid_spec.md`
> 작성일: 2026-03-20

---

## 현재 상태

- 프로젝트 디렉토리: `/Users/gimhyochan/mixvision`
- 기존 코드: **없음** (스펙 문서만 존재)
- Git 초기화: 안 됨

---

## 목표 프로젝트 구조

```
mixvision/
├── docs/
│   ├── ar_hybrid_spec.md              # 스펙 문서
│   └── implementation_plan.md         # 본 문서
├── src/
│   ├── components/
│   │   ├── CameraView.tsx             # VisionCamera + Frame Processor 래퍼
│   │   ├── LevelGuideOverlay.tsx      # SVG 오버레이 컴포넌트
│   │   └── RecipeStepController.tsx   # 이전/다음 단계 UI
│   ├── hooks/
│   │   ├── useARSession.ts            # AR 세션 네이티브 모듈 훅
│   │   ├── useDepthData.ts            # Depth 데이터 취득 훅
│   │   └── useCupDetection.ts         # 신호 융합 + 앵커 관리 훅
│   ├── logic/
│   │   ├── signalFusion.ts            # Depth vs ML 신호 융합 로직
│   │   ├── anchorPolicy.ts            # 앵커 업데이트 정책
│   │   ├── cupHeight.ts               # 컵 높이 계산
│   │   ├── projection.ts              # 3D → 2D 프로젝션 변환
│   │   └── emaSmoothing.ts            # EMA 스무딩 유틸
│   ├── store/
│   │   ├── useRecipeStore.ts          # Zustand 레시피/단계 상태
│   │   ├── useARStore.ts              # Zustand AR 앵커/감지 상태
│   │   └── useAccuracyStore.ts        # 정확도 로깅 상태
│   ├── data/
│   │   └── recipes.ts                 # 레시피 정의 (네그로니 등)
│   ├── types/
│   │   └── index.ts                   # 공통 타입 정의
│   ├── utils/
│   │   └── accuracyLogger.ts          # 정확도 로그 집계
│   └── App.tsx                        # 앱 진입점
├── android/
│   └── app/src/main/java/.../
│       ├── ARSessionModule.kt         # ARCore 세션 + Depth API 네이티브 모듈
│       ├── DepthProcessor.kt          # 깊이 맵 → 컵 후보 추출
│       ├── RaycastModule.kt           # Raycast + Anchor 생성
│       └── CupDetectorPlugin.kt      # YOLOv8n TFLite Frame Processor Plugin
├── ios/
│   └── MixVision/
│       ├── ARSessionModule.swift      # ARKit 세션 + ARDepthData
│       ├── DepthProcessor.swift       # 깊이 맵 처리
│       ├── RaycastModule.swift        # hitTest + Anchor
│       └── CupDetectorPlugin.swift    # YOLOv8n CoreML Frame Processor Plugin
├── models/
│   ├── yolov8n.tflite                 # Android용 모델
│   └── yolov8n.mlmodel                # iOS용 모델
└── package.json
```

---

## 6단계 구현 계획

### Phase 1: 프로젝트 초기화 (Week 1 전반)

- [ ] Git 초기화 + `.gitignore` (node_modules, ios/Pods, android/build, models/*.tflite 등)
- [ ] React Native 프로젝트 생성 (기존 `docs/` 보존)
- [ ] 핵심 패키지 설치
  - `react-native-vision-camera@^4.0.0`
  - `react-native-svg@^15.0.0`
  - `zustand@^4.5.0`
  - `react-native-reanimated` (VisionCamera v4 의존)
- [ ] TypeScript 타입 정의 (`src/types/index.ts`)
  - `DepthSignal`, `MLSignal`, `Point`, `Vec3`, `Mat4`, `BBox`
  - `RecipeStep`, `AccuracyLog`, `FusionResult`, `AnchorState`
- [ ] Android ARCore SDK 의존성 설정 (`android/app/build.gradle`)
  - `com.google.ar:core:1.40+`
  - `org.tensorflow:tensorflow-lite:2.14+` (GPU delegate 포함)
  - `minSdkVersion 24`, `AndroidManifest.xml` AR 메타데이터
- [ ] iOS ARKit 설정 (`Info.plist`, `Podfile`)
  - `NSCameraUsageDescription`, ARKit/CoreML 프레임워크 링크

---

### Phase 2: ARCore/ARKit Depth API 통합 (Week 1 후반 ~ Week 2 전반)

- [ ] Android ARCore 세션 네이티브 모듈 (`ARSessionModule.kt`)
  - `Config.DepthMode.AUTOMATIC` 설정
  - `Config.PlaneFindingMode.HORIZONTAL` 설정
  - React Native Bridge를 통한 세션 상태 전달
- [ ] Android 깊이 맵 처리 (`DepthProcessor.kt`)
  - `frame.acquireDepthImage16Bits()` 호출
  - 테이블 평면 `d_table` 추출
  - 컵 후보 픽셀 추출 (`d_table - 250mm ~ d_table - 20mm` 범위)
  - 무게중심 좌표 계산 및 JS로 전달
- [ ] iOS ARKit 세션 네이티브 모듈 (`ARSessionModule.swift`)
  - `ARWorldTrackingConfiguration` + `frameSemantics = .sceneDepth` (LiDAR) 또는 `.smoothedSceneDepth`
  - LiDAR 탑재 여부에 따른 Depth 모드 자동 선택
- [ ] iOS 깊이 맵 처리 (`DepthProcessor.swift`)
  - ARDepthData → 깊이 버퍼 파싱, 컵 후보 추출
- [ ] React Native Depth 데이터 훅 (`src/hooks/useDepthData.ts`)
- [ ] 깊이 맵 디버그 시각화 (`DepthDebugView.tsx`, 개발용)

---

### Phase 3: YOLOv8n ML 추론 연동 (Week 2) — Phase 2와 병렬 가능

- [ ] YOLOv8n COCO 모델 변환 (학습 없음)
  - `yolo export model=yolov8n.pt format=tflite imgsz=640` (Android)
  - `yolo export model=yolov8n.pt format=coreml imgsz=640 nms=True` (iOS)
  - 변환된 모델을 `models/`에 배치
- [ ] Android Frame Processor Plugin (`CupDetectorPlugin.kt`)
  - VisionCamera v4 Plugin 인터페이스 구현
  - TFLite 인터프리터 로드 (GPU Delegate)
  - COCO 클래스 #47 (cup) 필터링
  - bbox + confidence 반환
- [ ] iOS Frame Processor Plugin (`CupDetectorPlugin.swift`)
  - VisionCamera v4 Plugin 인터페이스 구현
  - CoreML 모델 로드 (VNCoreMLRequest)
  - Apple Neural Engine 활용
- [ ] Frame Processor 통합 (`CameraView.tsx`)
  - `useFrameProcessor` 10fps 간격 제어
  - `detectCup(frame)` 네이티브 플러그인 호출
  - confidence >= 0.50 필터링, `runOnJS`로 bbox 중심점 전달
- [ ] COCO 모델 칵테일 글라스 정확도 평가
  - 인식률 < 70%이면 Roboflow Universe 모델 탐색 (R2 대응)

---

### Phase 4: 신호 융합 + Raycast + Anchor (Week 3)

- [ ] 신호 융합 로직 (`src/logic/signalFusion.ts`)
  - `fusedCenter()` 함수 — 4가지 Case 분기
  - Case 1: Depth + ML 모두 있고 거리 < 40px → Depth 우선
  - Case 2: Depth 누락 + ML 감지 (confidence ≥ 0.50) → ML 폴백
  - Case 3: Depth만 있음 → Depth 사용
  - Case 4: 둘 다 불안정 → 마지막 유효 앵커 유지
- [ ] 앵커 업데이트 정책 (`src/logic/anchorPolicy.ts`)
  - `shouldUpdateAnchor()` — 500ms 최소 간격, 30px 이동 임계값
- [ ] Android Raycast 모듈 (`RaycastModule.kt`)
  - `frame.hitTest(screenX, screenY)` → `HORIZONTAL_UPWARD_FACING` 필터 → `createAnchor()`
- [ ] iOS Raycast 모듈 (`RaycastModule.swift`)
  - ARKit `raycast` / `hitTest` → ARAnchor 생성
- [ ] AR 세션 훅 (`src/hooks/useARSession.ts`)
  - 네이티브 AR 세션 제어, Raycast 호출, Anchor 생성/해제
- [ ] 컵 감지 통합 훅 (`src/hooks/useCupDetection.ts`)
  - Depth + ML 신호 수신 → signalFusion → anchorPolicy → Raycast

---

### Phase 5: 오버레이 + 레시피 연동 (Week 4)

- [ ] 3D → 2D 프로젝션 (`src/logic/projection.ts`)
  - `projectAnchorToScreen()` — 뷰/프로젝션 행렬 → NDC → 화면 좌표
  - `levelGuideY()` — 재료별 높이 가이드라인 Y좌표
- [ ] 컵 높이 계산 (`src/logic/cupHeight.ts`)
  - `estimateCupHeightPx()` — bbox 상단 20% 영역 최소 깊이값
  - `h_cup = d_table - d_top`, mm → px 변환, 기본값 폴백
- [ ] EMA 스무딩 (`src/logic/emaSmoothing.ts`)
  - 오버레이 좌표 떨림 방지
- [ ] 레시피 데이터 (`src/data/recipes.ts`)
  - 네그로니 레시피 하드코딩 (스펙 섹션 5.2)
- [ ] Zustand 스토어
  - `useRecipeStore.ts` — currentRecipe, currentStep, nextStep/prevStep
  - `useARStore.ts` — anchorWorldPos, anchorScreenPos, cupHeightPx, signalUsed
- [ ] LevelGuideOverlay 컴포넌트 (`src/components/LevelGuideOverlay.tsx`)
  - react-native-svg 기반, 현재 단계 강조(실선), 비활성 점선
  - 재료명 + 용량 라벨, EMA 스무딩 좌표 사용
- [ ] RecipeStepController 컴포넌트 (`src/components/RecipeStepController.tsx`)
  - 이전/다음 단계 버튼, 현재 단계 정보 표시
- [ ] App.tsx 전체 통합
  - 카메라 퍼미션 요청, 컴포넌트 조합, AR 세션 생명주기

---

### Phase 6: 정확도 측정 + 안정화 (Week 5~6)

- [ ] 정확도 로깅 시스템
  - `useAccuracyStore.ts` + `accuracyLogger.ts`
  - `AccuracyLog` 프레임별 수집, `summarizeAccuracy()` 집계
- [ ] 조명 환경별 테스트
  - 일반 조명 (300+ lux): 인식률 >= 85% 목표
  - 바 조명 (< 100 lux): 인식률 >= 65% 목표
- [ ] 기기별 정확도 비교
  - ToF/LiDAR 기기: 위치 오차 < 10mm
  - 일반 기기: 위치 오차 < 40mm
  - ML 추론 레이턴시 < 50ms
- [ ] 오버레이 안정화
  - 떨림 → EMA alpha 조정
  - 앵커 임계값 조정 (30px → 50px 필요 시)
  - FPS >= 25fps, 앵커 복구 < 1초

---

## 의존 관계

```
Phase 1 (초기화)
  ├──> Phase 2 (Depth API)  ──┐
  └──> Phase 3 (ML 추론)     ──┤  ← 병렬 진행 가능
                               ▼
                    Phase 4 (신호 융합 + Raycast)
                               ▼
                    Phase 5 (오버레이 + 레시피)
                               ▼
                    Phase 6 (테스트 + 안정화)
```

---

## 테스트 전략

### 단위 테스트 (Jest)

| 대상 | 테스트 내용 |
|------|------------|
| `signalFusion.ts` | 4가지 Case 분기 |
| `anchorPolicy.ts` | 시간/거리 임계값 |
| `cupHeight.ts` | 깊이값 계산 |
| `projection.ts` | 3D → 2D 변환 수학 검증 |
| `emaSmoothing.ts` | 스무딩 수렴 |

### 통합 테스트

- Depth + ML 신호 융합 흐름 전체
- Zustand 스토어 간 연동 (AR 상태 → 레시피 단계 → 오버레이)

### 실기기 테스트 (수동)

- Android: ARCore 지원 기기 최소 2종 (ToF 유/무)
- iOS: iPhone 12 Pro 이상 (LiDAR), iPhone 12 (비LiDAR)
- 투명 유리잔 5종 이상
- 다양한 조명 조건

---

## 리스크 및 대응

| 리스크 | 확률 | 트리거 시점 | 대응 |
|--------|------|------------|------|
| **R1**: Depth 누락률 80% 초과 | 중간 | Phase 6 측정 시 | Roboflow 특화 모델 교체, 음료 있는 상태 기준 전략 전환 |
| **R2**: COCO 칵테일 글라스 인식률 < 70% | 높음 | Phase 3 평가 시 | Roboflow Universe 모델 즉시 교체 (1순위), 50장 파인튜닝 (2순위) |
| **R3**: 저조도 바 환경 Depth 실패 | 높음 | Phase 6 테스트 시 | ML 폴백 비율 상승 허용, UX "조명을 밝게 해주세요" 안내 |
| **R4**: 오버레이 떨림 | 중간 | Phase 5 통합 시 | EMA 스무딩 적용, 앵커 임계값 30px → 50px 상향 |
| **R5**: Frame Processor 네이티브 공수 초과 | 낮음 | Phase 3 구현 시 | plugin-example 템플릿 활용, JPEG 인코딩 JS 폴백 |
| **R6**: iOS ARKit Depth API 차이 | 낮음 | Phase 2 구현 시 | sceneDepth/smoothedSceneDepth 자동 분기 |

---

## 합격 기준

- [ ] 컵 위치 인식 성공률 >= 85% (일반 조명)
- [ ] 컵 위치 인식 성공률 >= 65% (바 조명 < 100 lux)
- [ ] 3D 위치 오차 < 10mm (ToF/LiDAR 기기)
- [ ] 3D 위치 오차 < 40mm (일반 기기)
- [ ] 오버레이 FPS >= 25fps
- [ ] ML 추론 레이턴시 < 50ms (iPhone 12 기준)
- [ ] 앵커 복구 시간 < 1초
- [ ] 신호 융합 4가지 Case 모두 정상 동작
- [ ] 레시피 단계 전환 + 오버레이 높이 가이드 정확 표시

---

## 주요 파일 경로 (빠른 참조)

| 역할 | 파일 |
|------|------|
| 스펙 문서 | `docs/ar_hybrid_spec.md` |
| 신호 융합 (핵심) | `src/logic/signalFusion.ts` |
| 앵커 정책 | `src/logic/anchorPolicy.ts` |
| SVG 오버레이 | `src/components/LevelGuideOverlay.tsx` |
| Android ML 플러그인 | `android/.../CupDetectorPlugin.kt` |
| iOS ML 플러그인 | `ios/.../CupDetectorPlugin.swift` |
| ARCore 세션 | `android/.../ARSessionModule.kt` |
| ARKit 세션 | `ios/.../ARSessionModule.swift` |
