'use strict';

const express = require('express');
const { authenticate } = require('../middleware/authenticate');

const router = express.Router();

router.get('/health', (req, res) => res.json({ status: 'ok' }));
router.use('/auth', require('./auth'));

// Everything below needs a signed-in user; each router then applies its own role rules.
router.use(authenticate);
router.use('/dashboard', require('./dashboard'));
router.use('/users', require('./users'));
router.use('/students', require('./students'));
router.use('/', require('./academic'));
router.use('/attendance', require('./attendance'));
router.use('/fees', require('./fees'));
router.use('/vouchers', require('./vouchers'));
router.use('/payments', require('./payments'));
router.use('/bank', require('./bank'));
router.use('/results', require('./results'));
router.use('/messages', require('./messages'));

module.exports = router;
