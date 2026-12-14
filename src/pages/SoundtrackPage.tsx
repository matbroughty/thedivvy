import { Link } from "react-router-dom";
import Seo from "../components/Seo";
import { getAllEpisodes } from "../lib/episodes";
import { episodeCode } from "../lib/episodeLabel";
import type { Episode, Soundtrack } from "../types";

/**
 * Paste the Spotify playlist share link here once you've created the
 * playlist in your account. Leave as "" to hide the embedded player.
 * The share URL looks like:
 *   https://open.spotify.com/playlist/{id}
 * The embed automatically substitutes /embed/playlist/.
 */
const SPOTIFY_PLAYLIST_URL =
  "https://open.spotify.com/playlist/1Qznr0SmiyK3FsY0Kg9NEd";

interface Entry {
  episode: Episode;
  soundtrack: Soundtrack;
}

function embedUrl(shareUrl: string): string | null {
  const m = shareUrl.match(/open\.spotify\.com\/playlist\/([A-Za-z0-9]+)/);
  return m ? `https://open.spotify.com/embed/playlist/${m[1]}` : null;
}

export default function SoundtrackPage() {
  const entries: Entry[] = getAllEpisodes()
    .filter((ep): ep is Episode & { frontmatter: { soundtrack: Soundtrack } } =>
      Boolean(ep.frontmatter.soundtrack),
    )
    .map((ep) => ({ episode: ep, soundtrack: ep.frontmatter.soundtrack! }));

  const bySeries = new Map<number, Entry[]>();
  for (const e of entries) {
    const s = e.episode.frontmatter.series;
    if (!bySeries.has(s)) bySeries.set(s, []);
    bySeries.get(s)!.push(e);
  }
  const seriesNumbers = [...bySeries.keys()].sort((a, b) => a - b);

  const embed = SPOTIFY_PLAYLIST_URL ? embedUrl(SPOTIFY_PLAYLIST_URL) : null;

  return (
    <article className="article">
      <Seo
        title="The Divvy soundtrack — one song per Lovejoy episode"
        description="Songs heard in Lovejoy and stand-in picks, one per episode reviewed on The Divvy."
      />
      <header className="article__head">
        <h1 className="article__title">The Divvy soundtrack</h1>
        <p className="article__summary">
          One song for every episode of <em>Lovejoy</em> we've reviewed so far.
          Each entry links back to the review it came from. If a Spotify link
          is set, the track name is clickable.
        </p>
        <p className="article__note">
          Our house rule started with Ian McShane filling the gaps. If an
          episode came up short on music, we borrowed a track from his album{" "}
          <em>From Both Sides Now</em>, with the odd exception for a good joke.
          Then came <em>Angel Trousers</em>, which was so ridiculous that we
          widened the rule. From Series Three, a stand-in can be any song that
          takes Mat’s fancy. The playlist still gets one song per episode, and
          stand-ins are marked.
        </p>
      </header>

      {embed && (
        <div className="soundtrack-embed">
          <iframe
            src={embed}
            width="100%"
            height="360"
            frameBorder="0"
            allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
            loading="lazy"
            title="The Divvy soundtrack playlist"
          />
        </div>
      )}

      <div className="article__body">
        {entries.length === 0 ? (
          <p className="empty-note">
            No tracks yet — as episode reviews go live, songs picked out of
            each one will land here.
          </p>
        ) : (
          seriesNumbers.map((s) => (
            <section key={s} className="soundtrack-series">
              <h2>Series {s}</h2>
              <ol className="soundtrack-list">
                {bySeries.get(s)!.map(({ episode, soundtrack }) => {
                  const { title, artist, spotifyUrl } = soundtrack;
                  const label = spotifyUrl ? (
                    <a
                      href={spotifyUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="soundtrack__title-link"
                    >
                      {title}
                    </a>
                  ) : (
                    <span>{title}</span>
                  );
                  return (
                    <li key={episode.frontmatter.slug}>
                      <div className="soundtrack-list__track">
                        {label} <span className="soundtrack__artist">– {artist}</span>
                        {soundtrack.substitute && (
                          <span className="soundtrack__standin"> stand-in</span>
                        )}
                      </div>
                      <div className="soundtrack-list__episode">
                        <Link to={`/episodes/${episode.frontmatter.slug}`}>
                          {episodeCode(episode.frontmatter, { pad: true })}
                          {" · "}
                          {episode.frontmatter.title}
                        </Link>
                      </div>
                    </li>
                  );
                })}
              </ol>
            </section>
          ))
        )}
      </div>
    </article>
  );
}
