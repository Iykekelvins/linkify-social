import express from 'express';
import cors from 'cors';
import logger from '../config/logger';

import userRoutes from '../routes/users.js';
import postRoutes from '../routes/posts.js';
import chatRoutes from '../routes/chats.js';

export default function (app) {
	app.use(cors());
	app.use(express.json());
	app.use(cookieParser());

	app.use('/api/users', userRoutes);
	app.use('/api/posts', postRoutes);
	app.use('/api/chats', chatRoutes);

	// CUSTOM ERROR HANDLER
	app.use((error, req, res, next) => {
		console.log(error);

		// log the error in file or in database
		logger.error(error.message, {
			method: req.method,
			path: req.originalUrl,
			stack: error.stack,
		});
		return res.status(500).json({ message: 'Internal server error' });
	});
}
