import mongoose from 'mongoose';
import logger from '../config/logger';

export default function () {
	mongoose
		.connect(process.env.DB)
		.then(() => console.log('MongoDB connected successfully!'))
		.catch((err) => {
			logger.error('Error connecting to DB', err);
			logger.on('finish', () => {
				process.exit(1);
			});
			logger.end();
		});
}
