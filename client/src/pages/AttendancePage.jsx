import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { api, errorMessage, fetchList } from "../api/client";
import { useSections } from "../api/hooks";
import { useAuth } from "../auth/useAuth";
import { monthLabel, recentMonths, thisMonth, today } from "../lib/format";
import { Badge, Button, Card, EmptyState, Notice, PageHeader, QueryBoundary, Select, Input, Table } from "../ui";

const STATES = [
  { value: "P", label: "Present", active: "bg-emerald-500 text-white", idle: "text-emerald-700 bg-emerald-50" },
  { value: "A", label: "Absent", active: "bg-rose-500 text-white", idle: "text-rose-700 bg-rose-50" },
  { value: "L", label: "Leave", active: "bg-amber-500 text-white", idle: "text-amber-700 bg-amber-50" },
];

const pctTone = (p) => (p >= 90 ? "green" : p >= 75 ? "amber" : "red");

/** One phone-friendly screen to mark a whole class. Remounted (via key) whenever fresh roster data arrives. */
function RosterEditor({ roster, sectionId, date }) {
  const queryClient = useQueryClient();
  const [marks, setMarks] = useState(() => Object.fromEntries(roster.students.map((s) => [s._id, s.status || "P"])));
  const [saved, setSaved] = useState("");

  const save = useMutation({
    mutationFn: () => api.post("/attendance", { sectionId, date, records: Object.entries(marks).map(([studentId, status]) => ({ studentId, status })) }).then((r) => r.data),
    onSuccess: (r) => { setSaved(`Saved: ${r.saved - r.absent} present, ${r.absent} absent.`); queryClient.invalidateQueries({ queryKey: ["roster"] }); },
  });
  const counts = useMemo(() => Object.values(marks).reduce((acc, s) => ({ ...acc, [s]: (acc[s] || 0) + 1 }), {}), [marks]);

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2 text-sm"><Badge tone="green">{counts.P || 0} present</Badge><Badge tone="red">{counts.A || 0} absent</Badge><Badge tone="amber">{counts.L || 0} leave</Badge>{roster.marked && <Badge tone="blue">Already marked - editing</Badge>}</div>
        <Button tone="secondary" onClick={() => setMarks(Object.fromEntries(roster.students.map((s) => [s._id, "P"])))}>Mark all present</Button>
      </div>
      <div className="divide-y divide-slate-100 rounded-xl border border-slate-200/70">
        {roster.students.map((s, i) => (
          <div key={s._id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
            <div><p className="text-sm font-semibold text-slate-800">{i + 1}. {s.name}</p><p className="text-xs text-slate-500">GR {s.grNumber}</p></div>
            <div className="flex gap-1.5">
              {STATES.map((st) => (
                <button key={st.value} type="button" onClick={() => setMarks((m) => ({ ...m, [s._id]: st.value }))}
                  className={`min-w-[4.5rem] rounded-lg px-3 py-2 text-xs font-bold transition ${marks[s._id] === st.value ? st.active : st.idle}`}>{st.label}</button>
              ))}
            </div>
          </div>
        ))}
      </div>
      <div className="sticky bottom-3 mt-4 flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-lg">
        <span className="text-sm">{save.isError ? <span className="text-rose-600">{errorMessage(save.error)}</span> : saved ? <span className="text-emerald-600">{saved}</span> : "Review, then save for the whole class."}</span>
        <Button onClick={() => save.mutate()} loading={save.isPending}>Save attendance</Button>
      </div>
    </>
  );
}

function MarkClass({ sectionId, date }) {
  const query = useQuery({ queryKey: ["roster", sectionId, date], queryFn: () => fetchList("/attendance/roster", { sectionId, date }) });
  return (
    <QueryBoundary query={query} isEmpty={(d) => d.students.length === 0} empty={<EmptyState title="No students in this section" />}>
      {(roster) => <RosterEditor key={`${sectionId}-${date}-${query.dataUpdatedAt}`} roster={roster} sectionId={sectionId} date={date} />}
    </QueryBoundary>
  );
}

function MonthlySummary({ sectionId }) {
  const [month, setMonth] = useState(thisMonth());
  const query = useQuery({ queryKey: ["attendance-summary", sectionId, month], queryFn: () => fetchList("/attendance/summary", { sectionId, month }) });
  return (
    <>
      <div className="mb-4 flex items-center justify-between gap-3">
        <Select className="max-w-[12rem]" value={month} onChange={(e) => setMonth(e.target.value)}>{recentMonths().map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}</Select>
        {query.data && <span className="text-sm text-slate-500">Class average: <b className="text-slate-800">{query.data.classPercentage}%</b></span>}
      </div>
      <QueryBoundary query={query} isEmpty={(d) => d.students.length === 0}>
        {(d) => (
          <Table rows={d.students} columns={[
            { header: "GR No", cell: (s) => s.grNumber }, { header: "Student", cell: (s) => <b>{s.name}</b> },
            { header: "Present", align: "right", cell: (s) => s.present }, { header: "Absent", align: "right", cell: (s) => s.absent },
            { header: "Leave", align: "right", cell: (s) => s.leave },
            { header: "Attendance %", align: "right", cell: (s) => (s.total ? <Badge tone={pctTone(s.percentage)}>{s.percentage}%</Badge> : "-") },
          ]} />
        )}
      </QueryBoundary>
    </>
  );
}

function StaffView({ initialSection }) {
  const sections = useSections();
  const [params, setParams] = useSearchParams();
  const [tab, setTab] = useState("mark");
  const [date, setDate] = useState(today());
  const list = sections.data?.data || [];
  const sectionId = params.get("section") || initialSection || list[0]?._id || "";

  return (
    <Card>
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <Select className="max-w-[14rem]" value={sectionId} onChange={(e) => setParams({ section: e.target.value })}>
          {list.map((s) => <option key={s._id} value={s._id}>{s.classId?.name} - {s.name}</option>)}
        </Select>
        {tab === "mark" && <Input type="date" className="max-w-[11rem]" max={today()} value={date} onChange={(e) => setDate(e.target.value)} />}
        <div className="ml-auto flex rounded-xl bg-slate-100 p-1 text-sm font-semibold">
          {[["mark", "Mark attendance"], ["summary", "Monthly %"]].map(([k, label]) => (
            <button key={k} type="button" onClick={() => setTab(k)} className={`rounded-lg px-3 py-1.5 ${tab === k ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"}`}>{label}</button>
          ))}
        </div>
      </div>
      {!sectionId ? <EmptyState title="No class assigned" hint="Ask the admin to assign you a section." /> : tab === "mark" ? <MarkClass sectionId={sectionId} date={date} /> : <MonthlySummary sectionId={sectionId} />}
    </Card>
  );
}

/** Parent / student view: monthly attendance of each child. */
function FamilyView() {
  const [month, setMonth] = useState(thisMonth());
  const students = useQuery({ queryKey: ["students", "mine"], queryFn: () => fetchList("/students", { limit: 20 }) });
  const [studentId, setStudentId] = useState("");
  const list = students.data?.data || [];
  const current = studentId || list[0]?._id;
  const summary = useQuery({ queryKey: ["attendance-student", current, month], queryFn: () => fetchList(`/attendance/student/${current}`, { month }), enabled: Boolean(current) });

  return (
    <Card>
      <div className="mb-5 flex flex-wrap gap-3">
        {list.length > 1 && <Select className="max-w-[14rem]" value={current} onChange={(e) => setStudentId(e.target.value)}>{list.map((s) => <option key={s._id} value={s._id}>{s.name}</option>)}</Select>}
        <Select className="max-w-[12rem]" value={month} onChange={(e) => setMonth(e.target.value)}>{recentMonths().map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}</Select>
      </div>
      <QueryBoundary query={summary} isEmpty={(d) => d.total === 0} empty={<EmptyState title="No attendance recorded this month" />}>
        {(d) => (
          <>
            <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[["Attendance", `${d.percentage}%`], ["Present", d.present], ["Absent", d.absent], ["Leave", d.leave]].map(([k, v]) => (
                <div key={k} className="rounded-xl bg-slate-50 p-3"><p className="text-xs text-slate-500">{k}</p><p className="text-xl font-bold">{v}</p></div>
              ))}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {d.records.map((r) => <span key={r.date} title={r.date} className={`rounded-lg px-2 py-1 text-xs font-semibold ${r.status === "P" ? "bg-emerald-50 text-emerald-700" : r.status === "A" ? "bg-rose-50 text-rose-700" : "bg-amber-50 text-amber-700"}`}>{r.date.slice(8)} {r.status}</span>)}
            </div>
          </>
        )}
      </QueryBoundary>
    </Card>
  );
}

export default function AttendancePage() {
  const { user } = useAuth();
  const staff = user.role === "admin" || user.role === "teacher";
  return (
    <>
      <PageHeader title="Attendance" subtitle={staff ? "Mark a whole class on one screen and track monthly attendance" : "Monthly attendance"} />
      {staff ? <StaffView /> : <FamilyView />}
      {staff && user.role === "admin" && <div className="mt-4"><Notice>Admins can mark or correct attendance for any class.</Notice></div>}
    </>
  );
}
