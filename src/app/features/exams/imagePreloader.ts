/**
 * Downloads question images into the browser cache before the student reaches
 * them. A few run at a time in the background; the questions next to the
 * current one skip the queue.
 */

const MAX_BACKGROUND = 3;

const started = new Map<string, Promise<void>>();
let queue: string[] = [];
let active = 0;

function load(url: string, priority: "high" | "low"): Promise<void> {
  const existing = started.get(url);
  if (existing) return existing;

  const promise = new Promise<void>((resolve) => {
    const image = new Image();
    image.setAttribute("fetchpriority", priority);
    image.onload = () => resolve();
    image.onerror = () => {
      started.delete(url); // allow a later retry
      resolve();
    };
    image.src = url;
  });
  started.set(url, promise);
  return promise;
}

function pump() {
  while (active < MAX_BACKGROUND && queue.length) {
    const url = queue.shift()!;
    if (started.has(url)) continue;
    active += 1;
    void load(url, "low").then(() => {
      active -= 1;
      pump();
    });
  }
}

/** Queue every image, in question order. */
export function preloadAllImages(urls: (string | undefined)[]) {
  queue = urls.filter((u): u is string => Boolean(u) && !started.has(u!));
  pump();
}

/** Fetch these right away (the current question's neighbours). */
export function preloadNow(urls: (string | undefined)[]) {
  for (const url of urls) if (url) void load(url, "high");
}
