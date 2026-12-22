import { useEffect, useRef } from 'react';

type OverlayState = { overlay?: boolean } | null;
const hasOverlay = () => Boolean((window.history.state as OverlayState)?.overlay);

/**
 * 설정 창이나 학습 방법 메뉴처럼 화면 위에 뜨는 것을 휴대폰 뒤로가기로 닫을 수 있게 한다.
 * 열릴 때 방문 기록을 한 칸 쌓고, 뒤로가기로 그 칸이 빠지면 닫는다.
 */
export function useBackClose(open: boolean, onClose: () => void): void {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const pendingBackRef = useRef<number | null>(null);

  useEffect(() => {
    if (!open) return undefined;
    if (pendingBackRef.current !== null) {
      // 개발 모드에서 효과가 두 번 도는 경우: 되돌리기를 취소하고 그대로 쓴다
      window.clearTimeout(pendingBackRef.current);
      pendingBackRef.current = null;
    } else if (!hasOverlay()) {
      try {
        window.history.pushState({ ...window.history.state, overlay: true }, '');
      } catch {
        // 방문 기록을 못 쓰는 환경이면 화면의 닫기 버튼만 쓴다
      }
    }
    const onPop = () => {
      if (!hasOverlay()) closeRef.current();
    };
    window.addEventListener('popstate', onPop);
    return () => {
      window.removeEventListener('popstate', onPop);
      pendingBackRef.current = window.setTimeout(() => {
        pendingBackRef.current = null;
        if (hasOverlay()) window.history.back();
      }, 0);
    };
  }, [open]);
}
