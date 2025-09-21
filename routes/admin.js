const express = require('express');
const jwt = require('jsonwebtoken');
const { body, validationResult } = require('express-validator');
const User = require('../models/User');
const Subject = require('../models/Subject');
const Course = require('../models/Course');
const Timetables = require('../models/Timetable');
const Notification = require('../models/Notification');
const config = require('../config');

const router = express.Router();

// Middleware to verify JWT token and admin role
const authenticateAdmin = async (req, res, next) => {
  const token = req.header('Authorization')?.replace('Bearer ', '');
  if (!token) {
    return res.status(401).json({ message: 'Access denied. No token provided.' });
  }

  try {
    const decoded = jwt.verify(token, config.JWT_SECRET);
    const user = await User.findById(decoded.userId);
    
    if (!user || user.role !== 'admin') {
      return res.status(403).json({ message: 'Access denied. Admin role required.' });
    }
    
    req.user = decoded;
    next();
  } catch (error) {
    res.status(400).json({ message: 'Invalid token.' });
  }
};

// Dashboard statistics
router.get('/dashboard', authenticateAdmin, async (req, res) => {
  try {
    const totalUsers = await User.countDocuments({ isActive: true });
    const totalTeachers = await User.countDocuments({ role: 'teacher', isActive: true });
    const totalStudents = await User.countDocuments({ role: 'student', isActive: true });
    const totalSubjects = await Subject.countDocuments({ isActive: true });
    const totalCourses = await Course.countDocuments({ isActive: true });
    const totalClasses = await Timetables.countDocuments({ isActive: true });
    const unreadNotifications = await Notification.countDocuments({ isRead: false });

    // Recent activity
    const recentUsers = await User.find({ isActive: true })
      .sort({ createdAt: -1 })
      .limit(5)
      .select('firstName lastName email role createdAt');

    const recentClasses = await Timetables.find({ isActive: true })
      .populate('subject', 'name')
      .populate('teacher', 'firstName lastName')
      .populate('course', 'name')
      .sort({ createdAt: -1 })
      .limit(5);

    // Department statistics
    const departmentStats = await User.aggregate([
      { $match: { isActive: true } },
      { $group: { _id: '$department', count: { $sum: 1 } } },
      { $sort: { count: -1 } }
    ]);

    res.json({
      statistics: {
        totalUsers,
        totalTeachers,
        totalStudents,
        totalSubjects,
        totalCourses,
        totalClasses,
        unreadNotifications
      },
      recentActivity: {
        users: recentUsers,
        classes: recentClasses
      },
      departmentStats
    });
  } catch (error) {
    console.error('Dashboard error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Create subject
router.post('/subjects', authenticateAdmin, [
  body('name').trim().isLength({ min: 2 }).withMessage('Subject name required'),
  body('code').trim().isLength({ min: 2 }).withMessage('Subject code required'),
  body('department').trim().isLength({ min: 2 }).withMessage('Department required'),
  body('credits').isInt({ min: 1, max: 6 }).withMessage('Valid credits required'),
  body('semester').isInt({ min: 1, max: 8 }).withMessage('Valid semester required')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { name, code, department, credits, semester, description, prerequisites } = req.body;

    const subject = new Subject({
      name,
      code: code.toUpperCase(),
      department,
      credits,
      semester,
      description,
      prerequisites: prerequisites || []
    });

    await subject.save();

    res.status(201).json({
      message: 'Subject created successfully',
      subject
    });
  } catch (error) {
    console.error('Create subject error:', error);
    if (error.code === 11000) {
      res.status(400).json({ message: 'Subject code already exists' });
    } else {
      res.status(500).json({ message: 'Server error' });
    }
  }
});

// Create course
router.post('/courses', authenticateAdmin, [
  body('name').trim().isLength({ min: 2 }).withMessage('Course name required'),
  body('code').trim().isLength({ min: 2 }).withMessage('Course code required'),
  body('department').trim().isLength({ min: 2 }).withMessage('Department required'),
  body('duration').isInt({ min: 1, max: 5 }).withMessage('Valid duration required')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { name, code, department, duration, subjects } = req.body;

    const course = new Course({
      name,
      code: code.toUpperCase(),
      department,
      duration,
      subjects: subjects || []
    });

    await course.save();

    res.status(201).json({
      message: 'Course created successfully',
      course
    });
  } catch (error) {
    console.error('Create course error:', error);
    if (error.code === 11000) {
      res.status(400).json({ message: 'Course code already exists' });
    } else {
      res.status(500).json({ message: 'Server error' });
    }
  }
});

// Get all subjects
router.get('/subjects', authenticateAdmin, async (req, res) => {
  try {
    const subjects = await Subject.find({ isActive: true })
      .populate('prerequisites', 'name code')
      .sort({ department: 1, semester: 1, name: 1 });

    res.json({ subjects });
  } catch (error) {
    console.error('Get subjects error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Get all courses
router.get('/courses', authenticateAdmin, async (req, res) => {
  try {
    const courses = await Course.find({ isActive: true })
      .populate('subjects', 'name code')
      .sort({ department: 1, name: 1 });

    res.json({ courses });
  } catch (error) {
    console.error('Get courses error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Update subject
router.put('/subjects/:id', authenticateAdmin, [
  body('name').optional().trim().isLength({ min: 2 }),
  body('code').optional().trim().isLength({ min: 2 }),
  body('credits').optional().isInt({ min: 1, max: 6 }),
  body('semester').optional().isInt({ min: 1, max: 8 })
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { id } = req.params;
    const updates = req.body;

    if (updates.code) {
      updates.code = updates.code.toUpperCase();
    }

    const subject = await Subject.findByIdAndUpdate(
      id,
      updates,
      { new: true, runValidators: true }
    );

    if (!subject) {
      return res.status(404).json({ message: 'Subject not found' });
    }

    res.json({
      message: 'Subject updated successfully',
      subject
    });
  } catch (error) {
    console.error('Update subject error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Update course
router.put('/courses/:id', authenticateAdmin, [
  body('name').optional().trim().isLength({ min: 2 }),
  body('code').optional().trim().isLength({ min: 2 }),
  body('duration').optional().isInt({ min: 1, max: 5 })
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { id } = req.params;
    const updates = req.body;

    if (updates.code) {
      updates.code = updates.code.toUpperCase();
    }

    const course = await Course.findByIdAndUpdate(
      id,
      updates,
      { new: true, runValidators: true }
    );

    if (!course) {
      return res.status(404).json({ message: 'Course not found' });
    }

    res.json({
      message: 'Course updated successfully',
      course
    });
  } catch (error) {
    console.error('Update course error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Delete subject
router.delete('/subjects/:id', authenticateAdmin, async (req, res) => {
  try {
    const { id } = req.params;

    // Check if subject is being used in timetables
    const timetableCount = await Timetables.countDocuments({ subject: id, isActive: true });
    if (timetableCount > 0) {
      return res.status(400).json({ 
        message: 'Cannot delete subject. It is being used in active timetables.' 
      });
    }

    const subject = await Subject.findByIdAndUpdate(
      id,
      { isActive: false },
      { new: true }
    );

    if (!subject) {
      return res.status(404).json({ message: 'Subject not found' });
    }

    res.json({ message: 'Subject deleted successfully' });
  } catch (error) {
    console.error('Delete subject error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Delete course
router.delete('/courses/:id', authenticateAdmin, async (req, res) => {
  try {
    const { id } = req.params;

    // Check if course is being used
    const timetableCount = await Timetables.countDocuments({ course: id, isActive: true });
    const studentCount = await User.countDocuments({ courses: id, isActive: true });
    
    if (timetableCount > 0 || studentCount > 0) {
      return res.status(400).json({ 
        message: 'Cannot delete course. It has active timetables or enrolled students.' 
      });
    }

    const course = await Course.findByIdAndUpdate(
      id,
      { isActive: false },
      { new: true }
    );

    if (!course) {
      return res.status(404).json({ message: 'Course not found' });
    }

    res.json({ message: 'Course deleted successfully' });
  } catch (error) {
    console.error('Delete course error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Get all users with pagination
router.get('/users', authenticateAdmin, async (req, res) => {
  try {
    const { page = 1, limit = 20, role, department, search } = req.query;
    const skip = (page - 1) * limit;

    let query = { isActive: true };
    
    if (role) {
      query.role = role;
    }
    
    if (department) {
      query.department = department;
    }
    
    if (search) {
      query.$or = [
        { firstName: { $regex: search, $options: 'i' } },
        { lastName: { $regex: search, $options: 'i' } },
        { email: { $regex: search, $options: 'i' } },
        { studentId: { $regex: search, $options: 'i' } },
        { employeeId: { $regex: search, $options: 'i' } }
      ];
    }

    const users = await User.find(query)
      .select('-password')
      .populate('subjects', 'name code')
      .populate('courses', 'name code')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(parseInt(limit));

    const total = await User.countDocuments(query);

    res.json({
      users,
      pagination: {
        currentPage: parseInt(page),
        totalPages: Math.ceil(total / limit),
        totalUsers: total
      }
    });
  } catch (error) {
    console.error('Get users error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Update user status
router.put('/users/:id/status', authenticateAdmin, [
  body('isActive').isBoolean().withMessage('Active status required')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { id } = req.params;
    const { isActive } = req.body;

    const user = await User.findByIdAndUpdate(
      id,
      { isActive },
      { new: true }
    ).select('-password');

    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    res.json({
      message: `User ${isActive ? 'activated' : 'deactivated'} successfully`,
      user
    });
  } catch (error) {
    console.error('Update user status error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Assign subjects to course
router.post('/courses/:id/subjects', authenticateAdmin, [
  body('subjectIds').isArray().withMessage('Subject IDs array required')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { id } = req.params;
    const { subjectIds } = req.body;

    const course = await Course.findByIdAndUpdate(
      id,
      { subjects: subjectIds },
      { new: true }
    ).populate('subjects', 'name code');

    if (!course) {
      return res.status(404).json({ message: 'Course not found' });
    }

    res.json({
      message: 'Subjects assigned to course successfully',
      course
    });
  } catch (error) {
    console.error('Assign subjects to course error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Get system reports
router.get('/reports', authenticateAdmin, async (req, res) => {
  try {
    const { type, startDate, endDate } = req.query;

    let reports = {};

    if (!type || type === 'overview') {
      // Overview report
      reports.overview = {
        totalUsers: await User.countDocuments({ isActive: true }),
        totalTeachers: await User.countDocuments({ role: 'teacher', isActive: true }),
        totalStudents: await User.countDocuments({ role: 'student', isActive: true }),
        totalClasses: await Timetables.countDocuments({ isActive: true }),
        totalSubjects: await Subject.countDocuments({ isActive: true }),
        totalCourses: await Course.countDocuments({ isActive: true })
      };
    }

    if (!type || type === 'workload') {
      // Workload report
      const teachers = await User.find({ role: 'teacher', isActive: true });
      const workloadData = [];

      for (const teacher of teachers) {
        const classes = await Timetables.countDocuments({
          teacher: teacher._id,
          isActive: true
        });

        workloadData.push({
          teacher: `${teacher.firstName} ${teacher.lastName}`,
          employeeId: teacher.employeeId,
          department: teacher.department,
          totalClasses: classes
        });
      }

      reports.workload = workloadData.sort((a, b) => b.totalClasses - a.totalClasses);
    }

    if (!type || type === 'department') {
      // Department report
      reports.department = await User.aggregate([
        { $match: { isActive: true } },
        {
          $group: {
            _id: '$department',
            totalUsers: { $sum: 1 },
            teachers: { $sum: { $cond: [{ $eq: ['$role', 'teacher'] }, 1, 0] } },
            students: { $sum: { $cond: [{ $eq: ['$role', 'student'] }, 1, 0] } }
          }
        },
        { $sort: { totalUsers: -1 } }
      ]);
    }

    res.json({ reports });
  } catch (error) {
    console.error('Get reports error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

module.exports = router;
