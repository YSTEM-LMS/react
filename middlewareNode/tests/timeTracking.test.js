let mockAuthUser = null;

jest.mock("passport", () => ({
  authenticate: jest.fn((strategy, options, callback) => {
    return (req, res, next) => {
      if (typeof options === "function") {
        callback = options;
      }
      if (callback) {
        if (!mockAuthUser) return callback(null, false);
        return callback(null, mockAuthUser);
      }
      if (!mockAuthUser) {
        return res.status(401).json({ error: "Unauthorized" });
      }
      req.user = mockAuthUser;
      next();
    };
  }),
  initialize: () => (req, res, next) => next(),
  session: () => (req, res, next) => next(),
  serializeUser: () => {},
  deserializeUser: () => {},
  use: () => {},
}));

jest.mock("../src/models/timeTracking");

const express = require("express");
const request = require("supertest");
const timeTrackingRoute = require("../src/routes/timeTracking");
const TimeTracking = require("../src/models/timeTracking");

const app = express();
app.use(express.json());
app.use("/timeTracking", timeTrackingRoute);

beforeEach(() => {
  jest.clearAllMocks();
  mockAuthUser = { username: "alice", role: "student" };
});

afterEach(() => {
  jest.useRealTimers();
});

describe("time tracking authentication", () => {
  test.each([
    ["post", "/timeTracking/start"],
    ["put", "/timeTracking/update"],
    ["get", "/timeTracking/statistics"],
    ["get", "/timeTracking/latest"],
    ["get", "/timeTracking/graph-data"],
  ])("rejects logged-out %s requests to %s", async (method, path) => {
    mockAuthUser = null;

    const res = await request(app)[method](path);

    expect(res.status).toBe(401);
    expect(TimeTracking.create).not.toHaveBeenCalled();
    expect(TimeTracking.findOne).not.toHaveBeenCalled();
    expect(TimeTracking.find).not.toHaveBeenCalled();
  });
});

describe("POST /timeTracking/start", () => {
  test("creates an event and returns it", async () => {
    const createdEvent = { username: "alice", eventType: "lesson", totalTime: 0 };
    TimeTracking.create.mockResolvedValue(createdEvent);

    const res = await request(app)
      .post("/timeTracking/start")
      .query({ username: "alice", eventType: "lesson", eventName: "Opening lesson" });

    expect(res.status).toBe(200);
    expect(res.body).toEqual(createdEvent);
    expect(TimeTracking.create).toHaveBeenCalledWith(
      expect.objectContaining({
        username: "alice",
        eventType: "lesson",
        eventName: "Opening lesson",
        eventId: expect.any(String),
        startTime: expect.any(Date),
        totalTime: 0,
      })
    );
  });
});

describe("PUT /timeTracking/update", () => {
  test("updates the matching event duration and returns the existing message", async () => {
    const event = { totalTime: 15, save: jest.fn().mockResolvedValue(undefined) };
    TimeTracking.findOne.mockResolvedValue(event);

    const res = await request(app).put("/timeTracking/update").query({
      username: "alice",
      eventType: "lesson",
      eventId: "event-1",
      totalTime: "45",
      eventName: "Updated lesson",
    });

    expect(res.status).toBe(200);
    expect(res.body).toBe("Timetracking for event updated");
    expect(TimeTracking.findOne).toHaveBeenCalledWith({
      username: "alice",
      eventId: "event-1",
      eventType: "lesson",
    });
    expect(event.totalTime).toBe(60);
    expect(event.eventName).toBe("Updated lesson");
    expect(event.endTime).toEqual(expect.any(Date));
    expect(event.save).toHaveBeenCalledTimes(1);
  });
});

describe("GET /timeTracking/statistics", () => {
  test("sums each event type across all history and converts seconds to rounded minutes", async () => {
    TimeTracking.find.mockResolvedValue([
      { eventType: "mentor", totalTime: 90 },
      { eventType: "lesson", totalTime: 30 },
      { eventType: "play", totalTime: 120 },
      { eventType: "puzzle", totalTime: 150 },
      { eventType: "website", totalTime: 30 },
      { eventType: "lesson", totalTime: 30 },
      { eventType: "chess", totalTime: 60 },
    ]);

    const res = await request(app).get("/timeTracking/statistics?username=alice");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      username: "alice",
      mentor: 2,
      lesson: 1,
      play: 2,
      puzzle: 3,
      website: 1,
    });
    expect(TimeTracking.find).toHaveBeenCalledWith({ username: "alice" });
  });

  test("filters by the supplied date range and returns those event totals", async () => {
    TimeTracking.find.mockResolvedValue([
      { eventType: "lesson", totalTime: 3600 },
      { eventType: "puzzle", totalTime: 30 },
    ]);

    const res = await request(app).get("/timeTracking/statistics").query({
      username: "alice",
      startDate: "2025-01-01T00:00:00.000Z",
      endDate: "2025-02-01T00:00:00.000Z",
    });

    expect(res.status).toBe(200);
    expect(res.body.lesson).toBe(60);
    expect(res.body.puzzle).toBe(1);
    expect(TimeTracking.find).toHaveBeenCalledWith({
      username: "alice",
      startTime: {
        $gte: new Date("2025-01-01T00:00:00.000Z"),
        $lt: new Date("2025-02-01T00:00:00.000Z"),
      },
    });
  });
});

describe("GET /timeTracking/latest", () => {
  test("paginates results and excludes website events", async () => {
    const latestEvents = [{ eventName: "Puzzle", eventType: "puzzle" }];
    const query = {
      sort: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      limit: jest.fn().mockResolvedValue(latestEvents),
    };
    TimeTracking.find.mockReturnValue(query);

    const res = await request(app)
      .get("/timeTracking/latest")
      .query({ username: "alice", skip: "2", limit: "3" });

    expect(res.status).toBe(200);
    expect(res.body).toEqual(latestEvents);
    expect(TimeTracking.find).toHaveBeenCalledWith(
      { username: "alice", eventType: { $ne: "website" } },
      { startTime: 1, eventName: 1, eventType: 1, _id: 0 }
    );
    expect(query.sort).toHaveBeenCalledWith({ startTime: -1 });
    expect(query.skip).toHaveBeenCalledWith(2);
    expect(query.limit).toHaveBeenCalledWith(3);
  });
});

describe("GET /timeTracking/graph-data", () => {
  test("queries only the current month when one month is requested", async () => {
    jest.useFakeTimers().setSystemTime(new Date(2026, 0, 15, 12));
    TimeTracking.find.mockResolvedValue([]);

    const res = await request(app)
      .get("/timeTracking/graph-data")
      .query({ username: "alice", months: "1", events: "lesson" });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ lesson: [{ monthText: "Jan", timeSpent: 0 }] });
    expect(TimeTracking.find).toHaveBeenCalledWith({
      username: "alice",
      eventType: "lesson",
      startTime: {
        $gte: new Date(2026, 0, 1),
        $lte: new Date(2026, 0, 15, 12),
      },
    });
  });

  test("buckets event minutes by month across a year boundary", async () => {
    jest.useFakeTimers().setSystemTime(new Date(2026, 0, 15, 12));
    TimeTracking.find.mockResolvedValue([
      { startTime: new Date(2025, 10, 10), totalTime: 120 },
      { startTime: new Date(2025, 11, 10), totalTime: 180 },
      { startTime: new Date(2026, 0, 10), totalTime: 240 },
    ]);

    const res = await request(app)
      .get("/timeTracking/graph-data")
      .query({ username: "alice", months: "3", events: "lesson" });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      lesson: [
        { monthText: "Nov", timeSpent: 2 },
        { monthText: "Dec", timeSpent: 3 },
        { monthText: "Jan", timeSpent: 4 },
      ],
    });
    expect(TimeTracking.find).toHaveBeenCalledWith({
      username: "alice",
      eventType: "lesson",
      startTime: {
        $gte: new Date(2025, 10, 1),
        $lte: new Date(2026, 0, 15, 12),
      },
    });
  });
});
