import { useLayoutEffect, useRef } from 'react';
const controls = 'button:enabled,a[href],input:enabled,select:enabled,textarea:enabled,[tabindex="0"]';
export function ModalSurface({ children, ...props }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const previous = document.activeElement;
    const panel = ref.current;
    if (!panel.contains(previous)) panel.focus({ preventScroll: true });
    return () => {
      if (previous?.isConnected) previous.focus({ preventScroll: true });
    };
  }, []);
  function contain(event) {
    if (event.key !== 'Tab' || event.defaultPrevented) return;
    const items = Array.from(ref.current.querySelectorAll(controls)).filter((el) => el.getClientRects().length);
    const first = items[0],
      last = items.at(-1);
    if (!first) {
      event.preventDefault();
      return;
    }
    if (event.target === ref.current || event.target === (event.shiftKey ? first : last)) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
    }
  }
  return (
    <section {...props} ref={ref} tabIndex={-1} onKeyDown={contain}>
      {children}
    </section>
  );
}
