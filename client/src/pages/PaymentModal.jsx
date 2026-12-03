import { useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { api, errorMessage, openPdf } from "../api/client";
import { monthLabel, rs } from "../lib/format";
import { Button, Field, Input, Modal, Notice, Select } from "../ui";

const ALL_METHODS = [["cash", "Cash"], ["bank", "Bank transfer"], ["jazzcash", "JazzCash (sandbox)"], ["easypaisa", "Easypaisa (sandbox)"]];
const WALLETS = ["jazzcash", "easypaisa"];

/** Record a full or partial payment. Admin: any method. Parent: wallet sandbox only (the server enforces this too). */
export default function PaymentModal({ voucher, role, onClose }) {
  const queryClient = useQueryClient();
  const methods = role === "parent" ? ALL_METHODS.filter(([m]) => WALLETS.includes(m)) : ALL_METHODS;
  const idempotencyKey = useMemo(() => crypto.randomUUID(), []); // a double click can never record two payments
  const [done, setDone] = useState(null);

  const schema = useMemo(() => z.object({
    amount: z.coerce.number({ error: "Enter an amount" }).int("Whole rupees only").min(1, "Enter an amount").max(voucher.remaining, `Cannot exceed ${rs(voucher.remaining)}`),
    method: z.string(),
    reference: z.string().trim().max(60).optional(),
    payerMobile: z.string().trim().optional(),
  }).refine((v) => !WALLETS.includes(v.method) || /^(\+92|92|0)?3\d{9}$/.test((v.payerMobile || "").replace(/[\s-]/g, "")), { path: ["payerMobile"], message: "Enter the wallet mobile number" }), [voucher.remaining]);

  const { register, handleSubmit, control, formState: { errors } } = useForm({ resolver: zodResolver(schema), defaultValues: { amount: voucher.remaining, method: methods[0][0] } });
  const method = useWatch({ control, name: "method" });

  const pay = useMutation({
    mutationFn: (v) => api.post("/payments", {
      voucherId: voucher._id, amount: v.amount, method: v.method, idempotencyKey,
      reference: v.reference || undefined, payerMobile: WALLETS.includes(v.method) ? v.payerMobile : undefined,
    }).then((r) => r.data),
    onSuccess: (data) => { setDone(data); queryClient.invalidateQueries(); },
  });

  if (done) {
    return (
      <Modal title="Payment recorded" onClose={onClose}>
        <Notice tone="green">Received {rs(done.payment.amount)}. Remaining on this voucher: <b>{rs(done.ledger.remaining)}</b> ({done.ledger.status}).</Notice>
        <div className="mt-5 flex justify-end gap-2"><Button tone="secondary" onClick={() => openPdf(`/payments/${done.payment._id}/receipt`)}>Open receipt</Button><Button onClick={onClose}>Done</Button></div>
      </Modal>
    );
  }

  return (
    <Modal title={`Pay ${voucher.voucherNo}`} onClose={onClose}>
      <div className="mb-4 rounded-xl bg-slate-50 p-4 text-sm">
        <p className="font-semibold text-slate-800">{voucher.studentId?.name} - {monthLabel(voucher.month)}</p>
        <div className="mt-2 grid grid-cols-3 gap-2 text-xs text-slate-500">
          <span>Payable<b className="block text-sm text-slate-800">{rs(voucher.payable)}</b></span>
          <span>Paid<b className="block text-sm text-slate-800">{rs(voucher.paid)}</b></span>
          <span>Remaining<b className="block text-sm text-rose-600">{rs(voucher.remaining)}</b></span>
        </div>
        {voucher.lateFee > 0 && <p className="mt-2 text-xs text-rose-600">Includes a late fee of {rs(voucher.lateFee)}.</p>}
      </div>
      <form onSubmit={handleSubmit((v) => pay.mutate(v))} className="space-y-4" noValidate>
        <Field label="Amount (Rs)" error={errors.amount?.message} hint="Partial payments are allowed.">
          <Input type="number" inputMode="numeric" {...register("amount")} />
        </Field>
        <Field label="Payment method"><Select {...register("method")}>{methods.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select></Field>
        {WALLETS.includes(method)
          ? <Field label="Wallet mobile number" error={errors.payerMobile?.message} hint="Sandbox: numbers ending in 0000 are declined."><Input placeholder="0300-1234567" {...register("payerMobile")} /></Field>
          : <Field label="Reference (optional)" error={errors.reference?.message}><Input placeholder="Receipt book no. or bank reference" {...register("reference")} /></Field>}
        {pay.isError && <Notice tone="red">{errorMessage(pay.error)}</Notice>}
        <div className="flex justify-end gap-2 pt-2"><Button tone="secondary" onClick={onClose}>Cancel</Button><Button type="submit" loading={pay.isPending}>Record payment</Button></div>
      </form>
    </Modal>
  );
}
