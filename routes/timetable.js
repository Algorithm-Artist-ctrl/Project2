const express = require('express');
const jwt = require('jsonwebtoken');
const { body, validationResult } = require('express-validator');
const Timetables = require('../models/Timetable');
const User = require('../models/User');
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

// Helper function to check for conflicts
const checkConflicts = async (teacherId, day, startTime, endTime, room, excludeId = null) => {
  const query = {
    day,
    isActive: true,
    $or: [
      { teacher: teacherId },
      { room }
    ],
    $and: [
      {
        $or: [
          { startTime: { $lt: endTime }, endTime: { $gt: startTime } }
        ]
      }
    ]
  };

  if (excludeId) {
    query._id = { $ne: excludeId };
  }

  return await Timetables.find(query).populate('teacher subject course');
};

// Helper function to send notifications
const sendNotification = async (recipients, type, title, message, metadata = {}) => {
  const notifications = recipients.map(recipient => ({
    recipient,
    type,
    title,
    message,
    metadata
  }));

  await Notification.insertMany(notifications);
};

// Get timetable for a specific user
router.get('/my-timetable', authenticateToken, async (req, res) => {
  try {
    const user = await User.findById(req.user.userId);
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    let query = { isActive: true };
    
    if (user.role === 'teacher') {
      query.teacher = req.user.userId;
    } else if (user.role === 'student') {
      query.course = { $in: user.courses };
    }

    const timetable = await Timetables.find(query)
      .populate('subject', 'name code')
      .populate('teacher', 'firstName lastName employeeId')
      .populate('course', 'name code')
      .sort({ day: 1, startTime: 1 });

    res.json({ timetable });
  } catch (error) {
    console.error('Get timetable error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Get timetable for a specific course/semester/section
router.get('/course/:courseId/semester/:semester/section/:section', authenticateToken, async (req, res) => {
  try {
    const { courseId, semester, section } = req.params;

    const timetable = await Timetables.find({
      course: courseId,
      semester: parseInt(semester),
      section,
      isActive: true
    })
    .populate('subject', 'name code')
    .populate('teacher', 'firstName lastName employeeId')
    .populate('course', 'name code')
    .sort({ day: 1, startTime: 1 });

    res.json({ timetable });
  } catch (error) {
    console.error('Get course timetable error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Create new timetable entry
router.post('/create', authenticateToken, [
  body('subject').isMongoId().withMessage('Valid subject ID required'),
  body('teacher').isMongoId().withMessage('Valid teacher ID required'),
  body('course').isMongoId().withMessage('Valid course ID required'),
  body('day').isIn(['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']).withMessage('Valid day required'),
  body('startTime').matches(/^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$/).withMessage('Valid start time required (HH:MM)'),
  body('endTime').matches(/^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$/).withMessage('Valid end time required (HH:MM)'),
  body('room').trim().isLength({ min: 1 }).withMessage('Room is required'),
  body('semester').isInt({ min: 1, max: 8 }).withMessage('Valid semester required'),
  body('section').trim().isLength({ min: 1 }).withMessage('Section is required')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { subject, teacher, course, day, startTime, endTime, room, semester, section, notes } = req.body;

    // Check for conflicts
    const conflicts = await checkConflicts(teacher, day, startTime, endTime, room);
    if (conflicts.length > 0) {
      return res.status(400).json({ 
        message: 'Schedule conflict detected',
        conflicts: conflicts.map(c => ({
          type: c.teacher._id.toString() === teacher ? 'teacher' : 'room',
          details: c
        }))
      });
    }

    // Verify teacher can teach the subject
    const teacherUser = await User.findById(teacher);
    if (!teacherUser || !teacherUser.subjects.includes(subject)) {
      return res.status(400).json({ message: 'Teacher is not assigned to this subject' });
    }

    // Create timetable entry
    const timetable = new Timetables({
      subject,
      teacher,
      course,
      day,
      startTime,
      endTime,
      room,
      semester,
      section,
      notes
    });

    await timetable.save();

    // Populate the created timetable
    await timetable.populate([
      { path: 'subject', select: 'name code' },
      { path: 'teacher', select: 'firstName lastName employeeId' },
      { path: 'course', select: 'name code' }
    ]);

    // Send notifications to students in the course
    const students = await User.find({ 
      role: 'student', 
      courses: course 
    }).select('_id');

    if (students.length > 0) {
      await sendNotification(
        students.map(s => s._id),
        'timetable_change',
        'New Class Scheduled',
        `A new class has been scheduled for ${timetable.subject.name} on ${day} at ${startTime}`,
        { timetableId: timetable._id }
      );
    }

    res.status(201).json({
      message: 'Timetable entry created successfully',
      timetable
    });
  } catch (error) {
    console.error('Create timetable error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Update timetable entry
router.put('/:id', authenticateToken, [
  body('startTime').optional().matches(/^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$/),
  body('endTime').optional().matches(/^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$/),
  body('room').optional().trim().isLength({ min: 1 }),
  body('day').optional().isIn(['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'])
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { id } = req.params;
    const updates = req.body;

    const timetable = await Timetables.findById(id);
    if (!timetable) {
      return res.status(404).json({ message: 'Timetable entry not found' });
    }

    // Check for conflicts if time/room/day is being changed
    if (updates.startTime || updates.endTime || updates.room || updates.day) {
      const conflicts = await checkConflicts(
        updates.teacher || timetable.teacher,
        updates.day || timetable.day,
        updates.startTime || timetable.startTime,
        updates.endTime || timetable.endTime,
        updates.room || timetable.room,
        id
      );

      if (conflicts.length > 0) {
        return res.status(400).json({ 
          message: 'Schedule conflict detected',
          conflicts: conflicts.map(c => ({
            type: c.teacher._id.toString() === (updates.teacher || timetable.teacher) ? 'teacher' : 'room',
            details: c
          }))
        });
      }
    }

    // Update timetable
    Object.assign(timetable, updates);
    await timetable.save();

    // Populate the updated timetable
    await timetable.populate([
      { path: 'subject', select: 'name code' },
      { path: 'teacher', select: 'firstName lastName employeeId' },
      { path: 'course', select: 'name code' }
    ]);

    // Send notifications
    const students = await User.find({ 
      role: 'student', 
      courses: timetable.course 
    }).select('_id');

    if (students.length > 0) {
      await sendNotification(
        students.map(s => s._id),
        'timetable_change',
        'Timetable Updated',
        `Your class schedule for ${timetable.subject.name} has been updated`,
        { timetableId: timetable._id }
      );
    }

    res.json({
      message: 'Timetable updated successfully',
      timetable
    });
  } catch (error) {
    console.error('Update timetable error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Delete timetable entry
router.delete('/:id', authenticateToken, async (req, res) => {
  try {
    const { id } = req.params;

    const timetable = await Timetables.findById(id);
    if (!timetable) {
      return res.status(404).json({ message: 'Timetable entry not found' });
    }

    // Soft delete
    timetable.isActive = false;
    await timetable.save();

    // Send notifications
    const students = await User.find({ 
      role: 'student', 
      courses: timetable.course 
    }).select('_id');

    if (students.length > 0) {
      await sendNotification(
        students.map(s => s._id),
        'class_cancelled',
        'Class Cancelled',
        `Your class for ${timetable.subject.name} on ${timetable.day} has been cancelled`,
        { timetableId: timetable._id }
      );
    }

    res.json({ message: 'Timetable entry deleted successfully' });
  } catch (error) {
    console.error('Delete timetable error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Get all timetables (admin only)
router.get('/all', authenticateToken, async (req, res) => {
  try {
    const user = await User.findById(req.user.userId);
    if (user.role !== 'admin') {
      return res.status(403).json({ message: 'Access denied' });
    }

    const timetables = await Timetables.find({ isActive: true })
      .populate('subject', 'name code')
      .populate('teacher', 'firstName lastName employeeId')
      .populate('course', 'name code')
      .sort({ day: 1, startTime: 1 });

    res.json({ timetables });
  } catch (error) {
    console.error('Get all timetables error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Get timetable conflicts
router.get('/conflicts', authenticateToken, async (req, res) => {
  try {
    const user = await User.findById(req.user.userId);
    if (user.role !== 'admin') {
      return res.status(403).json({ message: 'Access denied' });
    }

    const timetables = await Timetables.find({ isActive: true })
      .populate('subject', 'name code')
      .populate('teacher', 'firstName lastName employeeId')
      .populate('course', 'name code');

    const conflicts = [];

    for (let i = 0; i < timetables.length; i++) {
      for (let j = i + 1; j < timetables.length; j++) {
        const t1 = timetables[i];
        const t2 = timetables[j];

        // Check for teacher conflicts
        if (t1.teacher._id.toString() === t2.teacher._id.toString() && 
            t1.day === t2.day &&
            t1.startTime < t2.endTime && t1.endTime > t2.startTime) {
          conflicts.push({
            type: 'teacher',
            teacher: t1.teacher,
            timetables: [t1, t2]
          });
        }

        // Check for room conflicts
        if (t1.room === t2.room && 
            t1.day === t2.day &&
            t1.startTime < t2.endTime && t1.endTime > t2.startTime) {
          conflicts.push({
            type: 'room',
            room: t1.room,
            timetables: [t1, t2]
          });
        }
      }
    }

    res.json({ conflicts });
  } catch (error) {
    console.error('Get conflicts error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

module.exports = router;
