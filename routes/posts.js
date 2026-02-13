import express from 'express';
const router = express.Router();

import path from 'path';
import fs from 'fs/promises';
import { fileURLToPath } from 'url';
import auth from '../middleware/auth.js';
import postUpload from '../config/multer-upload.js';
import Post from '../models/posts.js';
import User from '../models/users.js';

// UPLOAD A POST OR POSTS
router.post('/', auth, postUpload.array('media', 10), async (req, res) => {
	if (!req.files || req.files.length === 0) {
		return res.status(400).json({ message: 'At least one media file is required' });
	}

	const { caption, tags, location } = req.body;
	const media = req.files.map((file) => {
		return {
			name: file.filename,
			mediaType: file.mimetype.startsWith('image') ? 'image' : 'video',
		};
	});

	const newPost = new Post({
		user: req.user._id,
		caption,
		tags,
		location,
		media,
	});

	await newPost.save();

	res.status(201).json({ message: 'Post uploaded successfully', newPost });
});

// FETCH CURRENT USER'S POSTS
router.get('/my-posts', auth, async (req, res) => {
	const page = parseInt(req.query.page) || 1;
	const limit = parseInt(req.query.limit) || 10;

	const posts = await Post.find()
		.select('-__v')
		.skip((page - 1) * limit)
		.limit(limit)
		.lean();

	const hasNextPage = posts.length === limit ? true : false;

	res.json({
		posts,
		page,
		postsPerPage: limit,
		hasNextPage,
	});
});

// FETCH HOME FEED (CURSOR PAGINATION)
router.get('/following', auth, async (req, res) => {
	const page = parseInt(req.query.page) || 1;
	const limit = parseInt(req.query.limit) || 10;
	const cursor = req.query.cursor;

	const user = await User.findById(req.user._id).select('following');

	let query = { user: { $in: user.following } };
	if (cursor) {
		query.createdAt = { $lt: new Date(cursor) };
	}

	const posts = await Post.find(query)
		.populate('user', '_id username profileName')
		.sort({ createdAt: -1 })
		.skip((page - 1) * limit)
		.lean();

	const nextCursor = posts.length > 0 ? posts[posts.length - 1].createdAt : null;

	const hasNextPage = posts.length === limit ? true : false;

	res.json({ posts, nextCursor, hasNextPage });
});

// DELETE USER'S POST
router.delete('/:postId', auth, async (req, res) => {
	const postId = req.params.postId;
	const userId = req.user._id;

	const post = await Post.findById(postId);
	if (!post) {
		return res.status(404).json({ message: 'Post not found!' });
	}

	if (post.user.toString() !== userId) {
		return res.status(403).json({ message: 'Unauthorized to delete this post' });
	}

	post.media.forEach(async (file) => {
		const __filename = fileURLToPath(import.meta.url);
		const __dirname = path.dirname(__filename);

		const filePath = path.join(__dirname, '../uploads/posts', file.name);

		try {
			await fs.unlink(filePath);
		} catch (error) {
			console.error(`Error in deleting file: ${filePath}`, error);
		}
	});

	await post.deleteOne();

	res.json({ message: 'Post deleted successfully!' });
});

// LIKE/UNLIKE A POST
router.patch('/toggle-like/:postId', auth, async (req, res) => {
	const postId = req.params.postId;
	const userId = req.user._id;

	const post = await Post.findById(postId);
	if (!post) {
		return res.status(404).json({ message: 'Post not found!' });
	}

	const alreadyLiked = post.likes.includes(userId);

	const updatedPost = await Post.findByIdAndUpdate(
		postId,
		alreadyLiked ? { $pull: { likes: userId } } : { $addToSet: { likes: userId } },
		{ new: true },
	);

	res.json({
		message: alreadyLiked ? 'Post unliked' : 'Post liked',
		likes: updatedPost.likes.length,
	});
});

// ADD COMMENT TO A POST
router.post('/:postId/comments', auth, async (req, res) => {
	const postId = req.params.postId;
	const userId = req.user._id;
	const text = req.body.text;

	if (!text) {
		return res.status(400).json({ message: 'Comment text is required!' });
	}

	const newComment = {
		user: userId,
		text,
	};

	const post = await Post.findByIdAndUpdate(
		postId,
		{ $push: { comments: newComment } },
		{ new: true },
	);

	res.status(201).json({
		message: 'Comment added successfully',
		comment: post.comments[post.comments.length - 1],
	});
});

// ADD REPLY TO A COMMENT
router.post('/:postId/comments/:commentId/replies', auth, async (req, res) => {
	const { postId, commentId } = req.params;
	const userId = req.user._id;
	const text = req.body.text;

	if (!text) {
		return res.status(400).json({ message: 'Comment text is required!' });
	}

	const newReply = {
		user: userId,
		text,
	};

	const post = await Post.findOneAndUpdate(
		{ _id: postId, 'comments._id': commentId },
		{ $push: { 'comments.$.replies': newReply } },
		{ new: true },
	);

	const comment = post.comments.id(commentId); // .id() is a method of mongoose

	res.status(201).json({
		message: 'Reply added successfully',
		reply: comment.replies[comment.replies.length - 1],
	});
});

// DELETE USER COMMENTS
router.delete('/:postId/comments/:commentId', auth, async (req, res) => {
	const { postId, commentId } = req.params;
	const userId = req.user._id;

	const result = await Post.updateOne(
		{
			_id: postId,
			comments: { $elemMatch: { _id: commentId, user: userId } },
		},
		{ $pull: { comments: { _id: commentId } } },
	);

	if (result.modifiedCount === 0) {
		return res.status(404).json({ message: 'Comment not found' });
	}

	res.json({ message: 'Comment deleted successfully', comments: post.comments });
});

export default router;
