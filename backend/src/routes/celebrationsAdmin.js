const express = require('express');
const router = express.Router();
const CelebrationRsvp = require('../models/CelebrationRsvp');
const { requireAdminAuth } = require('../middleware/auth');
const { isConnected } = require('../config/db');

/*
 * Admin endpoints for Haldi & Sangeeth attendance, mounted at /api/admin/celebrations.
 * `event` query: 'haldi' | 'sangeeth' | 'all' (default 'all' = combined).
 */

const EVENTS = ['haldi', 'sangeeth'];
const parseEvent = (value) => (EVENTS.includes(value) ? value : 'all');

const dbUnavailable = (res) =>
  res.status(503).json({
    success: false,
    message: 'Database is currently connecting. Please try again in a few moments.',
  });

router.use(requireAdminAuth);

/**
 * @route   GET /api/admin/celebrations/stats
 * @desc    Combined and per-celebration replies and headcount
 */
router.get('/stats', async (req, res) => {
  try {
    if (!isConnected()) return dbUnavailable(res);

    const [summary] = await CelebrationRsvp.aggregate([
      {
        $group: {
          _id: null,
          totalReplies: { $sum: 1 },
          totalAttending: { $sum: { $cond: ['$attending', 1, 0] } },
          totalDeclined: { $sum: { $cond: ['$attending', 0, 1] } },
          totalHeadcount: { $sum: { $cond: ['$attending', '$guests', 0] } },
          haldiReplies: { $sum: { $cond: [{ $and: ['$attending', '$haldi'] }, 1, 0] } },
          haldiHeadcount: { $sum: { $cond: [{ $and: ['$attending', '$haldi'] }, '$guests', 0] } },
          sangeethReplies: { $sum: { $cond: [{ $and: ['$attending', '$sangeeth'] }, 1, 0] } },
          sangeethHeadcount: { $sum: { $cond: [{ $and: ['$attending', '$sangeeth'] }, '$guests', 0] } },
          bothReplies: { $sum: { $cond: [{ $and: ['$attending', '$haldi', '$sangeeth'] }, 1, 0] } },
          bothHeadcount: { $sum: { $cond: [{ $and: ['$attending', '$haldi', '$sangeeth'] }, '$guests', 0] } },
        },
      },
    ]);

    const s = summary || {};
    const n = (v) => v || 0;
    return res.json({
      success: true,
      data: {
        combined: {
          replies: n(s.totalReplies),
          attending: n(s.totalAttending),
          declined: n(s.totalDeclined),
          headcount: n(s.totalHeadcount),
        },
        haldi: { attending: n(s.haldiReplies), headcount: n(s.haldiHeadcount) },
        sangeeth: { attending: n(s.sangeethReplies), headcount: n(s.sangeethHeadcount) },
        both: { attending: n(s.bothReplies), headcount: n(s.bothHeadcount) },
      },
    });
  } catch (error) {
    console.error('[Celebration Stats Error]', error);
    return res.status(500).json({ success: false, message: 'Failed to retrieve stats.' });
  }
});

/**
 * @route   GET /api/admin/celebrations/rsvps
 * @desc    All Haldi & Sangeeth replies (newest first), each flagged if the name repeats.
 *          With ?event=haldi|sangeeth only guests attending that celebration are returned.
 */
router.get('/rsvps', async (req, res) => {
  try {
    if (!isConnected()) return dbUnavailable(res);

    const event = parseEvent(req.query.event);
    const query = event === 'all' ? {} : { attending: true, [event]: true };
    const rsvps = await CelebrationRsvp.find(query).sort({ createdAt: -1 }).lean();

    const nameCounts = {};
    rsvps.forEach((r) => {
      const key = r.name.toLowerCase().trim();
      nameCounts[key] = (nameCounts[key] || 0) + 1;
    });

    const data = rsvps.map((r) => ({ ...r, isDuplicate: nameCounts[r.name.toLowerCase().trim()] > 1 }));
    return res.json({ success: true, count: data.length, data });
  } catch (error) {
    console.error('[Celebration List Error]', error);
    return res.status(500).json({ success: false, message: 'Failed to fetch replies.' });
  }
});

/**
 * @route   DELETE /api/admin/celebrations/rsvps/:id
 */
router.delete('/rsvps/:id', async (req, res) => {
  try {
    if (!isConnected()) return dbUnavailable(res);

    const deleted = await CelebrationRsvp.findByIdAndDelete(req.params.id);
    if (!deleted) {
      return res.status(404).json({ success: false, message: 'Reply not found.' });
    }
    return res.json({
      success: true,
      message: `Reply from "${deleted.name}" was successfully removed.`,
      data: { id: deleted._id },
    });
  } catch (error) {
    console.error('[Celebration Delete Error]', error);
    return res.status(500).json({ success: false, message: 'Failed to delete reply.' });
  }
});

/**
 * @route   GET /api/admin/celebrations/export.csv?event=haldi|sangeeth|all
 * @desc    CSV of replies. For a single celebration, only guests attending it.
 */
router.get('/export.csv', async (req, res) => {
  try {
    if (!isConnected()) return dbUnavailable(res);

    const event = parseEvent(req.query.event);
    const query = event === 'all' ? {} : { attending: true, [event]: true };
    const rsvps = await CelebrationRsvp.find(query).sort({ createdAt: -1 }).lean();

    // Quote every field and neutralise spreadsheet formulas (=, +, -, @)
    const cell = (val) => {
      if (val === null || val === undefined) return '""';
      let str = String(val).replace(/"/g, '""');
      if (/^[=+\-@]/.test(str)) str = `'${str}`;
      return `"${str}"`;
    };
    const yesNo = (v) => (v ? 'Yes' : 'No');

    const rows = [['Name', 'Attending', 'Haldi', 'Sangeeth', 'Guests', 'Message', 'Submitted At (UTC)'].join(',')];
    rsvps.forEach((r) => {
      rows.push(
        [
          cell(r.name),
          cell(yesNo(r.attending)),
          cell(yesNo(r.attending && r.haldi)),
          cell(yesNo(r.attending && r.sangeeth)),
          cell(r.guests),
          cell(r.message || ''),
          cell(new Date(r.createdAt).toISOString()),
        ].join(',')
      );
    });

    const label = event === 'all' ? 'haldi-sangeeth' : event;
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${label}-attendance-${new Date().toISOString().slice(0, 10)}.csv"`);
    // UTF-8 BOM so Excel shows Malayalam / Unicode names correctly
    return res.send('﻿' + rows.join('\r\n'));
  } catch (error) {
    console.error('[Celebration CSV Export Error]', error);
    return res.status(500).json({ success: false, message: 'Failed to export CSV.' });
  }
});

module.exports = router;
