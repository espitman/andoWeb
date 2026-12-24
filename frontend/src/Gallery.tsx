import { useState } from "react";
import { f7, Button, Segmented } from "framework7-react";
import { base, Title } from "./api";
import { Expand } from "lucide-react";

let viewer: ReturnType<typeof f7.photoBrowser.create> | undefined;

export function closeGallery() {
  if (!viewer) return false;
  if (viewer.opened && !viewer.el?.classList.contains("modal-out"))
    viewer.close();
  return true;
}

// Android blocks the data-URL font used by Framework7's default icons.
function installCloseIcon(root: HTMLElement) {
  const control = root.querySelector(".popup-close");
  if (!control) return;
  control.setAttribute("aria-label", "Close gallery");
  control.innerHTML = `<svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6L18 18M18 6L6 18"/></svg>`;
}

function showPhotos(paths: string[], index: number) {
  if (viewer) return;
  viewer = f7.photoBrowser.create({
    photos: paths.map((path) => base + "/tm-img/w780" + path),
    theme: "dark",
    type: "standalone",
    toolbar: false,
    swipeToClose: true,
    virtualSlides: true,
  });
  viewer.on("open", (instance) => {
    instance.el.classList.add("dark");
    installCloseIcon(instance.el);
  });
  viewer.on("close", () => {
    viewer = undefined;
    if (history.state?.album) history.back();
  });
  viewer.on("closed", (instance) => {
    setTimeout(() => instance.destroy(), 0);
  });
  history.pushState({ ...history.state, album: true }, "");
  viewer.open(index);
}

function pictures(primary: string, extras: string[] = []) {
  return [
    ...new Set([primary, ...extras].filter((p) => /^\/[\w-]+\.jpg$/.test(p))),
  ];
}

export function Gallery({
  title,
  posters,
  backdrops,
}: {
  title: Title;
  posters?: string[];
  backdrops?: string[];
}) {
  const groups = [
    { label: "Posters", paths: pictures(title.poster_path, posters) },
    { label: "Backdrops", paths: pictures(title.backdrop_path, backdrops) },
  ].filter((g) => g.paths.length);
  const [selected, choose] = useState(0);
  const group = groups[selected] ?? groups[0];
  if (!group) return null;
  return (
    <section className="gallery" aria-label="Image gallery">
      <h2>Gallery</h2>
      <Segmented round>
        {groups.map(({ label, paths }, i) => (
          <Button
            key={label}
            active={i === selected}
            aria-pressed={i === selected}
            onClick={() => choose(i)}
          >
            {label} <span>{paths.length}</span>
          </Button>
        ))}
      </Segmented>
      <div
        key={group.label}
        className={"strip photos " + group.label.toLowerCase()}
      >
        {group.paths.map((path, i) => (
          <button
            key={path}
            aria-label={"Open " + group.label + " " + (i + 1)}
            onClick={() => showPhotos(group.paths, i)}
          >
            <img
              loading="lazy"
              decoding="async"
              alt=""
              src={
                base +
                "/tm-img/" +
                (group.label === "Posters" ? "w185" : "w500") +
                path
              }
            />
            <Expand size={16} />
          </button>
        ))}
      </div>
    </section>
  );
}
