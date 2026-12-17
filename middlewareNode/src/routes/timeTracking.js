/**
 * Time Tracking Routes
 * 
 * API endpoints for tracking user activity duration and engagement.
 * Records start/end times and calculates total time for various activities.
 * 
 * Features:
 * - Start tracking new events (lessons, puzzles, mentoring, etc.)
 * - Update events with end time and total duration
 * - Retrieve user activity history
 * - Support for multiple concurrent events per user
 */

const express = require("express");
const passport = require("passport");
const router = express.Router();
const jwt = require("jsonwebtoken");
const timeTracking = require("../models/timeTracking");
const { v4: uuidv4 } = require("uuid");
const timeTrackingStats = require("../utils/timeTrackingStats");

/**
 * POST /timeTracking/start
 * 
 * Starts a new time tracking event for a user.
 * Creates a database entry with start time and unique event ID.
 * 
 * Query Parameters:
 * - username: User's username
 * - eventType: Type of event (mentor/lesson/play/puzzle/website)
 * - eventName: Optional name/description for the event
 * 
 * @access JWT authentication required
 */
router.post("/start", passport.authenticate("jwt"), async (req, res) => {
  try {
    const { username, eventType, eventName } = req.query;
    const eventId = uuidv4(); //Generate a random meetingId

    // Creating an event with requirewd fields
    let newEvent = null;
    if(eventName) {
      newEvent = await timeTracking.create({
        username: username,
        eventType: eventType,
        eventName: eventName,
        eventId: eventId,
        startTime: new Date(),
        totalTime: 0,
      });
    } else {
      newEvent = await timeTracking.create({
        username: username,
        eventType: eventType,
        eventId: eventId,
        startTime: new Date(),
        totalTime: 0,
      });      
    }

    return res.status(200).json(newEvent);
  } catch (error) {
    console.error(error.message);
    res.status(500).json("Server error");
  }
});

/**
 * PUT /timeTracking/update
 * 
 * Updates an existing time tracking event with end time and total duration.
 * Typically called when user completes an activity or leaves the page.
 * 
 * Query Parameters:
 * - username: User's username
 * - eventType: Type of event
 * - eventId: Unique event identifier from start call
 * - totalTime: Total duration in seconds
 * - eventName: Optional event name
 * 
 * @access JWT authentication required
 */
router.put("/update", passport.authenticate("jwt"), async (req, res) => {
  try {
    const { username, eventType, eventId, totalTime, eventName } = req.query;
    let filters = {
      username: username,
      eventId: eventId,
      eventType: eventType,
    };
    const currEvent = await timeTracking.findOne(filters);

    //Error checking to ensure the event exist
    if (!currEvent) {
      return res.status(400).json("This event does not exist!");
    }
    
    // Saving to DB
    currEvent.endTime = new Date();
    let time = currEvent.totalTime + parseInt(totalTime);
    currEvent.totalTime = time;
    if(eventName) currEvent.eventName = eventName; // update the evenName if it is changed
    await currEvent.save();

    return res.status(200).json("Timetracking for event updated");
  } catch (error) {
    console.error(error.message);
    res.status(500).json("Server error");
  }
});

// @route   GET /timeTracking/statistics
// @desc    GET all the user's events between two dates and sum the times for each event type
// @access  Public with jwt Authentication
router.get("/statistics", passport.authenticate("jwt"), async (req, res) => {
  try {
    const { username, startDate, endDate } = req.query;

    let filters = {}
    if(startDate && endDate) {
      // if there is start & end date, filter it
      filters = {
        username: username,
        startTime: {
          $gte: new Date(startDate),
          $lt: new Date(endDate),
        },
      };
    } else {
      // if not specified, get across all history events
      filters = {
        username: username
      };
    }

    const eventArray = await timeTracking.find(filters);
    const eventTimes = timeTrackingStats.summarizeEventTimes(username, eventArray);

    return res.status(200).json(eventTimes);
  } catch (error) {
    console.error(error.message);
    res.status(500).json("Server error");
  }
});

// @route   GET /timeTracking/latest
// @desc    GET the user's latest events with pagination
// @access  Public with jwt Authentication
router.get("/latest",passport.authenticate("jwt"),  async (req, res) => {
  try {
    // default: not skip any events, limit to 5 events per time
    const { username, skip=0, limit=5 } = req.query;

    const latestEvents = await timeTracking
      .find(
        {username: username, eventType: { $ne: "website" }}, // find events that exclude "website"
        { startTime: 1, eventName: 1, eventType:1, _id: 0 }
      )
      .sort({ startTime: -1 }) // sort latest first
      .skip(Number(skip)) // skip the first few events
      .limit(Number(limit)); // limit each fetch by number of events

    return res.status(200).json(latestEvents); // {eventName: "Piece Checkmate", eventType: "website", startTime:...}
  } catch (error) {
    console.error(error.message);
    res.status(500).json("Server error");
  }
});

// @route   GET /timeTracking/graph-data?username&months&events
// @desc    GET the user's time spent in the last few months to plot graph, months as how many months back, events as comma-separated string
// @access  Public with jwt Authentication
router.get("/graph-data",passport.authenticate("jwt"),  async (req, res) => {
  try {
    // eventType, e.g., "website, mentor"
    const { username, months, events } = req.query;

    const eventTypesArray = events.split(',');
    const now = new Date(); // get current date
    const then = new Date(now.getFullYear(), now.getMonth() - (months - 1), 1); // start of the first displayed month
    let fullMap = {}; // the returned result， e.g., {"website": {}, "game":{}...}

    for (let i = 0; i < eventTypesArray.length; i++) {
      let eventType = eventTypesArray[i]; // iterate over all event types passed in

      let filters = {
        username: username,
        eventType: eventType, // filter also by type of event
        startTime: {
          $gte: then,
          $lte: now, 
        },
      };

      // get the events dating from a few months back
      let eventArray = await timeTracking.find(filters);

      const fullResult = timeTrackingStats.buildMonthlyTimeSeries(eventArray, months, now);

      fullMap[eventType] = fullResult; // add this event's data tot he response
    }

    return res.status(200).json(fullMap); // {"website": {}, "game":{}...}
  } catch (error) {
    console.error(error.message);
    res.status(500).json("Server error");
  }
});

module.exports = router;
