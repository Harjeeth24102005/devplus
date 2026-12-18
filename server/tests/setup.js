const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

let mongoServer;

const connectTestDB = async () => {
  process.env.JWT_SECRET = process.env.JWT_SECRET || 'devpulse-test-jwt-secret-key-123456';
  process.env.CREDENTIALS_ENCRYPTION_KEY = process.env.CREDENTIALS_ENCRYPTION_KEY || 'devpulse-test-encryption-key-32-chars!!';
  process.env.NODE_ENV = 'test';
  mongoServer = await MongoMemoryServer.create({
    binary: { version: '6.0.16' },
    instance: { launchTimeout: 30000 },
  });
  const uri = mongoServer.getUri();
  await mongoose.connect(uri);
};

const clearTestDB = async () => {
  if (mongoose.connection.readyState !== 1) return;
  const { collections } = mongoose.connection;
  await Promise.all(Object.values(collections).map((collection) => collection.deleteMany({})));
};

const closeTestDB = async () => {
  if (mongoose.connection.readyState === 1) {
    await mongoose.connection.dropDatabase().catch(() => {});
    await mongoose.connection.close().catch(() => {});
  }
  if (mongoServer) {
    await mongoServer.stop().catch(() => {});
  }
};

module.exports = {
  connectTestDB,
  clearTestDB,
  closeTestDB,
};
