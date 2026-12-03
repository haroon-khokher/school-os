import { useState } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, errorMessage, fetchList } from "../api/client";
import { useSections } from "../api/hooks";
import { shortDate } from "../lib/format";
import { Badge, Button, Card, EmptyState, Field, Input, Modal, Notice, PageHeader, Pagination, QueryBoundary, Select, Table } from "../ui";

function CreateAccount({ onClose }) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState({ fullName: "", role: "parent", username: "", phone: "", password: "", grNumbers: "" });
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const create = useMutation({
    mutationFn: () => api.post("/users", {
      fullName: form.fullName, role: form.role, password: form.password,
      username: form.username || undefined, phone: form.phone || undefined,
      grNumbers: ["parent", "student"].includes(form.role) ? form.grNumbers.split(",").map((g) => g.trim()).filter(Boolean) : undefined,
    }),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["accounts"] }); onClose(); },
  });
  const needsChildren = ["parent", "student"].includes(form.role);

  return (
    <Modal title="New account" onClose={onClose}>
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Full name"><Input value={form.fullName} onChange={set("fullName")} /></Field>
          <Field label="Role"><Select value={form.role} onChange={set("role")}><option value="parent">Parent</option><option value="teacher">Teacher</option><option value="student">Student</option><option value="admin">Admin</option></Select></Field>
          <Field label="Username"><Input value={form.username} onChange={set("username")} /></Field>
          <Field label="Mobile (also works to sign in)"><Input placeholder="0300-1234567" value={form.phone} onChange={set("phone")} /></Field>
        </div>
        {needsChildren && <Field label={form.role === "parent" ? "Children's GR numbers" : "Student GR number"} hint={form.role === "parent" ? "Comma separated. Siblings are linked automatically." : undefined}><Input placeholder="GR1001, GR1002" value={form.grNumbers} onChange={set("grNumbers")} /></Field>}
        <Field label="Temporary password" hint="At least 8 characters with a letter and a number. The user can change it in Settings."><Input type="text" value={form.password} onChange={set("password")} /></Field>
        {create.isError && <Notice tone="red">{errorMessage(create.error)}</Notice>}
        <div className="flex justify-end gap-2"><Button tone="secondary" onClick={onClose}>Cancel</Button><Button onClick={() => create.mutate()} loading={create.isPending}>Create account</Button></div>
      </div>
    </Modal>
  );
}

function ClassTeachers() {
  const queryClient = useQueryClient();
  const sections = useSections();
  const teachers = useQuery({ queryKey: ["teachers"], queryFn: () => fetchList("/users", { role: "teacher", limit: 100 }) });
  const assign = useMutation({
    mutationFn: ({ id, teacherId }) => api.patch(`/sections/${id}/teacher`, { teacherId: teacherId || null }),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["sections"] }); },
  });

  return (
    <Card title="Class teachers" className="mb-6">
      <p className="mb-4 text-sm text-slate-500">A teacher can only see and mark the sections assigned to them.</p>
      <QueryBoundary query={sections} isEmpty={(d) => d.data.length === 0}>
        {(d) => (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {d.data.map((s) => (
              <div key={s._id} className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 p-3 text-sm">
                <b>{s.classId?.name} - {s.name}</b>
                <Select className="max-w-[10rem] !py-1.5" value={s.teacherId?._id || ""} onChange={(e) => assign.mutate({ id: s._id, teacherId: e.target.value })}>
                  <option value="">Unassigned</option>{(teachers.data?.data || []).map((t) => <option key={t._id} value={t._id}>{t.fullName}</option>)}
                </Select>
              </div>
            ))}
          </div>
        )}
      </QueryBoundary>
    </Card>
  );
}

export default function AccountsPage() {
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [role, setRole] = useState("");
  const [search, setSearch] = useState("");
  const [creating, setCreating] = useState(false);
  const [resetFor, setResetFor] = useState(null);
  const [newPassword, setNewPassword] = useState("");
  const query = useQuery({ queryKey: ["accounts", role, search, page], queryFn: () => fetchList("/users", { role: role || undefined, search: search || undefined, page, limit: 25 }), placeholderData: keepPreviousData });

  const toggle = useMutation({ mutationFn: (u) => api.patch(`/users/${u._id}/active`, { active: !u.active }), onSuccess: () => queryClient.invalidateQueries({ queryKey: ["accounts"] }) });
  const reset = useMutation({ mutationFn: () => api.post(`/users/${resetFor._id}/reset-password`, { newPassword }), onSuccess: () => { setResetFor(null); setNewPassword(""); } });

  return (
    <>
      <PageHeader title="Accounts" subtitle="Logins for teachers, parents and students" actions={<Button onClick={() => setCreating(true)}>New account</Button>} />
      <ClassTeachers />
      <Card>
        <div className="mb-4 flex flex-wrap gap-3">
          <Input className="max-w-xs" placeholder="Search by name" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
          <Select className="max-w-[10rem]" value={role} onChange={(e) => { setRole(e.target.value); setPage(1); }}><option value="">All roles</option><option value="admin">Admin</option><option value="teacher">Teacher</option><option value="parent">Parent</option><option value="student">Student</option></Select>
        </div>
        {toggle.isError && <div className="mb-3"><Notice tone="red">{errorMessage(toggle.error)}</Notice></div>}
        <QueryBoundary query={query} isEmpty={(d) => d.data.length === 0} empty={<EmptyState title="No accounts found" />}>
          {(d) => (
            <>
              <Table rows={d.data} columns={[
                { header: "Name", cell: (u) => <b>{u.fullName}</b> }, { header: "Role", cell: (u) => <Badge tone="blue">{u.role}</Badge> },
                { header: "Login", cell: (u) => u.username || u.email || u.phone || u.grNumber },
                { header: "Last login", cell: (u) => shortDate(u.lastLoginAt) }, { header: "Status", cell: (u) => (u.active ? <Badge tone="green">active</Badge> : <Badge tone="red">disabled</Badge>) },
                { header: "", align: "right", cell: (u) => <div className="flex justify-end gap-2"><Button tone="secondary" onClick={() => setResetFor(u)}>Reset password</Button><Button tone="ghost" onClick={() => toggle.mutate(u)}>{u.active ? "Disable" : "Enable"}</Button></div> },
              ]} />
              <Pagination pagination={d.pagination} onPage={setPage} />
            </>
          )}
        </QueryBoundary>
      </Card>
      {creating && <CreateAccount onClose={() => setCreating(false)} />}
      {resetFor && (
        <Modal title={`Reset password for ${resetFor.fullName}`} onClose={() => setResetFor(null)}>
          <div className="space-y-4">
            <Field label="New temporary password" hint="The user must change it the next time they sign in."><Input value={newPassword} onChange={(e) => setNewPassword(e.target.value)} /></Field>
            {reset.isError && <Notice tone="red">{errorMessage(reset.error)}</Notice>}
            <div className="flex justify-end gap-2"><Button tone="secondary" onClick={() => setResetFor(null)}>Cancel</Button><Button onClick={() => reset.mutate()} loading={reset.isPending} disabled={newPassword.length < 8}>Reset password</Button></div>
          </div>
        </Modal>
      )}
    </>
  );
}
