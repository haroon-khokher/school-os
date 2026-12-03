import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { api, errorMessage } from "../api/client";
import { useAuth } from "../auth/useAuth";
import { Badge, Button, Card, Field, Input, Notice, PageHeader } from "../ui";

const schema = z.object({
  currentPassword: z.string().min(1, "Enter your current password"),
  newPassword: z.string().min(8, "At least 8 characters").regex(/[A-Za-z]/, "Needs a letter").regex(/\d/, "Needs a number"),
  confirm: z.string(),
}).refine((v) => v.newPassword === v.confirm, { path: ["confirm"], message: "Passwords do not match" });

export default function SettingsPage() {
  const { user } = useAuth();
  const [done, setDone] = useState(false);
  const { register, handleSubmit, reset, formState: { errors } } = useForm({ resolver: zodResolver(schema) });
  const change = useMutation({
    mutationFn: (v) => api.post("/auth/change-password", { currentPassword: v.currentPassword, newPassword: v.newPassword }),
    onSuccess: () => { setDone(true); reset(); },
  });

  return (
    <>
      <PageHeader title="Settings" />
      <div className="grid max-w-3xl gap-6">
        <Card title="Your account">
          <p className="text-lg font-semibold">{user.name}</p>
          <p className="mt-1 text-sm text-slate-500">{user.email || user.username}</p>
          <div className="mt-3"><Badge tone="blue">{user.role}</Badge></div>
        </Card>
        <Card title="Change password">
          <form onSubmit={handleSubmit((v) => { setDone(false); change.mutate(v); })} className="space-y-4" noValidate>
            <Field label="Current password" error={errors.currentPassword?.message}><Input type="password" autoComplete="current-password" {...register("currentPassword")} /></Field>
            <Field label="New password" error={errors.newPassword?.message}><Input type="password" autoComplete="new-password" {...register("newPassword")} /></Field>
            <Field label="Confirm new password" error={errors.confirm?.message}><Input type="password" autoComplete="new-password" {...register("confirm")} /></Field>
            {change.isError && <Notice tone="red">{errorMessage(change.error)}</Notice>}
            {done && <Notice tone="green">Password changed.</Notice>}
            <Button type="submit" loading={change.isPending}>Update password</Button>
          </form>
        </Card>
      </div>
    </>
  );
}
