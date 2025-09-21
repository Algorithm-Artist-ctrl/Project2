const express = require('express');
const jwt = require('jsonwebtoken');
const { body, validationResult } = require('express-validator');
const User = require('../models/User');
const Timetables = require('../models/Timetable');
const Subject = require('../models/Subject');
const Course = require('../models/Course');
const Notification = require('../models/Notification');
const config = require('../config');

const router = express.Router();

// Middleware to verify JWT token
const authenticateToken = (req, res, next) => {
  const token = req.header('Authorization')?.replace('Bearer ', '');
  if (!token) {
    return res.status(401).json({ message: 'Access denied. No token provided.' });
  }

  try {
    const decoded = jwt.verify(token, config.JWT_SECRET);
    req.user = decoded;
    next();
  } catch (error) {
    res.status(400).json({ message: 'Invalid token.' });
  }
};

// AI Chatbot endpoint
router.post('/chat', authenticateToken, [
  body('message').trim().isLength({ min: 1 }).withMessage('Message is required')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { message } = req.body;
    const user = await User.findById(req.user.userId);

    // Process the message and generate AI response
    const response = await processAIMessage(message, user);

    res.json({
      response,
      timestamp: new Date()
    });
  } catch (error) {
    console.error('AI chat error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Process AI message and generate response
const processAIMessage = async (message, user) => {
  const lowerMessage = message.toLowerCase();

  // Workload balancing queries
  if (lowerMessage.includes('workload') || lowerMessage.includes('balance')) {
    return await handleWorkloadQuery(user);
  }

  // Class clash queries
  if (lowerMessage.includes('clash') || lowerMessage.includes('conflict') || lowerMessage.includes('overlap')) {
    return await handleClashQuery(user);
  }

  // Teacher availability queries
  if (lowerMessage.includes('available') || lowerMessage.includes('substitute')) {
    return await handleAvailabilityQuery(user);
  }

  // Schedule optimization queries
  if (lowerMessage.includes('optimize') || lowerMessage.includes('improve') || lowerMessage.includes('better')) {
    return await handleOptimizationQuery(user);
  }

  // General help
  if (lowerMessage.includes('help') || lowerMessage.includes('what can you do')) {
    return {
      type: 'help',
      message: `I can help you with:
      
1. **Workload Balancing**: Analyze teacher workloads and suggest redistributions
2. **Class Clash Detection**: Identify and resolve scheduling conflicts
3. **Teacher Availability**: Find substitute teachers and manage availability
4. **Schedule Optimization**: Suggest improvements to your timetable
5. **General Queries**: Answer questions about the system

Try asking me about workload distribution, class conflicts, or schedule optimization!`,
      suggestions: [
        'Show me teacher workload distribution',
        'Check for class clashes',
        'Find available substitute teachers',
        'Optimize the current schedule'
      ]
    };
  }

  // Default response
  return {
    type: 'general',
    message: `I understand you're asking about "${message}". I can help you with workload balancing, class clash detection, teacher availability, and schedule optimization. Could you be more specific about what you'd like to know?`,
    suggestions: [
      'How is the teacher workload distributed?',
      'Are there any class clashes?',
      'Who can substitute for unavailable teachers?',
      'How can we optimize the schedule?'
    ]
  };
};

// Handle workload balancing queries
const handleWorkloadQuery = async (user) => {
  try {
    const teachers = await User.find({ 
      role: 'teacher', 
      isActive: true 
    }).select('firstName lastName employeeId department subjects');

    const workloadData = [];

    for (const teacher of teachers) {
      const classes = await Timetables.find({
        teacher: teacher._id,
        isActive: true
      }).populate('subject', 'name code credits');

      const totalHours = classes.length;
      const totalCredits = classes.reduce((sum, cls) => sum + (cls.subject.credits || 0), 0);
      const subjects = [...new Set(classes.map(cls => cls.subject.name))];

      workloadData.push({
        teacher: `${teacher.firstName} ${teacher.lastName}`,
        employeeId: teacher.employeeId,
        department: teacher.department,
        totalClasses: classes.length,
        totalHours,
        totalCredits,
        subjects: subjects.length
      });
    }

    // Calculate statistics
    const avgClasses = workloadData.reduce((sum, t) => sum + t.totalClasses, 0) / workloadData.length;
    const maxClasses = Math.max(...workloadData.map(t => t.totalClasses));
    const minClasses = Math.min(...workloadData.map(t => t.totalClasses));

    // Find overloaded and underloaded teachers
    const overloaded = workloadData.filter(t => t.totalClasses > avgClasses * 1.2);
    const underloaded = workloadData.filter(t => t.totalClasses < avgClasses * 0.8);

    let analysis = `**Workload Analysis Report**\n\n`;
    analysis += `📊 **Overall Statistics:**\n`;
    analysis += `• Average classes per teacher: ${avgClasses.toFixed(1)}\n`;
    analysis += `• Maximum classes: ${maxClasses}\n`;
    analysis += `• Minimum classes: ${minClasses}\n\n`;

    if (overloaded.length > 0) {
      analysis += `⚠️ **Overloaded Teachers:**\n`;
      overloaded.forEach(teacher => {
        analysis += `• ${teacher.teacher} (${teacher.employeeId}): ${teacher.totalClasses} classes\n`;
      });
      analysis += `\n`;
    }

    if (underloaded.length > 0) {
      analysis += `✅ **Underloaded Teachers:**\n`;
      underloaded.forEach(teacher => {
        analysis += `• ${teacher.teacher} (${teacher.employeeId}): ${teacher.totalClasses} classes\n`;
      });
      analysis += `\n`;
    }

    // Generate suggestions
    const suggestions = [];
    if (overloaded.length > 0 && underloaded.length > 0) {
      suggestions.push('Consider redistributing classes from overloaded to underloaded teachers');
      suggestions.push('Review subject assignments to balance workload');
    }

    if (maxClasses - minClasses > 5) {
      suggestions.push('Significant workload imbalance detected - consider schedule restructuring');
    }

    return {
      type: 'workload',
      message: analysis,
      data: workloadData,
      suggestions: suggestions.length > 0 ? suggestions : ['Workload distribution looks balanced!']
    };
  } catch (error) {
    console.error('Workload query error:', error);
    return {
      type: 'error',
      message: 'Sorry, I encountered an error while analyzing workload data.'
    };
  }
};

// Handle class clash queries
const handleClashQuery = async (user) => {
  try {
    const timetables = await Timetables.find({ isActive: true })
      .populate('subject', 'name code')
      .populate('teacher', 'firstName lastName employeeId')
      .populate('course', 'name code');

    const conflicts = [];

    // Check for teacher conflicts
    for (let i = 0; i < timetables.length; i++) {
      for (let j = i + 1; j < timetables.length; j++) {
        const t1 = timetables[i];
        const t2 = timetables[j];

        // Teacher conflict
        if (t1.teacher._id.toString() === t2.teacher._id.toString() && 
            t1.day === t2.day &&
            t1.startTime < t2.endTime && t1.endTime > t2.startTime) {
          conflicts.push({
            type: 'teacher',
            teacher: t1.teacher,
            classes: [t1, t2]
          });
        }

        // Room conflict
        if (t1.room === t2.room && 
            t1.day === t2.day &&
            t1.startTime < t2.endTime && t1.endTime > t2.startTime) {
          conflicts.push({
            type: 'room',
            room: t1.room,
            classes: [t1, t2]
          });
        }
      }
    }

    let analysis = `**Class Clash Analysis**\n\n`;

    if (conflicts.length === 0) {
      analysis += `✅ **No conflicts detected!** Your timetable is conflict-free.`;
    } else {
      analysis += `⚠️ **Found ${conflicts.length} conflicts:**\n\n`;

      conflicts.forEach((conflict, index) => {
        if (conflict.type === 'teacher') {
          analysis += `${index + 1}. **Teacher Conflict** - ${conflict.teacher.firstName} ${conflict.teacher.lastName}\n`;
          analysis += `   • ${conflict.classes[0].subject.name} (${conflict.classes[0].day} ${conflict.classes[0].startTime})\n`;
          analysis += `   • ${conflict.classes[1].subject.name} (${conflict.classes[1].day} ${conflict.classes[1].startTime})\n\n`;
        } else {
          analysis += `${index + 1}. **Room Conflict** - Room ${conflict.room}\n`;
          analysis += `   • ${conflict.classes[0].subject.name} (${conflict.classes[0].day} ${conflict.classes[0].startTime})\n`;
          analysis += `   • ${conflict.classes[1].subject.name} (${conflict.classes[1].day} ${conflict.classes[1].startTime})\n\n`;
        }
      });
    }

    const suggestions = [];
    if (conflicts.length > 0) {
      suggestions.push('Reschedule conflicting classes to different times');
      suggestions.push('Assign different rooms for overlapping classes');
      suggestions.push('Find substitute teachers for teacher conflicts');
    }

    return {
      type: 'clash',
      message: analysis,
      conflicts,
      suggestions: suggestions.length > 0 ? suggestions : ['No action needed - schedule is conflict-free!']
    };
  } catch (error) {
    console.error('Clash query error:', error);
    return {
      type: 'error',
      message: 'Sorry, I encountered an error while checking for class clashes.'
    };
  }
};

// Handle teacher availability queries
const handleAvailabilityQuery = async (user) => {
  try {
    const today = new Date();
    const nextWeek = new Date(today.getTime() + 7 * 24 * 60 * 60 * 1000);

    // Get unavailable teachers
    const unavailableTeachers = await User.aggregate([
      {
        $lookup: {
          from: 'teacheravailabilities',
          localField: '_id',
          foreignField: 'teacher',
          as: 'availability'
        }
      },
      {
        $match: {
          role: 'teacher',
          isActive: true,
          'availability.date': { $gte: today, $lte: nextWeek },
          'availability.isAvailable': false
        }
      },
      {
        $project: {
          firstName: 1,
          lastName: 1,
          employeeId: 1,
          department: 1,
          subjects: 1,
          availability: 1
        }
      }
    ]);

    let analysis = `**Teacher Availability Report**\n\n`;

    if (unavailableTeachers.length === 0) {
      analysis += `✅ **All teachers are available** for the next week!`;
    } else {
      analysis += `⚠️ **${unavailableTeachers.length} teachers unavailable** in the next week:\n\n`;

      unavailableTeachers.forEach((teacher, index) => {
        analysis += `${index + 1}. **${teacher.firstName} ${teacher.lastName}** (${teacher.employeeId})\n`;
        analysis += `   • Department: ${teacher.department}\n`;
        analysis += `   • Reason: ${teacher.availability[0]?.reason || 'Not specified'}\n`;
        analysis += `   • Date: ${teacher.availability[0]?.date?.toDateString()}\n\n`;
      });
    }

    // Find potential substitute teachers
    const allTeachers = await User.find({ 
      role: 'teacher', 
      isActive: true 
    }).select('firstName lastName employeeId department subjects');

    const suggestions = [];
    if (unavailableTeachers.length > 0) {
      suggestions.push('Review substitute teacher assignments');
      suggestions.push('Consider rescheduling classes if no substitutes available');
      suggestions.push('Update teacher availability records');
    }

    return {
      type: 'availability',
      message: analysis,
      unavailableTeachers,
      allTeachers,
      suggestions: suggestions.length > 0 ? suggestions : ['All teachers are available!']
    };
  } catch (error) {
    console.error('Availability query error:', error);
    return {
      type: 'error',
      message: 'Sorry, I encountered an error while checking teacher availability.'
    };
  }
};

// Handle schedule optimization queries
const handleOptimizationQuery = async (user) => {
  try {
    const timetables = await Timetables.find({ isActive: true })
      .populate('subject', 'name code credits')
      .populate('teacher', 'firstName lastName employeeId department')
      .populate('course', 'name code');

    // Analyze schedule efficiency
    const dayDistribution = {};
    const timeDistribution = {};
    const roomUtilization = {};

    timetables.forEach(timetable => {
      // Day distribution
      dayDistribution[timetable.day] = (dayDistribution[timetable.day] || 0) + 1;
      
      // Time distribution
      const hour = parseInt(timetable.startTime.split(':')[0]);
      timeDistribution[hour] = (timeDistribution[hour] || 0) + 1;
      
      // Room utilization
      roomUtilization[timetable.room] = (roomUtilization[timetable.room] || 0) + 1;
    });

    let analysis = `**Schedule Optimization Analysis**\n\n`;

    // Day distribution analysis
    analysis += `📅 **Day Distribution:**\n`;
    const days = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
    days.forEach(day => {
      const count = dayDistribution[day] || 0;
      analysis += `• ${day.charAt(0).toUpperCase() + day.slice(1)}: ${count} classes\n`;
    });
    analysis += `\n`;

    // Time distribution analysis
    analysis += `⏰ **Peak Hours:**\n`;
    const sortedTimes = Object.entries(timeDistribution)
      .sort(([,a], [,b]) => b - a)
      .slice(0, 3);
    sortedTimes.forEach(([hour, count]) => {
      analysis += `• ${hour}:00 - ${count} classes\n`;
    });
    analysis += `\n`;

    // Room utilization analysis
    analysis += `🏫 **Room Utilization:**\n`;
    const sortedRooms = Object.entries(roomUtilization)
      .sort(([,a], [,b]) => b - a)
      .slice(0, 5);
    sortedRooms.forEach(([room, count]) => {
      analysis += `• Room ${room}: ${count} classes\n`;
    });

    // Generate optimization suggestions
    const suggestions = [];
    
    // Check for uneven day distribution
    const dayCounts = Object.values(dayDistribution);
    const maxDay = Math.max(...dayCounts);
    const minDay = Math.min(...dayCounts);
    if (maxDay - minDay > 5) {
      suggestions.push('Consider redistributing classes more evenly across days');
    }

    // Check for peak hour congestion
    const maxHour = Math.max(...Object.values(timeDistribution));
    if (maxHour > 10) {
      suggestions.push('Peak hours are congested - consider spreading classes across more time slots');
    }

    // Check for room overutilization
    const maxRoom = Math.max(...Object.values(roomUtilization));
    if (maxRoom > 8) {
      suggestions.push('Some rooms are overutilized - consider using additional rooms');
    }

    suggestions.push('Review teacher availability to optimize scheduling');
    suggestions.push('Consider student preferences for class timing');

    return {
      type: 'optimization',
      message: analysis,
      data: {
        dayDistribution,
        timeDistribution,
        roomUtilization
      },
      suggestions: suggestions.length > 0 ? suggestions : ['Schedule is well optimized!']
    };
  } catch (error) {
    console.error('Optimization query error:', error);
    return {
      type: 'error',
      message: 'Sorry, I encountered an error while analyzing schedule optimization.'
    };
  }
};

// Get AI suggestions for schedule improvements
router.get('/suggestions', authenticateToken, async (req, res) => {
  try {
    const user = await User.findById(req.user.userId);
    if (user.role !== 'admin') {
      return res.status(403).json({ message: 'Access denied' });
    }

    const suggestions = [];

    // Get workload suggestions
    const workloadResponse = await handleWorkloadQuery(user);
    if (workloadResponse.suggestions) {
      suggestions.push(...workloadResponse.suggestions.map(s => ({
        type: 'workload',
        suggestion: s,
        priority: 'medium'
      })));
    }

    // Get clash suggestions
    const clashResponse = await handleClashQuery(user);
    if (clashResponse.suggestions) {
      suggestions.push(...clashResponse.suggestions.map(s => ({
        type: 'clash',
        suggestion: s,
        priority: 'high'
      })));
    }

    // Get optimization suggestions
    const optimizationResponse = await handleOptimizationQuery(user);
    if (optimizationResponse.suggestions) {
      suggestions.push(...optimizationResponse.suggestions.map(s => ({
        type: 'optimization',
        suggestion: s,
        priority: 'medium'
      })));
    }

    res.json({ suggestions });
  } catch (error) {
    console.error('Get AI suggestions error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

module.exports = router;
