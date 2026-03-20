# 🍸 나만의 버틀러 — AR 컵 인식 하이브리드 아키텍처 설계서

> **ARCore Depth API + COCO 사전학습 ML + ARCore Raycast**
> 버전 v1.0 · 플랫폼 React Native (iOS / Android) · 직접 학습 데이터 수집 없음

---

## 목차

1. [아키텍처 개요](#1-아키텍처-개요)
2. [전체 데이터 파이프라인](#2-전체-데이터-파이프라인)
3. [컴포넌트별 상세 설계](#3-컴포넌트별-상세-설계)
4. [신호 융합 로직](#4-신호-융합-로직)
5. [재료 투입 높이 오버레이](#5-재료-투입-높이-오버레이)
6. [기술 스택 및 의존성](#6-기술-스택-및-의존성)
7. [구현 단계별 계획](#7-구현-단계별-계획)
8. [정확도 측정 기준](#8-정확도-측정-기준)
9. [리스크 및 대응 방안](#9-리스크-및-대응-방안)
10. [Phase 2 로드맵](#10-phase-2-로드맵)

---

## 1. 아키텍처 개요

### 왜 세 기술을 병행하는가

투명 유리잔은 단일 기술로 완벽하게 인식할 수 없다. 각 기술의 근본적 한계가 다르기 때문에, 서로의 약점을 보완하는 역할 분담 구조가 필요하다.

| 기술 | 담당 역할 | 커버하는 약점 |
|---|---|---|
| **ARCore Depth API** | 테이블 평면 깊이 맵 생성, 컵 위치 3D 좌표 추출, 컵 높이(음료 면) 추정 | ML은 2D만 알고 Z축을 모른다 → Depth가 Z축 제공 |
| **YOLOv8n (COCO 사전학습)** | 카메라 프레임에서 컵 바운딩 박스 감지, Depth 누락 영역 시각 보완 | Depth는 투명면에서 깊이값이 누락된다 → ML이 시각적으로 보완 |
| **ARCore Raycast** | ML bbox 중심점 → ARCore 평면 교차점 계산 → World Anchor 생성 | ML bbox만으로는 3D 앵커를 심을 수 없다 → Raycast가 2D를 3D로 변환 |

### ToF 센서 유무에 따른 동작 차이

Depth API는 ToF 없이도 동작한다. ToF는 정확도 향상 옵션이지 필수 하드웨어가 아니다.

| 상태 | Depth 소스 | 위치 오차 | 비고 |
|---|---|---|---|
| **ToF/LiDAR 탑재 기기** | 하드웨어 깊이 맵 직접 사용 | ±5~10mm | Galaxy S21 Ultra, Pixel 6 Pro, iPhone 12 Pro 이상 |
| **일반 기기 (ToF 없음)** | ARCore 소프트웨어 깊이 추정 | ±20~50mm | CPU +10~15% 추가 부하, 대부분 ARCore 지원 기기 해당 |

> ARCore 지원 기기 목록: https://developers.google.com/ar/devices

### 투명 컵 인식의 물리적 한계 (공통)

ToF와 소프트웨어 추정 모두, 투명·반사 표면은 빛이 통과하거나 굴절되어 깊이값 자체가 누락된다. Samsung Galaxy Note 10+ 실측 연구에서 투명·반사면 픽셀의 **47.2%가 누락**되는 것이 확인됐다. 이 한계를 ML의 시각 감지로 보완하는 것이 이 아키텍처의 핵심이다.

---

## 2. 전체 데이터 파이프라인

### 2.1 프레임별 처리 흐름

```
카메라 프레임 (30fps)
        │
        ├──────────────────────────┐
        ▼                          ▼
  ARCore Depth Frame          YOLOv8n 추론
  (매 프레임 취득)             (10fps, 비동기)
        │                          │
        ▼                          ▼
  평면 분리                   컵 bbox + confidence
  (d_table 기준으로            (cx_m, cy_m)
   컵 후보 픽셀 군 추출)
        │                          │
        └──────────┬───────────────┘
                   ▼
            신호 융합 판단
            (Depth vs ML 중심점 비교)
                   │
                   ▼
            Raycast (cx, cy → 3D)
            ARCore 평면 교차점 계산
                   │
                   ▼
            World Anchor 생성
            (컵 위치 3D 좌표 고정)
                   │
                   ▼
            높이 계산
            h_cup = d_table - d_top
                   │
                   ▼
            오버레이 렌더링
            react-native-svg 가이드라인
```

### 2.2 단계별 처리 상세

| 단계 | 컴포넌트 | 처리 내용 |
|---|---|---|
| ① | ARCore Session | 30fps 프레임 + IMU로 SLAM 실행. `ArCoreApk.requestInstall()` + `Session.configure(config.setDepthMode(DepthMode.AUTOMATIC))` |
| ② | Depth Frame 취득 | 매 프레임 `frame.acquireDepthImage16Bits()`. 각 픽셀 = 깊이값(mm, uint16) |
| ③ | 평면 분리 | 테이블 평면 깊이 `d_table` 추출. 컵 후보 = 깊이가 `(d_table - 250mm) ~ (d_table - 20mm)` 범위인 픽셀 군 |
| ④ | ML 보완 (10fps) | VisionCamera Frame Processor에서 YOLOv8n COCO 추론. `cup` 클래스(#47) bbox 반환 |
| ⑤ | 신호 융합 | Depth 중심점 vs ML bbox 중심점 거리 비교 → 우선 신호 결정 (상세: 섹션 4) |
| ⑥ | Raycast → Anchor | 최종 중심점 `(cx, cy)`로 `frame.hitTest()` 실행 → 평면 교차점에 `Anchor` 생성 |
| ⑦ | 높이 계산 | Depth 맵에서 컵 영역 상단 픽셀 `d_top` 추출. `h_cup = d_table - d_top` |
| ⑧ | 오버레이 렌더링 | Anchor 3D → 뷰-프로젝션 행렬로 2D 화면 좌표 변환 → SVG 높이 가이드라인 렌더링 |

---

## 3. 컴포넌트별 상세 설계

### 3.1 ARCore Depth API 설정

**Android (Kotlin)**
```kotlin
val config = Config(session).apply {
    depthMode = Config.DepthMode.AUTOMATIC  // ToF 있으면 하드웨어, 없으면 소프트웨어 자동 선택
    planeFindingMode = Config.PlaneFindingMode.HORIZONTAL  // 테이블 수평면만 감지
    updateMode = Config.UpdateMode.LATEST_CAMERA_IMAGE
}
session.configure(config)
```

**깊이 맵에서 컵 위치 추출**
```kotlin
fun extractCupCandidate(depthImage: Image, dTable: Float): PointF? {
    val buffer = depthImage.planes[0].buffer.asShortBuffer()
    val candidates = mutableListOf<Pair<Int, Int>>()

    for (y in 0 until depthImage.height) {
        for (x in 0 until depthImage.width) {
            val depth = buffer[y * depthImage.width + x].toFloat()
            // 테이블보다 20~250mm 가까운 픽셀 = 컵 후보
            if (depth in (dTable - 250f)..(dTable - 20f)) {
                candidates.add(Pair(x, y))
            }
        }
    }
    if (candidates.isEmpty()) return null

    // 후보 픽셀 군의 무게중심 반환
    val cx = candidates.map { it.first }.average().toFloat()
    val cy = candidates.map { it.second }.average().toFloat()
    return PointF(cx, cy)
}
```

### 3.2 YOLOv8n COCO 사전학습 모델 — 변환 절차

직접 학습 데이터 수집 없이, COCO 사전학습 가중치에 이미 포함된 `cup` 클래스(#47)를 변환만 해서 사용한다.

**환경 준비**
```bash
pip install ultralytics
```

**모델 변환 (학습 없음)**
```bash
# Android용 TFLite 변환
yolo export model=yolov8n.pt format=tflite imgsz=640 int8=False

# iOS용 CoreML 변환
yolo export model=yolov8n.pt format=coreml imgsz=640 nms=True
```

**정확도가 부족할 경우 — Roboflow Universe 공개 모델로 교체**
```bash
# Roboflow에서 칵테일 글라스 특화 모델 다운로드 (학습 불필요)
# https://universe.roboflow.com 에서 "cocktail glass" 또는 "drinking glass" 검색
# → Export → TFLite / CoreML 형식으로 직접 내보내기 가능
```

> COCO `cup` 클래스는 일반 컵·머그 위주로 학습되어 있어 칵테일 글라스(특히 마티니, 쿠페) 인식률이 낮을 수 있다. 이 경우 Roboflow Universe의 공개 모델로 교체가 1순위 대응이다. 직접 파인튜닝은 그 이후에 검토한다.

### 3.3 Frame Processor — ML 추론 연동

```typescript
// react-native-vision-camera v4 Frame Processor
const frameProcessor = useFrameProcessor((frame) => {
  'worklet'
  // 10fps로 경량 운영 (추론은 30fps 불필요)
  if (frameCount % 3 !== 0) return
  frameCount++

  // TFLite / CoreML 네이티브 플러그인 호출
  const results = detectCup(frame)  // Native Plugin

  if (results.length > 0) {
    const best = results.reduce((a, b) => a.confidence > b.confidence ? a : b)
    if (best.confidence >= 0.50) {
      // JS 스레드로 bbox 전달
      runOnJS(onCupDetected)({
        cx: best.x + best.width / 2,
        cy: best.y + best.height / 2,
        confidence: best.confidence,
        bbox: best
      })
    }
  }
}, [])
```

### 3.4 Raycast → World Anchor 생성

```kotlin
fun createAnchorFromScreenPoint(
    frame: Frame,
    screenX: Float,
    screenY: Float
): Anchor? {
    val hits = frame.hitTest(screenX, screenY)

    // 수평 평면 hit만 사용
    val planeHit = hits.firstOrNull { hit ->
        hit.trackable is Plane &&
        (hit.trackable as Plane).type == Plane.Type.HORIZONTAL_UPWARD_FACING
    }
    return planeHit?.createAnchor()
}
```

### 3.5 오버레이 좌표 변환

Anchor 3D 월드 좌표를 매 프레임 2D 화면 좌표로 변환한다.

```typescript
// Anchor 3D → 화면 2D 프로젝션
function projectAnchorToScreen(
  anchorWorldPos: Vec3,
  viewMatrix: Mat4,
  projectionMatrix: Mat4,
  screenWidth: number,
  screenHeight: number
): { x: number; y: number } {
  const clipPos = projectionMatrix.multiply(viewMatrix).multiply(anchorWorldPos)
  const ndcX = clipPos.x / clipPos.w
  const ndcY = clipPos.y / clipPos.w

  return {
    x: (ndcX + 1) / 2 * screenWidth,
    y: (1 - ndcY) / 2 * screenHeight
  }
}

// 재료별 높이 가이드라인 Y좌표
// ratio: 해당 재료 투입 후 액체가 채워지는 컵 높이 비율
function levelGuideY(
  anchorScreenY: number,
  cupHeightPx: number,  // h_cup(mm) → px 변환값
  ratio: number
): number {
  return anchorScreenY - cupHeightPx * ratio
}
```

---

## 4. 신호 융합 로직

Depth 신호와 ML 신호가 충돌하거나 한쪽이 누락될 때 어느 신호를 우선하는지 결정한다.

### 4.1 판단 규칙

```typescript
interface DepthSignal {
  center: Point | null   // null이면 투명면으로 인해 깊이값 누락
  confidence: 'high' | 'low'
}

interface MLSignal {
  center: Point | null
  confidence: number     // 0.0 ~ 1.0
}

function fusedCenter(depth: DepthSignal, ml: MLSignal): Point | null {
  const ML_CONFIDENCE_THRESHOLD = 0.50
  const FUSION_DISTANCE_THRESHOLD = 40  // px

  // Case 1: Depth가 있고, ML도 있고, 두 중심점이 가까움 → Depth 우선
  if (depth.center && ml.center) {
    const dist = distance(depth.center, ml.center)
    if (dist < FUSION_DISTANCE_THRESHOLD && ml.confidence > ML_CONFIDENCE_THRESHOLD) {
      return depth.center  // 3D 정보가 있는 Depth 우선
    }
  }

  // Case 2: Depth 누락 (투명면) + ML 감지 → ML bbox로 Raycast
  if (!depth.center && ml.center && ml.confidence > ML_CONFIDENCE_THRESHOLD) {
    return ml.center  // ML 폴백
  }

  // Case 3: Depth만 있음 (ML 미감지) → Depth 사용
  if (depth.center && !ml.center) {
    return depth.center
  }

  // Case 4: 둘 다 불안정 → 마지막 유효 앵커 위치 유지
  return lastValidAnchorScreenPos
}
```

### 4.2 신호 상태별 동작 요약

| Depth 상태 | ML 상태 | 결과 | 비고 |
|---|---|---|---|
| 정상 | 정상, 중심점 거리 < 40px | **Depth 우선** | 가장 안정적 |
| 정상 | 정상, 중심점 거리 ≥ 40px | **Depth 우선** | ML이 다른 컵을 보고 있을 가능성 |
| 누락 (투명면) | 정상 (confidence ≥ 0.50) | **ML 폴백** | 투명 유리잔 주요 케이스 |
| 정상 | 미감지 | **Depth 사용** | 조명 부족 등으로 ML 실패 시 |
| 누락 | 미감지 | **마지막 앵커 유지** | 컵이 화면 밖 이동 등 |

### 4.3 앵커 업데이트 정책

앵커는 매 프레임 갱신하지 않는다. 불필요한 앵커 재생성은 오버레이 떨림을 유발한다.

```typescript
const ANCHOR_UPDATE_DISTANCE_THRESHOLD = 30  // px — 컵이 이 이상 이동했을 때만 앵커 재생성
const ANCHOR_UPDATE_INTERVAL_MS = 500         // 최소 500ms 간격

let lastAnchorUpdateTime = 0
let lastAnchorScreenPos: Point | null = null

function shouldUpdateAnchor(newCenter: Point): boolean {
  const now = Date.now()
  if (now - lastAnchorUpdateTime < ANCHOR_UPDATE_INTERVAL_MS) return false
  if (!lastAnchorScreenPos) return true
  return distance(newCenter, lastAnchorScreenPos) > ANCHOR_UPDATE_DISTANCE_THRESHOLD
}
```

---

## 5. 재료 투입 높이 오버레이

### 5.1 컵 높이 계산 (Depth 기반)

```typescript
function estimateCupHeightPx(
  depthImage: DepthImageData,
  cupBboxPx: BBox,
  dTableMm: number,
  screenToPxRatio: number
): number {
  // bbox 내 픽셀 중 가장 얕은(카메라에 가까운) 깊이값 = 컵 상단
  const topDepths: number[] = []

  for (let y = cupBboxPx.top; y < cupBboxPx.top + cupBboxPx.height * 0.2; y++) {
    for (let x = cupBboxPx.left; x < cupBboxPx.right; x++) {
      const d = depthImage.getDepthMm(x, y)
      if (d > 0) topDepths.push(d)  // 0은 누락값 제외
    }
  }

  if (topDepths.length === 0) return DEFAULT_CUP_HEIGHT_PX  // 추정 불가 시 기본값

  const dTopMm = Math.min(...topDepths)
  const cupHeightMm = dTableMm - dTopMm
  return cupHeightMm * screenToPxRatio  // mm → px 변환
}
```

### 5.2 레시피별 높이 비율 정의

`ratio`는 해당 재료 투입 후 액체가 컵 높이의 몇 %까지 차오르는지를 나타낸다.

```typescript
interface RecipeStep {
  name: string
  amount: string
  ratio: number        // 투입 후 액체 높이 비율 (0.0 ~ 1.0)
  guideColor: string   // 가이드라인 색상
}

// 예시: 네그로니 레시피
const NEGRONI: RecipeStep[] = [
  { name: '얼음',         amount: '컵 가득',  ratio: 0.90, guideColor: 'rgba(255,255,255,0.85)' },
  { name: '진 (Gin)',     amount: '30ml',     ratio: 0.30, guideColor: 'rgba(255,220,50,0.90)'  },
  { name: '캄파리',       amount: '30ml',     ratio: 0.60, guideColor: 'rgba(220,50,50,0.90)'   },
  { name: '스위트 베르무트', amount: '30ml',  ratio: 0.90, guideColor: 'rgba(180,100,20,0.90)'  },
]
```

### 5.3 SVG 오버레이 렌더링

```typescript
// react-native-svg 기반 오버레이 컴포넌트
function LevelGuideOverlay({
  anchorScreen,   // Anchor 3D → 2D 변환된 화면 좌표 (컵 바닥 기준점)
  cupHeightPx,    // Depth에서 추정한 컵 높이 (px)
  currentStep,    // 현재 재료 단계
  recipe          // 전체 레시피 배열
}) {
  const guideLines = recipe.map((step, i) => {
    const y = anchorScreen.y - cupHeightPx * step.ratio
    const isCurrentStep = i === currentStep
    return (
      <G key={i}>
        {/* 높이 가이드라인 수평선 */}
        <Line
          x1={anchorScreen.x - 50}
          y1={y}
          x2={anchorScreen.x + 50}
          y2={y}
          stroke={step.guideColor}
          strokeWidth={isCurrentStep ? 3 : 1.5}
          strokeDasharray={isCurrentStep ? undefined : '6 4'}
        />
        {/* 재료명 + 용량 라벨 */}
        {isCurrentStep && (
          <SvgText
            x={anchorScreen.x + 58}
            y={y + 5}
            fill="white"
            fontSize={14}
            fontWeight="600"
          >
            {step.name} {step.amount}
          </SvgText>
        )}
      </G>
    )
  })

  return <Svg style={StyleSheet.absoluteFill}>{guideLines}</Svg>
}
```

---

## 6. 기술 스택 및 의존성

### 6.1 패키지 목록

```json
{
  "dependencies": {
    "react-native-vision-camera": "^4.0.0",
    "react-native-svg": "^15.0.0",
    "zustand": "^4.5.0",
    "@react-native-community/netinfo": "^11.0.0"
  },
  "devDependencies": {
    "ultralytics": "latest"
  }
}
```

### 6.2 레이어별 기술 선택 이유

| 레이어 | 기술 | 선택 이유 |
|---|---|---|
| AR 엔진 | ARCore (Android) / ARKit (iOS) | 플랫폼 네이티브, 별도 라이브러리 불필요 |
| Depth API | ARCore Depth API | ToF 유무 자동 분기, 동일 API로 커버 |
| 카메라 + ML | react-native-vision-camera v4 | JSI 기반 Frame Processor, JS 스레드 비차단 |
| ML 모델 (Android) | YOLOv8n → TFLite (GPU Delegate) | 온디바이스, 네트워크 불필요 |
| ML 모델 (iOS) | YOLOv8n → CoreML (Neural Engine) | Apple Neural Engine 활용, 저전력 |
| 오버레이 | react-native-svg + Animated API | 앵커 좌표 기반 정밀 렌더링 |
| 상태 관리 | Zustand | 경량, 앵커/레시피 단계 관리 |

### 6.3 ML 모델 정책

- **1순위**: YOLOv8n COCO 사전학습 가중치 변환 — 학습 데이터 수집 없음
- **2순위 (정확도 부족 시)**: Roboflow Universe 공개 칵테일 글라스 모델 교체 — 학습 없음
- **3순위 (필요 시)**: 50~100장 소량 파인튜닝 — 최소 학습

---

## 7. 구현 단계별 계획

### Week 1 — 환경 세팅 + Depth API 기초

- [ ] RN 프로젝트 생성, react-native-vision-camera v4 설치
- [ ] Android: ARCore SDK + Depth API 활성화 (`DepthMode.AUTOMATIC`)
- [ ] iOS: ARKit 세션 + ARDepthData 설정
- [ ] 깊이 맵 시각화 화면 구현 (디버그용 — 각 픽셀 깊이값을 컬러맵으로 표시)
- [ ] 테이블 평면 감지 + `d_table` 추출 확인

### Week 2 — ML 추론 연동

- [ ] YOLOv8n COCO 사전학습 가중치 TFLite/CoreML 변환
- [ ] Frame Processor Plugin 구현 (Swift/Kotlin 네이티브)
- [ ] `cup` 클래스 bbox 반환 확인, confidence 로그 출력
- [ ] COCO 모델 정확도 평가 — 칵테일 글라스 인식률 확인
- [ ] 인식률 부족 시 Roboflow Universe 모델 탐색 및 교체

### Week 3 — 신호 융합 + Raycast + Anchor

- [ ] Depth 중심점 vs ML bbox 중심점 융합 로직 구현
- [ ] `frame.hitTest()` Raycast 구현 → World Anchor 생성
- [ ] 앵커 업데이트 정책 구현 (500ms 간격, 30px 이동 임계값)
- [ ] 컵 높이 `h_cup` 계산 (Depth 맵 상단 픽셀 추출)

### Week 4 — 오버레이 + 레시피 연동

- [ ] `LevelGuideOverlay` SVG 컴포넌트 구현
- [ ] 네그로니 레시피 하드코딩 및 단계별 가이드라인 표시
- [ ] 이전/다음 단계 버튼 (Zustand 상태 연동)
- [ ] Anchor 3D → 화면 2D 프로젝션 함수 구현

### Week 5~6 — 정확도 측정 + 안정화

- [ ] 다양한 조명 환경 테스트 (일반 조명 / 바 조명 / 저조도)
- [ ] ToF 탑재 기기 vs 일반 기기 정확도 비교 측정
- [ ] 투명 유리잔 케이스 Depth 누락 빈도 측정 → ML 폴백 비율 확인
- [ ] 오버레이 떨림 최소화 (EMA 스무딩 적용 여부 판단)
- [ ] 팀 내 데모 시연 및 피드백 반영

---

## 8. 정확도 측정 기준

### 8.1 합격 기준표

| 측정 항목 | 목표 (합격) | 우수 | 재검토 기준 |
|---|---|---|---|
| 컵 위치 인식 성공률 (일반 조명) | ≥ 85% | ≥ 92% | < 70% |
| 컵 위치 인식 성공률 (바 조명 < 100 lux) | ≥ 65% | ≥ 75% | < 50% |
| 3D 위치 오차 (ToF 기기) | < 10mm | < 5mm | > 20mm |
| 3D 위치 오차 (일반 기기) | < 40mm | < 25mm | > 70mm |
| ML 폴백 발동 비율 (투명 컵) | ≤ 60% | ≤ 40% | > 80% |
| 오버레이 FPS | ≥ 25fps | ≥ 30fps | < 18fps |
| 추론 레이턴시 — ML (iPhone 12) | < 50ms | < 30ms | > 80ms |
| 앵커 재생성 후 오버레이 복구 시간 | < 1초 | < 0.5초 | > 2초 |

### 8.2 정확도 로깅 구현

```typescript
interface AccuracyLog {
  timestamp: number
  depthSignalAvailable: boolean   // Depth가 컵을 감지했는지
  mlSignalAvailable: boolean      // ML이 컵을 감지했는지
  signalUsed: 'depth' | 'ml' | 'last_anchor'
  cupDetected: boolean
  anchorCreated: boolean
  inferenceMs: number
}

// 세션 종료 시 로그 집계
function summarizeAccuracy(logs: AccuracyLog[]) {
  const total = logs.length
  const detected = logs.filter(l => l.cupDetected).length
  const mlFallback = logs.filter(l => l.signalUsed === 'ml').length

  console.log({
    detectionRate: `${(detected / total * 100).toFixed(1)}%`,
    mlFallbackRate: `${(mlFallback / total * 100).toFixed(1)}%`,
    avgInferenceMs: logs.reduce((a, b) => a + b.inferenceMs, 0) / total
  })
}
```

---

## 9. 리스크 및 대응 방안

| # | 리스크 | 확률 | 대응 방안 |
|---|---|---|---|
| R1 | Depth 누락률이 80% 초과 — ML 폴백만으로 운영되는 상황 | 중간 | ML 모델을 Roboflow Universe 칵테일 글라스 특화 모델로 교체. 음료가 담긴 컵은 액체 면 깊이값이 잡히므로 음료 있는 상태 기준으로 인식 전략 전환 |
| R2 | COCO YOLOv8 칵테일 글라스 인식률 < 70% | 높음 | Roboflow Universe 공개 모델 즉시 교체 (1순위). 그래도 부족하면 50장 소량 파인튜닝 (2순위). 직접 대규모 데이터 수집은 최후 수단 |
| R3 | 저조도 바 환경에서 Depth 추정 실패 | 높음 | 소프트웨어 Depth는 특징점 부족으로 저조도에서 불안정. ML 폴백 비율 상승 허용. UX에서 "조명을 밝게 해주세요" 안내 문구 추가 |
| R4 | 컵 이동 시 오버레이 떨림 | 중간 | 앵커 업데이트 임계값 조정 (30px → 50px). 오버레이 좌표에 Exponential Moving Average 스무딩 적용 |
| R5 | Frame Processor 네이티브 구현 공수 초과 | 낮음 | VisionCamera 공식 plugin-example 템플릿 사용. 막히면 JPEG 인코딩 후 JS 단 추론으로 폴백 (레이턴시 증가 감수) |
| R6 | iOS ARKit Depth (ARDepthData) API 차이 | 낮음 | ARKit의 `sceneDepth`는 LiDAR 탑재 기기에서만 사용 가능. 비탑재 기기는 `smoothedSceneDepth`(추정값) 사용. Android ARCore와 API 분기 처리 필수 |

---

## 10. Phase 2 로드맵

Phase 2 착수 조건: MVP 컵 위치 인식률 ≥ 85% 달성 + 팀 내 데모 통과

| Phase | 기능 | 핵심 기술 과제 |
|---|---|---|
| **2-A** | 액체 레벨 자동 감지 | Depth 맵에서 음료 표면 높이 실시간 추출. 현재 단계 자동 전환 |
| **2-B** | 글라스 종류 자동 분류 | YOLOv8 5종 클래스 분류 (highball / rocks / martini / wine / shot). 글라스별 ratio 자동 로드 |
| **2-C** | 쉐이킹 타이머 + 스터 가이드 | 가속도계(Accelerometer) 이용 쉐이킹 동작 인식. 진동 패턴 분류 |
| **3** | 완전 마커리스 3D 트래킹 | ARCore Object Tracking + 소량 파인튜닝 모델 결합. 컵 이동 실시간 추적 |

---

> 📝 본 문서는 팀 내 검토 후 지속 업데이트됩니다.
