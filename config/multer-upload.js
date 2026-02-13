import multer from 'multer';

const storage = multer.diskStorage({
	destination: (req, file, cb) => {
		cb(null, 'uploads/posts');
	},
	filename: (req, file, cb) => {
		const timestamp = Date.now();
		const originalName = file.originalname
			.replace(/\s+/g, '-')
			.replace(/[^a-zA-Z0-9.-]/g, '');

		cb(null, `${originalName}-${timestamp}`);
	},
});

const fileFilter = (req, file, cb) => {
	const allowedTypes = [
		'image/jpeg',
		'image/png',
		'image/gif',
		'image/webp',
		'video/mp4',
		'video/mov',
	];

	if (allowedTypes.includes(file.mimetype)) {
		cb(null, true);
	} else {
		cb(
			new Error(
				'Invalid file type. Only JPEG, PNG, GIF, WEBP, MP4 & MOV are allowed!',
			),
			false,
		);
	}
};

const postUpload = multer({
	storage,
	fileFilter,
	limits: { fileSize: 15 * 1024 * 1024 }, // max size of 15mb for each file
});

export default postUpload;
