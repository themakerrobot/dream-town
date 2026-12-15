# 꿈마을 DREAM TOWN

초1부터 고3까지 12년 동안 마을의 장소를 골라 활동하며 아이를 키우고, 졸업할 때 진로를 정하는 육성 게임입니다.

- 플레이: https://themakerrobot.github.io/dream-town/
- 조작: 키보드 1~4·Esc 또는 화면 터치
- 저장: 브라우저(localStorage)에만 저장됩니다. 한 번 방문하면 오프라인에서도 실행됩니다.

## 개발

```bash
npm install
npm run dev     # 개발 서버
npm test        # 테스트
npm run build   # dist/ 에 빌드
```

`main` 에 push 하면 GitHub Actions 가 테스트·빌드 후 Pages 에 배포합니다.

## 구성

- `src/engine.ts` · `flow.ts` — 게임 규칙과 진행(화면과 무관)
- `src/App.tsx` — 화면
- `src/Town3D.tsx` · `src/town3d/` — 3D 마을(three.js). WebGL 이 없으면 2D 마을(`TownMap` · `WorldView`)
- `src/reading*.ts` · `edu.ts` — 읽을거리·퀴즈·인증·진로 보고서
- `src/careers.ts` — 직업 29개

글꼴: [Pretendard](https://github.com/orioncactus/pretendard) (SIL OFL 1.1, `public/fonts/LICENSE`)
