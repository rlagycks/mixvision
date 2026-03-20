# MixVision 기술 검토 정리

> 작성일: 2026-03-20
> 대상: ARCore + ML 기반 칵테일 AR 가이드 앱

---

## 1. 현재 시스템 구조

### 플랫폼별 AR 라이브러리

| 플랫폼 | AR | ML | 렌더링 |
|---|---|---|---|
| Android | ARCore 1.41.0 | TFLite 2.16.1 + YOLOv8n | GLSurfaceView (OpenGL ES 2.0 직접) |
| iOS | ARKit (내장) | Vision + CoreML (내장) | ARSCNView (SceneKit) |

### 데이터 흐름

```
카메라 센서 + IMU + Depth 센서
          │
        ARCore
          │
    ┌─────┴──────┐
    │            │
  depth map    camera texture
    │            │
    ▼            ▼
컵 위치 추출   GLSurfaceView 렌더링
    │
    ▼
ML (YOLOv8n TFLite)
    │
    ▼
신호 융합 (depth 우선 / ML fallback / last_anchor)
    │
    ▼
RN 이벤트 (onCupDetected)
    │
    ▼
Zustand Store → SVG 가이드라인 오버레이
```

### 신호 융합 정책 (현재)

| Case | depth | ML | 사용 신호 |
|---|---|---|---|
| 1 | ✅ | ✅ | depth 우선 |
| 2 | ❌ | ✅ | ML fallback |
| 3 | ✅ | ❌ | depth |
| 4 | ❌ | ❌ | last_anchor |

---

## 2. ARCore 역할 및 동작 원리

### ARCore가 하는 일 3가지

**Motion Tracking (위치 추적)**
- Visual Odometry: 프레임마다 특징점 추출 → 이동량 누적 → 6DoF pose
- IMU 융합 (VIO): 빠른 움직임에 카메라만으론 취약 → 가속도계+자이로 보완
- 결과: 폰을 움직여도 가이드라인이 컵에 고정되어 보임

**Environmental Understanding (공간 이해)**
- Point Cloud → RANSAC으로 평면 피팅 → 수평면 감지
- `hitTest(x, y)` → 화면 터치 → 평면 위 3D 좌표 반환
- `createAnchor()` → 특정 위치를 world space에 고정

**Depth API (깊이 측정)**
- LiDAR 탑재 폰: ToF 센서 → ±3~5mm 정확도
- 일반 폰 (소프트웨어 depth): 이동 시차 계산 → ±15~30mm 정확도
- 정지 시 depth 품질 저하 (소프트웨어 방식)

### 현재 앱의 depth 처리

```kotlin
// 테이블 깊이: 중앙 11x11 픽셀 중앙값
val dTable = getTableDepthMm(buffer, dw, dh)

// 컵 = 테이블보다 20~250mm 가까운 픽셀들의 무게중심
val minD = dTable - 250f
val maxD = dTable - 20f
// → 컵 중심 좌표(x, y) 추출
```

---

## 3. 현재 데이터의 한계

### 의미 있는 데이터 vs 없는 데이터

| 데이터 | 상태 | 이유 |
|---|---|---|
| 컵 위치 (x, y) | ✅ 실제값 | ARCore depth 측정값 |
| dTableMeters (거리) | ✅ 실제값 | ARCore 측정값 |
| ML bbox height (ML 활성 시) | ✅ 의미 있음 | 실제 투영 크기 |
| cup_height_px (depth 경로) | ❌ 가정값 | 12cm 고정 가정으로 역산 |
| SVG 가이드라인 위치 | ❌ 부정확 | 위 가정값 기반 |

### 부피 계산의 현재 문제

- **높이**: 12cm 고정 가정 → 실제 컵 크기와 무관
- **지름**: 현재 측정 없음 (bbox.width는 있으나 물리값 변환 안 함)
- **밑면**: 계산 로직 없음
- **결론**: 현재 구조로 부피 계산 불가

---

## 4. 층별 부피 계산 방식 검토

### 원리

```
ARFrame.camera.imageIntrinsics → fx (초점거리, px 단위)

각 y행마다:
  pixel_width = depth_range에 해당하는 depth 픽셀 수
  실제 지름(m) = pixel_width × depth_m / fx
  레이어 부피 = π × (지름/2)² × 레이어두께

총 부피 = Σ 레이어 부피
```

### 정확도 예측

```
구분              depth 오차    부피 오차
────────────────────────────────────────
LiDAR 폰          ±3~5mm       ±7~10%
일반 Android       ±15~30mm     ±18~25%
투명 유리잔         depth 불안정   ±30~40%
```

### 컵 재질별 한계

| 컵 종류 | depth 신호 | ML 신호 | 비고 |
|---|---|---|---|
| 종이컵 (불투명) | ✅ 안정 | ❌ COCO 미학습 | depth만 사용 |
| 페트병 | ✅ 안정 | ❌ bottle 클래스 | depth만 사용 |
| 투명 유리잔 | ⚠️ 약함 | ✅ (파인튜닝 후) | ML 의존 필요 |

---

## 5. ML 모델 검토

### 현재 문제

```kotlin
val CUP_CLASS_INDEX = 47  // COCO cup = 머그컵/도자기만
```

COCO 80클래스에서 칵테일 잔, 종이컵, 하이볼 글라스는 학습 데이터 없음.
→ ML confidence 항상 50% 미달 → depth 폴백만 동작

### 모델 옵션 비교

| 모델 | mAP | 추론속도 | 모바일 가능 | 크기 |
|---|---|---|---|---|
| YOLOv8n (현재) | ~40% (컵류) | 35ms | ✅ | 3.2MB |
| YOLOv8n + bottle 클래스 추가 | 즉시 개선 | 35ms | ✅ | 동일 |
| YOLOv8n-seg + 파인튜닝 | 82~87% | 50ms | ✅ | 6.5MB |
| YOLOv8m-seg + 파인튜닝 | 87~92% | 80~120ms | ⚠️ | 25MB |
| Mask R-CNN ResNet50 | 88~92% | 200~500ms | ❌ | 170MB |
| SAM (서버) | 95%+ | 1~3s | 서버만 | 2.4GB |

### 딥러닝 확장 방향

팀 내 "더 많은 딥러닝" 의견에 대한 실용적 해석:

**온디바이스 (실시간 33ms 이하):**
- YOLOv8m-seg: 현재 n 대비 5~7% mAP 향상, 속도 허용 범위
- Depth Anything v2 lite: LiDAR 없는 폰의 depth 문제 해결

**서버사이드 (초기화 1회):**
- SAM 또는 GPT-4V: 컵 종류/크기 정밀 인식 → 앱에 캐싱

```
온디바이스 (실시간):      YOLOv8m-seg + Depth Anything v2 lite + ARCore
서버 (초기화 1회):        SAM → 컵 종류/크기 → 온디바이스 캐싱
```

---

## 6. 커스텀 데이터셋 학습

### 규모별 정확도

| 규모 | 이미지 수 | 학습 시간 | mAP@0.5 | 부피 오차 |
|---|---|---|---|---|
| 소규모 | 1,000장 | 1~2시간 | 65~72% | ±25~35% |
| 중간 (권장) | 5,000장 | 3~5시간 | 80~87% | ±12~18% |
| 대규모 | 20,000장 | 8~12시간 | 88~93% | ±7~12% |
| 초대규모 | 50,000장+ | 24시간+ | 91~95% | ±5~9% |

**5,000장이 ROI 최적점** — 이상부터 수익 체감

### 컵 종류별 학습 난이도

| 컵 종류 | 난이도 | 필요 데이터 |
|---|---|---|
| 종이컵, 머그컵 | 쉬움 | 300~500장 |
| 텀블러/플라스틱 | 중간 | 500~800장 |
| 하이볼, 올드패션드 | 어려움 | 1,000~1,500장 |
| 마티니/쿠페, 와인 | 매우 어려움 | 2,000~3,000장 |

### 데이터 수집 전략

**수집 소스:**
- Open Images Dataset: 컵 관련 클래스 ~8,000장, mask annotation 일부 포함
- Roboflow Universe: "cocktail glass detection" ~2,000장 공개
- YouTube 바텐딩 영상: 프레임 추출

**Annotation 효율화:**
```
수동 seg 마스크: 이미지당 3~5분 → 5,000장 = 333시간 (불가)
SAM 활용:       클릭 1번 → 마스크 자동 생성 → 검토만
                이미지당 15~30초 → 5,000장 = 25~40시간 (현실적)
```

### 투명 유리잔 한계 및 해결책

아무리 데이터를 늘려도 depth 신호 약함은 물리적 한계:

```
해결책 A: seg 마스크로 depth 보완 (컵 외곽으로 width 추정)
해결책 B: 캘리브레이션 UI (첫 사용 시 컵 종류 선택)
          → 직경/높이를 사전 정의값 사용
          → depth는 위치 추적에만 사용
          → 투명 컵도 부피 오차 ±5% 달성 가능
```

---

## 7. 3D AR 구현 검토

### 현재 2D 방식의 한계

```
현재: 카메라 2D 위에 React Native SVG 레이어
문제: 원근 없음, 컵 기울면 가이드라인 틀어짐
```

### 3D AR 구현 시 가능한 것

- 컵 주변에 3D ring이 perspective-correct하게 렌더링
- 폰 각도 바꿔도 링이 컵에 정확히 붙어서 보임
- ARCore anchor world 좌표 → 3D 공간에서 링 위치 고정

### 구현 옵션

| 방식 | 결과물 | 난이도 |
|---|---|---|
| 현재 OpenGL ES 직접 확장 | 3D ring 직접 구현 | 높음 |
| SceneView 추가 (`io.github.sceneview:arsceneview`) | ARCore 위 3D 렌더링 레이어 | 중간 (권장) |
| React Native AR 라이브러리 (`@viro-community/react-viro`) | RN 레벨 AR | 낮음 (기능 제한) |

### 3D AR 정확도

```
ARCore world tracking 오차: ±2~5mm (실내, 텍스처 있는 환경)
3D→화면 투영 오차: ±1~2px
사용자가 느끼는 오차: ±5~10mm → "정확해 보임" 수준
```

| 환경 | 추적 안정성 | AR 품질 |
|---|---|---|
| 밝고 텍스처 있는 테이블 | 좋음 | 링이 컵에 붙어 보임 |
| 어두운 바 환경 | 불안정 | 떨림 발생 |
| 단색 테이블 | 나쁨 | 앵커 흔들림 |

---

## 8. 목표 정확도 (YOLOv8n-seg + 파인튜닝 + 3D AR)

```
시나리오                          부피 오차    AR 정확도
────────────────────────────────────────────────────────
불투명 컵 + depth (LiDAR폰)        ±5~8%       ±5mm
불투명 컵 + depth (일반폰)         ±10~15%     ±10mm
투명 유리잔 + seg only             ±15~20%     ±10mm
투명 유리잔 + 캘리브레이션          ±3~5%       ±5mm  ← 목표
```

---

## 9. 권장 구현 로드맵

### Phase 1 — 즉시 (1~2일)
- [ ] ML에 bottle 클래스(39) 추가 → 페트병 ML 신호 활성화
- [ ] bbox.width + depth → 실제 지름 변환 구현
- [ ] 부피 계산 참고값으로 UI에 표시

### Phase 2 — 단기 (2~3주)
- [ ] Open Images + Roboflow 데이터 수집 (~5,000장)
- [ ] SAM으로 seg mask annotation
- [ ] YOLOv8n-seg 파인튜닝 (Colab T4)
- [ ] 캘리브레이션 UI (컵 종류 선택)

### Phase 3 — 중기 (1개월)
- [ ] SceneView 라이브러리 추가
- [ ] ARCore anchor → 3D ring 렌더링
- [ ] 레시피 비율에 따른 복수 ring 표시
- [ ] Depth Anything v2 lite 통합 (LiDAR 없는 폰 depth 개선)

### Phase 4 — 장기 (2~3개월)
- [ ] 서버사이드 SAM 캘리브레이션 API
- [ ] 층별 실시간 부피 계산
- [ ] YOLOv8m-seg 업그레이드 (정확도 vs 속도 최적화)

---

## 10. 핵심 판단 정리

> **부피 수치보다 "여기까지 따르세요" 시각 가이드가 핵심 UX**
>
> 정확한 ml 수치 측정보다 레시피 비율(ratio)을 높이 비율로 표현하는 것이 더 실용적.
> 3D ring이 컵에 붙어서 움직이는 것 자체가 차별화 포인트.
> 투명 유리잔은 캘리브레이션으로 depth 한계를 우회하는 것이 현실적 최선.
