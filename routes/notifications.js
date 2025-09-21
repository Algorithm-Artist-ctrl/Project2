const express = require('express');
const jwt = require('jsonwebtoken');
const { body, validationResult } = require('express-validator');
const Notification = require('../models/Notification');
const User = require('../models/User');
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

// Get user notifications
router.get('/my-notifications', authenticateToken, async (req, res) => {
  try {
    const { page = 1, limit = 20, unreadOnly = false } = req.query;
    const skip = (page - 1) * limit;

    let query = { recipient: req.user.userId };
    if (unreadOnly === 'true') {
      query.isRead = false;
    }

    const notifications = await Notification.find(query)
      .populate('sender', 'firstName lastName')
      .populate('relatedTimetable')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(parseInt(limit));

    const total = await Notification.countDocuments(query);
    const unreadCount = await Notification.countDocuments({ 
      recipient: req.user.userId, 
      isRead: false 
    });

    res.json({
      notifications,
      pagination: {
        currentPage: parseInt(page),
        totalPages: Math.ceil(total / limit),
        totalNotifications: total,
        unreadCount
      }
    });
  } catch (error) {
    console.error('Get notifications error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Mark notification as read
router.put('/:id/read', authenticateToken, async (req, res) => {
  try {
    const { id } = req.params;

    const notification = await Notification.findOne({
      _id: id,
      recipient: req.user.userId
    });

    if (!notification) {
      return res.status(404).json({ message: 'Notification not found' });
    }

    notification.isRead = true;
    await notification.save();

    res.json({ message: 'Notification marked as read' });
  } catch (error) {
    console.error('Mark notification as read error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Mark all notifications as read
router.put('/mark-all-read', authenticateToken, async (req, res) => {
  try {
    await Notification.updateMany(
      { recipient: req.user.userId, isRead: false },
      { isRead: true }
    );

    res.json({ message: 'All notifications marked as read' });
  } catch (error) {
    console.error('Mark all notifications as read error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Delete notification
router.delete('/:id', authenticateToken, async (req, res) => {
  try {
    const { id } = req.params;

    const notification = await Notification.findOne({
      _id: id,
      recipient: req.user.userId
    });

    if (!notification) {
      return res.status(404).json({ message: 'Notification not found' });
    }

    await Notification.findByIdAndDelete(id);

    res.json({ message: 'Notification deleted successfully' });
  } catch (error) {
    console.error('Delete notification error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Send notification to specific users
router.post('/send', authenticateToken, [
  body('recipients').isArray().withMessage('Recipients array required'),
  body('type').isIn(['timetable_change', 'teacher_replacement', 'class_cancelled', 'class_rescheduled', 'general', 'ai_suggestion']).withMessage('Valid notification type required'),
  body('title').trim().isLength({ min: 1 }).withMessage('Title is required'),
  body('message').trim().isLength({ min: 1 }).withMessage('Message is required'),
  body('priority').optional().isIn(['low', 'medium', 'high', 'urgent']),
  body('metadata').optional().isObject()
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { recipients, type, title, message, priority = 'medium', metadata } = req.body;

    // Check if user has permission to send notifications
    const user = await User.findById(req.user.userId);
    if (user.role !== 'admin' && user.role !== 'teacher') {
      return res.status(403).json({ message: 'Access denied' });
    }

    // Validate recipients
    const validRecipients = await User.find({
      _id: { $in: recipients },
      isActive: true
    }).select('_id');

    if (validRecipients.length !== recipients.length) {
      return res.status(400).json({ message: 'Some recipients are invalid' });
    }

    // Create notifications
    const notifications = recipients.map(recipientId => ({
      recipient: recipientId,
      sender: req.user.userId,
      type,
      title,
      message,
      priority,
      metadata
    }));

    const createdNotifications = await Notification.insertMany(notifications);

    // Emit real-time notifications via Socket.IO
    if (req.io) {
      recipients.forEach(recipientId => {
        req.io.to(recipientId.toString()).emit('new-notification', {
          id: createdNotifications.find(n => n.recipient.toString() === recipientId.toString())._id,
          type,
          title,
          message,
          priority,
          createdAt: new Date()
        });
      });
    }

    res.status(201).json({
      message: 'Notifications sent successfully',
      count: createdNotifications.length
    });
  } catch (error) {
    console.error('Send notification error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Send notification to all users in a role
router.post('/send-to-role', authenticateToken, [
  body('role').isIn(['student', 'teacher', 'admin']).withMessage('Valid role required'),
  body('type').isIn(['timetable_change', 'teacher_replacement', 'class_cancelled', 'class_rescheduled', 'general', 'ai_suggestion']).withMessage('Valid notification type required'),
  body('title').trim().isLength({ min: 1 }).withMessage('Title is required'),
  body('message').trim().isLength({ min: 1 }).withMessage('Message is required'),
  body('priority').optional().isIn(['low', 'medium', 'high', 'urgent']),
  body('metadata').optional().isObject()
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { role, type, title, message, priority = 'medium', metadata } = req.body;

    // Check if user has permission to send notifications
    const user = await User.findById(req.user.userId);
    if (user.role !== 'admin') {
      return res.status(403).json({ message: 'Access denied' });
    }

    // Get all users with the specified role
    const recipients = await User.find({
      role,
      isActive: true
    }).select('_id');

    if (recipients.length === 0) {
      return res.status(404).json({ message: 'No users found with the specified role' });
    }

    // Create notifications
    const notifications = recipients.map(user => ({
      recipient: user._id,
      sender: req.user.userId,
      type,
      title,
      message,
      priority,
      metadata
    }));

    const createdNotifications = await Notification.insertMany(notifications);

    // Emit real-time notifications via Socket.IO
    if (req.io) {
      recipients.forEach(recipient => {
        req.io.to(recipient._id.toString()).emit('new-notification', {
          id: createdNotifications.find(n => n.recipient.toString() === recipient._id.toString())._id,
          type,
          title,
          message,
          priority,
          createdAt: new Date()
        });
      });
    }

    res.status(201).json({
      message: 'Notifications sent successfully',
      count: createdNotifications.length,
      role
    });
  } catch (error) {
    console.error('Send notification to role error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Get notification statistics
router.get('/stats', authenticateToken, async (req, res) => {
  try {
    const user = await User.findById(req.user.userId);
    if (user.role !== 'admin') {
      return res.status(403).json({ message: 'Access denied' });
    }

    const totalNotifications = await Notification.countDocuments();
    const unreadNotifications = await Notification.countDocuments({ isRead: false });
    
    const notificationsByType = await Notification.aggregate([
      {
        $group: {
          _id: '$type',
          count: { $sum: 1 }
        }
      }
    ]);

    const notificationsByPriority = await Notification.aggregate([
      {
        $group: {
          _id: '$priority',
          count: { $sum: 1 }
        }
      }
    ]);

    const recentNotifications = await Notification.find()
      .populate('recipient', 'firstName lastName role')
      .populate('sender', 'firstName lastName')
      .sort({ createdAt: -1 })
      .limit(10);

    res.json({
      totalNotifications,
      unreadNotifications,
      notificationsByType,
      notificationsByPriority,
      recentNotifications
    });
  } catch (error) {
    console.error('Get notification stats error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Get unread notification count
router.get('/unread-count', authenticateToken, async (req, res) => {
  try {
    const count = await Notification.countDocuments({
      recipient: req.user.userId,
      isRead: false
    });

    res.json({ unreadCount: count });
  } catch (error) {
    console.error('Get unread count error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

module.exports = router;
