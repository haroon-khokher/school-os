import {
  IconDashboard, IconStudent, IconParent, IconVouchers, IconAcademic, IconCalendar, IconReports, IconSettings, IconCreditCard, IconWhatsApp,
} from "../components/Icons";

/** One navigation table for every role. The server enforces the same rules; this only decides what to show. */
const ALL = [
  { label: "Dashboard", path: "/dashboard", icon: IconDashboard, roles: ["admin", "teacher", "parent", "student"] },
  { label: "Students", path: "/students", icon: IconStudent, roles: ["admin", "teacher"] },
  { label: "Attendance", path: "/attendance", icon: IconCalendar, roles: ["admin", "teacher", "parent", "student"] },
  { label: "Vouchers", path: "/vouchers", icon: IconVouchers, roles: ["admin", "parent", "student"] },
  { label: "Payments", path: "/payments", icon: IconCreditCard, roles: ["admin", "parent"] },
  { label: "Defaulters", path: "/defaulters", icon: IconWhatsApp, roles: ["admin"] },
  { label: "Bank Reconciliation", path: "/reconciliation", icon: IconReports, roles: ["admin"] },
  { label: "Results", path: "/results", icon: IconAcademic, roles: ["admin", "teacher", "parent", "student"] },
  { label: "Fee Setup", path: "/fee-setup", icon: IconVouchers, roles: ["admin"] },
  { label: "Accounts", path: "/accounts", icon: IconParent, roles: ["admin"] },
];

export const navFor = (role) => ALL.filter((item) => item.roles.includes(role));
export const SETTINGS_ITEM = { label: "Settings", path: "/settings", icon: IconSettings };
