# 알파인 디센트 (Alpine Descent)

[한국어판 플레이](https://sigco3111.github.io/alpine-descent/) · [원작 플레이](https://parik36.github.io/alpine-descent/) · [원본 저장소](https://github.com/parik36/alpine-descent) · [원문 README](README.en.md)

스위스 알프스 정상에서 호숫가까지, 8.1km 산길을 스케이트보드로 달리는 3D 게임입니다. 마주 오는 차를 피하고, 급커브에서는 파워슬라이드로 속도를 줄이세요. 여러 기술을 이어 쓰면 콤보가 커지지만, 점수가 확정되기 전에 넘어지면 콤보를 잃습니다.

## 플레이 방법

| 입력 | 동작 |
| --- | --- |
| `W` / `S` | 발로 밀고 몸 낮추기 / 발 브레이크 |
| `A` / `D` | 방향 틀기, 공중에서는 몸 회전 |
| `Space` | 꾹 눌렀다 떼면 알리로 점프 |
| `Q` / `E` | 킥플립 / 힐플립. 방향키 조합으로 변형, 공중에서 길게 눌러 그랩 |
| `Shift` + `A` / `D` | 파워슬라이드 |
| `R` / `C` / `P` / `M` | 다시 타기 / 시점 변경 / 일시 정지 / 음소거 |

- 데스크톱 키보드 또는 게임패드 기준입니다. 휴대폰에서도 페이지는 열리지만 주행용 터치 조작은 원작에 없습니다.
- 화면이 끊기면 설정에서 그래픽을 낮추세요. `?q=low`로 낮은 품질, `?auto=1`로 자동 주행, `?fps`로 프레임 수를 표시할 수 있습니다. `?s=3800`은 코스 3,800m 지점에서 시작합니다.
- 최고 점수와 설정은 현재 브라우저에 저장되며, 로그인이 필요 없습니다.

## 한글화 범위

메뉴·조작법·설정·로딩·HUD·코너 안내·트릭·채점·결과를 한글로 옮겼습니다. 스위스의 분위기를 살리기 위해 3D 표지판과 상점 간판의 원어는 대체로 유지하고, HUD에는 지명을 한글로 표기했습니다. 메뉴판의 실제 음료 상표는 일반 음료명으로 바꿨습니다. 주행 물리, 시각 효과와 음악은 원작 그대로입니다.

## 한국어판 화면

공개 한국어판을 PC 브라우저에서 직접 캡처했습니다.

![한국어 메인 메뉴와 코스 지도](docs/ko-menu.jpg)

![활강 출발 직후, 한국어 점수와 발로 밀기 안내](docs/ko-play.jpg)

## 원작 게임 화면

![숲속 산길에서 버스를 지나치는 장면. 원작 제공 화면](docs/bus.jpg)

| 정상 | 마을 |
| --- | --- |
| ![알프스 정상, 원작 제공](docs/summit.jpg) | ![호숫가 마을, 원작 제공](docs/village.jpg) |

## 로컬 실행

Node.js 22를 권장합니다.

```sh
npm ci
npm run dev
npm run build
node --test src/systems/physics/*.test.mjs
```

`npm run build`는 정적 사이트를 `dist/`에 만듭니다. GitHub Pages용 배포 산출물에는 원작과 three.js의 MIT 라이선스 전문을 함께 넣습니다. 별도 게임 서버나 API는 필요하지 않습니다.

## 원작과 라이선스

원작은 [parik36](https://github.com/parik36/alpine-descent)의 Alpine Descent입니다. 이 저장소는 비공식 한국어판입니다. 원작의 [MIT 라이선스](LICENSE), [three.js MIT 라이선스](https://github.com/mrdoob/three.js/blob/HEAD/LICENSE)를 따릅니다. 원작의 제작 설명과 크레딧은 [원문 README](README.en.md)를 참고하세요.
