// Comments, replies and likes. All the rules about who can do what live here.
import { prisma } from '../config/db.js';

// Thrown for rule violations; the controller turns it into a response with this status
class CommentError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// Loaded with every comment: the author's public info, and like / reply counts.
// _count asks the database to count related rows without loading them.
const commentInclude = {
  user: { select: { id: true, name: true } },
  _count: { select: { likes: true, replies: true } },
};

// Shape sent to the client (see SCOPE.md, "Comment").
// A deleted comment that is kept for its replies shows no text and no author.
const toPublicComment = (comment, likedIds = new Set()) => {
  const deleted = comment.deletedAt !== null;
  return {
    id: comment.id,
    movieId: comment.movieId,
    parentId: comment.parentId,
    text: deleted ? null : comment.text,
    isSpoiler: deleted ? false : comment.isSpoiler,
    deleted,
    author: deleted ? null : comment.user,
    likes: comment._count.likes,
    likedByMe: likedIds.has(comment.id),
    replyCount: comment._count.replies,
    edited: comment.editedAt !== null,
    createdAt: comment.createdAt,
    updatedAt: comment.updatedAt,
  };
};

// Which of these comments has the viewer liked? One query for the whole page, not one per comment.
const likedByViewer = async (viewerId, commentIds) => {
  if (!viewerId || commentIds.length === 0) return new Set();
  const likes = await prisma.commentLike.findMany({
    where: { userId: viewerId, commentId: { in: commentIds } },
    select: { commentId: true },
  });
  return new Set(likes.map((like) => like.commentId));
};

// A page of comments matching `where`, ready to send
const listComments = async ({ where, orderBy, page, limit, viewerId }) => {
  const [comments, total] = await Promise.all([
    prisma.comment.findMany({ where, include: commentInclude, orderBy, skip: (page - 1) * limit, take: limit }),
    prisma.comment.count({ where }),
  ]);
  const likedIds = await likedByViewer(viewerId, comments.map((comment) => comment.id));

  return {
    comments: comments.map((comment) => toPublicComment(comment, likedIds)),
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
  };
};

const SORTS = {
  newest: [{ createdAt: 'desc' }],
  // Most liked first; ties go to the newer comment
  top: [{ likes: { _count: 'desc' } }, { createdAt: 'desc' }],
};

// A movie's top-level comments. Replies are loaded separately (listReplies), so a page
// with a 500-reply thread stays small.
const listMovieComments = (movieId, { sort, page, limit, viewerId }) =>
  listComments({ where: { movieId, parentId: null }, orderBy: SORTS[sort], page, limit, viewerId });

// A comment's replies, oldest first so the conversation reads top to bottom
const listReplies = async (commentId, { page, limit, viewerId }) => {
  const parent = await prisma.comment.findUnique({ where: { id: commentId }, select: { id: true } });
  if (!parent) throw new CommentError(404, 'Comment not found');

  return listComments({ where: { parentId: commentId }, orderBy: [{ createdAt: 'asc' }], page, limit, viewerId });
};

const getComment = async (commentId, viewerId) => {
  const comment = await prisma.comment.findUnique({ where: { id: commentId }, include: commentInclude });
  if (!comment) throw new CommentError(404, 'Comment not found');
  return toPublicComment(comment, await likedByViewer(viewerId, [comment.id]));
};

// Finds a comment that can still be acted on (exists and isn't deleted)
const findLiveComment = async (commentId) => {
  const comment = await prisma.comment.findUnique({ where: { id: commentId } });
  if (!comment || comment.deletedAt) throw new CommentError(404, 'Comment not found');
  return comment;
};

// New comment, or a reply when parentId is given.
// Replying to a reply puts yours in the same thread (replies are one level deep).
const createComment = async ({ userId, movieId, text, isSpoiler, parentId }) => {
  let threadId = null;

  if (parentId) {
    const parent = await prisma.comment.findUnique({ where: { id: parentId } });
    if (!parent || parent.movieId !== movieId) {
      throw new CommentError(404, 'The comment you are replying to was not found on this movie');
    }

    threadId = parent.parentId ?? parent.id; // the top-level comment of the thread
    const thread = threadId === parent.id ? parent : await prisma.comment.findUnique({ where: { id: threadId } });
    if (thread.deletedAt || parent.deletedAt) {
      throw new CommentError(400, 'You cannot reply to a deleted comment');
    }
  }

  const comment = await prisma.comment.create({
    data: { userId, movieId, text, isSpoiler, parentId: threadId },
    include: commentInclude,
  });
  return toPublicComment(comment);
};

// Authors can change their own text and spoiler flag
const updateComment = async (commentId, user, changes) => {
  const comment = await findLiveComment(commentId);
  if (comment.userId !== user.id) {
    throw new CommentError(403, 'You can only edit your own comments');
  }

  const data = { ...changes };
  // Only a real text change counts as "edited" (fixing the spoiler flag doesn't)
  if (changes.text !== undefined && changes.text !== comment.text) data.editedAt = new Date();

  const updated = await prisma.comment.update({ where: { id: commentId }, data, include: commentInclude });
  return toPublicComment(updated, await likedByViewer(user.id, [commentId]));
};

// Authors can delete their own comments; admins can delete anyone's (moderation).
// A comment with replies is kept as "[deleted]" so the replies still make sense;
// otherwise it's removed completely.
const deleteComment = async (commentId, user) => {
  const comment = await prisma.comment.findUnique({
    where: { id: commentId },
    include: { _count: { select: { replies: true } } },
  });
  if (!comment || comment.deletedAt) throw new CommentError(404, 'Comment not found');

  const isAuthor = comment.userId === user.id;
  if (!isAuthor && user.role !== 'ADMIN') {
    throw new CommentError(403, 'You can only delete your own comments');
  }

  if (comment._count.replies > 0) {
    await prisma.comment.update({
      where: { id: commentId },
      data: { deletedAt: new Date(), text: '', isSpoiler: false }, // the text is really gone
    });
    await prisma.commentLike.deleteMany({ where: { commentId } });
  } else {
    await prisma.comment.delete({ where: { id: commentId } }); // its likes go too (cascade)

    // That was the last reply under a "[deleted]" comment: nothing left to keep it for
    if (comment.parentId) {
      const parent = await prisma.comment.findUnique({
        where: { id: comment.parentId },
        include: { _count: { select: { replies: true } } },
      });
      if (parent?.deletedAt && parent._count.replies === 0) {
        await prisma.comment.deleteMany({ where: { id: parent.id } }); // deleteMany: no error if already gone
      }
    }
  }

  if (!isAuthor) {
    console.info(`Moderation: admin ${user.id} deleted comment ${commentId} by user ${comment.userId}`);
  }
};

// Like / unlike. Both are safe to repeat: liking twice still means "liked".
const setLike = async (commentId, userId, liked) => {
  await findLiveComment(commentId);

  if (liked) {
    await prisma.commentLike.upsert({
      where: { userId_commentId: { userId, commentId } },
      create: { userId, commentId },
      update: {},
    });
  } else {
    await prisma.commentLike.deleteMany({ where: { userId, commentId } });
  }

  const likes = await prisma.commentLike.count({ where: { commentId } });
  return { likes, likedByMe: liked };
};

export {
  CommentError,
  listMovieComments,
  listReplies,
  getComment,
  createComment,
  updateComment,
  deleteComment,
  setLike,
};
