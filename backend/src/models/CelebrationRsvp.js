const mongoose = require('mongoose');

/**
 * Attendance replies for the pre-wedding celebrations (Haldi & Sangeeth, Friday 11 December 2026).
 * Kept in its own collection so the wedding RSVPs (Rsvp model) are never affected.
 * A guest who accepts picks one or both celebrations; `guests` is their party size (including themselves).
 */
const celebrationRsvpSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Name is required'],
      trim: true,
      minlength: [2, 'Name must be at least 2 characters long'],
      maxlength: [80, 'Name cannot exceed 80 characters'],
    },
    attending: {
      type: Boolean,
      required: [true, 'Attending status is required'],
    },
    haldi: {
      type: Boolean,
      default: false,
    },
    sangeeth: {
      type: Boolean,
      default: false,
    },
    guests: {
      type: Number,
      required: true,
      default: 0,
      min: [0, 'Guest count cannot be negative'],
      max: [10, 'Maximum 10 guests allowed'],
    },
    message: {
      type: String,
      trim: true,
      maxlength: [300, 'Message cannot exceed 300 characters'],
      default: '',
    },
    createdAt: {
      type: Date,
      default: Date.now,
      index: true,
    },
  },
  {
    timestamps: true,
    collection: 'celebrationrsvps',
  }
);

celebrationRsvpSchema.index({ attending: 1, haldi: 1, sangeeth: 1, createdAt: -1 });

module.exports = mongoose.model('CelebrationRsvp', celebrationRsvpSchema);
