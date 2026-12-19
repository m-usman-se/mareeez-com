import 'dotenv/config';
import mongoose from 'mongoose';
import app from './app.js';

const port = Number(process.env.PORT) || 5000;

if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32
  || /replace|change-me|your-secret/i.test(process.env.JWT_SECRET)) {
  throw new Error('JWT_SECRET must be a unique random value of at least 32 characters; do not use the example placeholder.');
}

try {
  await mongoose.connect(process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/clinic_management');
  const server = app.listen(port, () => console.log(`Clinic API listening on http://localhost:${port}`));
  server.on('error', (error) => {
    if (error.code === 'EADDRINUSE') {
      console.error(`Cannot start API: port ${port} is already in use. Stop the existing server or set PORT to another port.`);
      process.exitCode = 1;
      return;
    }
    throw error;
  });
} catch (error) {
  console.error('Unable to connect to MongoDB:', { name: error.name, code: error.code });
  process.exitCode = 1;
}
