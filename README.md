# Vivekananda College - Smart Timetable Scheduling System

A comprehensive web application for managing college timetables with AI-powered features for workload balancing, automatic teacher replacement, and class clash prevention.

## Features

### 🎯 Core Features
- **Smart Timetable Scheduling**: Automated scheduling with conflict detection
- **Automatic Teacher Replacement**: AI-powered substitute teacher assignment
- **Real-time Notifications**: Instant updates for teachers and students
- **AI Chatbot**: Intelligent assistant for workload balancing and optimization
- **Multi-role Access**: Separate interfaces for students, teachers, and admins

### 🤖 AI-Powered Features
- **Workload Analysis**: Analyze and balance teacher workloads
- **Class Clash Detection**: Identify and resolve scheduling conflicts
- **Schedule Optimization**: Suggest improvements for better efficiency
- **Teacher Availability Management**: Smart substitute teacher recommendations

### 📱 User Experience
- **Responsive Design**: Works on desktop, tablet, and mobile
- **Real-time Updates**: Live notifications via WebSocket
- **Modern UI**: Clean, intuitive interface with smooth animations
- **Role-based Dashboard**: Customized views for different user types

## Technology Stack

- **Backend**: Node.js, Express.js
- **Database**: MongoDB with Mongoose
- **Real-time**: Socket.io
- **Authentication**: JWT tokens
- **Frontend**: HTML5, CSS3, JavaScript (Vanilla)
- **Styling**: Custom CSS with modern design principles

## Installation & Setup

### Prerequisites
- Node.js (v14 or higher)
- MongoDB (v4.4 or higher)
- npm or yarn

### 1. Clone the Repository
```bash
git clone <repository-url>
cd vivekananda-college-management
```

### 2. Install Dependencies
```bash
npm install
```

### 3. Environment Configuration
Create a `.env` file in the root directory:
```env
PORT=8000
MONGODB_URI=mongodb://localhost:27017/vivekananda_college
JWT_SECRET=your_jwt_secret_key_here
EMAIL_USER=your_email@gmail.com
EMAIL_PASS=your_email_password
NODE_ENV=development
```

### 4. Start MongoDB
Make sure MongoDB is running on your system:
```bash
# For macOS with Homebrew
brew services start mongodb-community

# For Ubuntu/Debian
sudo systemctl start mongod

# For Windows
net start MongoDB
```

### 5. Run the Application

#### Option 1: Quick Start (Recommended)
```bash
# This will automatically detect MongoDB and start the appropriate version
./start-app.sh
```

#### Option 2: Manual Start
```bash
# Full version with MongoDB (requires MongoDB to be installed and running)
npm start

# Fallback version without MongoDB (data will be lost on restart)
npm run fallback

# Development mode
npm run dev
```

#### Option 3: Install MongoDB First
```bash
# Install MongoDB automatically
./install-mongodb.sh

# Then start the full version
npm start
```

The application will be available at `http://localhost:3000`

### 🔧 Troubleshooting Registration Issues

If you encounter registration issues:

1. **MongoDB Not Installed**: The system will automatically use a fallback version
2. **MongoDB Not Running**: Use `./start-app.sh` to automatically handle this
3. **Connection Errors**: The fallback version works without any database setup

**Note**: The fallback version stores data in memory and will lose data when the server restarts. For production use, install MongoDB using the provided script.

## Usage Guide

### 1. Registration
- Visit the application homepage
- Click "Register" to create a new account
- Choose your role: Student, Teacher, or Admin
- Fill in the required information
- Complete registration and login

### 2. Student Features
- View personal timetable
- Receive notifications about class changes
- Access AI assistant for schedule queries
- Update profile information

### 3. Teacher Features
- View teaching schedule
- Set availability status
- Receive substitute teaching assignments
- Access workload analysis
- Use AI assistant for optimization

### 4. Admin Features
- Manage users, subjects, and courses
- Create and modify timetables
- Monitor system statistics
- Handle teacher replacements
- Access comprehensive reports

### 5. AI Assistant
The AI chatbot can help with:
- **Workload Balancing**: "Show me teacher workload distribution"
- **Class Clashes**: "Check for class conflicts"
- **Teacher Availability**: "Find available substitute teachers"
- **Schedule Optimization**: "How can we optimize the schedule?"

## API Endpoints

### Authentication
- `POST /api/auth/register` - User registration
- `POST /api/auth/login` - User login
- `GET /api/auth/profile` - Get user profile
- `PUT /api/auth/profile` - Update user profile

### Timetable Management
- `GET /api/timetable/my-timetable` - Get user's timetable
- `POST /api/timetable/create` - Create timetable entry
- `PUT /api/timetable/:id` - Update timetable entry
- `DELETE /api/timetable/:id` - Delete timetable entry
- `GET /api/timetable/conflicts` - Check for conflicts

### User Management
- `GET /api/users/teachers` - Get all teachers
- `GET /api/users/students` - Get all students
- `POST /api/users/availability` - Set teacher availability
- `GET /api/users/workload` - Get workload statistics

### Notifications
- `GET /api/notifications/my-notifications` - Get user notifications
- `PUT /api/notifications/:id/read` - Mark notification as read
- `POST /api/notifications/send` - Send notification

### AI Assistant
- `POST /api/ai/chat` - Chat with AI assistant
- `GET /api/ai/suggestions` - Get AI suggestions

### Admin
- `GET /api/admin/dashboard` - Admin dashboard statistics
- `POST /api/admin/subjects` - Create subject
- `POST /api/admin/courses` - Create course
- `GET /api/admin/reports` - Generate reports

## Database Schema

### Users
- Personal information (name, email, phone)
- Role-based fields (studentId, employeeId)
- Availability schedule
- Subject and course assignments

### Timetables
- Class scheduling information
- Teacher and room assignments
- Replacement teacher tracking
- Conflict detection data

### Notifications
- Real-time messaging system
- Priority-based notifications
- Read/unread status tracking

### Subjects & Courses
- Academic structure management
- Prerequisite relationships
- Credit hour tracking

## Security Features

- JWT-based authentication
- Password hashing with bcrypt
- Rate limiting for API endpoints
- Input validation and sanitization
- CORS protection
- Helmet.js security headers

## Deployment

### Production Deployment
1. Set `NODE_ENV=production`
2. Use a production MongoDB instance
3. Configure proper JWT secrets
4. Set up SSL certificates
5. Use a process manager like PM2

### Docker Deployment
```bash
# Build Docker image
docker build -t vivekananda-college .

# Run container
docker run -p 3000:3000 vivekananda-college
```

## Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Add tests if applicable
5. Submit a pull request

## License

This project is licensed under the MIT License - see the LICENSE file for details.

## Support

For support and questions:
- Create an issue in the repository
- Contact the development team
- Check the documentation

## Roadmap

### Upcoming Features
- Mobile app development
- Advanced analytics dashboard
- Integration with external calendar systems
- Automated email notifications
- Video conferencing integration
- Advanced AI recommendations

---

**Vivekananda College of Technology and Management**  
Smart Timetable Scheduling System v1.0
