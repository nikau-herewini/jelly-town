import { CanvasTexture, SRGBColorSpace } from 'three';

function surface(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not create the cinema label surface.');
  return { canvas, ctx };
}

function texture(canvas: HTMLCanvasElement) {
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  return map;
}

export function titleTexture(title: string, aspect: number) {
  const { canvas, ctx } = surface(1024, Math.max(32, Math.round(1024 / aspect)));
  const { width: w, height: h } = canvas;
  const glow = ctx.createLinearGradient(0, 0, 0, h);
  glow.addColorStop(0, '#364748');
  glow.addColorStop(0.55, '#263538');
  glow.addColorStop(1, '#1c2a2f');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#ad9265';
  ctx.lineWidth = Math.max(2, h * 0.018);
  const inset = h * 0.075;
  ctx.strokeRect(inset, inset, w - 2 * inset, h - 2 * inset);
  const padding = Math.min(0.11 * w, 0.39 * h);
  ctx.fillStyle = '#fff0be';
  for (const x of [padding * 0.63, w - padding * 0.63]) {
    ctx.beginPath();
    ctx.arc(x, h * 0.5, h * 0.039, 0, 2 * Math.PI);
    ctx.fill();
  }
  let label = title.replace(/\s+/g, ' ').trim() || 'Cinema';
  const available = w - 2 * padding;
  const font = (size: number) => `700 ${size}px system-ui, sans-serif`;
  let size = h * 0.56;
  ctx.font = font(size);
  if (ctx.measureText(label).width > available) {
    size = Math.max(h * 0.35, size * available / ctx.measureText(label).width);
    ctx.font = font(size);
  }
  if (ctx.measureText(label).width > available) {
    const graphemes = Array.from(new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(label), v => v.segment);
    let low = 0;
    let high = graphemes.length;
    while (low < high) {
      const mid = Math.ceil((low + high) / 2);
      if (ctx.measureText(graphemes.slice(0, mid).join('') + '…').width <= available) low = mid;
      else high = mid - 1;
    }
    label = graphemes.slice(0, low).join('').trimEnd() + '…';
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, w / 2, h * 0.51);
  return texture(canvas);
}

function imageDimensions(source: CanvasImageSource): [number, number] {
  if ('naturalWidth' in source) return [source.naturalWidth, source.naturalHeight];
  if ('videoWidth' in source) return [source.videoWidth, source.videoHeight];
  if ('displayWidth' in source) return [source.displayWidth, source.displayHeight];
  const { width, height } = source;
  return typeof width === 'number' && typeof height === 'number'
    ? [width, height]
    : [(width as SVGAnimatedLength).baseVal.value, (height as SVGAnimatedLength).baseVal.value];
}

export function artworkTexture(source: CanvasImageSource | null) {
  if (source) {
    const [width, height] = imageDimensions(source);
    if (Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0) {
      const scale = Math.min(1, 768 / Math.max(width, height));
      const { canvas, ctx } = surface(Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale)));
      try {
        ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
        return { map: texture(canvas), sourceWidth: width, sourceHeight: height, placeholder: false };
      } catch {
        // A missing or unavailable source still gets a readable mounted placeholder.
      }
    }
  }
  const { canvas, ctx } = surface(300, 420);
  ctx.fillStyle = '#263c3d';
  ctx.fillRect(0, 0, 300, 420);
  ctx.strokeStyle = '#b4a17a';
  ctx.lineWidth = 3;
  ctx.strokeRect(15, 15, 270, 390);
  ctx.fillStyle = '#536c62';
  ctx.beginPath();
  ctx.arc(150, 156, 73, 0, 2 * Math.PI);
  ctx.fill();
  ctx.fillStyle = '#f3cc81';
  ctx.beginPath();
  ctx.moveTo(136, 129);
  ctx.lineTo(175, 156);
  ctx.lineTo(136, 183);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#fbefd2';
  ctx.textAlign = 'center';
  ctx.font = '700 39px system-ui, sans-serif';
  ctx.fillText('NO POSTER', 150, 283);
  ctx.font = '600 23px system-ui, sans-serif';
  ctx.fillText('CINEMA', 150, 331);
  return { map: texture(canvas), sourceWidth: canvas.width, sourceHeight: canvas.height, placeholder: true };
}
