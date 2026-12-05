import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { Area, AreaChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { fetchList, openPdf } from "../api/client";
import { useAuth } from "../auth/useAuth";
import { classLabel, monthLabel, rs, shortDate } from "../lib/format";
import { Badge, Button, Card, EmptyState, PageHeader, QueryBoundary, StatusBadge, Table } from "../ui";

const STATUS_COLORS = { paid: "#10B981", partial: "#F59E0B", unpaid: "#F43F5E" };

function AdminDashboard({ data }) {
  const { kpis, trend, statusBreakdown, attendanceToday, topDefaulters, recentPayments, focusMonth } = data;
  const { user } = useAuth();
  const chart = trend.map((t) => ({ ...t, label: monthLabel(t.month) }));
  const pie = statusBreakdown.filter((s) => s.count > 0);

  const quickActions = [
    { label: "Add student", detail: "Create a new profile", to: "/students", accent: "bg-[#53389E]" },
    { label: "Collect fee", detail: "Record a payment", to: "/payments", accent: "bg-[#2563EB]" },
    { label: "Issue vouchers", detail: "Generate monthly fees", to: "/vouchers", accent: "bg-[#F472B6]" },
  ];

  return (
    <div className="mx-auto max-w-[1500px]">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-semibold text-[#53389E]">School overview</p>
          <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-slate-900">Good {new Date().getHours() < 12 ? "morning" : new Date().getHours() < 18 ? "afternoon" : "evening"}, {user.name?.split(" ")[0] || "Admin"}</h1>
          <p className="mt-1 text-sm text-slate-500">Here is what is happening across your school today.</p>
        </div>
        <div className="flex items-center gap-2 rounded-2xl border border-slate-200/80 bg-white p-1.5 shadow-sm">
          {["Week", "Month", "Year"].map((period, index) => (
            <button key={period} type="button" className={`rounded-xl px-4 py-2 text-xs font-semibold transition ${index === 1 ? "bg-slate-950 text-white shadow-md" : "text-slate-500 hover:bg-slate-50"}`}>{period}</button>
          ))}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: "Active students", value: kpis.students.toLocaleString(), hint: "Enrolled accounts", color: "bg-[#EEEAF8]", accent: "text-[#53389E]" },
          { label: "Fees billed", value: rs(kpis.billed), hint: monthLabel(focusMonth), color: "bg-[#EDF4FF]", accent: "text-[#2563EB]" },
          { label: "Fees collected", value: rs(kpis.collected), hint: `${kpis.collectionRate}% collection rate`, color: "bg-[#EAF8F3]", accent: "text-[#168B66]" },
          { label: "Outstanding", value: rs(kpis.totalOutstanding), hint: `${kpis.defaulterCount} defaulters`, color: "bg-[#FFF0F5]", accent: "text-[#D94F82]" },
        ].map((item) => (
          <section key={item.label} className={`rounded-[24px] border border-white/70 p-5 ${item.color}`}>
            <p className="text-sm font-semibold text-slate-600">{item.label}</p>
            <p className={`mt-3 text-2xl font-extrabold tracking-tight sm:text-[28px] ${item.accent}`}>{item.value}</p>
            <p className="mt-2 text-xs font-medium text-slate-500">{item.hint}</p>
          </section>
        ))}
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(300px,0.72fr)]">
        <section className="rounded-[28px] border border-slate-200/70 bg-white p-5 shadow-sm sm:p-6">
          <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-extrabold text-slate-900">Collection performance</h2>
              <p className="mt-1 text-xs text-slate-500">Billed and collected fees across the last 12 months</p>
            </div>
            <div className="flex items-center gap-4 text-xs font-semibold text-slate-500">
              <span className="flex items-center gap-2"><i className="h-2.5 w-2.5 rounded-full bg-[#53389E]" />Billed</span>
              <span className="flex items-center gap-2"><i className="h-2.5 w-2.5 rounded-full bg-[#F472B6]" />Collected</span>
            </div>
          </div>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chart} margin={{ left: -12, right: 6, top: 12, bottom: 0 }}>
                <defs>
                  <linearGradient id="billedFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#53389E" stopOpacity={0.22}/><stop offset="100%" stopColor="#53389E" stopOpacity={0.02}/></linearGradient>
                  <linearGradient id="collectedFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#F472B6" stopOpacity={0.28}/><stop offset="100%" stopColor="#F472B6" stopOpacity={0.02}/></linearGradient>
                </defs>
                <CartesianGrid stroke="#EEF0F5" strokeDasharray="4 4" vertical={false} />
                <XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fill: "#94A3B8", fontSize: 11 }} dy={8} />
                <YAxis axisLine={false} tickLine={false} tick={{ fill: "#94A3B8", fontSize: 11 }} tickFormatter={(v) => `${Math.round(v / 1000)}k`} width={44} />
                <Tooltip formatter={(v) => rs(v)} contentStyle={{ borderRadius: 16, border: "1px solid #E2E8F0", boxShadow: "0 12px 30px rgba(15,23,42,.10)" }} />
                <Area type="monotone" dataKey="billed" name="Billed" stroke="#53389E" strokeWidth={2.5} fill="url(#billedFill)" />
                <Area type="monotone" dataKey="collected" name="Collected" stroke="#F472B6" strokeWidth={2.5} fill="url(#collectedFill)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>

        <aside className="rounded-[28px] border border-slate-200/70 bg-white p-5 shadow-sm">
          <div className="mb-4">
            <h2 className="text-lg font-extrabold text-slate-900">Quick actions</h2>
            <p className="mt-1 text-xs text-slate-500">The tasks you use most often</p>
          </div>
          <div className="space-y-3">
            {quickActions.map((action) => (
              <Link key={action.label} to={action.to} className="group flex items-center gap-3 rounded-2xl border border-slate-100 bg-slate-50/70 p-3 transition hover:-translate-y-0.5 hover:border-slate-200 hover:bg-white hover:shadow-md">
                <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-lg font-black text-white ${action.accent}`}>+</span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-bold text-slate-800">{action.label}</span>
                  <span className="mt-0.5 block text-xs text-slate-500">{action.detail}</span>
                </span>
                <span className="text-slate-300 transition group-hover:translate-x-1 group-hover:text-[#53389E]">→</span>
              </Link>
            ))}
          </div>
        </aside>
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-[minmax(0,1.25fr)_minmax(320px,0.75fr)]">
        <section className="rounded-[28px] border border-slate-200/70 bg-white p-5 shadow-sm sm:p-6">
          <div className="mb-4 flex items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-extrabold text-slate-900">Top defaulters</h2>
              <p className="mt-1 text-xs text-slate-500">Highest overdue balances</p>
            </div>
            <Link to="/defaulters" className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50">View all</Link>
          </div>
          {topDefaulters.length === 0 ? <EmptyState title="No defaulters" hint="Every overdue voucher is paid." /> : (
            <div className="space-y-2">
              {topDefaulters.slice(0, 5).map((r, index) => (
                <div key={r.studentId} className="flex items-center gap-3 rounded-2xl border border-slate-100 px-3 py-3">
                  <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#EEEAF8] text-xs font-extrabold text-[#53389E]">{index + 1}</span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold text-slate-800">{r.student?.name}</p>
                    <p className="mt-0.5 text-xs text-slate-500">{r.student?.grNumber} · {classLabel(r.student)}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-extrabold text-[#D94F82]">{rs(r.outstanding)}</p>
                    <p className="mt-0.5 text-xs text-slate-400">{r.overdueVouchers} overdue</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-[28px] border border-slate-200/70 bg-white p-5 shadow-sm sm:p-6">
          <div className="mb-2 flex items-start justify-between">
            <div>
              <h2 className="text-lg font-extrabold text-slate-900">Voucher status</h2>
              <p className="mt-1 text-xs text-slate-500">{monthLabel(focusMonth)}</p>
            </div>
            <span className={`rounded-full px-3 py-1 text-xs font-bold ${attendanceToday.marked ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>{attendanceToday.marked ? `${attendanceToday.percentage}% attendance` : "Attendance pending"}</span>
          </div>
          {pie.length === 0 ? <EmptyState title="No vouchers yet" hint="Issue this month's vouchers first." /> : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={pie} dataKey="count" nameKey="status" innerRadius={58} outerRadius={82} paddingAngle={4} cornerRadius={5}>
                    {pie.map((s) => <Cell key={s.status} fill={STATUS_COLORS[s.status]} />)}
                  </Pie>
                  <Tooltip /><Legend iconType="circle" />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>
      </div>

      <section className="mt-5 rounded-[28px] border border-slate-200/70 bg-white p-5 shadow-sm sm:p-6">
        <div className="mb-4 flex items-start justify-between">
          <div><h2 className="text-lg font-extrabold text-slate-900">Recent payments</h2><p className="mt-1 text-xs text-slate-500">Latest fee transactions</p></div>
          <Link to="/payments" className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50">View payments</Link>
        </div>
        {recentPayments.length === 0 ? <EmptyState title="No payments yet" /> : (
          <Table rows={recentPayments.slice(0, 6)} columns={[
            { header: "Receipt", cell: (p) => <button type="button" onClick={() => openPdf(`/payments/${p._id}/receipt`)} className="font-bold text-[#53389E] hover:underline">{p.receiptNo}</button> },
            { header: "Student", cell: (p) => <><b>{p.studentId?.name}</b><span className="block text-xs text-slate-400">{p.studentId?.grNumber}</span></> },
            { header: "Method", cell: (p) => <Badge tone="blue">{p.method}</Badge> },
            { header: "Date", cell: (p) => shortDate(p.paidAt) },
            { header: "Amount", align: "right", cell: (p) => <b className="text-slate-900">{rs(p.amount)}</b> },
          ]} />
        )}
      </section>
    </div>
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
