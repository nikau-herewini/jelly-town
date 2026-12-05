const element = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const review = element('review');
const dialog = element<HTMLDialogElement>('capture-dialog');
const title = element('capture-title');
const scroll = element('capture-image');
const size = element<HTMLButtonElement>('capture-size');
const captures = [...review.querySelectorAll<HTMLAnchorElement>('a[data-capture]')];
const image = new Image(1280, 800);
let current = 0;
let opener: HTMLAnchorElement | null = null;
scroll.append(image);
title.setAttribute('aria-live', 'polite');

function showCapture(index: number) {
  current = (index + captures.length) % captures.length;
  const link = captures[current];
  title.textContent = link.dataset.capture!;
  scroll.scrollTo(0, 0);
  image.alt = link.querySelector('img')!.alt;
  image.src = link.href;
}

if (typeof dialog.showModal === 'function') {
  for (const [index, link] of captures.entries()) {
    link.addEventListener('click', event => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      opener = link;
      scroll.removeAttribute('data-native');
      size.setAttribute('aria-pressed', 'false');
      showCapture(index);
      dialog.showModal();
    });
  }
}
element('capture-prev').addEventListener('click', () => showCapture(current - 1));
element('capture-next').addEventListener('click', () => showCapture(current + 1));
element('capture-close').addEventListener('click', () => dialog.close());
dialog.addEventListener('close', () => { opener?.focus({ preventScroll: true }); opener = null; });
size.addEventListener('click', () => {
  const enlarged = scroll.toggleAttribute('data-native');
  size.setAttribute('aria-pressed', String(enlarged));
  scroll.scrollTo(0, 0);
});

const practice = element('practice-shell');
const start = element<HTMLButtonElement>('start-practice');
const status = element('practice-status');
let stop: (() => void) | undefined;

function endPractice() {
  stop?.();
  stop = undefined;
  practice.hidden = true;
  review.hidden = false;
  start.disabled = false;
  status.textContent = '';
  start.focus();
}

element('end-practice').addEventListener('click', endPractice);
start.addEventListener('click', async () => {
  start.disabled = true;
  status.textContent = 'Loading practice...';
  try {
    const { mountPractice } = await import('./practice.tsx');
    review.hidden = true;
    practice.hidden = false;
    stop = mountPractice(element('practice-mount'), endPractice);
  } catch {
    endPractice();
    status.textContent = 'Practice could not load. You can still review the six captures.';
    element('review-error').hidden = false;
  }
});
start.hidden = false;

export {};
