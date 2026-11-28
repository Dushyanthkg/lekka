"use client";

import Link from "next/link";
import { useActionState } from "react";
import { signup } from "@/app/actions/auth";
import { Button, Card, ErrorNote, Field, Input, Select } from "@/components/ui";
import { INDIAN_STATES } from "@/lib/gst";

export default function SignupPage() {
  const [state, action, pending] = useActionState(signup, undefined);
  return (
    <Card className="p-6">
      <h1 className="mb-4 text-lg font-semibold">Create your business account</h1>
      <form action={action} className="space-y-4">
        <ErrorNote error={state?.error} />
        <Field label="Business name">
          <Input name="businessName" required placeholder="Sri Lakshmi Distributors" />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="State">
            <Select name="stateCode" required defaultValue="">
              <option value="" disabled>
                Choose…
              </option>
              {INDIAN_STATES.map((s) => (
                <option key={s.code} value={s.code}>
                  {s.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="GSTIN (optional)">
            <Input name="gstin" maxLength={15} className="uppercase" />
          </Field>
        </div>
        <Field label="Your name">
          <Input name="name" required autoComplete="name" />
        </Field>
        <Field label="Email">
          <Input name="email" type="email" required autoComplete="email" />
        </Field>
        <Field label="Password" hint="At least 8 characters">
          <Input name="password" type="password" required minLength={8} autoComplete="new-password" />
        </Field>
        <Button className="w-full" disabled={pending}>
          {pending ? "Creating…" : "Create account"}
        </Button>
      </form>
      <p className="mt-4 text-center text-sm text-slate-500">
        Already have an account?{" "}
        <Link href="/login" className="font-medium text-emerald-700 hover:underline">
          Log in
        </Link>
      </p>
    </Card>
  );
}
