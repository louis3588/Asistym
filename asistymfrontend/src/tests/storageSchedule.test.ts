import { nextFileRecovery } from "../storageSchedule";

test.each([
  ["2026-12-06T23:59:59Z", "2026-12-07T00:00:00.000Z"],
  ["2026-12-07T00:00:00Z", "2026-12-10T00:00:00.000Z"],
  ["2026-12-10T00:01:00Z", "2026-12-14T00:00:00.000Z"],
  ["2026-12-31T10:00:00Z", "2027-01-04T00:00:00.000Z"],
])("finds the next recovery after %s", (now, expected) => {
  expect(nextFileRecovery(new Date(now)).toISOString()).toBe(expected);
});
