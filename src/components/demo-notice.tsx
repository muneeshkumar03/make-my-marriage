import { isDemoMode } from "@/infrastructure/config";

export function DemoNotice() {
  if (isDemoMode()) {
    return (
      <div className="demo-banner">
        <strong>Demo workspace</strong> · Sample content only. Forms and provider
        actions are placeholders in this foundation.
      </div>
    );
  }

  return (
    <div className="demo-banner">
      <strong>Live workspace</strong> · Saved events and account access use
      MongoDB. Guest counts, expenses, and album previews still include sample
      content.
    </div>
  );
}
