export const base = "https://andoweb-media.sibitv-tmdb-gateway.workers.dev";
export type Title = {
  id: number;
  media_type: "movie" | "tv";
  title?: string;
  name?: string;
  poster_path: string;
  backdrop_path: string;
  overview: string;
  release_date?: string;
  first_air_date?: string;
  vote_average: number;
  genre_ids: number[];
};
export const key = (t: Title) => t.media_type + t.id;
export const name = (t: Title) => t.title || t.name;
export const year = (t: Title) =>
  (t.release_date || t.first_air_date)?.slice(0, 4);
export const image = (t: Title, wide = false) =>
  base +
  "/tm-img/" +
  (wide && t.backdrop_path ? "w500" + t.backdrop_path : "w500" + t.poster_path);
export async function titles(path: string, signal: AbortSignal) {
  const r = await fetch(
    base + "/tm/" + path + (path.includes("?") ? "&" : "?") + "language=en-US",
    { signal, cache: "no-store" },
  );
  if (!r.ok) throw Error("Unavailable");
  const data = await r.json();
  return (data.results as Title[])
    .filter(
      (t) =>
        t.poster_path &&
        !("media_type" in t && (t.media_type as string) === "person"),
    )
    .map((t) => ({
      ...t,
      media_type: t.media_type ?? (t.title ? "movie" : "tv"),
    }));
}
export const genres: Record<number, string> = {
  28: "Action",
  12: "Adventure",
  16: "Animation",
  35: "Comedy",
  80: "Crime",
  99: "Documentary",
  18: "Drama",
  10751: "Family",
  14: "Fantasy",
  36: "History",
  27: "Horror",
  10402: "Music",
  9648: "Mystery",
  10749: "Romance",
  878: "Sci-Fi",
  53: "Thriller",
  10752: "War",
  37: "Western",
  10759: "Action",
  10765: "Sci-Fi",
  10764: "Reality",
  10762: "Kids",
  10768: "War",
};
