import { useEffect, useRef, useState } from "react";
import type { Title } from "./api";

export const reducedMotion = () =>
  matchMedia("(prefers-reduced-motion: reduce)").matches;
export const haptic = (hold = false) =>
  window.Android?.send(hold ? "haptic:hold" : "haptic:tick");

// Group saturated pixels in a small palette so letterboxing and white text don't dominate.
export function tintPoster(img: HTMLImageElement, target: HTMLElement) {
  if (!img.naturalWidth) return;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 24;
  const context = canvas.getContext("2d");
  if (!context) return;
  context.drawImage(img, 0, 0, 24, 24);
  let pixels: Uint8ClampedArray;
  try {
    pixels = context.getImageData(0, 0, 24, 24).data;
  } catch {
    return;
  }
  const palette = new Map<number, number>();
  let best = 0,
    color = "";
  for (let i = 0; i < pixels.length; i += 4) {
    const r = pixels[i],
      g = pixels[i + 1],
      b = pixels[i + 2];
    const max = Math.max(r, g, b),
      chroma = max - Math.min(r, g, b);
    if (chroma < 18 || max < 45) continue;
    const bin = (r >> 5) * 64 + (g >> 5) * 8 + (b >> 5);
    const score = (palette.get(bin) || 0) + chroma;
    palette.set(bin, score);
    if (score > best) {
      best = score;
      color =
        "rgb(" +
        [r, g, b].map((v) => Math.round((v * 240) / max)).join(" ") +
        ")";
    }
  }
  if (color) target.style.setProperty("--poster-tone", color);
}

export function usePreview() {
  const [preview, setPreview] = useState<{
    title: Title;
    source: HTMLElement;
  }>();
  const cancel = useRef(() => {});
  const held = useRef<HTMLElement | null>(null);
  useEffect(() => () => cancel.current(), []);
  function bind(title: Title) {
    return {
      onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
      onPointerDown(e: React.PointerEvent<HTMLElement>) {
        cancel.current();
        held.current = null;
        if (!e.isPrimary || e.button !== 0) return;
        const { currentTarget: source, clientX: x, clientY: y } = e;
        const timer = window.setTimeout(() => {
          stop();
          if (!source.isConnected || source.closest("[hidden],[inert]")) return;
          held.current = source;
          setPreview({ title, source });
          haptic(true);
        }, 450);
        function move(p: PointerEvent) {
          if (Math.hypot(p.clientX - x, p.clientY - y) > 9) stop();
        }
        function stop() {
          clearTimeout(timer);
          window.removeEventListener("pointermove", move, true);
          for (const event of [
            "pointerup",
            "pointercancel",
            "pointerdown",
            "blur",
            "scroll",
          ])
            window.removeEventListener(event, stop, true);
        }
        cancel.current = stop;
        window.addEventListener("pointermove", move, true);
        for (const event of [
          "pointerup",
          "pointercancel",
          "pointerdown",
          "blur",
          "scroll",
        ])
          window.addEventListener(event, stop, true);
      },
      onClickCapture(e: React.MouseEvent<HTMLElement>) {
        if (held.current === e.currentTarget) {
          e.preventDefault();
          e.stopPropagation();
          held.current = null;
        }
      },
    };
  }
  return { preview, bind, dismissPreview: () => setPreview(undefined) };
}

export function animateSearch(origin: DOMRect) {
  const field = document.querySelector<HTMLElement>(".searchField");
  if (!field || reducedMotion()) return;
  const end = field.getBoundingClientRect();
  const dx = origin.left + origin.width / 2 - 21 - end.left;
  const dy = origin.top + origin.height / 2 - end.height / 2 - end.top;
  field.animate(
    [
      {
        transform: "translate(" + dx + "px," + dy + "px)",
        width: "42px",
        borderRadius: "50px",
      },
      { transform: "none", width: end.width + "px", borderRadius: "17px" },
    ],
    { duration: 380, easing: "cubic-bezier(.2,.8,.25,1)" },
  );
}

// Scrub compositor animations directly so dragging never rerenders the page stack.
export function useSwipeBack(
  depth: number,
  blocked: boolean,
  sources: React.RefObject<(HTMLImageElement | null)[]>,
  moving: React.RefObject<boolean>,
) {
  const edge = useRef<HTMLDivElement>(null);
  const committed = useRef(false);
  useEffect(() => {
    const handle = edge.current;
    if (!handle || blocked || !depth) return;
    const shell = handle.parentElement!;
    const pages = shell.querySelectorAll<HTMLElement>(":scope > main");
    const page = pages[depth],
      previous = pages[depth - 1];
    const nav = shell.querySelector("nav")!;
    let origin = 0,
      start = 0,
      progress = 0,
      tracking = false,
      finishing = false;
    let animations: Animation[] = [];
    let ghost: HTMLImageElement | undefined;
    const source = sources.current[depth - 1];
    const cover = page.querySelector<HTMLElement>(".cover");
    function cleanup() {
      animations.forEach((a) => {
        a.onfinish = null;
        a.cancel();
      });
      animations = [];
      previous.classList.remove("swipePrevious");
      nav.classList.remove("swipeNav");
      page.classList.remove("swiping");
      ghost?.remove();
      source?.parentElement?.classList.remove("swipeHidden");
      cover?.classList.remove("swipeHidden");
      tracking = finishing = false;
    }
    function prepare() {
      previous.classList.add("swipePrevious");
      if (depth === 1) nav.classList.add("swipeNav");
      page.classList.add("swiping");
      const animate = (el: Element, frames: Keyframe[]) => {
        const a = el.animate(frames, { duration: 1000, fill: "both" });
        a.pause();
        animations.push(a);
      };
      animate(page, [
        { transform: "translateX(0)" },
        { transform: "translateX(100%)" },
      ]);
      const poster = cover?.querySelector("img");
      if (
        !cover ||
        !poster?.naturalWidth ||
        !source?.isConnected ||
        !source.naturalWidth ||
        !previous.contains(source)
      )
        return;
      const from = cover.getBoundingClientRect(),
        to = source.getBoundingClientRect();
      if (!to.width || to.bottom <= 0 || to.top >= innerHeight) return;
      ghost = new Image();
      ghost.src = poster.currentSrc;
      ghost.className = "swipeArtwork";
      shell.append(ghost);
      const frame = (box: DOMRect, el: HTMLElement) => ({
        transform: "translate(" + box.left + "px," + box.top + "px)",
        width: box.width + "px",
        height: box.height + "px",
        borderRadius: getComputedStyle(el).borderRadius,
      });
      animate(ghost, [frame(from, cover), frame(to, source.parentElement!)]);
      source.parentElement?.classList.add("swipeHidden");
      cover.classList.add("swipeHidden");
    }
    function down(e: PointerEvent) {
      if (!e.isPrimary || moving.current || finishing || e.button !== 0) return;
      handle!.setPointerCapture(e.pointerId);
      origin = e.clientX;
      start = e.timeStamp;
      tracking = true;
      progress = 0;
    }
    function move(e: PointerEvent) {
      if (!tracking || !e.isPrimary) return;
      const dx = e.clientX - origin;
      if (!animations.length && dx < 8) return;
      if (!animations.length) prepare();
      progress = Math.min(1, Math.max(0, dx / page.clientWidth));
      animations.forEach((a) => (a.currentTime = progress * 1000));
    }
    function end(e: PointerEvent) {
      if (!tracking || !e.isPrimary) return;
      tracking = false;
      if (!animations.length) return;
      const accept =
        e.type === "pointerup" &&
        (progress > 0.34 ||
          (progress > 0.12 &&
            (e.clientX - origin) / (e.timeStamp - start) > 0.55));
      finishing = true;
      const finish = () => {
        if (!accept) {
          cleanup();
          return;
        }
        committed.current = true;
        haptic();
        history.back();
      };
      if (reducedMotion()) {
        finish();
        return;
      }
      animations[0].onfinish = finish;
      for (const a of animations) {
        a.playbackRate = accept ? 4 : -4;
        a.play();
      }
    }
    handle.addEventListener("pointerdown", down);
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", end);
    handle.addEventListener("pointercancel", end);
    return () => {
      if (animations.length) cleanup();
      handle.removeEventListener("pointerdown", down);
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", end);
      handle.removeEventListener("pointercancel", end);
    };
  }, [depth, blocked, sources, moving]);
  return { edge, committed };
}
