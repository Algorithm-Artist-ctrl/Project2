#!/bin/bash

echo "🚀 Starting Vivekananda College Smart Timetable System..."

# Check if Node.js is installed
if ! command -v node &> /dev/null; then
    echo "❌ Node.js is not installed. Please install Node.js first."
    exit 1
fi

# Install dependencies if node_modules doesn't exist
if [ ! -d "node_modules" ]; then
    echo "📦 Installing dependencies..."
    npm install
fi

# Check if MongoDB is available
if command -v mongod &> /dev/null; then
    # Check if MongoDB is running
    if pgrep -x "mongod" > /dev/null; then
        echo "✅ MongoDB is running - starting full version..."
        echo "📱 Open http://localhost:8000 in your browser"
        echo "🔧 Press Ctrl+C to stop the server"
        echo ""
        npm start
    else
        echo "⚠️  MongoDB is installed but not running."
        echo "🔄 Attempting to start MongoDB..."
        
        # Try to start MongoDB
        if command -v brew &> /dev/null; then
            brew services start mongodb-community 2>/dev/null || echo "Could not start MongoDB via Homebrew"
        elif command -v systemctl &> /dev/null; then
            sudo systemctl start mongod 2>/dev/null || echo "Could not start MongoDB via systemctl"
        fi
        
        # Wait a moment and check again
        sleep 2
        if pgrep -x "mongod" > /dev/null; then
            echo "✅ MongoDB started successfully - starting full version..."
            npm start
        else
            echo "⚠️  Could not start MongoDB - starting fallback version..."
            echo "💡 To use the full version, install and start MongoDB first"
            echo "📱 Open http://localhost:8000 in your browser"
            echo "🔧 Press Ctrl+C to stop the server"
            echo ""
            npm run fallback
        fi
    fi
else
    echo "⚠️  MongoDB is not installed - starting fallback version..."
    echo "💡 To use the full version with database persistence, install MongoDB:"
    echo "   Run: ./install-mongodb.sh"
    echo "📱 Open http://localhost:8000 in your browser"
    echo "🔧 Press Ctrl+C to stop the server"
    echo "⚠️  Note: Data will be lost when server restarts in fallback mode"
    echo ""
    npm run fallback
fi
