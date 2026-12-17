const EVENT_TYPES = ["mentor", "lesson", "play", "puzzle", "website"];

function summarizeEventTimes(username, eventArray) {
  const eventTimes = { username };
  for (const eventType of EVENT_TYPES) {
    eventTimes[eventType] = 0;
  }

  for (const event of eventArray) {
    if (EVENT_TYPES.includes(event.eventType)) {
      eventTimes[event.eventType] += event.totalTime;
    }
  }

  for (const eventType of EVENT_TYPES) {
    eventTimes[eventType] = Math.round(eventTimes[eventType] / 60);
  }

  return eventTimes;
}

function formatYearMonth(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

function buildMonthlyTimeSeries(eventArray, months, now) {
  const monthlyTimeMap = {};
  for (let i = 0; i < eventArray.length; i++) {
    const event = eventArray[i];
    const date = new Date(event.startTime);
    const yearMonth = formatYearMonth(date);

    if (!monthlyTimeMap[yearMonth]) monthlyTimeMap[yearMonth] = 0;
    monthlyTimeMap[yearMonth] += event.totalTime;
  }

  const fullResult = [];
  for (let i = months - 1; i >= 0; i--) {
    const date = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const yearMonth = formatYearMonth(date);
    fullResult.push({
      monthText: date.toLocaleString("en-US", { month: "short" }),
      timeSpent: Math.round((monthlyTimeMap[yearMonth] || 0) / 60),
    });
  }

  return fullResult;
}

module.exports = { summarizeEventTimes, buildMonthlyTimeSeries };
