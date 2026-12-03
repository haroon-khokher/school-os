export const rs = (n) => `Rs ${Number(n || 0).toLocaleString("en-PK")}`;

export const shortDate = (value) =>
  value ? new Date(value).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) : "-";

export const monthLabel = (month) => {
  if (!month) return "-";
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" });
};

export const thisMonth = () => new Date().toISOString().slice(0, 7);
export const today = () => new Date().toISOString().slice(0, 10);

/** Previous N months as YYYY-MM, newest first (for month pickers). */
export const recentMonths = (count = 14) => {
  const now = new Date();
  return Array.from({ length: count }, (_, i) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1)).toISOString().slice(0, 7));
};

export const classLabel = (student) => [student?.classId?.name, student?.sectionId?.name].filter(Boolean).join(" - ");
