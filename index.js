import 'dotenv/config';

import db from './startups/db.js';
import routes from './startups/routes.js';
import sockets from './startups/sockets.js';
import prod from './startups/prod.js';
import express from 'express';
import http from 'http';

import { Server } from 'socket.io';

const app = express();
const PORT = process.env.PORT || 5001;
const server = http.createServer(app);
const io = new Server(server, {
	cors: {
		origin: '*',
		methods: ['GET', 'POST'],
	},
});

db();
prod(app);
routes(app);
sockets(io);

server.listen(PORT, () => console.log(`Server running on port: ${PORT}`));
