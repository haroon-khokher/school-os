'use strict';

/** School-wide business rules. Change here, not inside services. */
module.exports = {
  SCHOOL_NAME: 'Campus Public School',
  DUE_DAY: 10,                    // monthly vouchers are due on the 10th
  LATE_FEE_AMOUNT: 500,           // flat Rs added when the base fee is not cleared by the due date
  SIBLING_DISCOUNT_PERCENT: 10,   // off the tuition head for every sibling after the first (by GR number)
  TUITION_HEAD: 'Tuition Fee',
  PAYMENT_METHODS: ['cash', 'bank', 'jazzcash', 'easypaisa'],
  WALLET_METHODS: ['jazzcash', 'easypaisa'],
  ROLES: ['admin', 'teacher', 'parent', 'student'],
  GRADE_SCALE: [
    { min: 90, grade: 'A+' },
    { min: 80, grade: 'A' },
    { min: 70, grade: 'B' },
    { min: 60, grade: 'C' },
    { min: 50, grade: 'D' },
    { min: 0, grade: 'F' },
  ],
  CLASS_NAMES: ['Playgroup', 'Nursery', 'Prep', 'Class 1', 'Class 2', 'Class 3', 'Class 4', 'Class 5',
    'Class 6', 'Class 7', 'Class 8', 'Class 9', 'Class 10'],
};
