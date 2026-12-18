// Keep the highlight on a composited layer, without rerasterizing the glass.
(() => {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  document.addEventListener('pointermove', (event) => {
    if (reduce.matches || event.pointerType !== 'mouse') return;
    const button = event.target.closest('button:not(:disabled),.tab');
    if (!button) return;
    const box = button.getBoundingClientRect();
    button.style.setProperty('--glint-x', `${event.clientX - box.left - 36}px`);
    button.style.setProperty('--glint-y', `${event.clientY - box.top - 36}px`);
  });
})();
