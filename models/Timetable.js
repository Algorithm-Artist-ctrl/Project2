const mongoose = require('mongoose');

const timetableSchema = new mongoose.Schema({
  subject: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Subject',
    required: true
  },
  teacher: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  course: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Course',
    required: true
  },
  day: {
    type: String,
    enum: ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'],
    required: true
  },
  startTime: {
    type: String,
    required: true
  },
  endTime: {
    type: String,
    required: true
  },
  room: {
    type: String,
    required: true
  },
  semester: {
    type: Number,
    required: true
  },
  section: {
    type: String,
    required: true
  },
  isActive: {
    type: Boolean,
    default: true
  },
  replacementTeacher: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },
  isReplacement: {
    type: Boolean,
    default: false
  },
  originalTeacher: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },
  notes: {
    type: String
  }
}, {
  timestamps: true
});

// Index for efficient queries
timetableSchema.index({ day: 1, startTime: 1, room: 1 });
timetableSchema.index({ teacher: 1, day: 1, startTime: 1 });
timetableSchema.index({ course: 1, semester: 1, section: 1 });

module.exports = mongoose.model('Timetable', timetableSchema);
