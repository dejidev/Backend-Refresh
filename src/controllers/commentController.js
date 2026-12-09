// Comment endpoints. The rules live in commentService; a CommentError it throws
// (404, 403, 400) goes to the error handler, which sends its status and message.
import { findOrCreateMovie } from '../services/movieService.js';
import {
  createComment,
  deleteComment,
  getComment,
  listMovieComments,
  listReplies,
  setLike,
  updateComment,
} from '../services/commentService.js';

const movieNotFound = (res) => res.status(404).json({ message: 'Movie not found' });

// GET /movies/:id/comments?sort=newest|top&page=&limit=   (public; likedByMe when logged in)
const getMovieComments = async (req, res) => {
  const movie = await findOrCreateMovie(req.params.id);
  if (!movie) return movieNotFound(res);

  const { sort, page, limit } = req.validatedQuery;
  res.json(await listMovieComments(movie.id, { sort, page, limit, viewerId: req.user?.id }));
};

// POST /movies/:id/comments   (verified)   body: { text, isSpoiler?, parentId? }
const postComment = async (req, res) => {
  const movie = await findOrCreateMovie(req.params.id);
  if (!movie) return movieNotFound(res);

  const comment = await createComment({ userId: req.user.id, movieId: movie.id, ...req.body });
  res.status(201).json({ comment });
};

// GET /comments/:id   (public) - one comment, e.g. for a shared link
const getOneComment = async (req, res) => {
  res.json({ comment: await getComment(req.params.id, req.user?.id) });
};

// GET /comments/:id/replies?page=&limit=   (public)
const getReplies = async (req, res) => {
  const { page, limit } = req.validatedQuery;
  res.json(await listReplies(req.params.id, { page, limit, viewerId: req.user?.id }));
};

// PATCH /comments/:id   (verified, author only)   body: { text?, isSpoiler? }
const editComment = async (req, res) => {
  res.json({ comment: await updateComment(req.params.id, req.user, req.body) });
};

// DELETE /comments/:id   (author or admin)
const removeComment = async (req, res) => {
  await deleteComment(req.params.id, req.user);
  res.json({ message: 'Comment deleted' });
};

// POST /comments/:id/like  and  DELETE /comments/:id/like   (verified)
const likeComment = async (req, res) => res.json(await setLike(req.params.id, req.user.id, true));
const unlikeComment = async (req, res) => res.json(await setLike(req.params.id, req.user.id, false));

export {
  getMovieComments,
  postComment,
  getOneComment,
  getReplies,
  editComment,
  removeComment,
  likeComment,
  unlikeComment,
};
