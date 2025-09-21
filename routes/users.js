const express = require('express');
const jwt = require('jsonwebtoken');
const { body, validationResult } = require('express-validator');
const User = require('../models/User');
const Timetables = require('../models/Timetable');
const TeacherAvailability = require('../models/TeacherAvailability');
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

// Get all teachers
router.get('/teachers', authenticateToken, async (req, res) => {
  try {
    const teachers = await User.find({ 
      role: 'teacher', 
      isActive: true 
    }).select('firstName lastName email employeeId department subjects availability')
     .populate('subjects', 'name code');

    res.json({ teachers });
  } catch (error) {
    console.error('Get teachers error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Get all students
router.get('/students', authenticateToken, async (req, res) => {
  try {
    const students = await User.find({ 
      role: 'student', 
      isActive: true 
    }).select('firstName lastName email studentId department courses')
     .populate('courses', 'name code');

    res.json({ students });
  } catch (error) {
    console.error('Get students error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Get teachers by department
router.get('/teachers/department/:department', authenticateToken, async (req, res) => {
  try {
    const { department } = req.params;
    const teachers = await User.find({ 
      role: 'teacher', 
      department,
      isActive: true 
    }).select('firstName lastName email employeeId subjects availability')
     .populate('subjects', 'name code');

    res.json({ teachers });
  } catch (error) {
    console.error('Get teachers by department error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Get teachers who can teach a specific subject
router.get('/teachers/subject/:subjectId', authenticateToken, async (req, res) => {
  try {
    const { subjectId } = req.params;
    const teachers = await User.find({ 
      role: 'teacher', 
      subjects: subjectId,
      isActive: true 
    }).select('firstName lastName email employeeId availability')
     .populate('subjects', 'name code');

    res.json({ teachers });
  } catch (error) {
    console.error('Get teachers by subject error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Set teacher availability
router.post('/availability', authenticateToken, [
  body('date').isISO8601().withMessage('Valid date required'),
  body('isAvailable').isBoolean().withMessage('Availability status required'),
  body('reason').optional().isIn(['sick_leave', 'personal_leave', 'conference', 'training', 'other']),
  body('description').optional().trim()
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { date, isAvailable, reason, description } = req.body;
    const teacherId = req.user.userId;

    // Check if availability already exists for this date
    const existingAvailability = await TeacherAvailability.findOne({
      teacher: teacherId,
      date: new Date(date)
    });

    if (existingAvailability) {
      // Update existing availability
      existingAvailability.isAvailable = isAvailable;
      existingAvailability.reason = reason;
      existingAvailability.description = description;
      await existingAvailability.save();
    } else {
      // Create new availability record
      const availability = new TeacherAvailability({
        teacher: teacherId,
        date: new Date(date),
        isAvailable,
        reason,
        description
      });
      await availability.save();
    }

    // If teacher is unavailable, find substitute teachers
    if (!isAvailable) {
      await findAndAssignSubstituteTeachers(teacherId, new Date(date));
    }

    res.json({ message: 'Availability updated successfully' });
  } catch (error) {
    console.error('Set availability error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Helper function to find and assign substitute teachers
const findAndAssignSubstituteTeachers = async (unavailableTeacherId, date) => {
  try {
    // Get all classes for the unavailable teacher on the specific date
    const dayOfWeek = date.toLocaleDateString('en-US', { weekday: 'long' }).toLowerCase();
    const classes = await Timetables.find({
      teacher: unavailableTeacherId,
      day: dayOfWeek,
      isActive: true
    }).populate('subject course');

    for (const classItem of classes) {
      // Find available teachers who can teach this subject
      const availableTeachers = await User.find({
        role: 'teacher',
        subjects: classItem.subject._id,
        isActive: true,
        _id: { $ne: unavailableTeacherId }
      });

      // Check which teachers are available on this date
      const substituteOptions = [];
      for (const teacher of availableTeachers) {
        const availability = await TeacherAvailability.findOne({
          teacher: teacher._id,
          date: date
        });

        if (!availability || availability.isAvailable) {
          // Check if teacher has conflicting classes
          const conflicts = await Timetables.find({
            teacher: teacher._id,
            day: dayOfWeek,
            startTime: { $lt: classItem.endTime },
            endTime: { $gt: classItem.startTime },
            isActive: true
          });

          if (conflicts.length === 0) {
            substituteOptions.push(teacher);
          }
        }
      }

      if (substituteOptions.length > 0) {
        // Assign the first available substitute
        const substitute = substituteOptions[0];
        
        // Update the timetable with substitute teacher
        classItem.replacementTeacher = substitute._id;
        classItem.isReplacement = true;
        classItem.originalTeacher = unavailableTeacherId;
        await classItem.save();

        // Send notifications
        await sendReplacementNotifications(classItem, substitute, unavailableTeacherId);
      } else {
        // No substitute found - send notification to admin
        await sendNoSubstituteNotification(classItem, unavailableTeacherId);
      }
    }
  } catch (error) {
    console.error('Error finding substitute teachers:', error);
  }
};

// Helper function to send replacement notifications
const sendReplacementNotifications = async (classItem, substitute, originalTeacher) => {
  try {
    // Notify substitute teacher
    await Notification.create({
      recipient: substitute._id,
      type: 'teacher_replacement',
      title: 'Substitute Teaching Assignment',
      message: `You have been assigned as a substitute for ${classItem.subject.name} on ${classItem.day} at ${classItem.startTime}`,
      priority: 'high',
      relatedTimetable: classItem._id,
      metadata: {
        originalTeacher: originalTeacher,
        classDetails: {
          subject: classItem.subject.name,
          day: classItem.day,
          time: `${classItem.startTime} - ${classItem.endTime}`,
          room: classItem.room
        }
      }
    });

    // Notify original teacher
    await Notification.create({
      recipient: originalTeacher,
      type: 'teacher_replacement',
      title: 'Substitute Teacher Assigned',
      message: `A substitute teacher has been assigned for your ${classItem.subject.name} class on ${classItem.day}`,
      priority: 'medium',
      relatedTimetable: classItem._id,
      metadata: {
        substituteTeacher: substitute._id,
        substituteName: `${substitute.firstName} ${substitute.lastName}`
      }
    });

    // Notify students
    const students = await User.find({
      role: 'student',
      courses: classItem.course
    }).select('_id');

    if (students.length > 0) {
      const studentNotifications = students.map(student => ({
        recipient: student._id,
        type: 'teacher_replacement',
        title: 'Teacher Change Notification',
        message: `Your ${classItem.subject.name} class on ${classItem.day} will be taught by ${substitute.firstName} ${substitute.lastName}`,
        priority: 'medium',
        relatedTimetable: classItem._id,
        metadata: {
          originalTeacher: originalTeacher,
          substituteTeacher: substitute._id,
          substituteName: `${substitute.firstName} ${substitute.lastName}`
        }
      }));

      await Notification.insertMany(studentNotifications);
    }
  } catch (error) {
    console.error('Error sending replacement notifications:', error);
  }
};

// Helper function to send no substitute notification
const sendNoSubstituteNotification = async (classItem, unavailableTeacherId) => {
  try {
    // Notify admin
    const admins = await User.find({ role: 'admin' }).select('_id');
    
    if (admins.length > 0) {
      const adminNotifications = admins.map(admin => ({
        recipient: admin._id,
        type: 'teacher_replacement',
        title: 'No Substitute Teacher Available',
        message: `No substitute teacher found for ${classItem.subject.name} on ${classItem.day} at ${classItem.startTime}`,
        priority: 'urgent',
        relatedTimetable: classItem._id,
        metadata: {
          unavailableTeacher: unavailableTeacherId,
          classDetails: {
            subject: classItem.subject.name,
            day: classItem.day,
            time: `${classItem.startTime} - ${classItem.endTime}`,
            room: classItem.room
          }
        }
      }));

      await Notification.insertMany(adminNotifications);
    }

    // Notify students about class cancellation
    const students = await User.find({
      role: 'student',
      courses: classItem.course
    }).select('_id');

    if (students.length > 0) {
      const studentNotifications = students.map(student => ({
        recipient: student._id,
        type: 'class_cancelled',
        title: 'Class Cancelled',
        message: `Your ${classItem.subject.name} class on ${classItem.day} has been cancelled due to teacher unavailability`,
        priority: 'high',
        relatedTimetable: classItem._id
      }));

      await Notification.insertMany(studentNotifications);
    }
  } catch (error) {
    console.error('Error sending no substitute notification:', error);
  }
};

// Get teacher availability for a date range
router.get('/availability/:teacherId', authenticateToken, async (req, res) => {
  try {
    const { teacherId } = req.params;
    const { startDate, endDate } = req.query;

    let query = { teacher: teacherId };
    
    if (startDate && endDate) {
      query.date = {
        $gte: new Date(startDate),
        $lte: new Date(endDate)
      };
    }

    const availability = await TeacherAvailability.find(query)
      .populate('teacher', 'firstName lastName employeeId')
      .sort({ date: 1 });

    res.json({ availability });
  } catch (error) {
    console.error('Get availability error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Get workload for teachers
router.get('/workload', authenticateToken, async (req, res) => {
  try {
    const user = await User.findById(req.user.userId);
    if (user.role !== 'admin') {
      return res.status(403).json({ message: 'Access denied' });
    }

    const teachers = await User.find({ 
      role: 'teacher', 
      isActive: true 
    }).select('firstName lastName employeeId department');

    const workloadData = [];

    for (const teacher of teachers) {
      const classes = await Timetables.find({
        teacher: teacher._id,
        isActive: true
      }).populate('subject', 'name code credits');

      const totalHours = classes.length * 1; // Assuming 1 hour per class
      const totalCredits = classes.reduce((sum, cls) => sum + (cls.subject.credits || 0), 0);
      const subjects = [...new Set(classes.map(cls => cls.subject.name))];

      workloadData.push({
        teacher: {
          id: teacher._id,
          name: `${teacher.firstName} ${teacher.lastName}`,
          employeeId: teacher.employeeId,
          department: teacher.department
        },
        totalClasses: classes.length,
        totalHours,
        totalCredits,
        subjects: subjects.length,
        subjectList: subjects
      });
    }

    res.json({ workloadData });
  } catch (error) {
    console.error('Get workload error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Assign subjects to teacher
router.post('/assign-subjects', authenticateToken, [
  body('teacherId').isMongoId().withMessage('Valid teacher ID required'),
  body('subjectIds').isArray().withMessage('Subject IDs array required')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { teacherId, subjectIds } = req.body;

    const user = await User.findById(req.user.userId);
    if (user.role !== 'admin') {
      return res.status(403).json({ message: 'Access denied' });
    }

    const teacher = await User.findById(teacherId);
    if (!teacher || teacher.role !== 'teacher') {
      return res.status(404).json({ message: 'Teacher not found' });
    }

    teacher.subjects = subjectIds;
    await teacher.save();

    res.json({ message: 'Subjects assigned successfully' });
  } catch (error) {
    console.error('Assign subjects error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

module.exports = router;
