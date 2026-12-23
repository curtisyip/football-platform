/**
 * A password the organiser passes on themselves (A4; decision 0018 §2). It is shown once:
 * the server keeps only its hash.
 */
export function OneTimePassword(props: {
  name: string;
  email: string;
  password: string;
  onDone: () => void;
}) {
  return (
    <div
      role="status"
      className="flex flex-col gap-2 rounded-lg border border-primary/30 bg-secondary p-3 text-sm"
    >
      <p>
        Give <strong>{props.name}</strong> this password to sign in as{" "}
        <strong>{props.email}</strong>. It will not be shown again.
      </p>
      <p>
        <code className="rounded bg-card px-2 py-1 font-mono text-base select-all">
          {props.password}
        </code>
      </p>
      <p>
        <button type="button" className="underline underline-offset-4" onClick={props.onDone}>
          Done
        </button>
      </p>
    </div>
  );
}
