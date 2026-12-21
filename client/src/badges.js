/**
 * Let the user drag a badge around with a mouse, pen or finger.
 * The badge moves by however far the pointer moves, so it never jumps,
 * whatever transforms (centring, float animation) are applied to it.
 */
export function makeDraggable(element) {
  element.addEventListener('pointerdown', (downEvent) => {
    element.classList.add('dragging');
    element.setPointerCapture(downEvent.pointerId);

    // Layout position within the parent, before any CSS transforms.
    const startLeft = element.offsetLeft;
    const startTop = element.offsetTop;

    const onMove = (moveEvent) => {
      element.style.left = `${startLeft + moveEvent.clientX - downEvent.clientX}px`;
      element.style.top = `${startTop + moveEvent.clientY - downEvent.clientY}px`;
    };

    const onEnd = () => {
      element.classList.remove('dragging');
      element.removeEventListener('pointermove', onMove);
      element.removeEventListener('pointerup', onEnd);
      element.removeEventListener('pointercancel', onEnd);
    };

    element.addEventListener('pointermove', onMove);
    element.addEventListener('pointerup', onEnd);
    element.addEventListener('pointercancel', onEnd);
  });
}
