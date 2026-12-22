const {
  summarizeEventTimes,
  buildMonthlyTimeSeries,
} = require("../src/utils/timeTrackingStats");

describe("summarizeEventTimes", () => {
  test("sums seconds by event type and converts each total to rounded minutes", () => {
    expect(
      summarizeEventTimes("alice", [
        { eventType: "mentor", totalTime: 90 },
        { eventType: "lesson", totalTime: 30 },
        { eventType: "lesson", totalTime: 30 },
        { eventType: "play", totalTime: 120 },
        { eventType: "puzzle", totalTime: 150 },
        { eventType: "website", totalTime: 30 },
      ])
    ).toEqual({
      username: "alice",
      mentor: 2,
      lesson: 1,
      play: 2,
      puzzle: 3,
      website: 1,
    });
  });

  test("ignores unknown event types without changing the response shape or username", () => {
    expect(
      summarizeEventTimes("alice", [
        { eventType: "chess", totalTime: 60 },
        { eventType: "username", totalTime: 60 },
        { eventType: "__proto__", totalTime: 60 },
        { eventType: "lesson", totalTime: 60 },
      ])
    ).toEqual({
      username: "alice",
      mentor: 0,
      lesson: 1,
      play: 0,
      puzzle: 0,
      website: 0,
    });
  });
});

describe("buildMonthlyTimeSeries", () => {
  test("uses the supplied date and keeps month buckets distinct across years", () => {
    const now = new Date(2026, 0, 15, 12);
    const series = buildMonthlyTimeSeries(
      [
        { startTime: new Date(2025, 10, 10), totalTime: 120 },
        { startTime: new Date(2025, 11, 10), totalTime: 180 },
        { startTime: new Date(2026, 0, 10), totalTime: 240 },
      ],
      3,
      now
    );

    expect(series).toEqual([
      { monthText: "Nov", timeSpent: 2 },
      { monthText: "Dec", timeSpent: 3 },
      { monthText: "Jan", timeSpent: 4 },
    ]);
  });

  test("includes zero-minute entries for months without events", () => {
    expect(buildMonthlyTimeSeries([], 2, new Date(2026, 0, 15))).toEqual([
      { monthText: "Dec", timeSpent: 0 },
      { monthText: "Jan", timeSpent: 0 },
    ]);
  });
});
