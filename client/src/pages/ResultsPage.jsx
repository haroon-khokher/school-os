import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, errorMessage, fetchList, openPdf } from "../api/client";
import { useClasses, useSections } from "../api/hooks";
import { useAuth } from "../auth/useAuth";
import { Badge, Button, Card, EmptyState, Field, Input, Modal, Notice, PageHeader, QueryBoundary, Select, Table } from "../ui";

const gradeTone = (g) => (g === "F" ? "red" : g === "D" ? "amber" : "green");

function ExamModal({ onClose }) {
  const queryClient = useQueryClient();
  const classes = useClasses().data?.data || [];
  const [form, setForm] = useState({ name: "", term: "", classId: "", date: "" });
  const [subjects, setSubjects] = useState([{ name: "English", total: 100 }, { name: "Maths", total: 100 }]);
  const create = useMutation({
    mutationFn: () => api.post("/results/exams", { ...form, term: form.term || undefined, date: form.date || undefined, subjects: subjects.map((s) => ({ name: s.name, total: Number(s.total) })) }),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["exams"] }); onClose(); },
  });
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const setSubject = (i, k, v) => setSubjects((list) => list.map((s, j) => (j === i ? { ...s, [k]: v } : s)));

  return (
    <Modal title="New exam" onClose={onClose}>
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Exam name"><Input value={form.name} onChange={set("name")} placeholder="Mid-Term Examination" /></Field>
          <Field label="Term / year"><Input value={form.term} onChange={set("term")} placeholder="2026" /></Field>
          <Field label="Class"><Select value={form.classId} onChange={set("classId")}><option value="">Select class</option>{classes.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}</Select></Field>
          <Field label="Date"><Input type="date" value={form.date} onChange={set("date")} /></Field>
        </div>
        <div>
          <p className="mb-2 text-sm font-medium text-slate-700">Subjects and total marks</p>
          {subjects.map((s, i) => (
            <div key={i} className="mb-2 flex gap-2">
              <Input value={s.name} onChange={(e) => setSubject(i, "name", e.target.value)} placeholder="Subject" />
              <Input type="number" className="max-w-[6rem]" value={s.total} onChange={(e) => setSubject(i, "total", e.target.value)} />
              <Button tone="ghost" onClick={() => setSubjects((l) => l.filter((_, j) => j !== i))} disabled={subjects.length === 1}>Remove</Button>
            </div>
          ))}
          <Button tone="secondary" onClick={() => setSubjects((l) => [...l, { name: "", total: 100 }])}>Add subject</Button>
        </div>
        {create.isError && <Notice tone="red">{errorMessage(create.error)}</Notice>}
        <div className="flex justify-end gap-2"><Button tone="secondary" onClick={onClose}>Cancel</Button><Button onClick={() => create.mutate()} loading={create.isPending} disabled={!form.name || !form.classId}>Create exam</Button></div>
      </div>
    </Modal>
  );
}

function MarksEditor({ exam, sheet }) {
  const queryClient = useQueryClient();
  const [values, setValues] = useState(() => Object.fromEntries(sheet.students.map((s) => [s._id, Object.fromEntries(exam.subjects.map((sub) => [sub.name, s.subjects?.find((x) => x.name === sub.name)?.obtained ?? ""]))])));
  const [message, setMessage] = useState("");

  const save = useMutation({
    mutationFn: () => {
      const records = Object.entries(values)
        .filter(([, subj]) => Object.values(subj).every((v) => v !== ""))
        .map(([studentId, subj]) => ({ studentId, subjects: exam.subjects.map((s) => ({ name: s.name, obtained: Number(subj[s.name]) })) }));
      return api.put(`/results/exams/${exam._id}/marks`, { records }).then((r) => r.data);
    },
    onSuccess: (r) => { setMessage(`Saved marks for ${r.saved} students. Grades and positions are updated.`); queryClient.invalidateQueries({ queryKey: ["merit"] }); },
  });
  const total = (id) => exam.subjects.reduce((n, s) => n + (Number(values[id]?.[s.name]) || 0), 0);
  const grand = exam.subjects.reduce((n, s) => n + s.total, 0);

  return (
    <>
      <div className="overflow-x-auto rounded-xl border border-slate-200/70">
        <table className="w-full min-w-[640px] text-sm">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-4 py-3 text-left">Student</th>{exam.subjects.map((s) => <th key={s.name} className="px-2 py-3">{s.name} /{s.total}</th>)}<th className="px-4 py-3 text-right">Total /{grand}</th></tr></thead>
          <tbody className="divide-y divide-slate-100">
            {sheet.students.map((s) => (
              <tr key={s._id}>
                <td className="px-4 py-2"><b>{s.name}</b><span className="block text-xs text-slate-500">GR {s.grNumber}</span></td>
                {exam.subjects.map((sub) => (
                  <td key={sub.name} className="px-2 py-2"><Input type="number" min="0" max={sub.total} className="!px-2 !py-1.5 text-center" value={values[s._id]?.[sub.name] ?? ""} onChange={(e) => setValues((v) => ({ ...v, [s._id]: { ...v[s._id], [sub.name]: e.target.value } }))} /></td>
                ))}
                <td className="px-4 py-2 text-right font-semibold tabular-nums">{total(s._id)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-4 flex items-center justify-between gap-3">
        <span className="text-sm">{save.isError ? <span className="text-rose-600">{errorMessage(save.error)}</span> : <span className="text-emerald-600">{message}</span>}</span>
        <Button onClick={() => save.mutate()} loading={save.isPending}>Save marks</Button>
      </div>
    </>
  );
}

function MarksEntry({ exam, sectionId }) {
  const query = useQuery({ queryKey: ["sheet", exam._id, sectionId], queryFn: () => fetchList(`/results/exams/${exam._id}/sheet`, { sectionId }) });
  return (
    <QueryBoundary query={query} isEmpty={(d) => d.students.length === 0} empty={<EmptyState title="No students in this section" />}>
      {(sheet) => <MarksEditor key={`${exam._id}-${sectionId}-${query.dataUpdatedAt}`} exam={exam} sheet={sheet} />}
    </QueryBoundary>
  );
}

function MeritList({ exam, sectionId }) {
  const query = useQuery({ queryKey: ["merit", exam._id, sectionId], queryFn: () => fetchList(`/results/exams/${exam._id}/results`, { sectionId: sectionId || undefined }) });
  return (
    <QueryBoundary query={query} isEmpty={(d) => d.data.length === 0} empty={<EmptyState title="No marks entered yet" />}>
      {(d) => (
        <Table rows={d.data} columns={[
          { header: "Position", cell: (m) => <b>{m.position}</b> }, { header: "Student", cell: (m) => <>{m.studentId?.name}<span className="block text-xs text-slate-500">GR {m.studentId?.grNumber}</span></> },
          { header: "Marks", align: "right", cell: (m) => `${m.obtained} / ${m.total}` }, { header: "%", align: "right", cell: (m) => `${m.percentage}%` },
          { header: "Grade", cell: (m) => <Badge tone={gradeTone(m.grade)}>{m.grade}</Badge> },
          { header: "", align: "right", cell: (m) => <Button tone="secondary" onClick={() => openPdf(`/results/report-card/${exam._id}/${m.studentId?._id}/pdf`)}>Report card</Button> },
        ]} />
      )}
    </QueryBoundary>
  );
}

function StaffResults() {
  const { user } = useAuth();
  const sections = useSections().data?.data || [];
  const exams = useQuery({ queryKey: ["exams"], queryFn: () => fetchList("/results/exams") });
  const [creating, setCreating] = useState(false);
  const [sectionId, setSectionId] = useState("");
  const [examId, setExamId] = useState("");
  const [tab, setTab] = useState("merit");

  const section = sections.find((s) => s._id === (sectionId || sections[0]?._id));
  const classExams = useMemo(() => (exams.data?.data || []).filter((e) => e.classId?._id === section?.classId?._id), [exams.data, section]);
  const exam = classExams.find((e) => e._id === examId) || classExams[0];

  return (
    <>
      <PageHeader title="Results" subtitle="Marks entry, automatic grades and positions, printable report cards" actions={user.role === "admin" && <Button onClick={() => setCreating(true)}>New exam</Button>} />
      <Card>
        <div className="mb-5 flex flex-wrap items-center gap-3">
          <Select className="max-w-[14rem]" value={section?._id || ""} onChange={(e) => { setSectionId(e.target.value); setExamId(""); }}>{sections.map((s) => <option key={s._id} value={s._id}>{s.classId?.name} - {s.name}</option>)}</Select>
          <Select className="max-w-[16rem]" value={exam?._id || ""} onChange={(e) => setExamId(e.target.value)}>{classExams.map((e) => <option key={e._id} value={e._id}>{e.name} {e.term}</option>)}</Select>
          <div className="ml-auto flex rounded-xl bg-slate-100 p-1 text-sm font-semibold">
            {[["merit", "Merit list"], ["entry", "Enter marks"]].map(([k, l]) => <button key={k} type="button" onClick={() => setTab(k)} className={`rounded-lg px-3 py-1.5 ${tab === k ? "bg-white shadow-sm" : "text-slate-500"}`}>{l}</button>)}
          </div>
        </div>
        {!exam ? <EmptyState title="No exam for this class yet" hint={user.role === "admin" ? "Create one with New exam." : "Ask the admin to create the exam."} />
          : tab === "entry" ? <MarksEntry exam={exam} sectionId={section._id} /> : <MeritList exam={exam} sectionId={section._id} />}
      </Card>
      {creating && <ExamModal onClose={() => setCreating(false)} />}
    </>
  );
}

function FamilyResults() {
  const students = useQuery({ queryKey: ["students", "mine"], queryFn: () => fetchList("/students", { limit: 20 }) });
  const list = students.data?.data || [];
  const [studentId, setStudentId] = useState("");
  const current = studentId || list[0]?._id;
  const results = useQuery({ queryKey: ["student-results", current], queryFn: () => fetchList(`/results/student/${current}`), enabled: Boolean(current) });

  return (
    <>
      <PageHeader title="Results" subtitle="Exam results and printable report cards" />
      <Card>
        {list.length > 1 && <div className="mb-4"><Select className="max-w-[14rem]" value={current} onChange={(e) => setStudentId(e.target.value)}>{list.map((s) => <option key={s._id} value={s._id}>{s.name}</option>)}</Select></div>}
        <QueryBoundary query={results} isEmpty={(d) => d.data.length === 0} empty={<EmptyState title="No results published yet" />}>
          {(d) => (
            <Table rows={d.data} columns={[
              { header: "Exam", cell: (m) => <b>{m.examId?.name} {m.examId?.term}</b> }, { header: "Marks", align: "right", cell: (m) => `${m.obtained} / ${m.total}` },
              { header: "%", align: "right", cell: (m) => `${m.percentage}%` }, { header: "Grade", cell: (m) => <Badge tone={gradeTone(m.grade)}>{m.grade}</Badge> },
              { header: "Position", cell: (m) => m.position }, { header: "", align: "right", cell: (m) => <Button tone="secondary" onClick={() => openPdf(`/results/report-card/${m.examId._id}/${current}/pdf`)}>Report card</Button> },
            ]} />
          )}
        </QueryBoundary>
      </Card>
    </>
  );
}

export default function ResultsPage() {
  const { user } = useAuth();
  return user.role === "admin" || user.role === "teacher" ? <StaffResults /> : <FamilyResults />;
}
