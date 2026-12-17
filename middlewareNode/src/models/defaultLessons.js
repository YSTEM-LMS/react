/**
 * Default lesson progress entries for newly registered users and guests.
 * Matches the canonical lesson list used across the platform.
 * All lessons start at lessonNumber: 0 (no progress).
 *
 * Used as the Mongoose default for users.lessonsCompleted and
 * guest.lessonsCompleted, and by routes/lessons.js for new guest records.
 * Must stay in sync with the lesson names in the newLessons collection.
 * Accounts created before a lesson was added here get that lesson's entry
 * on their first completion of it (see routes/lessons.js,
 * findOrAddProgressEntry), so no migration is needed.
 */
module.exports = [
  { piece: 'Pawn - It moves forward only',                    lessonNumber: 0 },
  { piece: 'Bishop - It moves diagonally',                    lessonNumber: 0 },
  { piece: 'Knight - It moves in an L shape',                 lessonNumber: 0 },
  { piece: 'Rook - It moves in straight lines',               lessonNumber: 0 },
  { piece: 'Queen - Queen = Rook + Bishop',                   lessonNumber: 0 },
  { piece: 'King - The most important piece',                 lessonNumber: 0 },
  { piece: 'Piece Checkmate 1 Basic checkmates',              lessonNumber: 0 },
  { piece: 'Checkmate Pattern 1 Recognize the patterns',      lessonNumber: 0 },
  { piece: 'Checkmate Pattern 2 Recognize the patterns',      lessonNumber: 0 },
  { piece: 'Checkmate Pattern 3 Recognize the patterns',      lessonNumber: 0 },
  { piece: 'Checkmate Pattern 4 Recognize the patterns',      lessonNumber: 0 },
  { piece: 'Piece checkmates 2 Challenging checkmates',        lessonNumber: 0 },
  { piece: 'Knight and Bishop Mate interactive lesson',        lessonNumber: 0 },
  { piece: 'The Pin Pin it to win it',                        lessonNumber: 0 },
  { piece: 'The Skewer Yum - Skewers!',                       lessonNumber: 0 },
  { piece: 'The Fork Use the fork, Luke',                     lessonNumber: 0 },
  { piece: 'Discovered Attacks Including discovered checks',   lessonNumber: 0 },
  { piece: 'Double Check A very powerfull tactic',            lessonNumber: 0 },
  { piece: 'Overloaded Pieces They have too much work',        lessonNumber: 0 },
  { piece: 'Zwischenzug In-between moves',                    lessonNumber: 0 },
  { piece: 'X-Ray Attacking through an enemy piece',          lessonNumber: 0 },
  { piece: 'Zugzwang Being forced to move',                   lessonNumber: 0 },
  { piece: 'Interference Interpose a piece to great effect',  lessonNumber: 0 },
  { piece: 'Greek Gift Study the greek gift scrifice',        lessonNumber: 0 },
  { piece: 'Deflection Distracting a defender',               lessonNumber: 0 },
  { piece: 'Attraction Lure a piece to bad square',           lessonNumber: 0 },
  { piece: 'Underpromotion Promote - but not to a queen!',    lessonNumber: 0 },
  { piece: 'Desperado A piece is lost, but it can still help',lessonNumber: 0 },
  { piece: 'Counter Check Respond to a check with a check',   lessonNumber: 0 },
  { piece: 'Undermining Remove the defending piece',          lessonNumber: 0 },
  { piece: 'Clearance Get out of the way!',                   lessonNumber: 0 },
  { piece: 'Key Squares Reach the key square',               lessonNumber: 0 },
  { piece: 'Opposition take the opposition',                  lessonNumber: 0 },
  { piece: '7th-Rank Rook Pawn Versus a Queen',               lessonNumber: 0 },
  { piece: '7th-Rank Rook Pawn And Passive Rook vs Rook',     lessonNumber: 0 },
  { piece: 'Basic Rook Endgames Lucena and Philidor',         lessonNumber: 0 },
];
