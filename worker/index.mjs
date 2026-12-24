import decode, { init as di } from "@jsquash/jpeg/decode.js";
import encode, { init as ei } from "@jsquash/jpeg/encode.js";
import dm from "@jsquash/jpeg/codec/dec/mozjpeg_dec.wasm";
import em from "@jsquash/jpeg/codec/enc/mozjpeg_enc.wasm";
di(dm);
ei(em);
export default {
  async fetch(request, env) {
    const { pathname: p, searchParams: q } = new URL(request.url);
    const fail = (status, message) => Response.json({ message }, { status });
    if (request.method !== "GET") return fail(405, "GET only");
    const person = /^\/tm\/person\/[1-9]\d{0,8}$/.test(p);
    const details =
      /^\/tm\/(movie|tv)\/\d{1,9}$/.test(p) && q.get("details") === "1";
    const gallery = details && q.get("gallery") === "1";
    let url,
      headers = {},
      img = false;
    if (/^\/tv\/shows\/\d{1,9}(\/episodes)?$/.test(p))
      url = "https://api.tvmaze.com" + p.slice(3);
    else if (
      p === "/tv/search" &&
      q.get("q")?.trim() &&
      q.get("q").length <= 100
    )
      url =
        "https://api.tvmaze.com/search/shows?" +
        new URLSearchParams({ q: q.get("q") });
    else if (
      /^\/tv-img\/uploads\/images\/(original|medium_portrait|medium_landscape)\/\d+\/\d+\.(jpg|png|webp)$/.test(
        p,
      )
    ) {
      img = true;
      url = "https://static.tvmaze.com" + p.slice(7);
    } else if (
      /^\/tm-img\/(w185|w342|w500|w780)\/[a-zA-Z0-9_-]+\.jpg$/.test(p)
    ) {
      img = true;
      url = "https://image.tmdb.org/t/p" + p.slice(7);
    } else if (
      /^\/tm\/(movie|tv)\/(popular|top_rated|\d{1,9})$/.test(p) ||
      person ||
      p === "/tm/search/multi"
    ) {
      if (!env.TMDB_TOKEN) return fail(503, "TMDB token required");
      headers.Authorization = "Bearer " + env.TMDB_TOKEN;
      const params = new URLSearchParams({
        language: q.get("language") === "en-US" ? "en-US" : "fa-IR",
      });
      if (person) params.set("append_to_response", "combined_credits");
      if (details) params.set("append_to_response", "credits,recommendations");
      if (gallery) {
        params.set("append_to_response", "credits,recommendations,images");
        params.set("include_image_language", "en,null");
      }
      if (p === "/tm/search/multi") {
        const query = q.get("query")?.trim();
        if (!query || query.length > 100) return fail(400, "Invalid search");
        params.set("query", query);
      }
      url = "https://api.themoviedb.org/3" + p.slice(3) + "?" + params;
    } else return fail(404, "Unknown route");
    try {
      const r = await fetch(url, { headers, redirect: "manual" });
      if (!r.ok)
        return fail(r.status >= 400 ? r.status : 502, "Upstream error");
      const type = r.headers.get("content-type") || "";
      if (
        !(img ? /^image\/(jpeg|png|webp)\b/ : /^application\/json\b/).test(type)
      )
        return fail(502, "Unexpected format");
      if (img && p.startsWith("/tm-img/")) {
        let data = await r.arrayBuffer();
        if (
          p.startsWith("/tm-img/w500/") &&
          data.byteLength > 57000 &&
          q.get("original") !== "1"
        ) {
          try {
            const pixels = await decode(data);
            for (const quality of [66, 45, 28]) {
              const bytes = await encode(pixels, {
                quality,
                progressive: false,
                trellis_loops: 1,
                quant_table: 0,
                optimize_coding: false,
              });
              if (bytes.byteLength < data.byteLength) data = bytes;
              if (data.byteLength <= 57000) break;
            }
          } catch (e) {
            console.error(String(e).slice(0, 120));
          }
        }
        const size = data.byteLength;
        const h = {
          "Content-Type": type,
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Expose-Headers": "Content-Range, Accept-Ranges",
          "Accept-Ranges": "bytes",
          "Cache-Control": "public, max-age=86400",
          "X-Content-Type-Options": "nosniff",
        };
        const range = request.headers
          .get("Range")
          ?.match(/^bytes=(\d*)-(\d*)$/);
        if (
          range &&
          (range[1] || range[2]) &&
          !request.headers.has("If-Range")
        ) {
          const start = range[1]
            ? Number(range[1])
            : Math.max(0, size - Number(range[2]));
          const end =
            range[1] && range[2]
              ? Math.min(size - 1, Number(range[2]))
              : size - 1;
          if (start > end)
            return new Response(null, {
              status: 416,
              headers: { ...h, "Content-Range": "bytes */" + size },
            });
          return new Response(data.slice(start, end + 1), {
            status: 206,
            headers: {
              ...h,
              "Content-Range": "bytes " + start + "-" + end + "/" + size,
            },
          });
        }
        if (size < 60000) return new Response(data, { headers: h });
        let offset = 0;
        return new Response(
          new ReadableStream({
            async pull(controller) {
              if (offset)
                await new Promise((resolve) => setTimeout(resolve, 150));
              const end = Math.min(offset + 16384, size);
              controller.enqueue(new Uint8Array(data, offset, end - offset));
              offset = end;
              if (offset === size) controller.close();
            },
          }),
          { headers: h },
        );
      }
      if (person) {
        const d = await r.json();
        const seen = new Set();
        const credits = (d.combined_credits?.cast || [])
          .filter((t) => {
            const key = t.media_type + t.id;
            if (
              !t.poster_path ||
              t.adult ||
              seen.has(key) ||
              !["movie", "tv"].includes(t.media_type)
            )
              return false;
            seen.add(key);
            return true;
          })
          .sort((a, b) => b.vote_count - a.vote_count)
          .slice(0, 20);
        return Response.json(
          {
            name: d.name,
            biography: d.biography,
            birthday: d.birthday,
            deathday: d.deathday,
            place: d.place_of_birth,
            department: d.known_for_department,
            credits,
          },
          {
            headers: {
              "Access-Control-Allow-Origin": "*",
              "Cache-Control": "public,max-age=1800",
            },
          },
        );
      }
      if (details) {
        const d = await r.json();
        const names = (list = []) =>
          list.map((x) => x.english_name || x.name).filter(Boolean);
        const crew = d.credits?.crew || [];
        const jobs = (job) =>
          [...new Set(names(crew.filter((x) => job.includes(x.job))))].slice(
            0,
            6,
          );
        const paths = (images = []) => [
          ...new Set(
            images
              .map((image) => image.file_path)
              .filter((path) => /^\/[a-zA-Z0-9_-]+\.jpg$/.test(path)),
          ),
        ];
        const related = (d.recommendations?.results || [])
          .filter((x) => x.poster_path && !x.adult)
          .slice(0, 8);
        return Response.json(
          {
            ...(gallery && {
              posters: paths(d.images?.posters),
              backdrops: paths(d.images?.backdrops),
            }),
            tagline: d.tagline,
            overview: d.overview,
            genres: names(d.genres),
            status: d.status,
            runtime: d.runtime,
            seasons: d.number_of_seasons,
            episodes: d.number_of_episodes,
            lastAir: d.last_air_date,
            networks: names(d.networks),
            studios: names(d.production_companies).slice(0, 6),
            countries: names(d.production_countries),
            languages: names(d.spoken_languages),
            budget: d.budget,
            revenue: d.revenue,
            votes: d.vote_count,
            director: jobs(["Director"]),
            creators: names(d.created_by),
            writers: jobs(["Screenplay", "Writer"]),
            music: jobs(["Original Music Composer"]),
            cast: (d.credits?.cast || [])
              .slice(0, 12)
              .map(({ id, name, character, profile_path }) => ({
                id,
                name,
                character,
                profile_path,
              })),
            related,
          },
          {
            headers: {
              "Access-Control-Allow-Origin": "*",
              "Cache-Control": "public,max-age=1800",
            },
          },
        );
      }
      return new Response(r.body, {
        headers: {
          "Content-Type": type,
          "Access-Control-Allow-Origin": "*",
          "X-Content-Type-Options": "nosniff",
        },
      });
    } catch {
      return fail(502, "Upstream unavailable");
    }
  },
};
