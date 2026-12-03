export function liveText(append: (delta: string) => void) {
  let frame: number | undefined;
  let pending = '';
  let closed = false;
  return {
    push(delta: string) {
      if (closed) return;
      pending += delta;
      if (frame !== undefined) return;
      frame = requestAnimationFrame(() => {
        const value = pending;
        pending = '';
        frame = undefined;
        if (!closed && value) append(value);
      });
    },
    close() {
      closed = true;
      if (frame !== undefined) cancelAnimationFrame(frame);
      pending = '';
    },
  };
}
