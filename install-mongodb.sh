#!/bin/bash

echo "🔧 Installing MongoDB for Vivekananda College System..."

# Check if running on macOS
if [[ "$OSTYPE" == "darwin"* ]]; then
    echo "📱 Detected macOS system"
    
    # Check if Homebrew is installed
    if ! command -v brew &> /dev/null; then
        echo "🍺 Installing Homebrew..."
        /bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
        
        # Add Homebrew to PATH
        echo 'eval "$(/opt/homebrew/bin/brew shellenv)"' >> ~/.zprofile
        eval "$(/opt/homebrew/bin/brew shellenv)"
    fi
    
    # Install MongoDB
    echo "📦 Installing MongoDB..."
    brew tap mongodb/brew
    brew install mongodb-community
    
    # Start MongoDB service
    echo "🚀 Starting MongoDB service..."
    brew services start mongodb-community
    
    echo "✅ MongoDB installed and started successfully!"
    echo "🌐 MongoDB is now running on mongodb://localhost:27017"
    
elif [[ "$OSTYPE" == "linux-gnu"* ]]; then
    echo "🐧 Detected Linux system"
    
    # Update package list
    sudo apt-get update
    
    # Install MongoDB
    echo "📦 Installing MongoDB..."
    sudo apt-get install -y mongodb
    
    # Start MongoDB service
    echo "🚀 Starting MongoDB service..."
    sudo systemctl start mongodb
    sudo systemctl enable mongodb
    
    echo "✅ MongoDB installed and started successfully!"
    
else
    echo "❌ Unsupported operating system: $OSTYPE"
    echo "Please install MongoDB manually from: https://www.mongodb.com/try/download/community"
    exit 1
fi

echo ""
echo "🎉 MongoDB setup complete!"
echo "📱 You can now run the application with: ./start.sh"
echo "🌐 The application will be available at: http://localhost:8000"
