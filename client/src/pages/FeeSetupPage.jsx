import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, errorMessage, fetchList } from "../api/client";
import { useClasses } from "../api/hooks";
import { monthLabel, rs, thisMonth } from "../lib/format";
import { Badge, Button, Card, EmptyState, Input, Notice, PageHeader, QueryBoundary, Select, Table } from "../ui";

function FeeHeads() {
  const queryClient = useQueryClient();
  const classes = useClasses().data?.data || [];
  const query = useQuery({ queryKey: ["fee-heads"], queryFn: () => fetchList("/fees/fee-heads") });
  const [form, setForm] = useState({ name: "", classId: "", amount: "" });
  const [editing, setEditing] = useState(null); // { id, amount }
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["fee-heads"] });

  const add = useMutation({
    mutationFn: () => api.post("/fees/fee-heads", { name: form.name, classId: form.classId || null, amount: Number(form.amount) }),
    onSuccess: () => { setForm({ name: "", classId: "", amount: "" }); refresh(); },
  });
  const update = useMutation({
    mutationFn: ({ head, patch }) => api.put(`/fees/fee-heads/${head._id}`, { name: head.name, classId: head.classId?._id || null, amount: head.amount, active: head.active, ...patch }),
    onSuccess: () => { setEditing(null); refresh(); },
  });

  return (
    <Card title="Fee heads" className="mb-6">
      <p className="mb-4 text-sm text-slate-500">Monthly charges added to every voucher. Leave class empty to charge all classes. Changes apply to vouchers issued from now on; vouchers already issued keep the amounts they were issued with.</p>
      <div className="mb-5 grid gap-3 sm:grid-cols-4">
        <Input placeholder="Fee name e.g. Library Fee" value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
        <Select value={form.classId} onChange={(e) => setForm((f) => ({ ...f, classId: e.target.value }))}><option value="">All classes</option>{classes.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}</Select>
        <Input type="number" placeholder="Amount (Rs)" value={form.amount} onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value }))} />
        <Button onClick={() => add.mutate()} loading={add.isPending} disabled={!form.name || !form.amount}>Add fee head</Button>
      </div>
      {(add.isError || update.isError) && <div className="mb-4"><Notice tone="red">{errorMessage(add.error || update.error)}</Notice></div>}
      <QueryBoundary query={query} isEmpty={(d) => d.data.length === 0} empty={<EmptyState title="No fee heads" />}>
        {(d) => (
          <Table rows={d.data} columns={[
            { header: "Fee", cell: (h) => <b>{h.name}</b> }, { header: "Applies to", cell: (h) => h.classId?.name || "All classes" },
            { header: "Amount", align: "right", cell: (h) => (editing?.id === h._id
              ? <span className="flex justify-end gap-2"><Input type="number" className="!w-28 !py-1" value={editing.amount} onChange={(e) => setEditing({ id: h._id, amount: e.target.value })} /><Button onClick={() => update.mutate({ head: h, patch: { amount: Number(editing.amount) } })}>Save</Button></span>
              : <button type="button" className="font-semibold hover:text-blue-600" onClick={() => setEditing({ id: h._id, amount: h.amount })}>{rs(h.amount)}</button>) },
            { header: "Status", cell: (h) => <button type="button" onClick={() => update.mutate({ head: h, patch: { active: !h.active } })}>{h.active ? <Badge tone="green">active</Badge> : <Badge>inactive</Badge>}</button> },
          ]} />
        )}
      </QueryBoundary>
    </Card>
  );
}

function Scholarships() {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["scholarships"], queryFn: () => fetchList("/fees/scholarships") });
  const [form, setForm] = useState({ gr: "", label: "", percent: "", amount: "", validFrom: thisMonth() });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["scholarships"] });

  const add = useMutation({
    mutationFn: async () => {
      const { data } = await fetchList("/students", { search: form.gr, limit: 5 });
      const student = data.find((s) => s.grNumber === form.gr.trim().toUpperCase());
      if (!student) throw new Error("No student has that GR number");
      return api.post("/fees/scholarships", { studentId: student._id, label: form.label, percent: Number(form.percent) || 0, amount: Number(form.amount) || 0, validFrom: form.validFrom });
    },
    onSuccess: () => { setForm((f) => ({ ...f, gr: "", label: "", percent: "", amount: "" })); refresh(); },
  });
  const remove = useMutation({ mutationFn: (id) => api.delete(`/fees/scholarships/${id}`), onSuccess: refresh });
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  return (
    <Card title="Scholarships and concessions">
      <p className="mb-4 text-sm text-slate-500">Give a percentage or a fixed amount off. Sibling discounts (10% of tuition for each additional child of a family) are applied automatically.</p>
      <div className="mb-5 grid gap-3 sm:grid-cols-6">
        <Input placeholder="GR number" value={form.gr} onChange={set("gr")} />
        <Input className="sm:col-span-2" placeholder="Label e.g. Merit scholarship" value={form.label} onChange={set("label")} />
        <Input type="number" placeholder="Percent" value={form.percent} onChange={set("percent")} />
        <Input type="number" placeholder="or Rs amount" value={form.amount} onChange={set("amount")} />
        <Input type="month" value={form.validFrom} onChange={set("validFrom")} />
      </div>
      <Button onClick={() => add.mutate()} loading={add.isPending} disabled={!form.gr || !form.label || !(form.percent || form.amount)}>Add scholarship</Button>
      {(add.isError || remove.isError) && <div className="mt-4"><Notice tone="red">{add.error?.response ? errorMessage(add.error) : add.error?.message || errorMessage(remove.error)}</Notice></div>}
      <div className="mt-5">
        <QueryBoundary query={query} isEmpty={(d) => d.data.length === 0} empty={<EmptyState title="No scholarships" />}>
          {(d) => (
            <Table rows={d.data} columns={[
              { header: "Student", cell: (x) => `${x.studentId?.name} (${x.studentId?.grNumber})` }, { header: "Label", cell: (x) => x.label },
              { header: "Discount", cell: (x) => (x.percent ? `${x.percent}%` : rs(x.amount)) }, { header: "From", cell: (x) => monthLabel(x.validFrom) },
              { header: "", align: "right", cell: (x) => <Button tone="ghost" onClick={() => remove.mutate(x._id)}>Remove</Button> },
            ]} />
          )}
        </QueryBoundary>
      </div>
    </Card>
  );
}

export default function FeeSetupPage() {
  return (<><PageHeader title="Fee setup" subtitle="Fee heads, scholarships and sibling discounts" /><FeeHeads /><Scholarships /></>);
}
