'use strict';

const express = require('express');
const dashboards = require('../services/dashboardService');

const router = express.Router();

// One endpoint, role-specific payload: each role only ever receives its own slice of the data.
router.get('/', async (req, res) => {
  const { role } = req.user;
  if (role === 'admin') return res.json({ role, ...(await dashboards.adminDashboard()) });
  if (role === 'teacher') return res.json({ role, ...(await dashboards.teacherDashboard(req.user)) });
  return res.json({ role, ...(await dashboards.familyDashboard(req.user)) });
});

module.exports = router;
