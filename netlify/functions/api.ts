import express from 'express';
import serverless from 'serverless-http';
import { app } from '../../server.ts';

const wrapper = express();
wrapper.disable('x-powered-by');

wrapper.use((req, _res, next) => {
  if (req.url.startsWith('/.netlify/functions/api')) {
    req.url = req.url.replace(/^\/\.netlify\/functions\/api/, '/api');
  } else if (!req.url.startsWith('/api')) {
    req.url = `/api${req.url.startsWith('/') ? '' : '/'}${req.url}`;
  }
  next();
});

wrapper.use(app);

export const handler = serverless(wrapper, {
  binary: ['image/*', 'application/octet-stream'],
});
