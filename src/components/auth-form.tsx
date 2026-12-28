"use client";

import { useEffect, useState, type FormEventHandler, type ReactNode } from "react";

export function AuthForm({
  action,
  children,
  onSubmit,
}: {
  action: string;
  children: ReactNode;
  onSubmit: FormEventHandler<HTMLFormElement>;
}) {
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);

  // The APIs require JSON. Block interaction until the submit handler is ready
  // and keep native submissions out of the query string even if JS fails.
  return (
    <>
      <noscript>Enable JavaScript to use this form.</noscript>
      <form
        className="auth-form"
        method="post"
        action={action}
        inert={!ready}
        onSubmit={onSubmit}
      >
        {children}
      </form>
    </>
  );
}
