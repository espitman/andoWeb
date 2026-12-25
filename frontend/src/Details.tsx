import { MovieSummary } from "./MovieSummary";
import { Gallery } from "./Gallery";
import { useEffect, useState, Fragment, ReactNode } from "react";
import { base, Title, genres } from "./api";
import { UserRound } from "lucide-react";

export type Actor = {
  id: number;
  name: string;
  character: string;
  profile_path: string | null;
  media_type: "person";
};
type Info = {
  posters?: string[];
  backdrops?: string[];
  tagline: string;
  overview: string;
  genres: string[];
  status: string;
  runtime?: number;
  seasons?: number;
  episodes?: number;
  lastAir?: string;
  networks: string[];
  studios: string[];
  countries: string[];
  languages: string[];
  budget?: number;
  revenue?: number;
  votes: number;
  director: string[];
  creators: string[];
  writers: string[];
  music: string[];
  cast: Omit<Actor, "media_type">[];
  related: Title[];
};
const money = (n?: number) =>
  n
    ? new Intl.NumberFormat("en-US", {
        style: "currency",
        currency: "USD",
        maximumFractionDigits: 0,
      }).format(n)
    : null;
const date = (v?: string) =>
  v
    ? new Date(v + "T00:00:00").toLocaleDateString("en-US", {
        dateStyle: "long",
      })
    : null;
export function Details({
  children,
  t,
  onActor,
  related,
}: {
  children: ReactNode;
  t: Title;
  onActor: (actor: Actor, el: HTMLElement) => void;
  related: (items: Title[]) => ReactNode;
}) {
  const [info, setInfo] = useState<Info>();
  const [error, setError] = useState(false);
  const [retry, again] = useState(0);
  const tv = t.media_type === "tv";
  useEffect(() => {
    const c = new AbortController();
    let live = true;
    setError(false);
    const timer = setTimeout(() => c.abort(), 15000);
    fetch(
      base +
        "/tm/" +
        t.media_type +
        "/" +
        t.id +
        "?language=en-US&details=1&cast=2&gallery=1",
      { signal: c.signal },
    )
      .then((r) => {
        if (!r.ok) throw Error();
        return r.json();
      })
      .then((d) => {
        if (!Array.isArray(d.cast)) throw Error();
        if (live) setInfo(d);
      })
      .catch(() => {
        if (live) setError(true);
      })
      .finally(() => clearTimeout(timer));
    return () => {
      live = false;
      clearTimeout(timer);
      c.abort();
    };
  }, [t.id, t.media_type, retry]);
  const facts = [
    [
      tv ? "First aired" : "Release date",
      date(t.release_date || t.first_air_date),
    ],
    [
      "Genres",
      (info?.genres || t.genre_ids?.map((id) => genres[id]))
        ?.filter(Boolean)
        .join(", "),
    ],
    ["Status", info?.status],
    ["Last aired", date(info?.lastAir)],
    ["Languages", info?.languages.join(", ")],
    ["Countries", info?.countries.join(", ")],
    ["Networks", info?.networks.join(", ")],
    ["Production", info?.studios.join(", ")],
    ["Budget", money(info?.budget)],
    ["Box office", money(info?.revenue)],
  ];
  const crew = [
    ["Directed by", info?.director],
    ["Created by", info?.creators],
    ["Written by", info?.writers],
    ["Music by", info?.music],
  ] as const;
  return (
    <>
      <div className="choices">
        {children}
        {!tv && (
          <MovieSummary movie={t} overview={info?.overview || t.overview} />
        )}
      </div>
      {info && (
        <div className="stats">
          {info.runtime ? (
            <span>
              <b>
                {Math.floor(info.runtime / 60)}h {info.runtime % 60}m
              </b>
              Runtime
            </span>
          ) : null}
          {info.seasons ? (
            <span>
              <b>{info.seasons}</b>Seasons
            </span>
          ) : null}
          {info.episodes ? (
            <span>
              <b>{info.episodes}</b>Episodes
            </span>
          ) : null}
          <span>
            <b>{info.votes.toLocaleString("en-US")}</b>TMDB votes
          </span>
        </div>
      )}
      {info?.tagline && <blockquote>{info.tagline}</blockquote>}
      <h2>Overview</h2>
      <p>{info?.overview || t.overview || "No synopsis available."}</p>
      {!info &&
        (error ? (
          <div className="empty">
            Some details are unavailable.{" "}
            <button onClick={() => again(retry + 1)}>Try again</button>
          </div>
        ) : (
          <div
            className="shimmer detailsLoading"
            aria-label="Loading details"
          />
        ))}
      {info && (
        <Gallery title={t} posters={info.posters} backdrops={info.backdrops} />
      )}
      {crew.some(([, names]) => names?.length) && (
        <div className="crew">
          {crew.map(([label, names]) =>
            names?.length ? (
              <div key={label}>
                <small>{label}</small>
                <b>{names.join(", ")}</b>
              </div>
            ) : null,
          )}
        </div>
      )}
      {!!info?.cast.length && (
        <>
          <h2>Cast</h2>
          <div className="cast">
            {info.cast.map((person, i) => (
              <button
                key={i}
                disabled={!person.id}
                onClick={(e) =>
                  onActor({ ...person, media_type: "person" }, e.currentTarget)
                }
              >
                <div className="portrait">
                  <UserRound />
                  {person.profile_path && (
                    <img
                      loading="lazy"
                      alt=""
                      src={base + "/tm-img/w185" + person.profile_path}
                      onError={(e) => (e.currentTarget.hidden = true)}
                    />
                  )}
                </div>
                <b>{person.name}</b>
                <small>{person.character}</small>
              </button>
            ))}
          </div>
        </>
      )}
      <h2>{tv ? "Series" : "Movie"} details</h2>
      <dl>
        {facts.map(([label, value]) =>
          value ? (
            <Fragment key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </Fragment>
          ) : null,
        )}
      </dl>
      {!!info?.related.length &&
        related(
          info.related.map((item) => ({
            ...item,
            media_type: item.media_type || t.media_type,
          })),
        )}
    </>
  );
}

type Bio = {
  biography: string;
  birthday: string | null;
  deathday: string | null;
  place: string | null;
  department: string;
  credits: Title[];
};
export function Profile({
  actor,
  renderTitles,
}: {
  actor: Actor;
  renderTitles: (items: Title[]) => ReactNode;
}) {
  const [data, set] = useState<Bio>();
  const [error, fail] = useState(false);
  const [retry, again] = useState(0);
  const [expanded, expand] = useState(false);
  useEffect(() => {
    let live = true;
    const c = new AbortController();
    const timer = setTimeout(() => c.abort(), 15000);
    fail(false);
    fetch(base + "/tm/person/" + actor.id + "?language=en-US", {
      signal: c.signal,
    })
      .then((r) => {
        if (!r.ok) throw Error();
        return r.json();
      })
      .then((d) => {
        if (!Array.isArray(d.credits)) throw Error();
        if (live) set(d);
      })
      .catch(() => {
        if (live) fail(true);
      })
      .finally(() => clearTimeout(timer));
    return () => {
      live = false;
      clearTimeout(timer);
      c.abort();
    };
  }, [actor.id, retry]);
  return (
    <div className="detailContent">
      <div className="identity">
        <div className="posterSlot" aria-hidden="true" />
        <div>
          <div className="kind">
            {data?.department?.toUpperCase() || "CAST"}
          </div>
          <h1>{actor.name}</h1>
          {actor.character && <span>as {actor.character}</span>}
        </div>
      </div>
      {error ? (
        <div className="empty">
          Couldn’t load profile.{" "}
          <button onClick={() => again((n) => n + 1)}>Try again</button>
        </div>
      ) : !data ? (
        <div className="shimmer detailsLoading" aria-label="Loading profile" />
      ) : (
        <>
          {(data.birthday || data.place || data.deathday) && (
            <dl>
              {data.birthday && (
                <>
                  <dt>Born</dt>
                  <dd>{date(data.birthday)}</dd>
                </>
              )}
              {data.place && (
                <>
                  <dt>Birthplace</dt>
                  <dd>{data.place}</dd>
                </>
              )}
              {data.deathday && (
                <>
                  <dt>Died</dt>
                  <dd>{date(data.deathday)}</dd>
                </>
              )}
            </dl>
          )}
          <h2>Biography</h2>
          <p
            className={
              expanded || data.biography?.length <= 200 ? "" : "shortBio"
            }
          >
            {data.biography || "No biography available."}
          </p>
          {data.biography?.length > 200 && (
            <button
              className="readBio"
              aria-expanded={expanded}
              onClick={() => expand(!expanded)}
            >
              {expanded ? "Show less" : "Read more"}
            </button>
          )}
          {data.credits.length > 0 && (
            <>
              <h2>Known for</h2>
              {renderTitles(data.credits)}
            </>
          )}
        </>
      )}
    </div>
  );
}
