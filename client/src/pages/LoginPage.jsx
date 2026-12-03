import { useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { errorMessage } from "../api/client";
import { useAuth } from "../auth/useAuth";
import { IconEye, IconEyeOff } from "../components/Icons";
import { Button, Field, Input, Notice } from "../ui";

const schema = z.object({
  identifier: z.string().trim().min(2, "Enter your email, phone number or GR number"),
  password: z.string().min(1, "Enter your password"),
});

export default function LoginPage() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [remember, setRemember] = useState(true);
  const [forgot, setForgot] = useState(false);
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm({ resolver: zodResolver(schema) });

  if (user) return <Navigate to="/dashboard" replace />;

  const onSubmit = async ({ identifier, password }) => {
    setError("");
    try {
      await login(identifier, password, remember);
      navigate("/dashboard", { replace: true });
    } catch (err) {
      setError(errorMessage(err, "Login failed"));
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F4F5F7] p-4 sm:p-8">
      <div className="grid w-full max-w-5xl overflow-hidden rounded-3xl bg-white shadow-2xl ring-1 ring-slate-900/5 lg:grid-cols-2">
        <div className="relative hidden flex-col justify-between overflow-hidden bg-[#53389E] p-12 text-white lg:flex">
          <div className="absolute -right-20 -top-20 h-72 w-72 rounded-full bg-white/10" />
          <div className="absolute -bottom-24 -left-16 h-80 w-80 rounded-full bg-[#7C5CD6]/40" />
          <div className="relative flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white text-lg font-extrabold text-[#53389E]">S</span>
            <span className="text-lg font-bold tracking-wide">SchoolOS + FeeCollect</span>
          </div>
          <div className="relative">
            <h1 className="text-4xl font-extrabold leading-tight">Admissions, attendance and fees in one place.</h1>
            <p className="mt-4 max-w-sm text-white/75">Vouchers, payments and a ledger that always adds up, with a separate login for admins, teachers, parents and students.</p>
          </div>
          <p className="relative text-sm text-white/60">Campus Public School</p>
        </div>

        <div className="p-8 sm:p-12">
          <h2 className="text-3xl font-bold text-slate-800">Log in</h2>
          <p className="mt-2 text-sm text-slate-500">Welcome back. Please enter your details.</p>

          <form onSubmit={handleSubmit(onSubmit)} className="mt-8 space-y-5" noValidate>
            <Field label="Email or Phone Number or GR Number" error={errors.identifier?.message}>
              <Input autoComplete="username" placeholder="e.g. 0300-1234567" {...register("identifier")} />
            </Field>
            <Field label="Password" error={errors.password?.message}>
              <div className="relative">
                <Input type={showPassword ? "text" : "password"} autoComplete="current-password" placeholder="Enter your password" className="pr-11" {...register("password")} />
                <button type="button" onClick={() => setShowPassword((v) => !v)} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600" aria-label="Show or hide password">
                  {showPassword ? <IconEyeOff className="h-5 w-5" /> : <IconEye className="h-5 w-5" />}
                </button>
              </div>
            </Field>
            <div className="flex items-center justify-between text-sm">
              <label className="flex items-center gap-2 text-slate-600">
                <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} className="h-4 w-4 rounded border-slate-300" />
                Remember for 30 days
              </label>
              <button type="button" onClick={() => setForgot((v) => !v)} className="font-semibold text-[#53389E] hover:underline">Forgot password</button>
            </div>
            {forgot && <Notice tone="amber">Passwords are reset by the school office. Ask the admin to reset yours, then sign in and choose a new one.</Notice>}
            {error && <Notice tone="red">{error}</Notice>}
            <Button type="submit" loading={isSubmitting} className="w-full !bg-[#53389E] py-3 hover:!bg-[#432c82]">Sign in</Button>
          </form>

          <p className="mt-6 text-center text-xs text-slate-400">Accounts are created by the school admin. Parents sign in with the phone number the school has on file.</p>
        </div>
      </div>
    </div>
  );
}
