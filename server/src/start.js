// The demo command must serve the built frontend even when .env is set for development.
process.env.NODE_ENV = 'production';
await import('./index.js');
