const mongoose = require('mongoose');

const teacherAvailabilitySchema = new mongoose.Schema({
  teacher: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  date: {
    type: Date,
    required: true
  },
  isAvailable: {
    type: Boolean,
    default: true
  },
  reason: {
    type: String,
    enum: ['sick_leave', 'personal_leave', 'conference', 'training', 'other'],
    required: function() {
      return !this.isAvailable;
    }
  },
  description: {
    type: String
  },
  substituteTeachers: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  }],
  isApproved: {
    type: Boolean,
    default: false
  },
  approvedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },
  approvedAt: {
    type: Date
  }
}, {
  timestamps: true
});

// Index for efficient queries
teacherAvailabilitySchema.index({ teacher: 1, date: 1 });
teacherAvailabilitySchema.index({ date: 1, isAvailable: 1 });

module.exports = mongoose.model('TeacherAvailability', teacherAvailabilitySchema);
