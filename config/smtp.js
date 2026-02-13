import nodemailer from 'nodemailer';

const transporter = nodemailer.createTransport({
	host: process.env.SMTP_HOST,
	PORT: process.env.SMTP_PORT,
	secure: true,
	auth: {
		user: process.env.SMTP_USER,
		pass: process.env.SMTP_PASS,
	},
});

const sendSMTPEmail = async (to, subject, text) => {
	try {
		const mailOptions = {
			from: `Linkify Social <${process.env.SMTP_USER}>`,
			to,
			subject,
			text,
		};

		const response = await transporter.sendMail(mailOptions);
		console.log('Email sent successfully! Message ID:', response.messageId);
	} catch (error) {
		console.log('Error sending email:', error);
	}
};

export default sendSMTPEmail;
