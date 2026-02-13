import express from 'express';
const router = express.Router();

import auth from '../middleware/auth.js';
import Chat from '../models/chats.js';
import Message from '../models/messages.js';

// GET USER'S CHATS
router.get('/', auth, async (req, res) => {
	const userId = req.user._id;

	const chats = await Chat.find({ participants: userId })
		.populate('participants', '_id username')
		.populate({
			path: 'lastMessage',
			select: 'sender content createdAt',
			populate: {
				path: 'sender',
				select: 'username',
			},
		})
		.sort({ updatedAt: -1 });

	res.json(chats);
});

// GET SPECIFIC MESSAGES FOR A CHAT
router.get('/:chatId/messages', auth, async (req, res) => {
	const { chatId } = req.params;
	const page = parseInt(req.query.page) || 1;
	const limit = parseInt(req.query.limit) || 1;

	const messages = await Message.find({ chatId })
		.populate('sender', '_id username')
		.sort({ createdAt: -1 })
		.skip((page - 1) * limit)
		.limit(limit)
		.lean();

	const hasPreviousMessages = messages.length === limit;

	res.json({ messages, hasPreviousMessages, page, limit });
});

// CREATE A CHAT (BETWEEN TWO PARTICIPANTS)
router.post('/create-chat', auth, async (req, res) => {
	const userId = req.user._id;
	const receiverId = req.body.receiverId;
	if (!receiverId) {
		return res.status(400).json({ message: 'Receiver required!' });
	}

	// check if chat already exists
	let chat = await Chat.findOne({
		participants: { $all: [userId, receiverId], $size: 2 },
	});

	if (!chat) {
		chat = new Chat({
			participants: [userId, receiverId],
		});
		await chat.save();
	}

	res.status(201).json(chat);
});

// SEND MESSAGES IN CHATS
router.post('/send-messages', auth, async (req, res) => {
	const userId = req.user._id;
	const { content, chatId } = req.body;

	if (!content) {
		return res.status(400).json({ message: 'Content (message text) is required!' });
	}

	const chat = await Chat.findById(chatId);
	if (!chat || !chat.participants.includes(userId)) {
		return res.status(403).json({ message: 'Access denied!' });
	}

	const newMessage = new Message({
		chatId: chat._id,
		sender: userId,
		content,
	});

	await newMessage.save();

	chat.lastMessage = newMessage._id;
	await chat.save();

	const populateMessage = await Message.findById(newMessage._id).populate(
		'sender',
		'_id username',
	);

	res.status(201).json({ newMessage: populateMessage });
});

// CREATE A GROUP CHAT (BETWEEN MULTIPLE PARTICIPANTS)
router.post('/create-group-chat', auth, async (req, res) => {
	const userId = req.user._id;
	const { participants, groupName } = req.body;

	if (!participants) {
		return res.status(400).json({ message: 'Participants required!' });
	}

	if (!groupName) {
		return res.status(400).json({ message: 'Group name is required!' });
	}

	const chat = new Chat({
		participants: [...participants, userId],
		groupName,
		isGroup: true,
		admins: [userId],
	});

	await chat.save();

	res.status(201).json(chat);
});

export default router;
