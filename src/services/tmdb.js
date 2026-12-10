// All TMDB calls go through this file, so the rest of the app never deals with
// TMDB's URLs, auth header or snake_case field names.
// Docs: https://developer.themoviedb.org/reference/intro/getting-started

const TMDB_BASE_URL = 'https://api.themoviedb.org/3';
const TIMEOUT_MS = 10_000;
const MAX_RETRIES = 2; // extra tries when TMDB says "too many requests"

// Error with an HTTP status, so callers can tell "movie doesn't exist" (404) from "TMDB is down"
class TmdbError extends Error {
  constructor(message, status) {
    super(message);
    this.name = 'TmdbError';
    this.status = status;
  }
}

// Calls any TMDB endpoint and returns the parsed JSON.
//   tmdbRequest('/movie/27205')
//   tmdbRequest('/movie/popular', { page: 2 })
const tmdbRequest = async (path, params = {}, attempt = 0) => {
  const token = process.env.TMDB_READ_TOKEN;
  if (!token) {
    throw new TmdbError('TMDB_READ_TOKEN is not set in .env', 500);
  }

  const url = new URL(TMDB_BASE_URL + path);
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null) url.searchParams.set(key, value);
  }

  let response;
  try {
    response = await fetch(url, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(TIMEOUT_MS), // don't hang forever if TMDB is slow
    });
  } catch (error) {
    throw new TmdbError(`Could not reach TMDB: ${error.message}`, 502);
  }

  // 429 = TMDB's rate limit (about 40 requests a second). Wait as long as TMDB asks
  // (Retry-After, in seconds, capped at 5) and try again, at most twice.
  if (response.status === 429 && attempt < MAX_RETRIES) {
    const waitSeconds = Math.min(Number(response.headers.get('retry-after')) || 1, 5);
    await new Promise((resolve) => setTimeout(resolve, waitSeconds * 1000));
    return tmdbRequest(path, params, attempt + 1);
  }

  // fetch() does NOT throw on 404/500, so check ourselves
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    const message = body.status_message || response.statusText;
    // 404 stays 404 (movie doesn't exist); anything else is TMDB's problem, not the user's
    throw new TmdbError(`TMDB: ${message}`, response.status === 404 ? 404 : 502);
  }

  return response.json();
};

// Gets one movie's full details from TMDB, including its videos (for the trailer)
const fetchTmdbMovie = (tmdbId) => tmdbRequest(`/movie/${tmdbId}`, { append_to_response: 'videos' });

// Gets a page of a TMDB movie list. list = 'popular' | 'top_rated' | 'now_playing' | 'upcoming'
const fetchTmdbMovieList = (list, page = 1) => tmdbRequest(`/movie/${list}`, { page });

// Searches TMDB by title. Returns a page of list results (20 per page)
const searchTmdbMovies = ({ query, year, page = 1 }) =>
  tmdbRequest('/search/movie', { query, primary_release_year: year, page, include_adult: false });

// Browse sort options -> TMDB "discover" settings
const DISCOVER_SORTS = {
  popular: { sort_by: 'popularity.desc' },
  // Without a high minimum vote count, "top rated" fills with obscure or brand-new hyped movies
  rating: { sort_by: 'vote_average.desc', 'vote_count.gte': 1000 },
  // Only movies already released, newest first
  newest: { sort_by: 'primary_release_date.desc', 'vote_count.gte': 20 },
};

// Browses TMDB's whole catalogue with filters. Returns a page of list results
const discoverTmdbMovies = ({ genreId, year, sort = 'popular', page = 1 }) =>
  tmdbRequest('/discover/movie', {
    ...DISCOVER_SORTS[sort],
    with_genres: genreId,
    primary_release_year: year,
    'primary_release_date.lte': new Date().toISOString().slice(0, 10),
    include_adult: false,
    page,
  });

// TMDB's trending movies. window = 'day' | 'week'
const fetchTmdbTrending = (window = 'week', page = 1) => tmdbRequest(`/trending/movie/${window}`, { page });

// Where a movie can be watched, per country (data from JustWatch)
const fetchWatchProviders = (tmdbId) => tmdbRequest(`/movie/${tmdbId}/watch/providers`);

// Cast and crew of a movie
const fetchCredits = (tmdbId) => tmdbRequest(`/movie/${tmdbId}/credits`);

// Picks the best YouTube trailer from a movie's videos (fetched with append_to_response=videos):
// official trailer > any trailer > teaser. Returns the YouTube key, or null.
const pickTrailerKey = (videos) => {
  const youtube = (videos?.results ?? []).filter((video) => video.site === 'YouTube');
  const best =
    youtube.find((video) => video.type === 'Trailer' && video.official) ??
    youtube.find((video) => video.type === 'Trailer') ??
    youtube.find((video) => video.type === 'Teaser');
  return best?.key ?? null;
};

// TMDB list results only give genre_ids ([28, 878]); this maps ids to names.
// The list almost never changes, so we fetch it once and keep it in memory.
let genreMapPromise;
const getGenreMap = () => {
  genreMapPromise ??= tmdbRequest('/genre/movie/list')
    .then(({ genres }) => new Map(genres.map((genre) => [genre.id, genre.name])))
    .catch((error) => {
      genreMapPromise = undefined; // try again next time instead of caching the failure
      throw error;
    });
  return genreMapPromise;
};

// Genre names from either shape TMDB uses
const genreNames = (tmdbMovie, genreMap) => {
  if (tmdbMovie.genres) return tmdbMovie.genres.map((genre) => genre.name); // details: [{ id, name }]
  if (tmdbMovie.genre_ids && genreMap) {
    return tmdbMovie.genre_ids.map((id) => genreMap.get(id)).filter(Boolean); // lists: [28, 878]
  }
  return [];
};

// Converts a TMDB movie into the shape of our Movie model (prisma/schema.prisma).
// Works for both "movie details" and "movie list" results (popular, search, trending).
// Pass genreMap (from getGenreMap) for list results so genres get names.
const toMovieData = (tmdbMovie, genreMap) => ({
  tmdbId: tmdbMovie.id,
  title: tmdbMovie.title,
  overview: tmdbMovie.overview || null,
  posterPath: tmdbMovie.poster_path || null,
  backdropPath: tmdbMovie.backdrop_path || null,
  // TMDB sends "2010-07-15", or "" when unknown
  releaseDate: tmdbMovie.release_date ? new Date(tmdbMovie.release_date) : null,
  // List results don't include runtime; only the details endpoint does
  runtime: tmdbMovie.runtime || null,
  genres: genreNames(tmdbMovie, genreMap),
  tmdbRating: tmdbMovie.vote_average ?? null,
  tmdbVoteCount: tmdbMovie.vote_count ?? null,
});

export {
  TmdbError,
  tmdbRequest,
  fetchTmdbMovie,
  fetchTmdbMovieList,
  searchTmdbMovies,
  discoverTmdbMovies,
  fetchTmdbTrending,
  fetchWatchProviders,
  fetchCredits,
  pickTrailerKey,
  getGenreMap,
  toMovieData,
};
