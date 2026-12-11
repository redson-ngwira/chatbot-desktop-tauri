// Cropped element screenshots for canvas annotations: serialize the
// live DOM element (computed styles inlined) through SVG
// foreignObject into a PNG blob. Best-effort: any failure returns
// null and the note is sent with element metadata only.

export interface CropRect { x: number; y: number; width: number; height: number }

function inlineComputedStyles(source: Element, clone: Element): void {
  const apply = (src: Element, dst: Element) => {
    const computed = window.getComputedStyle(src);
    const style = dst as HTMLElement;
    for (let i = 0; i < computed.length; i++) {
      const prop = computed[i];
      style.style.setProperty(prop, computed.getPropertyValue(prop));
    }
  };
  apply(source, clone);
  const srcNodes = source.querySelectorAll('*');
  const dstNodes = clone.querySelectorAll('*');
  srcNodes.forEach((node, i) => {
    const target = dstNodes[i];
    if (node instanceof Element && target instanceof Element) apply(node, target);
  });
}

export async function captureElementPng(
  element: HTMLElement,
  crop?: CropRect,
): Promise<Blob | null> {
  try {
    const width = Math.max(1, Math.round(element.getBoundingClientRect().width));
    const height = Math.max(1, Math.round(element.getBoundingClientRect().height));
    const clone = element.cloneNode(true) as HTMLElement;
    inlineComputedStyles(element, clone);
    clone.setAttribute('xmlns', 'http://www.w3.org/1999/xhtml');
    clone.style.margin = '0';
    const html = new XMLSerializer().serializeToString(clone);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">`
      + `<foreignObject width="100%" height="100%">${html}</foreignObject></svg>`;
    const svgUrl = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }));
    try {
      const image = await new Promise<HTMLImageElement>((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error('snapshot image failed to load'));
        img.src = svgUrl;
      });
      const region = crop && crop.width > 0 && crop.height > 0
        ? {
            x: Math.max(0, Math.min(crop.x, width - 1)),
            y: Math.max(0, Math.min(crop.y, height - 1)),
            width: Math.min(crop.width, width),
            height: Math.min(crop.height, height),
          }
        : { x: 0, y: 0, width, height };
      const scale = Math.min(2, 1600 / Math.max(region.width, region.height, 1));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(region.width * scale));
      canvas.height = Math.max(1, Math.round(region.height * scale));
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(image, region.x, region.y, region.width, region.height, 0, 0, canvas.width, canvas.height);
      return await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    } finally {
      URL.revokeObjectURL(svgUrl);
    }
  } catch {
    return null;
  }
}
