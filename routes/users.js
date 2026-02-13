import bcrypt from 'bcrypt';
import express from 'express';
import jwt from 'jsonwebtoken';
const router = express.Router();

import User from '../models/users.js';
import auth from '../middleware/auth.js';
import sendSMTPEmail from '../config/smtp.js';

// REGISTER NEW USER
router.post('/', async (req, res) => {
	const { username, email, password } = req.body;

	if (!username || !email || !password) {
		return res
			.status(400)
			.json({ message: 'Missing required form fields!', success: false });
	}

	const user = await User.findOne({
		$or: [{ username }, { email }],
	});

	if (user) {
		return res.status(400).json({
			message:
				user.username === username
					? 'Username is alredy taken!'
					: 'Email is already registered!',
			success: false,
		});
	}

	const hashedPassword = await bcrypt.hash(password, 10);

	const newUser = new User({
		username,
		email,
		password: hashedPassword,
	});

	await newUser.save();

	const { accessToken, refreshToken } = generateTokens({
		_id: newUser._id,
		username: newUser.username,
	});

	const newHashedRefreshToken = await bcrypt.hash(refreshToken, 10);
	newUser.refreshToken = newHashedRefreshToken;
	await newUser.save();

	res.cookie('refreshToken', refreshToken, {
		httpOnly: true,
		secure: true,
		sameSite: 'strict',
		maxAge: 30 * 24 * 60 * 60 * 1000, // 30 days
	});

	const { password: pwd, __v, ...safeUser } = newUser.toObject();

	res.status(201).json({
		message: 'User registered successfully',
		user: safeUser,
		accessToken,
	});
});

// LOGIN A USER
router.post('/login', async (req, res) => {
	const { username, password } = req.body;

	if (!username || !password) {
		return res
			.status(400)
			.json({ message: 'Please provide username and password', success: false });
	}

	const user = await User.findOne({ username });

	if (!user) {
		return res.status(401).json({ message: 'Invalid credentials', success: false });
	}

	const isPasswordValid = await bcrypt.compare(password, user.password);

	if (!isPasswordValid) {
		return res.status(401).json({ message: 'Invalid credentials', success: false });
	}

	const { accessToken, refreshToken } = generateTokens({
		_id: user._id,
		username: user.username,
	});

	const newHashedRefreshToken = await bcrypt.hash(refreshToken, 10);
	user.refreshToken = newHashedRefreshToken;
	await user.save();

	res.cookie('refreshToken', refreshToken, {
		httpOnly: true,
		secure: true,
		sameSite: 'strict',
		maxAge: 30 * 24 * 60 * 60 * 1000, // 30 days
	});

	const { password: pwd, __v, ...safeUser } = user.toObject();

	res.status(201).json({
		message: 'Login succesful',
		user: safeUser,
		accessToken,
	});
});

// REQUEST ACCESS TOKEN
router.post('/refresh', async (req, res) => {
	const userRefreshToken = req.cookies.refreshToken;

	if (!userRefreshToken) {
		return res.status(401).json({ message: 'No refresh token provided' });
	}

	let decodedUser;

	try {
		decodedUser = jwt.verify(userRefreshToken, process.env.REFRESH_TOKEN_KEY);
	} catch (error) {
		return res.status(403).json({ message: 'Invalid refresh token' });
	}

	const user = await User.findById(decodedUser._id);

	if (!user) {
		return res.status(404).json({ message: 'User not found' });
	}

	const isValidRefreshToken = await bcrypt.compare(
		userRefreshToken,
		user.refreshToken,
	);

	if (!isValidRefreshToken) {
		return res.status(403).json({ message: 'Invalid refresh token' });
	}

	const { accessToken, refreshToken } = generateTokens({
		_id: user._id,
		username: user.username,
	});

	const newHashedRefreshToken = await bcrypt.hash(refreshToken, 10);
	user.refreshToken = newHashedRefreshToken;
	await user.save();

	res.cookie('refreshToken', refreshToken, {
		httpOnly: true,
		secure: true,
		sameSite: 'strict',
		maxAge: 30 * 24 * 60 * 60 * 1000, // 30 days
	});

	res.json({ token: accessToken });
});

// LOG OUT A USER
router.post('/logout', async (req, res) => {
	const userRefreshToken = req.cookies.refreshToken;

	if (!userRefreshToken) {
		return res.status(401).json({ message: 'No refresh token provided' });
	}

	let decodedUser;

	try {
		decodedUser = jwt.verify(userRefreshToken, process.env.REFRESH_TOKEN_KEY);
	} catch (error) {
		return res.status(403).json({ message: 'Invalid refresh token' });
	}

	const user = await User.findById(decodedUser._id);

	if (!user) {
		return res.status(404).json({ message: 'User not found' });
	}

	user.refreshToken = null;
	await user.save();

	res.clearCookie('refreshToken', {
		httpOnly: true,
		secure: true,
		sameSite: 'strict',
		maxAge: 30 * 24 * 60 * 60 * 1000, // 30 days
	});

	res.json({ message: 'Logged out successfully' });
});

router.get('/', auth, async (req, res) => {
	const user = await User.findById(req.user._id).select('-password');

	if (!user) {
		return res.status(404).json({ mesage: 'User not found!', success: false });
	}

	res.json(user);
});

// SEND PASSWORD REQUEST AND RECEIVE EMAIL WITH RESET TOKEN
router.post('/request-password-reset', async (req, res) => {
	const { email } = req.body;

	let user = await User.findOne({ email });

	if (!user) {
		return res
			.status(404)
			.json({ success: false, message: 'This email is not registered!' });
	}

	const resetToken = jwt.sign({ _id: user._id }, process.env.ACCESS_TOKEN_KEY, {
		expiresIn: '1h',
	});

	user.resetToken = resetToken;
	user.resetTokenExpiresIn = Date.now() + 60 * 60 * 1000;
	await user.save();

	const subject = 'Password Reset Request for your Linkify Social Account';
	const text = `Click this link to reset your password: https://linkify-social.com/reset-password?resetToken=${resetToken}`;

	sendSMTPEmail(user.email, subject, text);

	// send email with this token
	res.json({ message: 'Password reset link sent to email', resetToken });
});

// RESET USER PASSWORD WITH RESET TOKEN
router.post('/reset-password', async (req, res) => {
	const { resetToken, newPassword } = req.body;

	// step 1 - verify token
	const decodedUser = jwt.verify(resetToken, process.env.ACCESS_TOKEN_KEY);
	let user = await User.findById(decodedUser._id);
	if (
		!user ||
		user.resetToken !== resetToken ||
		user.resetTokenExpiresIn <= Date.now()
	) {
		return res
			.status(404)
			.json({ success: false, message: 'Invalid or expired token!' });
	}

	// step 2 - update the password
	user.password = await bcrypt.hash(newPassword, 10);
	user.resetToken = null;
	user.resetTokenExpiresIn = null;
	await user.save();

	return res.json({ message: 'Password reset successfully!' });
});

// FOLLOW A USER
router.post('/:userId/follow', auth, async (req, res) => {
	const userId = req.params.userId;
	const currentUserId = req.user._id;

	if (userId === currentUserId) {
		return res.status(400).json({ message: "You can't follow yourself!" });
	}

	const userToFollow = await User.findById(userId);
	if (!userToFollow) {
		return res.status(404).json({ message: 'User not found!' });
	}

	const currentUser = await User.findById(currentUserId);
	if (!currentUser) {
		return res.status(404).json({ message: 'User not found!' });
	}

	// if user to follow is private
	if (userToFollow.isPrivate) {
		if (userToFollow.followRequests.includes(currentUserId)) {
			return res.status(400).json({ message: 'Follow request already sent' });
		} else {
			userToFollow.followRequests.push(currentUserId);
			await userToFollow.save();
			return res.json({ message: 'Follow request sent' });
		}
		// if user to follow is public
	} else {
		if (userToFollow.followers.includes(currentUserId)) {
			return res.status(400).json({ message: 'Already following this user' });
		} else {
			userToFollow.followers.push(currentUserId);
			currentUser.following.push(userId);
			await userToFollow.save();
			await currentUser.save();

			return res.json({ message: 'User followed successfully' });
		}
	}
});

// UNFOLLOW A USER
router.post('/:userId/unfollow', auth, async (req, res) => {
	const userId = req.params.userId;
	const currentUserId = req.user._id;

	if (userId === currentUserId) {
		return res.status(400).json({ message: "You can't unfollow yourself!" });
	}

	const userToUnFollow = await User.findById(userId);
	if (!userToUnFollow) {
		return res.status(404).json({ message: 'User not found!' });
	}

	const currentUser = await User.findById(currentUserId);
	if (!currentUser) {
		return res.status(404).json({ message: 'User not found!' });
	}

	if (!userToUnFollow.followers.includes(currentUserId)) {
		return res.status(400).json({ message: 'You are not following this user' });
	}

	userToUnFollow.followers = userToUnFollow.followers.filter(
		(id) => id.toString() !== currentUserId,
	);

	currentUser.following = currentUser.following.filter(
		(id) => id.toString() !== userId,
	);

	await userToUnFollow.save();
	await currentUser.save();

	return res.json({ message: 'User unfollowed successfully' });
});

// REJECT A FOLLOW REQUEST
router.post('/:requesterId/reject', auth, async (req, res) => {
	const requesterId = req.params.requesterId;
	const currentUserId = req.user._id;

	if (requesterId === currentUserId) {
		return res.status(400).json({ message: "You can't reject yourself!" });
	}

	const requesterUser = await User.findById(requesterId);
	if (!requesterUser) {
		return res.status(404).json({ message: 'User not found!' });
	}

	const currentUser = await User.findById(currentUserId);
	if (!currentUser) {
		return res.status(404).json({ message: 'User not found!' });
	}

	if (!currentUser.followRequests.includes(requesterId)) {
		return res.status(400).json({ message: 'No follow request found!' });
	}

	const updatedRequests = currentUser.followRequests.filter(
		(id) => id.toString() !== requesterId,
	);
	currentUser.followRequests = updatedRequests;
	await currentUser.save();

	return res.json({ message: 'Follow request rejected' });
});

// ACCEPT A FOLLOW REQUEST
router.post('/:requesterId/accept', auth, async (req, res) => {
	const requesterId = req.params.requesterId;
	const currentUserId = req.user._id;

	if (requesterId === currentUserId) {
		return res.status(400).json({ message: "You can't accept yourself!" });
	}

	const requesterUser = await User.findById(requesterId);
	if (!requesterUser) {
		return res.status(404).json({ message: 'User not found!' });
	}

	const currentUser = await User.findById(currentUserId);
	if (!currentUser) {
		return res.status(404).json({ message: 'User not found!' });
	}

	if (!currentUser.followRequests.includes(requesterId)) {
		return res.status(400).json({ message: 'No follow request found!' });
	}

	const updatedRequests = currentUser.followRequests.filter(
		(id) => id.toString() !== requesterId,
	);

	currentUser.followRequests = updatedRequests;
	currentUser.followers.push(requesterId);
	requesterUser.following.push(currentUserId);
	await currentUser.save();
	await requesterUser.save();

	return res.json({ message: 'Follow request accepted' });
});

// GET FOLLOWER LIST OF A USER
router.get('/:userId/followers', auth, async (req, res) => {
	const userId = req.params.userId;
	const currentUserId = req.user._id;

	const user = await User.findById(userId).populate('followers', '_id username');
	if (!user) {
		return res.status(404).json({ message: 'User not found' });
	}

	const currentUser = await User.findById(currentUserId);
	if (!currentUser) {
		return res.status(404).json({ message: 'User not found!' });
	}

	if (user.isPrivate) {
		return res.status(400).json({ message: "You can't view user's followers list" });
	}

	res.json({ followers: user.followers });
});

// GET FOLLOWING LIST OF A USER
router.get('/:userId/following', auth, async (req, res) => {
	const userId = req.params.userId;
	const currentUserId = req.user._id;

	const user = await User.findById(userId).populate('following', '_id username');
	if (!user) {
		return res.status(404).json({ message: 'User not found' });
	}

	const currentUser = await User.findById(currentUserId);
	if (!currentUser) {
		return res.status(404).json({ message: 'User not found!' });
	}

	if (user.isPrivate) {
		return res.status(400).json({ message: "You can't view user's following list" });
	}

	res.json({ following: user.following });
});

const generateTokens = (data) => {
	const accessToken = jwt.sign(data, process.env.ACCESS_TOKEN_KEY);
	const refreshToken = jwt.sign({ _id: data._id }, process.env.REFRESH_TOKEN_KEY, {
		expiresIn: '30d',
	});

	return { accessToken, refreshToken };
};

export default router;
