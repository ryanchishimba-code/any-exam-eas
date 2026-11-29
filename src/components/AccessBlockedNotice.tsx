export function AccessBlockedNotice({
  reason,
}: {
  reason: "suspended";
}) {
  return (
    <div
      className="apple-card mt-10 a11y-banner a11y-banner--error flex-col items-center p-8 text-center"
      data-reason={reason}
    >
      <h2 className="text-xl font-semibold">Account suspended</h2>
      <p className="mt-3 text-sm">
        Your account has been suspended. Contact support if you believe this is an error.
      </p>
    </div>
  );
}
