import express from 'express';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import { errorHandler } from './middleware/errorHandler.js';
import { createAuthRouter } from './routes/auth.routes.js';

export function createApp({ authRouter = createAuthRouter() } = {}){
    const app = express();

    app.use(helmet());
    app.use(express.json({ limit: '10kb' }));
    app.use(
        rateLimit({
            windowMs: 15 * 60 * 1000,
            max: 100,
            standardHeaders: true,
            legacyHeaders: false,
        })
    );

    app.get('/api/health', (req, res) => {
    res.json({ status: 'ok' });
    });

    app.use('/api/auth', authRouter);

    app.use(errorHandler);
    return app;
}

export const app = createApp();

