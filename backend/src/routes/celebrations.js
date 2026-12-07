const express = require('express');
const router = express.Router();
const CelebrationRsvp = require('../models/CelebrationRsvp');
const { rsvpLimiter } = require('../middleware/rateLimiter');
const { isConnected } = require('../config/db');

/**
 * @route   POST /api/celebrations/rsvp
 * @desc    Submit attendance for the Haldi and/or Sangeeth (Public)
 * @body    { name, attending, haldi, sangeeth, guests, message?, website? }
 * @access  Public
 */
router.post('/rsvp', rsvpLimiter, async (req, res) => {
  try {
    const { name, attending, haldi, sangeeth, guests, message = '', website } = req.body || {};

    // Honeypot: bots fill the hidden 'website' field. Pretend success, store nothing.
    if (website && typeof website === 'string' && website.trim().length > 0) {
      console.warn(`[Bot Detected] Dropping celebration spam submission from IP: ${req.ip}`);
      return res.status(201).json({ success: true, message: 'Attendance received successfully.' });
    }

    if (!name || typeof name !== 'string') {
      return res.status(400).json({ success: false, message: 'Your name is required.' });
    }
    const trimmedName = name.trim();
    if (trimmedName.length < 2 || trimmedName.length > 80) {
      return res.status(400).json({ success: false, message: 'Name must be between 2 and 80 characters.' });
    }

    if (typeof attending !== 'boolean') {
      return res.status(400).json({ success: false, message: 'Attending status must be true or false.' });
    }

    let joinsHaldi = false;
    let joinsSangeeth = false;
    let guestCount = 0;
    if (attending) {
      joinsHaldi = haldi === true;
      joinsSangeeth = sangeeth === true;
      if (!joinsHaldi && !joinsSangeeth) {
        return res.status(400).json({ success: false, message: 'Please choose the Haldi, the Sangeeth, or both.' });
      }
      const parsedGuests = parseInt(guests, 10);
      if (isNaN(parsedGuests) || parsedGuests < 1 || parsedGuests > 10) {
        return res.status(400).json({ success: false, message: 'Number of guests must be between 1 and 10.' });
      }
      guestCount = parsedGuests;
    }

    let trimmedMessage = '';
    if (message && typeof message === 'string') {
      trimmedMessage = message.trim();
      if (trimmedMessage.length > 300) {
        return res.status(400).json({ success: false, message: 'Message cannot exceed 300 characters.' });
      }
    }

    if (!isConnected()) {
      return res.status(503).json({
        success: false,
        message: 'Database is currently connecting. Please try again in a few moments.',
      });
    }

    const rsvp = await CelebrationRsvp.create({
      name: trimmedName,
      attending,
      haldi: joinsHaldi,
      sangeeth: joinsSangeeth,
      guests: guestCount,
      message: trimmedMessage,
    });

    return res.status(201).json({
      success: true,
      message: 'Attendance marked successfully!',
      data: {
        id: rsvp._id,
        name: rsvp.name,
        attending: rsvp.attending,
        haldi: rsvp.haldi,
        sangeeth: rsvp.sangeeth,
        guests: rsvp.guests,
        message: rsvp.message,
        createdAt: rsvp.createdAt,
      },
    });
  } catch (error) {
    console.error('[Celebration RSVP Submission Error]', error);
    return res.status(500).json({
      success: false,
      message: 'An error occurred while saving your attendance. Please try again.',
    });
  }
});

module.exports = router;
