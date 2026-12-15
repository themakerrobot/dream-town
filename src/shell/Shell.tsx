import { ReactNode, useCallback, useEffect, useState } from 'react';
import { getPrefs, setPrefs } from './prefs';
import { META } from './meta';
import { TutorialContent, hasSeenTutorial, markTutorialSeen } from './tutorial';
import { TutorialOverlay } from './Tutorial';

/** 효과음 켜고 끄기 */
function SoundButton() {
  const [on, setOn] = useState(getPrefs().sound);
  return (
    <button
      className="db-btn shell-btn"
      aria-pressed={on}
      aria-label={on ? '효과음 끄기' : '효과음 켜기'}
      title={on ? '효과음 끄기' : '효과음 켜기'}
      onClick={() => { const next = !on; setOn(next); setPrefs({ sound: next }); }}
    >
      {on ? '🔊' : '🔈'}
    </button>
  );
}

interface Props {
  /** 있으면 상단 바에 도움말 버튼이 생기고, 첫 방문 때 자동으로 열린다 */
  tutorial?: TutorialContent;
  /** 상단 우측 추가 버튼 */
  actions?: ReactNode;
  children: ReactNode;
}

/** 화면 껍데기 — 상단 바(이름 · 도움말 · 효과음)와 도움말 창 */
export function Shell({ tutorial, actions, children }: Props) {
  const [helpOpen, setHelpOpen] = useState(false);

  useEffect(() => {
    if (tutorial && !hasSeenTutorial()) setHelpOpen(true);
  }, [tutorial]);

  const closeHelp = useCallback(() => {
    setHelpOpen(false);
    markTutorialSeen();
  }, []);

  /* 어디서든 ? 또는 F1으로 도움말 */
  useEffect(() => {
    if (!tutorial) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName)) return;
      if (e.key === '?' || e.key === 'F1') { e.preventDefault(); setHelpOpen(true); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [tutorial]);

  return (
    <div className="game-shell" style={{ ['--shell-accent' as string]: META.accent }}>
      <header className="db-bar shell-bar">
        <div className="shell-title">
          <h1><span aria-hidden="true">{META.emoji}</span>{META.title}</h1>
          <span className="shell-sub">{META.subtitle}</span>
        </div>
        <div className="shell-actions">
          {actions}
          {tutorial && (
            <button className="db-btn shell-btn" onClick={() => setHelpOpen(true)}
              aria-label="게임 방법" title="게임 방법 (?)">?</button>
          )}
          <SoundButton />
        </div>
      </header>

      <div className="game-body">{children}</div>

      {tutorial && <TutorialOverlay content={tutorial} open={helpOpen} onClose={closeHelp} />}
    </div>
  );
}
