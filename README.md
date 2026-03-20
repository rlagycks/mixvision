# MixVision

칵테일 레시피를 AR로 가이드하는 React Native 앱.
카메라로 컵을 인식하고, 각 재료를 어디까지 따라야 하는지 실시간 오버레이로 표시한다.

---

## 주요 기능

- **컵 실시간 인식** — ARCore(Android) / ARKit(iOS) depth 센서 + YOLOv8n ML 융합
- **레시피 가이드 오버레이** — 컵 높이 기반 비율 계산, SVG 가이드라인 표시
- **신호 융합 전략** — Depth 우선 → ML fallback → Last anchor fallback
- **디버그 모니터** — 신호 소스, 감지율, 추론 레이턴시, 컵 위치 실시간 표시

---

## 기술 스택

| 영역 | 기술 |
|---|---|
| 앱 프레임워크 | React Native 0.84.1 |
| 상태 관리 | Zustand |
| AR (Android) | ARCore 1.41.0 + OpenGL ES 2.0 |
| AR (iOS) | ARKit + SceneKit |
| ML (Android) | TFLite 2.16.1 + YOLOv8n |
| ML (iOS) | CoreML + Vision + YOLOv8n |
| 오버레이 | react-native-svg |

---

## 요구사항

### 공통

- Node.js 18+
- React Native 개발 환경 ([공식 가이드](https://reactnative.dev/docs/set-up-your-environment))

### Android

- Android Studio
- Android 7.0 (API 24) 이상
- ARCore 지원 기기 ([지원 기기 목록](https://developers.google.com/ar/devices))
- 실기기 필수 (에뮬레이터 ARCore 미지원)

### iOS

- Xcode 15+
- iOS 14.0 이상
- ARKit 지원 기기 (iPhone 6s 이상)
- CocoaPods

---

## ML 모델 준비

모델 파일은 용량 문제로 저장소에 포함되지 않는다. 빌드 전 아래 경로에 직접 배치해야 한다.

```
Android:  android/app/src/main/assets/yolov8n.tflite
iOS:      ios/MixVisionApp/Models/yolov8n.mlmodel
```

**YOLOv8n 모델 다운로드:**

```bash
# Python 환경에서 변환 (ultralytics 필요)
pip install ultralytics

# TFLite (Android)
yolo export model=yolov8n.pt format=tflite

# CoreML (iOS)
yolo export model=yolov8n.pt format=coreml
```

또는 [Ultralytics 공식 릴리즈](https://github.com/ultralytics/assets/releases)에서 사전 변환된 모델을 다운로드한다.

---

## 설치 및 실행

### 1. 의존성 설치

```bash
npm install
```

### 2. iOS CocoaPods 설치

```bash
bundle install
bundle exec pod install
```

### 3. Metro 서버 시작

```bash
npm start
```

### 4. 앱 빌드 및 실행

```bash
# Android
npm run android

# iOS
npm run ios
```

> Android는 ARCore가 지원되는 실기기에서만 정상 동작한다.

---

## 프로젝트 구조

```
mixvision/
├── App.tsx                          # 앱 진입점, 이벤트 핸들링
├── src/
│   ├── components/
│   │   ├── ArCameraView.tsx         # 네이티브 카메라 뷰 브릿지
│   │   ├── LevelGuideOverlay.tsx    # SVG 가이드라인 오버레이
│   │   └── AccuracyMonitor.tsx      # 디버그 모니터 UI
│   ├── store/
│   │   └── useCocktailStore.ts      # Zustand 전역 상태
│   └── modules/
│       └── ArCoreModule.ts          # ARCore 네이티브 모듈 타입
├── android/
│   └── app/src/main/java/com/mixvisionapp/
│       ├── arcamera/
│       │   ├── ArCameraView.kt      # ARCore + GL 렌더러 + TFLite
│       │   └── ArCameraViewManager.kt
│       ├── ArCoreModule.kt
│       └── MixVisionPackage.kt
├── ios/
│   └── MixVisionApp/
│       ├── ArCameraView.swift       # ARKit + Vision + CoreML
│       ├── ArCameraViewManager.swift
│       └── Models/                  # ML 모델 배치 위치 (gitignore)
└── docs/
    ├── technical_review.md          # 기술 검토 및 로드맵
    ├── ar_hybrid_spec.md            # AR 신호 융합 스펙
    └── implementation_plan.md       # 구현 계획
```

---

## AR 동작 원리

```
ARCore / ARKit
    │
    ├── Depth Map  ──→  컵 위치 추출 (테이블 대비 20~250mm 근거리 픽셀)
    │
    └── Camera Feed ──→ YOLOv8n 추론 (10fps)
                              │
                        신호 융합
                        ├── Depth + ML → Depth 우선
                        ├── ML only   → ML 사용
                        ├── Depth only → Depth 사용
                        └── 없음       → 마지막 앵커 유지
                              │
                        RN 이벤트 (onCupDetected)
                              │
                        Zustand Store
                              │
                        SVG 가이드라인 렌더링
```

---

## 디버그 모드

앱 실행 후 우측 상단 `DEBUG` 버튼을 탭하면 다음 정보를 실시간으로 확인할 수 있다.

- **Signal Source** — 현재 사용 중인 신호 (Depth / ML / Last_anchor)
- **Detection Rate** — ML 신뢰도 (%)
- **ML Fallback Ratio** — ML 신호 사용 비율
- **Avg Latency** — 추론 레이턴시 (ms)
- **Cup Pos** — 컵 중심 화면 좌표 (dp)
- **Cup Height** — 추정 컵 높이 (dp)

---

## 관련 문서

- [기술 검토 및 정확도 분석](docs/technical_review.md)
- [AR 신호 융합 스펙](docs/ar_hybrid_spec.md)
- [구현 계획](docs/implementation_plan.md)
