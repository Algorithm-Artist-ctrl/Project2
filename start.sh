#!/bin/bash

echo "🚀 Starting Vivekananda College Smart Timetable System..."

# Check if Node.js is installed
if ! command -v node &> /dev/null; then
    echo "❌ Node.js is not installed. Please install Node.js first."
    exit 1
fi

# Check if MongoDB is running
if ! pgrep -x "mongod" > /dev/null; then
    echo "⚠️  MongoDB is not running. Please start MongoDB first."
    echo "   On macOS: brew services start mongodb-community"
    echo "   On Ubuntu: sudo systemctl start mongod"
    exit 1
fi

# Install dependencies if node_modules doesn't exist
if [ ! -d "node_modules" ]; then
    echo "📦 Installing dependencies..."
    npm install
fi

# Create .env file if it doesn't exist
if [ ! -f ".env" ]; then
    echo "⚙️  Creating .env file..."
    cat > .env << EOF
PORT=8000
MONGODB_URI=mongodb://localhost:27017/vivekananda_college
JWT_SECRET=vivekananda_college_jwt_secret_2024
EMAIL_USER=admin@vivekanandacollege.edu
EMAIL_PASS=your_email_password
NODE_ENV=development
EOF
    echo "✅ .env file created. Please update email credentials if needed."
fi

# Start the application
echo "🌟 Starting the application..."
echo "📱 Open http://localhost:8000 in your browser"
echo "🔧 Press Ctrl+C to stop the server"
echo ""

npm start
