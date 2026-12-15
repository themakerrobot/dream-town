import { useEffect, useRef } from 'react';

/**
 * 버튼 4개(①~④)와 '뒤로' 하나로 게임 전체를 조작한다.
 * 화면마다 선택지는 많아야 4개다.
 *
 * 입력은 두 군데서 들어온다.
 *  - 키보드 1~4(숫자패드 포함), Esc·Backspace = 뒤로
 *  - 화면 터치(각 버튼의 onClick)
 */
export type Button = 1 | 2 | 3 | 4 | 'back';

/** 입력을 받는 층 — 높은 층이 먼저 받는다. 같은 층이면 나중에 열린 쪽 */
export const LAYER = { screen: 0, popup: 1, overlay: 2 } as const;

type Handler = (b: Button) => void;
interface Entry {
  layer: number;
  seq: number;
  handler: { current: Handler };
}

const entries: Entry[] = [];
let seq = 0;

function top(): Entry | undefined {
  let t: Entry | undefined;
  for (const e of entries) {
    if (!t || e.layer > t.layer || (e.layer === t.layer && e.seq > t.seq)) t = e;
  }
  return t;
}

function dispatch(b: Button) {
  /* 도움말 창이 떠 있으면 어느 버튼이든 그 창을 닫는다 */
  const tut = document.querySelector<HTMLElement>('.tut-overlay .tut-close');
  if (tut) { tut.click(); return; }
  top()?.handler.current(b);
}

function fromKey(e: KeyboardEvent): Button | null {
  const t = e.target as HTMLElement | null;
  if (t && ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName)) return null;
  if (e.altKey || e.ctrlKey || e.metaKey || e.repeat) return null;
  const n = Number(e.key);
  if (n >= 1 && n <= 4) return n as 1 | 2 | 3 | 4;
  if (e.key === 'Escape' || e.key === 'Backspace') return 'back';
  return null;
}

let installed = false;
function install() {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  window.addEventListener('keydown', (e) => {
    const b = fromKey(e);
    if (b === null || !entries.length) return;
    e.preventDefault();
    dispatch(b);
  });
}

/** 이 화면이 떠 있는 동안 버튼 입력을 받는다. 더 높은 층(창)이 떠 있으면 그쪽이 받는다. */
export function useButtons(handler: Handler, layer: number) {
  const ref = useRef(handler);
  ref.current = handler;

  useEffect(() => {
    install();
    const entry: Entry = { layer, seq: ++seq, handler: ref };
    entries.push(entry);
    return () => {
      const i = entries.indexOf(entry);
      if (i >= 0) entries.splice(i, 1);
    };
  }, [layer]);
}
