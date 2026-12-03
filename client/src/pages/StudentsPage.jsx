import { useEffect, useMemo, useState } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { api, downloadUrl, errorMessage, fetchList } from "../api/client";
import { useClasses, useSections } from "../api/hooks";
import { useAuth } from "../auth/useAuth";
import { classLabel } from "../lib/format";
import { Button, Card, EmptyState, Field, Input, Modal, Notice, PageHeader, Pagination, QueryBoundary, Select, Table } from "../ui";

const phoneRule = z.string().trim().refine((v) => /^(\+92|92|0)?3\d{9}$/.test(v.replace(/[\s-]/g, "")), "Enter a valid mobile number like 0300-1234567");
const schema = z.object({
  grNumber: z.string().trim().min(1, "GR number is required").max(20),
  name: z.string().trim().min(2, "Name is required"),
  fatherName: z.string().trim().optional(),
  classId: z.string().min(1, "Choose a class"),
  sectionId: z.string().min(1, "Choose a section"),
  guardianName: z.string().trim().optional(),
  guardianPhone: phoneRule,
});

function StudentForm({ student, onClose }) {
  const queryClient = useQueryClient();
  const classes = useClasses().data?.data || [];
  const sectionsData = useSections().data;
  const [serverError, setServerError] = useState("");
  const { register, handleSubmit, control, setValue, formState: { errors } } = useForm({
    resolver: zodResolver(schema),
    defaultValues: student ? {
      grNumber: student.grNumber, name: student.name, fatherName: student.fatherName, classId: student.classId?._id, sectionId: student.sectionId?._id,
      guardianName: student.guardianName, guardianPhone: student.guardianPhone,
    } : {},
  });
  const classId = useWatch({ control, name: "classId" });
  const classSections = useMemo(() => (sectionsData?.data || []).filter((s) => s.classId?._id === classId), [sectionsData, classId]);

  const save = useMutation({
    mutationFn: async (values) => {
      setServerError("");
      if (student) return api.put(`/students/${student._id}`, values);

      try {
        return await api.post("/students", values);
      } catch (err) {
        if (err.response?.status !== 409) throw err;
        const { data } = await api.get("/students/next-gr");
        const corrected = { ...values, grNumber: data.data.grNumber };
        setValue("grNumber", corrected.grNumber, { shouldValidate: true });
        return api.post("/students", corrected);
      }
    },
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["students"] }); onClose(); },
    onError: (err) => setServerError(errorMessage(err)),
  });

  useEffect(() => {
    if (student) return;
    api.get("/students/next-gr")
      .then(({ data }) => setValue("grNumber", data.data.grNumber, { shouldValidate: false }))
      .catch(() => {});
  }, [student, setValue]);

  return (
    <Modal title={student ? "Edit student" : "Admit new student"} onClose={onClose}>
      <form onSubmit={handleSubmit((v) => save.mutate(v))} className="space-y-4" noValidate>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="GR number" error={errors.grNumber?.message}><Input {...register("grNumber")} /></Field>
          <Field label="Student name" error={errors.name?.message}><Input {...register("name")} /></Field>
          <Field label="Father name" error={errors.fatherName?.message}><Input {...register("fatherName")} /></Field>
          <Field label="Guardian name" error={errors.guardianName?.message}><Input {...register("guardianName")} /></Field>
          <Field label="Class" error={errors.classId?.message}>
            <Select {...register("classId", { onChange: () => setValue("sectionId", "") })}><option value="">Select class</option>{classes.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}</Select>
          </Field>
          <Field label="Section" error={errors.sectionId?.message}>
            <Select {...register("sectionId")} disabled={!classId}><option value="">Select section</option>{classSections.map((s) => <option key={s._id} value={s._id}>{s.name}</option>)}</Select>
          </Field>
        </div>
        <Field label="Guardian mobile" error={errors.guardianPhone?.message} hint="Children with the same guardian mobile are treated as siblings for fee discounts."><Input placeholder="0300-1234567" {...register("guardianPhone")} /></Field>
        {serverError && <Notice tone="red">{serverError}</Notice>}
        <div className="flex justify-end gap-2 pt-2"><Button tone="secondary" onClick={onClose}>Cancel</Button><Button type="submit" loading={save.isPending}>{student ? "Save changes" : "Admit student"}</Button></div>
      </form>
    </Modal>
  );
}

function downloadFailedRows(failed) {
  const lines = ["Row,GR No,Name,Reasons", ...failed.map((f) => `${f.row ?? ""},"${f.grNumber ?? ""}","${f.name ?? ""}","${f.errors.join("; ").replace(/"/g, "'")}"`)];
  const url = URL.createObjectURL(new Blob([lines.join("\n")], { type: "text/csv" }));
  Object.assign(document.createElement("a"), { href: url, download: "failed-import-rows.csv" }).click();
  URL.revokeObjectURL(url);
}

function ImportModal({ onClose }) {
  const queryClient = useQueryClient();
  const [file, setFile] = useState(null);
  const upload = useMutation({
    mutationFn: () => { const body = new FormData(); body.append("file", file); return api.post("/students/import", body).then((r) => r.data); },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["students"] }),
  });
  const report = upload.data;

  return (
    <Modal title="Import students from Excel" onClose={onClose} wide>
      <div className="space-y-4">
        <Notice>Use your school's sheet with these columns: GR No, Name, Father Name, Class, Section, Guardian Name, Guardian Phone. <a className="font-semibold underline" href={downloadUrl("/students/import-template")}>Download template</a></Notice>
        <div className="flex flex-wrap items-center gap-3">
          <input type="file" accept=".xlsx,.csv" onChange={(e) => { setFile(e.target.files[0]); upload.reset(); }} className="text-sm" />
          <Button onClick={() => upload.mutate()} disabled={!file} loading={upload.isPending}>Import</Button>
        </div>
        {upload.isError && <Notice tone="red">{errorMessage(upload.error)}</Notice>}
        {report && (
          <div className="space-y-3">
            <Notice tone={report.failedCount ? "amber" : "green"}>{report.imported} of {report.totalRows} rows imported{report.failedCount ? `, ${report.failedCount} rows need fixing` : ""}.</Notice>
            {report.failedCount > 0 && (
              <>
                <Table rows={report.failed} rowKey={(f) => `${f.row}-${f.grNumber}`} columns={[
                  { header: "Row", cell: (f) => f.row ?? "-" }, { header: "GR No", cell: (f) => f.grNumber || "-" }, { header: "Name", cell: (f) => f.name || "-" },
                  { header: "Why it failed", cell: (f) => <ul className="list-disc pl-4 text-rose-600">{f.errors.map((e) => <li key={e}>{e}</li>)}</ul> },
                ]} />
                <Button tone="secondary" onClick={() => downloadFailedRows(report.failed)}>Download failed rows (CSV)</Button>
              </>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}

export default function StudentsPage() {
  const { user } = useAuth();
  const isAdmin = user.role === "admin";
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [classId, setClassId] = useState("");
  const [editing, setEditing] = useState(null);
  const [importing, setImporting] = useState(false);
  const queryClient = useQueryClient();
  const classes = useClasses().data?.data || [];

  const query = useQuery({
    queryKey: ["students", { page, search, classId }],
    queryFn: () => fetchList("/students", { page, limit: 25, search: search || undefined, classId: classId || undefined }),
    placeholderData: keepPreviousData,
  });
  const leave = useMutation({
    mutationFn: (id) => api.delete(`/students/${id}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["students"] }),
  });

  return (
    <>
      <PageHeader
        title="Students"
        subtitle={isAdmin ? "Admissions, profiles and bulk import" : "Students in your classes"}
        actions={isAdmin && <><Button tone="secondary" onClick={() => setImporting(true)}>Import Excel</Button><Button onClick={() => setEditing({})}>Admit student</Button></>}
      />
      <Card>
        <div className="mb-4 flex flex-wrap gap-3">
          <Input className="max-w-xs" placeholder="Search name, GR number or father" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
          {isAdmin && <Select className="max-w-[12rem]" value={classId} onChange={(e) => { setClassId(e.target.value); setPage(1); }}><option value="">All classes</option>{classes.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}</Select>}
        </div>
        <QueryBoundary query={query} isEmpty={(d) => d.data.length === 0} empty={<EmptyState title="No students found" hint="Try a different search." />}>
          {(result) => (
            <>
              <Table rows={result.data} columns={[
                { header: "GR No", cell: (s) => <b>{s.grNumber}</b> },
                { header: "Student", cell: (s) => <>{s.name}<span className="block text-xs text-slate-500">{s.fatherName}</span></> },
                { header: "Class", cell: classLabel },
                { header: "Guardian", cell: (s) => <>{s.guardianName}<span className="block text-xs text-slate-500">{s.guardianPhone}</span></> },
                ...(isAdmin ? [{ header: "", align: "right", cell: (s) => (
                  <div className="flex justify-end gap-2">
                    <Button tone="secondary" onClick={() => setEditing(s)}>Edit</Button>
                    <Button tone="ghost" onClick={() => window.confirm(`Mark ${s.name} as left? Their fee history is kept.`) && leave.mutate(s._id)}>Left school</Button>
                  </div>) }] : []),
              ]} />
              <Pagination pagination={result.pagination} onPage={setPage} />
            </>
          )}
        </QueryBoundary>
      </Card>
      {editing && <StudentForm student={editing._id ? editing : null} onClose={() => setEditing(null)} />}
      {importing && <ImportModal onClose={() => setImporting(false)} />}
    </>
  );
}
