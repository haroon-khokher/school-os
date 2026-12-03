import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { fetchList, openPdf } from "../api/client";
import { useAuth } from "../auth/useAuth";
import { classLabel, monthLabel, rs, shortDate } from "../lib/format";
import { Badge, Button, Card, EmptyState, PageHeader, QueryBoundary, StatCard, StatusBadge, Table } from "../ui";

const STATUS_COLORS = { paid: "#10B981", partial: "#F59E0B", unpaid: "#F43F5E" };

function AdminDashboard({ data }) {
  const { kpis, trend, statusBreakdown, attendanceToday, topDefaulters, recentPayments, focusMonth } = data;
  const chart = trend.map((t) => ({ ...t, label: monthLabel(t.month) }));
  const pie = statusBreakdown.filter((s) => s.count > 0);

  return (
    <>
      <PageHeader
        title="Dashboard"
        subtitle={`Fee figures for ${monthLabel(focusMonth)}, the latest billed month`}
        actions={<><Link to="/students"><Button tone="secondary">Add student</Button></Link><Link to="/payments"><Button>Collect fee</Button></Link><Link to="/vouchers"><Button tone="secondary">Issue vouchers</Button></Link></>}
      />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Active students" value={kpis.students.toLocaleString()} />
        <StatCard label="Fees billed" value={rs(kpis.billed)} hint={monthLabel(focusMonth)} tone="bg-[#EAF2FE]" />
        <StatCard label="Fees collected" value={rs(kpis.collected)} hint={`${kpis.collectionRate}% of billed`} tone="bg-[#E7F8F0]" />
        <StatCard label="Outstanding (all months)" value={rs(kpis.totalOutstanding)} hint={`${rs(kpis.overdueOutstanding)} overdue - ${kpis.defaulterCount} defaulters`} tone="bg-[#FFF1F4]" />
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-3">
        <Card title="Fees collected vs billed (12 months)" className="xl:col-span-2">
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chart} margin={{ left: 0, right: 8 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => `${Math.round(v / 1000)}k`} width={44} />
                <Tooltip formatter={(v) => rs(v)} />
                <Legend />
                <Bar dataKey="billed" name="Billed" fill="#BFD4FB" radius={[4, 4, 0, 0]} />
                <Bar dataKey="collected" name="Collected" fill="#2563EB" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card title={`Voucher status - ${monthLabel(focusMonth)}`}>
          {pie.length === 0 ? <EmptyState title="No vouchers yet" hint="Issue this month's vouchers first." /> : (
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={pie} dataKey="count" nameKey="status" innerRadius={62} outerRadius={95} paddingAngle={2}>
                    {pie.map((s) => <Cell key={s.status} fill={STATUS_COLORS[s.status]} />)}
                  </Pie>
                  <Tooltip /><Legend />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-3">
        <Card title="Attendance today">
          <p className="text-4xl font-extrabold text-slate-900">{attendanceToday.marked ? `${attendanceToday.percentage}%` : "-"}</p>
          <p className="mt-1 text-sm text-slate-500">{attendanceToday.marked ? `${attendanceToday.present} of ${attendanceToday.marked} students present` : "No attendance marked yet today"}</p>
          <p className="mt-4 text-sm text-slate-600">Classes marked: <b>{attendanceToday.sectionsMarked}</b> of {attendanceToday.totalSections}</p>
        </Card>

        <Card title="Top defaulters" action={<Link to="/defaulters" className="text-sm font-semibold text-blue-600">View all</Link>} className="xl:col-span-2">
          {topDefaulters.length === 0 ? <EmptyState title="No defaulters" hint="Every overdue voucher is paid." /> : (
            <Table rows={topDefaulters} rowKey={(r) => r.studentId} columns={[
              { header: "Student", cell: (r) => <><b>{r.student?.name}</b><span className="block text-xs text-slate-500">{r.student?.grNumber} - {classLabel(r.student)}</span></> },
              { header: "Overdue vouchers", cell: (r) => r.overdueVouchers },
              { header: "Outstanding", align: "right", cell: (r) => <b className="text-rose-600">{rs(r.outstanding)}</b> },
            ]} />
          )}
        </Card>
      </div>

      <Card title="Recent payments" className="mt-6">
        {recentPayments.length === 0 ? <EmptyState title="No payments yet" /> : (
          <Table rows={recentPayments} columns={[
            { header: "Receipt", cell: (p) => <button type="button" onClick={() => openPdf(`/payments/${p._id}/receipt`)} className="font-semibold text-blue-600 hover:underline">{p.receiptNo}</button> },
            { header: "Student", cell: (p) => `${p.studentId?.name} (${p.studentId?.grNumber})` },
            { header: "Method", cell: (p) => <Badge tone="blue">{p.method}</Badge> },
            { header: "Date", cell: (p) => shortDate(p.paidAt) },
            { header: "Amount", align: "right", cell: (p) => <b>{rs(p.amount)}</b> },
          ]} />
        )}
      </Card>
    </>
  );
}

function TeacherDashboard({ data }) {
  return (
    <>
      <PageHeader title="Dashboard" subtitle={`${data.totalStudents} students in ${data.sections.length} class${data.sections.length === 1 ? "" : "es"} - ${monthLabel(data.month)}`} />
      {data.sections.length === 0 ? <EmptyState title="No classes assigned" hint="Ask the admin to assign you a section." /> : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {data.sections.map((s) => (
            <Card key={s.sectionId} title={`${s.className} - Section ${s.sectionName}`}>
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div><p className="text-slate-500">Students</p><p className="text-2xl font-bold">{s.students}</p></div>
                <div><p className="text-slate-500">Attendance this month</p><p className="text-2xl font-bold">{s.monthAttendancePercentage}%</p></div>
              </div>
              <div className="mt-4 flex items-center justify-between">
                {s.attendanceMarkedToday ? <Badge tone="green">Marked today</Badge> : <Badge tone="amber">Not marked today</Badge>}
                <Link to={`/attendance?section=${s.sectionId}`}><Button>{s.attendanceMarkedToday ? "Review" : "Mark attendance"}</Button></Link>
              </div>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}

function FamilyDashboard({ data, role }) {
  return (
    <>
      <PageHeader title="Dashboard" subtitle={role === "parent" ? "Your children's fees, attendance and results" : "Your fees, attendance and results"}
        actions={data.totalOutstanding > 0 && role === "parent" ? <Link to="/vouchers"><Button>Pay fees online</Button></Link> : null} />
      <div className="grid gap-6 lg:grid-cols-2">
        {data.children.map(({ student, outstanding, overdue, vouchers, attendance, lastResult }) => (
          <Card key={student._id} title={student.name} action={<Badge tone="blue">{classLabel(student)}</Badge>}>
            <p className="-mt-2 mb-4 text-xs text-slate-500">GR {student.grNumber}</p>
            <div className="grid grid-cols-3 gap-3">
              <div className="rounded-xl bg-rose-50 p-3"><p className="text-xs text-slate-500">Fee due</p><p className="text-lg font-bold text-rose-600">{rs(outstanding)}</p>{overdue > 0 && <p className="text-xs text-rose-500">{overdue} overdue</p>}</div>
              <div className="rounded-xl bg-blue-50 p-3"><p className="text-xs text-slate-500">Attendance ({monthLabel(attendance.month)})</p><p className="text-lg font-bold text-blue-700">{attendance.total ? `${attendance.percentage}%` : "-"}</p></div>
              <div className="rounded-xl bg-emerald-50 p-3"><p className="text-xs text-slate-500">Last result</p><p className="text-lg font-bold text-emerald-700">{lastResult ? `${lastResult.grade}` : "-"}</p>{lastResult && <p className="text-xs text-emerald-600">{lastResult.percentage}% - position {lastResult.position}</p>}</div>
            </div>
            <h3 className="mb-2 mt-5 text-sm font-semibold text-slate-700">Recent vouchers</h3>
            <div className="space-y-2">
              {vouchers.map((v) => (
                <div key={v._id} className="flex items-center justify-between rounded-xl border border-slate-100 px-3 py-2 text-sm">
                  <span>{monthLabel(v.month)}<span className="ml-2 text-xs text-slate-400">{v.voucherNo}</span></span>
                  <span className="flex items-center gap-3"><b>{rs(v.remaining)}</b><StatusBadge status={v.status} /></span>
                </div>
              ))}
              {vouchers.length === 0 && <p className="text-sm text-slate-500">No vouchers yet.</p>}
            </div>
          </Card>
        ))}
      </div>
      {data.children.length === 0 && <EmptyState title="No students linked to this account" hint="Ask the school office to link your children." />}
    </>
  );
}

export default function DashboardPage() {
  const { user } = useAuth();
  const query = useQuery({ queryKey: ["dashboard"], queryFn: () => fetchList("/dashboard") });
  return (
    <QueryBoundary query={query}>
      {(data) => user.role === "admin" ? <AdminDashboard data={data} /> : user.role === "teacher" ? <TeacherDashboard data={data} /> : <FamilyDashboard data={data} role={user.role} />}
    </QueryBoundary>
  );
}
