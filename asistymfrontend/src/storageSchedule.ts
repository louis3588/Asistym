// The planned recovery schedule runs at 00:00 UTC on Monday and Thursday.
export function nextFileRecovery(now: Date): Date {
  const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));

  for (let day = 0; day <= 7; day++) {
    if ((next.getUTCDay() === 1 || next.getUTCDay() === 4) && next.getTime() > now.getTime()) {
      return next;
    }

    next.setUTCDate(next.getUTCDate() + 1);
  }

  throw new Error("Unable to calculate the next file recovery time.");
}
