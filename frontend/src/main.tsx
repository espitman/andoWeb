/// <reference types="vite/client" />
import { Actor, Profile, Details } from "./Details";
import {
  RefreshCw,
  CircleCheck,
  CircleAlert,
  ShieldCheck,
  ArrowUpFromLine,
} from "lucide-react";
import { flushSync } from "react-dom";
import { useEffect, useState, useRef, useImperativeHandle } from "react";
import { createRoot } from "react-dom/client";
import Framework7 from "framework7/lite";
import Framework7React, { App, Page, Button } from "framework7-react";
import SheetModule from "framework7/components/sheet";
import { closeSummary } from "./MovieSummary";
import Popup from "framework7/components/popup";
import PhotoBrowser from "framework7/components/photo-browser";
import FrameworkSwiper from "framework7/components/swiper";
import { closeGallery } from "./Gallery";
import "framework7/css";
import "framework7/components/sheet/css";
import "framework7/components/popup/css";
import "framework7/components/swiper/css";
import "framework7/components/photo-browser/css";
import {
  UserRound,
  LayoutGrid,
  Clapperboard,
  House,
  Search,
  Bookmark,
  Settings2,
  Star,
  Plus,
  Check,
  ArrowDownToLine,
  Heart,
  Eye,
  ArrowRight,
  ArrowLeft,
} from "lucide-react";
import { base, Title, key, name, year, image, titles, genres } from "./api";
import { Swiper, SwiperSlide } from "swiper/react";
import type { Swiper as SwiperInstance } from "swiper";
import "swiper/css";
import {
  animateSearch,
  haptic,
  tintPoster,
  usePreview,
  useSwipeBack,
} from "./interactions";
import "./style.css";

Framework7.use([
  SheetModule,
  Popup,
  FrameworkSwiper,
  PhotoBrowser,
  Framework7React,
]);
type Update = {
  state: string;
  version?: string;
  required?: boolean;
  percent?: number;
  notes?: string;
  size?: number;
  message?: string;
};
declare global {
  interface Window {
    Android?: {
      send: (action: string) => void;
      topInset?: () => number;
      summary?: (json: string) => void;
    };
    updateStatusInset?: (pixels: number) => void;
    onUpdate?: (u: Update) => void;
    goBack?: () => boolean;
  }
}
window.updateStatusInset = (pixels) => {
  document.documentElement.style.setProperty(
    "--status-inset",
    pixels / window.devicePixelRatio + "px",
  );
};
window.updateStatusInset(window.Android?.topInset?.() ?? 0);
const webVersion = import.meta.env.VITE_VERSION || "1.0.30";
const send = (action: string) => window.Android?.send(action);
const nav = ["Discover", "Search", "My list", "Settings"];
const icons = [House, Search, Bookmark, Settings2];
const lists = ["Watchlist", "Favorites", "Watched"];
const shelves = [
  "Popular movies",
  "Popular series",
  "Top rated movies",
  "Top rated series",
  "Featured titles",
  "More like this",
];
const paths = [
  "movie/popular",
  "tv/popular",
  "movie/top_rated",
  "tv/top_rated",
];
function useFeed(path: string, retry: number) {
  const [result, set] = useState<{
    items: Title[];
    error?: boolean;
    loading?: boolean;
  }>({ items: [], loading: true });
  useEffect(() => {
    if (!path) return;
    const c = new AbortController();
    const keep = !path.includes("?");
    set((old) => ({ items: keep ? old.items : [], loading: true }));
    const fail = () => set((old) => ({ items: old.items, error: true }));
    const limit = setTimeout(() => {
      c.abort();
      fail();
    }, 15000);
    const timer = setTimeout(
      () =>
        titles(path, c.signal)
          .then((items) => set({ items }))
          .catch(() => {
            if (!c.signal.aborted) fail();
          })
          .finally(() => clearTimeout(limit)),
      path.includes("?") ? 350 : 0,
    );
    return () => {
      clearTimeout(timer);
      clearTimeout(limit);
      c.abort();
    };
  }, [path, retry]);
  return result;
}
function Rating({ t }: { t: Title }) {
  return (
    <span className="rating">
      <Star size={13} fill="currentColor" />
      {t.vote_average?.toFixed(1) || "–"}
    </span>
  );
}
function Meta({ t }: { t: Title }) {
  return (
    <div className="meta">
      <Rating t={t} />
      {[
        year(t),
        t.media_type === "tv" ? "Series" : "Movie",
        ...(t.genre_ids || []).slice(0, 2).map((id) => genres[id]),
      ]
        .filter(Boolean)
        .join("  ·  ")}
    </div>
  );
}
const pendingImages = new WeakMap<Element, () => void>();
const posterObserver = new IntersectionObserver(
  (entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      const load = pendingImages.get(entry.target);
      posterObserver.unobserve(entry.target);
      pendingImages.delete(entry.target);
      load?.();
    }
  },
  { rootMargin: "240px 60px" },
);
function Art({
  t,
  wide = false,
  headerImage,
  initial,
}: {
  t: Title;
  wide?: boolean;
  headerImage?: "--poster" | "--backdrop";
  initial?: string;
}) {
  const ref = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const el = ref.current!;
    const controller = new AbortController();
    let objectUrl = "";
    const load = async () => {
      for (const src of new Set([
        image(t, wide),
        image(t).replace("/w500/", "/w342/"),
      ])) {
        if (controller.signal.aborted) return;
        const limit = new AbortController();
        const timeout = setTimeout(() => limit.abort(), 10000);
        const stop = () => limit.abort();
        controller.signal.addEventListener("abort", stop);
        try {
          const response = await fetch(src, { signal: limit.signal });
          if (!response.ok) continue;
          const blob = await response.blob();
          if (controller.signal.aborted) return;
          objectUrl = URL.createObjectURL(blob);
          el.src = objectUrl;
          return;
        } catch {
          /* Try the smaller poster after a network failure. */
        } finally {
          clearTimeout(timeout);
          controller.signal.removeEventListener("abort", stop);
        }
      }
      if (!controller.signal.aborted) el.alt = name(t) || "Poster unavailable";
    };
    if (wide) void load();
    else {
      pendingImages.set(el, load);
      posterObserver.observe(el);
    }
    return () => {
      posterObserver.unobserve(el);
      pendingImages.delete(el);
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [t, wide]);
  return (
    <img
      decoding="async"
      ref={ref}
      src={initial}
      alt=""
      onLoad={
        headerImage
          ? ({ currentTarget: img }) => {
              if (headerImage === "--poster")
                tintPoster(img, img.closest("main")!);
              // Reuse the loaded artwork for this page's sticky header.
              img
                .closest("main")
                ?.querySelector<HTMLElement>(".compactTitle")
                ?.style.setProperty(
                  headerImage,
                  'url("' + img.currentSrc + '")',
                );
            }
          : undefined
      }
    />
  );
}
// Reveal each Discover card once, including cards reached by swiping sideways.
const shelfEntrance = new IntersectionObserver(
  (entries) => {
    const delays = new Map<Element, number>();
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting) continue;
      shelfEntrance.unobserve(target);
      target.classList.remove("awaitingEntrance");
      if (matchMedia("(prefers-reduced-motion: reduce)").matches) continue;
      const row = target.parentElement!;
      const delay = delays.get(row) ?? 0;
      delays.set(row, Math.min(210, delay + 70));
      target.animate(
        [
          { opacity: 0, transform: "translateY(16px) scale(.96)" },
          { opacity: 1, transform: "none" },
        ],
        {
          duration: 420,
          delay,
          easing: "cubic-bezier(.22,.75,.3,1)",
          fill: "backwards",
        },
      );
    }
  },
  { rootMargin: "0px 0px -70px 0px" },
);

function observeShelf(section: HTMLElement | null) {
  if (!section || matchMedia("(prefers-reduced-motion: reduce)").matches)
    return;
  const cards = Array.from(section.querySelectorAll("h2, .strip .poster"));
  for (const card of cards) {
    card.classList.add("awaitingEntrance");
    shelfEntrance.observe(card);
  }
  return () => {
    for (const card of cards) {
      shelfEntrance.unobserve(card);
      card.classList.remove("awaitingEntrance");
    }
  };
}
function PosterSkeletons({ row }: { row: boolean }) {
  return (
    <div
      className={row ? "strip" : "grid"}
      aria-label="Loading titles"
      aria-busy="true"
    >
      {Array.from({ length: row ? 8 : 12 }, (_, i) => (
        <div className="poster placeholder" aria-hidden="true" key={i}>
          <div className="art shimmer">
            <span className="rating">
              <Star size={13} />
              0.0
            </span>
          </div>
          <b>
            <span className="shimmer line" />
          </b>
          <small>
            <span className="shimmer line" />
          </small>
        </div>
      ))}
    </div>
  );
}
function Featured({
  items,
  running,
  select,
  saved,
  toggle,
  bind,
}: {
  items: Title[];
  running: boolean;
  select: (t: Title, el: HTMLElement) => void;
  saved: (t: Title) => boolean;
  toggle: (t: Title) => void;
  bind: ReturnType<typeof usePreview>["bind"];
}) {
  const [index, setIndex] = useState(0);
  const slider = useRef<SwiperInstance | null>(null);
  const section = useRef<HTMLElement>(null);
  const backdrop = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    // Reuse the active slide's decoded artwork, even when it finishes loading late.
    const poster = section.current?.querySelector<HTMLImageElement>(
      ".swiper-slide-active .art img",
    );
    const canvas = backdrop.current;
    if (!poster || !canvas) return;
    const paint = () => {
      if (!poster.naturalWidth) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(poster, 0, 0, canvas.width, canvas.height);
      const header = section.current?.closest("main")?.querySelector("header");
      if (header) tintPoster(poster, header);
    };
    paint();
    poster.addEventListener("load", paint);
    return () => poster.removeEventListener("load", paint);
  }, [index, running]);
  const current = items[index] || items[0];
  const loop = items.length >= 6;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  useEffect(() => {
    if (!running || reduced || items.length < 2) return;
    const node = section.current!;
    let visible = false;
    const observer = new IntersectionObserver(
      ([entry]) => {
        visible = entry.intersectionRatio >= 0.35;
      },
      { threshold: 0.35 },
    );
    observer.observe(node);
    const timer = setInterval(() => {
      const sw = slider.current;
      if (
        visible &&
        !document.hidden &&
        sw &&
        !sw.destroyed &&
        !sw.animating &&
        !node.matches(":active") &&
        !node.querySelector(":focus-visible")
      )
        sw.slideNext();
    }, 5500);
    return () => {
      clearInterval(timer);
      observer.disconnect();
    };
  }, [running, reduced, items.length, index]);
  function jump(i: number) {
    const sw = slider.current;
    if (!sw || sw.animating) return;
    if (loop) sw.slideToLoop(i);
    else sw.slideTo(i);
  }
  return (
    <section
      className="hero"
      aria-label="Featured titles"
      aria-roledescription="carousel"
      ref={section}
    >
      <canvas
        className="featureGlow"
        ref={backdrop}
        width={5}
        height={7}
        aria-hidden="true"
      />
      <Swiper
        centeredSlides
        slidesPerView={1.59}
        breakpoints={{
          540: { slidesPerView: 2.25 },
          850: { slidesPerView: 2.95 },
        }}
        speed={reduced ? 0 : 450}
        loop={loop}
        rewind={!loop}
        onSwiper={(s) => {
          slider.current = s;
        }}
        onRealIndexChange={(s) => setIndex(s.realIndex)}
      >
        {items.map((t, i) => (
          <SwiperSlide key={key(t)}>
            <div className="featureFrame">
              <button
                className="art"
                {...bind(t)}
                aria-label={"Open " + name(t)}
                onClick={(e) =>
                  i === index
                    ? select(t, e.currentTarget.parentElement!)
                    : jump(i)
                }
              >
                <Art t={t} />
                <span>
                  {t.media_type === "tv" ? "Featured series" : "Featured movie"}
                </span>
              </button>
              {i === index && (
                <button
                  className="saveFeature"
                  aria-label="Toggle watchlist"
                  aria-pressed={saved(t)}
                  onClick={() => toggle(t)}
                >
                  {saved(t) ? <Check size={18} /> : <Plus size={18} />}
                </button>
              )}
            </div>
          </SwiperSlide>
        ))}
      </Swiper>
      <button
        className="featureInfo"
        key={key(current)}
        onClick={() => {
          const card = section.current?.querySelector<HTMLElement>(
            ".swiper-slide-active",
          );
          if (card) select(current, card);
        }}
      >
        <h1>{name(current)}</h1>
        <small>
          {current.genre_ids
            ?.map((id) => genres[id])
            .filter(Boolean)
            .slice(0, 3)
            .join(" · ") ||
            (current.media_type === "tv" ? "TV Series" : "Movie")}
        </small>
        <span>
          <Rating t={current} /> / 10 <b>{year(current)}</b>
          {current.media_type === "tv" ? "TV Series" : "Movie"}
        </span>
      </button>
    </section>
  );
}
function HeroSkeleton() {
  return (
    <section
      className="hero pending"
      aria-label="Loading featured titles"
      aria-busy="true"
    >
      <div className="featurePlaceholder">
        {[0, 1, 2].map((i) => (
          <div key={i} className="shimmer" />
        ))}
      </div>
      <div className="featureInfo">
        <div className="shimmer line" />
        <div className="shimmer line" />
      </div>
    </section>
  );
}
function DownloadProgress({ percent }: { percent: number }) {
  const value = Math.min(100, Math.max(0, Math.round(percent)));
  return (
    <div className="downloadProgress">
      <progress aria-label="Download progress" value={value} max={100} />
      <strong>{value}%</strong>
    </div>
  );
}
function UpdateSheet({
  update,
  dismiss,
}: {
  update: Update;
  dismiss: () => void;
}) {
  const { state, version, required, size, message, notes } = update;
  const busy = ["checking", "verifying", "installing"].includes(state);
  const downloading = state === "downloading";
  const failed = state === "error";
  const info = state === "info";
  const Icon = failed
    ? CircleAlert
    : info
      ? CircleCheck
      : busy
        ? RefreshCw
        : downloading
          ? ArrowDownToLine
          : ArrowUpFromLine;
  const title = failed
    ? "Update interrupted"
    : state === "available"
      ? "A new version is here"
      : message;
  const description = failed
    ? message
    : info
      ? "Installed version · " + webVersion
      : state === "checking"
        ? "Looking for a newer version of CineTrack."
        : downloading
          ? "Installation will start automatically."
          : state === "verifying"
            ? "Checking the downloaded files."
            : state === "installing"
              ? "CineTrack will restart in a moment."
              : notes;
  return (
    <div className="overlay updateOverlay">
      <article
        className="body updateSheet"
        role="dialog"
        aria-modal
        aria-labelledby="updateTitle"
        aria-describedby="updateDescription"
      >
        <div className="updateTop">
          <span className={"updateIcon" + (failed ? " failed" : "")}>
            <Icon size={28} className={busy ? "spin" : undefined} />
          </span>
          <span>{required ? "Required update" : "CineTrack updates"}</span>
        </div>
        <h2 id="updateTitle" aria-live="polite">
          {title}
        </h2>
        {version && (
          <div className="updateVersion">
            v{webVersion} <ArrowRight size={14} /> <b>v{version}</b>
            {!!size && (
              <span>
                {size < 1048576
                  ? Math.ceil(size / 1024) + " KB"
                  : (size / 1048576).toFixed(1) + " MB"}
              </span>
            )}
          </div>
        )}
        <p id="updateDescription">{description}</p>
        {downloading && <DownloadProgress percent={update.percent ?? 0} />}
        {busy && <progress aria-label={message} />}
        {state === "available" && (
          <div className="installHint">
            <ShieldCheck size={16} />
            Verified before automatic installation
          </div>
        )}
        {(state === "available" || failed) && (
          <Button fill onClick={() => send(failed ? "retry" : "download")}>
            {failed ? <RefreshCw size={18} /> : <ArrowDownToLine size={18} />}
            {failed ? "Try again" : "Download & install"}
          </Button>
        )}
        {!required && !["installing", "verifying"].includes(state) && (
          <Button fill={info} onClick={dismiss}>
            {info
              ? "Done"
              : downloading
                ? "Cancel download"
                : state === "checking"
                  ? "Cancel"
                  : "Later"}
          </Button>
        )}
      </article>
    </div>
  );
}
function PullIndicator({
  ref,
  refreshing,
}: {
  ref: React.Ref<(distance: number) => void>;
  refreshing: boolean;
}) {
  const [pull, setPull] = useState(0);
  useImperativeHandle(ref, () => setPull, []);
  return (
    <div
      className="pull"
      role="status"
      aria-label={
        refreshing
          ? "Refreshing"
          : pull >= 62
            ? "Release to refresh"
            : "Pull to refresh"
      }
      style={{
        opacity: refreshing ? 1 : Math.min(1, pull / 35),
        transform: "translate(-50%, " + (refreshing ? 16 : pull - 48) + "px)",
        transition: pull ? "none" : "transform .22s ease-out,opacity .18s",
      }}
    >
      <RefreshCw
        size={21}
        className={refreshing ? "spin" : ""}
        style={{ transform: "rotate(" + pull * 4 + "deg)" }}
      />
    </div>
  );
}
type CinemaPage =
  Title | Actor | { media_type: "shelf"; id: number; items?: Title[] };
// Measure only when layout changes. The scroll timeline drives every frame.
function trackTitle(label: HTMLDivElement | null) {
  if (!label) return;
  const page = label.closest("main")!;
  const heading = page.querySelector("h1")!;
  const content = page.querySelector<HTMLElement>(".detailContent")!;
  const measure = () => {
    if (!heading.offsetWidth) return;
    const style = label.style;
    style.setProperty(
      "--start-x",
      content.offsetLeft + heading.offsetLeft + "px",
    );
    style.setProperty("--start-y", heading.offsetTop + "px");
    style.setProperty("--start-width", getComputedStyle(heading).width);
    style.setProperty(
      "--title-scale",
      String(17 / parseFloat(getComputedStyle(heading).fontSize)),
    );
  };
  measure();
  const resize = new ResizeObserver(measure);
  for (const node of [page, content, heading, heading.parentElement!])
    resize.observe(node);
  return () => resize.disconnect();
}
function DetailHeader({
  active,
  back,
  initial,
}: {
  active: Title | Actor;
  back: () => void;
  initial?: string;
}) {
  const person = active.media_type === "person";
  const label = person ? active.name : name(active);
  const portrait =
    person && active.profile_path
      ? base + "/tm-img/w185" + active.profile_path
      : undefined;
  return (
    <>
      {" "}
      <div className="titleBar">
        <div
          style={
            portrait
              ? ({
                  "--poster": "url(" + portrait + ")",
                  "--backdrop": "url(" + portrait + ")",
                } as React.CSSProperties)
              : undefined
          }
          className="compactTitle"
          aria-hidden="true"
        >
          <div className="miniPoster" />
          <div className="miniInfo">
            <strong>{label}</strong>
            <div>
              {person ? (
                <span>
                  {active.character ? "as " + active.character : "Cast"}
                </span>
              ) : (
                <>
                  {active.media_type === "tv" ? "TV Series" : "Movie"}
                  {year(active) && " · " + year(active)}
                  {active.vote_average > 0 && <Rating t={active} />}
                </>
              )}
            </div>
          </div>
        </div>
        <button className="back" aria-label="Back" onClick={back}>
          <ArrowLeft />
        </button>
      </div>
      <div
        className="scene"
        style={
          portrait ? { backgroundImage: "url(" + portrait + ")" } : undefined
        }
      >
        {!person && <Art t={active} wide headerImage="--backdrop" />}
      </div>
      <div className="posterTrack">
        <div ref={trackTitle} className="movingTitle" aria-hidden="true">
          {label}
        </div>
        <div className="cover">
          {person ? (
            <>
              <UserRound size={52} />
              {portrait && (
                <img
                  alt={active.name}
                  src={portrait}
                  onError={(e) => (e.currentTarget.hidden = true)}
                />
              )}
            </>
          ) : (
            <Art t={active} headerImage="--poster" initial={initial} />
          )}
        </div>
      </div>
    </>
  );
}
function showPreview(dialog: HTMLDialogElement | null) {
  if (dialog && !dialog.open) dialog.showModal();
}
function Cinema() {
  const [tab, go] = useState(0),
    [filter, choose] = useState(0),
    [query, search] = useState(""),
    [pages, setPages] = useState<CinemaPage[]>(
      () =>
        history.state?.titles ??
        (history.state?.cineTitle ? [history.state.cineTitle] : []),
    ),
    [retry, refresh] = useState(0),
    [group, select] = useState(0);
  const [update, setUpdate] = useState<Update>();
  const [library, save] = useState<Title[][]>(() =>
    JSON.parse(localStorage.getItem("library") || "[[],[],[]]"),
  );
  const [light, theme] = useState(localStorage.getItem("light") === "true");
  useEffect(() => {
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute("content", light ? "#f6f7f8" : "#0c0e12");
  }, [light]);
  const feeds = [
    useFeed(paths[0], retry),
    useFeed(paths[1], retry),
    useFeed(paths[2], retry),
    useFeed(paths[3], retry),
  ];
  const active = pages.at(-1);
  const lightBars = light && (!active || active.media_type === "shelf");
  useEffect(() => send(lightBars ? "light" : "dark"), [lightBars]);
  const { preview, bind, dismissPreview } = usePreview();
  const home = tab === 0 && !active && !update && !preview;
  const gesture = useRef<{ x: number; y: number } | null>(null);
  const indicator = useRef<((distance: number) => void) | null>(null);
  const distance = useRef(0);
  function setPull(value: number) {
    if (distance.current === value) return;
    distance.current = value;
    indicator.current?.(value);
  }
  const [refreshing, setRefreshing] = useState(false);
  const loading = feeds.some((f) => f.loading);
  function reloadHome() {
    if (!home || refreshing) return;

    setRefreshing(true);
    refresh((n) => n + 1);
  }
  useEffect(() => {
    if (!refreshing || loading) return;
    const hide = setTimeout(() => setRefreshing(false), 450);
    return () => clearTimeout(hide);
  }, [loading, refreshing]);
  const results = useFeed(
    tab === 1 && query.trim()
      ? "search/multi?query=" + encodeURIComponent(query.trim())
      : "",
    retry,
  );
  const indices = filter === 1 ? [0, 2] : filter === 2 ? [1, 3] : [0, 1, 2, 3];
  const picks =
    filter === 0
      ? Array.from(
          { length: Math.max(feeds[0].items.length, feeds[1].items.length) },
          (_, i) => [feeds[0].items[i], feeds[1].items[i]],
        )
          .flat()
          .filter(Boolean)
      : feeds[indices[0]].items;
  const featured = picks.slice(0, 6);
  // Keep the previous detail DOM mounted so both scroll axes survive Back.
  const sources = useRef<(HTMLImageElement | null)[]>([]);

  const moving = useRef(false);
  const { edge, committed } = useSwipeBack(
    pages.length,
    !!(update || preview),
    sources,
    moving,
  );
  function switchTab(i: number, button: HTMLElement) {
    if (i === tab) {
      if (i === 1)
        document.querySelector<HTMLInputElement>(".searchField input")?.focus();
      return;
    }
    haptic();
    if (i !== 1) {
      go(i);
      return;
    }
    const origin = button.getBoundingClientRect();
    flushSync(() => go(1));
    animateSearch(origin);
  }
  function open(t?: CinemaPage, element?: HTMLElement) {
    if (moving.current) return;
    if (!t) {
      history.back();
      return;
    }
    const next = [...pages, t];
    sources.current.length = pages.length;
    sources.current.push(
      element?.querySelector<HTMLImageElement>(".art img, .portrait img") ??
        null,
    );
    history.pushState({ titles: next }, "", "#/" + t.media_type + "/" + t.id);
    transitionTo(next);
  }
  useEffect(() => {
    const sync = () => {
      dismissPreview();
      if (committed.current) {
        committed.current = false;
        setPages(history.state?.titles ?? []);
        return;
      }
      if (closeGallery() && history.state?.titles?.length === pages.length)
        return;
      transitionTo(
        history.state?.titles ??
          (history.state?.cineTitle ? [history.state.cineTitle] : []),
      );
    };
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, [pages]);
  useEffect(() => {
    document.title = active
      ? (active.media_type === "shelf"
          ? shelves[active.id]
          : active.media_type === "person"
            ? active.name
            : name(active)) + " · CineTrack"
      : "CineTrack";
  }, [active]);
  function transitionTo(next: CinemaPage[]) {
    const forward = next.length > pages.length;
    const img = sources.current[Math.max(next.length, pages.length) - 1];
    if (
      !document.startViewTransition ||
      matchMedia("(prefers-reduced-motion: reduce)").matches ||
      !img?.isConnected ||
      !img.naturalWidth ||
      Math.abs(next.length - pages.length) !== 1
    ) {
      setPages(next);
      return;
    }
    moving.current = true;
    const markSource = () => {
      // Only the tapped card and its destination may participate.
      const parent = img.closest(".detail");
      parent?.classList.add("transition-source");
      img.style.viewTransitionName = "artwork";
    };
    const clearSource = () => {
      img.closest(".detail")?.classList.remove("transition-source");
      img.style.viewTransitionName = "";
    };
    // The clipping radius belongs to the frame, not the shared image.
    const root = document.documentElement.style;
    const radius = (card: boolean) => {
      const frame = card
        ? img.parentElement
        : document.querySelector("main.detail:not([hidden]) .cover");
      return frame ? getComputedStyle(frame).borderRadius : "0px";
    };
    root.setProperty("--artwork-from", radius(forward));
    const portrait = img.closest(".portrait");
    const useFullPortrait = () => {
      const cover = document.querySelector<HTMLImageElement>(
        "main.detail.profile:not([hidden]) .cover img",
      );
      if (
        portrait &&
        cover?.naturalWidth &&
        cover.currentSrc === img.currentSrc
      ) {
        document.documentElement.dataset.portraitFrame = forward
          ? "new"
          : "old";
      }
    };
    if (forward) markSource();
    else useFullPortrait();
    const transition = document.startViewTransition(() => {
      if (forward) clearSource();
      flushSync(() => setPages(next));
      if (!forward) markSource();
      else useFullPortrait();
      root.setProperty("--artwork-to", radius(!forward));
    });
    transition.finished.finally(() => {
      clearSource();
      delete document.documentElement.dataset.portraitFrame;
      root.removeProperty("--artwork-from");
      root.removeProperty("--artwork-to");
      moving.current = false;
    });
  }
  const has = (t: Title, i = 0) => library[i].some((x) => key(x) === key(t));
  function toggle(t: Title, i = 0) {
    haptic();
    const next = library.map((arr, n) =>
      n !== i
        ? arr
        : has(t, i)
          ? arr.filter((x) => key(x) !== key(t))
          : [t, ...arr],
    );
    localStorage.setItem("library", JSON.stringify(next));
    save(next);
  }
  function dismiss() {
    send("later");
    setUpdate(undefined);
  }
  useEffect(() => {
    let installing = false;
    window.onUpdate = (u) => {
      if (u.state !== "idle") closeSummary();
      if (u.state !== "idle") {
        closeGallery();
        dismissPreview();
      }
      if (u.state === "ready") {
        if (installing) return;
        installing = true;
        setUpdate({ ...u, state: "installing", message: "Installing update…" });
        send("install");
        return;
      }
      installing = u.state === "installing";
      setUpdate(u.state === "idle" ? undefined : u);
    };
    send("ready");
    const onResume = () => {
      if (document.visibilityState === "visible") send("online");
    };
    document.addEventListener("visibilitychange", onResume);
    return () => {
      document.removeEventListener("visibilitychange", onResume);
      delete window.onUpdate;
    };
  }, []);
  useEffect(() => {
    window.goBack = () => {
      if (preview) {
        dismissPreview();
        return true;
      }
      if (closeSummary() || closeGallery()) return true;
      if (update) {
        if (
          !update.required &&
          !["installing", "downloading", "verifying"].includes(update.state)
        )
          dismiss();
      } else if (active) open(undefined);
      else if (tab) go(0);
      else return false;
      return true;
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") window.goBack?.();
    };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  });
  function grid(items: Title[], row = false) {
    return (
      <div className={row ? "strip" : "grid"}>
        {(row ? items.slice(0, 8) : items).map((t) => (
          <button
            className="poster"
            {...bind(t)}
            key={key(t)}
            onClick={(e) => open(t, e.currentTarget)}
          >
            <div className="art">
              <Art t={t} />
              <Rating t={t} />
            </div>
            <b>{name(t)}</b>
            <small>
              {year(t)} · {t.media_type === "tv" ? "Series" : "Movie"}
            </small>
          </button>
        ))}
      </div>
    );
  }
  function feed(f: ReturnType<typeof useFeed>, row = false) {
    if (f.error && !f.items.length)
      return (
        <div className="empty">
          Couldn’t load titles.{" "}
          <button onClick={() => refresh(retry + 1)}>Try again</button>
        </div>
      );
    if (f.loading && !f.items.length) return <PosterSkeletons row={row} />;
    return f.items.length ? (
      grid(f.items, row)
    ) : (
      <p className="empty">No results found.</p>
    );
  }
  function posterRow(id: number, data: ReturnType<typeof useFeed>) {
    return (
      <section
        className="posterRow"
        key={id}
        ref={data.items.length ? observeShelf : undefined}
      >
        <h2>
          {shelves[id]}
          <button
            onClick={() =>
              open({
                media_type: "shelf",
                id,
                items: id === 5 ? data.items : undefined,
              })
            }
          >
            See all <ArrowRight size={15} />
          </button>
        </h2>
        {feed(data, true)}
      </section>
    );
  }
  function chips(
    labels: string[],
    current: number,
    change: (i: number) => void,
  ) {
    return (
      <div className="chips">
        {labels.map((v, i) => (
          <button
            key={v}
            aria-pressed={i === current}
            onClick={() => change(i)}
          >
            {v}
          </button>
        ))}
      </div>
    );
  }
  return (
    <App name="CineTrack" theme="md">
      <Page pageContent={false}>
        <div className={light ? "shell light" : "shell"}>
          <main
            className={home ? "discover" : undefined}
            onTouchStart={(e) => {
              const point = e.touches[0];
              gesture.current =
                home &&
                !refreshing &&
                e.currentTarget.scrollTop <= 0 &&
                e.touches.length === 1
                  ? { x: point.clientX, y: point.clientY }
                  : null;
            }}
            onTouchMove={(e) => {
              const start = gesture.current;
              if (!start) return;
              const dx = e.touches[0].clientX - start.x,
                dy = e.touches[0].clientY - start.y;
              if (
                e.touches.length !== 1 ||
                dy < 0 ||
                e.currentTarget.scrollTop > 0 ||
                Math.abs(dx) > Math.max(8, dy)
              ) {
                gesture.current = null;
                setPull(0);
                return;
              }
              setPull(Math.min(96, dy * 0.65));
            }}
            onTouchCancel={() => {
              gesture.current = null;
              setPull(0);
            }}
            onTouchEnd={() => {
              if (gesture.current && distance.current >= 62) reloadHome();
              gesture.current = null;
              setPull(0);
            }}
            hidden={!!active}
            key={tab}
            inert={!!(active || update)}
          >
            {home && <PullIndicator ref={indicator} refreshing={refreshing} />}
            <header className="appBar">
              <span>
                <Clapperboard />
                Cine<strong>Track</strong>
              </span>
              <button
                aria-label="Search titles"
                onClick={(e) => switchTab(1, e.currentTarget)}
              >
                <Search />
              </button>
            </header>
            {tab === 0 ? (
              <>
                <div className="filters">
                  {chips(["All", "Movies", "TV series"], filter, choose)}
                  {featured.length > 0 && (
                    <button
                      className="featureAll"
                      aria-label="All featured titles"
                      onClick={() => open({ media_type: "shelf", id: 4 })}
                    >
                      <LayoutGrid size={19} />
                    </button>
                  )}
                </div>
                {feeds.some((f) => f.error && f.items.length > 0) && (
                  <div className="stale">
                    Some titles couldn’t be updated.{" "}
                    <button onClick={reloadHome}>Retry</button>
                  </div>
                )}
                {featured.length ? (
                  <Featured
                    key={featured.map(key).join(",")}
                    items={featured}
                    running={home && !refreshing}
                    select={open}
                    saved={has}
                    toggle={toggle}
                    bind={bind}
                  />
                ) : feeds[indices[0]].loading ? (
                  <HeroSkeleton />
                ) : null}
                {indices.map((i) => posterRow(i, feeds[i]))}
              </>
            ) : tab === 1 ? (
              <>
                <h1>Search</h1>
                <div className="searchField">
                  <Search size={21} />
                  <input
                    aria-label="Search movies and series"
                    autoFocus
                    type="search"
                    maxLength={100}
                    placeholder="Find a movie or series"
                    value={query}
                    onChange={(e) => search(e.target.value)}
                  />
                </div>
                {query.trim() ? (
                  feed(results)
                ) : (
                  <>
                    <h2>Popular now</h2>
                    {feed(feeds[0])}
                  </>
                )}
              </>
            ) : tab === 2 ? (
              <>
                <h1>My list</h1>
                {chips(lists, group, select)}
                {library[group].length ? (
                  grid(library[group])
                ) : (
                  <p className="empty">
                    Nothing here yet. Open a title to add it to your{" "}
                    {lists[group].toLowerCase()}.
                  </p>
                )}
              </>
            ) : (
              <>
                <h1>Settings</h1>
                <button
                  className="setting"
                  onClick={() => {
                    theme(!light);
                    localStorage.setItem("light", String(!light));
                  }}
                >
                  Appearance <strong>{light ? "Light" : "Dark"}</strong>
                </button>
                <button
                  className="setting"
                  onClick={() =>
                    window.Android
                      ? send("check")
                      : setUpdate({
                          state: "info",
                          message: "Updates are available in the Android app.",
                        })
                  }
                >
                  Check for updates <ArrowDownToLine />
                </button>
                <p>CineTrack · Web version {webVersion}</p>
                <p>Lists are saved on this device.</p>
                <p>
                  This product uses the TMDB API but is not endorsed or
                  certified by TMDB.
                </p>
              </>
            )}
          </main>
          <nav
            aria-label="Main navigation"
            hidden={!!active}
            inert={!!(active || update)}
            style={
              { "--tab": tab, "--tabs": nav.length } as React.CSSProperties
            }
          >
            {nav.map((v, i) => {
              const Icon = icons[i];
              return (
                <button
                  key={v}
                  aria-pressed={i === tab}
                  onClick={(e) => switchTab(i, e.currentTarget)}
                >
                  <Icon size={22} strokeWidth={1.8} />
                  {v}
                </button>
              );
            })}
          </nav>
          {pages.map((active, index) =>
            active.media_type === "shelf" ? (
              <main
                key={index + "-shelf-" + active.id}
                className="shelf"
                hidden={index !== pages.length - 1}
                inert={!!update}
                aria-label={shelves[active.id]}
              >
                <header className="appBar">
                  <button aria-label="Back" onClick={() => open()}>
                    <ArrowLeft size={22} />
                  </button>
                  <h1>{shelves[active.id]}</h1>
                </header>
                {active.items
                  ? grid(active.items)
                  : active.id === 4
                    ? grid(picks)
                    : feed(feeds[active.id])}
              </main>
            ) : active.media_type === "person" ? (
              <main
                key={index + "person" + active.id}
                className="detail profile"
                hidden={index !== pages.length - 1}
                inert={!!update}
                aria-label="Cast profile"
              >
                <DetailHeader active={active} back={() => open()} />
                <Profile actor={active} renderTitles={(items) => grid(items)} />
              </main>
            ) : (
              <main
                hidden={index !== pages.length - 1}
                key={index + "-" + key(active)}
                className="detail"
                inert={!!update}
                aria-label="Title details"
              >
                <DetailHeader
                  active={active}
                  back={() => open()}
                  initial={
                    sources.current[index]?.isConnected
                      ? sources.current[index]?.getAttribute("src") || undefined
                      : undefined
                  }
                />
                <div className="detailContent">
                  <div className="identity">
                    <div className="posterSlot" aria-hidden="true" />
                    <div>
                      <div className="kind">
                        {active.media_type === "tv" ? "TV SERIES" : "MOVIE"}
                      </div>
                      <h1>{name(active)}</h1>
                      <Meta t={active} />
                    </div>
                  </div>
                  <Details
                    key={key(active)}
                    t={active}
                    onActor={open}
                    related={(items) => posterRow(5, { items })}
                  >
                    {[Bookmark, Heart, Eye].map((Icon, i) => (
                      <button
                        key={i}
                        aria-pressed={has(active, i)}
                        onClick={() => toggle(active, i)}
                      >
                        <Icon />
                        {lists[i]}
                      </button>
                    ))}
                  </Details>
                </div>
              </main>
            ),
          )}
          {active && !preview && !update && (
            <div ref={edge} className="swipeEdge" aria-hidden="true" />
          )}
          {preview && !update && (
            <dialog
              className="quickPreview"
              aria-label="Title preview"
              ref={showPreview}
              onCancel={dismissPreview}
              onClick={(e) => {
                if (e.target === e.currentTarget) dismissPreview();
              }}
            >
              <div className="previewCard">
                <div className="previewArt">
                  <img
                    src={
                      preview.source
                        .querySelector("img")
                        ?.getAttribute("src") || image(preview.title)
                    }
                    alt=""
                    onLoad={(e) =>
                      tintPoster(
                        e.currentTarget,
                        e.currentTarget.closest("dialog")!,
                      )
                    }
                  />
                  <div>
                    <small>
                      {preview.title.media_type === "movie"
                        ? "MOVIE"
                        : "TV SERIES"}
                    </small>
                    <h2>{name(preview.title)}</h2>
                    <Meta t={preview.title} />
                  </div>
                </div>
                <p>{preview.title.overview || "No synopsis available."}</p>
                <div className="previewActions">
                  <Button
                    fill
                    onClick={() => {
                      dismissPreview();
                      open(preview.title, preview.source);
                    }}
                  >
                    View details <ArrowRight size={17} />
                  </Button>
                  <button
                    aria-pressed={has(preview.title)}
                    aria-label="Toggle watchlist"
                    onClick={() => toggle(preview.title)}
                  >
                    {has(preview.title) ? <Check /> : <Bookmark />}
                  </button>
                </div>
                <button
                  className="previewClose"
                  aria-label="Close preview"
                  onClick={dismissPreview}
                >
                  ×
                </button>
              </div>
            </dialog>
          )}
          {update && <UpdateSheet update={update} dismiss={dismiss} />}
        </div>
      </Page>
    </App>
  );
}
createRoot(document.getElementById("app")!).render(<Cinema />);
