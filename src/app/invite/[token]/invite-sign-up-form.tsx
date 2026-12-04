"use client";

import { useActionState, useState, type FormEvent } from "react";
import { CircleAlert, CircleCheck } from "lucide-react";
import { acceptInviteAction, type AcceptInviteState } from "@/lib/actions/invites";
import { PASSWORD_MIN_LENGTH, PASSWORDS_DONT_MATCH } from "@/lib/auth/change-password-schema";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PasswordInput } from "@/components/ui/password-input";

export function InviteSignUpForm({ token, email, agency }: { token: string; email: string; agency: string }) {
  const [state, action, pending] = useActionState<AcceptInviteState, FormData>(acceptInviteAction.bind(null, token), undefined);
  // Controlled so the requirement line can follow the typing, and so a refused submit keeps
  // what was typed (React resets uncontrolled fields once a form action returns).
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [tried, setTried] = useState(false);

  const longEnough = password.length >= PASSWORD_MIN_LENGTH;
  // Said once the confirmation is as long as the password (it can't match before), or after a try.
  const mismatch = confirm !== "" && confirm !== password && (tried || confirm.length >= password.length);
  const confirmMissing = tried && longEnough && confirm === "";
  const confirmError = mismatch ? PASSWORDS_DONT_MATCH.error : confirmMissing ? "Confirm your password." : null;

  // The server checks all of this again; this only spares a round trip to be told.
  function onSubmit(e: FormEvent<HTMLFormElement>) {
    setTried(true);
    if (!longEnough || confirm !== password) e.preventDefault();
  }

  return (
    <form action={action} onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="email">Email</Label>
        <Input id="email" value={email} disabled readOnly />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="name">Your name</Label>
        <Input id="name" name="name" autoComplete="name" autoFocus value={name} onChange={(e) => setName(e.target.value)} />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="password">Password</Label>
        <PasswordInput
          id="password"
          name="password"
          autoComplete="new-password"
          aria-describedby="password-rule"
          aria-invalid={tried && !longEnough}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <p
          id="password-rule"
          className={cn(
            "flex items-center gap-1.5 text-xs",
            longEnough ? "text-success-text" : tried ? "text-destructive-text" : "text-muted-foreground",
          )}
        >
          {longEnough ? <CircleCheck className="size-3.5" strokeWidth={1.5} aria-hidden /> : <CircleAlert className="size-3.5" strokeWidth={1.5} aria-hidden />}
          Must be at least {PASSWORD_MIN_LENGTH} characters.
        </p>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="confirmPassword">Confirm password</Label>
        <PasswordInput
          id="confirmPassword"
          name="confirmPassword"
          autoComplete="new-password"
          aria-describedby={confirmError ? "confirm-error" : undefined}
          aria-invalid={confirmError !== null}
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
        />
        {confirmError && (
          <p id="confirm-error" role="alert" className="text-xs text-destructive-text">
            {confirmError}
          </p>
        )}
      </div>
      {state?.error && <p role="alert" className="text-sm text-destructive-text">{state.error}</p>}
      <Button type="submit" disabled={pending} className="mt-2">{pending ? "Creating your account…" : "Create account"}</Button>
      <p className="text-xs text-muted-foreground">You&apos;re joining {agency}.</p>
    </form>
  );
}
