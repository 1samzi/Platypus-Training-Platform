export function RememberCheckbox() {
  return (
    <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-xl px-1 py-1 text-sm">
      <input type="checkbox" name="remember" className="mt-0.5 h-5 w-5 shrink-0 accent-forest" />
      <span>
        <span className="font-bold text-ink">Keep me signed in on this device for 30 days</span>
        <span className="block text-muted">Only on a phone or computer that you don’t share.</span>
      </span>
    </label>
  );
}
