module.exports = {
  PORT: process.env.PORT || 8000,
  MONGODB_URI: process.env.MONGODB_URI || 'mongodb://localhost:27017/vivekananda_college',
  JWT_SECRET: process.env.JWT_SECRET || 'your_jwt_secret_key_here',
  EMAIL_USER: process.env.EMAIL_USER || 'your_email@gmail.com',
  EMAIL_PASS: process.env.EMAIL_PASS || 'your_email_password',
  NODE_ENV: process.env.NODE_ENV || 'development'
};
