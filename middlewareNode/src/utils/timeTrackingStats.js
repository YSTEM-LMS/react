function summarizeEventTimes(username, eventArray) {
  const eventTimes = {
    username: username,
    mentor: 0,
    lesson: 0,
    play: 0,
    puzzle: 0,
    website: 0,
  };

  for (let i = 0; i < eventArray.length; i++) {
    eventTimes[eventArray[i].eventType] += eventArray[i].totalTime;
  }

  eventTimes.mentor = Math.round(eventTimes.mentor / 60);
  eventTimes.lesson = Math.round(eventTimes.lesson / 60);
  eventTimes.play = Math.round(eventTimes.play / 60);
  eventTimes.puzzle = Math.round(eventTimes.puzzle / 60);
  eventTimes.website = Math.round(eventTimes.website / 60);

  return eventTimes;
}

function buildMonthlyTimeSeries(eventArray, months, now) {
  const monthlyTimeMap = {};
  for (let i = 0; i < eventArray.length; i++) {
    const event = eventArray[i];
    const date = new Date(event.startTime);
    const yearMonth = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;

    if (!monthlyTimeMap[yearMonth]) monthlyTimeMap[yearMonth] = 0;
    monthlyTimeMap[yearMonth] += event.totalTime;
  }

  const fullResult = [];
  for (let i = months - 1; i >= 0; i--) {
    const date = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const yearMonth = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
    fullResult.push({
      monthText: date.toLocaleString("en-US", { month: "short" }),
      timeSpent: Math.round((monthlyTimeMap[yearMonth] || 0) / 60),
    });
  }

  return fullResult;
}

module.exports = { summarizeEventTimes, buildMonthlyTimeSeries };
